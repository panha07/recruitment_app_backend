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

__all__ = [
    "Agreement",
    "AuditLog",
    "Branch",
    "Client",
    "ClientContact",
    "Department",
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
