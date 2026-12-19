"""Idempotent domain event dispatcher, automated task generation, and notifications."""

from collections.abc import Callable
from datetime import date, datetime, timedelta, timezone
from typing import Any

from flask import g, has_request_context

from recrument_management_app.extensions import db
from recrument_management_app.models.crm import Agreement, Client
from recrument_management_app.models.finance import Invoice
from recrument_management_app.models.foundation import Role, User
from recrument_management_app.models.operations import DomainEvent, Notification, Task
from recrument_management_app.models.recruitment import JobAssignment
from recrument_management_app.services.email_service import send_interview_notifications
from recrument_management_app.services.telegram_service import dispatch_application_cv_to_telegram


def _queue_post_commit(effect: Callable[[], None]) -> None:
    """Defer external network side effects until after db.session.commit() releases DB locks."""
    if has_request_context():
        queue: list[Callable[[], None]] = getattr(g, "_deferred_domain_effects", [])
        queue.append(effect)
        g._deferred_domain_effects = queue
    else:
        effect()


def flush_deferred_domain_effects() -> None:
    """Execute and clear deferred post-commit side effects for the active request."""
    if not has_request_context():
        return
    queue: list[Callable[[], None]] = getattr(g, "_deferred_domain_effects", [])
    if not queue:
        return
    pending = list(queue)
    g._deferred_domain_effects = []
    for effect in pending:
        effect()
    db.session.commit()


def _create_auto_task(
    title: str,
    entity_type: str,
    entity_id: int | None,
    assigned_to_id: int | None,
    priority: str = "medium",
    due_days: int = 2,
    description: str = "",
) -> Task:
    task = Task(
        title=title,
        description=description,
        assigned_to_id=assigned_to_id,
        entity_type=entity_type,
        entity_id=entity_id,
        priority=priority,
        due_at=datetime.now(timezone.utc) + timedelta(days=due_days),
        status="to_do",
        is_auto_generated=True,
    )
    db.session.add(task)
    return task


def _notify(
    user_id: int | None,
    title: str,
    message: str,
    entity_type: str,
    entity_id: int | None,
) -> None:
    if user_id is None:
        return
    db.session.add(
        Notification(
            user_id=user_id,
            title=title,
            message=message,
            entity_type=entity_type,
            entity_id=entity_id,
        )
    )


def _finance_user_ids() -> list[int]:
    fin_role = Role.query.filter_by(name="finance").first()
    if fin_role is None:
        return []
    return [
        u.id
        for u in User.query.filter_by(role_id=fin_role.id, is_active=True).all()
    ]


