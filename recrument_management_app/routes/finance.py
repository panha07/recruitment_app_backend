"""Guarantee, Replacement, Finance, Expense, and Staff Commission endpoints."""

from datetime import date, datetime, timezone

from flask import Blueprint, abort, g, jsonify, request

from recrument_management_app.extensions import db
from recrument_management_app.models.crm import Client
from recrument_management_app.models.finance import (
    Commission,
    CommissionRule,
    CreditNote,
    Expense,
    Guarantee,
    GuaranteeClaim,
    Invoice,
)
from recrument_management_app.models.recruitment import JobAssignment
from recrument_management_app.models.selection import Placement
from recrument_management_app.routes.helpers import get_json_object, require_fields
from recrument_management_app.security.rbac import require_permission, resolve_user_scope
from recrument_management_app.services.audit import record_audit_log
from recrument_management_app.services.crm_service import parse_iso_date
from recrument_management_app.services.events import emit_domain_event
from recrument_management_app.services.finance_service import (
    approve_invoice,
    create_draft_invoice_for_placement,
    create_guarantee_claim,
    create_manual_invoice,
    evaluate_commission,
    is_commission_eligible,
    issue_credit_note,
    record_invoice_payment,
    resolve_guarantee_claim,
    void_invoice,
)
from recrument_management_app.services.state_machine import (
    COMMISSION_TRANSITIONS,
    COMMISSION_TRIGGERS,
    GUARANTEE_TRANSITIONS,
    validate_transition,
)

finance_bp = Blueprint("finance", __name__)


def _scoped_placement_ids():
    query = db.session.query(Placement.id)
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
    return query


def _check_invoice_scope(invoice: Invoice) -> None:
    if g.permission_scope in ("assigned", "own"):
        client = db.session.get(Client, invoice.client_id)
        if client is None or client.account_manager_id != g.current_user.id:
            abort(403, description="Invoice is outside your assigned scope.")


# --- Guarantees & Claims ---


@finance_bp.get("/guarantees")
@require_permission("placements", "view")
def list_guarantees():
    query = Guarantee.query.filter(Guarantee.placement_id.in_(_scoped_placement_ids()))
    status = request.args.get("status")
    if status:
        query = query.filter_by(status=status)
    guarantees = query.order_by(Guarantee.id.desc()).all()
    return jsonify({"items": [g_item.to_dict(include_claims=True) for g_item in guarantees]}), 200


@finance_bp.get("/guarantees/<int:guarantee_id>")
@require_permission("placements", "view")
def get_guarantee(guarantee_id: int):
    guarantee = db.session.get(Guarantee, guarantee_id)
    if guarantee is None:
        abort(404, description="Guarantee not found.")
    if guarantee.placement_id not in {pid[0] for pid in _scoped_placement_ids().all()}:
        abort(403, description="Guarantee is outside your assigned scope.")
    return jsonify(guarantee.to_dict(include_claims=True)), 200


@finance_bp.post("/guarantees/<int:guarantee_id>/complete")
@require_permission("placements", "manage")
def complete_guarantee(guarantee_id: int):
    guarantee = db.session.get(Guarantee, guarantee_id)
    if guarantee is None:
        abort(404, description="Guarantee not found.")
    if guarantee.placement_id not in {pid[0] for pid in _scoped_placement_ids().all()}:
        abort(403, description="Guarantee is outside your assigned scope.")

    validate_transition(GUARANTEE_TRANSITIONS, guarantee.status, "completed", "guarantee")
    before = guarantee.to_dict()
    guarantee.status = "completed"
    guarantee.completed_at = datetime.now(timezone.utc)
    record_audit_log("guarantee", "complete", guarantee.id, before, guarantee.to_dict())
    emit_domain_event(
        "GuaranteeCompleted",
        "guarantee",
        guarantee.id,
        {"assigned_to_id": g.current_user.id},
        idempotency_key=f"guarantee-completed-{guarantee.id}",
    )
    db.session.commit()
    return jsonify(guarantee.to_dict(include_claims=True)), 200


