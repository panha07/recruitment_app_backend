"""CRM & Sales endpoints: Leads, Activities, Proposals, Clients, Contacts, and Agreements."""

from flask import Blueprint, abort, g, jsonify, request
from sqlalchemy import func

from recrument_management_app.extensions import db
from recrument_management_app.models.crm import (
    Agreement,
    Client,
    ClientContact,
    Lead,
    LeadActivity,
    Proposal,
)
from recrument_management_app.routes.helpers import get_json_object, require_fields
from recrument_management_app.security.rbac import is_limited_only, require_permission
from recrument_management_app.services.audit import record_audit_log
from recrument_management_app.services.events import emit_domain_event
from recrument_management_app.services.soft_delete import apply_deleted_filter
from recrument_management_app.services.crm_service import (
    approve_agreement,
    convert_lead_to_client,
    create_agreement_version,
    generate_code,
    parse_iso_date,
    parse_iso_datetime,
    validate_fee,
)
from recrument_management_app.services.state_machine import (
    AGREEMENT_TRANSITIONS,
    CLIENT_TRANSITIONS,
    LEAD_ACTIVITY_TYPES,
    LEAD_TRANSITIONS,
    PROPOSAL_STATUSES,
    validate_transition,
)

crm_bp = Blueprint("crm", __name__)


def _check_lead_access(lead: Lead) -> None:
    if g.permission_scope in ("assigned", "own") and lead.assigned_to_id != g.current_user.id:
        abort(403, description="Lead is outside your assigned scope.")


def _check_client_access(client: Client) -> None:
    if (
        g.permission_scope in ("assigned", "own")
        and client.account_manager_id != g.current_user.id
    ):
        abort(403, description="Client is outside your assigned scope.")


def _get_lead_or_404(lead_id: int) -> Lead:
    lead = db.session.get(Lead, lead_id)
    if lead is None or lead.is_deleted:
        abort(404, description="Lead not found.")
    _check_lead_access(lead)
    return lead


def _get_client_or_404(client_id: int) -> Client:
    client = db.session.get(Client, client_id)
    if client is None or client.is_deleted:
        abort(404, description="Client not found.")
    _check_client_access(client)
    return client


def _get_agreement_or_404(agreement_id: int) -> Agreement:
    agreement = db.session.get(Agreement, agreement_id)
    if agreement is None or agreement.is_deleted:
        abort(404, description="Agreement not found.")
    if g.permission_scope in ("assigned", "own"):
        if agreement.client.account_manager_id != g.current_user.id:
            abort(403, description="Agreement is outside your assigned scope.")
    return agreement


# --- Leads ---


@crm_bp.get("/leads")
@require_permission("leads", "view")
def list_leads():
    query = apply_deleted_filter(Lead.query, Lead)
    if g.permission_scope in ("assigned", "own"):
        query = query.filter_by(assigned_to_id=g.current_user.id)

    status = request.args.get("status")
    if status:
        query = query.filter_by(status=status)

    leads = query.order_by(Lead.id.desc()).all()
    return jsonify({"items": [lead.to_dict() for lead in leads]}), 200


@crm_bp.post("/leads")
@require_permission("leads", "create")
def create_lead():
    payload = get_json_object()
    require_fields(payload, ("company_name", "contact_name"))

    assigned_to_id = payload.get("assigned_to_id")
    if g.permission_scope in ("assigned", "own") or assigned_to_id is None:
        assigned_to_id = g.current_user.id

    next_follow_up = (
        parse_iso_datetime(payload["next_follow_up_at"], "next_follow_up_at")
        if payload.get("next_follow_up_at")
        else None
    )

    initial_status = payload.get("status", "assigned" if assigned_to_id else "new")
    if initial_status not in LEAD_TRANSITIONS:
        abort(400, description=f"Invalid lead status '{initial_status}'.")

    lead = Lead(
        code=generate_code(Lead, "LEAD"),
        company_name=payload["company_name"],
        contact_name=payload["contact_name"],
        email=payload.get("email", ""),
        phone=payload.get("phone", ""),
        industry=payload.get("industry", ""),
        source=payload.get("source", ""),
        status=initial_status,
        next_follow_up_at=next_follow_up,
        assigned_to_id=assigned_to_id,
        created_by_id=g.current_user.id,
    )
    db.session.add(lead)
    db.session.flush()
    record_audit_log("lead", "create", lead.id, None, lead.to_dict())
    if lead.assigned_to_id is not None:
        emit_domain_event(
            "LeadAssigned",
            "lead",
            lead.id,
            {"assigned_to_id": lead.assigned_to_id},
            idempotency_key=f"lead-assigned-{lead.id}-{lead.assigned_to_id}",
        )
    db.session.commit()
    return jsonify(lead.to_dict()), 201


