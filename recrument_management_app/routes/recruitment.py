"""Core Recruitment & ATS endpoints: Jobs, Assignments, Candidates, Applications, Kanban."""

from datetime import datetime, timezone

from flask import Blueprint, abort, g, jsonify, request
from sqlalchemy import or_

from recrument_management_app.dtos.base import apply_dto_updates, parse_iso_datetime
from recrument_management_app.dtos.recruitment import (
    ApplicationCreateDTO,
    ApplicationTransitionDTO,
    CandidateCreateDTO,
    CandidateDocumentCreateDTO,
    CandidateMergeDTO,
    CandidateUpdateDTO,
    JobAssignmentCreateDTO,
    JobCreateDTO,
    JobUpdateDTO,
    LocationCreateDTO,
    LocationUpdateDTO,
)
from recrument_management_app.extensions import db
from recrument_management_app.models.crm import Agreement, Client
from recrument_management_app.models.foundation import User
from recrument_management_app.models.recruitment import (
    Application,
    ApplicationHistory,
    Candidate,
    CandidateDocument,
    Job,
    JobAssignment,
    Location,
)
from recrument_management_app.routes.helpers import get_json_object
from recrument_management_app.security.rbac import (
    is_limited_only,
    load_authenticated_user,
    require_auth,
    require_permission,
    resolve_user_scope,
)
from recrument_management_app.security.scopes import (
    check_application_access,
    check_job_access,
    scope_applications_query,
)
from recrument_management_app.services.audit import record_audit_log
from recrument_management_app.services.crm_service import generate_code
from recrument_management_app.services.events import emit_domain_event
from recrument_management_app.services.recruitment_service import (
    find_duplicate_candidates,
    match_candidates_for_job,
    merge_candidates,
    normalize_email,
    normalize_phone,
    resolve_job_location,
    transition_application_stage,
    transition_job_status,
)
from recrument_management_app.services.soft_delete import apply_deleted_filter
from recrument_management_app.services.telegram_service import (
    save_uploaded_cv_file,
    serve_candidate_document_download,
)
from recrument_management_app.services.state_machine import KANBAN_STAGES

recruitment_bp = Blueprint("recruitment", __name__)


def _normalize_language_skills(items: list[dict] | None) -> list[dict[str, str]]:
    """Normalize language skill entries into [{language, level}] pairs."""
    if not items:
        return []
    cleaned: list[dict[str, str]] = []
    for entry in items:
        if not isinstance(entry, dict):
            continue
        lang = str(entry.get("language") or "").strip()
        level = str(entry.get("level") or "").strip()
        if lang:
            cleaned.append({"language": lang, "level": level or "Conversational"})
    return cleaned


def _get_job_or_404(job_id: int) -> Job:
    job = db.session.get(Job, job_id)
    if job is None or job.is_deleted:
        abort(404, description="Job not found.")
    check_job_access(job)
    return job


# --- Locations (Province/City, District, Address Detail) ---


@recruitment_bp.get("/locations")
@require_auth
def list_locations():
    query = apply_deleted_filter(Location.query, Location)
    for arg, col in (
        ("province_city", Location.province_city),
        ("district", Location.district),
    ):
        val = request.args.get(arg)
        if val:
            query = query.filter(col.ilike(f"%{val.strip()}%"))
    q = request.args.get("q")
    if q:
        pat = f"%{q.strip()}%"
        query = query.filter(
            or_(
                Location.province_city.ilike(pat),
                Location.district.ilike(pat),
                Location.address_detail.ilike(pat),
            )
        )
    if request.args.get("active_only") in ("true", "1"):
        query = query.filter(Location.is_active.is_(True))

    items = query.order_by(Location.province_city.asc(), Location.district.asc(), Location.id.asc()).all()
    return jsonify({"items": [loc.to_dict() for loc in items]}), 200


