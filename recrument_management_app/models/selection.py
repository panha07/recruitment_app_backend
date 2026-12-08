"""Selection & Placement models: Interviews, Feedback, Versioned Offers, and Placements."""

from datetime import date, datetime
from typing import Any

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


class Interview(TimestampMixin, SoftDeleteMixin, db.Model):
    """Scheduled interview round for an Application."""

    __tablename__ = "interviews"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    application_id: Mapped[int] = mapped_column(
        ForeignKey("applications.id"), nullable=False, index=True
    )
    round_name: Mapped[str] = mapped_column(String(30), default="hr", nullable=False)
    interview_type: Mapped[str] = mapped_column(String(30), default="online", nullable=False)
    scheduled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    timezone: Mapped[str] = mapped_column(String(60), default="UTC", nullable=False)
    location_or_link: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    interviewer_names_json: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    client_contact_id: Mapped[int | None] = mapped_column(
        ForeignKey("client_contacts.id"), nullable=True
    )
    contact_name: Mapped[str] = mapped_column(String(150), default="", nullable=False)
    contact_phone: Mapped[str] = mapped_column(String(50), default="", nullable=False)
    contact_position: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="scheduled", nullable=False, index=True)
    result: Mapped[str] = mapped_column(String(30), default="pending", nullable=False)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)

    feedbacks: Mapped[list["InterviewFeedback"]] = relationship(
        back_populates="interview", cascade="all, delete-orphan", order_by="InterviewFeedback.id.asc()"
    )

    def to_dict(self, include_feedback: bool = True, include_internal: bool = True) -> dict[str, Any]:
        data: dict[str, Any] = {
            "id": self.id,
            "application_id": self.application_id,
            "round_name": self.round_name,
            "interview_type": self.interview_type,
            "scheduled_at": self.scheduled_at.isoformat(),
            "timezone": self.timezone,
            "location_or_link": self.location_or_link,
            "interviewer_names": self.interviewer_names_json,
            "client_contact_id": self.client_contact_id,
            "contact_name": self.contact_name,
            "contact_phone": self.contact_phone,
            "contact_position": self.contact_position,
            "status": self.status,
            "result": self.result,
            "created_by_id": self.created_by_id,
            "created_at": self.created_at.isoformat(),
            "updated_at": self.updated_at.isoformat(),
        }
        if include_feedback:
            data["feedbacks"] = [
                f.to_dict()
                for f in self.feedbacks
                if include_internal or not f.is_internal
            ]
        return data


class InterviewFeedback(db.Model):
    """Scorecard and evaluation feedback for an Interview."""

    __tablename__ = "interview_feedback"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    interview_id: Mapped[int] = mapped_column(
        ForeignKey("interviews.id"), nullable=False, index=True
    )
    reviewer_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    score: Mapped[float | None] = mapped_column(Float, nullable=True)
    recommendation: Mapped[str] = mapped_column(String(30), default="hold", nullable=False)
    comments: Mapped[str] = mapped_column(Text, default="", nullable=False)
    is_internal: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    interview: Mapped[Interview] = relationship(back_populates="feedbacks")

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "interview_id": self.interview_id,
            "reviewer_user_id": self.reviewer_user_id,
            "score": self.score,
            "recommendation": self.recommendation,
            "comments": self.comments,
            "is_internal": self.is_internal,
            "created_at": self.created_at.isoformat(),
        }


class Offer(TimestampMixin, SoftDeleteMixin, db.Model):
    """Versioned employment offer for an Application."""

    __tablename__ = "offers"
    __table_args__ = (UniqueConstraint("application_id", "version", name="uq_offer_app_version"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    application_id: Mapped[int] = mapped_column(
        ForeignKey("applications.id"), nullable=False, index=True
    )
    version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    offered_salary: Mapped[float] = mapped_column(Float, nullable=False)
    currency: Mapped[str] = mapped_column(String(10), default="USD", nullable=False)
    benefits_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    proposed_joining_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    expiry_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="draft", nullable=False, index=True)
    decline_reason: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    evidence_doc_key: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    is_current: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    approved_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)

    def to_dict(self, limited: bool = False) -> dict[str, Any]:
        data: dict[str, Any] = {
            "id": self.id,
            "application_id": self.application_id,
            "version": self.version,
            "proposed_joining_date": self.proposed_joining_date.isoformat()
            if self.proposed_joining_date
            else None,
            "expiry_date": self.expiry_date.isoformat() if self.expiry_date else None,
            "status": self.status,
            "is_current": self.is_current,
        }
        if not limited:
            data.update(
                {
                    "offered_salary": self.offered_salary,
                    "currency": self.currency,
                    "benefits": self.benefits_json,
                    "decline_reason": self.decline_reason,
                    "evidence_doc_key": self.evidence_doc_key,
                    "approved_by_id": self.approved_by_id,
                    "approved_at": self.approved_at.isoformat() if self.approved_at else None,
                    "created_by_id": self.created_by_id,
                    "created_at": self.created_at.isoformat(),
                    "updated_at": self.updated_at.isoformat(),
                }
            )
        return data


class Placement(TimestampMixin, db.Model):
    """Confirmed permanent placement created after candidate joins."""

    __tablename__ = "placements"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    placement_code: Mapped[str] = mapped_column(String(30), unique=True, nullable=False, index=True)
    application_id: Mapped[int] = mapped_column(
        ForeignKey("applications.id"), unique=True, nullable=False
    )
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id"), nullable=False, index=True)
    client_id: Mapped[int] = mapped_column(ForeignKey("clients.id"), nullable=False, index=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidates.id"), nullable=False, index=True)
    recruiter_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    agreed_salary: Mapped[float] = mapped_column(Float, nullable=False)
    calculated_fee: Mapped[float] = mapped_column(Float, nullable=False)
    currency: Mapped[str] = mapped_column(String(10), default="USD", nullable=False)
    joining_date: Mapped[date] = mapped_column(Date, nullable=False)
    joining_evidence: Mapped[str] = mapped_column(String(255), nullable=False)
    guarantee_days: Mapped[int] = mapped_column(Integer, default=90, nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="joined", nullable=False, index=True)
    replaces_placement_id: Mapped[int | None] = mapped_column(
        ForeignKey("placements.id"), nullable=True
    )
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "placement_code": self.placement_code,
            "application_id": self.application_id,
            "job_id": self.job_id,
            "client_id": self.client_id,
            "candidate_id": self.candidate_id,
            "recruiter_id": self.recruiter_id,
            "agreed_salary": self.agreed_salary,
            "calculated_fee": self.calculated_fee,
            "currency": self.currency,
            "joining_date": self.joining_date.isoformat(),
            "joining_evidence": self.joining_evidence,
            "guarantee_days": self.guarantee_days,
            "status": self.status,
            "replaces_placement_id": self.replaces_placement_id,
            "created_by_id": self.created_by_id,
            "created_at": self.created_at.isoformat(),
            "updated_at": self.updated_at.isoformat(),
        }
