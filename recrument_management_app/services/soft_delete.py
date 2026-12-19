"""Unified soft-delete, restore, deleted-record filtering, and SQLite column sync helpers."""

from dataclasses import dataclass
from typing import Any, Callable
from uuid import uuid4

from flask import abort, has_request_context, request
from sqlalchemy import inspect, or_, text

from recrument_management_app.extensions import db
from recrument_management_app.models.crm import Agreement, Client, Lead
from recrument_management_app.models.foundation import (
    Branch,
    Department,
    MasterData,
    Team,
    User,
)
from recrument_management_app.models.operations import Task
from recrument_management_app.models.recruitment import (
    Application,
    Candidate,
    Job,
    JobAssignment,
    Location,
)
from recrument_management_app.models.selection import Interview, Offer
from recrument_management_app.models.telegram import TelegramChannel
from recrument_management_app.services.audit import record_audit_log


def apply_deleted_filter(query, model, mode: str | None = None):
    """Filter query by soft-delete state: default active-only, 'only', or 'all'."""
    if mode is None and has_request_context():
        mode = request.args.get("deleted")
        if mode is None and request.args.get("include_deleted") in ("true", "1"):
            mode = "all"

    if mode == "only":
        return query.filter(model.deleted_at.is_not(None))
    if mode == "all":
        return query
    return query.filter(model.deleted_at.is_(None))


def serialize_soft_deletable(record) -> dict[str, Any]:
    """Serialize a model instance including deleted_at and deleted_by_id."""
    data = record.to_dict()
    data["deleted_at"] = record.deleted_at.isoformat() if record.deleted_at else None
    data["deleted_by_id"] = record.deleted_by_id
    return data


# --- Scope & Validation Hooks ---


def _scope_users_q(query, user: User, scope: str):
    if scope == "team":
        return query.filter_by(team_id=user.team_id)
    if scope == "branch":
        return query.filter_by(branch_id=user.branch_id)
    if scope == "own":
        return query.filter_by(id=user.id)
    return query


def _scope_users_item(target: User, user: User, scope: str) -> None:
    if scope == "team" and target.team_id != user.team_id:
        abort(403, description="User is outside your team scope.")
    if scope == "branch" and target.branch_id != user.branch_id:
        abort(403, description="User is outside your branch scope.")
    if scope == "own" and target.id != user.id:
        abort(403, description="User is outside your scope.")


def _before_delete_user(target: User, actor: User) -> None:
    if target.id == actor.id:
        abort(400, description="Cannot soft-delete your own active account.")
    if actor.role and actor.role.name == "manager" and target.role and target.role.name == "admin":
        abort(403, description="Managers cannot delete admin accounts.")


def _after_delete_user(target: User) -> None:
    target.is_active = False


def _after_restore_user(target: User) -> None:
    target.is_active = True


def _scope_teams_q(query, user: User, scope: str):
    if scope == "team":
        return query.filter_by(id=user.team_id)
    if scope == "branch":
        return query.filter_by(branch_id=user.branch_id)
    return query


def _scope_teams_item(team: Team, user: User, scope: str) -> None:
    if scope != "all":
        abort(403, description="Only organization-wide admins can delete or restore teams.")


def _scope_leads_q(query, user: User, scope: str):
    if scope in ("assigned", "own"):
        return query.filter_by(assigned_to_id=user.id)
    return query


def _scope_leads_item(lead: Lead, user: User, scope: str) -> None:
    if scope in ("assigned", "own") and lead.assigned_to_id != user.id:
        abort(403, description="Lead is outside your assigned scope.")


def _scope_clients_q(query, user: User, scope: str):
    if scope in ("assigned", "own"):
        return query.filter_by(account_manager_id=user.id)
    return query


def _scope_clients_item(client: Client, user: User, scope: str) -> None:
    if scope in ("assigned", "own") and client.account_manager_id != user.id:
        abort(403, description="Client is outside your assigned scope.")


def _scope_agreements_q(query, user: User, scope: str):
    if scope in ("assigned", "own"):
        return query.join(Client).filter(Client.account_manager_id == user.id)
    return query


def _scope_agreements_item(agr: Agreement, user: User, scope: str) -> None:
    if scope in ("assigned", "own") and agr.client.account_manager_id != user.id:
        abort(403, description="Agreement is outside your assigned scope.")


