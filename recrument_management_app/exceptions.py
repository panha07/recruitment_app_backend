"""Application-wide exception hierarchy for services and routes."""

from __future__ import annotations

from typing import Any


class AppException(Exception):
    """Base application exception rendered as a structured JSON error response."""

    status_code: int = 500
    error: str = "Internal Server Error"
    default_message: str = "An unexpected error occurred."

    def __init__(
        self,
        message: str | None = None,
        *,
        status_code: int | None = None,
        error: str | None = None,
        extra: dict[str, Any] | None = None,
        headers: dict[str, str] | None = None,
    ) -> None:
        self.message = message or self.default_message
        if status_code is not None:
            self.status_code = status_code
        if error is not None:
            self.error = error
        self.extra = dict(extra) if extra else {}
        self.headers = dict(headers) if headers else {}
        super().__init__(self.message)

    def to_dict(self) -> dict[str, Any]:
        """Serialize exception details into the standard API error payload."""
        payload: dict[str, Any] = {
            "error": self.error,
            "message": self.message,
            "status": self.status_code,
        }
        if self.extra:
            payload.update(self.extra)
        return payload


class BadRequestError(AppException):
    """HTTP 400 Bad Request."""

    status_code = 400
    error = "Bad Request"
    default_message = "Invalid request."


class UnauthorizedError(AppException):
    """HTTP 401 Unauthorized."""

    status_code = 401
    error = "Unauthorized"
    default_message = "Authentication required."


class ForbiddenError(AppException):
    """HTTP 403 Forbidden."""

    status_code = 403
    error = "Forbidden"
    default_message = "You do not have permission to perform this action."


class NotFoundError(AppException):
    """HTTP 404 Not Found."""

    status_code = 404
    error = "Not Found"
    default_message = "The requested resource was not found."


class ConflictError(AppException):
    """HTTP 409 Conflict."""

    status_code = 409
    error = "Conflict"
    default_message = "Resource conflict."


class ValidationError(AppException):
    """HTTP 422 Unprocessable Entity."""

    status_code = 422
    error = "Unprocessable Entity"
    default_message = "Validation failed."


class RateLimitError(AppException):
    """HTTP 429 Too Many Requests."""

    status_code = 429
    error = "Too Many Requests"
    default_message = "Too many requests."


class ServiceUnavailableError(AppException):
    """HTTP 503 Service Unavailable."""

    status_code = 503
    error = "Service Unavailable"
    default_message = "Service temporarily unavailable."
