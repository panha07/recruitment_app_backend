"""Core Recruitment and ATS models: Jobs, Assignments, Candidates, Documents, Applications, History."""

from datetime import date, datetime
from typing import Any
from uuid import uuid4

from sqlalchemy import (
    JSON,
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
from recrument_management_app.models.foundation import SoftDeleteMixin, TimestampMixin, utcnow


class Location(TimestampMixin, SoftDeleteMixin, db.Model):
    """Reusable job location master record (province/city, district, address detail)."""

    __tablename__ = "locations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    province_city: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    district: Mapped[str] = mapped_column(String(120), default="", nullable=False, index=True)
    address_detail: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    @property
    def full_address(self) -> str:
        parts = [p for p in (self.address_detail, self.district, self.province_city) if p]
        return ", ".join(parts)

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "province_city": self.province_city,
            "district": self.district,
            "address_detail": self.address_detail,
            "full_address": self.full_address,
            "is_active": self.is_active,
            "created_at": self.created_at.isoformat(),
            "updated_at": self.updated_at.isoformat(),
        }


class Job(TimestampMixin, SoftDeleteMixin, db.Model):
    """Client job request / vacancy."""

    __tablename__ = "jobs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    uuid: Mapped[str] = mapped_column(
        String(36),
        unique=True,
        nullable=False,
        index=True,
        default=lambda: str(uuid4()),
    )
    job_code: Mapped[str] = mapped_column(String(30), unique=True, nullable=False, index=True)
    client_id: Mapped[int] = mapped_column(ForeignKey("clients.id"), nullable=False, index=True)
    agreement_id: Mapped[int] = mapped_column(ForeignKey("agreements.id"), nullable=False)
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    department: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    employment_type: Mapped[str] = mapped_column(String(40), default="full_time", nullable=False)
    headcount: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    filled_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    allow_overfill: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    salary_min: Mapped[float | None] = mapped_column(Float, nullable=True)
    salary_max: Mapped[float | None] = mapped_column(Float, nullable=True)
    currency: Mapped[str] = mapped_column(String(10), default="USD", nullable=False)
    location_id: Mapped[int | None] = mapped_column(ForeignKey("locations.id"), nullable=True)
    province_city: Mapped[str] = mapped_column(String(120), default="", nullable=False, index=True)
    district: Mapped[str] = mapped_column(String(120), default="", nullable=False, index=True)
    address_detail: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    location: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    experience_years: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    gender: Mapped[str] = mapped_column(String(20), default="both", nullable=False)
    show_gender_public: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    education_level: Mapped[str] = mapped_column(String(80), default="", nullable=False)
    language_skills_json: Mapped[list[dict[str, str]]] = mapped_column(
        JSON, default=list, nullable=False
    )
    required_skills_json: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    priority: Mapped[str] = mapped_column(String(20), default="medium", nullable=False)
    expected_joining_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    deadline: Mapped[date | None] = mapped_column(Date, nullable=True)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    fee_override_type: Mapped[str | None] = mapped_column(String(30), nullable=True)
    fee_override_value: Mapped[float | None] = mapped_column(Float, nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="draft", nullable=False, index=True)
    is_public: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    approved_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    assignments: Mapped[list["JobAssignment"]] = relationship(
        back_populates="job", cascade="all, delete-orphan"
    )
    applications: Mapped[list["Application"]] = relationship(
        back_populates="job", cascade="all, delete-orphan"
    )

    def to_dict(self, include_assignments: bool = False) -> dict[str, Any]:
        data: dict[str, Any] = {
            "id": self.id,
            "uuid": self.uuid,
            "job_code": self.job_code,
            "client_id": self.client_id,
            "agreement_id": self.agreement_id,
            "title": self.title,
            "department": self.department,
            "employment_type": self.employment_type,
            "headcount": self.headcount,
            "filled_count": self.filled_count,
            "allow_overfill": self.allow_overfill,
            "salary_min": self.salary_min,
            "salary_max": self.salary_max,
            "currency": self.currency,
            "location_id": self.location_id,
            "province_city": self.province_city,
            "district": self.district,
            "address_detail": self.address_detail,
            "location": self.location,
            "experience_years": self.experience_years,
            "gender": self.gender,
            "show_gender_public": self.show_gender_public,
            "education_level": self.education_level,
            "language_skills": self.language_skills_json,
            "required_skills": self.required_skills_json,
            "priority": self.priority,
            "expected_joining_date": self.expected_joining_date.isoformat()
            if self.expected_joining_date
            else None,
            "deadline": self.deadline.isoformat() if self.deadline else None,
            "description": self.description,
            "fee_override_type": self.fee_override_type,
            "fee_override_value": self.fee_override_value,
            "status": self.status,
            "is_public": self.is_public,
            "created_by_id": self.created_by_id,
            "approved_by_id": self.approved_by_id,
            "approved_at": self.approved_at.isoformat() if self.approved_at else None,
            "created_at": self.created_at.isoformat(),
            "updated_at": self.updated_at.isoformat(),
        }
        if include_assignments:
            data["assignments"] = [a.to_dict() for a in self.assignments]
        return data


