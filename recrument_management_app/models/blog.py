"""Company activity and CSR posts."""

from datetime import datetime, timezone

from sqlalchemy import DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from recrument_management_app.extensions import db
from recrument_management_app.models.foundation import SoftDeleteMixin, TimestampMixin


BLOG_CATEGORIES = ("company_activity", "csr")


class BlogPost(TimestampMixin, SoftDeleteMixin, db.Model):
    __tablename__ = "blog_posts"

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), index=True)
    title: Mapped[str] = mapped_column(String(180))
    category: Mapped[str] = mapped_column(String(32))
    summary: Mapped[str] = mapped_column(String(500))
    cover_url: Mapped[str | None] = mapped_column(String(1000))
    author_name: Mapped[str | None] = mapped_column(String(120))
    body: Mapped[str] = mapped_column(Text)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)

    def to_dict(self, *, include_body: bool = False) -> dict:
        published_at = self.published_at
        if published_at is not None and published_at.tzinfo is None:
            published_at = published_at.replace(tzinfo=timezone.utc)
        data = {
            "id": self.id,
            "title": self.title,
            "category": self.category,
            "summary": self.summary,
            "cover_url": self.cover_url,
            "author_name": self.author_name,
            "status": "published" if self.published_at else "draft",
            "published_at": published_at.isoformat() if published_at else None,
        }
        if include_body:
            data["body"] = self.body
        return data
