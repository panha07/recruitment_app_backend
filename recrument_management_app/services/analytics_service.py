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


def compute_dashboard_kpis(
    user: User, scope: str, filters: dict[str, Any]
) -> dict[str, Any]:
    """Compute scoped KPIs, recruitment funnel, conversion rates, and revenue series."""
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

    # Scoped clients & jobs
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

    apps = apps_q.all()
    app_ids = [a.id for a in apps]
    placements = placements_q.all()
    placement_ids = [p.id for p in placements]
    invoices = invoices_q.all()
    commissions = commissions_q.all()

    active_apps = sum(
        1 for a in apps if a.stage not in APPLICATION_OUTCOME_STAGES and a.stage != "placed"
    )
    active_guarantees = (
        Guarantee.query.filter(
            Guarantee.status == "active",
            Guarantee.placement_id.in_(placement_ids) if placement_ids else False,
        ).count()
        if scope == "own" or client_id or recruiter_id or date_from is not None or date_to is not None
        else Guarantee.query.filter_by(status="active").count()
    )

    # Recruitment funnel: count applications that reached each stage in ApplicationHistory
    funnel = {stage: 0 for stage in KANBAN_STAGES}
    if app_ids:
        hist_rows = ApplicationHistory.query.filter(
            ApplicationHistory.application_id.in_(app_ids)
        ).all()
        stages_by_app: dict[int, set[str]] = defaultdict(set)
        for row in hist_rows:
            stages_by_app[row.application_id].add(row.to_stage)
        for a in apps:
            stages_by_app[a.id].add(a.stage)
        for stage in KANBAN_STAGES:
            funnel[stage] = sum(1 for stgs in stages_by_app.values() if stage in stgs)

    submitted_cnt = funnel["submitted"]
    interview_cnt = funnel["interviewing"]
    offered_cnt = funnel["offered"]
    accepted_cnt = funnel["accepted"]

    billed_revenue = round(sum(i.total_amount for i in invoices), 2)
    collected_revenue = round(sum(i.paid_amount for i in invoices), 2)
    outstanding_payments = round(sum(i.remaining_balance for i in invoices), 2)
    total_commissions = round(sum(c.amount for c in commissions), 2)
    total_expenses = round(sum(e.amount for e in expenses_q.all()), 2)

    monthly_map: dict[str, dict[str, float]] = defaultdict(lambda: {"billed": 0.0, "collected": 0.0})
    for inv in invoices:
        dt = inv.issue_date or inv.created_at.date()
        month_key = dt.strftime("%Y-%m")
        monthly_map[month_key]["billed"] = round(monthly_map[month_key]["billed"] + inv.total_amount, 2)
        monthly_map[month_key]["collected"] = round(
            monthly_map[month_key]["collected"] + inv.paid_amount, 2
        )

    monthly_revenue = [
        {"month": month, **vals} for month, vals in sorted(monthly_map.items())
    ]

    return {
        "scope": scope,
        "kpis": {
            "active_clients": clients_q.count(),
            "open_vacancies": jobs_q.count(),
            "total_candidates": candidates_q.count(),
            "active_applications": active_apps,
            "successful_placements": len(placements),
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