@crm_bp.get("/leads/<int:lead_id>")
@require_permission("leads", "view")
def get_lead(lead_id: int):
    lead = _get_lead_or_404(lead_id)
    return jsonify(lead.to_dict()), 200


@crm_bp.patch("/leads/<int:lead_id>")
@require_permission("leads", "manage")
def update_lead(lead_id: int):
    lead = _get_lead_or_404(lead_id)
    payload = get_json_object()
    before = lead.to_dict()

    if "status" in payload and payload["status"] != lead.status:
        target_status = payload["status"]
        validate_transition(LEAD_TRANSITIONS, lead.status, target_status, "lead")
        if target_status == "lost" and not (
            payload.get("lost_reason") or lead.lost_reason
        ):
            abort(400, description="lost_reason is required when marking a lead as lost.")
        lead.status = target_status

    for field in ("company_name", "contact_name", "email", "phone", "industry", "source", "lost_reason"):
        if field in payload:
            setattr(lead, field, payload[field])

    if "next_follow_up_at" in payload:
        lead.next_follow_up_at = (
            parse_iso_datetime(payload["next_follow_up_at"], "next_follow_up_at")
            if payload["next_follow_up_at"]
            else None
        )

    if "assigned_to_id" in payload and g.permission_scope == "all":
        lead.assigned_to_id = payload["assigned_to_id"]

    after = lead.to_dict()
    record_audit_log("lead", "update", lead.id, before, after)
    db.session.commit()
    return jsonify(after), 200


@crm_bp.post("/leads/<int:lead_id>/convert")
@require_permission("leads", "manage")
def convert_lead(lead_id: int):
    lead = _get_lead_or_404(lead_id)
    payload = get_json_object() if request.data else {}
    client = convert_lead_to_client(lead, g.current_user, payload)
    db.session.commit()
    return jsonify({"lead": lead.to_dict(), "client": client.to_dict(include_contacts=True)}), 201


# --- Lead Activities ---


@crm_bp.get("/leads/<int:lead_id>/activities")
@require_permission("leads", "view")
def list_lead_activities(lead_id: int):
    lead = _get_lead_or_404(lead_id)
    return jsonify({"items": [a.to_dict() for a in lead.activities]}), 200


@crm_bp.post("/leads/<int:lead_id>/activities")
@require_permission("leads", "manage")
def create_lead_activity(lead_id: int):
    lead = _get_lead_or_404(lead_id)
    payload = get_json_object()
    require_fields(payload, ("activity_type", "summary"))

    activity_type = payload["activity_type"]
    if activity_type not in LEAD_ACTIVITY_TYPES:
        abort(
            400,
            description=f"Invalid activity_type '{activity_type}'. Allowed: {', '.join(sorted(LEAD_ACTIVITY_TYPES))}.",
        )

    scheduled_at = (
        parse_iso_datetime(payload["scheduled_at"], "scheduled_at")
        if payload.get("scheduled_at")
        else None
    )
    activity = LeadActivity(
        lead_id=lead.id,
        user_id=g.current_user.id,
        activity_type=activity_type,
        summary=payload["summary"],
        scheduled_at=scheduled_at,
    )
    db.session.add(activity)
    db.session.commit()
    return jsonify(activity.to_dict()), 201


# --- Proposals ---


