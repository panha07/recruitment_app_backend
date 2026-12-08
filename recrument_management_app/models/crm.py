"""CRM and Sales models: Leads, Activities, Proposals, Clients, Contacts, and Versioned Agreements."""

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


class Lead(TimestampMixin, SoftDeleteMixin, db.Model):
    """Sales lead prior to conversion into a Client."""

    __tablename__ = "leads"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    code: Mapped[str] = mapped_column(String(30), unique=True, nullable=False, index=True)
    company_name: Mapped[str] = mapped_column(String(180), nullable=False)
    contact_name: Mapped[str] = mapped_column(String(150), nullable=False)
    email: Mapped[str] = mapped_column(String(180), default="", nullable=False)
    phone: Mapped[str] = mapped_column(String(50), default="", nullable=False)
    industry: Mapped[str] = mapped_column(String(100), default="", nullable=False)
    source: Mapped[str] = mapped_column(String(60), default="", nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="new", nullable=False, index=True)
    lost_reason: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    next_follow_up_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    assigned_to_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    converted_client_id: Mapped[int | None] = mapped_column(
        ForeignKey("clients.id", use_alter=True), nullable=True
    )

    activities: Mapped[list["LeadActivity"]] = relationship(
        back_populates="lead", cascade="all, delete-orphan", order_by="LeadActivity.id.desc()"
    )
    proposals: Mapped[list["Proposal"]] = relationship(
        back_populates="lead", cascade="all, delete-orphan", order_by="Proposal.version.desc()"
    )

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "code": self.code,
            "company_name": self.company_name,
            "contact_name": self.contact_name,
            "email": self.email,
            "phone": self.phone,
            "industry": self.industry,
            "source": self.source,
            "status": self.status,
            "lost_reason": self.lost_reason,
            "next_follow_up_at": self.next_follow_up_at.isoformat()
            if self.next_follow_up_at
            else None,
            "assigned_to_id": self.assigned_to_id,
            "created_by_id": self.created_by_id,
            "converted_client_id": self.converted_client_id,
            "created_at": self.created_at.isoformat(),
            "updated_at": self.updated_at.isoformat(),
        }


class LeadActivity(db.Model):
    """Communication log and follow-up activity on a Lead."""

    __tablename__ = "lead_activities"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    lead_id: Mapped[int] = mapped_column(ForeignKey("leads.id"), nullable=False, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    activity_type: Mapped[str] = mapped_column(String(30), nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    scheduled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    lead: Mapped[Lead] = relationship(back_populates="activities")

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "lead_id": self.lead_id,
            "user_id": self.user_id,
            "activity_type": self.activity_type,
            "summary": self.summary,
            "scheduled_at": self.scheduled_at.isoformat() if self.scheduled_at else None,
            "completed_at": self.completed_at.isoformat() if self.completed_at else None,
            "created_at": self.created_at.isoformat(),
        }


class Proposal(TimestampMixin, db.Model):
    """Versioned commercial proposal attached to a Lead."""

    __tablename__ = "proposals"
    __table_args__ = (UniqueConstraint("lead_id", "version", name="uq_proposal_lead_version"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    lead_id: Mapped[int] = mapped_column(ForeignKey("leads.id"), nullable=False, index=True)
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    fee_type: Mapped[str] = mapped_column(String(30), nullable=False)
    fee_value: Mapped[float] = mapped_column(Float, nullable=False)
    currency: Mapped[str] = mapped_column(String(10), default="USD", nullable=False)
    payment_terms_days: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    guarantee_days: Mapped[int] = mapped_column(Integer, default=90, nullable=False)
    terms_text: Mapped[str] = mapped_column(Text, default="", nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="draft", nullable=False)
    created_by_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)

    lead: Mapped[Lead] = relationship(back_populates="proposals")

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "lead_id": self.lead_id,
            "version": self.version,
            "fee_type": self.fee_type,
            "fee_value": self.fee_value,
            "currency": self.currency,
            "payment_terms_days": self.payment_terms_days,
            "guarantee_days": self.guarantee_days,
            "terms_text": self.terms_text,
            "status": self.status,
            "created_by_id": self.created_by_id,
            "created_at": self.created_at.isoformat(),
        }


class Client(TimestampMixin, SoftDeleteMixin, db.Model):
    """Client company account."""

    __tablename__ = "clients"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    code: Mapped[str] = mapped_column(String(30), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(180), nullable=False)
    industry: Mapped[str] = mapped_column(String(100), default="", nullable=False)
    company_reg: Mapped[str] = mapped_column(String(100), default="", nullable=False)
    address: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    logo_url: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    company_email: Mapped[str] = mapped_column(String(180), default="", nullable=False)
    telegram: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    contact_person: Mapped[str] = mapped_column(String(150), default="", nullable=False)
    contact_phone: Mapped[str] = mapped_column(String(50), default="", nullable=False)
    contact_position: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    referral_source: Mapped[str] = mapped_column(String(180), default="", nullable=False)
    agreement_file_url: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    billing_info_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    account_manager_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id"), nullable=True, index=True
    )
    status: Mapped[str] = mapped_column(String(30), default="draft", nullable=False, index=True)
    source_lead_id: Mapped[int | None] = mapped_column(ForeignKey("leads.id"), nullable=True)

    contacts: Mapped[list["ClientContact"]] = relationship(
        back_populates="client", cascade="all, delete-orphan"
    )
    agreements: Mapped[list["Agreement"]] = relationship(
        back_populates="client", cascade="all, delete-orphan"
    )

    def to_dict(self, include_contacts: bool = True) -> dict[str, Any]:
        data: dict[str, Any] = {
            "id": self.id,
            "code": self.code,
            "name": self.name,
            "industry": self.industry,
            "company_reg": self.company_reg,
            "address": self.address,
            "logo_url": self.logo_url,
            "company_email": self.company_email,
            "telegram": self.telegram,
            "contact_person": self.contact_person,
            "contact_phone": self.contact_phone,
            "contact_position": self.contact_position,
            "referral_source": self.referral_source,
            "agreement_file_url": self.agreement_file_url,
            "billing_info": self.billing_info_json,
            "account_manager_id": self.account_manager_id,
            "status": self.status,
            "source_lead_id": self.source_lead_id,
            "created_at": self.created_at.isoformat(),
            "updated_at": self.updated_at.isoformat(),
        }
        if include_contacts:
            active_contacts = [c for c in self.contacts if not c.is_deleted and c.is_active]
            active_contacts.sort(key=lambda c: (not c.is_primary, c.id or 0))
            data["contacts"] = [c.to_dict() for c in active_contacts]
        return data


