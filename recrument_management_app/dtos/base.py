"""Base Data Transfer Object (DTO) validation, coercion, and serialization utilities."""

from dataclasses import MISSING, dataclass, field, fields
from datetime import date, datetime
import types
from typing import Any, Self, Union, get_args, get_origin

from flask import Response, abort, jsonify, make_response

from recrument_management_app.routes.helpers import get_json_object

UNSET = object()


def parse_iso_date(value: Any, field_name: str) -> date:
    """Parse an ISO YYYY-MM-DD date or abort 400."""
    if isinstance(value, date) and not isinstance(value, datetime):
        return value
    try:
        return date.fromisoformat(str(value))
    except (TypeError, ValueError):
        abort(400, description=f"Invalid ISO date for '{field_name}' (expected YYYY-MM-DD).")


def parse_iso_datetime(value: Any, field_name: str) -> datetime:
    """Parse an ISO 8601 datetime or abort 400."""
    if isinstance(value, datetime):
        return value
    try:
        return datetime.fromisoformat(str(value))
    except (TypeError, ValueError):
        abort(400, description=f"Invalid ISO datetime for '{field_name}'.")


def _unwrap_optional(annotation: Any) -> Any:
    origin = get_origin(annotation)
    if origin in (Union, types.UnionType):
        args = [a for a in get_args(annotation) if a is not type(None)]
        if len(args) == 1:
            return args[0]
    return annotation


def _coerce_value(name: str, raw: Any, target_type: Any, meta: dict[str, Any]) -> Any:
    if raw is None:
        return None
    target_type = _unwrap_optional(target_type)
    origin = get_origin(target_type) or target_type

    if origin is str:
        val = str(raw)
        if meta.get("strip"):
            val = val.strip()
        if meta.get("lower"):
            val = val.lower()
        if meta.get("non_empty") and not val:
            abort(400, description=f"Field '{name}' cannot be empty.")
    elif origin is int:
        if isinstance(raw, bool):
            abort(400, description=f"Field '{name}' must be an integer.")
        try:
            val = int(raw)
        except (TypeError, ValueError):
            abort(400, description=f"Field '{name}' must be an integer.")
    elif origin is float:
        if isinstance(raw, bool):
            abort(400, description=f"Field '{name}' must be a number.")
        try:
            val = float(raw)
        except (TypeError, ValueError):
            abort(400, description=f"Field '{name}' must be a number.")
    elif origin is bool:
        val = bool(raw)
    elif origin is date:
        val = parse_iso_date(raw, name)
    elif origin is datetime:
        val = parse_iso_datetime(raw, name)
    elif origin is list:
        if not isinstance(raw, list):
            abort(400, description=f"Field '{name}' must be a list.")
        val = raw
    elif origin is dict:
        if not isinstance(raw, dict):
            abort(400, description=f"Field '{name}' must be an object.")
        val = raw
    else:
        val = raw

    choices = meta.get("choices")
    if choices is not None and val not in choices:
        abort(400, description=f"Invalid {name} '{val}'. Allowed: {', '.join(sorted(map(str, choices)))}.")

    min_val = meta.get("min")
    if min_val is not None and val < min_val:
        abort(400, description=f"{name} must be >= {min_val}.")

    gt_val = meta.get("gt")
    if gt_val is not None and val <= gt_val:
        abort(400, description=f"{name} must be greater than {gt_val}.")

    return val


def dto_field(
    default: Any = MISSING,
    default_factory: Any = MISSING,
    *,
    required: bool = False,
    non_empty: bool = False,
    strip: bool = False,
    lower: bool = False,
    choices: set[Any] | tuple[Any, ...] | None = None,
    min_value: float | int | None = None,
    gt_value: float | int | None = None,
    alias: str | None = None,
):
    """Declare a validated DTO field with coercion and constraint metadata."""
    meta: dict[str, Any] = {
        "required": required,
        "non_empty": non_empty,
        "strip": strip,
        "lower": lower,
        "choices": choices,
        "min": min_value,
        "gt": gt_value,
        "alias": alias,
    }
    if default_factory is not MISSING:
        return field(default_factory=default_factory, metadata=meta)
    if default is not MISSING:
        return field(default=default, metadata=meta)
    return field(metadata=meta)


