"""External Portals: Public Job Listings, Client Portal, and Candidate Portal."""

from datetime import datetime, timezone
import json

from flask import Blueprint, abort, g, jsonify, request
from flask_jwt_extended import create_access_token, create_refresh_token

from recrument_management_app.dtos.base import apply_dto_updates, parse_iso_date
from recrument_management_app.dtos.portals import (
    CandidateApplicationDTO,
    CandidatePortalProfileUpdateDTO,
    CandidatePortalRegisterDTO,
    ClientPortalClaimCreateDTO,
    ClientPortalJobCreateDTO,
    ClientSubmissionDTO,
    ClientSubmissionDecisionDTO,
    PortalApplyDTO,
    PublicJobDTO,
)
from recrument_management_app.dtos.recruitment import CandidateDocumentCreateDTO
from recrument_management_app.dtos.selection import (
    InterviewFeedbackCreateDTO,
    OfferRespondDTO,
)
from recrument_management_app.extensions import db
from recrument_management_app.models.crm import Agreement, Client
from recrument_management_app.models.finance import Guarantee, GuaranteeClaim, Invoice
from recrument_management_app.models.foundation import Organization, Role, User
from recrument_management_app.models.recruitment import (
    Application,
    ApplicationHistory,
    Candidate,
    CandidateDocument,
    Job,
)
from recrument_management_app.models.selection import Interview, InterviewFeedback, Offer, Placement
from recrument_management_app.routes.auth import _build_token_claims
from recrument_management_app.security.rbac import require_portal
from recrument_management_app.services.audit import record_audit_log
from recrument_management_app.services.crm_service import generate_code
from recrument_management_app.services.events import emit_domain_event
from recrument_management_app.services.finance_service import create_guarantee_claim
from recrument_management_app.services.email_service import dispatch_contact_inquiry
from recrument_management_app.services.recruitment_service import (
    find_duplicate_candidates,
    normalize_phone,
    resolve_job_location,
    transition_application_stage,
)
from recrument_management_app.services.selection_service import respond_to_offer
from recrument_management_app.services.telegram_service import (
    save_uploaded_cv_file,
    serve_candidate_document_download,
)

portals_bp = Blueprint("portals", __name__)


# --- Public Job Listings ---


@portals_bp.get("/public/jobs")
def list_public_jobs():
    query = Job.query.filter(
        Job.is_public.is_(True),
        Job.deleted_at.is_(None),
        Job.status.in_(("open", "in_progress", "partially_filled")),
    )
    location = request.args.get("location")
    if location:
        query = query.filter(Job.location.ilike(f"%{location.strip()}%"))
    for arg, col in (("province_city", Job.province_city), ("district", Job.district)):
        val = request.args.get(arg)
        if val:
            query = query.filter(col.ilike(f"%{val.strip()}%"))
    jobs = query.order_by(Job.id.desc()).all()
    return jsonify({"items": [PublicJobDTO.from_model(j) for j in jobs]}), 200


@portals_bp.post("/public/contact")
def submit_public_contact():
    """Send a public website Contact Us inquiry directly via SMTP email (with Telegram fallback)."""
    data = request.get_json(silent=True) or {}
    name = str(data.get("name") or "").strip()
    reply_email = str(data.get("email") or "").strip().lower()
    telegram = str(data.get("telegram") or "").strip()[:64]
    subject = str(data.get("subject") or "").strip()[:160]
    message = str(data.get("message") or "").strip()

    if len(name) < 2:
        abort(400, description="Your name must be at least 2 characters.")
    if not reply_email or "@" not in reply_email:
        abort(400, description="A valid email address is required.")
    if len(message) < 3:
        abort(400, description="Please enter your message before sending.")

    result = dispatch_contact_inquiry(
        name=name[:120],
        reply_email=reply_email[:254],
        telegram=telegram,
        subject=subject,
        message=message[:2000],
    )
    return jsonify(result), 200


