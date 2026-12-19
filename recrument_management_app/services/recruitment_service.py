"""Core recruitment services: duplicate detection, candidate merge, job matching, ATS transitions."""

from datetime import datetime, timezone
import re
from typing import Any

from flask import abort
from sqlalchemy import or_

from recrument_management_app.extensions import db
from recrument_management_app.models.foundation import Organization, Role, User
from recrument_management_app.models.recruitment import (
    Application,
    ApplicationHistory,
    Candidate,
    Job,
    Location,
)
from recrument_management_app.services.audit import record_audit_log
from recrument_management_app.services.crm_service import generate_code
from recrument_management_app.services.events import emit_domain_event
from recrument_management_app.services.state_machine import (
    APPLICATION_OUTCOME_STAGES,
    APPLICATION_TRANSITIONS,
    JOB_TRANSITIONS,
    validate_transition,
)


def resolve_job_by_ref(
    job_ref: int | str,
    *,
    include_deleted: bool = False,
) -> Job | None:
    """Resolve a Job by primary numeric id or UUID string."""
    query = Job.query
    if not include_deleted:
        query = query.filter(Job.deleted_at.is_(None))

    if isinstance(job_ref, int):
        if job_ref <= 0 or job_ref > 2_147_483_647:
            return None
        return query.filter(Job.id == job_ref).first()

    raw = str(job_ref or "").strip()
    if not raw:
        return None
    if raw.isdigit():
        numeric_id = int(raw)
        if numeric_id <= 0 or numeric_id > 2_147_483_647:
            return None
        return query.filter(Job.id == numeric_id).first()

    return query.filter(Job.uuid == raw.lower()).first()


def normalize_email(email: str) -> str:
    return email.strip().lower()


def normalize_phone(phone: str) -> str:
    return re.sub(r"[\s\-().]", "", phone.strip())


def find_duplicate_candidates(
    email: str, phone: str = "", exclude_id: int | None = None
) -> list[Candidate]:
    """Find existing non-archived candidates matching email or phone."""
    norm_email = normalize_email(email)
    norm_phone = normalize_phone(phone) if phone else ""

    conditions = [Candidate.email == norm_email]
    if norm_phone:
        conditions.append(Candidate.phone == norm_phone)

    query = Candidate.query.filter(
        Candidate.status != "archived", Candidate.deleted_at.is_(None)
    ).filter(or_(*conditions))
    if exclude_id is not None:
        query = query.filter(Candidate.id != exclude_id)
    return query.all()


def merge_candidates(source: Candidate, target: Candidate, actor: User) -> Candidate:
    """Merge duplicate source candidate into target candidate and archive source."""
    if source.id == target.id:
        abort(400, description="source_candidate_id and target_candidate_id must differ.")
    if source.status == "archived":
        abort(400, description="Source candidate is already archived.")

    before_target = target.to_dict()

    # Merge unique skills preserving order
    existing_skills = {s.lower(): s for s in target.skills_json}
    merged_skills = list(target.skills_json)
    for skill in source.skills_json:
        if skill.lower() not in existing_skills:
            existing_skills[skill.lower()] = skill
            merged_skills.append(skill)
    target.skills_json = merged_skills

    # Move documents
    for doc in list(source.documents):
        doc.candidate_id = target.id

    # Move non-conflicting applications
    target_job_ids = {app.job_id for app in target.applications}
    moved_app_ids = []
    for app in list(source.applications):
        if app.job_id not in target_job_ids:
            app.candidate_id = target.id
            moved_app_ids.append(app.id)

    source.status = "archived"
    db.session.flush()

    record_audit_log(
        "candidate",
        "merge",
        target.id,
        before_target,
        target.to_dict(),
        actor_user_id=actor.id,
        notes=f"Merged candidate {source.id} into {target.id}; moved applications {moved_app_ids}",
    )
    return target


def match_candidates_for_job(job: Job) -> list[dict[str, Any]]:
    """Score and rank active talent-pool candidates against a Job's requirements."""
    job_skills = {s.strip().lower() for s in job.required_skills_json if s.strip()}
    candidates = (
        Candidate.query.filter(Candidate.status == "active", Candidate.deleted_at.is_(None))
        .order_by(Candidate.id.desc())
        .all()
    )

    results = []
    for cand in candidates:
        cand_skills = {s.strip().lower() for s in cand.skills_json if s.strip()}
        matched_skills = sorted(job_skills & cand_skills)
        score = 0
        if job_skills:
            score += int((len(matched_skills) / len(job_skills)) * 60)
        else:
            score += 40

        if cand.experience_years >= job.experience_years:
            score += 20
        elif job.experience_years > 0:
            score += int((cand.experience_years / job.experience_years) * 20)

        loc_target = (job.province_city or job.location or "").lower()
        if loc_target and cand.location and (
            loc_target in cand.location.lower() or cand.location.lower() in loc_target
        ):
            score += 10
        if (
            job.salary_max is not None
            and cand.expected_salary is not None
            and cand.expected_salary <= job.salary_max
        ):
            score += 10

        results.append(
            {
                "candidate": cand.to_dict(),
                "match_score": min(score, 100),
                "matched_skills": matched_skills,
            }
        )

    results.sort(key=lambda r: r["match_score"], reverse=True)
    return results