@finance_bp.post("/guarantees/<int:guarantee_id>/claims")
@require_permission("placements", "manage")
def submit_guarantee_claim(guarantee_id: int):
    guarantee = db.session.get(Guarantee, guarantee_id)
    if guarantee is None:
        abort(404, description="Guarantee not found.")
    if guarantee.placement_id not in {pid[0] for pid in _scoped_placement_ids().all()}:
        abort(403, description="Guarantee is outside your assigned scope.")

    payload = get_json_object()
    require_fields(payload, ("claim_type", "reason"))
    claim = create_guarantee_claim(guarantee, payload, g.current_user)
    db.session.commit()
    return jsonify(claim.to_dict()), 201


@finance_bp.get("/guarantee-claims")
@require_permission("placements", "view")
def list_guarantee_claims():
    scoped_g_ids = db.session.query(Guarantee.id).filter(
        Guarantee.placement_id.in_(_scoped_placement_ids())
    )
    query = GuaranteeClaim.query.filter(GuaranteeClaim.guarantee_id.in_(scoped_g_ids))
    status = request.args.get("status")
    if status:
        query = query.filter_by(status=status)
    claims = query.order_by(GuaranteeClaim.id.desc()).all()
    return jsonify({"items": [c.to_dict() for c in claims]}), 200


@finance_bp.post("/guarantee-claims/<int:claim_id>/resolve")
@require_permission("placements", "view")
def resolve_claim(claim_id: int):
    role_name = g.current_user.role.name if g.current_user.role else ""
    can_resolve = (
        role_name in ("admin", "manager")
        or resolve_user_scope(g.current_user, "invoices", "manage") is not None
    )
    if not can_resolve:
        abort(403, description="Only managers, finance, or admins can resolve guarantee claims.")

    claim = db.session.get(GuaranteeClaim, claim_id)
    if claim is None:
        abort(404, description="Guarantee claim not found.")

    payload = get_json_object()
    require_fields(payload, ("decision",))
    resolved = resolve_guarantee_claim(claim, payload, g.current_user)
    if payload["decision"] == "approve":
        emit_domain_event(
            "GuaranteeClaimApproved",
            "guarantee_claim",
            claim.id,
            {"assigned_to_id": claim.created_by_id},
            idempotency_key=f"claim-approved-{claim.id}",
        )
    db.session.commit()
    return jsonify(resolved.to_dict()), 200


# --- Invoices, Payments & Credit Notes ---


@finance_bp.get("/invoices")
@require_permission("invoices", "view")
def list_invoices():
    query = Invoice.query
    if g.permission_scope in ("assigned", "own"):
        query = query.join(Client).filter(Client.account_manager_id == g.current_user.id)

    for arg, col in (("client_id", Invoice.client_id), ("status", Invoice.status)):
        val = request.args.get(arg)
        if val:
            query = query.filter(col == val)

    invoices = query.order_by(Invoice.id.desc()).all()
    if request.args.get("overdue") in ("true", "1"):
        invoices = [inv for inv in invoices if inv.is_overdue]
    return jsonify({"items": [inv.to_dict() for inv in invoices]}), 200


@finance_bp.post("/invoices")
@require_permission("invoices", "manage")
def create_invoice():
    payload = get_json_object()
    require_fields(payload, ("client_id", "agreement_id", "items"))
    invoice, created = create_manual_invoice(payload, g.current_user)
    db.session.commit()
    return jsonify(invoice.to_dict(include_details=True)), 201 if created else 200


@finance_bp.post("/invoices/from-placement/<int:placement_id>")
@require_permission("invoices", "manage")
def create_invoice_from_placement(placement_id: int):
    placement = db.session.get(Placement, placement_id)
    if placement is None:
        abort(404, description="Placement not found.")
    invoice = create_draft_invoice_for_placement(placement, g.current_user)
    if invoice is None:
        abort(400, description="Replacement placements do not generate automatic fee invoices.")
    db.session.commit()
    return jsonify(invoice.to_dict(include_details=True)), 200