def emit_domain_event(
    event_name: str,
    entity_type: str,
    entity_id: int | None,
    payload: dict[str, Any] | None = None,
    idempotency_key: str | None = None,
) -> DomainEvent:
    """Persist and process a domain event idempotently inside the active transaction."""
    if idempotency_key:
        existing = DomainEvent.query.filter_by(idempotency_key=idempotency_key).first()
        if existing is not None:
            return existing

    data = payload or {}
    event = DomainEvent(
        event_name=event_name,
        entity_type=entity_type,
        entity_id=entity_id,
        payload_json=data,
        idempotency_key=idempotency_key,
        status="processed",
    )
    db.session.add(event)
    db.session.flush()

    assignee_id = data.get("assigned_to_id") or data.get("recruiter_id")

    if event_name == "LeadAssigned":
        _create_auto_task("Follow up lead", entity_type, entity_id, assignee_id, "medium", 1)
        _notify(assignee_id, "New Lead Assigned", "A sales lead has been assigned to you.", entity_type, entity_id)
    elif event_name == "LeadConverted":
        _notify(assignee_id, "Lead Converted", "Lead converted into a Client profile.", entity_type, entity_id)
    elif event_name == "JobApproved":
        assigned_ids = [
            ja.user_id for ja in JobAssignment.query.filter_by(job_id=entity_id).all()
        ] or ([assignee_id] if assignee_id else [])
        for uid in assigned_ids:
            _create_auto_task("Source candidates for approved job", entity_type, entity_id, uid, "high", 2)
            _notify(uid, "Job Approved", "An approved job is ready for sourcing.", entity_type, entity_id)
    elif event_name == "ApplicationCreated":
        _create_auto_task("Screen candidate", entity_type, entity_id, assignee_id, "medium", 1)
        if entity_id is not None:
            app_id = entity_id
            _queue_post_commit(lambda app_id=app_id: dispatch_application_cv_to_telegram(app_id))
    elif event_name == "CandidateShortlisted":
        _create_auto_task("Review shortlisted candidate", entity_type, entity_id, assignee_id, "medium", 1)
    elif event_name == "InterviewScheduled":
        _create_auto_task("Confirm interview", entity_type, entity_id, assignee_id, "high", 1)
        _notify(assignee_id, "Interview Scheduled", "Interview scheduled and awaiting confirmation.", entity_type, entity_id)
        if entity_id is not None:
            interview_id = entity_id

            def _send_interview_notif(interview_id=interview_id) -> None:
                notif_summary = send_interview_notifications(interview_id)
                if has_request_context():
                    g._last_interview_notifications = notif_summary

            _queue_post_commit(_send_interview_notif)
    elif event_name == "InterviewCompleted":
        _create_auto_task("Collect interview feedback", entity_type, entity_id, assignee_id, "high", 1)
    elif event_name == "OfferSent":
        _create_auto_task("Follow up offer", entity_type, entity_id, assignee_id, "high", 2)
    elif event_name == "OfferAccepted":
        _create_auto_task("Confirm candidate joining", entity_type, entity_id, assignee_id, "high", 3)
        _notify(assignee_id, "Offer Accepted", "Candidate accepted the offer; prepare pre-boarding.", entity_type, entity_id)
    elif event_name == "PlacementConfirmed":
        _create_auto_task("Check employment status during guarantee", entity_type, entity_id, assignee_id, "medium", 30)
        _notify(assignee_id, "Placement Confirmed", "Placement confirmed and guarantee period started.", entity_type, entity_id)
    elif event_name == "PaymentCompleted":
        _notify(assignee_id, "Invoice Payment Completed", "Client invoice is fully paid; commission eligible.", entity_type, entity_id)
    elif event_name == "GuaranteeClaimApproved":
        _notify(assignee_id, "Guarantee Claim Approved", "Guarantee claim approved for resolution.", entity_type, entity_id)
    elif event_name == "GuaranteeCompleted":
        _notify(assignee_id, "Guarantee Completed", "Guarantee period completed cleanly.", entity_type, entity_id)
    elif event_name == "InvoiceOverdue":
        acct_mgr = data.get("account_manager_id")
        targets = list(dict.fromkeys([*_finance_user_ids(), *([acct_mgr] if acct_mgr else [])]))
        for uid in targets:
            _create_auto_task("Follow up overdue payment", entity_type, entity_id, uid, "urgent", 1)
            _notify(uid, "Invoice Overdue", f"Invoice #{entity_id} is overdue.", entity_type, entity_id)
    elif event_name == "AgreementExpiring":
        _create_auto_task("Renew agreement", entity_type, entity_id, assignee_id, "high", 7)
        _notify(assignee_id, "Agreement Expiring Soon", "Client service agreement is nearing expiry.", entity_type, entity_id)

    db.session.flush()
    return event


def run_scheduled_checks(reference_date: date | None = None) -> dict[str, int]:
    """Scan for overdue invoices and expiring agreements, emitting idempotent events."""
    today = reference_date or date.today()
    overdue_events = 0
    expiring_events = 0

    for inv in Invoice.query.filter(Invoice.status.in_(("issued", "partially_paid"))).all():
        if inv.due_date is not None and inv.due_date < today and inv.remaining_balance > 0:
            client = db.session.get(Client, inv.client_id)
            idem = f"invoice-overdue-{inv.id}-{inv.due_date.isoformat()}"
            already = DomainEvent.query.filter_by(idempotency_key=idem).first() is not None
            emit_domain_event(
                "InvoiceOverdue",
                "invoice",
                inv.id,
                {"account_manager_id": client.account_manager_id if client else None},
                idempotency_key=idem,
            )
            if not already:
                overdue_events += 1

    cutoff = today + timedelta(days=30)
    for agr in Agreement.query.filter_by(status="active", is_current=True).all():
        if today <= agr.expiry_date <= cutoff:
            client = db.session.get(Client, agr.client_id)
            idem = f"agreement-expiring-{agr.id}-{agr.expiry_date.isoformat()}"
            already = DomainEvent.query.filter_by(idempotency_key=idem).first() is not None
            emit_domain_event(
                "AgreementExpiring",
                "agreement",
                agr.id,
                {"assigned_to_id": client.account_manager_id if client else None},
                idempotency_key=idem,
            )
            if not already:
                expiring_events += 1

    db.session.commit()
    return {"overdue_invoices_triggered": overdue_events, "expiring_agreements_triggered": expiring_events}
