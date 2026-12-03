"""Shared route request parsing and validation helpers."""

from typing import Any

from flask import abort, request


def get_json_object() -> dict[str, Any]:
    """Parse and validate that the request body is a JSON object."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        abort(400, description="Request body must be a JSON object.")
    return payload


def require_fields(payload: dict[str, Any], fields: tuple[str, ...]) -> None:
    """Abort with 400 if any required field is missing or blank."""
    missing = [f for f in fields if f not in payload or payload[f] in (None, "")]
    if missing:
        abort(400, description=f"Missing required field(s): {', '.join(missing)}.")
