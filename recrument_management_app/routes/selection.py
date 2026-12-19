"""Selection & Placement endpoints: Interviews, Feedback, Versioned Offers, and Placements."""

from datetime import datetime, timezone

from flask import Blueprint, abort, g, jsonify, request

from recrument_management_app.dtos.base import apply_dto_updates
from recrument_management_app.dtos.selection import (
    InterviewCreateDTO,
    InterviewFeedbackCreateDTO,
    InterviewUpdateDTO,
    OfferCreateDTO,
    OfferRespondDTO,
    PlacementCreateDTO,
    PlacementUpdateDTO,
)
from recrument_management_app.extensions import db
from recrument_management_app.models.crm import Client, ClientContact
from recrument_management_app.models.recruitment import Application, Job, JobAssignment
from recrument_management_app.models.selection import (
    Interview,
    InterviewFeedback,
    Offer,
    Placement,
)
from recrument_management_app.security.rbac import is_limited_only, require_permission
from recrument_management_app.security.scopes import (
    check_application_access,
    scope_applications_query,
)
from recrument_management_app.services.audit import record_audit_log
from recrument_management_app.services.events import (
    emit_domain_event,
    flush_deferred_domain_effects,
)
from recrument_management_app.services.recruitment_service import transition_application_stage
from recrument_management_app.services.selection_service import (
    confirm_placement,
    create_offer_version,
    respond_to_offer,
)
from recrument_management_app.services.soft_delete import apply_deleted_filter
from recrument_management_app.services.state_machine import (
    INTERVIEW_TRANSITIONS,
    OFFER_TRANSITIONS,
    PLACEMENT_TRANSITIONS,
    validate_transition,
)

selection_bp = Blueprint("selection", __name__)


def _get_scoped_application(application_id: int) -> Application:
    app_record = db.session.get(Application, application_id)
    if app_record is None or app_record.is_deleted:
        abort(404, description="Application not found.")
    check_application_access(app_record)
    return app_record


# --- Interviews & Feedback ---


@selection_bp.get("/interviews")
@require_permission("interviews", "view")
def list_interviews():
    scoped_app_ids = scope_applications_query(
        db.session.query(Application.id).filter(Application.deleted_at.is_(None))
    )
    query = apply_deleted_filter(
        Interview.query.filter(Interview.application_id.in_(scoped_app_ids)), Interview
    )

    for arg, col in (
        ("application_id", Interview.application_id),
        ("status", Interview.status),
        ("result", Interview.result),
    ):
        val = request.args.get(arg)
        if val:
            query = query.filter(col == val)

    interviews = query.order_by(Interview.scheduled_at.asc()).all()
    return jsonify({"items": [i.to_dict() for i in interviews]}), 200


def _resolve_interview_contact(
    app_record: Application,
    client_contact_id: int | None,
    contact_name: str = "",
    contact_phone: str = "",
    contact_position: str = "",
    fallback_primary: bool = True,
) -> tuple[int | None, str, str, str]:
    """Resolve the single company contact person assigned to an interview."""
    job = db.session.get(Job, app_record.job_id) if app_record.job_id else None
    client_id = job.client_id if job else None

    if client_contact_id is not None:
        contact = db.session.get(ClientContact, client_contact_id)
        if contact is None or contact.is_deleted:
            abort(404, description="Selected client contact was not found.")
        if client_id is not None and contact.client_id != client_id:
            abort(400, description="Selected contact does not belong to the job's company.")
        return contact.id, contact.name, contact.phone, contact.title

    if contact_name.strip() or contact_phone.strip() or contact_position.strip():
        return None, contact_name.strip(), contact_phone.strip(), contact_position.strip()

    if fallback_primary and client_id is not None:
        client = db.session.get(Client, client_id)
        if client is not None and not client.is_deleted:
            active_contacts = [c for c in client.contacts if not c.is_deleted and c.is_active]
            active_contacts.sort(key=lambda c: (not c.is_primary, c.id or 0))
            if active_contacts:
                c = active_contacts[0]
                return c.id, c.name, c.phone, c.title
            if client.contact_person or client.contact_phone or client.contact_position:
                return None, client.contact_person, client.contact_phone, client.contact_position

    return None, "", "", ""


