"""Core Recruitment & ATS endpoints: Jobs, Assignments, Candidates, Applications, Kanban."""

from datetime import datetime, timezone

from flask import Blueprint, abort, g, jsonify, request
from sqlalchemy import or_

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
)
from recrument_management_app.routes.helpers import get_json_object, require_fields
from recrument_management_app.security.rbac import (
    is_limited_only,
    require_permission,
    resolve_user_scope,
)
from recrument_management_app.services.audit import record_audit_log
from recrument_management_app.services.crm_service import (
    generate_code,
    parse_iso_date,
    parse_iso_datetime,
    validate_fee,
)
from recrument_management_app.services.recruitment_service import (
    find_duplicate_candidates,
    match_candidates_for_job,
    merge_candidates,
    normalize_email,
    normalize_phone,
    transition_application_stage,
    transition_job_status,
)
from recrument_management_app.services.state_machine import (
    CANDIDATE_STATUSES,
    JOB_TRANSITIONS,
    KANBAN_STAGES,
)

recruitment_bp = Blueprint("recruitment", __name__)


def _check_job_access(job: Job) -> None:
    if g.permission_scope == "all":
        return
    role_name = g.current_user.role.name if g.current_user.role else ""
    if role_name == "sales":
        client = db.session.get(Client, job.client_id)
        if client is None or client.account_manager_id != g.current_user.id:
            abort(403, description="Job is outside your assigned client scope.")
        return
    if g.permission_scope in ("assigned", "own"):
        assigned = JobAssignment.query.filter_by(
            job_id=job.id, user_id=g.current_user.id
        ).first()
        if assigned is None:
            abort(403, description="Job is not assigned to you.")


def _get_job_or_404(job_id: int) -> Job:
    job = db.session.get(Job, job_id)
    if job is None:
        abort(404, description="Job not found.")
    _check_job_access(job)
    return job


def _check_application_access(app_record: Application) -> None:
    if g.permission_scope == "all":
        return
    role_name = g.current_user.role.name if g.current_user.role else ""
    if role_name == "sales":
        client = db.session.get(Client, app_record.job.client_id)
        if client is None or client.account_manager_id != g.current_user.id:
            abort(403, description="Application is outside your assigned client scope.")
        return
    if g.permission_scope in ("assigned", "own"):
        if app_record.assigned_recruiter_id == g.current_user.id:
            return
        assigned = JobAssignment.query.filter_by(
            job_id=app_record.job_id, user_id=g.current_user.id
        ).first()
        if assigned is None:
            abort(403, description="Application is outside your assigned job scope.")


# --- Jobs & Assignments ---


@recruitment_bp.get("/jobs")
@require_permission("jobs", "view")
def list_jobs():
    query = Job.query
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

    jobs = query.order_by(Job.id.desc()).all()
    return jsonify({"items": [j.to_dict(include_assignments=True) for j in jobs]}), 200


