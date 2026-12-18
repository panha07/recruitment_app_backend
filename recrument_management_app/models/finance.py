"""Guarantee, Replacement, Finance, Expense, and Commission models."""

from datetime import date, datetime
from typing import Any

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from recrument_management_app.extensions import db
from recrument_management_app.models.foundation import TimestampMixin, utcnow


class Guarantee(TimestampMixin, db.Model):
    """Post-placement warranty period tracking."""

    __tablename__ = "guarantees"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    placement_id: Mapped[int] = mapped_column(
        ForeignKey("placements.id"), unique=True, nullable=False
    )
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="active", nullable=False, index=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    claims: Mapped[list["GuaranteeClaim"]] = relationship(
        back_populates="guarantee", cascade="all, delete-orphan", order_by="GuaranteeClaim.id.desc()"
    )

    def to_dict(self, include_claims: bool = False) -> dict[str, Any]:
        data: dict[str, Any] = {
            "id": self.id,
            "placement_id": self.placement_id,
            "start_date": self.start_date.isoformat(),
            "end_date": self.end_date.isoformat(),
            "status": self.status,
            "completed_at": self.completed_at.isoformat() if self.completed_at else None,
            "created_at": self.created_at.isoformat(),
            "updated_at": self.updated_at.isoformat(),
        }
        if include_claims:
            data["claims"] = [c.to_dict() for c in self.claims]
        return data


class GuaranteeClaim(TimestampMixin, db.Model):
    """Replacement, credit, or refund claim under an active Guarantee."""

    __tablename__ = "guarantee_claims"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    guarantee_id: Mapped[int] = mapped_column(
        ForeignKey("guarantees.id"), nullable=False, index=True
    )
    claim_type: Mapped[str] = mapped_column(String(30), nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    evidence: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="submitted", nullable=False, index=True)
    replacement_job_id: Mapped[int | None] = mapped_column(ForeignKey("jobs.id"), nullable=True)
    replacement_placement_id: Mapped[int | None] = mapped_column(
        ForeignKey("placements.id"), nullable=True
    )
    credit_note_id: Mapped[int | None] = mapped_column(
        ForeignKey("credit_notes.id", use_alter=True), nullable=True
    )
    reviewed_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    resolution_notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)

    guarantee: Mapped[Guarantee] = relationship(back_populates="claims")

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "guarantee_id": self.guarantee_id,
            "claim_type": self.claim_type,
            "reason": self.reason,
            "evidence": self.evidence,
            "status": self.status,
            "replacement_job_id": self.replacement_job_id,
            "replacement_placement_id": self.replacement_placement_id,
            "credit_note_id": self.credit_note_id,
            "reviewed_by_id": self.reviewed_by_id,
            "reviewed_at": self.reviewed_at.isoformat() if self.reviewed_at else None,
            "resolution_notes": self.resolution_notes,
            "created_by_id": self.created_by_id,
            "created_at": self.created_at.isoformat(),
            "updated_at": self.updated_at.isoformat(),
        }