def _after_delete_agreement(agr: Agreement) -> None:
    agr.is_current = False


def _scope_jobs_q(query, user: User, scope: str):
    if scope not in ("assigned", "own"):
        return query
    role_name = user.role.name if user.role else ""
    if role_name == "sales":
        return query.join(Client).filter(Client.account_manager_id == user.id)
    return query.join(JobAssignment).filter(JobAssignment.user_id == user.id)


def _scope_jobs_item(job: Job, user: User, scope: str) -> None:
    if scope == "all":
        return
    role_name = user.role.name if user.role else ""
    if role_name == "sales":
        client = db.session.get(Client, job.client_id)
        if client is None or client.account_manager_id != user.id:
            abort(403, description="Job is outside your assigned client scope.")
        return
    assigned = JobAssignment.query.filter_by(job_id=job.id, user_id=user.id).first()
    if assigned is None:
        abort(403, description="Job is not assigned to you.")


def _scope_apps_q(query, user: User, scope: str):
    if scope not in ("assigned", "own"):
        return query
    role_name = user.role.name if user.role else ""
    if role_name == "sales":
        return query.join(Job).join(Client).filter(Client.account_manager_id == user.id)
    assigned_job_ids = db.session.query(JobAssignment.job_id).filter_by(user_id=user.id)
    return query.filter(
        or_(
            Application.assigned_recruiter_id == user.id,
            Application.job_id.in_(assigned_job_ids),
        )
    )


def _scope_apps_item(app_record: Application, user: User, scope: str) -> None:
    if scope == "all":
        return
    role_name = user.role.name if user.role else ""
    if role_name == "sales":
        if app_record.job.client.account_manager_id != user.id:
            abort(403, description="Application is outside your assigned client scope.")
        return
    if app_record.assigned_recruiter_id == user.id:
        return
    if JobAssignment.query.filter_by(job_id=app_record.job_id, user_id=user.id).first() is None:
        abort(403, description="Application is outside your assigned scope.")


def _before_delete_application(app_record: Application, _actor: User) -> None:
    if app_record.stage == "placed":
        abort(400, description="Cannot delete an application that has a confirmed placement.")


def _scope_by_app_q(model):
    def _q(query, user: User, scope: str):
        if scope not in ("assigned", "own"):
            return query
        scoped_app_ids = _scope_apps_q(db.session.query(Application.id), user, scope)
        return query.filter(model.application_id.in_(scoped_app_ids))

    return _q


def _scope_by_app_item(record, user: User, scope: str) -> None:
    app_record = db.session.get(Application, record.application_id)
    if app_record is not None:
        _scope_apps_item(app_record, user, scope)


def _before_delete_offer(offer: Offer, _actor: User) -> None:
    if offer.status == "accepted":
        abort(400, description="Cannot delete an accepted offer.")


def _scope_tasks_q(query, user: User, _scope: str):
    role_name = user.role.name if user.role else ""
    if role_name in ("admin", "manager"):
        return query
    return query.filter_by(assigned_to_id=user.id)


def _scope_tasks_item(task: Task, user: User, _scope: str) -> None:
    role_name = user.role.name if user.role else ""
    if role_name not in ("admin", "manager") and task.assigned_to_id != user.id:
        abort(403, description="Task is not assigned to you.")


@dataclass(frozen=True)
class SoftDeleteSpec:
    route_prefix: str
    id_param: str
    model: type
    entity_type: str
    permission_resource: str | None
    view_action: str
    delete_action: str
    swagger_tag: str
    scope_query: Callable | None = None
    scope_item: Callable | None = None
    before_delete: Callable | None = None
    after_delete: Callable | None = None
    after_restore: Callable | None = None


