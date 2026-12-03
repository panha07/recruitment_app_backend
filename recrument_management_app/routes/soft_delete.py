"""Unified soft-delete, restore, and view-deleted endpoints across core resources."""

from flask import Blueprint, abort, g, jsonify, request

from recrument_management_app.extensions import db
from recrument_management_app.security.rbac import (
    load_authenticated_user,
    require_permission,
    resolve_user_scope,
)
from recrument_management_app.services.soft_delete import (
    SOFT_DELETE_SPECS,
    SoftDeleteSpec,
    perform_restore,
    perform_soft_delete,
    serialize_soft_deletable,
)

soft_delete_bp = Blueprint("soft_delete", __name__)


def _authorize_spec(spec: SoftDeleteSpec, action: str) -> str:
    user = load_authenticated_user()
    if user.portal_type != "staff":
        abort(403, description="Staff account required.")
    if spec.permission_resource is None:
        g.permission_scope = "all"
        return "all"

    scope = resolve_user_scope(user, spec.permission_resource, action)
    # Allow managers/admins with 'approve' on jobs/agreements/offers to delete/restore if needed?
    if scope is None and action != spec.view_action and spec.permission_resource in ("jobs", "offers", "agreements"):
        scope = resolve_user_scope(user, spec.permission_resource, "approve")
    if scope is None:
        abort(403, description=f"Permission denied for {spec.permission_resource}:{action}.")
    g.permission_scope = scope
    return scope


def _register_resource_routes(key: str, spec: SoftDeleteSpec) -> None:
    def list_deleted():
        scope = _authorize_spec(spec, spec.view_action)
        query = spec.model.query.filter(spec.model.deleted_at.is_not(None))
        if spec.scope_query:
            query = spec.scope_query(query, g.current_user, scope)
        items = query.order_by(spec.model.deleted_at.desc()).all()
        return jsonify({"items": [serialize_soft_deletable(item) for item in items]}), 200

    def soft_delete_item(**kwargs):
        item_id = kwargs[spec.id_param]
        scope = _authorize_spec(spec, spec.delete_action)
        result = perform_soft_delete(spec, item_id, g.current_user, scope)
        db.session.commit()
        return jsonify(result), 200

    def restore_item(**kwargs):
        item_id = kwargs[spec.id_param]
        scope = _authorize_spec(spec, spec.delete_action)
        result = perform_restore(spec, item_id, g.current_user, scope)
        db.session.commit()
        return jsonify(result), 200

    slug = key.replace("-", "_")
    soft_delete_bp.add_url_rule(
        f"/{spec.route_prefix}/deleted",
        endpoint=f"list_deleted_{slug}",
        view_func=list_deleted,
        methods=["GET"],
    )
    soft_delete_bp.add_url_rule(
        f"/{spec.route_prefix}/<int:{spec.id_param}>",
        endpoint=f"soft_delete_{slug}",
        view_func=soft_delete_item,
        methods=["DELETE"],
    )
    soft_delete_bp.add_url_rule(
        f"/{spec.route_prefix}/<int:{spec.id_param}>/restore",
        endpoint=f"restore_{slug}",
        view_func=restore_item,
        methods=["POST"],
    )


for _key, _spec in SOFT_DELETE_SPECS.items():
    _register_resource_routes(_key, _spec)


@soft_delete_bp.get("/trash")
@require_permission("settings", "view")
def list_all_deleted():
    """Admin overview of soft-deleted records across all or filtered entity types."""
    requested_type = request.args.get("entity_type")
    items = []
    for key, spec in SOFT_DELETE_SPECS.items():
        if requested_type and requested_type not in (key, spec.entity_type):
            continue
        deleted_rows = (
            spec.model.query.filter(spec.model.deleted_at.is_not(None))
            .order_by(spec.model.deleted_at.desc())
            .all()
        )
        for row in deleted_rows:
            items.append(
                {
                    "resource": key,
                    "entity_type": spec.entity_type,
                    "record": serialize_soft_deletable(row),
                }
            )
    items.sort(key=lambda x: x["record"]["deleted_at"] or "", reverse=True)
    return jsonify({"items": items, "count": len(items)}), 200
