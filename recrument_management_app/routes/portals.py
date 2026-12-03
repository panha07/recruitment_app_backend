"""External Portals: Public Job Listings, Client Portal, and Candidate Portal."""

from datetime import datetime, timezone

from flask import Blueprint, abort, g, jsonify, request
from flask_jwt_extended import create_access_token, create_refresh_token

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
from recrument_management_app.routes.helpers import get_json_object, require_fields
from recrument_management_app.security.rbac import require_portal
from recrument_management_app.services.audit import record_audit_log
from recrument_management_app.services.crm_service import generate_code, parse_iso_date
from recrument_management_app.services.finance_service import create_guarantee_claim
from recrument_management_app.services.recruitment_service import (
    find_duplicate_candidates,
    normalize_email,
    normalize_phone,
    transition_application_stage,
)
from recrument_management_app.services.selection_service import respond_to_offer

portals_bp = Blueprint("portals", __name__)


def _public_job_dict(job: Job) -> dict:
    """Serialize a Job without internal client/agreement commercial details."""
    return {
        "id": job.id,
        "job_code": job.job_code,
        "title": job.title,
        "department": job.department,
        "employment_type": job.employment_type,
        "location": job.location,
        "experience_years": job.experience_years,
        "required_skills": job.required_skills_json,
        "salary_min": job.salary_min,
        "salary_max": job.salary_max,
        "currency": job.currency,
        "description": job.description,
        "deadline": job.deadline.isoformat() if job.deadline else None,
        "status": job.status,
    }


def _client_submission_dict(app_record: Application) -> dict:
    """Serialize an Application for Client Portal, stripping internal notes."""
    cand = app_record.candidate
    return {
        "id": app_record.id,
        "job_id": app_record.job_id,
        "job_title": app_record.job.title if app_record.job else None,
        "stage": app_record.stage,
        "evaluation_notes": app_record.evaluation_notes,
        "rejection_reason": app_record.rejection_reason,
        "candidate": {
            "id": cand.id,
            "code": cand.code,
            "full_name": cand.full_name,
            "location": cand.location,
            "current_position": cand.current_position,
            "experience_years": cand.experience_years,
            "skills": cand.skills_json,
            "education": cand.education_json,
            "languages": cand.languages_json,
        },
        "created_at": app_record.created_at.isoformat(),
        "updated_at": app_record.updated_at.isoformat(),
    }


def _candidate_application_dict(app_record: Application) -> dict:
    """Serialize an Application for Candidate Portal, stripping internal notes."""
    return {
        "id": app_record.id,
        "job_id": app_record.job_id,
        "job_title": app_record.job.title if app_record.job else None,
        "stage": app_record.stage,
        "rejection_reason": app_record.rejection_reason,
        "history": [
            {
                "from_stage": h.from_stage,
                "to_stage": h.to_stage,
                "created_at": h.created_at.isoformat(),
            }
            for h in app_record.history
        ],
        "created_at": app_record.created_at.isoformat(),
        "updated_at": app_record.updated_at.isoformat(),
    }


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
    jobs = query.order_by(Job.id.desc()).all()
    return jsonify({"items": [_public_job_dict(j) for j in jobs]}), 200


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
    return jsonify(_public_job_dict(job)), 200


# --- Candidate Portal ---