@recruitment_bp.post("/locations")
@require_permission("settings", "full")
def create_location():
    dto = LocationCreateDTO.from_request()
    loc = Location(
        province_city=dto.province_city,
        district=dto.district,
        address_detail=dto.address_detail,
        is_active=dto.is_active,
    )
    db.session.add(loc)
    db.session.flush()
    record_audit_log("location", "create", loc.id, None, loc.to_dict())
    db.session.commit()
    return jsonify(loc.to_dict()), 201


@recruitment_bp.patch("/locations/<int:location_id>")
@require_permission("settings", "full")
def update_location(location_id: int):
    loc = db.session.get(Location, location_id)
    if loc is None or loc.is_deleted:
        abort(404, description="Location not found.")

    dto = LocationUpdateDTO.from_request()
    diff = apply_dto_updates(loc, dto, {"province_city", "district", "address_detail", "is_active"})
    if not diff["after"]:
        abort(400, description="No valid fields provided for update.")

    record_audit_log("location", "update", loc.id, diff["before"], diff["after"])
    db.session.commit()
    return jsonify(loc.to_dict()), 200


# --- Jobs & Assignments ---


@recruitment_bp.get("/jobs")
@require_permission("jobs", "view")
def list_jobs():
    query = apply_deleted_filter(Job.query, Job)
    if g.permission_scope in ("assigned", "own"):
        role_name = g.current_user.role.name if g.current_user.role else ""
        if role_name == "sales":
            query = query.join(Client).filter(Client.account_manager_id == g.current_user.id)
        else:
            query = query.join(JobAssignment).filter(JobAssignment.user_id == g.current_user.id)

    for arg, col in (("status", Job.status), ("client_id", Job.client_id), ("priority", Job.priority)):
        val = request.args.get(arg)
        if val:
            query = query.filter(col == val)
    for arg, col in (("province_city", Job.province_city), ("district", Job.district)):
        val = request.args.get(arg)
        if val:
            query = query.filter(col.ilike(f"%{val.strip()}%"))

    jobs = query.order_by(Job.id.desc()).all()
    return jsonify({"items": [j.to_dict(include_assignments=True) for j in jobs]}), 200


@recruitment_bp.post("/jobs")
@require_permission("jobs", "create")
def create_job():
    dto = JobCreateDTO.from_request()

    client = db.session.get(Client, dto.client_id)
    if client is None or client.is_deleted:
        abort(404, description="Client not found.")
    if g.permission_scope in ("assigned", "own") and client.account_manager_id != g.current_user.id:
        abort(403, description="Client is outside your assigned scope.")

    agreement = db.session.get(Agreement, dto.agreement_id)
    if agreement is None or agreement.is_deleted or agreement.client_id != client.id:
        abort(400, description="Agreement does not belong to the specified client.")
    if agreement.status != "active":
        abort(400, description="Job requests must reference an active agreement.")

    if dto.salary_min is not None and dto.salary_max is not None and dto.salary_max < dto.salary_min:
        abort(400, description="salary_max cannot be less than salary_min.")

    fee_override_value = dto.fee_override_value
    if dto.fee_override_type is not None and fee_override_value is None:
        fee_override_value = 0.0

    loc_fields = resolve_job_location(dto)

    job = Job(
        job_code=generate_code(Job, "JOB"),
        client_id=client.id,
        agreement_id=agreement.id,
        title=dto.title,
        department=dto.department,
        employment_type=dto.employment_type,
        headcount=dto.headcount,
        allow_overfill=dto.allow_overfill,
        salary_min=dto.salary_min,
        salary_max=dto.salary_max,
        currency=dto.currency or agreement.currency,
        location_id=loc_fields["location_id"],
        province_city=loc_fields["province_city"],
        district=loc_fields["district"],
        address_detail=loc_fields["address_detail"],
        location=loc_fields["location"],
        experience_years=dto.experience_years,
        gender=dto.gender,
        show_gender_public=dto.show_gender_public,
        education_level=dto.education_level,
        language_skills_json=_normalize_language_skills(dto.language_skills),
        required_skills_json=dto.required_skills,
        priority=dto.priority,
        expected_joining_date=dto.expected_joining_date,
        deadline=dto.deadline,
        description=dto.description,
        fee_override_type=dto.fee_override_type,
        fee_override_value=fee_override_value,
        status="draft",
        is_public=dto.is_public,
        created_by_id=g.current_user.id,
    )
    db.session.add(job)
    db.session.flush()
    record_audit_log("job", "create", job.id, None, job.to_dict())
    db.session.commit()
    return jsonify(job.to_dict(include_assignments=True)), 201


