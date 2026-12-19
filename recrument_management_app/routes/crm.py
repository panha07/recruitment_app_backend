"""CRM & Sales endpoints: Leads, Activities, Proposals, Clients, Contacts, and Agreements."""

from flask import Blueprint, abort, current_app, g, jsonify, request
from sqlalchemy import func
from sqlalchemy.orm import selectinload
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import secrets
from typing import Any

from recrument_management_app.dtos.base import apply_dto_updates
from recrument_management_app.dtos.crm import (
    AgreementCreateDTO,
    AgreementUpdateDTO,
    ClientContactCreateDTO,
    ClientContactUpdateDTO,
    ClientCreateDTO,
    ClientUpdateDTO,
    LeadActivityCreateDTO,
    LeadConvertDTO,
    LeadCreateDTO,
    LeadUpdateDTO,
    ProposalCreateDTO,
)
from recrument_management_app.extensions import db
from recrument_management_app.models.crm import (
    Agreement,
    Client,
    ClientContact,
    Lead,
    LeadActivity,
    Proposal,
)
from recrument_management_app.routes.helpers import get_json_object
from recrument_management_app.security.rbac import is_limited_only, require_permission
from recrument_management_app.services.audit import record_audit_log
from recrument_management_app.services.crm_service import (
    approve_agreement,
    convert_lead_to_client,
    create_agreement_version,
    generate_code,
)
from recrument_management_app.services.events import emit_domain_event
from recrument_management_app.services.soft_delete import apply_deleted_filter
from recrument_management_app.services.state_machine import (
    AGREEMENT_TRANSITIONS,
    CLIENT_TRANSITIONS,
    LEAD_TRANSITIONS,
    validate_transition,
)

crm_bp = Blueprint("crm", __name__)


