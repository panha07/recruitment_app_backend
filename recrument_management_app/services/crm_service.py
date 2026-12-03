"""CRM business logic: code generation, lead conversion, and versioned agreements."""

from datetime import date, datetime, timezone
from typing import Any

from flask import abort
from sqlalchemy import func

from recrument_management_app.extensions import db
from recrument_management_app.models.crm import Agreement, Client, ClientContact, Lead
from recrument_management_app.models.foundation import User
from recrument_management_app.services.audit import record_audit_log
from recrument_management_app.services.events import emit_domain_event
from recrument_management_app.services.state_machine import (
    AGREEMENT_TRANSITIONS,
    FEE_TYPES,
    validate_transition,
)


def generate_code(model, prefix: str) -> str:
    """Generate a sequential code like PREFIX-YYYY-0001."""
    year = datetime.now(timezone.utc).year
    max_id = db.session.query(func.max(model.id)).scalar() or 0
    return f"{prefix}-{year}-{max_id + 1:04d}"


def parse_iso_date(value: Any, field_name: str) -> date:
    """Parse an ISO YYYY-MM-DD date or abort 400."""
    if isinstance(value, date) and not isinstance(value, datetime):
        return value
    try:
        return date.fromisoformat(str(value))
    except (TypeError, ValueError):
        abort(400, description=f"Invalid ISO date for '{field_name}' (expected YYYY-MM-DD).")


def parse_iso_datetime(value: Any, field_name: str) -> datetime:
    """Parse an ISO 8601 datetime or abort 400."""
    if isinstance(value, datetime):
        return value
    try:
        return datetime.fromisoformat(str(value))
    except (TypeError, ValueError):
        abort(400, description=f"Invalid ISO datetime for '{field_name}'.")


def validate_fee(fee_type: str, fee_value: Any) -> float:
    """Validate recruitment fee type and numeric value."""
    if fee_type not in FEE_TYPES:
        abort(400, description=f"Invalid fee_type '{fee_type}'. Allowed: {', '.join(sorted(FEE_TYPES))}.")
    try:
        numeric_value = float(fee_value)
    except (TypeError, ValueError):
        abort(400, description="fee_value must be a number.")
    if numeric_value < 0:
        abort(400, description="fee_value cannot be negative.")
    return numeric_value


def convert_lead_to_client(lead: Lead, actor: User, payload: dict[str, Any]) -> Client:
    """Convert an open/qualified lead into an active or draft Client + primary contact."""
    if lead.converted_client_id is not None or lead.status == "won":
        abort(409, description="Lead has already been converted to a client.")
    if lead.status == "lost":
        abort(400, description="Cannot convert a lost lead.")

    before_lead = lead.to_dict()
    client = Client(
        code=generate_code(Client, "CLI"),
        name=payload.get("company_name") or lead.company_name,
        industry=payload.get("industry") or lead.industry,
        company_reg=payload.get("company_reg", ""),
        address=payload.get("address", ""),
        billing_info_json=payload.get("billing_info", {}),
        account_manager_id=payload.get("account_manager_id") or lead.assigned_to_id or actor.id,
        status=payload.get("status", "active"),
        source_lead_id=lead.id,
    )
    db.session.add(client)
    db.session.flush()

    contact = ClientContact(
        client_id=client.id,
        name=lead.contact_name,
        email=lead.email,
        phone=lead.phone,
        title=payload.get("contact_title", "Primary Contact"),
        is_primary=True,
    )
    db.session.add(contact)

    lead.status = "won"
    lead.converted_client_id = client.id
    db.session.flush()

    record_audit_log("client", "create", client.id, None, client.to_dict())
    record_audit_log("lead", "convert", lead.id, before_lead, lead.to_dict())
    emit_domain_event(
        "LeadConverted",
        "lead",
        lead.id,
        {"assigned_to_id": client.account_manager_id, "client_id": client.id},
        idempotency_key=f"lead-converted-{lead.id}",
    )
    return client


def create_agreement_version(
    source: Agreement, payload: dict[str, Any], actor: User
) -> Agreement:
    """Create a new draft version preserving earlier versions of the same agreement_number."""
    max_version = (
        db.session.query(func.max(Agreement.version))
        .filter_by(agreement_number=source.agreement_number)
        .scalar()
        or source.version
    )

    start_date = (
        parse_iso_date(payload["start_date"], "start_date")
        if "start_date" in payload
        else source.start_date
    )
    expiry_date = (
        parse_iso_date(payload["expiry_date"], "expiry_date")
        if "expiry_date" in payload
        else source.expiry_date
    )
    if expiry_date < start_date:
        abort(400, description="expiry_date cannot be before start_date.")

    fee_type = payload.get("fee_type", source.fee_type)
    fee_value = validate_fee(fee_type, payload.get("fee_value", source.fee_value))

    new_ver = Agreement(
        client_id=source.client_id,
        agreement_number=source.agreement_number,
        version=max_version + 1,
        start_date=start_date,
        expiry_date=expiry_date,
        fee_type=fee_type,
        fee_value=fee_value,
        currency=payload.get("currency", source.currency),
        payment_terms_days=int(payload.get("payment_terms_days", source.payment_terms_days)),
        guarantee_days=int(payload.get("guarantee_days", source.guarantee_days)),
        replacement_policy=payload.get("replacement_policy", source.replacement_policy),
        refund_policy=payload.get("refund_policy", source.refund_policy),
        signed_document_ref=payload.get("signed_document_ref", source.signed_document_ref),
        status="draft",
        is_current=False,
        created_by_id=actor.id,
    )
    db.session.add(new_ver)
    db.session.flush()
    record_audit_log("agreement", "new_version", new_ver.id, None, new_ver.to_dict())
    return new_ver


def approve_agreement(agreement: Agreement, actor: User) -> Agreement:
    """Approve a pending agreement version, marking prior versions non-current."""
    validate_transition(AGREEMENT_TRANSITIONS, agreement.status, "active", "agreement")
    if agreement.status != "pending_approval":
        abort(400, description="Only 'pending_approval' agreements can be approved.")

    before = agreement.to_dict()

    # Supersede any prior active/current versions of this agreement_number
    prior_versions = Agreement.query.filter(
        Agreement.agreement_number == agreement.agreement_number,
        Agreement.id != agreement.id,
        Agreement.is_current.is_(True),
    ).all()
    for prior in prior_versions:
        prior.is_current = False

    agreement.status = "active"
    agreement.is_current = True
    agreement.approved_by_id = actor.id
    agreement.approved_at = datetime.now(timezone.utc)
    db.session.flush()

    record_audit_log("agreement", "approve", agreement.id, before, agreement.to_dict())
    return agreement
