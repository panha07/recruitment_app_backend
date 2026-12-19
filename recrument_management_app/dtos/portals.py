"""Request and Response DTOs for External Portals and Public Job Listings."""

from dataclasses import dataclass
from typing import Any

from recrument_management_app.dtos.base import RequestDTO, dto_field
from recrument_management_app.models.recruitment import Application, Job
from recrument_management_app.services.state_machine import CLAIM_TYPES


# --- Request DTOs ---


@dataclass
class CandidatePortalRegisterDTO(RequestDTO):
    full_name: str = dto_field(required=True, strip=True, non_empty=True)
    email: str = dto_field(required=True, strip=True, lower=True)
    password: str = dto_field(required=True, non_empty=True)
    otp: str = dto_field(required=True, strip=True, non_empty=True)
    phone: str = dto_field(default="")
    location: str = dto_field(default="")
    current_position: str = dto_field(default="")
    experience_years: int = dto_field(default=0, min_value=0)
    skills: list[str] = dto_field(default_factory=list)
    consent_given: bool = dto_field(default=True)


@dataclass
class CandidatePortalProfileUpdateDTO(RequestDTO):
    full_name: str | None = dto_field(default=None, strip=True, non_empty=True)
    phone: str | None = dto_field(default=None)
    location: str | None = dto_field(default=None)
    current_position: str | None = dto_field(default=None)
    current_company: str | None = dto_field(default=None)
    experience_years: int | None = dto_field(default=None, min_value=0)
    skills: list[str] | None = dto_field(default=None)
    education: list[dict[str, Any]] | None = dto_field(default=None)
    languages: list[dict[str, Any]] | None = dto_field(default=None)
    preferences: dict[str, Any] | None = dto_field(default=None)
    expected_salary: float | None = dto_field(default=None, min_value=0.0)
    notice_period_days: int | None = dto_field(default=None, min_value=0)
    avatar_url: str | None = dto_field(default=None)
    consent_given: bool | None = dto_field(default=None)


@dataclass
class PortalApplyDTO(RequestDTO):
    job_id: int | None = dto_field(default=None)
    job_uuid: str | None = dto_field(default=None, strip=True, non_empty=True)
    notes: str = dto_field(default="", strip=True)


@dataclass
class ClientPortalJobCreateDTO(RequestDTO):
    title: str = dto_field(required=True, strip=True, non_empty=True)
    department: str = dto_field(default="")
    employment_type: str = dto_field(default="full_time")
    headcount: int = dto_field(default=1, min_value=1)
    salary_min: float | None = dto_field(default=None, min_value=0.0)
    salary_max: float | None = dto_field(default=None, min_value=0.0)
    currency: str | None = dto_field(default=None)
    location_id: int | None = dto_field(default=None)
    province_city: str = dto_field(default="", strip=True)
    district: str = dto_field(default="", strip=True)
    address_detail: str = dto_field(default="", strip=True)
    location: str = dto_field(default="")
    experience_years: int = dto_field(default=0, min_value=0)
    required_skills: list[str] = dto_field(default_factory=list)
    priority: str = dto_field(default="medium")
    deadline: str | None = dto_field(default=None)
    description: str = dto_field(default="")
    is_public: bool = dto_field(default=False)


@dataclass
class ClientSubmissionDecisionDTO(RequestDTO):
    decision: str = dto_field(required=True, choices=("approve", "reject"))
    reason: str = dto_field(default="")
    notes: str = dto_field(default="Approved by client for interview")


@dataclass
class ClientPortalClaimCreateDTO(RequestDTO):
    placement_id: int = dto_field(required=True)
    claim_type: str = dto_field(required=True, choices=CLAIM_TYPES)
    reason: str = dto_field(required=True, strip=True, non_empty=True)
    evidence: str = dto_field(default="")


# --- Response DTOs ---


@dataclass(frozen=True)
class PublicJobDTO:
    """Public-safe Job projection hiding commercial client/agreement fields."""

    @staticmethod
    def from_model(job: Job) -> dict[str, Any]:
        return {
            "id": job.id,
            "uuid": job.uuid,
            "job_code": job.job_code,
            "title": job.title,
            "department": job.department,
            "employment_type": job.employment_type,
            "headcount": job.headcount,
            "gender": job.gender if job.show_gender_public else None,
            "show_gender_public": bool(job.show_gender_public),
            "language_skills": job.language_skills_json,
            "location_id": job.location_id,
            "province_city": job.province_city,
            "district": job.district,
            "address_detail": job.address_detail,
            "location": job.location,
            "experience_years": job.experience_years,
            "required_skills": job.required_skills_json,
            "salary_min": job.salary_min,
            "salary_max": job.salary_max,
            "currency": job.currency,
            "description": job.description,
            "deadline": job.deadline.isoformat() if job.deadline else None,
            "status": job.status,
        }


@dataclass(frozen=True)
class ClientSubmissionDTO:
    """Client-safe submission projection stripping internal agency notes."""

    @staticmethod
    def from_model(app_record: Application) -> dict[str, Any]:
        cand = app_record.candidate
        return {
            "id": app_record.id,
            "job_id": app_record.job_id,
            "job_uuid": app_record.job.uuid if app_record.job else None,
            "job_title": app_record.job.title if app_record.job else None,
            "stage": app_record.stage,
            "evaluation_notes": app_record.evaluation_notes,
            "rejection_reason": app_record.rejection_reason,
            "candidate": {
                "id": cand.id,
                "code": cand.code,
                "full_name": cand.full_name,
                "location": cand.location,
                "current_position": cand.current_position,
                "experience_years": cand.experience_years,
                "skills": cand.skills_json,
                "education": cand.education_json,
                "languages": cand.languages_json,
            },
            "created_at": app_record.created_at.isoformat(),
            "updated_at": app_record.updated_at.isoformat(),
        }


@dataclass(frozen=True)
class CandidateApplicationDTO:
    """Candidate-safe application projection stripping internal notes."""

    @staticmethod
    def from_model(app_record: Application) -> dict[str, Any]:
        return {
            "id": app_record.id,
            "job_id": app_record.job_id,
            "job_uuid": app_record.job.uuid if app_record.job else None,
            "job_title": app_record.job.title if app_record.job else None,
            "stage": app_record.stage,
            "rejection_reason": app_record.rejection_reason,
            "history": [
                {
                    "from_stage": h.from_stage,
                    "to_stage": h.to_stage,
                    "created_at": h.created_at.isoformat(),
                }
                for h in app_record.history
            ],
            "created_at": app_record.created_at.isoformat(),
            "updated_at": app_record.updated_at.isoformat(),
        }
