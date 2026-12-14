"""Health check endpoint."""

from flask import Blueprint, jsonify

from recrument_management_app.services.redis_client import get_redis_health

health_bp = Blueprint("health", __name__)


@health_bp.get("/health")
def health_check():
    """Return service health status."""
    redis_health = get_redis_health()
    return (
        jsonify(
            {
                "status": "ok",
                "service": "recrument_management_app",
                "redis": redis_health["status"],
            }
        ),
        200,
    )