SOFT_DELETE_SPECS: dict[str, SoftDeleteSpec] = {
    "branches": SoftDeleteSpec(
        "branches", "branch_id", Branch, "branch", "settings", "view", "full", "Admin"
    ),
    "departments": SoftDeleteSpec(
        "departments", "department_id", Department, "department", "settings", "view", "full", "Admin"
    ),
    "teams": SoftDeleteSpec(
        "teams",
        "team_id",
        Team,
        "team",
        "staff",
        "view",
        "manage",
        "Staff & Teams",
        scope_query=_scope_teams_q,
        scope_item=_scope_teams_item,
    ),
    "users": SoftDeleteSpec(
        "users",
        "user_id",
        User,
        "user",
        "staff",
        "view",
        "manage",
        "Staff & Teams",
        scope_query=_scope_users_q,
        scope_item=_scope_users_item,
        before_delete=_before_delete_user,
        after_delete=_after_delete_user,
        after_restore=_after_restore_user,
    ),
    "master-data": SoftDeleteSpec(
        "master-data", "item_id", MasterData, "master_data", "settings", "view", "full", "Master Data"
    ),
    "leads": SoftDeleteSpec(
        "leads",
        "lead_id",
        Lead,
        "lead",
        "leads",
        "view",
        "manage",
        "CRM - Leads",
        scope_query=_scope_leads_q,
        scope_item=_scope_leads_item,
    ),
    "clients": SoftDeleteSpec(
        "clients",
        "client_id",
        Client,
        "client",
        "clients",
        "view",
        "manage",
        "CRM - Clients",
        scope_query=_scope_clients_q,
        scope_item=_scope_clients_item,
    ),
    "agreements": SoftDeleteSpec(
        "agreements",
        "agreement_id",
        Agreement,
        "agreement",
        "agreements",
        "view",
        "manage",
        "CRM - Agreements",
        scope_query=_scope_agreements_q,
        scope_item=_scope_agreements_item,
        after_delete=_after_delete_agreement,
    ),
    "jobs": SoftDeleteSpec(
        "jobs",
        "job_id",
        Job,
        "job",
        "jobs",
        "view",
        "manage",
        "Recruitment - Jobs",
        scope_query=_scope_jobs_q,
        scope_item=_scope_jobs_item,
    ),
    "candidates": SoftDeleteSpec(
        "candidates",
        "candidate_id",
        Candidate,
        "candidate",
        "candidates",
        "view",
        "manage",
        "Recruitment - Candidates",
    ),
    "applications": SoftDeleteSpec(
        "applications",
        "application_id",
        Application,
        "application",
        "applications",
        "view",
        "manage",
        "Recruitment - ATS",
        scope_query=_scope_apps_q,
        scope_item=_scope_apps_item,
        before_delete=_before_delete_application,
    ),
    "interviews": SoftDeleteSpec(
        "interviews",
        "interview_id",
        Interview,
        "interview",
        "interviews",
        "view",
        "manage",
        "Selection - Interviews",
        scope_query=_scope_by_app_q(Interview),
        scope_item=_scope_by_app_item,
    ),
    "offers": SoftDeleteSpec(
        "offers",
        "offer_id",
        Offer,
        "offer",
        "offers",
        "view",
        "manage",
        "Selection - Offers",
        scope_query=_scope_by_app_q(Offer),
        scope_item=_scope_by_app_item,
        before_delete=_before_delete_offer,
    ),
    "tasks": SoftDeleteSpec(
        "tasks",
        "task_id",
        Task,
        "task",
        None,
        "view",
        "manage",
        "Operations - Tasks & Notifications",
        scope_query=_scope_tasks_q,
        scope_item=_scope_tasks_item,
    ),
    "telegram-channels": SoftDeleteSpec(
        "telegram-channels",
        "channel_id",
        TelegramChannel,
        "telegram_channel",
        "settings",
        "view",
        "full",
        "Telegram Integration",
    ),
    "locations": SoftDeleteSpec(
        "locations",
        "location_id",
        Location,
        "location",
        "settings",
        "view",
        "full",
        "Recruitment - Locations",
    ),
}


def perform_soft_delete(spec: SoftDeleteSpec, item_id: int, actor: User, scope: str) -> dict[str, Any]:
    """Soft-delete an active record and write an AuditLog entry."""
    record = db.session.get(spec.model, item_id)
    if record is None or record.is_deleted:
        abort(404, description=f"{spec.entity_type.replace('_', ' ').capitalize()} not found.")
    if spec.scope_item:
        spec.scope_item(record, actor, scope)
    if spec.before_delete:
        spec.before_delete(record, actor)

    before = serialize_soft_deletable(record)
    record.soft_delete(actor.id)
    if spec.after_delete:
        spec.after_delete(record)
    db.session.flush()

    after = serialize_soft_deletable(record)
    record_audit_log(spec.entity_type, "soft_delete", record.id, before, after, actor_user_id=actor.id)
    return after


