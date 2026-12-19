"""Management dashboard KPIs, recruitment funnel, and monthly revenue analytics."""

from collections import defaultdict
from typing import Any

from sqlalchemy import func, or_

from recrument_management_app.extensions import db
from recrument_management_app.models.crm import Client
from recrument_management_app.models.finance import Commission, Expense, Guarantee, Invoice
from recrument_management_app.models.foundation import User
from recrument_management_app.models.recruitment import (
    Application,
    ApplicationHistory,
    Candidate,
    Job,
    JobAssignment,
)
from recrument_management_app.models.selection import Placement
from recrument_management_app.services.crm_service import parse_iso_datetime
from recrument_management_app.services.state_machine import (
    APPLICATION_OUTCOME_STAGES,
    KANBAN_STAGES,
)


def _build_dashboard_queries(
    user: User, scope: str, filters: dict[str, Any]
) -> tuple[dict[str, Any], bool]:
    """Build scoped and filtered base queries for management dashboard metrics."""
    role_name = user.role.name if user.role else ""
    client_id = filters.get("client_id")
    recruiter_id = filters.get("recruiter_id")
    date_from = (
        parse_iso_datetime(filters["date_from"], "date_from")
        if filters.get("date_from")
        else None
    )
    date_to = (
        parse_iso_datetime(filters["date_to"], "date_to")
        if filters.get("date_to")
        else None
    )

    clients_q = Client.query.filter(Client.status == "active", Client.deleted_at.is_(None))
    jobs_q = Job.query.filter(
        Job.status.in_(("open", "in_progress", "partially_filled")),
        Job.deleted_at.is_(None),
    )
    candidates_q = Candidate.query.filter(
        Candidate.status != "archived", Candidate.deleted_at.is_(None)
    )
    apps_q = Application.query.filter(Application.deleted_at.is_(None))
    placements_q = Placement.query.filter(Placement.status.in_(("joined", "completed")))
    invoices_q = Invoice.query.filter(Invoice.status.notin_(("draft", "void")))
    commissions_q = Commission.query.filter(Commission.status != "cancelled")
    expenses_q = Expense.query

    if scope == "own":
        if role_name == "sales":
            clients_q = clients_q.filter(Client.account_manager_id == user.id)
            owned_client_ids = db.session.query(Client.id).filter_by(account_manager_id=user.id)
            jobs_q = jobs_q.filter(Job.client_id.in_(owned_client_ids))
            apps_q = apps_q.join(Job).filter(Job.client_id.in_(owned_client_ids))
            placements_q = placements_q.filter(Placement.client_id.in_(owned_client_ids))
            invoices_q = invoices_q.filter(Invoice.client_id.in_(owned_client_ids))
            commissions_q = commissions_q.filter(Commission.user_id == user.id)
        else:
            assigned_job_ids = db.session.query(JobAssignment.job_id).filter_by(user_id=user.id)
            jobs_q = jobs_q.filter(Job.id.in_(assigned_job_ids))
            apps_q = apps_q.filter(
                or_(
                    Application.assigned_recruiter_id == user.id,
                    Application.job_id.in_(assigned_job_ids),
                )
            )
            placements_q = placements_q.filter(Placement.recruiter_id == user.id)
            commissions_q = commissions_q.filter(Commission.user_id == user.id)

    if client_id is not None:
        cid = int(client_id)
        clients_q = clients_q.filter(Client.id == cid)
        jobs_q = jobs_q.filter(Job.client_id == cid)
        apps_q = apps_q.join(Job, Application.job_id == Job.id).filter(Job.client_id == cid)
        placements_q = placements_q.filter(Placement.client_id == cid)
        invoices_q = invoices_q.filter(Invoice.client_id == cid)

    if recruiter_id is not None:
        rid = int(recruiter_id)
        apps_q = apps_q.filter(Application.assigned_recruiter_id == rid)
        placements_q = placements_q.filter(Placement.recruiter_id == rid)
        commissions_q = commissions_q.filter(Commission.user_id == rid)

    if date_from is not None:
        from_date = date_from.date()
        clients_q = clients_q.filter(Client.created_at >= date_from)
        jobs_q = jobs_q.filter(Job.created_at >= date_from)
        candidates_q = candidates_q.filter(Candidate.created_at >= date_from)
        apps_q = apps_q.filter(Application.created_at >= date_from)
        placements_q = placements_q.filter(Placement.joining_date >= from_date)
        invoices_q = invoices_q.filter(
            func.coalesce(Invoice.issue_date, func.date(Invoice.created_at)) >= from_date
        )
        commissions_q = commissions_q.filter(Commission.created_at >= date_from)
        expenses_q = expenses_q.filter(Expense.incurred_on >= from_date)

    if date_to is not None:
        to_date = date_to.date()
        clients_q = clients_q.filter(Client.created_at <= date_to)
        jobs_q = jobs_q.filter(Job.created_at <= date_to)
        candidates_q = candidates_q.filter(Candidate.created_at <= date_to)
        apps_q = apps_q.filter(Application.created_at <= date_to)
        placements_q = placements_q.filter(Placement.joining_date <= to_date)
        invoices_q = invoices_q.filter(
            func.coalesce(Invoice.issue_date, func.date(Invoice.created_at)) <= to_date
        )
        commissions_q = commissions_q.filter(Commission.created_at <= date_to)
        expenses_q = expenses_q.filter(Expense.incurred_on <= to_date)

    is_filtered = bool(
        scope == "own" or client_id or recruiter_id or date_from is not None or date_to is not None
    )
    queries = {
        "clients": clients_q,
        "jobs": jobs_q,
        "candidates": candidates_q,
        "apps": apps_q,
        "placements": placements_q,
        "invoices": invoices_q,
        "commissions": commissions_q,
        "expenses": expenses_q,
    }
    return queries, is_filtered