@crm_bp.get("/leads/<int:lead_id>/proposals")
@require_permission("leads", "view")
def list_proposals(lead_id: int):
    lead = _get_lead_or_404(lead_id)
    return jsonify({"items": [p.to_dict() for p in lead.proposals]}), 200


@crm_bp.post("/leads/<int:lead_id>/proposals")
@require_permission("leads", "manage")
def create_proposal(lead_id: int):
    lead = _get_lead_or_404(lead_id)
    payload = get_json_object()
    require_fields(payload, ("fee_type", "fee_value"))

    fee_value = validate_fee(payload["fee_type"], payload["fee_value"])
    status = payload.get("status", "draft")
    if status not in PROPOSAL_STATUSES:
        abort(400, description=f"Invalid proposal status '{status}'.")

    max_ver = (
        db.session.query(func.max(Proposal.version)).filter_by(lead_id=lead.id).scalar() or 0
    )
    proposal = Proposal(
        lead_id=lead.id,
        version=max_ver + 1,
        fee_type=payload["fee_type"],
        fee_value=fee_value,
        currency=payload.get("currency", "USD"),
        payment_terms_days=int(payload.get("payment_terms_days", 30)),
        guarantee_days=int(payload.get("guarantee_days", 90)),
        terms_text=payload.get("terms_text", ""),
        status=status,
        created_by_id=g.current_user.id,
    )
    db.session.add(proposal)
    db.session.flush()
    record_audit_log("proposal", "create", proposal.id, None, proposal.to_dict())
    db.session.commit()
    return jsonify(proposal.to_dict()), 201


# --- Clients & Contacts ---


@crm_bp.get("/clients")
@require_permission("clients", "view")
def list_clients():
    query = apply_deleted_filter(Client.query, Client)
    if g.permission_scope in ("assigned", "own"):
        query = query.filter_by(account_manager_id=g.current_user.id)

    status = request.args.get("status")
    if status:
        query = query.filter_by(status=status)

    clients = query.order_by(Client.id.desc()).all()
    return jsonify({"items": [c.to_dict() for c in clients]}), 200


@crm_bp.post("/clients")
@require_permission("clients", "manage")
def create_client():
    payload = get_json_object()
    require_fields(payload, ("name",))

    account_manager_id = payload.get("account_manager_id")
    if g.permission_scope in ("assigned", "own") or account_manager_id is None:
        account_manager_id = g.current_user.id

    status = payload.get("status", "draft")
    if status not in CLIENT_TRANSITIONS:
        abort(400, description=f"Invalid client status '{status}'.")

    client = Client(
        code=generate_code(Client, "CLI"),
        name=payload["name"],
        industry=payload.get("industry", ""),
        company_reg=payload.get("company_reg", ""),
        address=payload.get("address", ""),
        billing_info_json=payload.get("billing_info", {}),
        account_manager_id=account_manager_id,
        status=status,
    )
    db.session.add(client)
    db.session.flush()
    record_audit_log("client", "create", client.id, None, client.to_dict())
    db.session.commit()
    return jsonify(client.to_dict(include_contacts=True)), 201


@crm_bp.get("/clients/<int:client_id>")
@require_permission("clients", "view")
def get_client(client_id: int):
    client = _get_client_or_404(client_id)
    return jsonify(client.to_dict(include_contacts=True)), 200


@crm_bp.patch("/clients/<int:client_id>")
@require_permission("clients", "manage")
def update_client(client_id: int):
    client = _get_client_or_404(client_id)
    payload = get_json_object()
    before = client.to_dict()

    if "status" in payload and payload["status"] != client.status:
        validate_transition(CLIENT_TRANSITIONS, client.status, payload["status"], "client")
        client.status = payload["status"]

    for field in ("name", "industry", "company_reg", "address"):
        if field in payload:
            setattr(client, field, payload[field])
    if "billing_info" in payload:
        client.billing_info_json = payload["billing_info"]
    if "account_manager_id" in payload and g.permission_scope == "all":
        client.account_manager_id = payload["account_manager_id"]

    after = client.to_dict()
    record_audit_log("client", "update", client.id, before, after)
    db.session.commit()
    return jsonify(client.to_dict(include_contacts=True)), 200