@crm_bp.get("/clients/imagekit-auth")
@require_permission("clients", "manage")
def imagekit_upload_auth():
    public_key = current_app.config.get("IMAGEKIT_PUBLIC_KEY", "")
    private_key = current_app.config.get("IMAGEKIT_PRIVATE_KEY", "")
    if not public_key or not private_key:
        abort(503, description="ImageKit uploads are not configured.")
    token = secrets.token_urlsafe(24)
    expire = int((datetime.now(timezone.utc) + timedelta(minutes=5)).timestamp())
    signature = hmac.new(
        private_key.encode("utf-8"), f"{token}{expire}".encode("utf-8"), hashlib.sha1
    ).hexdigest()
    return jsonify({"token": token, "expire": expire, "signature": signature, "publicKey": public_key})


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
    dto = LeadCreateDTO.from_request()
    assigned_to_id = dto.assigned_to_id
    if g.permission_scope in ("assigned", "own") or assigned_to_id is None:
        assigned_to_id = g.current_user.id

    initial_status = dto.status or ("assigned" if assigned_to_id else "new")
    if initial_status not in LEAD_TRANSITIONS:
        abort(400, description=f"Invalid lead status '{initial_status}'.")

    lead = Lead(
        code=generate_code(Lead, "LEAD"),
        company_name=dto.company_name,
        contact_name=dto.contact_name,
        email=dto.email,
        phone=dto.phone,
        industry=dto.industry,
        source=dto.source,
        status=initial_status,
        next_follow_up_at=dto.next_follow_up_at,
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
    dto = LeadUpdateDTO.from_request()
    before = lead.to_dict()

    if dto.has_field("status") and dto.status != lead.status:
        validate_transition(LEAD_TRANSITIONS, lead.status, dto.status, "lead")
        if dto.status == "lost" and not (dto.lost_reason or lead.lost_reason):
            abort(400, description="lost_reason is required when marking a lead as lost.")
        lead.status = dto.status

    apply_dto_updates(
        lead,
        dto,
        {"company_name", "contact_name", "email", "phone", "industry", "source", "lost_reason", "next_follow_up_at"},
    )
    if dto.has_field("assigned_to_id") and g.permission_scope == "all":
        lead.assigned_to_id = dto.assigned_to_id

    after = lead.to_dict()
    record_audit_log("lead", "update", lead.id, before, after)
    db.session.commit()
    return jsonify(after), 200


@crm_bp.post("/leads/<int:lead_id>/convert")
@require_permission("leads", "manage")
def convert_lead(lead_id: int):
    lead = _get_lead_or_404(lead_id)
    dto = LeadConvertDTO.from_request(allow_empty_body=True)
    client = convert_lead_to_client(lead, g.current_user, dto.provided_dict())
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
    dto = LeadActivityCreateDTO.from_request()

    activity = LeadActivity(
        lead_id=lead.id,
        user_id=g.current_user.id,
        activity_type=dto.activity_type,
        summary=dto.summary,
        scheduled_at=dto.scheduled_at,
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
    dto = ProposalCreateDTO.from_request()

    db.session.query(Lead).filter(Lead.id == lead.id).with_for_update().first()
    max_ver = (
        db.session.query(func.max(Proposal.version)).filter_by(lead_id=lead.id).scalar() or 0
    )
    proposal = Proposal(
        lead_id=lead.id,
        version=max_ver + 1,
        fee_type=dto.fee_type,
        fee_value=dto.fee_value,
        currency=dto.currency,
        payment_terms_days=dto.payment_terms_days,
        guarantee_days=dto.guarantee_days,
        terms_text=dto.terms_text,
        status=dto.status,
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

    clients = query.options(selectinload(Client.contacts)).order_by(Client.id.desc()).all()
    return jsonify({"items": [c.to_dict() for c in clients]}), 200


def _sync_client_contacts(client: Client, raw_contacts: list[dict[str, Any]], actor_id: int) -> None:
    """Replace active client contacts and sync primary contact summary fields."""
    cleaned = [
        item for item in raw_contacts
        if isinstance(item, dict) and str(item.get("name") or "").strip()
    ]
    existing_by_id = {c.id: c for c in client.contacts if not c.is_deleted}
    kept_ids: set[int] = set()
    primary_picked = any(bool(item.get("is_primary")) for item in cleaned)

    synced: list[ClientContact] = []
    for idx, entry in enumerate(cleaned):
        raw_id = entry.get("id")
        contact = existing_by_id.get(int(raw_id)) if isinstance(raw_id, (int, str)) and str(raw_id).isdigit() else None
        is_primary = bool(entry.get("is_primary")) if primary_picked else idx == 0
        name = str(entry.get("name") or "").strip()
        phone = str(entry.get("phone") or "").strip()
        title = str(entry.get("title") or entry.get("position") or "").strip()
        email = str(entry.get("email") or "").strip()
        if contact is not None:
            contact.name = name
            contact.phone = phone
            contact.title = title
            contact.email = email
            contact.is_primary = is_primary
            contact.is_active = True
            kept_ids.add(contact.id)
            synced.append(contact)
        else:
            contact = ClientContact(
                client_id=client.id,
                name=name,
                phone=phone,
                title=title,
                email=email,
                is_primary=is_primary,
                is_active=True,
            )
            db.session.add(contact)
            synced.append(contact)

    for existing_id, contact in existing_by_id.items():
        if existing_id not in kept_ids:
            contact.soft_delete(actor_id)

    primary = next((c for c in synced if c.is_primary), synced[0] if synced else None)
    if primary is not None:
        client.contact_person = primary.name
        client.contact_phone = primary.phone
        client.contact_position = primary.title
    else:
        client.contact_person = ""
        client.contact_phone = ""
        client.contact_position = ""


@crm_bp.post("/clients")
@require_permission("clients", "manage")
def create_client():
    dto = ClientCreateDTO.from_request()
    account_manager_id = dto.account_manager_id
    if g.permission_scope in ("assigned", "own") or account_manager_id is None:
        account_manager_id = g.current_user.id

    if dto.status not in CLIENT_TRANSITIONS:
        abort(400, description=f"Invalid client status '{dto.status}'.")

    client = Client(
        code=generate_code(Client, "CLI"),
        name=dto.name,
        industry=dto.industry,
        company_reg=dto.company_reg,
        address=dto.address,
        logo_url=dto.logo_url,
        company_email=dto.company_email,
        telegram=dto.telegram,
        contact_person=dto.contact_person,
        contact_phone=dto.contact_phone,
        contact_position=dto.contact_position,
        referral_source=dto.referral_source,
        agreement_file_url=dto.agreement_file_url,
        billing_info_json=dto.billing_info,
        account_manager_id=account_manager_id,
        status=dto.status,
    )
    db.session.add(client)
    db.session.flush()
    if dto.contacts:
        _sync_client_contacts(client, dto.contacts, g.current_user.id)
    elif dto.contact_person or dto.contact_phone or dto.contact_position:
        db.session.add(
            ClientContact(
                client_id=client.id,
                name=dto.contact_person or "Primary Contact",
                phone=dto.contact_phone,
                title=dto.contact_position,
                is_primary=True,
                is_active=True,
            )
        )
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
    dto = ClientUpdateDTO.from_request()
    before = client.to_dict()

    if dto.has_field("status") and dto.status != client.status:
        validate_transition(CLIENT_TRANSITIONS, client.status, dto.status, "client")
        client.status = dto.status

    apply_dto_updates(
        client,
        dto,
        {
            "name": "name",
            "industry": "industry",
            "company_reg": "company_reg",
            "address": "address",
            "logo_url": "logo_url",
            "company_email": "company_email",
            "telegram": "telegram",
            "contact_person": "contact_person",
            "contact_phone": "contact_phone",
            "contact_position": "contact_position",
            "referral_source": "referral_source",
            "agreement_file_url": "agreement_file_url",
            "billing_info": "billing_info_json",
        },
    )
    if dto.has_field("account_manager_id") and g.permission_scope == "all":
        client.account_manager_id = dto.account_manager_id
    if dto.has_field("contacts") and dto.contacts is not None:
        _sync_client_contacts(client, dto.contacts, g.current_user.id)

    db.session.flush()
    after = client.to_dict()
    record_audit_log("client", "update", client.id, before, after)
    db.session.commit()
    return jsonify(client.to_dict(include_contacts=True)), 200


@crm_bp.get("/clients/<int:client_id>/contacts")
@require_permission("clients", "view")
def list_client_contacts(client_id: int):
    client = _get_client_or_404(client_id)
    return jsonify({"items": [c.to_dict() for c in client.contacts if not c.is_deleted]}), 200


@crm_bp.post("/clients/<int:client_id>/contacts")
@require_permission("clients", "manage")
def create_client_contact(client_id: int):
    client = _get_client_or_404(client_id)
    dto = ClientContactCreateDTO.from_request()

    if dto.is_primary:
        for existing in client.contacts:
            existing.is_primary = False

    contact = ClientContact(
        client_id=client.id,
        name=dto.name,
        email=dto.email,
        phone=dto.phone,
        title=dto.title,
        is_primary=dto.is_primary,
        is_active=dto.is_active,
    )
    db.session.add(contact)
    db.session.commit()
    return jsonify(contact.to_dict()), 201


@crm_bp.patch("/clients/<int:client_id>/contacts/<int:contact_id>")
@require_permission("clients", "manage")
def update_client_contact(client_id: int, contact_id: int):
    client = _get_client_or_404(client_id)
    contact = ClientContact.query.filter_by(id=contact_id, client_id=client.id).first()
    if contact is None or contact.is_deleted:
        abort(404, description="Client contact not found.")

    dto = ClientContactUpdateDTO.from_request()
    if dto.is_primary:
        for existing in client.contacts:
            existing.is_primary = existing.id == contact.id

    apply_dto_updates(contact, dto, {"name", "email", "phone", "title", "is_active"})
    db.session.commit()
    return jsonify(contact.to_dict()), 200


# --- Versioned Agreements ---


@crm_bp.get("/agreements")
@require_permission("agreements", "view")
def list_agreements():
    query = apply_deleted_filter(Agreement.query, Agreement)
    if g.permission_scope in ("assigned", "own"):
        query = query.join(Client).filter(Client.account_manager_id == g.current_user.id)

    for arg, col in (("client_id", Agreement.client_id), ("status", Agreement.status)):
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
    dto = AgreementCreateDTO.from_request()

    client = db.session.get(Client, dto.client_id)
    if client is None or client.is_deleted:
        abort(404, description="Client not found.")
    _check_client_access(client)

    if dto.expiry_date < dto.start_date:
        abort(400, description="expiry_date cannot be before start_date.")

    agreement_number = dto.agreement_number or generate_code(Agreement, "AGR")
    if Agreement.query.filter_by(agreement_number=agreement_number).first():
        abort(409, description="agreement_number already exists. Use /new-version to add a version.")

    agreement = Agreement(
        client_id=client.id,
        agreement_number=agreement_number,
        version=1,
        start_date=dto.start_date,
        expiry_date=dto.expiry_date,
        fee_type=dto.fee_type,
        fee_value=dto.fee_value,
        currency=dto.currency,
        payment_terms_days=dto.payment_terms_days,
        guarantee_days=dto.guarantee_days,
        replacement_policy=dto.replacement_policy,
        refund_policy=dto.refund_policy,
        signed_document_ref=dto.signed_document_ref,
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

    dto = AgreementUpdateDTO.from_request()
    before = agreement.to_dict()

    apply_dto_updates(
        agreement,
        dto,
        {
            "start_date",
            "expiry_date",
            "fee_type",
            "fee_value",
            "currency",
            "payment_terms_days",
            "guarantee_days",
            "replacement_policy",
            "refund_policy",
            "signed_document_ref",
        },
    )
    if agreement.expiry_date < agreement.start_date:
        abort(400, description="expiry_date cannot be before start_date.")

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