def _create_portal_application(
    job: Job,
    candidate_id: int,
    actor_user_id: int,
    notes: str = "",
    history_note: str = "Applied via candidate portal",
) -> Application:
    """Create a candidate job application, record initial history, and emit ApplicationCreated."""
    if job.filled_count >= job.headcount and not job.allow_overfill:
        abort(400, description="Job headcount is already filled.")

    if Application.query.filter_by(job_id=job.id, candidate_id=candidate_id).first():
        abort(409, description="You have already applied for this job.")

    app_record = Application(
        job_id=job.id,
        candidate_id=candidate_id,
        stage="applied",
        evaluation_notes=(notes or "").strip(),
        created_by_id=actor_user_id,
    )
    db.session.add(app_record)
    db.session.flush()
    db.session.add(
        ApplicationHistory(
            application_id=app_record.id,
            from_stage=None,
            to_stage="applied",
            changed_by_id=actor_user_id,
            notes=history_note,
        )
    )
    if job.status == "open":
        job.status = "in_progress"

    emit_domain_event(
        "ApplicationCreated",
        "application",
        app_record.id,
        {"assigned_to_id": app_record.assigned_recruiter_id},
        idempotency_key=f"app-created-{app_record.id}",
    )
    return app_record


def _parse_skills_field(raw_val) -> list[str]:
    if isinstance(raw_val, list):
        return [str(s).strip() for s in raw_val if str(s).strip()]
    if isinstance(raw_val, str):
        text = raw_val.strip()
        if not text:
            return []
        if text.startswith("["):
            try:
                parsed = json.loads(text)
                if isinstance(parsed, list):
                    return [str(s).strip() for s in parsed if str(s).strip()]
            except ValueError:
                pass
        return [part.strip() for part in text.split(",") if part.strip()]
    return []


@portals_bp.get("/public/jobs/<int:job_id>")
def get_public_job(job_id: int):
    job = Job.query.filter(
        Job.id == job_id,
        Job.is_public.is_(True),
        Job.deleted_at.is_(None),
        Job.status.in_(("open", "in_progress", "partially_filled")),
    ).first()
    if job is None:
        abort(404, description="Public job not found.")
    return jsonify(PublicJobDTO.from_model(job)), 200


