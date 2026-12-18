"""Request DTOs for Core Recruitment & ATS endpoints."""

from dataclasses import dataclass
from datetime import date
from typing import Any

from recrument_management_app.dtos.base import RequestDTO, dto_field
from recrument_management_app.services.state_machine import CANDIDATE_STATUSES, FEE_TYPES, JOB_GENDERS


@dataclass
class LocationCreateDTO(RequestDTO):
    province_city: str = dto_field(required=True, strip=True, non_empty=True)
    district: str = dto_field(default="", strip=True)
    address_detail: str = dto_field(default="", strip=True)
    is_active: bool = dto_field(default=True)


@dataclass
class LocationUpdateDTO(RequestDTO):
    province_city: str | None = dto_field(default=None, strip=True, non_empty=True)
    district: str | None = dto_field(default=None, strip=True)
    address_detail: str | None = dto_field(default=None, strip=True)
    is_active: bool | None = dto_field(default=None)


@dataclass
class JobCreateDTO(RequestDTO):
    client_id: int = dto_field(required=True)
    agreement_id: int = dto_field(required=True)
    title: str = dto_field(required=True, strip=True, non_empty=True)
    department: str = dto_field(default="")
    employment_type: str = dto_field(default="full_time")
    headcount: int = dto_field(default=1, min_value=1)
    allow_overfill: bool = dto_field(default=False)
    salary_min: float | None = dto_field(default=None, min_value=0.0)
    salary_max: float | None = dto_field(default=None, min_value=0.0)
    currency: str | None = dto_field(default=None)
    location_id: int | None = dto_field(default=None)
    province_city: str = dto_field(default="", strip=True)
    district: str = dto_field(default="", strip=True)
    address_detail: str = dto_field(default="", strip=True)
    location: str = dto_field(default="")
    experience_years: int = dto_field(default=0, min_value=0)
    gender: str = dto_field(default="both", lower=True, choices=JOB_GENDERS)
    show_gender_public: bool = dto_field(default=True)
    education_level: str = dto_field(default="", strip=True)
    language_skills: list[dict[str, Any]] = dto_field(default_factory=list)
    required_skills: list[str] = dto_field(default_factory=list)
    priority: str = dto_field(default="medium")
    expected_joining_date: date | None = dto_field(default=None)
    deadline: date | None = dto_field(default=None)
    description: str = dto_field(default="")
    fee_override_type: str | None = dto_field(default=None, choices=FEE_TYPES)
    fee_override_value: float | None = dto_field(default=None, min_value=0.0)
    is_public: bool = dto_field(default=False)


@dataclass
class JobUpdateDTO(RequestDTO):
    title: str | None = dto_field(default=None, strip=True, non_empty=True)
    department: str | None = dto_field(default=None)
    employment_type: str | None = dto_field(default=None)
    location_id: int | None = dto_field(default=None)
    province_city: str | None = dto_field(default=None, strip=True)
    district: str | None = dto_field(default=None, strip=True)
    address_detail: str | None = dto_field(default=None, strip=True)
    location: str | None = dto_field(default=None)
    priority: str | None = dto_field(default=None)
    description: str | None = dto_field(default=None)
    is_public: bool | None = dto_field(default=None)
    required_skills: list[str] | None = dto_field(default=None)
    gender: str | None = dto_field(default=None, lower=True, choices=JOB_GENDERS)
    show_gender_public: bool | None = dto_field(default=None)
    education_level: str | None = dto_field(default=None, strip=True)
    language_skills: list[dict[str, Any]] | None = dto_field(default=None)
    headcount: int | None = dto_field(default=None, min_value=1)
    experience_years: int | None = dto_field(default=None, min_value=0)
    status: str | None = dto_field(default=None)


@dataclass
class JobAssignmentCreateDTO(RequestDTO):
    user_id: int = dto_field(required=True)
    assignment_role: str = dto_field(default="recruiter", choices=("manager", "recruiter"))


@dataclass
class CandidateCreateDTO(RequestDTO):
    full_name: str = dto_field(required=True, strip=True, non_empty=True)
    email: str = dto_field(required=True, strip=True, lower=True)
    phone: str = dto_field(default="")
    location: str = dto_field(default="")
    current_position: str = dto_field(default="")
    current_company: str = dto_field(default="")
    experience_years: int = dto_field(default=0, min_value=0)
    skills: list[str] = dto_field(default_factory=list)
    education: list[dict[str, Any]] = dto_field(default_factory=list)
    languages: list[dict[str, Any]] = dto_field(default_factory=list)
    preferences: dict[str, Any] = dto_field(default_factory=dict)
    current_salary: float | None = dto_field(default=None, min_value=0.0)
    expected_salary: float | None = dto_field(default=None, min_value=0.0)
    notice_period_days: int = dto_field(default=0, min_value=0)
    availability_date: date | None = dto_field(default=None)
    source: str = dto_field(default="")
    consent_given: bool = dto_field(default=False)
    retention_until: date | None = dto_field(default=None)


@dataclass
class CandidateUpdateDTO(RequestDTO):
    full_name: str | None = dto_field(default=None, strip=True, non_empty=True)
    email: str | None = dto_field(default=None, strip=True, lower=True)
    phone: str | None = dto_field(default=None)
    location: str | None = dto_field(default=None)
    current_position: str | None = dto_field(default=None)
    current_company: str | None = dto_field(default=None)
    experience_years: int | None = dto_field(default=None, min_value=0)
    skills: list[str] | None = dto_field(default=None)
    education: list[dict[str, Any]] | None = dto_field(default=None)
    languages: list[dict[str, Any]] | None = dto_field(default=None)
    preferences: dict[str, Any] | None = dto_field(default=None)
    current_salary: float | None = dto_field(default=None, min_value=0.0)
    expected_salary: float | None = dto_field(default=None, min_value=0.0)
    notice_period_days: int | None = dto_field(default=None, min_value=0)
    source: str | None = dto_field(default=None)
    status: str | None = dto_field(default=None, choices=CANDIDATE_STATUSES)
    consent_given: bool | None = dto_field(default=None)


@dataclass
class CandidateMergeDTO(RequestDTO):
    source_candidate_id: int = dto_field(required=True)
    target_candidate_id: int = dto_field(required=True)


@dataclass
class CandidateDocumentCreateDTO(RequestDTO):
    filename: str = dto_field(required=True, strip=True, non_empty=True)
    storage_key: str = dto_field(required=True, strip=True, non_empty=True)
    doc_type: str = dto_field(default="cv", choices=("cv", "certificate", "portfolio"))


@dataclass
class ApplicationCreateDTO(RequestDTO):
    job_id: int = dto_field(required=True)
    candidate_id: int = dto_field(required=True)
    assigned_recruiter_id: int | None = dto_field(default=None)
    evaluation_notes: str = dto_field(default="")
    internal_notes: str = dto_field(default="")


@dataclass
class ApplicationTransitionDTO(RequestDTO):
    stage: str = dto_field(required=True, strip=True, non_empty=True)
    reason: str = dto_field(default="")
    notes: str = dto_field(default="")
    evaluation_notes: str | None = dto_field(default=None)
    internal_notes: str | None = dto_field(default=None)
