"""Request DTOs for Guarantee, Finance, Expense, and Commission endpoints."""

from dataclasses import dataclass
from datetime import date
from typing import Any

from recrument_management_app.dtos.base import RequestDTO, dto_field
from recrument_management_app.services.state_machine import (
    CLAIM_TYPES,
    COMMISSION_TRIGGERS,
    PAYMENT_METHODS,
)


@dataclass
class GuaranteeClaimCreateDTO(RequestDTO):
    claim_type: str = dto_field(required=True, choices=CLAIM_TYPES)
    reason: str = dto_field(required=True, strip=True, non_empty=True)
    evidence: str = dto_field(default="")


@dataclass
class GuaranteeClaimResolveDTO(RequestDTO):
    decision: str = dto_field(required=True, choices=("approve", "reject"))
    resolution_notes: str = dto_field(default="")
    credit_amount: float | None = dto_field(default=None, gt_value=0.0)


@dataclass
class InvoiceCreateDTO(RequestDTO):
    client_id: int = dto_field(required=True)
    agreement_id: int = dto_field(required=True)
    items: list[dict[str, Any]] = dto_field(required=True)
    candidate_id: int | None = dto_field(default=None)
    idempotency_key: str | None = dto_field(default=None)
    tax_rate: float | None = dto_field(default=None, min_value=0.0)
    currency: str | None = dto_field(default=None)


@dataclass
class InvoiceApproveDTO(RequestDTO):
    issue_date: date | None = dto_field(default=None)
    due_date: date | None = dto_field(default=None)


@dataclass
class InvoiceVoidDTO(RequestDTO):
    reason: str = dto_field(required=True, strip=True, non_empty=True)


@dataclass
class PaymentCreateDTO(RequestDTO):
    amount: float = dto_field(required=True, gt_value=0.0)
    method: str = dto_field(default="bank_transfer", choices=PAYMENT_METHODS)
    payment_date: date | None = dto_field(default=None)
    reference: str = dto_field(default="")


@dataclass
class CreditNoteCreateDTO(RequestDTO):
    invoice_id: int = dto_field(required=True)
    amount: float = dto_field(required=True, gt_value=0.0)
    reason: str = dto_field(required=True, strip=True, non_empty=True)


@dataclass
class ExpenseCreateDTO(RequestDTO):
    category: str = dto_field(required=True, strip=True, non_empty=True)
    amount: float = dto_field(required=True, gt_value=0.0)
    currency: str = dto_field(default="USD")
    incurred_on: date | None = dto_field(default=None)
    client_id: int | None = dto_field(default=None)
    candidate_id: int | None = dto_field(default=None)
    description: str = dto_field(default="")


@dataclass
class CommissionRuleCreateDTO(RequestDTO):
    name: str = dto_field(required=True, strip=True, non_empty=True)
    rate_pct: float = dto_field(required=True, min_value=0.0)
    role_type: str = dto_field(default="recruiter")
    trigger_event: str = dto_field(default="paid", choices=COMMISSION_TRIGGERS)
    is_active: bool = dto_field(default=True)


@dataclass
class CommissionEvaluateDTO(RequestDTO):
    placement_id: int = dto_field(required=True)
    user_id: int | None = dto_field(default=None)
    rule_id: int | None = dto_field(default=None)
    rate_pct: float | None = dto_field(default=None, min_value=0.0)