@recruitment_bp.post("/jobs")
@require_permission("jobs", "create")
def create_job():
    payload = get_json_object()
    require_fields(payload, ("client_id", "agreement_id", "title"))

    client = db.session.get(Client, payload["client_id"])
    if client is None:
        abort(404, description="Client not found.")
    if g.permission_scope in ("assigned", "own") and client.account_manager_id != g.current_user.id:
        abort(403, description="Client is outside your assigned scope.")

    agreement = db.session.get(Agreement, payload["agreement_id"])
    if agreement is None or agreement.client_id != client.id:
        abort(400, description="Agreement does not belong to the specified client.")
    if agreement.status != "active":
        abort(400, description="Job requests must reference an active agreement.")

    headcount = int(payload.get("headcount", 1))
    if headcount < 1:
        abort(400, description="headcount must be at least 1.")

    salary_min = payload.get("salary_min")
    salary_max = payload.get("salary_max")
    if salary_min is not None and salary_max is not None and float(salary_max) < float(salary_min):
        abort(400, description="salary_max cannot be less than salary_min.")

    fee_override_type = payload.get("fee_override_type")
    fee_override_value = payload.get("fee_override_value")
    if fee_override_type is not None:
        fee_override_value = validate_fee(fee_override_type, fee_override_value or 0)

    job = Job(
        job_code=generate_code(Job, "JOB"),
        client_id=client.id,
        agreement_id=agreement.id,
        title=payload["title"],
        department=payload.get("department", ""),
        employment_type=payload.get("employment_type", "full_time"),
        headcount=headcount,
        allow_overfill=bool(payload.get("allow_overfill", False)),
        salary_min=float(salary_min) if salary_min is not None else None,
        salary_max=float(salary_max) if salary_max is not None else None,
        currency=payload.get("currency", agreement.currency),
        location=payload.get("location", ""),
        experience_years=int(payload.get("experience_years", 0)),
        required_skills_json=payload.get("required_skills", []),
        priority=payload.get("priority", "medium"),
        expected_joining_date=parse_iso_date(
            payload["expected_joining_date"], "expected_joining_date"
        )
        if payload.get("expected_joining_date")
        else None,
        deadline=parse_iso_date(payload["deadline"], "deadline")
        if payload.get("deadline")
        else None,
        description=payload.get("description", ""),
        fee_override_type=fee_override_type,
        fee_override_value=fee_override_value,
        status="draft",
        is_public=bool(payload.get("is_public", False)),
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

    payload = get_json_object()
    before = job.to_dict()

    if "status" in payload and payload["status"] != job.status:
        target_status = payload["status"]
        if target_status == "open" and not can_approve:
            abort(403, description="Only managers or admins can approve jobs to open.")
        transition_job_status(job, target_status, g.current_user)

    for field in (
        "title",
        "department",
        "employment_type",
        "location",
        "priority",
        "description",
        "is_public",
    ):
        if field in payload:
            setattr(job, field, payload[field])
    if "required_skills" in payload:
        job.required_skills_json = payload["required_skills"]
    if "headcount" in payload:
        hc = int(payload["headcount"])
        if hc < job.filled_count and not job.allow_overfill:
            abort(400, description="headcount cannot be less than already filled_count.")
        job.headcount = hc
    if "experience_years" in payload:
        job.experience_years = int(payload["experience_years"])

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


@recruitment_bp.post("/jobs/<int:job_id>/assignments")
@require_permission("jobs", "approve")
def assign_job_recruiter(job_id: int):
    job = _get_job_or_404(job_id)
    payload = get_json_object()
    require_fields(payload, ("user_id",))

    user = db.session.get(User, payload["user_id"])
    if user is None or not user.is_active:
        abort(404, description="Target staff user not found or inactive.")

    assignment_role = payload.get("assignment_role", "recruiter")
    if assignment_role not in ("manager", "recruiter"):
        abort(400, description="assignment_role must be 'manager' or 'recruiter'.")

    existing = JobAssignment.query.filter_by(job_id=job.id, user_id=user.id).first()
    if existing is not None:
        abort(409, description="User is already assigned to this job.")

    assignment = JobAssignment(
        job_id=job.id,
        user_id=user.id,
        assignment_role=assignment_role,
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
    if job is None:
        abort(404, description="Job not found.")
    matches = match_candidates_for_job(job)
    return jsonify({"items": matches, "count": len(matches)}), 200


# --- Candidates (Talent Pool) ---


@recruitment_bp.get("/candidates")
@require_permission("candidates", "view")
def list_candidates():
    query = Candidate.query
    limited = is_limited_only(g.current_user, "candidates")
    if g.permission_scope in ("assigned", "own"):
        # Sales sees only candidates who have applications on their assigned clients' jobs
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
    payload = get_json_object()
    require_fields(payload, ("full_name", "email"))

    norm_email = normalize_email(payload["email"])
    norm_phone = normalize_phone(payload.get("phone", ""))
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

    consent_given = bool(payload.get("consent_given", False))
    candidate = Candidate(
        code=generate_code(Candidate, "CAN"),
        full_name=payload["full_name"],
        email=norm_email,
        phone=norm_phone,
        location=payload.get("location", ""),
        current_position=payload.get("current_position", ""),
        current_company=payload.get("current_company", ""),
        experience_years=int(payload.get("experience_years", 0)),
        skills_json=payload.get("skills", []),
        education_json=payload.get("education", []),
        languages_json=payload.get("languages", []),
        preferences_json=payload.get("preferences", {}),
        current_salary=payload.get("current_salary"),
        expected_salary=payload.get("expected_salary"),
        notice_period_days=int(payload.get("notice_period_days", 0)),
        availability_date=parse_iso_date(payload["availability_date"], "availability_date")
        if payload.get("availability_date")
        else None,
        source=payload.get("source", ""),
        consent_given=consent_given,
        consent_at=datetime.now(timezone.utc) if consent_given else None,
        retention_until=parse_iso_date(payload["retention_until"], "retention_until")
        if payload.get("retention_until")
        else None,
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
    if candidate is None:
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
    if candidate is None:
        abort(404, description="Candidate not found.")

    payload = get_json_object()
    before = candidate.to_dict()

    if "status" in payload and payload["status"] not in CANDIDATE_STATUSES:
        abort(400, description=f"Invalid candidate status '{payload['status']}'.")

    new_email = normalize_email(payload["email"]) if "email" in payload else candidate.email
    new_phone = normalize_phone(payload["phone"]) if "phone" in payload else candidate.phone
    if new_email != candidate.email or (new_phone and new_phone != candidate.phone):
        dups = find_duplicate_candidates(new_email, new_phone, exclude_id=candidate.id)
        if dups:
            abort(409, description="Another candidate already uses that email or phone.")
    candidate.email = new_email
    candidate.phone = new_phone

    for field in (
        "full_name",
        "location",
        "current_position",
        "current_company",
        "current_salary",
        "expected_salary",
        "source",
        "status",
    ):
        if field in payload:
            setattr(candidate, field, payload[field])
    for json_field, model_attr in (
        ("skills", "skills_json"),
        ("education", "education_json"),
        ("languages", "languages_json"),
        ("preferences", "preferences_json"),
    ):
        if json_field in payload:
            setattr(candidate, model_attr, payload[json_field])
    if "experience_years" in payload:
        candidate.experience_years = int(payload["experience_years"])
    if "notice_period_days" in payload:
        candidate.notice_period_days = int(payload["notice_period_days"])
    if "consent_given" in payload:
        candidate.consent_given = bool(payload["consent_given"])
        if candidate.consent_given and candidate.consent_at is None:
            candidate.consent_at = datetime.now(timezone.utc)

    after = candidate.to_dict()
    record_audit_log("candidate", "update", candidate.id, before, after)
    db.session.commit()
    return jsonify(after), 200


@recruitment_bp.post("/candidates/merge")
@require_permission("candidates", "manage")
def merge_candidate_profiles():
    payload = get_json_object()
    require_fields(payload, ("source_candidate_id", "target_candidate_id"))
    source = db.session.get(Candidate, payload["source_candidate_id"])
    target = db.session.get(Candidate, payload["target_candidate_id"])
    if source is None or target is None:
        abort(404, description="Source or target candidate not found.")

    merged = merge_candidates(source, target, g.current_user)
    db.session.commit()
    return jsonify(merged.to_dict()), 200


@recruitment_bp.post("/candidates/<int:candidate_id>/documents")
@require_permission("candidates", "manage")
def add_candidate_document(candidate_id: int):
    candidate = db.session.get(Candidate, candidate_id)
    if candidate is None:
        abort(404, description="Candidate not found.")
    payload = get_json_object()
    require_fields(payload, ("filename", "storage_key"))
    doc_type = payload.get("doc_type", "cv")
    if doc_type not in ("cv", "certificate", "portfolio"):
        abort(400, description="doc_type must be cv, certificate, or portfolio.")

    doc = CandidateDocument(
        candidate_id=candidate.id,
        doc_type=doc_type,
        filename=payload["filename"],
        storage_key=payload["storage_key"],
        uploaded_by_id=g.current_user.id,
    )
    db.session.add(doc)
    db.session.flush()
    record_audit_log("candidate_document", "create", doc.id, None, doc.to_dict())
    db.session.commit()
    return jsonify(doc.to_dict()), 201


# --- Applications (ATS & Kanban) ---


def _build_application_query():
    query = Application.query
    if g.permission_scope in ("assigned", "own"):
        role_name = g.current_user.role.name if g.current_user.role else ""
        if role_name == "sales":
            query = (
                query.join(Job)
                .join(Client)
                .filter(Client.account_manager_id == g.current_user.id)
            )
        else:
            assigned_job_ids = db.session.query(JobAssignment.job_id).filter_by(
                user_id=g.current_user.id
            )
            query = query.filter(
                or_(
                    Application.assigned_recruiter_id == g.current_user.id,
                    Application.job_id.in_(assigned_job_ids),
                )
            )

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
    payload = get_json_object()
    require_fields(payload, ("job_id", "candidate_id"))

    job = _get_job_or_404(payload["job_id"])
    if job.status not in ("open", "in_progress", "partially_filled"):
        abort(400, description=f"Cannot apply to a job in '{job.status}' status.")
    if job.filled_count >= job.headcount and not job.allow_overfill:
        abort(400, description="Job headcount is already filled.")

    candidate = db.session.get(Candidate, payload["candidate_id"])
    if candidate is None:
        abort(404, description="Candidate not found.")
    if candidate.status != "active":
        abort(400, description=f"Cannot create application for '{candidate.status}' candidate.")

    existing = Application.query.filter_by(job_id=job.id, candidate_id=candidate.id).first()
    if existing is not None:
        abort(409, description="Candidate already has an application for this job.")

    assigned_recruiter_id = payload.get("assigned_recruiter_id") or g.current_user.id
    app_record = Application(
        job_id=job.id,
        candidate_id=candidate.id,
        assigned_recruiter_id=assigned_recruiter_id,
        stage="applied",
        evaluation_notes=payload.get("evaluation_notes", ""),
        internal_notes=payload.get("internal_notes", ""),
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
    db.session.commit()
    return jsonify(app_record.to_dict(include_history=True)), 201


@recruitment_bp.get("/applications/<int:application_id>")
@require_permission("applications", "view")
def get_application(application_id: int):
    app_record = db.session.get(Application, application_id)
    if app_record is None:
        abort(404, description="Application not found.")
    _check_application_access(app_record)
    return jsonify(app_record.to_dict(include_history=True)), 200


@recruitment_bp.post("/applications/<int:application_id>/transition")
@require_permission("applications", "manage")
def transition_application(application_id: int):
    app_record = db.session.get(Application, application_id)
    if app_record is None:
        abort(404, description="Application not found.")
    _check_application_access(app_record)

    payload = get_json_object()
    require_fields(payload, ("stage",))

    updated = transition_application_stage(
        app_record,
        target_stage=payload["stage"],
        actor=g.current_user,
        reason=payload.get("reason", ""),
        notes=payload.get("notes", ""),
    )
    if "evaluation_notes" in payload:
        updated.evaluation_notes = payload["evaluation_notes"]
    if "internal_notes" in payload:
        updated.internal_notes = payload["internal_notes"]

    db.session.commit()
    return jsonify(updated.to_dict(include_history=True)), 200