def perform_restore(spec: SoftDeleteSpec, item_id: int, actor: User, scope: str) -> dict[str, Any]:
    """Restore a soft-deleted record and write an AuditLog entry."""
    record = db.session.get(spec.model, item_id)
    if record is None:
        abort(404, description=f"{spec.entity_type.replace('_', ' ').capitalize()} not found.")
    if spec.scope_item:
        spec.scope_item(record, actor, scope)
    if not record.is_deleted:
        abort(400, description=f"{spec.entity_type.replace('_', ' ').capitalize()} is not deleted.")

    before = serialize_soft_deletable(record)
    record.restore()
    if spec.after_restore:
        spec.after_restore(record)
    db.session.flush()

    after = serialize_soft_deletable(record)
    record_audit_log(spec.entity_type, "restore", record.id, before, after, actor_user_id=actor.id)
    return after


def ensure_soft_delete_columns() -> None:
    """Add missing compatibility columns to existing tables."""
    inspector = inspect(db.engine)
    existing_tables = set(inspector.get_table_names())
    is_postgres = db.engine.dialect.name == "postgresql"
    datetime_type = "TIMESTAMP WITH TIME ZONE" if is_postgres else "DATETIME"
    json_array_default = "'[]'::json" if is_postgres else "'[]'"
    for spec in SOFT_DELETE_SPECS.values():
        table = spec.model.__tablename__
        if table not in existing_tables:
            continue
        cols = {col["name"] for col in inspector.get_columns(table)}
        if "deleted_at" not in cols:
            db.session.execute(text(f"ALTER TABLE {table} ADD COLUMN deleted_at {datetime_type}"))
        if "deleted_by_id" not in cols:
            db.session.execute(text(f"ALTER TABLE {table} ADD COLUMN deleted_by_id INTEGER"))
    # Also ensure client_contacts and telegram columns exist on already created tables
    if "client_contacts" in existing_tables:
        cols = {col["name"] for col in inspector.get_columns("client_contacts")}
        if "deleted_at" not in cols:
            db.session.execute(text(f"ALTER TABLE client_contacts ADD COLUMN deleted_at {datetime_type}"))
        if "deleted_by_id" not in cols:
            db.session.execute(text("ALTER TABLE client_contacts ADD COLUMN deleted_by_id INTEGER"))
    if "clients" in existing_tables:
        cols = {col["name"] for col in inspector.get_columns("clients")}
        for name, sql_type in (
            ("logo_url", "VARCHAR(500)"),
            ("company_email", "VARCHAR(180)"),
            ("telegram", "VARCHAR(120)"),
            ("contact_person", "VARCHAR(150)"),
            ("contact_phone", "VARCHAR(50)"),
            ("contact_position", "VARCHAR(120)"),
            ("referral_source", "VARCHAR(180)"),
            ("agreement_file_url", "VARCHAR(500)"),
        ):
            if name not in cols:
                db.session.execute(text(f"ALTER TABLE clients ADD COLUMN {name} {sql_type} DEFAULT '' NOT NULL"))
    if "blog_posts" in existing_tables:
        cols = {col["name"] for col in inspector.get_columns("blog_posts")}
        if "cover_url" not in cols:
            db.session.execute(text("ALTER TABLE blog_posts ADD COLUMN cover_url VARCHAR(1000)"))
        if "author_name" not in cols:
            db.session.execute(text("ALTER TABLE blog_posts ADD COLUMN author_name VARCHAR(120)"))
    if "users" in existing_tables:
        cols = {col["name"] for col in inspector.get_columns("users")}
        if "telegram_user_id" not in cols:
            db.session.execute(text("ALTER TABLE users ADD COLUMN telegram_user_id VARCHAR(64)"))
        if "telegram_username" not in cols:
            db.session.execute(text("ALTER TABLE users ADD COLUMN telegram_username VARCHAR(120)"))
        if "avatar_url" not in cols:
            db.session.execute(text("ALTER TABLE users ADD COLUMN avatar_url VARCHAR(500) DEFAULT '' NOT NULL"))
    if "candidates" in existing_tables:
        cols = {col["name"] for col in inspector.get_columns("candidates")}
        if "telegram_user_id" not in cols:
            db.session.execute(text("ALTER TABLE candidates ADD COLUMN telegram_user_id VARCHAR(64)"))
        if "telegram_username" not in cols:
            db.session.execute(text("ALTER TABLE candidates ADD COLUMN telegram_username VARCHAR(120)"))
        if "telegram_chat_id" not in cols:
            db.session.execute(text("ALTER TABLE candidates ADD COLUMN telegram_chat_id VARCHAR(64)"))
        if "avatar_url" not in cols:
            db.session.execute(text("ALTER TABLE candidates ADD COLUMN avatar_url VARCHAR(500) DEFAULT '' NOT NULL"))
    if "jobs" in existing_tables:
        cols = {col["name"] for col in inspector.get_columns("jobs")}
        if "uuid" not in cols:
            db.session.execute(text("ALTER TABLE jobs ADD COLUMN uuid VARCHAR(36)"))
        missing_job_rows = db.session.execute(
            text("SELECT id FROM jobs WHERE uuid IS NULL OR uuid = ''")
        ).fetchall()
        for (row_id,) in missing_job_rows:
            db.session.execute(
                text("UPDATE jobs SET uuid = :uuid_val WHERE id = :row_id"),
                {"uuid_val": str(uuid4()), "row_id": row_id},
            )
        db.session.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ix_jobs_uuid ON jobs (uuid)"))
        if is_postgres and "uuid" not in cols:
            db.session.execute(text("ALTER TABLE jobs ALTER COLUMN uuid SET NOT NULL"))
        if "location_id" not in cols:
            db.session.execute(text("ALTER TABLE jobs ADD COLUMN location_id INTEGER"))
        if "province_city" not in cols:
            db.session.execute(text("ALTER TABLE jobs ADD COLUMN province_city VARCHAR(120) DEFAULT '' NOT NULL"))
        if "district" not in cols:
            db.session.execute(text("ALTER TABLE jobs ADD COLUMN district VARCHAR(120) DEFAULT '' NOT NULL"))
        if "address_detail" not in cols:
            db.session.execute(text("ALTER TABLE jobs ADD COLUMN address_detail VARCHAR(255) DEFAULT '' NOT NULL"))
        if "education_level" not in cols:
            db.session.execute(text("ALTER TABLE jobs ADD COLUMN education_level VARCHAR(80) DEFAULT '' NOT NULL"))
        if "language_skills_json" not in cols:
            db.session.execute(
                text(f"ALTER TABLE jobs ADD COLUMN language_skills_json JSON DEFAULT {json_array_default} NOT NULL")
            )
        if "gender" not in cols:
            db.session.execute(text("ALTER TABLE jobs ADD COLUMN gender VARCHAR(20) DEFAULT 'both' NOT NULL"))
        if "show_gender_public" not in cols:
            db.session.execute(
                text("ALTER TABLE jobs ADD COLUMN show_gender_public BOOLEAN DEFAULT TRUE NOT NULL")
            )
    if "invoices" in existing_tables:
        cols = {col["name"] for col in inspector.get_columns("invoices")}
        if "candidate_id" not in cols:
            db.session.execute(text("ALTER TABLE invoices ADD COLUMN candidate_id INTEGER"))
    if "expenses" in existing_tables:
        cols = {col["name"] for col in inspector.get_columns("expenses")}
        if "client_id" not in cols:
            db.session.execute(text("ALTER TABLE expenses ADD COLUMN client_id INTEGER"))
        if "candidate_id" not in cols:
            db.session.execute(text("ALTER TABLE expenses ADD COLUMN candidate_id INTEGER"))
    if "interviews" in existing_tables:
        cols = {col["name"] for col in inspector.get_columns("interviews")}
        for name, sql_type in (
            ("client_contact_id", "INTEGER"),
            ("contact_name", "VARCHAR(150) DEFAULT '' NOT NULL"),
            ("contact_phone", "VARCHAR(50) DEFAULT '' NOT NULL"),
            ("contact_position", "VARCHAR(120) DEFAULT '' NOT NULL"),
        ):
            if name not in cols:
                db.session.execute(text(f"ALTER TABLE interviews ADD COLUMN {name} {sql_type}"))
    db.session.commit()
