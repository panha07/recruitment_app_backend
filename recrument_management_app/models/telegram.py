"""Telegram bot routing channels and CV delivery log models."""

from datetime import datetime
from typing import Any

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from recrument_management_app.extensions import db
from recrument_management_app.models.foundation import SoftDeleteMixin, TimestampMixin, utcnow


class TelegramChannel(TimestampMixin, SoftDeleteMixin, db.Model):
    """Maps a job category (department) to a Telegram chat/channel/topic."""

    __tablename__ = "telegram_channels"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    job_category: Mapped[str] = mapped_column(String(120), unique=True, nullable=False, index=True)
    chat_id: Mapped[str] = mapped_column(String(64), nullable=False)
    topic_thread_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    description: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "job_category": self.job_category,
            "chat_id": self.chat_id,
            "topic_thread_id": self.topic_thread_id,
            "description": self.description,
            "is_active": self.is_active,
            "created_at": self.created_at.isoformat(),
            "updated_at": self.updated_at.isoformat(),
        }


class TelegramDelivery(db.Model):
    """Audit/tracking log of CVs and application alerts sent to Telegram."""

    __tablename__ = "telegram_deliveries"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    application_id: Mapped[int] = mapped_column(
        ForeignKey("applications.id"), nullable=False, index=True
    )
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id"), nullable=False)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidates.id"), nullable=False)
    channel_id: Mapped[int | None] = mapped_column(
        ForeignKey("telegram_channels.id"), nullable=True
    )
    job_category: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    chat_id: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    cv_document_id: Mapped[int | None] = mapped_column(
        ForeignKey("candidate_documents.id"), nullable=True
    )
    message_text: Mapped[str] = mapped_column(Text, default="", nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="skipped", nullable=False, index=True)
    telegram_message_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    error_message: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    def to_dict(self) -> dict[str, Any]:
        from recrument_management_app.services.telegram_service import build_telegram_message_url

        channel = db.session.get(TelegramChannel, self.channel_id) if self.channel_id else None
        topic_thread_id = channel.topic_thread_id if channel is not None else None
        telegram_message_url = (
            build_telegram_message_url(self.chat_id, self.telegram_message_id, topic_thread_id)
            if self.status == "sent"
            else None
        )
        return {
            "id": self.id,
            "application_id": self.application_id,
            "job_id": self.job_id,
            "candidate_id": self.candidate_id,
            "channel_id": self.channel_id,
            "job_category": self.job_category,
            "chat_id": self.chat_id,
            "topic_thread_id": topic_thread_id,
            "cv_document_id": self.cv_document_id,
            "message_text": self.message_text,
            "status": self.status,
            "telegram_message_id": self.telegram_message_id,
            "telegram_message_url": telegram_message_url,
            "error_message": self.error_message,
            "created_at": self.created_at.isoformat(),
        }