class Invoice(TimestampMixin, db.Model):
    """Client billing invoice (non-destructive; voided rather than deleted)."""

    __tablename__ = "invoices"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    invoice_number: Mapped[str] = mapped_column(String(30), unique=True, nullable=False, index=True)
    client_id: Mapped[int] = mapped_column(ForeignKey("clients.id"), nullable=False, index=True)
    agreement_id: Mapped[int] = mapped_column(ForeignKey("agreements.id"), nullable=False)
    candidate_id: Mapped[int | None] = mapped_column(ForeignKey("candidates.id"), nullable=True, index=True)
    status: Mapped[str] = mapped_column(String(30), default="draft", nullable=False, index=True)
    issue_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    due_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    currency: Mapped[str] = mapped_column(String(10), default="USD", nullable=False)
    subtotal: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    tax_rate: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    tax_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    total_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    paid_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    credited_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    void_reason: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    idempotency_key: Mapped[str | None] = mapped_column(String(120), unique=True, nullable=True)
    approved_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)

    items: Mapped[list["InvoiceItem"]] = relationship(
        back_populates="invoice", cascade="all, delete-orphan"
    )
    payments: Mapped[list["Payment"]] = relationship(
        back_populates="invoice", cascade="all, delete-orphan"
    )

    @property
    def remaining_balance(self) -> float:
        if self.status == "void":
            return 0.0
        return max(round(self.total_amount - self.paid_amount - self.credited_amount, 2), 0.0)

    @property
    def is_overdue(self) -> bool:
        return (
            self.status in ("issued", "partially_paid")
            and self.due_date is not None
            and self.due_date < date.today()
            and self.remaining_balance > 0
        )

    def to_dict(self, include_details: bool = False) -> dict[str, Any]:
        data: dict[str, Any] = {
            "id": self.id,
            "invoice_number": self.invoice_number,
            "client_id": self.client_id,
            "agreement_id": self.agreement_id,
            "candidate_id": self.candidate_id,
            "status": self.status,
            "is_overdue": self.is_overdue,
            "issue_date": self.issue_date.isoformat() if self.issue_date else None,
            "due_date": self.due_date.isoformat() if self.due_date else None,
            "currency": self.currency,
            "subtotal": self.subtotal,
            "tax_rate": self.tax_rate,
            "tax_amount": self.tax_amount,
            "total_amount": self.total_amount,
            "paid_amount": self.paid_amount,
            "credited_amount": self.credited_amount,
            "remaining_balance": self.remaining_balance,
            "void_reason": self.void_reason,
            "approved_by_id": self.approved_by_id,
            "approved_at": self.approved_at.isoformat() if self.approved_at else None,
            "created_at": self.created_at.isoformat(),
            "updated_at": self.updated_at.isoformat(),
        }
        if include_details:
            data["items"] = [i.to_dict() for i in self.items]
            data["payments"] = [p.to_dict() for p in self.payments]
        return data


class InvoiceItem(db.Model):
    """Line item on an Invoice."""

    __tablename__ = "invoice_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    invoice_id: Mapped[int] = mapped_column(ForeignKey("invoices.id"), nullable=False, index=True)
    placement_id: Mapped[int | None] = mapped_column(
        ForeignKey("placements.id"), nullable=True, index=True
    )
    description: Mapped[str] = mapped_column(String(255), nullable=False)
    amount: Mapped[float] = mapped_column(Float, nullable=False)
    tax_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)

    invoice: Mapped[Invoice] = relationship(back_populates="items")

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "invoice_id": self.invoice_id,
            "placement_id": self.placement_id,
            "description": self.description,
            "amount": self.amount,
            "tax_amount": self.tax_amount,
        }


class Payment(db.Model):
    """Client payment and receipt record."""

    __tablename__ = "payments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    receipt_number: Mapped[str] = mapped_column(String(30), unique=True, nullable=False, index=True)
    invoice_id: Mapped[int] = mapped_column(ForeignKey("invoices.id"), nullable=False, index=True)
    amount: Mapped[float] = mapped_column(Float, nullable=False)
    payment_date: Mapped[date] = mapped_column(Date, nullable=False)
    method: Mapped[str] = mapped_column(String(30), default="bank_transfer", nullable=False)
    reference: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    recorded_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    invoice: Mapped[Invoice] = relationship(back_populates="payments")

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "receipt_number": self.receipt_number,
            "invoice_id": self.invoice_id,
            "amount": self.amount,
            "payment_date": self.payment_date.isoformat(),
            "method": self.method,
            "reference": self.reference,
            "recorded_by_id": self.recorded_by_id,
            "created_at": self.created_at.isoformat(),
        }


