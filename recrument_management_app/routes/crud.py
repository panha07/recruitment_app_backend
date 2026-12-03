"""Reusable CRUD blueprint factory for starter in-memory API resources."""

from typing import Any

from flask import Blueprint, abort, current_app, jsonify

from recrument_management_app.routes.helpers import get_json_object, require_fields


def create_crud_blueprint(
    name: str,
    store_key: str,
    required_fields: tuple[str, ...],
    defaults: dict[str, Any],
) -> Blueprint:
    """Create a RESTful JSON CRUD blueprint backed by an app store."""
    bp = Blueprint(name, __name__)
    allowed_fields = set(required_fields) | set(defaults.keys())

    def get_store():
        return current_app.extensions["stores"][store_key]

    @bp.get("")
    def list_items():
        items = get_store().list_all()
        return jsonify({"items": items, "count": len(items)}), 200

    @bp.post("")
    def create_item():
        payload = get_json_object()
        require_fields(payload, required_fields)

        record = {**defaults}
        for key in allowed_fields:
            if key in payload:
                record[key] = payload[key]

        created = get_store().create(record)
        return jsonify(created), 201

    @bp.get("/<int:item_id>")
    def get_item(item_id: int):
        item = get_store().get(item_id)
        if item is None:
            abort(404, description=f"{name.rstrip('s').capitalize()} {item_id} not found.")
        return jsonify(item), 200

    @bp.patch("/<int:item_id>")
    def update_item(item_id: int):
        payload = get_json_object()
        updates = {k: v for k, v in payload.items() if k in allowed_fields}
        if not updates:
            abort(400, description="No valid fields provided for update.")

        empty_required = [
            field for field in required_fields if field in updates and updates[field] in (None, "")
        ]
        if empty_required:
            abort(
                400,
                description=f"Required field(s) cannot be empty: {', '.join(empty_required)}.",
            )

        updated = get_store().update(item_id, updates)
        if updated is None:
            abort(404, description=f"{name.rstrip('s').capitalize()} {item_id} not found.")
        return jsonify(updated), 200

    @bp.delete("/<int:item_id>")
    def delete_item(item_id: int):
        deleted = get_store().delete(item_id)
        if not deleted:
            abort(404, description=f"{name.rstrip('s').capitalize()} {item_id} not found.")
        return "", 204

    return bp
