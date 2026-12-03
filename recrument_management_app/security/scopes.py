"""Shared record-level scope checks across recruitment, selection, and placement routes."""

from flask import abort, g
from sqlalchemy import or_

from recrument_management_app.extensions import db
from recrument_management_app.models.crm import Client
from recrument_management_app.models.recruitment import Application, Job, JobAssignment


def check_job_access(job: Job) -> None:
    """Enforce RBAC record scope on a Job."""
    if g.permission_scope == "all":
        return
    role_name = g.current_user.role.name if g.current_user.role else ""
    if role_name == "sales":
        client = db.session.get(Client, job.client_id)
        if client is None or client.account_manager_id != g.current_user.id:
            abort(403, description="Job is outside your assigned client scope.")
        return
    if g.permission_scope in ("assigned", "own"):
        assigned = JobAssignment.query.filter_by(
            job_id=job.id, user_id=g.current_user.id
        ).first()
        if assigned is None:
            abort(403, description="Job is not assigned to you.")


def check_application_access(app_record: Application) -> None:
    """Enforce RBAC record scope on an Application."""
    if g.permission_scope == "all":
        return
    role_name = g.current_user.role.name if g.current_user.role else ""
    if role_name == "sales":
        client = db.session.get(Client, app_record.job.client_id)
        if client is None or client.account_manager_id != g.current_user.id:
            abort(403, description="Application is outside your assigned client scope.")
        return
    if g.permission_scope in ("assigned", "own"):
        if app_record.assigned_recruiter_id == g.current_user.id:
            return
        assigned = JobAssignment.query.filter_by(
            job_id=app_record.job_id, user_id=g.current_user.id
        ).first()
        if assigned is None:
            abort(403, description="Application is outside your assigned job scope.")


def scope_applications_query(query):
    """Apply RBAC record-level filtering to an Application SQLAlchemy query."""
    if g.permission_scope not in ("assigned", "own"):
        return query
    role_name = g.current_user.role.name if g.current_user.role else ""
    if role_name == "sales":
        return (
            query.join(Job, Application.job_id == Job.id)
            .join(Client, Job.client_id == Client.id)
            .filter(Client.account_manager_id == g.current_user.id)
        )
    assigned_job_ids = db.session.query(JobAssignment.job_id).filter_by(
        user_id=g.current_user.id
    )
    return query.filter(
        or_(
            Application.assigned_recruiter_id == g.current_user.id,
            Application.job_id.in_(assigned_job_ids),
        )
    )
