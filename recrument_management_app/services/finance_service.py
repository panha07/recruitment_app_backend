"""Guarantee, Replacement, Finance, and Commission business logic."""

from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from typing import Any

from flask import abort

from recrument_management_app.extensions import db
from recrument_management_app.models.crm import Agreement, Client
from recrument_management_app.models.finance import (
    Commission,
    CommissionRule,
    CreditNote,
    Guarantee,
    GuaranteeClaim,
    Invoice,
    InvoiceItem,
    Payment,
)
from recrument_management_app.models.foundation import Organization, User
from recrument_management_app.models.recruitment import Candidate, Job
from recrument_management_app.models.selection import Placement
from recrument_management_app.services.audit import record_audit_log
from recrument_management_app.services.crm_service import generate_code, parse_iso_date
from recrument_management_app.services.state_machine import (
    CLAIM_TYPES,
    GUARANTEE_CLAIM_TRANSITIONS,
    GUARANTEE_TRANSITIONS,
    INVOICE_TRANSITIONS,
    PAYMENT_METHODS,
    validate_transition,
)


def _money(value: Any) -> Decimal:
    return Decimal(str(value or 0)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _money_float(value: Decimal) -> float:
    return float(value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def _get_default_tax_rate() -> float:
    org = Organization.query.first()
    return float(org.default_tax_rate) if org else 0.0


def _ensure_placement_not_billed(placement_id: int) -> None:
    existing_item = (
        InvoiceItem.query.join(Invoice)
        .filter(InvoiceItem.placement_id == placement_id, Invoice.status != "void")
        .first()
    )
    if existing_item is not None:
        abort(409, description=f"Placement {placement_id} is already billed on a non-void invoice.")


def create_guarantee_for_placement(placement: Placement) -> Guarantee:
    """Create a Guarantee record starting on the placement's joining date."""
    existing = Guarantee.query.filter_by(placement_id=placement.id).first()
    if existing is not None:
        return existing

    end_date = placement.joining_date + timedelta(days=placement.guarantee_days)
    status = "active" if placement.guarantee_days > 0 else "completed"
    guarantee = Guarantee(
        placement_id=placement.id,
        start_date=placement.joining_date,
        end_date=end_date,
        status=status,
        completed_at=datetime.now(timezone.utc) if status == "completed" else None,
    )
    db.session.add(guarantee)
    db.session.flush()
    return guarantee


def create_draft_invoice_for_placement(
    placement: Placement, actor: User, tax_rate: float | None = None
) -> Invoice | None:
    """Idempotently create a draft invoice for a confirmed placement."""
    if placement.replaces_placement_id is not None:
        # Replacement placements do not generate duplicate placement charges by default.
        return None

    idem_key = f"placement-{placement.id}"
    existing = Invoice.query.filter_by(idempotency_key=idem_key).first()
    if existing is not None:
        return existing

    _ensure_placement_not_billed(placement.id)

    job = db.session.get(Job, placement.job_id)
    effective_tax_rate = _get_default_tax_rate() if tax_rate is None else float(tax_rate)
    subtotal_dec = _money(placement.calculated_fee)
    tax_dec = (subtotal_dec * Decimal(str(effective_tax_rate)) / Decimal("100")).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP
    )
    total_dec = subtotal_dec + tax_dec
    subtotal = _money_float(subtotal_dec)
    tax_amount = _money_float(tax_dec)
    total_amount = _money_float(total_dec)

    invoice = Invoice(
        invoice_number=generate_code(Invoice, "INV"),
        client_id=placement.client_id,
        agreement_id=job.agreement_id,
        candidate_id=placement.candidate_id,
        status="draft",
        currency=placement.currency,
        subtotal=subtotal,
        tax_rate=effective_tax_rate,
        tax_amount=tax_amount,
        total_amount=total_amount,
        idempotency_key=idem_key,
        created_by_id=actor.id,
    )
    db.session.add(invoice)
    db.session.flush()

    item = InvoiceItem(
        invoice_id=invoice.id,
        placement_id=placement.id,
        description=f"Placement fee for {placement.placement_code} ({job.title})",
        amount=subtotal,
        tax_amount=tax_amount,
    )
    db.session.add(item)
    db.session.flush()
    record_audit_log("invoice", "create", invoice.id, None, invoice.to_dict(include_details=True))
    return invoice


def create_manual_invoice(payload: dict[str, Any], actor: User) -> tuple[Invoice, bool]:
    """Create a manual/retainer/milestone invoice, honoring idempotency_key."""
    idem_key = payload.get("idempotency_key")
    if idem_key:
        existing = Invoice.query.filter_by(idempotency_key=idem_key).first()
        if existing is not None:
            return existing, False

    client = db.session.get(Client, payload["client_id"])
    if client is None:
        abort(404, description="Client not found.")
    agreement = db.session.get(Agreement, payload["agreement_id"])
    if agreement is None or agreement.client_id != client.id:
        abort(400, description="Agreement does not belong to the specified client.")

    items_payload = payload.get("items")
    if not isinstance(items_payload, list) or not items_payload:
        abort(400, description="items must be a non-empty list.")

    tax_rate = float(payload.get("tax_rate", _get_default_tax_rate()))
    if tax_rate < 0:
        abort(400, description="tax_rate cannot be negative.")

    subtotal_dec = Decimal("0.00")
    tax_rate_dec = Decimal(str(tax_rate))
    inferred_candidate_id = payload.get("candidate_id")
    if inferred_candidate_id is not None:
        cand = db.session.get(Candidate, inferred_candidate_id)
        if cand is None or cand.is_deleted:
            abort(404, description="Candidate not found.")
    parsed_items: list[dict[str, Any]] = []
    for entry in items_payload:
        if not isinstance(entry, dict) or not entry.get("description") or entry.get("amount") is None:
            abort(400, description="Each invoice item requires description and amount.")
        amt_dec = _money(entry["amount"])
        if amt_dec < 0:
            abort(400, description="Item amount cannot be negative.")
        placement_id = entry.get("placement_id")
        if placement_id is not None:
            placement_obj = db.session.get(Placement, placement_id)
            if placement_obj is None:
                abort(404, description=f"Placement {placement_id} not found.")
            _ensure_placement_not_billed(placement_id)
            if inferred_candidate_id is None:
                inferred_candidate_id = placement_obj.candidate_id
        item_tax_dec = (amt_dec * tax_rate_dec / Decimal("100")).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )
        subtotal_dec += amt_dec
        parsed_items.append(
            {
                "placement_id": placement_id,
                "description": entry["description"],
                "amount": _money_float(amt_dec),
                "tax_amount": _money_float(item_tax_dec),
            }
        )

    tax_dec = (subtotal_dec * tax_rate_dec / Decimal("100")).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP
    )
    total_dec = subtotal_dec + tax_dec
    subtotal = _money_float(subtotal_dec)
    tax_amount = _money_float(tax_dec)
    total_amount = _money_float(total_dec)

    invoice = Invoice(
        invoice_number=generate_code(Invoice, "INV"),
        client_id=client.id,
        agreement_id=agreement.id,
        candidate_id=inferred_candidate_id,
        status="draft",
        currency=payload.get("currency", agreement.currency),
        subtotal=subtotal,
        tax_rate=tax_rate,
        tax_amount=tax_amount,
        total_amount=total_amount,
        idempotency_key=idem_key,
        created_by_id=actor.id,
    )
    db.session.add(invoice)
    db.session.flush()

    for entry in parsed_items:
        db.session.add(InvoiceItem(invoice_id=invoice.id, **entry))
    db.session.flush()

    record_audit_log("invoice", "create", invoice.id, None, invoice.to_dict(include_details=True))
    return invoice, True