def transition_application_stage(
    application: Application,
    target_stage: str,
    actor: User,
    reason: str = "",
    notes: str = "",
) -> Application:
    """Validate and apply an ATS stage transition, recording immutable ApplicationHistory."""
    validate_transition(APPLICATION_TRANSITIONS, application.stage, target_stage, "application")
    if target_stage == application.stage:
        abort(400, description=f"Application is already in stage '{target_stage}'.")

    if target_stage in APPLICATION_OUTCOME_STAGES and not reason.strip():
        abort(400, description=f"reason is required when transitioning to '{target_stage}'.")

    from_stage = application.stage
    application.stage = target_stage
    if target_stage in APPLICATION_OUTCOME_STAGES:
        application.rejection_reason = reason.strip()
    if target_stage in {"submitted", "interviewing", "offered", "accepted", "placed"}:
        application.is_client_visible = True

    history = ApplicationHistory(
        application_id=application.id,
        from_stage=from_stage,
        to_stage=target_stage,
        changed_by_id=actor.id,
        reason=reason.strip(),
        notes=notes,
    )
    db.session.add(history)
    db.session.flush()

    record_audit_log(
        "application",
        "transition",
        application.id,
        {"stage": from_stage},
        {"stage": target_stage, "reason": reason.strip()},
        actor_user_id=actor.id,
    )
    if target_stage == "shortlisted":
        emit_domain_event(
            "CandidateShortlisted",
            "application",
            application.id,
            {"assigned_to_id": application.assigned_recruiter_id},
            idempotency_key=f"app-shortlisted-{application.id}",
        )
    return application


def transition_job_status(job: Job, target_status: str, actor: User) -> Job:
    """Validate and apply a Job status transition with audit logging."""
    validate_transition(JOB_TRANSITIONS, job.status, target_status, "job")
    before = {"status": job.status}
    job.status = target_status
    db.session.flush()
    record_audit_log(
        "job",
        "status_change",
        job.id,
        before,
        {"status": job.status},
        actor_user_id=actor.id,
    )
    return job


def resolve_job_location(dto: Any, existing_job: Job | None = None) -> dict[str, Any]:
    """Resolve location_id, province_city, district, address_detail, and formatted location."""
    loc_id = dto.location_id if dto.has_field("location_id") else (
        existing_job.location_id if existing_job else None
    )
    province_city = existing_job.province_city if existing_job else ""
    district = existing_job.district if existing_job else ""
    address_detail = existing_job.address_detail if existing_job else ""

    if dto.has_field("location_id"):
        if loc_id is not None:
            loc = db.session.get(Location, loc_id)
            if loc is None or loc.is_deleted:
                abort(404, description="Location not found.")
            if not loc.is_active:
                abort(400, description="Selected location is inactive.")
            province_city = loc.province_city
            district = loc.district
            address_detail = loc.address_detail
        else:
            province_city = ""
            district = ""
            address_detail = ""

    if dto.has_field("province_city"):
        province_city = dto.province_city or ""
    if dto.has_field("district"):
        district = dto.district or ""
    if dto.has_field("address_detail"):
        address_detail = dto.address_detail or ""

    if dto.has_field("location") and dto.location:
        formatted = dto.location
    else:
        parts = [p for p in (address_detail, district, province_city) if p]
        formatted = ", ".join(parts) if parts else (existing_job.location if existing_job else "")

    return {
        "location_id": loc_id,
        "province_city": province_city,
        "district": district,
        "address_detail": address_detail,
        "location": formatted,
    }


def create_candidate_portal_account(
    *,
    full_name: str,
    email: str,
    phone: str,
    password: str,
    source: str,
    consent_given: bool = True,
    location: str = "",
    current_position: str = "",
    experience_years: int = 0,
    skills: list[str] | None = None,
    telegram_user_id: int | None = None,
    telegram_username: str = "",
    avatar_url: str = "",
) -> tuple[Candidate, User]:
    """Create and flush a linked Candidate + candidate_portal User pair."""
    org = Organization.query.first()
    role = Role.query.filter_by(name="candidate_portal").first()
    if org is None or role is None:
        abort(500, description="System baseline roles/organization are not initialized.")

    clean_avatar = (avatar_url or "").strip()[:500]
    candidate = Candidate(
        code=generate_code(Candidate, "CAN"),
        full_name=full_name,
        email=email,
        phone=phone,
        location=location,
        current_position=current_position,
        experience_years=experience_years,
        skills_json=skills or [],
        source=source,
        consent_given=consent_given,
        consent_at=datetime.now(timezone.utc) if consent_given else None,
        telegram_user_id=telegram_user_id,
        telegram_username=telegram_username,
        telegram_chat_id=telegram_user_id,
        avatar_url=clean_avatar,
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
        telegram_user_id=telegram_user_id,
        telegram_username=telegram_username,
        avatar_url=clean_avatar,
        is_active=True,
    )
    user.set_password(password)
    db.session.add(user)
    db.session.flush()
    return candidate, user