class JobAssignment(db.Model):
    """Assignment of internal managers and recruiters to a Job."""

    __tablename__ = "job_assignments"
    __table_args__ = (UniqueConstraint("job_id", "user_id", name="uq_job_assignment_user"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id"), nullable=False, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    assignment_role: Mapped[str] = mapped_column(String(30), default="recruiter", nullable=False)
    assigned_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    job: Mapped[Job] = relationship(back_populates="assignments")

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "job_id": self.job_id,
            "user_id": self.user_id,
            "assignment_role": self.assignment_role,
            "assigned_by_id": self.assigned_by_id,
            "created_at": self.created_at.isoformat(),
        }


class Candidate(TimestampMixin, SoftDeleteMixin, db.Model):
    """Master candidate profile in the talent pool."""

    __tablename__ = "candidates"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    code: Mapped[str] = mapped_column(String(30), unique=True, nullable=False, index=True)
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    email: Mapped[str] = mapped_column(String(180), unique=True, nullable=False, index=True)
    phone: Mapped[str] = mapped_column(String(50), default="", nullable=False, index=True)
    location: Mapped[str] = mapped_column(String(150), default="", nullable=False)
    current_position: Mapped[str] = mapped_column(String(150), default="", nullable=False)
    current_company: Mapped[str] = mapped_column(String(150), default="", nullable=False)
    experience_years: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    skills_json: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    education_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    languages_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    preferences_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    current_salary: Mapped[float | None] = mapped_column(Float, nullable=True)
    expected_salary: Mapped[float | None] = mapped_column(Float, nullable=True)
    notice_period_days: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    availability_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    source: Mapped[str] = mapped_column(String(60), default="", nullable=False)
    consent_given: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    consent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    retention_until: Mapped[date | None] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="active", nullable=False, index=True)
    telegram_user_id: Mapped[str | None] = mapped_column(
        String(64), unique=True, nullable=True, index=True
    )
    telegram_username: Mapped[str | None] = mapped_column(String(120), nullable=True)
    telegram_chat_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    avatar_url: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)

    documents: Mapped[list["CandidateDocument"]] = relationship(
        back_populates="candidate", cascade="all, delete-orphan"
    )
    applications: Mapped[list["Application"]] = relationship(
        back_populates="candidate", cascade="all, delete-orphan"
    )

    def to_dict(self, limited: bool = False) -> dict[str, Any]:
        data: dict[str, Any] = {
            "id": self.id,
            "code": self.code,
            "full_name": self.full_name,
            "location": self.location,
            "current_position": self.current_position,
            "experience_years": self.experience_years,
            "skills": self.skills_json,
            "status": self.status,
            "avatar_url": self.avatar_url,
        }
        if not limited:
            data.update(
                {
                    "email": self.email,
                    "phone": self.phone,
                    "current_company": self.current_company,
                    "education": self.education_json,
                    "languages": self.languages_json,
                    "preferences": self.preferences_json,
                    "current_salary": self.current_salary,
                    "expected_salary": self.expected_salary,
                    "notice_period_days": self.notice_period_days,
                    "availability_date": self.availability_date.isoformat()
                    if self.availability_date
                    else None,
                    "source": self.source,
                    "consent_given": self.consent_given,
                    "consent_at": self.consent_at.isoformat() if self.consent_at else None,
                    "retention_until": self.retention_until.isoformat()
                    if self.retention_until
                    else None,
                    "telegram_user_id": self.telegram_user_id,
                    "telegram_username": self.telegram_username,
                    "documents": [d.to_dict() for d in self.documents],
                    "created_at": self.created_at.isoformat(),
                    "updated_at": self.updated_at.isoformat(),
                }
            )
        return data


class CandidateDocument(db.Model):
    """Protected document metadata (CV, certificates, portfolio) for a Candidate."""

    __tablename__ = "candidate_documents"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidates.id"), nullable=False, index=True)
    doc_type: Mapped[str] = mapped_column(String(30), default="cv", nullable=False)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    storage_key: Mapped[str] = mapped_column(String(255), nullable=False)
    uploaded_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    candidate: Mapped[Candidate] = relationship(back_populates="documents")

    def to_dict(self) -> dict[str, Any]:
        storage_val = (self.storage_key or "").strip()
        return {
            "id": self.id,
            "candidate_id": self.candidate_id,
            "doc_type": self.doc_type,
            "filename": self.filename,
            "storage_key": self.storage_key,
            "download_url": f"/api/v1/candidates/{self.candidate_id}/documents/{self.id}/download",
            "has_file": bool(storage_val),
            "uploaded_by_id": self.uploaded_by_id,
            "created_at": self.created_at.isoformat(),
        }


