"""Guarantee, Replacement, Finance, Expense, and Staff Commission endpoints."""

from datetime import date, datetime, timezone

from flask import Blueprint, abort, g, jsonify, request

from recrument_management_app.dtos.finance import (
    CommissionEvaluateDTO,
    CommissionRuleCreateDTO,
    CreditNoteCreateDTO,
    ExpenseCreateDTO,
    GuaranteeClaimCreateDTO,
    GuaranteeClaimResolveDTO,
    InvoiceApproveDTO,
    InvoiceCreateDTO,
    InvoiceVoidDTO,
    PaymentCreateDTO,
)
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
    InvoiceItem,
    Payment,
)
from recrument_management_app.models.recruitment import Candidate, JobAssignment
from recrument_management_app.models.selection import Placement
from recrument_management_app.security.rbac import require_permission, resolve_user_scope
from recrument_management_app.services.audit import record_audit_log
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


def _resolve_invoice_candidate_map(invoice_ids: list[int]) -> dict[int, int]:
    """Map invoice_id -> candidate_id using invoice.candidate_id or linked InvoiceItem placement."""
    if not invoice_ids:
        return {}
    mapping: dict[int, int] = {}
    rows = (
        db.session.query(InvoiceItem.invoice_id, Placement.candidate_id)
        .join(Placement, InvoiceItem.placement_id == Placement.id)
        .filter(InvoiceItem.invoice_id.in_(invoice_ids))
        .all()
    )
    for inv_id, cand_id in rows:
        if inv_id not in mapping and cand_id is not None:
            mapping[inv_id] = cand_id
    return mapping


def _batch_client_candidate_names(
    client_ids: set[int], candidate_ids: set[int]
) -> tuple[dict[int, str], dict[int, str]]:
    clients = (
        {c.id: c.name for c in Client.query.filter(Client.id.in_(client_ids)).all()}
        if client_ids
        else {}
    )
    candidates = (
        {c.id: c.full_name for c in Candidate.query.filter(Candidate.id.in_(candidate_ids)).all()}
        if candidate_ids
        else {}
    )
    return clients, candidates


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

    dto = GuaranteeClaimCreateDTO.from_request()
    claim = create_guarantee_claim(guarantee, dto.provided_dict(), g.current_user)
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

    dto = GuaranteeClaimResolveDTO.from_request()
    resolved = resolve_guarantee_claim(claim, dto.provided_dict(), g.current_user)
    if dto.decision == "approve":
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

    inv_cand_fallback = _resolve_invoice_candidate_map(
        [inv.id for inv in invoices if inv.candidate_id is None]
    )
    client_ids = {inv.client_id for inv in invoices if inv.client_id}
    candidate_ids = {
        inv.candidate_id or inv_cand_fallback.get(inv.id)
        for inv in invoices
        if (inv.candidate_id or inv_cand_fallback.get(inv.id)) is not None
    }
    client_names, candidate_names = _batch_client_candidate_names(client_ids, candidate_ids)

    payload_items = []
    for inv in invoices:
        item = inv.to_dict()
        cand_id = inv.candidate_id or inv_cand_fallback.get(inv.id)
        item["candidate_id"] = cand_id
        item["client_name"] = client_names.get(inv.client_id, "")
        item["candidate_name"] = candidate_names.get(cand_id, "") if cand_id else ""
        payload_items.append(item)
    return jsonify({"items": payload_items}), 200


@finance_bp.post("/invoices")
@require_permission("invoices", "manage")
def create_invoice():
    dto = InvoiceCreateDTO.from_request()
    invoice, created = create_manual_invoice(dto.provided_dict(), g.current_user)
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
    dto = InvoiceApproveDTO.from_request(allow_empty_body=True)
    approved = approve_invoice(invoice, dto.provided_dict(), g.current_user)
    db.session.commit()
    return jsonify(approved.to_dict(include_details=True)), 200