@dataclass
class RequestDTO:
    """Base request DTO supporting payload parsing, coercion, and PATCH partial dicts."""

    @classmethod
    def from_request(cls, allow_empty_body: bool = False) -> Self:
        """Parse and validate the current Flask JSON request body."""
        from flask import request

        if allow_empty_body and not request.data:
            return cls.from_dict({})
        return cls.from_dict(get_json_object())

    @classmethod
    def from_dict(cls, payload: dict[str, Any]) -> Self:
        """Validate and instantiate DTO from a dictionary payload."""
        if not isinstance(payload, dict):
            abort(400, description="Request body must be a JSON object.")

        cls_fields = fields(cls)
        missing_required: list[str] = []
        kwargs: dict[str, Any] = {}
        provided: set[str] = set()

        for f in cls_fields:
            meta = f.metadata
            source_key = meta.get("alias") or f.name
            has_key = source_key in payload or f.name in payload
            raw = payload.get(source_key, payload.get(f.name))

            is_required = meta.get("required", False) or (
                f.default is MISSING and f.default_factory is MISSING
            )
            if is_required and (not has_key or raw in (None, "")):
                missing_required.append(f.name)
                continue

            if has_key:
                provided.add(f.name)
                if raw is None and not is_required:
                    kwargs[f.name] = None
                else:
                    kwargs[f.name] = _coerce_value(f.name, raw, f.type, meta)

        if missing_required:
            abort(400, description=f"Missing required field(s): {', '.join(missing_required)}.")

        instance = cls(**kwargs)
        object.__setattr__(instance, "_provided_fields", provided)
        return instance

    def has_field(self, name: str) -> bool:
        """Return True if the field was explicitly present in the input payload."""
        provided = getattr(self, "_provided_fields", set())
        return name in provided

    def provided_dict(self) -> dict[str, Any]:
        """Return only fields explicitly supplied in the request payload (ideal for PATCH)."""
        provided = getattr(self, "_provided_fields", set())
        return {name: getattr(self, name) for name in provided}


def apply_dto_updates(instance: Any, dto: RequestDTO, field_map: dict[str, str] | set[str]) -> dict[str, dict[str, Any]]:
    """Apply explicitly provided DTO fields onto a SQLAlchemy model and return before/after diff."""
    mapping = {k: k for k in field_map} if isinstance(field_map, set) else field_map
    provided = dto.provided_dict()
    before: dict[str, Any] = {}
    after: dict[str, Any] = {}

    for dto_key, model_attr in mapping.items():
        if dto_key in provided:
            before[model_attr] = getattr(instance, model_attr)
            setattr(instance, model_attr, provided[dto_key])
            after[model_attr] = getattr(instance, model_attr)

    return {"before": before, "after": after}


def _serialize_dto_value(value: Any) -> Any:
    """Recursively convert DTOs and date/datetime values into JSON-serializable primitives."""
    if isinstance(value, ResponseDTO):
        return value.to_dict()
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, dict):
        return {k: _serialize_dto_value(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_serialize_dto_value(v) for v in value]
    return value


@dataclass(frozen=True)
class ResponseDTO:
    """Base response DTO supporting clean dict and Flask JSON response serialization."""

    def to_dict(self) -> dict[str, Any]:
        """Serialize all declared DTO fields into a JSON-ready dictionary."""
        return {
            f.name: _serialize_dto_value(getattr(self, f.name))
            for f in fields(self)
        }

    def to_response(
        self,
        status_code: int = 200,
        headers: dict[str, str] | None = None,
    ) -> Response:
        """Build a Flask JSON Response with the given HTTP status code and headers."""
        response = make_response(jsonify(self.to_dict()), status_code)
        if headers:
            for key, value in headers.items():
                response.headers[key] = str(value)
        return response


@dataclass(frozen=True)
class ApiResponseDTO(ResponseDTO):
    """Standardized API response envelope DTO for success and error payloads."""

    success: bool = True
    status: int = 200
    message: str | None = None
    data: Any = None
    meta: dict[str, Any] | None = None
    error: str | None = None

    def to_dict(self) -> dict[str, Any]:
        """Serialize envelope omitting unset optional fields."""
        payload: dict[str, Any] = {
            "success": self.success,
            "status": self.status,
        }
        if self.error is not None:
            payload["error"] = self.error
        if self.message is not None:
            payload["message"] = self.message
        if self.data is not None:
            payload["data"] = _serialize_dto_value(self.data)
        if self.meta is not None:
            payload["meta"] = _serialize_dto_value(self.meta)
        return payload

    def to_response(
        self,
        status_code: int | None = None,
        headers: dict[str, str] | None = None,
    ) -> Response:
        """Build a Flask JSON Response using self.status unless overridden."""
        code = self.status if status_code is None else status_code
        return super().to_response(status_code=code, headers=headers)

    @classmethod
    def ok(
        cls,
        data: Any = None,
        *,
        message: str | None = None,
        meta: dict[str, Any] | None = None,
        status: int = 200,
    ) -> Self:
        """Create a success ApiResponseDTO."""
        return cls(
            success=True,
            status=status,
            message=message,
            data=data,
            meta=meta,
        )

    @classmethod
    def created(
        cls,
        data: Any = None,
        *,
        message: str | None = None,
        meta: dict[str, Any] | None = None,
    ) -> Self:
        """Create a 201 Created ApiResponseDTO."""
        return cls.ok(data=data, message=message, meta=meta, status=201)

    @classmethod
    def fail(
        cls,
        error: str,
        message: str,
        *,
        status: int = 400,
        meta: dict[str, Any] | None = None,
    ) -> Self:
        """Create an error ApiResponseDTO."""
        return cls(
            success=False,
            status=status,
            error=error,
            message=message,
            meta=meta,
        )
