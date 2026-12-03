"""Idempotent database seeding for roles, permissions, org structure, and master data."""

from recrument_management_app.extensions import db
from recrument_management_app.models.foundation import (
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

ALL_RESOURCES = (
    "settings",
    "staff",
    "leads",
    "clients",
    "agreements",
    "jobs",
    "candidates",
    "applications",
    "interviews",
    "offers",
    "placements",
    "invoices",
    "payments",
    "commissions",
    "reports",
)

# Section 21 Role & Permission Matrix: role -> list of (resource, action, scope)
DEFAULT_ROLE_MATRIX: dict[str, list[tuple[str, str, str]]] = {
    "admin": [(res, "full", "all") for res in ALL_RESOURCES],
    "manager": [
        ("staff", "manage", "team"),
        ("leads", "full", "all"),
        ("clients", "full", "all"),
        ("agreements", "approve", "all"),
        ("jobs", "approve", "all"),
        ("candidates", "full", "all"),
        ("applications", "full", "all"),
        ("interviews", "full", "all"),
        ("offers", "approve", "all"),
        ("placements", "full", "all"),
        ("invoices", "view", "all"),
        ("payments", "view", "all"),
        ("commissions", "approve", "all"),
        ("reports", "full", "all"),
    ],
    "sales": [
        ("leads", "manage", "assigned"),
        ("clients", "manage", "assigned"),
        ("agreements", "manage", "assigned"),
        ("jobs", "create", "assigned"),
        ("candidates", "limited", "assigned"),
        ("applications", "view", "assigned"),
        ("interviews", "view", "assigned"),
        ("offers", "limited", "assigned"),
        ("placements", "view", "assigned"),
        ("invoices", "view", "assigned"),
        ("payments", "limited", "assigned"),
        ("commissions", "view", "own"),
        ("reports", "view", "own"),
    ],
    "recruiter": [
        ("clients", "view", "all"),
        ("agreements", "limited", "all"),
        ("jobs", "manage", "assigned"),
        ("candidates", "manage", "all"),
        ("applications", "manage", "assigned"),
        ("interviews", "manage", "assigned"),
        ("offers", "manage", "assigned"),
        ("placements", "manage", "assigned"),
        ("commissions", "view", "own"),
        ("reports", "view", "own"),
    ],
    "finance": [
        ("clients", "view", "all"),
        ("agreements", "view", "all"),
        ("jobs", "view", "all"),
        ("placements", "view", "all"),
        ("invoices", "manage", "all"),
        ("payments", "manage", "all"),
        ("commissions", "manage", "all"),
        ("reports", "view", "all"),
    ],
    "client_portal": [],
    "candidate_portal": [],
}

DEFAULT_MASTER_DATA: list[tuple[str, str, str]] = [
    ("industry", "IT", "Information Technology"),
    ("industry", "FINANCE", "Banking & Finance"),
    ("lead_source", "LINKEDIN", "LinkedIn"),
    ("lead_source", "REFERRAL", "Employee Referral"),
    ("lead_source", "WEBSITE", "Company Website"),
    ("skill", "PYTHON", "Python"),
    ("skill", "JAVA", "Java"),
    ("location", "PHNOM_PENH", "Phnom Penh"),
    ("location", "REMOTE", "Remote"),
]


def _get_or_create_permission(resource: str, action: str) -> Permission:
    perm = Permission.query.filter_by(resource=resource, action=action).first()
    if perm is None:
        perm = Permission(resource=resource, action=action)
        db.session.add(perm)
        db.session.flush()
    return perm


def seed_defaults(
    admin_email: str = "admin@agency.local",
    admin_password: str = "Admin123!",
) -> dict[str, int]:
    """Seed baseline organization, roles, permissions, master data, and admin user."""
    for role_name, entries in DEFAULT_ROLE_MATRIX.items():
        role = Role.query.filter_by(name=role_name).first()
        if role is None:
            role = Role(
                name=role_name,
                description=f"System {role_name.replace('_', ' ')} role",
                is_system=True,
            )
            db.session.add(role)
            db.session.flush()

        for resource, action, scope in entries:
            perm = _get_or_create_permission(resource, action)
            existing_rp = RolePermission.query.filter_by(
                role_id=role.id, permission_id=perm.id
            ).first()
            if existing_rp is None:
                db.session.add(
                    RolePermission(role_id=role.id, permission_id=perm.id, scope=scope)
                )

    org = Organization.query.first()
    if org is None:
        org = Organization(name="Default Recruitment Agency", currency="USD", default_tax_rate=0.0)
        db.session.add(org)
        db.session.flush()

    branch = Branch.query.filter_by(organization_id=org.id, code="HQ").first()
    if branch is None:
        branch = Branch(organization_id=org.id, name="Headquarters", code="HQ", location="Phnom Penh")
        db.session.add(branch)
        db.session.flush()

    for code, name in (("SALES", "Sales"), ("REC", "Recruitment"), ("FIN", "Finance")):
        if Department.query.filter_by(organization_id=org.id, code=code).first() is None:
            db.session.add(Department(organization_id=org.id, code=code, name=name))

    team = Team.query.filter_by(organization_id=org.id, name="Recruitment Team A").first()
    if team is None:
        team = Team(organization_id=org.id, branch_id=branch.id, name="Recruitment Team A")
        db.session.add(team)
        db.session.flush()

    for category, code, label in DEFAULT_MASTER_DATA:
        if MasterData.query.filter_by(category=category, code=code).first() is None:
            db.session.add(MasterData(category=category, code=code, label=label))

    admin_role = Role.query.filter_by(name="admin").first()
    admin_user = User.query.filter_by(email=admin_email).first()
    if admin_user is None and admin_role is not None:
        admin_user = User(
            organization_id=org.id,
            branch_id=branch.id,
            team_id=team.id,
            role_id=admin_role.id,
            email=admin_email,
            full_name="System Administrator",
            portal_type="staff",
            is_active=True,
        )
        admin_user.set_password(admin_password)
        db.session.add(admin_user)
        db.session.flush()

    db.session.commit()
    return {"organization_id": org.id, "branch_id": branch.id, "team_id": team.id}
