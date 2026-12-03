"""Administration endpoints: organization, branches, departments, teams, users, roles, master data, audit logs."""

from flask import Blueprint, abort, g, jsonify, request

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
from recrument_management_app.routes.helpers import get_json_object, require_fields
from recrument_management_app.security.rbac import require_auth, require_permission
from recrument_management_app.services.audit import record_audit_log
from recrument_management_app.services.soft_delete import apply_deleted_filter

admin_bp = Blueprint("admin", __name__)


def _apply_model_updates(instance, payload: dict, allowed_fields: set[str]) -> dict:
    """Update allowed attributes on a model and return before/after dicts."""
    before = {field: getattr(instance, field) for field in allowed_fields if field in payload}
    for field in allowed_fields:
        if field in payload:
            setattr(instance, field, payload[field])
    after = {field: getattr(instance, field) for field in allowed_fields if field in payload}
    return {"before": before, "after": after}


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

    payload = get_json_object()
    allowed = {"name", "currency", "default_tax_rate", "settings_json"}
    if "settings" in payload and "settings_json" not in payload:
        payload["settings_json"] = payload["settings"]

    diff = _apply_model_updates(org, payload, allowed)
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
    payload = get_json_object()
    require_fields(payload, ("name", "code"))
    org_id = payload.get("organization_id") or Organization.query.first().id

    if Branch.query.filter_by(organization_id=org_id, code=payload["code"]).first():
        abort(409, description="Branch code already exists.")

    branch = Branch(
        organization_id=org_id,
        name=payload["name"],
        code=payload["code"],
        location=payload.get("location", ""),
        is_active=bool(payload.get("is_active", True)),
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

    payload = get_json_object()
    diff = _apply_model_updates(branch, payload, {"name", "location", "is_active"})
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
    payload = get_json_object()
    require_fields(payload, ("name", "code"))
    org_id = payload.get("organization_id") or Organization.query.first().id

    if Department.query.filter_by(organization_id=org_id, code=payload["code"]).first():
        abort(409, description="Department code already exists.")

    dept = Department(
        organization_id=org_id,
        name=payload["name"],
        code=payload["code"],
        is_active=bool(payload.get("is_active", True)),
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

    payload = get_json_object()
    require_fields(payload, ("name",))
    org_id = payload.get("organization_id") or Organization.query.first().id

    team = Team(
        organization_id=org_id,
        branch_id=payload.get("branch_id"),
        name=payload["name"],
        manager_id=payload.get("manager_id"),
        is_active=bool(payload.get("is_active", True)),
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
    payload = get_json_object()
    require_fields(payload, ("email", "password", "full_name", "role_id"))

    email = str(payload["email"]).strip().lower()
    if User.query.filter_by(email=email).first():
        abort(409, description="Email is already registered.")

    role = db.session.get(Role, payload["role_id"])
    if role is None:
        abort(400, description="Invalid role_id.")

    target_team_id = payload.get("team_id")
    if g.permission_scope == "team":
        if role.name == "admin":
            abort(403, description="Team managers cannot create admin users.")
        if target_team_id is not None and target_team_id != g.current_user.team_id:
            abort(403, description="Team managers can only create users in their own team.")
        target_team_id = g.current_user.team_id

    org_id = payload.get("organization_id") or g.current_user.organization_id
    user = User(
        organization_id=org_id,
        branch_id=payload.get("branch_id", g.current_user.branch_id),
        department_id=payload.get("department_id"),
        team_id=target_team_id,
        role_id=role.id,
        email=email,
        full_name=payload["full_name"],
        portal_type=payload.get("portal_type", "staff"),
        client_id=payload.get("client_id"),
        candidate_id=payload.get("candidate_id"),
        is_active=bool(payload.get("is_active", True)),
    )
    user.set_password(str(payload["password"]))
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

    payload = get_json_object()
    if g.permission_scope == "team":
        if "role_id" in payload:
            new_role = db.session.get(Role, payload["role_id"])
            if new_role is None:
                abort(400, description="Invalid role_id.")
            if new_role.name == "admin":
                abort(403, description="Team managers cannot assign admin role.")
        if "team_id" in payload and payload["team_id"] != g.current_user.team_id:
            abort(403, description="Team managers cannot reassign users to another team.")

    allowed = {"full_name", "branch_id", "department_id", "team_id", "role_id", "is_active"}
    diff = _apply_model_updates(target, payload, allowed)
    if "password" in payload and payload["password"]:
        target.set_password(str(payload["password"]))
        diff["after"]["password"] = "***updated***"

    if not diff["after"]:
        abort(400, description="No valid fields provided for update.")

    record_audit_log("user", "update", target.id, diff["before"], diff["after"])
    db.session.commit()
    return jsonify(target.to_dict()), 200


# --- Roles & Permissions ---


@admin_bp.get("/roles")
@require_permission("settings", "view")
def list_roles():
    roles = Role.query.order_by(Role.id).all()
    return jsonify({"items": [r.to_dict(include_permissions=True) for r in roles]}), 200


@admin_bp.put("/roles/<int:role_id>/permissions")
@require_permission("settings", "full")
def set_role_permissions(role_id: int):
    role = db.session.get(Role, role_id)
    if role is None:
        abort(404, description="Role not found.")

    payload = get_json_object()
    items = payload.get("permissions")
    if not isinstance(items, list):
        abort(400, description="'permissions' must be a list of {resource, action, scope} objects.")

    before = role.to_dict(include_permissions=True)["permissions"]
    RolePermission.query.filter_by(role_id=role.id).delete()

    for entry in items:
        if not isinstance(entry, dict) or not {"resource", "action", "scope"}.issubset(entry):
            abort(400, description="Each permission must include resource, action, and scope.")
        perm = Permission.query.filter_by(
            resource=entry["resource"], action=entry["action"]
        ).first()
        if perm is None:
            perm = Permission(resource=entry["resource"], action=entry["action"])
            db.session.add(perm)
            db.session.flush()
        db.session.add(RolePermission(role_id=role.id, permission_id=perm.id, scope=entry["scope"]))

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
    payload = get_json_object()
    require_fields(payload, ("category", "code", "label"))

    if MasterData.query.filter_by(category=payload["category"], code=payload["code"]).first():
        abort(409, description="Master data code already exists in this category.")

    item = MasterData(
        category=payload["category"],
        code=payload["code"],
        label=payload["label"],
        is_active=bool(payload.get("is_active", True)),
    )
    db.session.add(item)
    db.session.flush()
    record_audit_log("master_data", "create", item.id, None, item.to_dict())
    db.session.commit()
    return jsonify(item.to_dict()), 201


@admin_bp.patch("/master-data/<int:item_id>")
@require_permission("settings", "full")
def update_master_data(item_id: int):
    item = db.session.get(MasterData, item_id)
    if item is None or item.is_deleted:
        abort(404, description="Master data item not found.")

    payload = get_json_object()
    diff = _apply_model_updates(item, payload, {"label", "is_active"})
    if not diff["after"]:
        abort(400, description="No valid fields provided for update.")

    record_audit_log("master_data", "update", item.id, diff["before"], diff["after"])
    db.session.commit()
    return jsonify(item.to_dict()), 200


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
