"""Login attempt rate limiting and temporary account/IP lockout protection."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import math

from flask import current_app, g, request
from redis.exceptions import RedisError

from recrument_management_app.extensions import db
from recrument_management_app.models.foundation import LoginAttemptGuard, utcnow
from recrument_management_app.security.exceptions import LoginRateLimitError, format_wait_duration
from recrument_management_app.services.audit import record_audit_log
from recrument_management_app.services.redis_client import get_redis_client, redis_key


def as_utc(dt: datetime | None) -> datetime | None:
    """Normalize SQLite naive or Postgres aware datetimes to UTC."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


_as_utc = as_utc


def get_client_ip() -> str:
    """Extract the client IP address safely for rate limiting."""
    if current_app.config.get("AUTH_RATE_LIMIT_TRUST_PROXY", True):
        forwarded = (request.headers.get("X-Forwarded-For") or "").strip()
        if forwarded:
            first_ip = forwarded.split(",")[0].strip()
            if first_ip:
                return first_ip[:64]
    return (request.remote_addr or "unknown").strip()[:64]


def _normalize_identifier(identifier: str | None) -> str:
    return (identifier or "").strip().lower()[:255]


def _is_enabled() -> bool:
    return bool(current_app.config.get("AUTH_LOGIN_LIMIT_ENABLED", True))


def _limits_config() -> tuple[int, int, int, int]:
    account_max = max(1, int(current_app.config.get("AUTH_LOGIN_MAX_ATTEMPTS", 5)))
    ip_max = max(1, int(current_app.config.get("AUTH_LOGIN_IP_MAX_ATTEMPTS", 15)))
    window_seconds = max(1, int(current_app.config.get("AUTH_LOGIN_WINDOW_SECONDS", 900)))
    lockout_seconds = max(1, int(current_app.config.get("AUTH_LOGIN_LOCKOUT_SECONDS", 900)))
    return account_max, ip_max, window_seconds, lockout_seconds


def _check_redis_lockouts(checks: list[tuple[str, str]]) -> bool:
    """Check lock keys in Redis. Returns True if Redis handled the check."""
    client = get_redis_client()
    if client is None:
        return False
    try:
        for check_scope, check_id in checks:
            lock_key = redis_key("auth", "lock", check_scope, check_id)
            ttl = int(client.ttl(lock_key))
            if ttl > 0:
                raise LoginRateLimitError(retry_after_seconds=ttl, scope=check_scope)
        return True
    except LoginRateLimitError:
        raise
    except (RedisError, OSError) as exc:
        current_app.logger.warning("Redis rate-limit check failed; falling back to DB: %s", exc)
        return False


def enforce_login_rate_limit(identifier: str | None = None, scope: str = "account") -> None:
    """Raise LoginRateLimitError (429) if the account or client IP is currently locked."""
    if not _is_enabled():
        return

    client_ip = get_client_ip()
    norm_id = _normalize_identifier(identifier)

    checks: list[tuple[str, str]] = [("ip", client_ip)]
    if norm_id:
        checks.insert(0, (scope, norm_id))

    if _check_redis_lockouts(checks):
        return

    now = utcnow()
    dirty = False
    for check_scope, check_id in checks:
        guard = LoginAttemptGuard.query.filter_by(scope=check_scope, identifier=check_id).first()
        if guard is None:
            continue
        locked_until = _as_utc(guard.locked_until)
        if locked_until is not None and locked_until > now:
            if dirty:
                db.session.commit()
            retry_after = max(1, math.ceil((locked_until - now).total_seconds()))
            raise LoginRateLimitError(retry_after_seconds=retry_after, scope=check_scope)
        if locked_until is not None and locked_until <= now:
            # Lockout period has elapsed; reset counter so user gets a clean window.
            guard.failed_attempts = 0
            guard.window_started_at = None
            guard.locked_until = None
            dirty = True

    if dirty:
        db.session.commit()