@finance_bp.post("/invoices/<int:invoice_id>/payments")
@require_permission("payments", "manage")
def record_payment_route(invoice_id: int):
    invoice = db.session.query(Invoice).filter(Invoice.id == invoice_id).with_for_update().first()
    if invoice is None:
        abort(404, description="Invoice not found.")
    dto = PaymentCreateDTO.from_request()
    payment = record_invoice_payment(invoice, dto.provided_dict(), g.current_user)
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
    dto = InvoiceVoidDTO.from_request()
    voided = void_invoice(invoice, dto.reason, g.current_user)
    db.session.commit()
    return jsonify(voided.to_dict()), 200


@finance_bp.get("/payments")
@require_permission("payments", "view")
def list_payments():
    query = Payment.query.join(Invoice, Payment.invoice_id == Invoice.id)
    if g.permission_scope in ("assigned", "own"):
        query = query.join(Client, Invoice.client_id == Client.id).filter(
            Client.account_manager_id == g.current_user.id
        )
    invoice_id = request.args.get("invoice_id", type=int)
    if invoice_id:
        query = query.filter(Payment.invoice_id == invoice_id)

    payments = query.order_by(Payment.payment_date.desc(), Payment.id.desc()).all()
    inv_map = {
        inv.id: inv
        for inv in Invoice.query.filter(Invoice.id.in_({p.invoice_id for p in payments})).all()
    } if payments else {}
    inv_cand_fallback = _resolve_invoice_candidate_map(
        [inv.id for inv in inv_map.values() if inv.candidate_id is None]
    )
    client_ids = {inv.client_id for inv in inv_map.values() if inv.client_id}
    candidate_ids = {
        inv.candidate_id or inv_cand_fallback.get(inv.id)
        for inv in inv_map.values()
        if (inv.candidate_id or inv_cand_fallback.get(inv.id)) is not None
    }
    client_names, candidate_names = _batch_client_candidate_names(client_ids, candidate_ids)

    payload_items = []
    for p in payments:
        item = p.to_dict()
        inv = inv_map.get(p.invoice_id)
        cand_id = (inv.candidate_id or inv_cand_fallback.get(inv.id)) if inv else None
        item["invoice_number"] = inv.invoice_number if inv else ""
        item["currency"] = inv.currency if inv else "USD"
        item["client_id"] = inv.client_id if inv else None
        item["client_name"] = client_names.get(inv.client_id, "") if inv else ""
        item["candidate_id"] = cand_id
        item["candidate_name"] = candidate_names.get(cand_id, "") if cand_id else ""
        payload_items.append(item)
    return jsonify({"items": payload_items}), 200


@finance_bp.get("/credit-notes")
@require_permission("invoices", "view")
def list_credit_notes():
    query = CreditNote.query.join(Invoice, CreditNote.invoice_id == Invoice.id)
    if g.permission_scope in ("assigned", "own"):
        query = query.join(Client, Invoice.client_id == Client.id).filter(
            Client.account_manager_id == g.current_user.id
        )
    notes = query.order_by(CreditNote.id.desc()).all()
    inv_map = {
        inv.id: inv
        for inv in Invoice.query.filter(Invoice.id.in_({n.invoice_id for n in notes})).all()
    } if notes else {}
    inv_cand_fallback = _resolve_invoice_candidate_map(
        [inv.id for inv in inv_map.values() if inv.candidate_id is None]
    )
    client_ids = {inv.client_id for inv in inv_map.values() if inv.client_id}
    candidate_ids = {
        inv.candidate_id or inv_cand_fallback.get(inv.id)
        for inv in inv_map.values()
        if (inv.candidate_id or inv_cand_fallback.get(inv.id)) is not None
    }
    client_names, candidate_names = _batch_client_candidate_names(client_ids, candidate_ids)

    payload_items = []
    for cn in notes:
        item = cn.to_dict()
        inv = inv_map.get(cn.invoice_id)
        cand_id = (inv.candidate_id or inv_cand_fallback.get(inv.id)) if inv else None
        item["invoice_number"] = inv.invoice_number if inv else ""
        item["currency"] = inv.currency if inv else "USD"
        item["client_id"] = inv.client_id if inv else None
        item["client_name"] = client_names.get(inv.client_id, "") if inv else ""
        item["candidate_id"] = cand_id
        item["candidate_name"] = candidate_names.get(cand_id, "") if cand_id else ""
        payload_items.append(item)
    return jsonify({"items": payload_items}), 200


