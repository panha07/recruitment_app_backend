"""Request DTOs for Selection & Placement endpoints."""

from dataclasses import dataclass
from datetime import date, datetime
from typing import Any

from recrument_management_app.dtos.base import RequestDTO, dto_field
from recrument_management_app.services.state_machine import (
    INTERVIEW_RESULTS,
    INTERVIEW_ROUNDS,
    INTERVIEW_TYPES,
)


@dataclass
class InterviewCreateDTO(RequestDTO):
    application_id: int = dto_field(required=True)
    scheduled_at: datetime = dto_field(required=True)
    round_name: str = dto_field(default="hr", choices=INTERVIEW_ROUNDS)
    interview_type: str = dto_field(default="online", choices=INTERVIEW_TYPES)
    timezone: str = dto_field(default="UTC")
    location_or_link: str = dto_field(default="")
    interviewer_names: list[str] = dto_field(default_factory=list)
    client_contact_id: int | None = dto_field(default=None)
    contact_name: str = dto_field(default="")
    contact_phone: str = dto_field(default="")
    contact_position: str = dto_field(default="")


@dataclass
class InterviewUpdateDTO(RequestDTO):
    scheduled_at: datetime | None = dto_field(default=None)
    status: str | None = dto_field(default=None)
    result: str | None = dto_field(default=None, choices=INTERVIEW_RESULTS)
    timezone: str | None = dto_field(default=None)
    location_or_link: str | None = dto_field(default=None)
    round_name: str | None = dto_field(default=None, choices=INTERVIEW_ROUNDS)
    interview_type: str | None = dto_field(default=None, choices=INTERVIEW_TYPES)
    interviewer_names: list[str] | None = dto_field(default=None)
    client_contact_id: int | None = dto_field(default=None)
    contact_name: str | None = dto_field(default=None)
    contact_phone: str | None = dto_field(default=None)
    contact_position: str | None = dto_field(default=None)


@dataclass
class InterviewFeedbackCreateDTO(RequestDTO):
    recommendation: str = dto_field(required=True, choices=("pass", "fail", "hold"))
    score: float | None = dto_field(default=None)
    comments: str = dto_field(default="")
    is_internal: bool = dto_field(default=True)
    result: str | None = dto_field(default=None, choices=INTERVIEW_RESULTS)


@dataclass
class OfferCreateDTO(RequestDTO):
    application_id: int = dto_field(required=True)
    offered_salary: float = dto_field(required=True, gt_value=0.0)
    currency: str | None = dto_field(default=None)
    benefits: dict[str, Any] = dto_field(default_factory=dict)
    proposed_joining_date: date | None = dto_field(default=None)
    expiry_date: date | None = dto_field(default=None)


@dataclass
class OfferRespondDTO(RequestDTO):
    response: str = dto_field(required=True, choices=("accept", "decline", "negotiate"))
    decline_reason: str = dto_field(default="")
    evidence_doc_key: str = dto_field(default="")
    proposed_joining_date: date | None = dto_field(default=None)


@dataclass
class PlacementCreateDTO(RequestDTO):
    application_id: int = dto_field(required=True)
    joining_evidence: str = dto_field(required=True, strip=True, non_empty=True)
    agreed_salary: float | None = dto_field(default=None, gt_value=0.0)
    joining_date: date | None = dto_field(default=None)
    currency: str | None = dto_field(default=None)
    guarantee_days: int | None = dto_field(default=None, min_value=0)
    replaces_placement_id: int | None = dto_field(default=None)


@dataclass
class PlacementUpdateDTO(RequestDTO):
    status: str = dto_field(required=True, strip=True, non_empty=True)