def _compute_funnel_metrics(apps_q) -> tuple[dict[str, int], int]:
    """Compute Kanban stage funnel counts and active application count."""
    app_rows = apps_q.with_entities(Application.id, Application.stage).all()
    app_ids = [app_id for app_id, _ in app_rows]
    active_apps = sum(
        1 for _, stage in app_rows if stage not in APPLICATION_OUTCOME_STAGES and stage != "placed"
    )

    funnel = {stage: 0 for stage in KANBAN_STAGES}
    if app_ids:
        hist_rows = (
            ApplicationHistory.query.filter(ApplicationHistory.application_id.in_(app_ids))
            .with_entities(ApplicationHistory.application_id, ApplicationHistory.to_stage)
            .all()
        )
        stages_by_app: dict[int, set[str]] = defaultdict(set)
        for app_id, to_stage in hist_rows:
            stages_by_app[app_id].add(to_stage)
        for app_id, stage in app_rows:
            stages_by_app[app_id].add(stage)
        for stage in KANBAN_STAGES:
            funnel[stage] = sum(1 for stgs in stages_by_app.values() if stage in stgs)

    return funnel, active_apps


def _compute_revenue_metrics(
    invoices_q,
) -> tuple[float, float, float, list[dict[str, Any]]]:
    """Aggregate billed, collected, outstanding, and monthly revenue series from invoices."""
    invoice_rows = invoices_q.with_entities(
        Invoice.issue_date,
        Invoice.created_at,
        Invoice.total_amount,
        Invoice.paid_amount,
        Invoice.credited_amount,
    ).all()
    billed_revenue = round(sum(float(row[2] or 0.0) for row in invoice_rows), 2)
    collected_revenue = round(sum(float(row[3] or 0.0) for row in invoice_rows), 2)
    outstanding_payments = round(
        sum(
            max(round(float(row[2] or 0.0) - float(row[3] or 0.0) - float(row[4] or 0.0), 2), 0.0)
            for row in invoice_rows
        ),
        2,
    )

    monthly_map: dict[str, dict[str, float]] = defaultdict(lambda: {"billed": 0.0, "collected": 0.0})
    for issue_dt, created_dt, total_amt, paid_amt, _ in invoice_rows:
        dt = issue_dt or created_dt.date()
        month_key = dt.strftime("%Y-%m")
        monthly_map[month_key]["billed"] = round(
            monthly_map[month_key]["billed"] + float(total_amt or 0.0), 2
        )
        monthly_map[month_key]["collected"] = round(
            monthly_map[month_key]["collected"] + float(paid_amt or 0.0), 2
        )

    monthly_revenue = [
        {"month": month, **vals} for month, vals in sorted(monthly_map.items())
    ]
    return billed_revenue, collected_revenue, outstanding_payments, monthly_revenue


def compute_dashboard_kpis(
    user: User, scope: str, filters: dict[str, Any]
) -> dict[str, Any]:
    """Compute scoped KPIs, recruitment funnel, conversion rates, and revenue series."""
    queries, is_filtered = _build_dashboard_queries(user, scope, filters)
    funnel, active_apps = _compute_funnel_metrics(queries["apps"])
    billed_revenue, collected_revenue, outstanding_payments, monthly_revenue = (
        _compute_revenue_metrics(queries["invoices"])
    )

    successful_placements = queries["placements"].count()
    active_guarantees = (
        Guarantee.query.filter(
            Guarantee.status == "active",
            Guarantee.placement_id.in_(queries["placements"].with_entities(Placement.id)),
        ).count()
        if is_filtered
        else Guarantee.query.filter_by(status="active").count()
    )

    submitted_cnt = funnel["submitted"]
    interview_cnt = funnel["interviewing"]
    offered_cnt = funnel["offered"]
    accepted_cnt = funnel["accepted"]

    total_commissions = round(
        float(
            queries["commissions"]
            .with_entities(func.coalesce(func.sum(Commission.amount), 0.0))
            .scalar()
            or 0.0
        ),
        2,
    )
    total_expenses = round(
        float(
            queries["expenses"]
            .with_entities(func.coalesce(func.sum(Expense.amount), 0.0))
            .scalar()
            or 0.0
        ),
        2,
    )

    return {
        "scope": scope,
        "kpis": {
            "active_clients": queries["clients"].count(),
            "open_vacancies": queries["jobs"].count(),
            "total_candidates": queries["candidates"].count(),
            "active_applications": active_apps,
            "successful_placements": successful_placements,
            "active_guarantees": active_guarantees,
            "billed_revenue": billed_revenue,
            "collected_revenue": collected_revenue,
            "outstanding_payments": outstanding_payments,
            "total_commissions": total_commissions,
            "total_expenses": total_expenses,
        },
        "funnel": funnel,
        "conversion_rates": {
            "submission_to_interview_pct": round((interview_cnt / submitted_cnt) * 100, 1)
            if submitted_cnt
            else 0.0,
            "offer_acceptance_pct": round((accepted_cnt / offered_cnt) * 100, 1)
            if offered_cnt
            else 0.0,
        },
        "monthly_revenue": monthly_revenue,
    }
