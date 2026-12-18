"""Administration endpoints: organization, branches, departments, teams, users, roles, master data, audit logs."""

from flask import Blueprint, abort, g, jsonify, request

from recrument_management_app.dtos.auth_admin import (
    BranchCreateDTO,
    BranchUpdateDTO,
    DepartmentCreateDTO,
    MasterDataCreateDTO,
    MasterDataUpdateDTO,
    OrganizationUpdateDTO,
    RoleCreateDTO,
    RolePermissionsUpdateDTO,
    RoleUpdateDTO,
    TeamCreateDTO,
    UserCreateDTO,
    UserUpdateDTO,
)
from recrument_management_app.dtos.base import apply_dto_updates
from recrument_management_app.extensions import db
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
from recrument_management_app.security.rbac import (
    ACTION_IMPLICATIONS,
    SCOPE_RANK,
    require_auth,
    require_permission,
)
from recrument_management_app.services.audit import record_audit_log
from recrument_management_app.services.soft_delete import apply_deleted_filter
from recrument_management_app.services.telegram_service import ensure_telegram_topic_for_category

admin_bp = Blueprint("admin", __name__)


# --- Organization ---


@admin_bp.get("/organizations")
@require_permission("settings", "view")
def list_organizations():
    orgs = Organization.query.order_by(Organization.id).all()
    return jsonify({"items": [o.to_dict() for o in orgs]}), 200


@admin_bp.patch("/organizations/<int:org_id>")
@require_permission("settings", "full")
def update_organization(org_id: int):
    org = db.session.get(Organization, org_id)
    if org is None:
        abort(404, description="Organization not found.")

    dto = OrganizationUpdateDTO.from_request()
    diff = apply_dto_updates(org, dto, {"name", "currency", "default_tax_rate", "settings_json"})
    if not diff["after"]:
        abort(400, description="No valid fields provided for update.")

    record_audit_log("organization", "update", org.id, diff["before"], diff["after"])
    db.session.commit()
    return jsonify(org.to_dict()), 200


# --- Branches ---


@admin_bp.get("/branches")
@require_permission("settings", "view")
def list_branches():
    branches = apply_deleted_filter(Branch.query, Branch).order_by(Branch.id).all()
    return jsonify({"items": [b.to_dict() for b in branches]}), 200


@admin_bp.post("/branches")
@require_permission("settings", "full")
def create_branch():
    dto = BranchCreateDTO.from_request()
    org_id = dto.organization_id or Organization.query.first().id

    if Branch.query.filter_by(organization_id=org_id, code=dto.code).first():
        abort(409, description="Branch code already exists.")

    branch = Branch(
        organization_id=org_id,
        name=dto.name,
        code=dto.code,
        location=dto.location,
        is_active=dto.is_active,
    )
    db.session.add(branch)
    db.session.flush()
    record_audit_log("branch", "create", branch.id, None, branch.to_dict())
    db.session.commit()
    return jsonify(branch.to_dict()), 201


@admin_bp.patch("/branches/<int:branch_id>")
@require_permission("settings", "full")
def update_branch(branch_id: int):
    branch = db.session.get(Branch, branch_id)
    if branch is None or branch.is_deleted:
        abort(404, description="Branch not found.")

    dto = BranchUpdateDTO.from_request()
    diff = apply_dto_updates(branch, dto, {"name", "location", "is_active"})
    if not diff["after"]:
        abort(400, description="No valid fields provided for update.")

    record_audit_log("branch", "update", branch.id, diff["before"], diff["after"])
    db.session.commit()
    return jsonify(branch.to_dict()), 200


# --- Departments ---


@admin_bp.get("/departments")
@require_permission("settings", "view")
def list_departments():
    depts = apply_deleted_filter(Department.query, Department).order_by(Department.id).all()
    return jsonify({"items": [d.to_dict() for d in depts]}), 200


@admin_bp.post("/departments")
@require_permission("settings", "full")
def create_department():
    dto = DepartmentCreateDTO.from_request()
    org_id = dto.organization_id or Organization.query.first().id

    if Department.query.filter_by(organization_id=org_id, code=dto.code).first():
        abort(409, description="Department code already exists.")

    dept = Department(
        organization_id=org_id,
        name=dto.name,
        code=dto.code,
        is_active=dto.is_active,
    )
    db.session.add(dept)
    db.session.flush()
    record_audit_log("department", "create", dept.id, None, dept.to_dict())
    db.session.commit()
    return jsonify(dept.to_dict()), 201


