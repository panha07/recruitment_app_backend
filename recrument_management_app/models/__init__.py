"""SQLAlchemy model registry."""

from recrument_management_app.models.crm import (
    Agreement,
    Client,
    ClientContact,
    Lead,
    LeadActivity,
    Proposal,
)
from recrument_management_app.models.foundation import (
    AuditLog,
    Branch,
    Department,
    MasterData,
    Organization,
    Permission,
    Role,
    RolePermission,
    Team,
    User,
)
from recrument_management_app.models.recruitment import (
    Application,
    ApplicationHistory,
    Candidate,
    CandidateDocument,
    Job,
    JobAssignment,
)
from recrument_management_app.models.selection import (
    Interview,
    InterviewFeedback,
    Offer,
    Placement,
)

__all__ = [
    "Agreement",
    "Application",
    "ApplicationHistory",
    "AuditLog",
    "Branch",
    "Candidate",
    "CandidateDocument",
    "Client",
    "ClientContact",
    "Department",
    "Interview",
    "InterviewFeedback",
    "Job",
    "JobAssignment",
    "Lead",
    "LeadActivity",
    "MasterData",
    "Offer",
    "Organization",
    "Permission",
    "Placement",
    "Proposal",
    "Role",
    "RolePermission",
    "Team",
    "User",
]
