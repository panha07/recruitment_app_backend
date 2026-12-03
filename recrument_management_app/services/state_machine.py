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
PROPOSAL_STATUSES = {"draft", "sent", "negotiating", "accepted", "rejected"}
LEAD_ACTIVITY_TYPES = {"call", "email", "meeting", "note", "follow_up"}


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