@recruitment_bp.get("/jobs/<int:job_id>")
@require_permission("jobs", "view")
def get_job(job_id: int):
    job = _get_job_or_404(job_id)
    return jsonify(job.to_dict(include_assignments=True)), 200


@recruitment_bp.patch("/jobs/<int:job_id>")
@require_permission("jobs", "view")
def update_job(job_id: int):
    job = _get_job_or_404(job_id)
    can_manage = resolve_user_scope(g.current_user, "jobs", "manage") is not None
    can_approve = resolve_user_scope(g.current_user, "jobs", "approve") is not None
    is_creator_draft = (
        resolve_user_scope(g.current_user, "jobs", "create") is not None
        and job.status == "draft"
        and job.created_by_id == g.current_user.id
    )
    if not (can_manage or can_approve or is_creator_draft):
        abort(403, description="Permission denied to update this job.")

    dto = JobUpdateDTO.from_request()
    before = job.to_dict()

    if dto.has_field("status") and dto.status != job.status:
        if dto.status == "open" and not can_approve:
            abort(403, description="Only managers or admins can approve jobs to open.")
        transition_job_status(job, dto.status, g.current_user)

    if dto.has_field("headcount") and dto.headcount < job.filled_count and not job.allow_overfill:
        abort(400, description="headcount cannot be less than already filled_count.")

    apply_dto_updates(
        job,
        dto,
        {
            "title": "title",
            "department": "department",
            "employment_type": "employment_type",
            "priority": "priority",
            "description": "description",
            "is_public": "is_public",
            "required_skills": "required_skills_json",
            "gender": "gender",
            "show_gender_public": "show_gender_public",
            "education_level": "education_level",
            "headcount": "headcount",
            "experience_years": "experience_years",
        },
    )
    if dto.has_field("language_skills"):
        job.language_skills_json = _normalize_language_skills(dto.language_skills)
    if any(
        dto.has_field(k)
        for k in ("location_id", "province_city", "district", "address_detail", "location")
    ):
        loc_fields = resolve_job_location(dto, existing_job=job)
        for k, v in loc_fields.items():
            setattr(job, k, v)

    after = job.to_dict()
    record_audit_log("job", "update", job.id, before, after)
    db.session.commit()
    return jsonify(job.to_dict(include_assignments=True)), 200


@recruitment_bp.post("/jobs/<int:job_id>/submit")
@require_permission("jobs", "create")
def submit_job(job_id: int):
    job = _get_job_or_404(job_id)
    transition_job_status(job, "pending_approval", g.current_user)
    db.session.commit()
    return jsonify(job.to_dict(include_assignments=True)), 200


@recruitment_bp.post("/jobs/<int:job_id>/approve")
@require_permission("jobs", "approve")
def approve_job(job_id: int):
    job = _get_job_or_404(job_id)
    if job.status != "pending_approval":
        abort(400, description="Only 'pending_approval' jobs can be approved.")
    transition_job_status(job, "open", g.current_user)
    job.approved_by_id = g.current_user.id
    job.approved_at = datetime.now(timezone.utc)
    emit_domain_event(
        "JobApproved",
        "job",
        job.id,
        {"assigned_to_id": job.created_by_id},
        idempotency_key=f"job-approved-{job.id}",
    )
    db.session.commit()
    return jsonify(job.to_dict(include_assignments=True)), 200