@finance_bp.get("/invoices/<int:invoice_id>")
@require_permission("invoices", "view")
def get_invoice(invoice_id: int):
    invoice = db.session.get(Invoice, invoice_id)
    if invoice is None:
        abort(404, description="Invoice not found.")
    _check_invoice_scope(invoice)
    return jsonify(invoice.to_dict(include_details=True)), 200


@finance_bp.post("/invoices/<int:invoice_id>/approve")
@require_permission("invoices", "manage")
def approve_invoice_route(invoice_id: int):
    invoice = db.session.get(Invoice, invoice_id)
    if invoice is None:
        abort(404, description="Invoice not found.")
    payload = get_json_object() if request.data else {}
    approved = approve_invoice(invoice, payload, g.current_user)
    db.session.commit()
    return jsonify(approved.to_dict(include_details=True)), 200


@finance_bp.post("/invoices/<int:invoice_id>/payments")
@require_permission("payments", "manage")
def record_payment_route(invoice_id: int):
    invoice = db.session.get(Invoice, invoice_id)
    if invoice is None:
        abort(404, description="Invoice not found.")
    payload = get_json_object()
    require_fields(payload, ("amount",))
    payment = record_invoice_payment(invoice, payload, g.current_user)
    if invoice.status == "paid":
        emit_domain_event(
            "PaymentCompleted",
            "invoice",
            invoice.id,
            {"assigned_to_id": g.current_user.id},
            idempotency_key=f"payment-completed-{invoice.id}",
        )
    db.session.commit()
    return jsonify({"payment": payment.to_dict(), "invoice": invoice.to_dict(include_details=True)}), 201


@finance_bp.post("/invoices/<int:invoice_id>/void")
@require_permission("invoices", "manage")
def void_invoice_route(invoice_id: int):
    invoice = db.session.get(Invoice, invoice_id)
    if invoice is None:
        abort(404, description="Invoice not found.")
    payload = get_json_object()
    require_fields(payload, ("reason",))
    voided = void_invoice(invoice, payload["reason"], g.current_user)
    db.session.commit()
    return jsonify(voided.to_dict()), 200


@finance_bp.get("/credit-notes")
@require_permission("invoices", "view")
def list_credit_notes():
    notes = CreditNote.query.order_by(CreditNote.id.desc()).all()
    return jsonify({"items": [cn.to_dict() for cn in notes]}), 200


@finance_bp.post("/credit-notes")
@require_permission("invoices", "manage")
def create_credit_note():
    payload = get_json_object()
    require_fields(payload, ("invoice_id", "amount", "reason"))
    invoice = db.session.get(Invoice, payload["invoice_id"])
    if invoice is None:
        abort(404, description="Invoice not found.")
    cn = issue_credit_note(
        invoice,
        amount=float(payload["amount"]),
        reason=payload["reason"],
        actor=g.current_user,
    )
    db.session.commit()
    return jsonify({"credit_note": cn.to_dict(), "invoice": invoice.to_dict()}), 201


# --- Expenses ---


@finance_bp.get("/expenses")
@require_permission("invoices", "view")
def list_expenses():
    expenses = Expense.query.order_by(Expense.incurred_on.desc(), Expense.id.desc()).all()
    return jsonify({"items": [e.to_dict() for e in expenses]}), 200


@finance_bp.post("/expenses")
@require_permission("invoices", "manage")
def create_expense():
    payload = get_json_object()
    require_fields(payload, ("category", "amount"))
    amount = round(float(payload["amount"]), 2)
    if amount <= 0:
        abort(400, description="Expense amount must be greater than zero.")
    incurred_on = (
        parse_iso_date(payload["incurred_on"], "incurred_on")
        if payload.get("incurred_on")
        else date.today()
    )
    expense = Expense(
        category=payload["category"],
        amount=amount,
        currency=payload.get("currency", "USD"),
        incurred_on=incurred_on,
        description=payload.get("description", ""),
        recorded_by_id=g.current_user.id,
    )
    db.session.add(expense)
    db.session.flush()
    record_audit_log("expense", "create", expense.id, None, expense.to_dict())
    db.session.commit()
    return jsonify(expense.to_dict()), 201