def _increment_guard(
    guard_scope: str,
    identifier: str,
    limit: int,
    window_seconds: int,
    lockout_seconds: int,
    now: datetime,
    client_ip: str,
    user_id: int | None,
) -> tuple[int, datetime | None]:
    guard = LoginAttemptGuard.query.filter_by(scope=guard_scope, identifier=identifier).first()
    if guard is None:
        guard = LoginAttemptGuard(
            scope=guard_scope,
            identifier=identifier,
            failed_attempts=0,
        )
        db.session.add(guard)

    window_start = _as_utc(guard.window_started_at)
    if window_start is None or (now - window_start).total_seconds() >= window_seconds:
        guard.failed_attempts = 1
        guard.window_started_at = now
        guard.locked_until = None
    else:
        guard.failed_attempts = int(guard.failed_attempts or 0) + 1

    guard.last_attempt_at = now
    guard.last_ip = client_ip

    if guard.failed_attempts >= limit:
        guard.locked_until = now + timedelta(seconds=lockout_seconds)
        record_audit_log(
            entity_type="security",
            action="login_locked",
            entity_id=user_id,
            notes=(
                f"scope={guard_scope} identifier={identifier} "
                f"attempts={guard.failed_attempts} lockout_seconds={lockout_seconds} ip={client_ip}"
            ),
        )

    return guard.failed_attempts, _as_utc(guard.locked_until)


def _build_limit_state(
    account_max: int,
    ip_max: int,
    norm_id: str,
    account_attempts: int,
    ip_attempts: int,
    retry_after: int,
) -> dict[str, int | bool]:
    account_remaining = max(0, account_max - account_attempts) if norm_id else max(0, ip_max - ip_attempts)
    ip_remaining = max(0, ip_max - ip_attempts)
    remaining = min(account_remaining, ip_remaining) if norm_id else ip_remaining
    limit = account_max if norm_id else ip_max

    headers = {
        "X-RateLimit-Limit": str(limit),
        "X-RateLimit-Remaining": str(remaining),
    }
    if retry_after > 0:
        headers["Retry-After"] = str(retry_after)
    g.auth_rate_limit_headers = headers

    return {
        "limit": limit,
        "remaining_attempts": remaining,
        "locked": retry_after > 0,
        "retry_after_seconds": retry_after,
    }


def _record_redis_failure(
    scope: str,
    norm_id: str,
    client_ip: str,
    account_max: int,
    ip_max: int,
    window_seconds: int,
    lockout_seconds: int,
    user_id: int | None,
) -> dict[str, int | bool] | None:
    """Increment failure counters in Redis. Returns state dict, or None on fallback."""
    client = get_redis_client()
    if client is None:
        return None
    try:
        account_attempts = 0
        retry_after = 0
        audit_needed = False

        targets: list[tuple[str, str, int]] = [("ip", client_ip, ip_max)]
        if norm_id:
            targets.insert(0, (scope, norm_id, account_max))

        for guard_scope, identifier, limit in targets:
            fail_key = redis_key("auth", "fail", guard_scope, identifier)
            attempts = int(client.incr(fail_key))
            if attempts == 1:
                client.expire(fail_key, window_seconds)
            if guard_scope != "ip":
                account_attempts = attempts
            else:
                ip_attempts = attempts
            if attempts >= limit:
                lock_key = redis_key("auth", "lock", guard_scope, identifier)
                client.setex(lock_key, lockout_seconds, str(attempts))
                retry_after = max(retry_after, lockout_seconds)
                record_audit_log(
                    entity_type="security",
                    action="login_locked",
                    entity_id=user_id,
                    notes=(
                        f"backend=redis scope={guard_scope} identifier={identifier} "
                        f"attempts={attempts} lockout_seconds={lockout_seconds} ip={client_ip}"
                    ),
                )
                audit_needed = True

        if audit_needed:
            db.session.commit()

        return _build_limit_state(
            account_max,
            ip_max,
            norm_id,
            account_attempts,
            ip_attempts,
            retry_after,
        )
    except (RedisError, OSError) as exc:
        current_app.logger.warning("Redis failure tracking failed; falling back to DB: %s", exc)
        return None