@selection_bp.post("/interviews")
@require_permission("interviews", "manage")
def create_interview():
    dto = InterviewCreateDTO.from_request()
    app_record = _get_scoped_application(dto.application_id)
    if app_record.stage not in ("submitted", "interviewing"):
        abort(
            400,
            description=(
                f"Application must be in 'submitted' or 'interviewing' stage to schedule interview "
                f"(currently '{app_record.stage}')."
            ),
        )

    c_id, c_name, c_phone, c_pos = _resolve_interview_contact(
        app_record,
        dto.client_contact_id,
        dto.contact_name,
        dto.contact_phone,
        dto.contact_position,
        fallback_primary=True,
    )

    interview = Interview(
        application_id=app_record.id,
        round_name=dto.round_name,
        interview_type=dto.interview_type,
        scheduled_at=dto.scheduled_at,
        timezone=dto.timezone,
        location_or_link=dto.location_or_link,
        interviewer_names_json=dto.interviewer_names,
        client_contact_id=c_id,
        contact_name=c_name,
        contact_phone=c_phone,
        contact_position=c_pos,
        status="scheduled",
        result="pending",
        created_by_id=g.current_user.id,
    )
    db.session.add(interview)
    db.session.flush()

    if app_record.stage == "submitted":
        transition_application_stage(
            app_record, "interviewing", g.current_user, notes=f"Scheduled {dto.round_name} interview"
        )

    record_audit_log("interview", "create", interview.id, None, interview.to_dict())
    emit_domain_event(
        "InterviewScheduled",
        "interview",
        interview.id,
        {"assigned_to_id": app_record.assigned_recruiter_id},
        idempotency_key=f"interview-scheduled-{interview.id}",
    )
    db.session.commit()
    flush_deferred_domain_effects()
    payload = interview.to_dict()
    notifications = getattr(g, "_last_interview_notifications", None)
    if notifications is not None:
        payload["notifications"] = notifications
    return jsonify(payload), 201


@selection_bp.get("/interviews/<int:interview_id>")
@require_permission("interviews", "view")
def get_interview(interview_id: int):
    interview = db.session.get(Interview, interview_id)
    if interview is None or interview.is_deleted:
        abort(404, description="Interview not found.")
    _get_scoped_application(interview.application_id)
    return jsonify(interview.to_dict()), 200


@selection_bp.patch("/interviews/<int:interview_id>")
@require_permission("interviews", "manage")
def update_interview(interview_id: int):
    interview = db.session.get(Interview, interview_id)
    if interview is None or interview.is_deleted:
        abort(404, description="Interview not found.")
    _get_scoped_application(interview.application_id)

    dto = InterviewUpdateDTO.from_request()
    before = interview.to_dict()

    if dto.has_field("status") and dto.status != interview.status:
        validate_transition(INTERVIEW_TRANSITIONS, interview.status, dto.status, "interview")
        interview.status = dto.status

    if dto.has_field("scheduled_at") and not dto.has_field("status") and interview.status == "scheduled":
        interview.status = "rescheduled"

    apply_dto_updates(
        interview,
        dto,
        {
            "scheduled_at": "scheduled_at",
            "result": "result",
            "timezone": "timezone",
            "location_or_link": "location_or_link",
            "round_name": "round_name",
            "interview_type": "interview_type",
            "interviewer_names": "interviewer_names_json",
        },
    )

    if (
        dto.has_field("client_contact_id")
        or dto.has_field("contact_name")
        or dto.has_field("contact_phone")
        or dto.has_field("contact_position")
    ):
        app_record = _get_scoped_application(interview.application_id)
        c_id, c_name, c_phone, c_pos = _resolve_interview_contact(
            app_record,
            dto.client_contact_id,
            dto.contact_name or "",
            dto.contact_phone or "",
            dto.contact_position or "",
            fallback_primary=False,
        )
        interview.client_contact_id = c_id
        interview.contact_name = c_name
        interview.contact_phone = c_phone
        interview.contact_position = c_pos

    after = interview.to_dict()
    record_audit_log("interview", "update", interview.id, before, after)
    db.session.commit()
    return jsonify(after), 200