@recruitment_bp.post("/jobs/<int:job_id>/request-changes")
@require_permission("jobs", "approve")
def request_job_changes(job_id: int):
    job = _get_job_or_404(job_id)
    if job.status != "pending_approval":
        abort(400, description="Only 'pending_approval' jobs can be returned to draft.")
    payload = get_json_object() if request.data else {}
    transition_job_status(job, "draft", g.current_user)
    if payload.get("reason"):
        record_audit_log("job", "request_changes", job.id, None, {"reason": payload["reason"]})
    db.session.commit()
    return jsonify(job.to_dict(include_assignments=True)), 200


@recruitment_bp.post("/jobs/<int:job_id>/offline")
@require_permission("jobs", "view")
def take_job_offline(job_id: int):
    job = _get_job_or_404(job_id)
    can_manage = resolve_user_scope(g.current_user, "jobs", "manage") is not None
    can_approve = resolve_user_scope(g.current_user, "jobs", "approve") is not None
    is_creator = (
        resolve_user_scope(g.current_user, "jobs", "create") is not None
        and job.created_by_id == g.current_user.id
    )
    if not (can_manage or can_approve or is_creator):
        abort(403, description="Permission denied to take this job offline.")
    transition_job_status(job, "offline", g.current_user)
    job.is_public = False
    db.session.commit()
    return jsonify(job.to_dict(include_assignments=True)), 200


@recruitment_bp.post("/jobs/<int:job_id>/reopen")
@require_permission("jobs", "approve")
def reopen_job(job_id: int):
    job = _get_job_or_404(job_id)
    if job.status not in ("offline", "on_hold"):
        abort(400, description="Only 'offline' or 'on_hold' jobs can be reopened to open.")
    transition_job_status(job, "open", g.current_user)
    db.session.commit()
    return jsonify(job.to_dict(include_assignments=True)), 200


@recruitment_bp.post("/jobs/<int:job_id>/assignments")
@require_permission("jobs", "approve")
def assign_job_recruiter(job_id: int):
    job = _get_job_or_404(job_id)
    dto = JobAssignmentCreateDTO.from_request()

    user = db.session.get(User, dto.user_id)
    if user is None or not user.is_active:
        abort(404, description="Target staff user not found or inactive.")

    if JobAssignment.query.filter_by(job_id=job.id, user_id=user.id).first() is not None:
        abort(409, description="User is already assigned to this job.")

    assignment = JobAssignment(
        job_id=job.id,
        user_id=user.id,
        assignment_role=dto.assignment_role,
        assigned_by_id=g.current_user.id,
    )
    db.session.add(assignment)
    db.session.flush()
    record_audit_log("job_assignment", "create", assignment.id, None, assignment.to_dict())
    db.session.commit()
    return jsonify(assignment.to_dict()), 201


@recruitment_bp.delete("/jobs/<int:job_id>/assignments/<int:user_id>")
@require_permission("jobs", "approve")
def remove_job_assignment(job_id: int, user_id: int):
    job = _get_job_or_404(job_id)
    assignment = JobAssignment.query.filter_by(job_id=job.id, user_id=user_id).first()
    if assignment is None:
        abort(404, description="Job assignment not found.")
    db.session.delete(assignment)
    record_audit_log("job_assignment", "delete", assignment.id, assignment.to_dict(), None)
    db.session.commit()
    return "", 204


@recruitment_bp.get("/jobs/<int:job_id>/matches")
@require_permission("candidates", "view")
def match_job_candidates(job_id: int):
    job = db.session.get(Job, job_id)
    if job is None or job.is_deleted:
        abort(404, description="Job not found.")
    matches = match_candidates_for_job(job)
    return jsonify({"items": matches, "count": len(matches)}), 200


# --- Candidates (Talent Pool) ---