@portals_bp.post("/public/jobs/<int:job_id>/apply")
def public_apply_to_job(job_id: int):
    """One-step public website job application with optional CV upload & candidate portal enrollment."""
    job = Job.query.filter(
        Job.id == job_id,
        Job.is_public.is_(True),
        Job.deleted_at.is_(None),
        Job.status.in_(("open", "in_progress", "partially_filled")),
    ).first()
    if job is None:
        abort(404, description="Public open job not found.")

    payload = request.form if request.files or request.form else (request.get_json(silent=True) or {})
    full_name = str(payload.get("full_name") or "").strip()
    email = str(payload.get("email") or "").strip().lower()
    password = str(payload.get("password") or "")
    phone = str(payload.get("phone") or "").strip()
    location = str(payload.get("location") or "").strip()
    current_position = str(payload.get("current_position") or "").strip()
    notes = str(payload.get("notes") or "").strip()
    try:
        experience_years = max(0, int(payload.get("experience_years") or 0))
    except (TypeError, ValueError):
        abort(400, description="experience_years must be a non-negative integer.")
    skills = _parse_skills_field(payload.get("skills"))

    if not email or "@" not in email:
        abort(400, description="A valid email address is required.")

    norm_phone = normalize_phone(phone) if phone else ""
    existing_user = User.query.filter_by(email=email).first()

    if existing_user is not None:
        if (
            existing_user.is_deleted
            or not existing_user.is_active
            or existing_user.portal_type != "candidate"
            or existing_user.candidate_id is None
        ):
            abort(409, description="This email belongs to another account type. Please use another email.")
        if not password or not existing_user.check_password(password):
            abort(
                409,
                description="This email is already registered. Enter your account password or sign in first to apply.",
            )
        user = existing_user
        candidate = db.session.get(Candidate, user.candidate_id)
        if candidate is None or candidate.is_deleted:
            abort(404, description="Candidate profile not found.")
        if full_name:
            candidate.full_name = full_name
        if norm_phone:
            candidate.phone = norm_phone
        if location:
            candidate.location = location
        if current_position:
            candidate.current_position = current_position
        if experience_years:
            candidate.experience_years = experience_years
        if skills:
            candidate.skills_json = skills
    else:
        if not full_name:
            abort(400, description="Full name is required.")
        if len(password) < 6:
            abort(400, description="Password must be at least 6 characters so you can track your application.")
        if find_duplicate_candidates(email, norm_phone):
            abort(409, description="A candidate profile with this email or phone already exists. Please sign in.")

        org = Organization.query.first()
        role = Role.query.filter_by(name="candidate_portal").first()
        if org is None or role is None:
            abort(500, description="System baseline roles/organization are not initialized.")

        candidate = Candidate(
            code=generate_code(Candidate, "CAN"),
            full_name=full_name,
            email=email,
            phone=norm_phone,
            location=location,
            current_position=current_position,
            experience_years=experience_years,
            skills_json=skills,
            source="WEBSITE",
            consent_given=True,
            consent_at=datetime.now(timezone.utc),
            status="active",
        )
        db.session.add(candidate)
        db.session.flush()

        user = User(
            organization_id=org.id,
            role_id=role.id,
            email=email,
            full_name=full_name,
            portal_type="candidate",
            candidate_id=candidate.id,
            is_active=True,
        )
        user.set_password(password)
        db.session.add(user)
        db.session.flush()
        record_audit_log("candidate", "website_register", candidate.id, None, {"user_id": user.id})

    uploaded_doc = None
    uploaded_file = (
        request.files.get("file") or request.files.get("cv")
        if request.files
        else None
    )
    if uploaded_file is not None and uploaded_file.filename:
        filename, storage_key = save_uploaded_cv_file(
            uploaded_file, candidate.id, candidate_name=candidate.full_name
        )
        uploaded_doc = CandidateDocument(
            candidate_id=candidate.id,
            doc_type="cv",
            filename=filename,
            storage_key=storage_key,
            uploaded_by_id=user.id,
        )
        db.session.add(uploaded_doc)
        db.session.flush()

    app_record = _create_portal_application(
        job=job,
        candidate_id=candidate.id,
        actor_user_id=user.id,
        notes=notes,
        history_note="Applied via public website form",
    )

    claims = _build_token_claims(user)
    access_token = create_access_token(identity=str(user.id), additional_claims=claims)
    refresh_token = create_refresh_token(identity=str(user.id), additional_claims=claims)
    db.session.commit()

    return (
        jsonify(
            {
                "access_token": access_token,
                "refresh_token": refresh_token,
                "user": user.to_dict(),
                "candidate": candidate.to_dict(),
                "application": CandidateApplicationDTO.from_model(app_record),
                "cv_document": uploaded_doc.to_dict() if uploaded_doc else None,
            }
        ),
        201,
    )


# --- Candidate Portal ---


@portals_bp.post("/portal/candidate/register")
def register_candidate_portal():
    dto = CandidatePortalRegisterDTO.from_request()
    norm_phone = normalize_phone(dto.phone)

    if User.query.filter_by(email=dto.email).first():
        abort(409, description="Email is already registered.")
    if find_duplicate_candidates(dto.email, norm_phone):
        abort(409, description="A candidate profile with this email or phone already exists.")

    org = Organization.query.first()
    role = Role.query.filter_by(name="candidate_portal").first()
    if org is None or role is None:
        abort(500, description="System baseline roles/organization are not initialized.")

    candidate = Candidate(
        code=generate_code(Candidate, "CAN"),
        full_name=dto.full_name,
        email=dto.email,
        phone=norm_phone,
        location=dto.location,
        current_position=dto.current_position,
        experience_years=dto.experience_years,
        skills_json=dto.skills,
        source="CANDIDATE_PORTAL",
        consent_given=dto.consent_given,
        consent_at=datetime.now(timezone.utc) if dto.consent_given else None,
        status="active",
    )
    db.session.add(candidate)
    db.session.flush()

    user = User(
        organization_id=org.id,
        role_id=role.id,
        email=dto.email,
        full_name=dto.full_name,
        portal_type="candidate",
        candidate_id=candidate.id,
        is_active=True,
    )
    user.set_password(dto.password)
    db.session.add(user)
    db.session.flush()

    claims = _build_token_claims(user)
    access_token = create_access_token(identity=str(user.id), additional_claims=claims)
    refresh_token = create_refresh_token(identity=str(user.id), additional_claims=claims)
    record_audit_log("candidate", "portal_register", candidate.id, None, {"user_id": user.id})
    db.session.commit()

    return (
        jsonify(
            {
                "access_token": access_token,
                "refresh_token": refresh_token,
                "user": user.to_dict(),
                "candidate": candidate.to_dict(),
            }
        ),
        201,
    )