# --- Teams ---


@admin_bp.get("/teams")
@require_permission("staff", "view")
def list_teams():
    query = apply_deleted_filter(Team.query, Team)
    if g.permission_scope == "team":
        query = query.filter_by(id=g.current_user.team_id)
    elif g.permission_scope == "branch":
        query = query.filter_by(branch_id=g.current_user.branch_id)
    teams = query.order_by(Team.id).all()
    return jsonify({"items": [t.to_dict() for t in teams]}), 200


@admin_bp.post("/teams")
@require_permission("staff", "manage")
def create_team():
    if g.permission_scope != "all":
        abort(403, description="Only organization-wide admins can create teams.")

    dto = TeamCreateDTO.from_request()
    org_id = dto.organization_id or Organization.query.first().id

    team = Team(
        organization_id=org_id,
        branch_id=dto.branch_id,
        name=dto.name,
        manager_id=dto.manager_id,
        is_active=dto.is_active,
    )
    db.session.add(team)
    db.session.flush()
    record_audit_log("team", "create", team.id, None, team.to_dict())
    db.session.commit()
    return jsonify(team.to_dict()), 201


# --- Users (Staff Management with Team Scope Enforcement) ---


def _can_access_user(actor: User, target: User, scope: str) -> bool:
    if scope == "all":
        return True
    if scope == "branch":
        return target.branch_id == actor.branch_id
    if scope == "team":
        return target.team_id == actor.team_id
    return target.id == actor.id


@admin_bp.get("/users")
@require_permission("staff", "view")
def list_users():
    query = apply_deleted_filter(User.query, User)
    if g.permission_scope == "team":
        query = query.filter_by(team_id=g.current_user.team_id)
    elif g.permission_scope == "branch":
        query = query.filter_by(branch_id=g.current_user.branch_id)
    elif g.permission_scope == "own":
        query = query.filter_by(id=g.current_user.id)

    users = query.order_by(User.id).all()
    return jsonify({"items": [u.to_dict() for u in users]}), 200


@admin_bp.get("/users/<int:user_id>")
@require_permission("staff", "view")
def get_user(user_id: int):
    target = db.session.get(User, user_id)
    if target is None or target.is_deleted:
        abort(404, description="User not found.")
    if not _can_access_user(g.current_user, target, g.permission_scope):
        abort(403, description="Access outside your record scope.")
    return jsonify(target.to_dict()), 200


@admin_bp.post("/users")
@require_permission("staff", "manage")
def create_user():
    dto = UserCreateDTO.from_request()
    if User.query.filter_by(email=dto.email).first():
        abort(409, description="Email is already registered.")

    role = db.session.get(Role, dto.role_id)
    if role is None:
        abort(400, description="Invalid role_id.")

    target_team_id = dto.team_id
    if g.permission_scope == "team":
        if role.name == "admin":
            abort(403, description="Team managers cannot create admin users.")
        if target_team_id is not None and target_team_id != g.current_user.team_id:
            abort(403, description="Team managers can only create users in their own team.")
        target_team_id = g.current_user.team_id

    user = User(
        organization_id=dto.organization_id or g.current_user.organization_id,
        branch_id=dto.branch_id if dto.has_field("branch_id") else g.current_user.branch_id,
        department_id=dto.department_id,
        team_id=target_team_id,
        role_id=role.id,
        email=dto.email,
        full_name=dto.full_name,
        portal_type=dto.portal_type,
        client_id=dto.client_id,
        candidate_id=dto.candidate_id,
        is_active=dto.is_active,
    )
    user.set_password(dto.password)
    db.session.add(user)
    db.session.flush()

    record_audit_log("user", "create", user.id, None, user.to_dict())
    db.session.commit()
    return jsonify(user.to_dict()), 201