@selection_bp.post("/interviews/<int:interview_id>/feedback")
@require_permission("interviews", "manage")
def add_interview_feedback(interview_id: int):
    interview = db.session.get(Interview, interview_id)
    if interview is None or interview.is_deleted:
        abort(404, description="Interview not found.")
    _get_scoped_application(interview.application_id)

    dto = InterviewFeedbackCreateDTO.from_request()
    feedback = InterviewFeedback(
        interview_id=interview.id,
        reviewer_user_id=g.current_user.id,
        score=dto.score,
        recommendation=dto.recommendation,
        comments=dto.comments,
        is_internal=dto.is_internal,
    )
    db.session.add(feedback)

    if interview.status in ("scheduled", "rescheduled"):
        interview.status = "completed"
    if dto.has_field("result") and dto.result:
        interview.result = dto.result
    elif dto.recommendation == "pass":
        interview.result = "passed"
    elif dto.recommendation == "fail":
        interview.result = "failed"

    db.session.flush()
    record_audit_log("interview_feedback", "create", feedback.id, None, feedback.to_dict())
    emit_domain_event(
        "InterviewCompleted",
        "interview",
        interview.id,
        {"assigned_to_id": interview.created_by_id},
        idempotency_key=f"interview-completed-{interview.id}",
    )
    db.session.commit()
    flush_deferred_domain_effects()
    payload = interview.to_dict()
    notifications = getattr(g, "_last_interview_notifications", None)
    if notifications is not None:
        payload["notifications"] = notifications
    return jsonify(payload), 201


# --- Versioned Offers ---


@selection_bp.get("/offers")
@require_permission("offers", "view")
def list_offers():
    scoped_app_ids = scope_applications_query(
        db.session.query(Application.id).filter(Application.deleted_at.is_(None))
    )
    query = apply_deleted_filter(
        Offer.query.filter(Offer.application_id.in_(scoped_app_ids)), Offer
    )

    for arg, col in (("application_id", Offer.application_id), ("status", Offer.status)):
        val = request.args.get(arg)
        if val:
            query = query.filter(col == val)
    if request.args.get("is_current") in ("true", "1"):
        query = query.filter(Offer.is_current.is_(True))

    limited = is_limited_only(g.current_user, "offers")
    offers = query.order_by(Offer.id.desc()).all()
    return jsonify({"items": [o.to_dict(limited=limited) for o in offers]}), 200


@selection_bp.post("/offers")
@require_permission("offers", "manage")
def create_offer():
    dto = OfferCreateDTO.from_request()
    app_record = _get_scoped_application(dto.application_id)
    offer = create_offer_version(app_record, dto.provided_dict(), g.current_user)
    db.session.commit()
    return jsonify(offer.to_dict()), 201


@selection_bp.get("/offers/<int:offer_id>")
@require_permission("offers", "view")
def get_offer(offer_id: int):
    offer = db.session.get(Offer, offer_id)
    if offer is None or offer.is_deleted:
        abort(404, description="Offer not found.")
    _get_scoped_application(offer.application_id)
    limited = is_limited_only(g.current_user, "offers")
    return jsonify(offer.to_dict(limited=limited)), 200


@selection_bp.post("/offers/<int:offer_id>/approve")
@require_permission("offers", "approve")
def approve_offer(offer_id: int):
    offer = db.session.get(Offer, offer_id)
    if offer is None or offer.is_deleted:
        abort(404, description="Offer not found.")
    _get_scoped_application(offer.application_id)
    if offer.status != "draft":
        abort(400, description="Only draft offers can be approved.")

    before = offer.to_dict()
    offer.approved_by_id = g.current_user.id
    offer.approved_at = datetime.now(timezone.utc)
    record_audit_log("offer", "approve", offer.id, before, offer.to_dict())
    db.session.commit()
    return jsonify(offer.to_dict()), 200


