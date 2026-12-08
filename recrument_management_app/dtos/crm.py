"""Request DTOs for CRM & Sales endpoints."""

from dataclasses import dataclass
from datetime import date, datetime
from typing import Any

from recrument_management_app.dtos.base import RequestDTO, dto_field
from recrument_management_app.services.state_machine import (
    FEE_TYPES,
    LEAD_ACTIVITY_TYPES,
    PROPOSAL_STATUSES,
)


@dataclass
class LeadCreateDTO(RequestDTO):
    company_name: str = dto_field(required=True, strip=True, non_empty=True)
    contact_name: str = dto_field(required=True, strip=True, non_empty=True)
    email: str = dto_field(default="", strip=True)
    phone: str = dto_field(default="", strip=True)
    industry: str = dto_field(default="")
    source: str = dto_field(default="")
    status: str | None = dto_field(default=None)
    next_follow_up_at: datetime | None = dto_field(default=None)
    assigned_to_id: int | None = dto_field(default=None)


@dataclass
class LeadUpdateDTO(RequestDTO):
    company_name: str | None = dto_field(default=None, strip=True, non_empty=True)
    contact_name: str | None = dto_field(default=None, strip=True, non_empty=True)
    email: str | None = dto_field(default=None, strip=True)
    phone: str | None = dto_field(default=None, strip=True)
    industry: str | None = dto_field(default=None)
    source: str | None = dto_field(default=None)
    status: str | None = dto_field(default=None)
    lost_reason: str | None = dto_field(default=None)
    next_follow_up_at: datetime | None = dto_field(default=None)
    assigned_to_id: int | None = dto_field(default=None)


@dataclass
class LeadConvertDTO(RequestDTO):
    company_name: str | None = dto_field(default=None, strip=True)
    industry: str | None = dto_field(default=None)
    company_reg: str = dto_field(default="")
    address: str = dto_field(default="")
    billing_info: dict[str, Any] = dto_field(default_factory=dict)
    account_manager_id: int | None = dto_field(default=None)
    status: str = dto_field(default="active")
    contact_title: str = dto_field(default="Primary Contact")


@dataclass
class LeadActivityCreateDTO(RequestDTO):
    activity_type: str = dto_field(required=True, choices=LEAD_ACTIVITY_TYPES)
    summary: str = dto_field(required=True, strip=True, non_empty=True)
    scheduled_at: datetime | None = dto_field(default=None)


@dataclass
class ProposalCreateDTO(RequestDTO):
    fee_type: str = dto_field(required=True, choices=FEE_TYPES)
    fee_value: float = dto_field(required=True, min_value=0.0)
    currency: str = dto_field(default="USD")
    payment_terms_days: int = dto_field(default=30, min_value=0)
    guarantee_days: int = dto_field(default=90, min_value=0)
    terms_text: str = dto_field(default="")
    status: str = dto_field(default="draft", choices=PROPOSAL_STATUSES)


@dataclass
class ClientCreateDTO(RequestDTO):
    name: str = dto_field(required=True, strip=True, non_empty=True)
    industry: str = dto_field(default="")
    company_reg: str = dto_field(default="")
    address: str = dto_field(default="")
    logo_url: str = dto_field(default="")
    company_email: str = dto_field(default="")
    telegram: str = dto_field(default="")
    contact_person: str = dto_field(default="")
    contact_phone: str = dto_field(default="")
    contact_position: str = dto_field(default="")
    contacts: list[dict[str, Any]] = dto_field(default_factory=list)
    referral_source: str = dto_field(default="")
    agreement_file_url: str = dto_field(default="")
    billing_info: dict[str, Any] = dto_field(default_factory=dict)
    account_manager_id: int | None = dto_field(default=None)
    status: str = dto_field(default="draft")


@dataclass
class ClientUpdateDTO(RequestDTO):
    name: str | None = dto_field(default=None, strip=True, non_empty=True)
    industry: str | None = dto_field(default=None)
    company_reg: str | None = dto_field(default=None)
    address: str | None = dto_field(default=None)
    logo_url: str | None = dto_field(default=None)
    company_email: str | None = dto_field(default=None)
    telegram: str | None = dto_field(default=None)
    contact_person: str | None = dto_field(default=None)
    contact_phone: str | None = dto_field(default=None)
    contact_position: str | None = dto_field(default=None)
    contacts: list[dict[str, Any]] | None = dto_field(default=None)
    referral_source: str | None = dto_field(default=None)
    agreement_file_url: str | None = dto_field(default=None)
    billing_info: dict[str, Any] | None = dto_field(default=None)
    account_manager_id: int | None = dto_field(default=None)
    status: str | None = dto_field(default=None)


@dataclass
class ClientContactCreateDTO(RequestDTO):
    name: str = dto_field(required=True, strip=True, non_empty=True)
    email: str = dto_field(default="", strip=True)
    phone: str = dto_field(default="", strip=True)
    title: str = dto_field(default="")
    is_primary: bool = dto_field(default=False)
    is_active: bool = dto_field(default=True)


@dataclass
class ClientContactUpdateDTO(RequestDTO):
    name: str | None = dto_field(default=None, strip=True, non_empty=True)
    email: str | None = dto_field(default=None, strip=True)
    phone: str | None = dto_field(default=None, strip=True)
    title: str | None = dto_field(default=None)
    is_primary: bool | None = dto_field(default=None)
    is_active: bool | None = dto_field(default=None)


@dataclass
class AgreementCreateDTO(RequestDTO):
    client_id: int = dto_field(required=True)
    start_date: date = dto_field(required=True)
    expiry_date: date = dto_field(required=True)
    fee_type: str = dto_field(required=True, choices=FEE_TYPES)
    fee_value: float = dto_field(required=True, min_value=0.0)
    agreement_number: str | None = dto_field(default=None)
    currency: str = dto_field(default="USD")
    payment_terms_days: int = dto_field(default=30, min_value=0)
    guarantee_days: int = dto_field(default=90, min_value=0)
    replacement_policy: str = dto_field(default="")
    refund_policy: str = dto_field(default="")
    signed_document_ref: str = dto_field(default="")


@dataclass
class AgreementUpdateDTO(RequestDTO):
    start_date: date | None = dto_field(default=None)
    expiry_date: date | None = dto_field(default=None)
    fee_type: str | None = dto_field(default=None, choices=FEE_TYPES)
    fee_value: float | None = dto_field(default=None, min_value=0.0)
    currency: str | None = dto_field(default=None)
    payment_terms_days: int | None = dto_field(default=None, min_value=0)
    guarantee_days: int | None = dto_field(default=None, min_value=0)
    replacement_policy: str | None = dto_field(default=None)
    refund_policy: str | None = dto_field(default=None)
    signed_document_ref: str | None = dto_field(default=None)