@recruitment_bp.get("/candidates")
@require_permission("candidates", "view")
def list_candidates():
    query = apply_deleted_filter(Candidate.query, Candidate)
    limited = is_limited_only(g.current_user, "candidates")
    if g.permission_scope in ("assigned", "own"):
        query = (
            query.join(Application)
            .join(Job)
            .join(Client)
            .filter(Client.account_manager_id == g.current_user.id)
            .distinct()
        )

    status = request.args.get("status")
    if status:
        query = query.filter(Candidate.status == status)
    q = request.args.get("q")
    if q:
        pattern = f"%{q.strip()}%"
        query = query.filter(
            or_(
                Candidate.full_name.ilike(pattern),
                Candidate.email.ilike(pattern),
                Candidate.current_position.ilike(pattern),
            )
        )

    candidates = query.order_by(Candidate.id.desc()).all()
    return jsonify({"items": [c.to_dict(limited=limited) for c in candidates]}), 200


@recruitment_bp.post("/candidates")
@require_permission("candidates", "manage")
def create_candidate():
    dto = CandidateCreateDTO.from_request()
    norm_email = normalize_email(dto.email)
    norm_phone = normalize_phone(dto.phone)
    duplicates = find_duplicate_candidates(norm_email, norm_phone)
    if duplicates:
        return (
            jsonify(
                {
                    "error": "Conflict",
                    "message": "Duplicate candidate profile detected with matching email or phone.",
                    "status": 409,
                    "duplicates": [
                        {"id": d.id, "code": d.code, "full_name": d.full_name, "email": d.email, "phone": d.phone}
                        for d in duplicates
                    ],
                }
            ),
            409,
        )

    candidate = Candidate(
        code=generate_code(Candidate, "CAN"),
        full_name=dto.full_name,
        email=norm_email,
        phone=norm_phone,
        location=dto.location,
        current_position=dto.current_position,
        current_company=dto.current_company,
        experience_years=dto.experience_years,
        skills_json=dto.skills,
        education_json=dto.education,
        languages_json=dto.languages,
        preferences_json=dto.preferences,
        current_salary=dto.current_salary,
        expected_salary=dto.expected_salary,
        notice_period_days=dto.notice_period_days,
        availability_date=dto.availability_date,
        source=dto.source,
        consent_given=dto.consent_given,
        consent_at=datetime.now(timezone.utc) if dto.consent_given else None,
        retention_until=dto.retention_until,
        status="active",
        created_by_id=g.current_user.id,
    )
    db.session.add(candidate)
    db.session.flush()
    record_audit_log("candidate", "create", candidate.id, None, candidate.to_dict())
    db.session.commit()
    return jsonify(candidate.to_dict()), 201


@recruitment_bp.get("/candidates/<int:candidate_id>")
@require_permission("candidates", "view")
def get_candidate(candidate_id: int):
    candidate = db.session.get(Candidate, candidate_id)
    if candidate is None or candidate.is_deleted:
        abort(404, description="Candidate not found.")
    limited = is_limited_only(g.current_user, "candidates")
    if g.permission_scope in ("assigned", "own"):
        has_link = (
            Application.query.join(Job)
            .join(Client)
            .filter(
                Application.candidate_id == candidate.id,
                Client.account_manager_id == g.current_user.id,
            )
            .first()
            is not None
        )
        if not has_link:
            abort(403, description="Candidate is outside your assigned scope.")
    return jsonify(candidate.to_dict(limited=limited)), 200