@admin_bp.patch("/users/<int:user_id>")
@require_permission("staff", "manage")
def update_user(user_id: int):
    target = db.session.get(User, user_id)
    if target is None or target.is_deleted:
        abort(404, description="User not found.")
    if not _can_access_user(g.current_user, target, g.permission_scope):
        abort(403, description="Cannot modify user outside your record scope.")

    dto = UserUpdateDTO.from_request()
    if g.permission_scope == "team":
        if dto.has_field("role_id"):
            new_role = db.session.get(Role, dto.role_id)
            if new_role is None:
                abort(400, description="Invalid role_id.")
            if new_role.name == "admin":
                abort(403, description="Team managers cannot assign admin role.")
        if dto.has_field("team_id") and dto.team_id != g.current_user.team_id:
            abort(403, description="Team managers cannot reassign users to another team.")

    diff = apply_dto_updates(
        target, dto, {"full_name", "branch_id", "department_id", "team_id", "role_id", "is_active"}
    )
    if dto.has_field("password") and dto.password:
        target.set_password(dto.password)
        diff["after"]["password"] = "***updated***"

    if not diff["after"]:
        abort(400, description="No valid fields provided for update.")

    record_audit_log("user", "update", target.id, diff["before"], diff["after"])
    db.session.commit()
    return jsonify(target.to_dict()), 200


# --- Roles & Permissions ---


def _normalize_role_name(raw_name: str) -> str:
    slug = "_".join(raw_name.strip().lower().replace("-", " ").split())
    if not slug or not all(ch.isalnum() or ch == "_" for ch in slug):
        abort(400, description="Role name may only contain letters, numbers, spaces, hyphens, or underscores.")
    return slug[:50]


def _apply_role_permission_entries(role: Role, entries: list[dict]) -> None:
    RolePermission.query.filter_by(role_id=role.id).delete()
    seen_pairs: set[tuple[str, str]] = set()
    for entry in entries:
        if not isinstance(entry, dict) or not {"resource", "action", "scope"}.issubset(entry):
            abort(400, description="Each permission must include resource, action, and scope.")
        resource = str(entry["resource"]).strip().lower()
        action = str(entry["action"]).strip().lower()
        scope = str(entry["scope"]).strip().lower()
        if not resource:
            abort(400, description="Permission resource cannot be empty.")
        if action not in ACTION_IMPLICATIONS:
            abort(400, description=f"Unsupported permission action '{action}'.")
        if scope not in SCOPE_RANK:
            abort(400, description=f"Unsupported permission scope '{scope}'.")
        if (resource, action) in seen_pairs:
            continue
        seen_pairs.add((resource, action))
        perm = Permission.query.filter_by(resource=resource, action=action).first()
        if perm is None:
            perm = Permission(resource=resource, action=action)
            db.session.add(perm)
            db.session.flush()
        db.session.add(RolePermission(role_id=role.id, permission_id=perm.id, scope=scope))


@admin_bp.get("/roles")
@require_permission("settings", "view")
def list_roles():
    roles = Role.query.order_by(Role.id).all()
    return jsonify({"items": [r.to_dict(include_permissions=True) for r in roles]}), 200


@admin_bp.post("/roles")
@require_permission("settings", "full")
def create_role():
    dto = RoleCreateDTO.from_request()
    role_name = _normalize_role_name(dto.name)
    if Role.query.filter_by(name=role_name).first():
        abort(409, description=f"Role '{role_name}' already exists.")

    role = Role(name=role_name, description=dto.description, is_system=False)
    db.session.add(role)
    db.session.flush()
    if dto.permissions:
        _apply_role_permission_entries(role, dto.permissions)
        db.session.flush()

    created_dict = role.to_dict(include_permissions=True)
    record_audit_log("role", "create", role.id, None, created_dict)
    db.session.commit()
    return jsonify(created_dict), 201


@admin_bp.patch("/roles/<int:role_id>")
@require_permission("settings", "full")
def update_role(role_id: int):
    role = db.session.get(Role, role_id)
    if role is None:
        abort(404, description="Role not found.")

    dto = RoleUpdateDTO.from_request()
    before = role.to_dict()
    changed = False
    if dto.has_field("name") and dto.name is not None:
        next_name = _normalize_role_name(dto.name)
        if next_name != role.name:
            if role.is_system:
                abort(400, description="Cannot rename a built-in system role.")
            if Role.query.filter(Role.name == next_name, Role.id != role.id).first():
                abort(409, description=f"Role '{next_name}' already exists.")
            role.name = next_name
            changed = True
    if dto.has_field("description") and dto.description is not None:
        if dto.description != role.description:
            role.description = dto.description
            changed = True

    if not changed:
        abort(400, description="No changes provided for role update.")

    after = role.to_dict(include_permissions=True)
    record_audit_log("role", "update", role.id, before, after)
    db.session.commit()
    return jsonify(after), 200