@portals_bp.post("/portal/candidate/register")
def register_candidate_portal():
    payload = get_json_object()
    require_fields(payload, ("full_name", "email", "password"))

    norm_email = normalize_email(payload["email"])
    norm_phone = normalize_phone(payload.get("phone", ""))

    if User.query.filter_by(email=norm_email).first():
        abort(409, description="Email is already registered.")
    if find_duplicate_candidates(norm_email, norm_phone):
        abort(409, description="A candidate profile with this email or phone already exists.")

    org = Organization.query.first()
    role = Role.query.filter_by(name="candidate_portal").first()
    if org is None or role is None:
        abort(500, description="System baseline roles/organization are not initialized.")

    consent_given = bool(payload.get("consent_given", True))
    candidate = Candidate(
        code=generate_code(Candidate, "CAN"),
        full_name=payload["full_name"],
        email=norm_email,
        phone=norm_phone,
        location=payload.get("location", ""),
        current_position=payload.get("current_position", ""),
        experience_years=int(payload.get("experience_years", 0)),
        skills_json=payload.get("skills", []),
        source="CANDIDATE_PORTAL",
        consent_given=consent_given,
        consent_at=datetime.now(timezone.utc) if consent_given else None,
        status="active",
    )
    db.session.add(candidate)
    db.session.flush()

    user = User(
        organization_id=org.id,
        role_id=role.id,
        email=norm_email,
        full_name=payload["full_name"],
        portal_type="candidate",
        candidate_id=candidate.id,
        is_active=True,
    )
    user.set_password(str(payload["password"]))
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
    payload = get_json_object()
    before = candidate.to_dict()

    for field in (
        "full_name",
        "location",
        "current_position",
        "current_company",
        "expected_salary",
    ):
        if field in payload:
            setattr(candidate, field, payload[field])
    if "phone" in payload:
        candidate.phone = normalize_phone(payload["phone"])
    if "experience_years" in payload:
        candidate.experience_years = int(payload["experience_years"])
    if "notice_period_days" in payload:
        candidate.notice_period_days = int(payload["notice_period_days"])
    for json_field, attr in (
        ("skills", "skills_json"),
        ("education", "education_json"),
        ("languages", "languages_json"),
        ("preferences", "preferences_json"),
    ):
        if json_field in payload:
            setattr(candidate, attr, payload[json_field])
    if "consent_given" in payload:
        candidate.consent_given = bool(payload["consent_given"])
        if candidate.consent_given and candidate.consent_at is None:
            candidate.consent_at = datetime.now(timezone.utc)

    record_audit_log("candidate", "portal_update", candidate.id, before, candidate.to_dict())
    db.session.commit()
    return jsonify(candidate.to_dict()), 200


@portals_bp.post("/portal/candidate/documents")
@require_portal("candidate")
def upload_candidate_portal_document():
    payload = get_json_object()
    require_fields(payload, ("filename", "storage_key"))
    doc_type = payload.get("doc_type", "cv")
    if doc_type not in ("cv", "certificate", "portfolio"):
        abort(400, description="doc_type must be cv, certificate, or portfolio.")

    doc = CandidateDocument(
        candidate_id=g.current_user.candidate_id,
        doc_type=doc_type,
        filename=payload["filename"],
        storage_key=payload["storage_key"],
        uploaded_by_id=g.current_user.id,
    )
    db.session.add(doc)
    db.session.commit()
    return jsonify(doc.to_dict()), 201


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
    return jsonify({"items": [_candidate_application_dict(a) for a in apps]}), 200


@portals_bp.post("/portal/candidate/applications")
@require_portal("candidate")
def apply_candidate_portal():
    payload = get_json_object()
    require_fields(payload, ("job_id",))

    job = Job.query.filter(
        Job.id == payload["job_id"],
        Job.is_public.is_(True),
        Job.deleted_at.is_(None),
        Job.status.in_(("open", "in_progress", "partially_filled")),
    ).first()
    if job is None:
        abort(404, description="Public open job not found.")
    if job.filled_count >= job.headcount and not job.allow_overfill:
        abort(400, description="Job headcount is already filled.")

    candidate_id = g.current_user.candidate_id
    if Application.query.filter_by(job_id=job.id, candidate_id=candidate_id).first():
        abort(409, description="You have already applied for this job.")

    app_record = Application(
        job_id=job.id,
        candidate_id=candidate_id,
        stage="applied",
        created_by_id=g.current_user.id,
    )
    db.session.add(app_record)
    db.session.flush()
    db.session.add(
        ApplicationHistory(
            application_id=app_record.id,
            from_stage=None,
            to_stage="applied",
            changed_by_id=g.current_user.id,
            notes="Applied via candidate portal",
        )
    )
    if job.status == "open":
        job.status = "in_progress"

    db.session.commit()
    return jsonify(_candidate_application_dict(app_record)), 201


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
    if interview is None:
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
    if offer is None:
        abort(404, description="Offer not found.")
    app_record = db.session.get(Application, offer.application_id)
    if app_record is None or app_record.candidate_id != g.current_user.candidate_id:
        abort(403, description="Offer does not belong to your account.")

    payload = get_json_object()
    require_fields(payload, ("response",))
    updated = respond_to_offer(offer, app_record, payload, g.current_user)
    db.session.commit()
    return jsonify(updated.to_dict()), 200


# --- Client Portal (Strict Client Data Isolation) ---


