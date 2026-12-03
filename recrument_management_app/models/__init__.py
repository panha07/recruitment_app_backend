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
    "Job",
    "JobAssignment",
    "Lead",
    "LeadActivity",
    "MasterData",
    "Organization",
    "Permission",
    "Proposal",
    "Role",
    "RolePermission",
    "Team",
    "User",
]