@portals_bp.get("/portal/candidate/profile")
@require_portal("candidate")
def get_candidate_portal_profile():
    candidate = db.session.get(Candidate, g.current_user.candidate_id)
    return jsonify(candidate.to_dict()), 200


@portals_bp.patch("/portal/candidate/profile")
@require_portal("candidate")
def update_candidate_portal_profile():
    candidate = db.session.get(Candidate, g.current_user.candidate_id)
    dto = CandidatePortalProfileUpdateDTO.from_request()
    before = candidate.to_dict()

    apply_dto_updates(
        candidate,
        dto,
        {
            "full_name": "full_name",
            "location": "location",
            "current_position": "current_position",
            "current_company": "current_company",
            "expected_salary": "expected_salary",
            "experience_years": "experience_years",
            "notice_period_days": "notice_period_days",
            "skills": "skills_json",
            "education": "education_json",
            "languages": "languages_json",
            "preferences": "preferences_json",
            "avatar_url": "avatar_url",
        },
    )
    if dto.has_field("phone"):
        candidate.phone = normalize_phone(dto.phone or "")
    if dto.has_field("full_name") and candidate.full_name:
        g.current_user.full_name = candidate.full_name
    if dto.has_field("avatar_url"):
        g.current_user.avatar_url = candidate.avatar_url
    if dto.has_field("consent_given"):
        candidate.consent_given = bool(dto.consent_given)
        if candidate.consent_given and candidate.consent_at is None:
            candidate.consent_at = datetime.now(timezone.utc)

    record_audit_log("candidate", "portal_update", candidate.id, before, candidate.to_dict())
    db.session.commit()
    return jsonify(candidate.to_dict()), 200


@portals_bp.get("/portal/candidate/documents")
@require_portal("candidate")
def list_candidate_portal_documents():
    docs = (
        CandidateDocument.query.filter_by(candidate_id=g.current_user.candidate_id)
        .order_by(CandidateDocument.id.desc())
        .all()
    )
    return jsonify({"items": [d.to_dict() for d in docs]}), 200


@portals_bp.post("/portal/candidate/documents")
@require_portal("candidate")
def upload_candidate_portal_document():
    candidate = db.session.get(Candidate, g.current_user.candidate_id)
    candidate_name = candidate.full_name if candidate is not None else g.current_user.full_name
    if request.files and "file" in request.files:
        filename, storage_key = save_uploaded_cv_file(
            request.files["file"], g.current_user.candidate_id, candidate_name=candidate_name
        )
        doc_type = str(request.form.get("doc_type") or "cv").strip() or "cv"
    else:
        dto = CandidateDocumentCreateDTO.from_request()
        doc_type = dto.doc_type
        filename = dto.filename
        storage_key = dto.storage_key

    doc = CandidateDocument(
        candidate_id=g.current_user.candidate_id,
        doc_type=doc_type,
        filename=filename,
        storage_key=storage_key,
        uploaded_by_id=g.current_user.id,
    )
    db.session.add(doc)
    db.session.commit()
    return jsonify(doc.to_dict()), 201


@portals_bp.get("/portal/candidate/documents/<int:doc_id>/download")
@require_portal("candidate")
def download_candidate_portal_document(doc_id: int):
    """Allow an authenticated candidate to download one of their own uploaded CV/documents."""
    doc = CandidateDocument.query.filter_by(
        id=doc_id, candidate_id=g.current_user.candidate_id
    ).first()
    if doc is None:
        abort(404, description="Candidate document not found.")
    return serve_candidate_document_download(doc)


