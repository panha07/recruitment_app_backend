"""Selection & Placement business logic: interviews, versioned offers, fee calculation, placements."""

from datetime import datetime, timezone
from typing import Any

from flask import abort
from sqlalchemy import func

from recrument_management_app.extensions import db
from recrument_management_app.models.crm import Agreement
from recrument_management_app.models.finance import GuaranteeClaim
from recrument_management_app.models.foundation import User
from recrument_management_app.models.recruitment import Application, Job
from recrument_management_app.models.selection import Offer, Placement
from recrument_management_app.services.audit import record_audit_log
from recrument_management_app.services.crm_service import generate_code, parse_iso_date
from recrument_management_app.services.events import emit_domain_event
from recrument_management_app.services.finance_service import (
    create_draft_invoice_for_placement,
    create_guarantee_for_placement,
)
from recrument_management_app.services.recruitment_service import transition_application_stage
from recrument_management_app.services.state_machine import OFFER_TRANSITIONS, validate_transition


def calculate_recruitment_fee(job: Job, agreement: Agreement, agreed_salary: float) -> float:
    """Compute placement recruitment fee from job override or governing agreement."""
    fee_type = job.fee_override_type or agreement.fee_type
    fee_value = job.fee_override_value if job.fee_override_type else agreement.fee_value

    if fee_type == "monthly_pct":
        return round(agreed_salary * (fee_value / 100.0), 2)
    if fee_type == "annual_pct":
        return round((agreed_salary * 12.0) * (fee_value / 100.0), 2)
    return round(float(fee_value), 2)


def create_offer_version(
    application: Application, payload: dict[str, Any], actor: User
) -> Offer:
    """Create a new draft Offer version, ensuring no accepted offer already exists."""
    existing_accepted = Offer.query.filter_by(
        application_id=application.id, status="accepted"
    ).first()
    if existing_accepted is not None:
        abort(409, description="Application already has an accepted offer.")

    if application.stage not in ("submitted", "interviewing", "offered"):
        abort(
            400,
            description=(
                f"Cannot create offer for application in '{application.stage}' stage."
            ),
        )

    offered_salary = float(payload["offered_salary"])
    if offered_salary <= 0:
        abort(400, description="offered_salary must be greater than zero.")

    max_ver = (
        db.session.query(func.max(Offer.version))
        .filter_by(application_id=application.id)
        .scalar()
        or 0
    )

    Offer.query.filter_by(application_id=application.id, is_current=True).update(
        {"is_current": False}
    )

    offer = Offer(
        application_id=application.id,
        version=max_ver + 1,
        offered_salary=offered_salary,
        currency=payload.get("currency", application.job.currency),
        benefits_json=payload.get("benefits", {}),
        proposed_joining_date=parse_iso_date(
            payload["proposed_joining_date"], "proposed_joining_date"
        )
        if payload.get("proposed_joining_date")
        else None,
        expiry_date=parse_iso_date(payload["expiry_date"], "expiry_date")
        if payload.get("expiry_date")
        else None,
        status="draft",
        is_current=True,
        created_by_id=actor.id,
    )
    db.session.add(offer)
    db.session.flush()
    record_audit_log("offer", "create", offer.id, None, offer.to_dict(), actor_user_id=actor.id)
    return offer


def respond_to_offer(
    offer: Offer, application: Application, payload: dict[str, Any], actor: User
) -> Offer:
    """Process candidate response to a sent/negotiating offer."""
    response = payload["response"]
    if response not in ("accept", "decline", "negotiate"):
        abort(400, description="response must be 'accept', 'decline', or 'negotiate'.")

    before = offer.to_dict()

    if response == "negotiate":
        validate_transition(OFFER_TRANSITIONS, offer.status, "negotiating", "offer")
        offer.status = "negotiating"
    elif response == "decline":
        validate_transition(OFFER_TRANSITIONS, offer.status, "declined", "offer")
        reason = str(payload.get("decline_reason", "")).strip()
        if not reason:
            abort(400, description="decline_reason is required when declining an offer.")
        offer.status = "declined"
        offer.decline_reason = reason
        if application.stage == "offered":
            transition_application_stage(
                application, "offer_declined", actor, reason=reason
            )
    else:
        validate_transition(OFFER_TRANSITIONS, offer.status, "accepted", "offer")
        other_accepted = Offer.query.filter(
            Offer.application_id == application.id,
            Offer.id != offer.id,
            Offer.status == "accepted",
        ).first()
        if other_accepted is not None:
            abort(409, description="Another offer is already accepted for this application.")

        offer.status = "accepted"
        if payload.get("evidence_doc_key"):
            offer.evidence_doc_key = payload["evidence_doc_key"]
        if payload.get("proposed_joining_date"):
            offer.proposed_joining_date = parse_iso_date(
                payload["proposed_joining_date"], "proposed_joining_date"
            )
        if application.stage == "offered":
            transition_application_stage(
                application, "accepted", actor, notes="Candidate accepted offer"
            )
        emit_domain_event(
            "OfferAccepted",
            "offer",
            offer.id,
            {"assigned_to_id": application.assigned_recruiter_id},
            idempotency_key=f"offer-accepted-{offer.id}",
        )

    db.session.flush()
    record_audit_log(
        "offer", f"respond_{response}", offer.id, before, offer.to_dict(), actor_user_id=actor.id
    )
    return offer