def approve_invoice(invoice: Invoice, payload: dict[str, Any], actor: User) -> Invoice:
    """Approve a draft invoice and issue it with issue/due dates."""
    validate_transition(INVOICE_TRANSITIONS, invoice.status, "issued", "invoice")
    if invoice.status != "draft":
        abort(400, description="Only draft invoices can be approved.")

    before = invoice.to_dict()
    agreement = db.session.get(Agreement, invoice.agreement_id)
    issue_date = (
        parse_iso_date(payload["issue_date"], "issue_date")
        if payload.get("issue_date")
        else date.today()
    )
    due_date = (
        parse_iso_date(payload["due_date"], "due_date")
        if payload.get("due_date")
        else issue_date + timedelta(days=agreement.payment_terms_days if agreement else 30)
    )

    invoice.status = "issued"
    invoice.issue_date = issue_date
    invoice.due_date = due_date
    invoice.approved_by_id = actor.id
    invoice.approved_at = datetime.now(timezone.utc)
    db.session.flush()

    record_audit_log("invoice", "approve", invoice.id, before, invoice.to_dict())
    return invoice


def record_invoice_payment(invoice: Invoice, payload: dict[str, Any], actor: User) -> Payment:
    """Record a full or partial payment on an issued invoice."""
    if invoice.status not in ("issued", "partially_paid"):
        abort(400, description=f"Cannot record payment on invoice in '{invoice.status}' status.")

    amount_dec = _money(payload["amount"])
    amount = _money_float(amount_dec)
    remaining_dec = _money(invoice.remaining_balance)
    if amount_dec <= 0:
        abort(400, description="Payment amount must be greater than zero.")
    if amount_dec > remaining_dec:
        abort(
            400,
            description=f"Payment amount {amount} exceeds remaining balance {invoice.remaining_balance}.",
        )

    method = payload.get("method", "bank_transfer")
    if method not in PAYMENT_METHODS:
        abort(400, description=f"Invalid payment method '{method}'.")

    payment_date = (
        parse_iso_date(payload["payment_date"], "payment_date")
        if payload.get("payment_date")
        else date.today()
    )

    before_inv = invoice.to_dict()
    payment = Payment(
        receipt_number=generate_code(Payment, "RCP"),
        invoice_id=invoice.id,
        amount=amount,
        payment_date=payment_date,
        method=method,
        reference=payload.get("reference", ""),
        recorded_by_id=actor.id,
    )
    db.session.add(payment)

    invoice.paid_amount = _money_float(_money(invoice.paid_amount) + amount_dec)
    invoice.status = "paid" if invoice.remaining_balance == 0 else "partially_paid"
    db.session.flush()

    record_audit_log("payment", "create", payment.id, before_inv, invoice.to_dict())
    return payment


