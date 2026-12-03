"""Operations & Analytics endpoints: Tasks, Notifications, Domain Events, Scheduled Checks, Dashboard KPIs."""

from datetime import datetime, timezone

from flask import Blueprint, abort, g, jsonify, request

from recrument_management_app.extensions import db
from recrument_management_app.models.operations import DomainEvent, Notification, Task
from recrument_management_app.routes.helpers import get_json_object, require_fields
from recrument_management_app.security.rbac import require_auth, require_permission
from recrument_management_app.services.analytics_service import compute_dashboard_kpis
from recrument_management_app.services.audit import record_audit_log
from recrument_management_app.services.crm_service import parse_iso_datetime
from recrument_management_app.services.events import run_scheduled_checks
from recrument_management_app.services.soft_delete import apply_deleted_filter
from recrument_management_app.services.state_machine import (
    TASK_PRIORITIES,
    TASK_TRANSITIONS,
    validate_transition,
)

operations_bp = Blueprint("operations", __name__)


def _ensure_staff() -> str:
    if g.current_user.portal_type != "staff":
        abort(403, description="Staff account required.")
    return g.current_user.role.name if g.current_user.role else ""


# --- Tasks ---


@operations_bp.get("/tasks")
@require_auth
def list_tasks():
    role_name = _ensure_staff()
    query = apply_deleted_filter(Task.query, Task)
    if role_name not in ("admin", "manager"):
        query = query.filter_by(assigned_to_id=g.current_user.id)
    elif request.args.get("assigned_to_id"):
        query = query.filter_by(assigned_to_id=int(request.args["assigned_to_id"]))

    for arg, col in (
        ("status", Task.status),
        ("priority", Task.priority),
        ("entity_type", Task.entity_type),
    ):
        val = request.args.get(arg)
        if val:
            query = query.filter(col == val)

    tasks = query.order_by(Task.id.desc()).all()
    return jsonify({"items": [t.to_dict() for t in tasks]}), 200


@operations_bp.post("/tasks")
@require_auth
def create_task():
    role_name = _ensure_staff()
    payload = get_json_object()
    require_fields(payload, ("title",))

    priority = payload.get("priority", "medium")
    if priority not in TASK_PRIORITIES:
        abort(400, description=f"Invalid priority '{priority}'.")

    assigned_to_id = payload.get("assigned_to_id") or g.current_user.id
    if role_name not in ("admin", "manager") and assigned_to_id != g.current_user.id:
        abort(403, description="Only managers or admins can assign tasks to other staff.")

    due_at = (
        parse_iso_datetime(payload["due_at"], "due_at") if payload.get("due_at") else None
    )

    task = Task(
        title=payload["title"],
        description=payload.get("description", ""),
        assigned_to_id=assigned_to_id,
        entity_type=payload.get("entity_type", ""),
        entity_id=payload.get("entity_id"),
        priority=priority,
        due_at=due_at,
        status="to_do",
        is_auto_generated=False,
        created_by_id=g.current_user.id,
    )
    db.session.add(task)
    db.session.flush()
    record_audit_log("task", "create", task.id, None, task.to_dict())
    db.session.commit()
    return jsonify(task.to_dict()), 201


@operations_bp.patch("/tasks/<int:task_id>")
@require_auth
def update_task(task_id: int):
    role_name = _ensure_staff()
    task = db.session.get(Task, task_id)
    if task is None or task.is_deleted:
        abort(404, description="Task not found.")
    if role_name not in ("admin", "manager") and task.assigned_to_id != g.current_user.id:
        abort(403, description="Task is not assigned to you.")

    payload = get_json_object()
    before = task.to_dict()

    if "status" in payload and payload["status"] != task.status:
        validate_transition(TASK_TRANSITIONS, task.status, payload["status"], "task")
        task.status = payload["status"]
        if task.status == "completed":
            task.completed_at = datetime.now(timezone.utc)

    if "priority" in payload:
        if payload["priority"] not in TASK_PRIORITIES:
            abort(400, description=f"Invalid priority '{payload['priority']}'.")
        task.priority = payload["priority"]

    for field in ("title", "description"):
        if field in payload:
            setattr(task, field, payload[field])
    if "due_at" in payload:
        task.due_at = (
            parse_iso_datetime(payload["due_at"], "due_at") if payload["due_at"] else None
        )

    record_audit_log("task", "update", task.id, before, task.to_dict())
    db.session.commit()
    return jsonify(task.to_dict()), 200


# --- Notifications ---


@operations_bp.get("/notifications")
@require_auth
def list_notifications():
    query = Notification.query.filter_by(user_id=g.current_user.id)
    if request.args.get("unread_only") in ("true", "1"):
        query = query.filter(Notification.is_read.is_(False))
    items = query.order_by(Notification.id.desc()).all()
    return jsonify({"items": [n.to_dict() for n in items]}), 200


@operations_bp.post("/notifications/<int:notification_id>/read")
@require_auth
def mark_notification_read(notification_id: int):
    notif = db.session.get(Notification, notification_id)
    if notif is None:
        abort(404, description="Notification not found.")
    if notif.user_id != g.current_user.id:
        abort(403, description="Notification belongs to another user.")

    if not notif.is_read:
        notif.is_read = True
        notif.read_at = datetime.now(timezone.utc)
        db.session.commit()
    return jsonify(notif.to_dict()), 200


# --- Domain Events & Scheduled Automation ---


@operations_bp.get("/events")
@require_permission("settings", "view")
def list_domain_events():
    query = DomainEvent.query
    event_name = request.args.get("event_name")
    if event_name:
        query = query.filter_by(event_name=event_name)
    events = query.order_by(DomainEvent.id.desc()).limit(100).all()
    return jsonify({"items": [e.to_dict() for e in events]}), 200


@operations_bp.post("/operations/run-scheduled-checks")
@require_permission("reports", "full")
def trigger_scheduled_checks():
    result = run_scheduled_checks()
    return jsonify(result), 200


# --- Management Dashboard KPIs & Funnel ---


@operations_bp.get("/dashboard/kpis")
@require_permission("reports", "view")
def dashboard_kpis():
    filters = {
        "date_from": request.args.get("date_from"),
        "date_to": request.args.get("date_to"),
        "client_id": request.args.get("client_id"),
        "recruiter_id": request.args.get("recruiter_id"),
    }
    data = compute_dashboard_kpis(g.current_user, g.permission_scope, filters)
    return jsonify(data), 200