@finance_bp.post("/credit-notes")
@require_permission("invoices", "manage")
def create_credit_note():
    dto = CreditNoteCreateDTO.from_request()
    invoice = db.session.get(Invoice, dto.invoice_id)
    if invoice is None:
        abort(404, description="Invoice not found.")
    cn = issue_credit_note(
        invoice,
        amount=dto.amount,
        reason=dto.reason,
        actor=g.current_user,
    )
    db.session.commit()
    return jsonify({"credit_note": cn.to_dict(), "invoice": invoice.to_dict()}), 201


# --- Expenses ---


@finance_bp.get("/expenses")
@require_permission("invoices", "view")
def list_expenses():
    expenses = Expense.query.order_by(Expense.incurred_on.desc(), Expense.id.desc()).all()
    client_ids = {e.client_id for e in expenses if e.client_id}
    candidate_ids = {e.candidate_id for e in expenses if e.candidate_id}
    client_names, candidate_names = _batch_client_candidate_names(client_ids, candidate_ids)

    payload_items = []
    for e in expenses:
        item = e.to_dict()
        item["client_name"] = client_names.get(e.client_id, "") if e.client_id else ""
        item["candidate_name"] = candidate_names.get(e.candidate_id, "") if e.candidate_id else ""
        payload_items.append(item)
    return jsonify({"items": payload_items}), 200


@finance_bp.post("/expenses")
@require_permission("invoices", "manage")
def create_expense():
    dto = ExpenseCreateDTO.from_request()
    if dto.client_id is not None:
        cli = db.session.get(Client, dto.client_id)
        if cli is None or cli.is_deleted:
            abort(404, description="Client not found.")
    if dto.candidate_id is not None:
        cand = db.session.get(Candidate, dto.candidate_id)
        if cand is None or cand.is_deleted:
            abort(404, description="Candidate not found.")

    expense = Expense(
        category=dto.category,
        amount=round(dto.amount, 2),
        currency=dto.currency,
        incurred_on=dto.incurred_on or date.today(),
        client_id=dto.client_id,
        candidate_id=dto.candidate_id,
        description=dto.description,
        recorded_by_id=g.current_user.id,
    )
    db.session.add(expense)
    db.session.flush()
    record_audit_log("expense", "create", expense.id, None, expense.to_dict())
    db.session.commit()
    item = expense.to_dict()
    if expense.client_id or expense.candidate_id:
        client_names, candidate_names = _batch_client_candidate_names(
            {expense.client_id} if expense.client_id else set(),
            {expense.candidate_id} if expense.candidate_id else set(),
        )
        item["client_name"] = client_names.get(expense.client_id, "") if expense.client_id else ""
        item["candidate_name"] = candidate_names.get(expense.candidate_id, "") if expense.candidate_id else ""
    else:
        item["client_name"] = ""
        item["candidate_name"] = ""
    return jsonify(item), 201


# --- Commission Rules & Staff Commissions ---


@finance_bp.get("/commission-rules")
@require_permission("commissions", "view")
def list_commission_rules():
    rules = CommissionRule.query.order_by(CommissionRule.id.asc()).all()
    return jsonify({"items": [r.to_dict() for r in rules]}), 200


@finance_bp.post("/commission-rules")
@require_permission("commissions", "manage")
def create_commission_rule():
    dto = CommissionRuleCreateDTO.from_request()
    if CommissionRule.query.filter_by(name=dto.name).first():
        abort(409, description="Commission rule name already exists.")

    rule = CommissionRule(
        name=dto.name,
        role_type=dto.role_type,
        rate_pct=dto.rate_pct,
        trigger_event=dto.trigger_event,
        is_active=dto.is_active,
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
    dto = CommissionEvaluateDTO.from_request()
    placement = db.session.get(Placement, dto.placement_id)
    if placement is None:
        abort(404, description="Placement not found.")
    commission = evaluate_commission(placement, dto.provided_dict(), g.current_user)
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