def confirm_placement(
    application: Application, payload: dict[str, Any], actor: User
) -> Placement:
    """Confirm candidate joining and create an idempotent Placement updating job headcount."""
    if application.stage != "accepted":
        abort(400, description="Placement can only be confirmed when application stage is 'accepted'.")

    existing = Placement.query.filter_by(application_id=application.id).first()
    if existing is not None:
        abort(409, description="Placement already exists for this application.")

    joining_evidence = str(payload.get("joining_evidence", "")).strip()
    if not joining_evidence:
        abort(400, description="joining_evidence is required to confirm placement.")

    job = application.job
    if job.filled_count >= job.headcount and not job.allow_overfill:
        abort(400, description="Job headcount is already filled.")

    accepted_offer = Offer.query.filter_by(
        application_id=application.id, status="accepted"
    ).first()
    agreed_salary = payload.get("agreed_salary")
    if agreed_salary is None:
        if accepted_offer is None:
            abort(400, description="agreed_salary is required when no accepted offer record exists.")
        agreed_salary = accepted_offer.offered_salary
    agreed_salary = float(agreed_salary)

    joining_date_raw = payload.get("joining_date") or (
        accepted_offer.proposed_joining_date if accepted_offer else None
    )
    if joining_date_raw is None:
        abort(400, description="joining_date is required.")
    joining_date = parse_iso_date(joining_date_raw, "joining_date")

    agreement = db.session.get(Agreement, job.agreement_id)
    calculated_fee = calculate_recruitment_fee(job, agreement, agreed_salary)

    placement = Placement(
        placement_code=generate_code(Placement, "PLC"),
        application_id=application.id,
        job_id=job.id,
        client_id=job.client_id,
        candidate_id=application.candidate_id,
        recruiter_id=application.assigned_recruiter_id or actor.id,
        agreed_salary=agreed_salary,
        calculated_fee=calculated_fee,
        currency=payload.get("currency", job.currency),
        joining_date=joining_date,
        joining_evidence=joining_evidence,
        guarantee_days=int(payload.get("guarantee_days", agreement.guarantee_days)),
        status="joined",
        replaces_placement_id=payload.get("replaces_placement_id"),
        created_by_id=actor.id,
    )
    db.session.add(placement)
    db.session.flush()

    job.filled_count += 1
    if job.filled_count >= job.headcount:
        job.status = "filled"
    else:
        job.status = "partially_filled"

    transition_application_stage(
        application,
        "placed",
        actor,
        notes=f"Confirmed placement {placement.placement_code}",
    )

    create_guarantee_for_placement(placement)
    create_draft_invoice_for_placement(placement, actor)

    if placement.replaces_placement_id is not None:
        linked_claim = GuaranteeClaim.query.filter_by(
            replacement_job_id=job.id, status="approved"
        ).first()
        if linked_claim is not None:
            linked_claim.replacement_placement_id = placement.id
            linked_claim.status = "resolved"

    record_audit_log(
        "placement", "create", placement.id, None, placement.to_dict(), actor_user_id=actor.id
    )
    emit_domain_event(
        "PlacementConfirmed",
        "placement",
        placement.id,
        {"recruiter_id": placement.recruiter_id},
        idempotency_key=f"placement-confirmed-{placement.id}",
    )
    return placement