@portals_bp.get("/portal/candidate/jobs")
@require_portal("candidate")
def list_candidate_portal_jobs():
    return list_public_jobs()


@portals_bp.get("/portal/candidate/applications")
@require_portal("candidate")
def list_candidate_portal_applications():
    apps = (
        Application.query.filter(
            Application.candidate_id == g.current_user.candidate_id,
            Application.deleted_at.is_(None),
        )
        .order_by(Application.id.desc())
        .all()
    )
    return jsonify({"items": [CandidateApplicationDTO.from_model(a) for a in apps]}), 200


@portals_bp.post("/portal/candidate/applications")
@require_portal("candidate")
def apply_candidate_portal():
    dto = PortalApplyDTO.from_request()

    job = Job.query.filter(
        Job.id == dto.job_id,
        Job.is_public.is_(True),
        Job.deleted_at.is_(None),
        Job.status.in_(("open", "in_progress", "partially_filled")),
    ).first()
    if job is None:
        abort(404, description="Public open job not found.")

    app_record = _create_portal_application(
        job=job,
        candidate_id=g.current_user.candidate_id,
        actor_user_id=g.current_user.id,
        notes=dto.notes,
        history_note="Applied via candidate portal",
    )

    db.session.commit()
    return jsonify(CandidateApplicationDTO.from_model(app_record)), 201


@portals_bp.get("/portal/candidate/interviews")
@require_portal("candidate")
def list_candidate_portal_interviews():
    own_app_ids = db.session.query(Application.id).filter(
        Application.candidate_id == g.current_user.candidate_id,
        Application.deleted_at.is_(None),
    )
    interviews = (
        Interview.query.filter(
            Interview.application_id.in_(own_app_ids),
            Interview.deleted_at.is_(None),
        )
        .order_by(Interview.scheduled_at.asc())
        .all()
    )
    return (
        jsonify({"items": [i.to_dict(include_feedback=True, include_internal=False) for i in interviews]}),
        200,
    )


@portals_bp.post("/portal/candidate/interviews/<int:interview_id>/confirm")
@require_portal("candidate")
def confirm_candidate_portal_interview(interview_id: int):
    interview = db.session.get(Interview, interview_id)
    if interview is None or interview.is_deleted:
        abort(404, description="Interview not found.")
    app_record = db.session.get(Application, interview.application_id)
    if app_record is None or app_record.candidate_id != g.current_user.candidate_id:
        abort(403, description="Interview does not belong to your account.")

    if interview.status == "pending":
        interview.status = "scheduled"
    record_audit_log("interview", "candidate_confirm", interview.id, None, {"status": interview.status})
    db.session.commit()
    return jsonify(interview.to_dict(include_feedback=False)), 200


@portals_bp.get("/portal/candidate/offers")
@require_portal("candidate")
def list_candidate_portal_offers():
    own_app_ids = db.session.query(Application.id).filter(
        Application.candidate_id == g.current_user.candidate_id,
        Application.deleted_at.is_(None),
    )
    offers = (
        Offer.query.filter(
            Offer.application_id.in_(own_app_ids),
            Offer.status != "draft",
            Offer.deleted_at.is_(None),
        )
        .order_by(Offer.id.desc())
        .all()
    )
    return jsonify({"items": [o.to_dict() for o in offers]}), 200


@portals_bp.post("/portal/candidate/offers/<int:offer_id>/respond")
@require_portal("candidate")
def respond_candidate_portal_offer(offer_id: int):
    offer = db.session.get(Offer, offer_id)
    if offer is None or offer.is_deleted:
        abort(404, description="Offer not found.")
    app_record = db.session.get(Application, offer.application_id)
    if app_record is None or app_record.candidate_id != g.current_user.candidate_id:
        abort(403, description="Offer does not belong to your account.")

    dto = OfferRespondDTO.from_request()
    updated = respond_to_offer(offer, app_record, dto.provided_dict(), g.current_user)
    db.session.commit()
    return jsonify(updated.to_dict()), 200


# --- Client Portal (Strict Client Data Isolation) ---


