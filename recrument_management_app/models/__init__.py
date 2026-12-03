"""SQLAlchemy model registry."""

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
    "AuditLog",
    "Branch",
    "Department",
    "MasterData",
    "Organization",
    "Permission",
    "Role",
    "RolePermission",
    "Team",
    "User",
]