def void_invoice(invoice: Invoice, reason: str, actor: User) -> Invoice:
    """Void an unpaid invoice instead of deleting it."""
    if not reason.strip():
        abort(400, description="reason is required to void an invoice.")
    if invoice.paid_amount > 0:
        abort(400, description="Cannot void an invoice with recorded payments; issue a credit note instead.")

    validate_transition(INVOICE_TRANSITIONS, invoice.status, "void", "invoice")
    before = invoice.to_dict()
    invoice.status = "void"
    invoice.void_reason = reason.strip()
    db.session.flush()
    record_audit_log("invoice", "void", invoice.id, before, invoice.to_dict(), actor_user_id=actor.id)
    return invoice


def issue_credit_note(
    invoice: Invoice,
    amount: float,
    reason: str,
    actor: User,
    guarantee_claim_id: int | None = None,
) -> CreditNote:
    """Issue a credit note against an invoice."""
    if invoice.status not in ("issued", "partially_paid", "paid"):
        abort(400, description=f"Cannot issue credit note on invoice in '{invoice.status}' status.")
    if not reason.strip():
        abort(400, description="reason is required for credit note.")

    amount_dec = _money(amount)
    max_creditable_dec = _money(invoice.total_amount) - _money(invoice.credited_amount)
    amount = _money_float(amount_dec)
    max_creditable = _money_float(max_creditable_dec)
    if amount_dec <= 0 or amount_dec > max_creditable_dec:
        abort(400, description=f"Credit amount must be > 0 and <= {max_creditable}.")

    before_inv = invoice.to_dict()
    cn = CreditNote(
        credit_note_number=generate_code(CreditNote, "CN"),
        invoice_id=invoice.id,
        guarantee_claim_id=guarantee_claim_id,
        amount=amount,
        reason=reason.strip(),
        status="applied",
        created_by_id=actor.id,
    )
    db.session.add(cn)
    invoice.credited_amount = round(invoice.credited_amount + amount, 2)
    if invoice.status in ("issued", "partially_paid") and invoice.remaining_balance == 0:
        invoice.status = "paid"
    db.session.flush()

    record_audit_log("credit_note", "create", cn.id, before_inv, cn.to_dict(), actor_user_id=actor.id)
    return cn