@admin_bp.delete("/roles/<int:role_id>")
@require_permission("settings", "full")
def delete_role(role_id: int):
    role = db.session.get(Role, role_id)
    if role is None:
        abort(404, description="Role not found.")
    if role.is_system:
        abort(400, description="Built-in system roles cannot be deleted.")
    if User.query.filter_by(role_id=role.id).count() > 0:
        abort(409, description="Reassign users on this role before deleting it.")

    snapshot = role.to_dict(include_permissions=True)
    db.session.delete(role)
    record_audit_log("role", "delete", role_id, snapshot, None)
    db.session.commit()
    return jsonify({"deleted": True, "id": role_id}), 200


@admin_bp.put("/roles/<int:role_id>/permissions")
@require_permission("settings", "full")
def set_role_permissions(role_id: int):
    role = db.session.get(Role, role_id)
    if role is None:
        abort(404, description="Role not found.")

    dto = RolePermissionsUpdateDTO.from_request()
    before = role.to_dict(include_permissions=True)["permissions"]
    _apply_role_permission_entries(role, dto.permissions)

    db.session.flush()
    after = role.to_dict(include_permissions=True)["permissions"]
    record_audit_log("role", "update_permissions", role.id, {"permissions": before}, {"permissions": after})
    db.session.commit()
    return jsonify(role.to_dict(include_permissions=True)), 200


# --- Master Data ---


@admin_bp.get("/master-data")
@require_auth
def list_master_data():
    category = request.args.get("category")
    query = apply_deleted_filter(MasterData.query, MasterData)
    if category:
        query = query.filter_by(category=category)
    items = query.order_by(MasterData.category, MasterData.code).all()
    return jsonify({"items": [m.to_dict() for m in items]}), 200


@admin_bp.post("/master-data")
@require_permission("settings", "full")
def create_master_data():
    dto = MasterDataCreateDTO.from_request()
    if MasterData.query.filter_by(category=dto.category, code=dto.code).first():
        abort(409, description="Master data code already exists in this category.")

    item = MasterData(
        category=dto.category,
        code=dto.code,
        label=dto.label,
        is_active=dto.is_active,
    )
    db.session.add(item)
    db.session.flush()
    record_audit_log("master_data", "create", item.id, None, item.to_dict())

    telegram_topic = None
    raw_body = request.get_json(silent=True) or {}
    if (
        dto.category == "job_department"
        and dto.is_active
        and raw_body.get("auto_create_telegram_topic", True) is not False
    ):
        telegram_topic = ensure_telegram_topic_for_category(dto.label)

    db.session.commit()
    payload = item.to_dict()
    if telegram_topic is not None:
        payload["telegram_topic"] = telegram_topic
    return jsonify(payload), 201


@admin_bp.patch("/master-data/<int:item_id>")
@require_permission("settings", "full")
def update_master_data(item_id: int):
    item = db.session.get(MasterData, item_id)
    if item is None or item.is_deleted:
        abort(404, description="Master data item not found.")

    dto = MasterDataUpdateDTO.from_request()
    diff = apply_dto_updates(item, dto, {"label", "is_active"})
    if not diff["after"]:
        abort(400, description="No valid fields provided for update.")

    record_audit_log("master_data", "update", item.id, diff["before"], diff["after"])
    telegram_topic = None
    raw_body = request.get_json(silent=True) or {}
    if (
        item.category == "job_department"
        and item.is_active
        and raw_body.get("auto_create_telegram_topic", True) is not False
    ):
        telegram_topic = ensure_telegram_topic_for_category(item.label)

    db.session.commit()
    payload = item.to_dict()
    if telegram_topic is not None:
        payload["telegram_topic"] = telegram_topic
    return jsonify(payload), 200


# --- Audit Logs ---


@admin_bp.get("/audit-logs")
@require_permission("settings", "view")
def list_audit_logs():
    entity_type = request.args.get("entity_type")
    query = AuditLog.query
    if entity_type:
        query = query.filter_by(entity_type=entity_type)
    logs = query.order_by(AuditLog.id.desc()).limit(100).all()
    return jsonify({"items": [log.to_dict() for log in logs]}), 200