# --- Commission Rules & Staff Commissions ---


@finance_bp.get("/commission-rules")
@require_permission("commissions", "view")
def list_commission_rules():
    rules = CommissionRule.query.order_by(CommissionRule.id.asc()).all()
    return jsonify({"items": [r.to_dict() for r in rules]}), 200


@finance_bp.post("/commission-rules")
@require_permission("commissions", "manage")
def create_commission_rule():
    payload = get_json_object()
    require_fields(payload, ("name", "rate_pct"))
    trigger_event = payload.get("trigger_event", "paid")
    if trigger_event not in COMMISSION_TRIGGERS:
        abort(400, description=f"Invalid trigger_event '{trigger_event}'.")
    if CommissionRule.query.filter_by(name=payload["name"]).first():
        abort(409, description="Commission rule name already exists.")

    rule = CommissionRule(
        name=payload["name"],
        role_type=payload.get("role_type", "recruiter"),
        rate_pct=float(payload["rate_pct"]),
        trigger_event=trigger_event,
        is_active=bool(payload.get("is_active", True)),
    )
    db.session.add(rule)
    db.session.commit()
    return jsonify(rule.to_dict()), 201


@finance_bp.get("/commissions")
@require_permission("commissions", "view")
def list_commissions():
    query = Commission.query
    if g.permission_scope == "own":
        query = query.filter_by(user_id=g.current_user.id)
    status = request.args.get("status")
    if status:
        query = query.filter_by(status=status)
    items = query.order_by(Commission.id.desc()).all()
    return jsonify({"items": [c.to_dict() for c in items]}), 200


@finance_bp.post("/commissions/evaluate")
@require_permission("commissions", "manage")
def evaluate_commission_route():
    payload = get_json_object()
    require_fields(payload, ("placement_id",))
    placement = db.session.get(Placement, payload["placement_id"])
    if placement is None:
        abort(404, description="Placement not found.")
    commission = evaluate_commission(placement, payload, g.current_user)
    db.session.commit()
    return jsonify(commission.to_dict()), 201


@finance_bp.post("/commissions/<int:commission_id>/approve")
@require_permission("commissions", "approve")
def approve_commission(commission_id: int):
    commission = db.session.get(Commission, commission_id)
    if commission is None:
        abort(404, description="Commission not found.")
    validate_transition(COMMISSION_TRANSITIONS, commission.status, "approved", "commission")
    before = commission.to_dict()
    commission.status = "approved"
    commission.approved_by_id = g.current_user.id
    commission.approved_at = datetime.now(timezone.utc)
    record_audit_log("commission", "approve", commission.id, before, commission.to_dict())
    db.session.commit()
    return jsonify(commission.to_dict()), 200


@finance_bp.post("/commissions/<int:commission_id>/mark-payable")
@require_permission("commissions", "manage")
def mark_commission_payable(commission_id: int):
    commission = db.session.get(Commission, commission_id)
    if commission is None:
        abort(404, description="Commission not found.")
    validate_transition(COMMISSION_TRANSITIONS, commission.status, "payable", "commission")
    eligible, reason = is_commission_eligible(commission)
    if not eligible:
        abort(400, description=reason)

    before = commission.to_dict()
    commission.status = "payable"
    record_audit_log("commission", "mark_payable", commission.id, before, commission.to_dict())
    db.session.commit()
    return jsonify(commission.to_dict()), 200


@finance_bp.post("/commissions/<int:commission_id>/pay")
@require_permission("commissions", "manage")
def pay_commission(commission_id: int):
    commission = db.session.get(Commission, commission_id)
    if commission is None:
        abort(404, description="Commission not found.")
    validate_transition(COMMISSION_TRANSITIONS, commission.status, "paid", "commission")
    before = commission.to_dict()
    commission.status = "paid"
    commission.paid_by_id = g.current_user.id
    commission.paid_at = datetime.now(timezone.utc)
    record_audit_log("commission", "pay", commission.id, before, commission.to_dict())
    db.session.commit()
    return jsonify(commission.to_dict()), 200