@recruitment_bp.patch("/candidates/<int:candidate_id>")
@require_permission("candidates", "manage")
def update_candidate(candidate_id: int):
    candidate = db.session.get(Candidate, candidate_id)
    if candidate is None or candidate.is_deleted:
        abort(404, description="Candidate not found.")

    dto = CandidateUpdateDTO.from_request()
    before = candidate.to_dict()

    new_email = normalize_email(dto.email) if dto.has_field("email") else candidate.email
    new_phone = normalize_phone(dto.phone) if dto.has_field("phone") else candidate.phone
    if new_email != candidate.email or (new_phone and new_phone != candidate.phone):
        if find_duplicate_candidates(new_email, new_phone, exclude_id=candidate.id):
            abort(409, description="Another candidate already uses that email or phone.")
    candidate.email = new_email
    candidate.phone = new_phone

    apply_dto_updates(
        candidate,
        dto,
        {
            "full_name": "full_name",
            "location": "location",
            "current_position": "current_position",
            "current_company": "current_company",
            "current_salary": "current_salary",
            "expected_salary": "expected_salary",
            "source": "source",
            "status": "status",
            "experience_years": "experience_years",
            "notice_period_days": "notice_period_days",
            "skills": "skills_json",
            "education": "education_json",
            "languages": "languages_json",
            "preferences": "preferences_json",
        },
    )
    if dto.has_field("consent_given"):
        candidate.consent_given = bool(dto.consent_given)
        if candidate.consent_given and candidate.consent_at is None:
            candidate.consent_at = datetime.now(timezone.utc)

    after = candidate.to_dict()
    record_audit_log("candidate", "update", candidate.id, before, after)
    db.session.commit()
    return jsonify(after), 200


@recruitment_bp.post("/candidates/merge")
@require_permission("candidates", "manage")
def merge_candidate_profiles():
    dto = CandidateMergeDTO.from_request()
    source = db.session.get(Candidate, dto.source_candidate_id)
    target = db.session.get(Candidate, dto.target_candidate_id)
    if source is None or target is None or source.is_deleted or target.is_deleted:
        abort(404, description="Source or target candidate not found.")

    merged = merge_candidates(source, target, g.current_user)
    db.session.commit()
    return jsonify(merged.to_dict()), 200


@recruitment_bp.post("/candidates/<int:candidate_id>/documents")
@require_permission("candidates", "manage")
def add_candidate_document(candidate_id: int):
    candidate = db.session.get(Candidate, candidate_id)
    if candidate is None or candidate.is_deleted:
        abort(404, description="Candidate not found.")
    if request.files and "file" in request.files:
        filename, storage_key = save_uploaded_cv_file(
            request.files["file"], candidate.id, candidate_name=candidate.full_name
        )
        doc_type = str(request.form.get("doc_type") or "cv").strip() or "cv"
    else:
        dto = CandidateDocumentCreateDTO.from_request()
        doc_type = dto.doc_type
        filename = dto.filename
        storage_key = dto.storage_key

    doc = CandidateDocument(
        candidate_id=candidate.id,
        doc_type=doc_type,
        filename=filename,
        storage_key=storage_key,
        uploaded_by_id=g.current_user.id,
    )
    db.session.add(doc)
    db.session.flush()
    record_audit_log("candidate_document", "create", doc.id, None, doc.to_dict())
    db.session.commit()
    return jsonify(doc.to_dict()), 201


@recruitment_bp.get("/candidates/<int:candidate_id>/documents/<int:doc_id>/download")
def download_candidate_document(candidate_id: int, doc_id: int):
    """Download a candidate's stored CV or document (allowed for authorized staff or owning candidate)."""
    user = load_authenticated_user()
    if user.portal_type == "candidate":
        if user.candidate_id != candidate_id:
            abort(403, description="Access denied.")
    elif not (
        resolve_user_scope(user, "candidates", "view")
        or resolve_user_scope(user, "applications", "view")
    ):
        abort(403, description="Permission denied to download candidate documents.")

    doc = CandidateDocument.query.filter_by(id=doc_id, candidate_id=candidate_id).first()
    if doc is None:
        abort(404, description="Candidate document not found.")
    return serve_candidate_document_download(doc)


# --- Applications (ATS & Kanban) ---


