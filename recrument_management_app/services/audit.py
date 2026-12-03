"""Audit logging service for recording system changes."""

from typing import Any

from flask import g, has_request_context, request

from recrument_management_app.extensions import db
from recrument_management_app.models.foundation import AuditLog


def record_audit_log(
    entity_type: str,
    action: str,
    entity_id: int | None = None,
    before: dict[str, Any] | None = None,
    after: dict[str, Any] | None = None,
    actor_user_id: int | None = None,
    notes: str | None = None,
) -> AuditLog:
    """Create an AuditLog row in the current SQLAlchemy session."""
    if actor_user_id is None and has_request_context():
        current_user = getattr(g, "current_user", None)
        if current_user is not None:
            actor_user_id = current_user.id

    ip_address = request.remote_addr if has_request_context() else None

    entry = AuditLog(
        actor_user_id=actor_user_id,
        entity_type=entity_type,
        entity_id=entity_id,
        action=action,
        before_json=before,
        after_json=after,
        ip_address=ip_address,
        notes=notes,
    )
    db.session.add(entry)
    return entry