@crm_bp.get("/clients/<int:client_id>/contacts")
@require_permission("clients", "view")
def list_client_contacts(client_id: int):
    client = _get_client_or_404(client_id)
    return jsonify({"items": [c.to_dict() for c in client.contacts]}), 200


@crm_bp.post("/clients/<int:client_id>/contacts")
@require_permission("clients", "manage")
def create_client_contact(client_id: int):
    client = _get_client_or_404(client_id)
    payload = get_json_object()
    require_fields(payload, ("name",))

    is_primary = bool(payload.get("is_primary", False))
    if is_primary:
        for existing in client.contacts:
            existing.is_primary = False

    contact = ClientContact(
        client_id=client.id,
        name=payload["name"],
        email=payload.get("email", ""),
        phone=payload.get("phone", ""),
        title=payload.get("title", ""),
        is_primary=is_primary,
        is_active=bool(payload.get("is_active", True)),
    )
    db.session.add(contact)
    db.session.commit()
    return jsonify(contact.to_dict()), 201


@crm_bp.patch("/clients/<int:client_id>/contacts/<int:contact_id>")
@require_permission("clients", "manage")
def update_client_contact(client_id: int, contact_id: int):
    client = _get_client_or_404(client_id)
    contact = ClientContact.query.filter_by(id=contact_id, client_id=client.id).first()
    if contact is None:
        abort(404, description="Client contact not found.")

    payload = get_json_object()
    if payload.get("is_primary"):
        for existing in client.contacts:
            existing.is_primary = existing.id == contact.id

    for field in ("name", "email", "phone", "title", "is_active"):
        if field in payload:
            setattr(contact, field, payload[field])

    db.session.commit()
    return jsonify(contact.to_dict()), 200


# --- Versioned Agreements ---


@crm_bp.get("/agreements")
@require_permission("agreements", "view")
def list_agreements():
    query = apply_deleted_filter(Agreement.query, Agreement)
    if g.permission_scope in ("assigned", "own"):
        query = query.join(Client).filter(Client.account_manager_id == g.current_user.id)

    for arg, col in (
        ("client_id", Agreement.client_id),
        ("status", Agreement.status),
    ):
        val = request.args.get(arg)
        if val:
            query = query.filter(col == val)

    if request.args.get("is_current") in ("true", "1"):
        query = query.filter(Agreement.is_current.is_(True))

    limited = is_limited_only(g.current_user, "agreements")
    agreements = query.order_by(Agreement.agreement_number.desc(), Agreement.version.desc()).all()
    return jsonify({"items": [a.to_dict(limited=limited) for a in agreements]}), 200


@crm_bp.post("/agreements")
@require_permission("agreements", "manage")
def create_agreement():
    payload = get_json_object()
    require_fields(payload, ("client_id", "start_date", "expiry_date", "fee_type", "fee_value"))

    client = db.session.get(Client, payload["client_id"])
    if client is None or client.is_deleted:
        abort(404, description="Client not found.")
    _check_client_access(client)

    start_date = parse_iso_date(payload["start_date"], "start_date")
    expiry_date = parse_iso_date(payload["expiry_date"], "expiry_date")
    if expiry_date < start_date:
        abort(400, description="expiry_date cannot be before start_date.")

    fee_value = validate_fee(payload["fee_type"], payload["fee_value"])
    agreement_number = payload.get("agreement_number") or generate_code(Agreement, "AGR")

    if Agreement.query.filter_by(agreement_number=agreement_number).first():
        abort(409, description="agreement_number already exists. Use /new-version to add a version.")

    agreement = Agreement(
        client_id=client.id,
        agreement_number=agreement_number,
        version=1,
        start_date=start_date,
        expiry_date=expiry_date,
        fee_type=payload["fee_type"],
        fee_value=fee_value,
        currency=payload.get("currency", "USD"),
        payment_terms_days=int(payload.get("payment_terms_days", 30)),
        guarantee_days=int(payload.get("guarantee_days", 90)),
        replacement_policy=payload.get("replacement_policy", ""),
        refund_policy=payload.get("refund_policy", ""),
        signed_document_ref=payload.get("signed_document_ref", ""),
        status="draft",
        is_current=False,
        created_by_id=g.current_user.id,
    )
    db.session.add(agreement)
    db.session.flush()
    record_audit_log("agreement", "create", agreement.id, None, agreement.to_dict())
    db.session.commit()
    return jsonify(agreement.to_dict()), 201