def _build_application_query():
    query = apply_deleted_filter(scope_applications_query(Application.query), Application)

    for arg, col in (
        ("job_id", Application.job_id),
        ("candidate_id", Application.candidate_id),
        ("recruiter_id", Application.assigned_recruiter_id),
        ("stage", Application.stage),
    ):
        val = request.args.get(arg)
        if val:
            query = query.filter(col == val)

    client_id = request.args.get("client_id")
    if client_id:
        query = query.join(Job, Application.job_id == Job.id).filter(Job.client_id == client_id)

    date_from = request.args.get("date_from")
    if date_from:
        query = query.filter(Application.created_at >= parse_iso_datetime(date_from, "date_from"))
    date_to = request.args.get("date_to")
    if date_to:
        query = query.filter(Application.created_at <= parse_iso_datetime(date_to, "date_to"))

    return query


@recruitment_bp.get("/applications")
@require_permission("applications", "view")
def list_applications():
    apps = _build_application_query().order_by(Application.id.desc()).all()
    return jsonify({"items": [a.to_dict() for a in apps]}), 200


@recruitment_bp.get("/applications/kanban")
@require_permission("applications", "view")
def get_applications_kanban():
    apps = _build_application_query().order_by(Application.updated_at.desc()).all()
    columns: dict[str, list[dict]] = {stage: [] for stage in KANBAN_STAGES}
    for app_item in apps:
        if app_item.stage in columns:
            columns[app_item.stage].append(app_item.to_dict())
    return jsonify({"columns": columns, "total": len(apps)}), 200


@recruitment_bp.post("/applications")
@require_permission("applications", "manage")
def create_application():
    dto = ApplicationCreateDTO.from_request()

    job = _get_job_or_404(dto.job_id)
    if job.status not in ("open", "in_progress", "partially_filled"):
        abort(400, description=f"Cannot apply to a job in '{job.status}' status.")
    if job.filled_count >= job.headcount and not job.allow_overfill:
        abort(400, description="Job headcount is already filled.")

    candidate = db.session.get(Candidate, dto.candidate_id)
    if candidate is None or candidate.is_deleted:
        abort(404, description="Candidate not found.")
    if candidate.status != "active":
        abort(400, description=f"Cannot create application for '{candidate.status}' candidate.")

    if Application.query.filter_by(job_id=job.id, candidate_id=candidate.id).first() is not None:
        abort(409, description="Candidate already has an application for this job.")

    app_record = Application(
        job_id=job.id,
        candidate_id=candidate.id,
        assigned_recruiter_id=dto.assigned_recruiter_id or g.current_user.id,
        stage="applied",
        evaluation_notes=dto.evaluation_notes,
        internal_notes=dto.internal_notes,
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
            notes="Application created",
        )
    )
    if job.status == "open":
        job.status = "in_progress"

    record_audit_log("application", "create", app_record.id, None, app_record.to_dict())
    emit_domain_event(
        "ApplicationCreated",
        "application",
        app_record.id,
        {"assigned_to_id": app_record.assigned_recruiter_id},
        idempotency_key=f"app-created-{app_record.id}",
    )
    db.session.commit()
    return jsonify(app_record.to_dict(include_history=True)), 201


@recruitment_bp.get("/applications/<int:application_id>")
@require_permission("applications", "view")
def get_application(application_id: int):
    app_record = db.session.get(Application, application_id)
    if app_record is None or app_record.is_deleted:
        abort(404, description="Application not found.")
    check_application_access(app_record)
    return jsonify(app_record.to_dict(include_history=True)), 200


@recruitment_bp.post("/applications/<int:application_id>/transition")
@require_permission("applications", "manage")
def transition_application(application_id: int):
    app_record = db.session.get(Application, application_id)
    if app_record is None or app_record.is_deleted:
        abort(404, description="Application not found.")
    check_application_access(app_record)

    dto = ApplicationTransitionDTO.from_request()
    updated = transition_application_stage(
        app_record,
        target_stage=dto.stage,
        actor=g.current_user,
        reason=dto.reason,
        notes=dto.notes,
    )
    if dto.has_field("evaluation_notes"):
        updated.evaluation_notes = dto.evaluation_notes or ""
    if dto.has_field("internal_notes"):
        updated.internal_notes = dto.internal_notes or ""

    db.session.commit()
    return jsonify(updated.to_dict(include_history=True)), 200