@portals_bp.get("/portal/client/dashboard")
@require_portal("client")
def client_portal_dashboard():
    client_id = g.current_user.client_id
    open_jobs = Job.query.filter(
        Job.client_id == client_id, Job.status.in_(("open", "in_progress", "partially_filled"))
    ).count()
    submitted_candidates = (
        Application.query.join(Job)
        .filter(Job.client_id == client_id, Application.is_client_visible.is_(True))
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
    payload = get_json_object()
    require_fields(payload, ("title",))

    client = db.session.get(Client, g.current_user.client_id)
    if client is None or client.status != "active":
        abort(403, description="Client account must be active to submit job requests.")

    agreement = Agreement.query.filter_by(
        client_id=client.id, status="active", is_current=True
    ).first()
    if agreement is None:
        abort(400, description="No active current agreement found for this client.")

    headcount = int(payload.get("headcount", 1))
    if headcount < 1:
        abort(400, description="headcount must be at least 1.")

    job = Job(
        job_code=generate_code(Job, "JOB"),
        client_id=client.id,
        agreement_id=agreement.id,
        title=payload["title"],
        department=payload.get("department", ""),
        employment_type=payload.get("employment_type", "full_time"),
        headcount=headcount,
        salary_min=payload.get("salary_min"),
        salary_max=payload.get("salary_max"),
        currency=payload.get("currency", agreement.currency),
        location=payload.get("location", ""),
        experience_years=int(payload.get("experience_years", 0)),
        required_skills_json=payload.get("required_skills", []),
        priority=payload.get("priority", "medium"),
        deadline=parse_iso_date(payload["deadline"], "deadline")
        if payload.get("deadline")
        else None,
        description=payload.get("description", ""),
        status="pending_approval",
        is_public=bool(payload.get("is_public", False)),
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
    return jsonify({"items": [_client_submission_dict(a) for a in apps]}), 200


@portals_bp.post("/portal/client/submissions/<int:application_id>/decision")
@require_portal("client")
def decide_client_portal_submission(application_id: int):
    app_record = db.session.get(Application, application_id)
    if app_record is None:
        abort(404, description="Submission not found.")
    if app_record.job.client_id != g.current_user.client_id:
        abort(403, description="Submission does not belong to your company.")
    if not app_record.is_client_visible:
        abort(400, description="Candidate has not been submitted to client yet.")

    payload = get_json_object()
    require_fields(payload, ("decision",))
    decision = payload["decision"]
    if decision not in ("approve", "reject"):
        abort(400, description="decision must be 'approve' or 'reject'.")

    if decision == "approve":
        if app_record.stage == "submitted":
            transition_application_stage(
                app_record,
                "interviewing",
                g.current_user,
                notes=payload.get("notes", "Approved by client for interview"),
            )
    else:
        reason = str(payload.get("reason", "")).strip()
        if not reason:
            abort(400, description="reason is required when rejecting a submission.")
        transition_application_stage(app_record, "rejected", g.current_user, reason=reason)

    db.session.commit()
    return jsonify(_client_submission_dict(app_record)), 200


@portals_bp.get("/portal/client/interviews")
@require_portal("client")
def list_client_portal_interviews():
    own_app_ids = (
        db.session.query(Application.id)
        .join(Job)
        .filter(Job.client_id == g.current_user.client_id, Application.is_client_visible.is_(True))
    )
    interviews = (
        Interview.query.filter(Interview.application_id.in_(own_app_ids))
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
    if interview is None:
        abort(404, description="Interview not found.")
    app_record = db.session.get(Application, interview.application_id)
    if app_record is None or app_record.job.client_id != g.current_user.client_id:
        abort(403, description="Interview does not belong to your company.")

    payload = get_json_object()
    require_fields(payload, ("recommendation",))
    if payload["recommendation"] not in ("pass", "fail", "hold"):
        abort(400, description="recommendation must be 'pass', 'fail', or 'hold'.")

    feedback = InterviewFeedback(
        interview_id=interview.id,
        reviewer_user_id=g.current_user.id,
        score=payload.get("score"),
        recommendation=payload["recommendation"],
        comments=payload.get("comments", ""),
        is_internal=False,
    )
    db.session.add(feedback)
    if interview.status in ("scheduled", "rescheduled"):
        interview.status = "completed"
    if payload["recommendation"] == "pass":
        interview.result = "passed"
    elif payload["recommendation"] == "fail":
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
    payload = get_json_object()
    require_fields(payload, ("placement_id", "claim_type", "reason"))

    placement = db.session.get(Placement, payload["placement_id"])
    if placement is None:
        abort(404, description="Placement not found.")
    if placement.client_id != g.current_user.client_id:
        abort(403, description="Placement does not belong to your company.")

    guarantee = Guarantee.query.filter_by(placement_id=placement.id).first()
    if guarantee is None:
        abort(404, description="Guarantee record not found for placement.")

    claim = create_guarantee_claim(guarantee, payload, g.current_user)
    db.session.commit()
    return jsonify(claim.to_dict()), 201
