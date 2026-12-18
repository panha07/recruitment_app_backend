"""Global JSON error handlers for the API."""

from typing import Any

from flask import Flask, Response, g, jsonify, make_response
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from werkzeug.exceptions import HTTPException

from recrument_management_app.exceptions import AppException
from recrument_management_app.extensions import db
from recrument_management_app.security.exceptions import LoginRateLimitError


def _safe_rollback() -> None:
    """Roll back the active SQLAlchemy session safely during error handling."""
    try:
        db.session.rollback()
    except Exception:
        pass


def _error_response(
    error: str,
    message: str,
    status: int,
    *,
    extra: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
) -> Response:
    """Build a standardized JSON error response with rate-limit and custom headers."""
    payload: dict[str, Any] = {
        "error": error,
        "message": message,
        "status": status,
    }
    if extra:
        payload.update(extra)

    response = make_response(jsonify(payload), status)
    if headers:
        for key, value in headers.items():
            response.headers[key] = str(value)

    rate_headers = getattr(g, "auth_rate_limit_headers", None)
    if isinstance(rate_headers, dict):
        for key, value in rate_headers.items():
            response.headers[key] = str(value)
    return response


def register_error_handlers(app: Flask) -> None:
    """Register global JSON error handlers on the Flask app."""

    @app.errorhandler(AppException)
    def handle_app_exception(error: AppException) -> Response:
        if error.status_code >= 500:
            _safe_rollback()
            app.logger.error("Application exception (%s): %s", error.status_code, error.message)
        return _error_response(
            error.error,
            error.message,
            error.status_code,
            extra=error.extra or None,
            headers=error.headers or None,
        )

    @app.errorhandler(LoginRateLimitError)
    def handle_login_rate_limit_error(error: LoginRateLimitError) -> Response:
        return _error_response(
            error.name,
            error.description or "Too many failed login attempts.",
            error.code,
            extra={"retry_after_seconds": error.retry_after_seconds},
            headers={
                "Retry-After": str(error.retry_after_seconds),
                "X-RateLimit-Remaining": "0",
            },
        )

    @app.errorhandler(HTTPException)
    def handle_http_exception(error: HTTPException) -> Response:
        return _error_response(
            error.name,
            error.description or error.name,
            error.code or 500,
        )

    @app.errorhandler(IntegrityError)
    def handle_integrity_error(error: IntegrityError) -> Response:
        _safe_rollback()
        app.logger.warning("Database integrity error: %s", error)
        return _error_response("Conflict", "Database constraint violation.", 409)

    @app.errorhandler(SQLAlchemyError)
    def handle_sqlalchemy_error(error: SQLAlchemyError) -> Response:
        _safe_rollback()
        app.logger.exception("Unhandled database error: %s", error)
        return _error_response("Internal Server Error", "A database error occurred.", 500)

    @app.errorhandler(Exception)
    def handle_unexpected_exception(error: Exception) -> Response:
        _safe_rollback()
        app.logger.exception("Unhandled exception: %s", error)
        return _error_response("Internal Server Error", "An unexpected error occurred.", 500)
