"""Optional Redis client factory with graceful fallback when Redis is unconfigured or offline."""

from __future__ import annotations

from typing import Any

from flask import current_app
import redis
from redis.exceptions import RedisError


def redis_key(*parts: str) -> str:
    """Build a prefixed Redis key."""
    prefix = (current_app.config.get("REDIS_KEY_PREFIX") or "kindro:").strip()
    if prefix and not prefix.endswith(":"):
        prefix += ":"
    return prefix + ":".join(parts)


def get_redis_client() -> Any | None:
    """Return a configured Redis client (or test client override), else None."""
    override = current_app.config.get("REDIS_CLIENT")
    if override is not None:
        return override

    url = (current_app.config.get("REDIS_URL") or "").strip()
    if not url:
        return None

    cached = current_app.extensions.get("redis_client")
    cached_url = current_app.extensions.get("redis_client_url")
    if cached is not None and cached_url == url:
        return cached

    client = redis.Redis.from_url(
        url,
        decode_responses=True,
        socket_connect_timeout=1.0,
        socket_timeout=1.0,
    )
    current_app.extensions["redis_client"] = client
    current_app.extensions["redis_client_url"] = url
    return client


def get_redis_health() -> dict[str, Any]:
    """Return Redis configuration and connectivity status for health checks."""
    override = current_app.config.get("REDIS_CLIENT")
    url = (current_app.config.get("REDIS_URL") or "").strip()
    if override is None and not url:
        return {"configured": False, "status": "not_configured"}

    client = get_redis_client()
    if client is None:
        return {"configured": True, "status": "disconnected"}
    try:
        client.ping()
        return {"configured": True, "status": "connected"}
    except (RedisError, OSError):
        return {"configured": True, "status": "disconnected"}
