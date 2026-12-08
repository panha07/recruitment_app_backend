"""SQLAlchemy model registry."""

from recrument_management_app.models.blog import BlogPost
from recrument_management_app.models.crm import (
    Agreement,
    Client,
    ClientContact,
    Lead,
    LeadActivity,
    Proposal,
)
from recrument_management_app.models.finance import (
    Commission,
    CommissionRule,
    CreditNote,
    Expense,
    Guarantee,
    GuaranteeClaim,
    Invoice,
    InvoiceItem,
    Payment,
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
from recrument_management_app.models.operations import (
    DomainEvent,
    Notification,
    Task,
)
from recrument_management_app.models.recruitment import (
    Application,
    ApplicationHistory,
    Candidate,
    CandidateDocument,
    Job,
    JobAssignment,
    Location,
)
from recrument_management_app.models.selection import (
    Interview,
    InterviewFeedback,
    Offer,
    Placement,
)
from recrument_management_app.models.telegram import (
    TelegramChannel,
    TelegramDelivery,
)

__all__ = [
    "BlogPost",
    "Agreement",
    "Application",
    "ApplicationHistory",
    "AuditLog",
    "Branch",
    "Candidate",
    "CandidateDocument",
    "Client",
    "ClientContact",
    "Commission",
    "CommissionRule",
    "CreditNote",
    "Department",
    "DomainEvent",
    "Expense",
    "Guarantee",
    "GuaranteeClaim",
    "Interview",
    "InterviewFeedback",
    "Invoice",
    "InvoiceItem",
    "Job",
    "JobAssignment",
    "Lead",
    "LeadActivity",
    "Location",
    "MasterData",
    "Notification",
    "Offer",
    "Organization",
    "Payment",
    "Permission",
    "Placement",
    "Proposal",
    "Role",
    "RolePermission",
    "Task",
    "Team",
    "TelegramChannel",
    "TelegramDelivery",
    "User",
]