def record_login_failure(
    identifier: str | None = None,
    scope: str = "account",
    user_id: int | None = None,
) -> dict[str, int | bool]:
    """Record a failed login attempt for account and IP, locking if threshold is reached."""
    account_max, ip_max, window_seconds, lockout_seconds = _limits_config()
    if not _is_enabled():
        return {
            "limit": account_max,
            "remaining_attempts": account_max,
            "locked": False,
            "retry_after_seconds": 0,
        }

    client_ip = get_client_ip()
    norm_id = _normalize_identifier(identifier)

    redis_state = _record_redis_failure(
        scope,
        norm_id,
        client_ip,
        account_max,
        ip_max,
        window_seconds,
        lockout_seconds,
        user_id,
    )
    if redis_state is not None:
        return redis_state

    now = utcnow()
    account_attempts = 0
    account_locked_until: datetime | None = None
    if norm_id:
        account_attempts, account_locked_until = _increment_guard(
            scope,
            norm_id,
            account_max,
            window_seconds,
            lockout_seconds,
            now,
            client_ip,
            user_id,
        )

    ip_attempts, ip_locked_until = _increment_guard(
        "ip",
        client_ip,
        ip_max,
        window_seconds,
        lockout_seconds,
        now,
        client_ip,
        user_id,
    )
    db.session.commit()

    locked_until = account_locked_until or ip_locked_until
    retry_after = 0
    if locked_until is not None and locked_until > now:
        retry_after = max(1, math.ceil((locked_until - now).total_seconds()))

    return _build_limit_state(
        account_max,
        ip_max,
        norm_id,
        account_attempts,
        ip_attempts,
        retry_after,
    )


def format_failed_login_message(base_message: str, limit_state: dict[str, int | bool]) -> str:
    """Append remaining-attempt or lockout notice without leaking account existence."""
    if not _is_enabled():
        return base_message
    if limit_state.get("locked"):
        wait_label = format_wait_duration(int(limit_state.get("retry_after_seconds") or 60))
        return f"{base_message} Too many failed attempts; login is temporarily locked for {wait_label}."
    remaining = int(limit_state.get("remaining_attempts") or 0)
    if 0 < remaining <= 2:
        noun = "attempt" if remaining == 1 else "attempts"
        return f"{base_message} {remaining} {noun} remaining before temporary lockout."
    return base_message


def clear_login_failures(
    identifier: str | None = None,
    scope: str = "account",
    *,
    commit: bool = False,
) -> None:
    """Clear failed login counters after a successful authentication."""
    if not _is_enabled():
        return

    client_ip = get_client_ip()
    norm_id = _normalize_identifier(identifier)

    guards_to_clear: list[tuple[str, str]] = [("ip", client_ip)]
    if norm_id:
        guards_to_clear.append((scope, norm_id))

    client = get_redis_client()
    if client is not None:
        try:
            keys_to_delete: list[str] = []
            for check_scope, check_id in guards_to_clear:
                keys_to_delete.append(redis_key("auth", "fail", check_scope, check_id))
                keys_to_delete.append(redis_key("auth", "lock", check_scope, check_id))
            if keys_to_delete:
                client.delete(*keys_to_delete)
        except (RedisError, OSError) as exc:
            current_app.logger.warning("Redis clear rate-limit failed: %s", exc)

    for check_scope, check_id in guards_to_clear:
        guard = LoginAttemptGuard.query.filter_by(scope=check_scope, identifier=check_id).first()
        if guard is not None:
            guard.failed_attempts = 0
            guard.window_started_at = None
            guard.locked_until = None

    if commit:
        db.session.commit()
