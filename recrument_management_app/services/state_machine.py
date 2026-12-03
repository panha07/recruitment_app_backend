"""Server-side status transition enforcement."""

from flask import abort

LEAD_TRANSITIONS: dict[str, set[str]] = {
    "new": {"assigned", "contacted", "lost"},
    "assigned": {"contacted", "qualified", "lost"},
    "contacted": {"qualified", "proposal_sent", "lost"},
    "qualified": {"proposal_sent", "negotiating", "lost"},
    "proposal_sent": {"negotiating", "won", "lost"},
    "negotiating": {"proposal_sent", "won", "lost"},
    "won": set(),
    "lost": {"contacted"},
}

CLIENT_TRANSITIONS: dict[str, set[str]] = {
    "draft": {"active", "inactive"},
    "active": {"inactive", "suspended"},
    "inactive": {"active"},
    "suspended": {"active", "inactive"},
}

AGREEMENT_TRANSITIONS: dict[str, set[str]] = {
    "draft": {"pending_approval", "terminated"},
    "pending_approval": {"active", "draft", "terminated"},
    "active": {"expired", "terminated"},
    "expired": set(),
    "terminated": set(),
}

FEE_TYPES = {"fixed", "monthly_pct", "annual_pct", "retainer", "custom"}
JOB_GENDERS = {"male", "female", "both"}
PROPOSAL_STATUSES = {"draft", "sent", "negotiating", "accepted", "rejected"}
LEAD_ACTIVITY_TYPES = {"call", "email", "meeting", "note", "follow_up"}

JOB_TRANSITIONS: dict[str, set[str]] = {
    "draft": {"pending_approval", "offline", "cancelled"},
    "pending_approval": {"open", "draft", "offline", "cancelled"},
    "open": {"in_progress", "on_hold", "offline", "closed", "cancelled", "expired"},
    "in_progress": {"partially_filled", "filled", "on_hold", "offline", "closed", "cancelled", "expired"},
    "partially_filled": {"filled", "on_hold", "offline", "closed", "cancelled"},
    "filled": {"closed"},
    "on_hold": {"open", "in_progress", "partially_filled", "offline", "closed", "cancelled"},
    "offline": {"open", "draft", "in_progress", "partially_filled", "on_hold", "closed", "cancelled"},
    "closed": set(),
    "cancelled": set(),
    "expired": set(),
}

CANDIDATE_STATUSES = {"active", "unavailable", "archived"}

APPLICATION_TRANSITIONS: dict[str, set[str]] = {
    "applied": {"screening", "shortlisted", "rejected", "withdrawn"},
    "screening": {"shortlisted", "rejected", "withdrawn"},
    "shortlisted": {"submitted", "rejected", "withdrawn"},
    "submitted": {"interviewing", "offered", "rejected", "withdrawn"},
    "interviewing": {"offered", "rejected", "withdrawn"},
    "offered": {"accepted", "offer_declined", "withdrawn", "rejected"},
    "accepted": {"placed", "no_show", "withdrawn"},
    "placed": set(),
    "rejected": set(),
    "withdrawn": set(),
    "offer_declined": set(),
    "no_show": set(),
}

APPLICATION_OUTCOME_STAGES = {"rejected", "withdrawn", "offer_declined", "no_show"}
KANBAN_STAGES = (
    "applied",
    "screening",
    "shortlisted",
    "submitted",
    "interviewing",
    "offered",
    "accepted",
    "placed",
)

INTERVIEW_ROUNDS = {"hr", "technical", "management", "final"}
INTERVIEW_TYPES = {"online", "phone", "onsite"}
INTERVIEW_RESULTS = {"pending", "passed", "failed", "no_show"}
INTERVIEW_TRANSITIONS: dict[str, set[str]] = {
    "pending": {"scheduled", "cancelled"},
    "scheduled": {"completed", "rescheduled", "cancelled", "no_show"},
    "rescheduled": {"scheduled", "completed", "cancelled", "no_show"},
    "completed": set(),
    "cancelled": set(),
    "no_show": set(),
}

OFFER_TRANSITIONS: dict[str, set[str]] = {
    "draft": {"sent", "expired"},
    "sent": {"negotiating", "accepted", "declined", "expired"},
    "negotiating": {"sent", "accepted", "declined", "expired"},
    "accepted": set(),
    "declined": set(),
    "expired": set(),
}

PLACEMENT_TRANSITIONS: dict[str, set[str]] = {
    "joined": {"completed", "terminated", "cancelled"},
    "terminated": set(),
    "completed": set(),
    "cancelled": set(),
}

GUARANTEE_TRANSITIONS: dict[str, set[str]] = {
    "pending": {"active", "claimed"},
    "active": {"completed", "claimed"},
    "completed": set(),
    "claimed": set(),
}

CLAIM_TYPES = {"replacement", "refund", "credit"}
GUARANTEE_CLAIM_TRANSITIONS: dict[str, set[str]] = {
    "submitted": {"under_review", "approved", "rejected"},
    "under_review": {"approved", "rejected"},
    "approved": {"resolved"},
    "rejected": set(),
    "resolved": set(),
}

INVOICE_TRANSITIONS: dict[str, set[str]] = {
    "draft": {"issued", "void"},
    "issued": {"partially_paid", "paid", "void"},
    "partially_paid": {"paid", "void"},
    "paid": set(),
    "void": set(),
}

PAYMENT_METHODS = {"bank_transfer", "cash", "check", "card"}
COMMISSION_TRIGGERS = {"joined", "paid", "guarantee_completed"}
COMMISSION_TRANSITIONS: dict[str, set[str]] = {
    "pending": {"approved", "cancelled"},
    "approved": {"payable", "cancelled"},
    "payable": {"paid", "cancelled"},
    "paid": set(),
    "cancelled": set(),
}

TASK_PRIORITIES = {"low", "medium", "high", "urgent"}
TASK_TRANSITIONS: dict[str, set[str]] = {
    "to_do": {"in_progress", "completed", "cancelled"},
    "in_progress": {"completed", "cancelled", "to_do"},
    "completed": set(),
    "cancelled": set(),
}


def validate_transition(
    transitions: dict[str, set[str]],
    current_status: str,
    target_status: str,
    entity_name: str,
) -> None:
    """Abort 400 if moving from current_status to target_status is not permitted."""
    if target_status == current_status:
        return
    allowed = transitions.get(current_status, set())
    if target_status not in allowed:
        abort(
            400,
            description=(
                f"Invalid {entity_name} status transition: "
                f"'{current_status}' -> '{target_status}'."
            ),
        )