class CreditNote(db.Model):
    """Credit note applied to an Invoice (e.g. guarantee claim resolution)."""

    __tablename__ = "credit_notes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    credit_note_number: Mapped[str] = mapped_column(
        String(30), unique=True, nullable=False, index=True
    )
    invoice_id: Mapped[int] = mapped_column(ForeignKey("invoices.id"), nullable=False, index=True)
    guarantee_claim_id: Mapped[int | None] = mapped_column(
        ForeignKey("guarantee_claims.id"), nullable=True
    )
    amount: Mapped[float] = mapped_column(Float, nullable=False)
    reason: Mapped[str] = mapped_column(String(255), nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="applied", nullable=False)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "credit_note_number": self.credit_note_number,
            "invoice_id": self.invoice_id,
            "guarantee_claim_id": self.guarantee_claim_id,
            "amount": self.amount,
            "reason": self.reason,
            "status": self.status,
            "created_by_id": self.created_by_id,
            "created_at": self.created_at.isoformat(),
        }


class Expense(db.Model):
    """Operational agency expense."""

    __tablename__ = "expenses"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    category: Mapped[str] = mapped_column(String(60), nullable=False)
    amount: Mapped[float] = mapped_column(Float, nullable=False)
    currency: Mapped[str] = mapped_column(String(10), default="USD", nullable=False)
    incurred_on: Mapped[date] = mapped_column(Date, nullable=False)
    client_id: Mapped[int | None] = mapped_column(ForeignKey("clients.id"), nullable=True, index=True)
    candidate_id: Mapped[int | None] = mapped_column(ForeignKey("candidates.id"), nullable=True, index=True)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    recorded_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "category": self.category,
            "amount": self.amount,
            "currency": self.currency,
            "incurred_on": self.incurred_on.isoformat(),
            "client_id": self.client_id,
            "candidate_id": self.candidate_id,
            "description": self.description,
            "recorded_by_id": self.recorded_by_id,
            "created_at": self.created_at.isoformat(),
        }


class CommissionRule(TimestampMixin, db.Model):
    """Configurable commission calculation and eligibility policy."""

    __tablename__ = "commission_rules"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(120), unique=True, nullable=False)
    role_type: Mapped[str] = mapped_column(String(30), default="recruiter", nullable=False)
    rate_pct: Mapped[float] = mapped_column(Float, nullable=False)
    trigger_event: Mapped[str] = mapped_column(String(30), default="paid", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "name": self.name,
            "role_type": self.role_type,
            "rate_pct": self.rate_pct,
            "trigger_event": self.trigger_event,
            "is_active": self.is_active,
        }


class Commission(TimestampMixin, db.Model):
    """Staff commission record tied to a confirmed Placement."""

    __tablename__ = "commissions"
    __table_args__ = (
        UniqueConstraint("placement_id", "user_id", name="uq_commission_placement_user"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    placement_id: Mapped[int] = mapped_column(
        ForeignKey("placements.id"), nullable=False, index=True
    )
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    rule_id: Mapped[int | None] = mapped_column(ForeignKey("commission_rules.id"), nullable=True)
    rate_pct: Mapped[float] = mapped_column(Float, nullable=False)
    base_amount: Mapped[float] = mapped_column(Float, nullable=False)
    amount: Mapped[float] = mapped_column(Float, nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="pending", nullable=False, index=True)
    approved_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    paid_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "placement_id": self.placement_id,
            "user_id": self.user_id,
            "rule_id": self.rule_id,
            "rate_pct": self.rate_pct,
            "base_amount": self.base_amount,
            "amount": self.amount,
            "status": self.status,
            "approved_by_id": self.approved_by_id,
            "approved_at": self.approved_at.isoformat() if self.approved_at else None,
            "paid_by_id": self.paid_by_id,
            "paid_at": self.paid_at.isoformat() if self.paid_at else None,
            "created_at": self.created_at.isoformat(),
            "updated_at": self.updated_at.isoformat(),
        }