@selection_bp.post("/offers/<int:offer_id>/send")
@require_permission("offers", "manage")
def send_offer(offer_id: int):
    offer = db.session.get(Offer, offer_id)
    if offer is None or offer.is_deleted:
        abort(404, description="Offer not found.")
    app_record = _get_scoped_application(offer.application_id)
    if offer.approved_by_id is None:
        abort(400, description="Offer must be approved before sending to candidate.")

    validate_transition(OFFER_TRANSITIONS, offer.status, "sent", "offer")
    before = offer.to_dict()
    offer.status = "sent"

    if app_record.stage in ("submitted", "interviewing"):
        transition_application_stage(
            app_record, "offered", g.current_user, notes=f"Sent offer v{offer.version}"
        )

    record_audit_log("offer", "send", offer.id, before, offer.to_dict())
    emit_domain_event(
        "OfferSent",
        "offer",
        offer.id,
        {"assigned_to_id": app_record.assigned_recruiter_id},
        idempotency_key=f"offer-sent-{offer.id}",
    )
    db.session.commit()
    return jsonify(offer.to_dict()), 200


@selection_bp.post("/offers/<int:offer_id>/respond")
@require_permission("offers", "manage")
def respond_offer(offer_id: int):
    offer = db.session.get(Offer, offer_id)
    if offer is None or offer.is_deleted:
        abort(404, description="Offer not found.")
    app_record = _get_scoped_application(offer.application_id)

    dto = OfferRespondDTO.from_request()
    updated = respond_to_offer(offer, app_record, dto.provided_dict(), g.current_user)
    db.session.commit()
    return jsonify(updated.to_dict()), 200


# --- Placements ---


@selection_bp.get("/placements")
@require_permission("placements", "view")
def list_placements():
    query = Placement.query
    if g.permission_scope in ("assigned", "own"):
        role_name = g.current_user.role.name if g.current_user.role else ""
        if role_name == "sales":
            query = query.join(Client).filter(Client.account_manager_id == g.current_user.id)
        else:
            assigned_job_ids = db.session.query(JobAssignment.job_id).filter_by(
                user_id=g.current_user.id
            )
            query = query.filter(
                (Placement.recruiter_id == g.current_user.id)
                | (Placement.job_id.in_(assigned_job_ids))
            )

    for arg, col in (
        ("job_id", Placement.job_id),
        ("client_id", Placement.client_id),
        ("status", Placement.status),
    ):
        val = request.args.get(arg)
        if val:
            query = query.filter(col == val)

    placements = query.order_by(Placement.id.desc()).all()
    return jsonify({"items": [p.to_dict() for p in placements]}), 200


@selection_bp.post("/placements")
@require_permission("placements", "manage")
def create_placement():
    dto = PlacementCreateDTO.from_request()
    app_record = _get_scoped_application(dto.application_id)
    placement = confirm_placement(app_record, dto.provided_dict(), g.current_user)
    db.session.commit()
    return jsonify(placement.to_dict()), 201


@selection_bp.get("/placements/<int:placement_id>")
@require_permission("placements", "view")
def get_placement(placement_id: int):
    placement = db.session.get(Placement, placement_id)
    if placement is None:
        abort(404, description="Placement not found.")
    _get_scoped_application(placement.application_id)
    return jsonify(placement.to_dict()), 200


@selection_bp.patch("/placements/<int:placement_id>")
@require_permission("placements", "manage")
def update_placement(placement_id: int):
    placement = db.session.get(Placement, placement_id)
    if placement is None:
        abort(404, description="Placement not found.")
    _get_scoped_application(placement.application_id)

    dto = PlacementUpdateDTO.from_request()
    before = placement.to_dict()
    if dto.status != placement.status:
        validate_transition(PLACEMENT_TRANSITIONS, placement.status, dto.status, "placement")
        placement.status = dto.status

    record_audit_log("placement", "update", placement.id, before, placement.to_dict())
    db.session.commit()
    return jsonify(placement.to_dict()), 200
