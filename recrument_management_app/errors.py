"""JSON error handlers for the API."""

from flask import Flask, g, jsonify, make_response
from werkzeug.exceptions import HTTPException

from recrument_management_app.security.exceptions import LoginRateLimitError


def register_error_handlers(app: Flask) -> None:
    """Register global JSON error handlers on the Flask app."""

    @app.errorhandler(LoginRateLimitError)
    def handle_login_rate_limit_error(error: LoginRateLimitError):
        response = make_response(
            jsonify(
                {
                    "error": error.name,
                    "message": error.description,
                    "status": error.code,
                    "retry_after_seconds": error.retry_after_seconds,
                }
            ),
            error.code,
        )
        response.headers["Retry-After"] = str(error.retry_after_seconds)
        response.headers["X-RateLimit-Remaining"] = "0"
        return response

    @app.errorhandler(HTTPException)
    def handle_http_exception(error: HTTPException):
        response = make_response(
            jsonify(
                {
                    "error": error.name,
                    "message": error.description,
                    "status": error.code,
                }
            ),
            error.code,
        )
        extra_headers = getattr(g, "auth_rate_limit_headers", None)
        if isinstance(extra_headers, dict):
            for key, value in extra_headers.items():
                response.headers[key] = str(value)
        return response

    @app.errorhandler(Exception)
    def handle_unexpected_exception(error: Exception):
        app.logger.exception("Unhandled exception: %s", error)
        return (
            jsonify(
                {
                    "error": "Internal Server Error",
                    "message": "An unexpected error occurred.",
                    "status": 500,
                }
            ),
            500,
        )