@crm_bp.get("/agreements/<int:agreement_id>")
@require_permission("agreements", "view")
def get_agreement(agreement_id: int):
    agreement = _get_agreement_or_404(agreement_id)
    limited = is_limited_only(g.current_user, "agreements")
    return jsonify(agreement.to_dict(limited=limited)), 200


@crm_bp.patch("/agreements/<int:agreement_id>")
@require_permission("agreements", "manage")
def update_agreement(agreement_id: int):
    agreement = _get_agreement_or_404(agreement_id)
    if agreement.status != "draft":
        abort(400, description="Only draft agreements can be edited directly; create a new version instead.")

    payload = get_json_object()
    before = agreement.to_dict()

    if "start_date" in payload:
        agreement.start_date = parse_iso_date(payload["start_date"], "start_date")
    if "expiry_date" in payload:
        agreement.expiry_date = parse_iso_date(payload["expiry_date"], "expiry_date")
    if agreement.expiry_date < agreement.start_date:
        abort(400, description="expiry_date cannot be before start_date.")

    if "fee_type" in payload or "fee_value" in payload:
        fee_type = payload.get("fee_type", agreement.fee_type)
        agreement.fee_value = validate_fee(fee_type, payload.get("fee_value", agreement.fee_value))
        agreement.fee_type = fee_type

    for field in (
        "currency",
        "payment_terms_days",
        "guarantee_days",
        "replacement_policy",
        "refund_policy",
        "signed_document_ref",
    ):
        if field in payload:
            setattr(agreement, field, payload[field])

    after = agreement.to_dict()
    record_audit_log("agreement", "update", agreement.id, before, after)
    db.session.commit()
    return jsonify(after), 200


@crm_bp.post("/agreements/<int:agreement_id>/new-version")
@require_permission("agreements", "manage")
def new_agreement_version(agreement_id: int):
    source = _get_agreement_or_404(agreement_id)
    payload = get_json_object() if request.data else {}
    new_ver = create_agreement_version(source, payload, g.current_user)
    db.session.commit()
    return jsonify(new_ver.to_dict()), 201


@crm_bp.post("/agreements/<int:agreement_id>/submit")
@require_permission("agreements", "manage")
def submit_agreement(agreement_id: int):
    agreement = _get_agreement_or_404(agreement_id)
    validate_transition(AGREEMENT_TRANSITIONS, agreement.status, "pending_approval", "agreement")
    before = agreement.to_dict()
    agreement.status = "pending_approval"
    record_audit_log("agreement", "submit", agreement.id, before, agreement.to_dict())
    db.session.commit()
    return jsonify(agreement.to_dict()), 200


@crm_bp.post("/agreements/<int:agreement_id>/approve")
@require_permission("agreements", "approve")
def approve_agreement_route(agreement_id: int):
    agreement = _get_agreement_or_404(agreement_id)
    approved = approve_agreement(agreement, g.current_user)
    db.session.commit()
    return jsonify(approved.to_dict()), 200


@crm_bp.post("/agreements/<int:agreement_id>/reject")
@require_permission("agreements", "approve")
def reject_agreement_route(agreement_id: int):
    agreement = _get_agreement_or_404(agreement_id)
    if agreement.status != "pending_approval":
        abort(400, description="Only 'pending_approval' agreements can be returned to draft.")
    payload = get_json_object() if request.data else {}
    before = agreement.to_dict()
    agreement.status = "draft"
    record_audit_log(
        "agreement",
        "reject",
        agreement.id,
        before,
        agreement.to_dict(),
        notes=payload.get("reason"),
    )
    db.session.commit()
    return jsonify(agreement.to_dict()), 200