class Application(TimestampMixin, SoftDeleteMixin, db.Model):
    """A candidate's application to a specific Job (ATS stage lives here)."""

    __tablename__ = "applications"
    __table_args__ = (UniqueConstraint("job_id", "candidate_id", name="uq_application_job_candidate"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id"), nullable=False, index=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidates.id"), nullable=False, index=True)
    assigned_recruiter_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id"), nullable=True, index=True
    )
    stage: Mapped[str] = mapped_column(String(30), default="applied", nullable=False, index=True)
    evaluation_notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    internal_notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    rejection_reason: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    is_client_visible: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)

    job: Mapped[Job] = relationship(back_populates="applications")
    candidate: Mapped[Candidate] = relationship(back_populates="applications")
    history: Mapped[list["ApplicationHistory"]] = relationship(
        back_populates="application",
        cascade="all, delete-orphan",
        order_by="ApplicationHistory.id.asc()",
    )

    def to_dict(self, include_history: bool = False, include_internal: bool = True) -> dict[str, Any]:
        from recrument_management_app.models.crm import Client
        from recrument_management_app.models.telegram import TelegramChannel, TelegramDelivery
        from recrument_management_app.services.telegram_service import build_telegram_message_url

        client = (
            db.session.get(Client, self.job.client_id)
            if self.job and self.job.client_id
            else None
        )
        delivery = (
            TelegramDelivery.query.filter_by(application_id=self.id)
            .order_by(TelegramDelivery.id.desc())
            .first()
        )
        telegram_cv_url = None
        cv_doc = None
        if delivery is not None:
            if delivery.status == "sent":
                channel = (
                    db.session.get(TelegramChannel, delivery.channel_id)
                    if delivery.channel_id
                    else None
                )
                telegram_cv_url = build_telegram_message_url(
                    delivery.chat_id,
                    delivery.telegram_message_id,
                    channel.topic_thread_id if channel is not None else None,
                )
            if delivery.cv_document_id is not None:
                cv_doc = db.session.get(CandidateDocument, delivery.cv_document_id)

        if cv_doc is None:
            cv_doc = (
                CandidateDocument.query.filter_by(candidate_id=self.candidate_id, doc_type="cv")
                .order_by(CandidateDocument.id.desc())
                .first()
                or CandidateDocument.query.filter_by(candidate_id=self.candidate_id)
                .order_by(CandidateDocument.id.desc())
                .first()
            )

        cv_summary = (
            {
                "id": cv_doc.id,
                "filename": cv_doc.filename,
                "doc_type": cv_doc.doc_type,
                "download_url": f"/api/v1/candidates/{cv_doc.candidate_id}/documents/{cv_doc.id}/download",
            }
            if cv_doc is not None
            else None
        )

        data: dict[str, Any] = {
            "id": self.id,
            "job_id": self.job_id,
            "client_id": self.job.client_id if self.job else None,
            "client_name": client.name if client else None,
            "candidate_id": self.candidate_id,
            "candidate_name": self.candidate.full_name if self.candidate else None,
            "job_title": self.job.title if self.job else None,
            "assigned_recruiter_id": self.assigned_recruiter_id,
            "stage": self.stage,
            "evaluation_notes": self.evaluation_notes,
            "rejection_reason": self.rejection_reason,
            "is_client_visible": self.is_client_visible,
            "cv_document": cv_summary,
            "telegram_cv_url": telegram_cv_url,
            "created_at": self.created_at.isoformat(),
            "updated_at": self.updated_at.isoformat(),
        }
        if include_internal:
            data["internal_notes"] = self.internal_notes
        if include_history:
            data["history"] = [h.to_dict() for h in self.history]
        return data


class ApplicationHistory(db.Model):
    """Immutable log of ATS stage transitions for an Application."""

    __tablename__ = "application_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    application_id: Mapped[int] = mapped_column(
        ForeignKey("applications.id"), nullable=False, index=True
    )
    from_stage: Mapped[str | None] = mapped_column(String(30), nullable=True)
    to_stage: Mapped[str] = mapped_column(String(30), nullable=False)
    changed_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    reason: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    application: Mapped[Application] = relationship(back_populates="history")

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "application_id": self.application_id,
            "from_stage": self.from_stage,
            "to_stage": self.to_stage,
            "changed_by_id": self.changed_by_id,
            "reason": self.reason,
            "notes": self.notes,
            "created_at": self.created_at.isoformat(),
        }