class ClientContact(TimestampMixin, SoftDeleteMixin, db.Model):
    """Contact person belonging to a Client."""

    __tablename__ = "client_contacts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    client_id: Mapped[int] = mapped_column(ForeignKey("clients.id"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    email: Mapped[str] = mapped_column(String(180), default="", nullable=False)
    phone: Mapped[str] = mapped_column(String(50), default="", nullable=False)
    title: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    is_primary: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    client: Mapped[Client] = relationship(back_populates="contacts")

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "client_id": self.client_id,
            "name": self.name,
            "email": self.email,
            "phone": self.phone,
            "title": self.title,
            "is_primary": self.is_primary,
            "is_active": self.is_active,
        }


class Agreement(TimestampMixin, SoftDeleteMixin, db.Model):
    """Versioned commercial service agreement governing jobs and billing for a Client."""

    __tablename__ = "agreements"
    __table_args__ = (
        UniqueConstraint("agreement_number", "version", name="uq_agreement_number_version"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    client_id: Mapped[int] = mapped_column(ForeignKey("clients.id"), nullable=False, index=True)
    agreement_number: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    expiry_date: Mapped[date] = mapped_column(Date, nullable=False)
    fee_type: Mapped[str] = mapped_column(String(30), nullable=False)
    fee_value: Mapped[float] = mapped_column(Float, nullable=False)
    currency: Mapped[str] = mapped_column(String(10), default="USD", nullable=False)
    payment_terms_days: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    guarantee_days: Mapped[int] = mapped_column(Integer, default=90, nullable=False)
    replacement_policy: Mapped[str] = mapped_column(Text, default="", nullable=False)
    refund_policy: Mapped[str] = mapped_column(Text, default="", nullable=False)
    signed_document_ref: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="draft", nullable=False, index=True)
    is_current: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    approved_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)

    client: Mapped[Client] = relationship(back_populates="agreements")

    def to_dict(self, limited: bool = False) -> dict[str, Any]:
        data: dict[str, Any] = {
            "id": self.id,
            "client_id": self.client_id,
            "agreement_number": self.agreement_number,
            "version": self.version,
            "start_date": self.start_date.isoformat(),
            "expiry_date": self.expiry_date.isoformat(),
            "fee_type": self.fee_type,
            "guarantee_days": self.guarantee_days,
            "status": self.status,
            "is_current": self.is_current,
        }
        if not limited:
            data.update(
                {
                    "fee_value": self.fee_value,
                    "currency": self.currency,
                    "payment_terms_days": self.payment_terms_days,
                    "replacement_policy": self.replacement_policy,
                    "refund_policy": self.refund_policy,
                    "signed_document_ref": self.signed_document_ref,
                    "approved_by_id": self.approved_by_id,
                    "approved_at": self.approved_at.isoformat() if self.approved_at else None,
                    "created_by_id": self.created_by_id,
                    "created_at": self.created_at.isoformat(),
                    "updated_at": self.updated_at.isoformat(),
                }
            )
        return data