@portals_bp.get("/portal/client/dashboard")
@require_portal("client")
def client_portal_dashboard():
    client_id = g.current_user.client_id
    open_jobs = Job.query.filter(
        Job.client_id == client_id,
        Job.deleted_at.is_(None),
        Job.status.in_(("open", "in_progress", "partially_filled")),
    ).count()
    submitted_candidates = (
        Application.query.join(Job)
        .filter(
            Job.client_id == client_id,
            Job.deleted_at.is_(None),
            Application.deleted_at.is_(None),
            Application.is_client_visible.is_(True),
        )
        .count()
    )
    placements_count = Placement.query.filter_by(client_id=client_id, status="joined").count()
    invoices = Invoice.query.filter(
        Invoice.client_id == client_id, Invoice.status.notin_(("draft", "void"))
    ).all()
    outstanding_balance = round(sum(inv.remaining_balance for inv in invoices), 2)

    return (
        jsonify(
            {
                "client_id": client_id,
                "open_jobs": open_jobs,
                "submitted_candidates": submitted_candidates,
                "active_placements": placements_count,
                "outstanding_balance": outstanding_balance,
            }
        ),
        200,
    )


@portals_bp.get("/portal/client/jobs")
@require_portal("client")
def list_client_portal_jobs():
    jobs = (
        Job.query.filter(
            Job.client_id == g.current_user.client_id,
            Job.deleted_at.is_(None),
        )
        .order_by(Job.id.desc())
        .all()
    )
    return jsonify({"items": [j.to_dict(include_assignments=False) for j in jobs]}), 200


@portals_bp.post("/portal/client/jobs")
@require_portal("client")
def create_client_portal_job():
    dto = ClientPortalJobCreateDTO.from_request()

    client = db.session.get(Client, g.current_user.client_id)
    if client is None or client.is_deleted or client.status != "active":
        abort(403, description="Client account must be active to submit job requests.")

    agreement = Agreement.query.filter_by(
        client_id=client.id, status="active", is_current=True, deleted_at=None
    ).first()
    if agreement is None:
        abort(400, description="No active current agreement found for this client.")

    loc_fields = resolve_job_location(dto)
    job = Job(
        job_code=generate_code(Job, "JOB"),
        client_id=client.id,
        agreement_id=agreement.id,
        title=dto.title,
        department=dto.department,
        employment_type=dto.employment_type,
        headcount=dto.headcount,
        salary_min=dto.salary_min,
        salary_max=dto.salary_max,
        currency=dto.currency or agreement.currency,
        location_id=loc_fields["location_id"],
        province_city=loc_fields["province_city"],
        district=loc_fields["district"],
        address_detail=loc_fields["address_detail"],
        location=loc_fields["location"],
        experience_years=dto.experience_years,
        required_skills_json=dto.required_skills,
        priority=dto.priority,
        deadline=parse_iso_date(dto.deadline, "deadline") if dto.deadline else None,
        description=dto.description,
        status="pending_approval",
        is_public=dto.is_public,
        created_by_id=g.current_user.id,
    )
    db.session.add(job)
    db.session.flush()
    record_audit_log("job", "client_portal_create", job.id, None, job.to_dict())
    db.session.commit()
    return jsonify(job.to_dict()), 201


@portals_bp.get("/portal/client/submissions")
@require_portal("client")
def list_client_portal_submissions():
    apps = (
        Application.query.join(Job)
        .filter(
            Job.client_id == g.current_user.client_id,
            Job.deleted_at.is_(None),
            Application.deleted_at.is_(None),
            Application.is_client_visible.is_(True),
        )
        .order_by(Application.id.desc())
        .all()
    )
    return jsonify({"items": [ClientSubmissionDTO.from_model(a) for a in apps]}), 200