def create_guarantee_claim(
    guarantee: Guarantee, payload: dict[str, Any], actor: User
) -> GuaranteeClaim:
    """Submit a claim against an active or pending guarantee."""
    if guarantee.status not in ("active", "pending"):
        abort(400, description=f"Cannot submit claim for guarantee in '{guarantee.status}' status.")

    claim_type = payload["claim_type"]
    if claim_type not in CLAIM_TYPES:
        abort(400, description=f"Invalid claim_type '{claim_type}'.")

    claim = GuaranteeClaim(
        guarantee_id=guarantee.id,
        claim_type=claim_type,
        reason=payload["reason"],
        evidence=payload.get("evidence", ""),
        status="submitted",
        created_by_id=actor.id,
    )
    db.session.add(claim)
    validate_transition(GUARANTEE_TRANSITIONS, guarantee.status, "claimed", "guarantee")
    guarantee.status = "claimed"
    db.session.flush()

    record_audit_log("guarantee_claim", "create", claim.id, None, claim.to_dict())
    return claim


def resolve_guarantee_claim(
    claim: GuaranteeClaim, payload: dict[str, Any], actor: User
) -> GuaranteeClaim:
    """Approve or reject a guarantee claim, triggering replacement job or credit note."""
    decision = payload["decision"]
    if decision not in ("approve", "reject"):
        abort(400, description="decision must be 'approve' or 'reject'.")

    before = claim.to_dict()
    claim.reviewed_by_id = actor.id
    claim.reviewed_at = datetime.now(timezone.utc)
    claim.resolution_notes = payload.get("resolution_notes", "")

    if decision == "reject":
        validate_transition(GUARANTEE_CLAIM_TRANSITIONS, claim.status, "rejected", "guarantee_claim")
        claim.status = "rejected"
    else:
        validate_transition(GUARANTEE_CLAIM_TRANSITIONS, claim.status, "approved", "guarantee_claim")
        guarantee = db.session.get(Guarantee, claim.guarantee_id)
        placement = db.session.get(Placement, guarantee.placement_id)

        if claim.claim_type == "replacement":
            orig_job = db.session.get(Job, placement.job_id)
            rep_job = Job(
                job_code=generate_code(Job, "JOB"),
                client_id=orig_job.client_id,
                agreement_id=orig_job.agreement_id,
                title=f"{orig_job.title} (Replacement)",
                department=orig_job.department,
                employment_type=orig_job.employment_type,
                headcount=1,
                salary_min=orig_job.salary_min,
                salary_max=orig_job.salary_max,
                currency=orig_job.currency,
                location=orig_job.location,
                experience_years=orig_job.experience_years,
                required_skills_json=list(orig_job.required_skills_json),
                priority="high",
                description=f"Replacement for placement {placement.placement_code}",
                status="open",
                created_by_id=actor.id,
                approved_by_id=actor.id,
                approved_at=datetime.now(timezone.utc),
            )
            db.session.add(rep_job)
            db.session.flush()
            claim.replacement_job_id = rep_job.id
            claim.status = "approved"
        elif claim.claim_type == "credit":
            inv_item = (
                InvoiceItem.query.join(Invoice)
                .filter(InvoiceItem.placement_id == placement.id, Invoice.status != "void")
                .first()
            )
            if inv_item is None:
                abort(400, description="No non-void invoice found for this placement to credit.")
            inv = db.session.get(Invoice, inv_item.invoice_id)
            if inv.status == "draft":
                abort(400, description="Placement invoice is still draft; void it instead of issuing a credit note.")
            credit_amount = payload.get("credit_amount") or min(
                inv.total_amount - inv.credited_amount, inv_item.amount + inv_item.tax_amount
            )
            cn = issue_credit_note(
                inv,
                amount=float(credit_amount),
                reason=f"Guarantee claim #{claim.id}: {claim.reason}",
                actor=actor,
                guarantee_claim_id=claim.id,
            )
            claim.credit_note_id = cn.id
            claim.status = "resolved"
        else:
            # refund
            claim.status = "resolved"

    db.session.flush()
    record_audit_log("guarantee_claim", f"resolve_{decision}", claim.id, before, claim.to_dict())
    return claim


def is_commission_eligible(commission: Commission) -> tuple[bool, str]:
    """Check whether a commission meets its rule's trigger_event eligibility."""
    rule = db.session.get(CommissionRule, commission.rule_id) if commission.rule_id else None
    trigger = rule.trigger_event if rule else "paid"
    placement = db.session.get(Placement, commission.placement_id)

    if placement.status == "cancelled":
        return False, "Placement is cancelled."
    if trigger == "joined":
        return placement.status in ("joined", "completed"), "Placement must be joined."
    if trigger == "guarantee_completed":
        guarantee = Guarantee.query.filter_by(placement_id=placement.id).first()
        if guarantee is None or guarantee.status != "completed":
            return False, "Guarantee period must be completed before commission is payable."
        return True, ""

    # Default 'paid': invoice billing this placement must be fully paid
    inv_item = (
        InvoiceItem.query.join(Invoice)
        .filter(InvoiceItem.placement_id == placement.id, Invoice.status != "void")
        .first()
    )
    if inv_item is None or inv_item.invoice.status != "paid":
        return False, "Client invoice must be fully paid before commission is payable."
    return True, ""


def evaluate_commission(placement: Placement, payload: dict[str, Any], actor: User) -> Commission:
    """Create a staff commission record for a placement, preventing duplicates."""
    user_id = int(payload.get("user_id") or placement.recruiter_id or actor.id)
    if db.session.get(User, user_id) is None:
        abort(404, description="Target staff user not found.")

    existing = Commission.query.filter_by(placement_id=placement.id, user_id=user_id).first()
    if existing is not None:
        abort(409, description="Commission already evaluated for this placement and user.")

    rule = None
    if payload.get("rule_id") is not None:
        rule = db.session.get(CommissionRule, payload["rule_id"])
        if rule is None or not rule.is_active:
            abort(400, description="Invalid or inactive commission rule.")
        rate_pct = rule.rate_pct
    elif payload.get("rate_pct") is not None:
        rate_pct = float(payload["rate_pct"])
    else:
        rule = CommissionRule.query.filter_by(is_active=True).order_by(CommissionRule.id.asc()).first()
        if rule is None:
            abort(400, description="Provide rule_id or rate_pct, or configure an active commission rule.")
        rate_pct = rule.rate_pct

    if rate_pct < 0:
        abort(400, description="rate_pct cannot be negative.")

    base_amount = round(float(placement.calculated_fee), 2)
    amount = round(base_amount * (rate_pct / 100.0), 2)

    commission = Commission(
        placement_id=placement.id,
        user_id=user_id,
        rule_id=rule.id if rule else None,
        rate_pct=rate_pct,
        base_amount=base_amount,
        amount=amount,
        status="pending",
        created_by_id=actor.id,
    )
    db.session.add(commission)
    db.session.flush()
    record_audit_log("commission", "evaluate", commission.id, None, commission.to_dict())
    return commission