@portals_bp.post("/portal/client/submissions/<int:application_id>/decision")
@require_portal("client")
def decide_client_portal_submission(application_id: int):
    app_record = db.session.get(Application, application_id)
    if app_record is None or app_record.is_deleted:
        abort(404, description="Submission not found.")
    if app_record.job.client_id != g.current_user.client_id:
        abort(403, description="Submission does not belong to your company.")
    if not app_record.is_client_visible:
        abort(400, description="Candidate has not been submitted to client yet.")

    dto = ClientSubmissionDecisionDTO.from_request()
    if dto.decision == "approve":
        if app_record.stage == "submitted":
            transition_application_stage(
                app_record,
                "interviewing",
                g.current_user,
                notes=dto.notes,
            )
    else:
        if not dto.reason.strip():
            abort(400, description="reason is required when rejecting a submission.")
        transition_application_stage(app_record, "rejected", g.current_user, reason=dto.reason)

    db.session.commit()
    return jsonify(ClientSubmissionDTO.from_model(app_record)), 200


@portals_bp.get("/portal/client/interviews")
@require_portal("client")
def list_client_portal_interviews():
    own_app_ids = (
        db.session.query(Application.id)
        .join(Job)
        .filter(
            Job.client_id == g.current_user.client_id,
            Application.deleted_at.is_(None),
            Application.is_client_visible.is_(True),
        )
    )
    interviews = (
        Interview.query.filter(
            Interview.application_id.in_(own_app_ids),
            Interview.deleted_at.is_(None),
        )
        .order_by(Interview.scheduled_at.asc())
        .all()
    )
    return (
        jsonify({"items": [i.to_dict(include_feedback=True, include_internal=False) for i in interviews]}),
        200,
    )


@portals_bp.post("/portal/client/interviews/<int:interview_id>/feedback")
@require_portal("client")
def add_client_portal_interview_feedback(interview_id: int):
    interview = db.session.get(Interview, interview_id)
    if interview is None or interview.is_deleted:
        abort(404, description="Interview not found.")
    app_record = db.session.get(Application, interview.application_id)
    if app_record is None or app_record.job.client_id != g.current_user.client_id:
        abort(403, description="Interview does not belong to your company.")

    dto = InterviewFeedbackCreateDTO.from_request()
    feedback = InterviewFeedback(
        interview_id=interview.id,
        reviewer_user_id=g.current_user.id,
        score=dto.score,
        recommendation=dto.recommendation,
        comments=dto.comments,
        is_internal=False,
    )
    db.session.add(feedback)
    if interview.status in ("scheduled", "rescheduled"):
        interview.status = "completed"
    if dto.recommendation == "pass":
        interview.result = "passed"
    elif dto.recommendation == "fail":
        interview.result = "failed"
    db.session.commit()
    return jsonify(interview.to_dict(include_feedback=True, include_internal=False)), 201


@portals_bp.get("/portal/client/invoices")
@require_portal("client")
def list_client_portal_invoices():
    invoices = (
        Invoice.query.filter(
            Invoice.client_id == g.current_user.client_id,
            Invoice.status != "draft",
        )
        .order_by(Invoice.id.desc())
        .all()
    )
    return jsonify({"items": [inv.to_dict(include_details=True) for inv in invoices]}), 200


@portals_bp.get("/portal/client/claims")
@require_portal("client")
def list_client_portal_claims():
    own_guarantee_ids = (
        db.session.query(Guarantee.id)
        .join(Placement, Guarantee.placement_id == Placement.id)
        .filter(Placement.client_id == g.current_user.client_id)
    )
    claims = (
        GuaranteeClaim.query.filter(GuaranteeClaim.guarantee_id.in_(own_guarantee_ids))
        .order_by(GuaranteeClaim.id.desc())
        .all()
    )
    return jsonify({"items": [c.to_dict() for c in claims]}), 200


@portals_bp.post("/portal/client/claims")
@require_portal("client")
def create_client_portal_claim():
    dto = ClientPortalClaimCreateDTO.from_request()

    placement = db.session.get(Placement, dto.placement_id)
    if placement is None:
        abort(404, description="Placement not found.")
    if placement.client_id != g.current_user.client_id:
        abort(403, description="Placement does not belong to your company.")

    guarantee = Guarantee.query.filter_by(placement_id=placement.id).first()
    if guarantee is None:
        abort(404, description="Guarantee record not found for placement.")

    claim = create_guarantee_claim(guarantee, dto.provided_dict(), g.current_user)
    db.session.commit()
    return jsonify(claim.to_dict()), 201
