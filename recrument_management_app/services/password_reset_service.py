"""Forgot-password and OTP-based password reset service (Redis primary + DB fallback)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import json
import math
import re
import secrets
from typing import Any

from flask import abort, current_app
from redis.exceptions import RedisError
from werkzeug.security import check_password_hash, generate_password_hash

from recrument_management_app.extensions import db
from recrument_management_app.models.foundation import (
    LoginAttemptGuard,
    PasswordResetOtp,
    User,
    utcnow,
)
from recrument_management_app.security.exceptions import LoginRateLimitError, format_wait_duration
from recrument_management_app.security.login_limiter import clear_login_failures, get_client_ip
from recrument_management_app.services.audit import record_audit_log
from recrument_management_app.services.email_service import send_smtp_email
from recrument_management_app.services.redis_client import get_redis_client, redis_key

_OTP_PATTERN = re.compile(r"^\d{6}$")


def _as_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _otp_config() -> tuple[int, int, int]:
    ttl = max(60, int(current_app.config.get("AUTH_PASSWORD_RESET_OTP_TTL_SECONDS", 600)))
    cooldown = max(
        0, int(current_app.config.get("AUTH_PASSWORD_RESET_RESEND_COOLDOWN_SECONDS", 60))
    )
    max_attempts = max(1, int(current_app.config.get("AUTH_PASSWORD_RESET_MAX_ATTEMPTS", 5)))
    return ttl, cooldown, max_attempts


def _normalize_email(raw_email: str) -> str:
    email = (raw_email or "").strip().lower()
    if "@" not in email or "." not in email.split("@", 1)[-1]:
        abort(400, description="Provide a valid email address.")
    return email


def _normalize_otp(raw_otp: str) -> str:
    otp = (raw_otp or "").strip()
    if not _OTP_PATTERN.fullmatch(otp):
        abort(400, description="Verification code must be 6 digits.")
    return otp


def validate_password_strength(raw_password: str) -> None:
    """Enforce strong password rules aligned with candidate portal signup."""
    pw = raw_password or ""
    if (
        len(pw) < 8
        or not any(ch.isupper() for ch in pw)
        or not any(ch.islower() for ch in pw)
        or not any(ch.isdigit() for ch in pw)
    ):
        abort(
            400,
            description=(
                "Password must be at least 8 characters and include uppercase, "
                "lowercase, and a number."
            ),
        )


def _enforce_and_set_cooldown(email: str, cooldown_seconds: int) -> None:
    if cooldown_seconds <= 0:
        return
    now = utcnow()
    client = get_redis_client()
    if client is not None:
        try:
            cd_key = redis_key("auth", "pwd_reset_cd", email)
            ttl = int(client.ttl(cd_key))
            if ttl > 0:
                raise LoginRateLimitError(
                    retry_after_seconds=ttl,
                    scope="account",
                    description=f"Please wait {format_wait_duration(ttl)} before requesting another verification code.",
                )
            client.setex(cd_key, cooldown_seconds, "1")
            return
        except LoginRateLimitError:
            raise
        except (RedisError, OSError) as exc:
            current_app.logger.warning("Redis reset-cooldown failed; falling back to DB: %s", exc)

    guard = LoginAttemptGuard.query.filter_by(scope="pwd_reset_cd", identifier=email).first()
    if guard is not None:
        locked_until = _as_utc(guard.locked_until)
        if locked_until is not None and locked_until > now:
            retry_after = max(1, math.ceil((locked_until - now).total_seconds()))
            raise LoginRateLimitError(
                retry_after_seconds=retry_after,
                scope="account",
                description=(
                    f"Please wait {format_wait_duration(retry_after)} before requesting another verification code."
                ),
            )
    else:
        guard = LoginAttemptGuard(scope="pwd_reset_cd", identifier=email, failed_attempts=0)
        db.session.add(guard)

    guard.failed_attempts = 1
    guard.window_started_at = now
    guard.locked_until = now + timedelta(seconds=cooldown_seconds)
    guard.last_attempt_at = now
    guard.last_ip = get_client_ip()
    db.session.commit()


def _store_otp(email: str, otp_hash: str, ttl_seconds: int) -> None:
    now = utcnow()
    expires_at = now + timedelta(seconds=ttl_seconds)

    client = get_redis_client()
    if client is not None:
        try:
            otp_key = redis_key("auth", "pwd_reset", email)
            payload = {
                "otp_hash": otp_hash,
                "attempts": 0,
                "expires_at": expires_at.isoformat(),
                "last_sent_at": now.isoformat(),
            }
            client.setex(otp_key, ttl_seconds, json.dumps(payload))
            return
        except (RedisError, OSError) as exc:
            current_app.logger.warning("Redis OTP store failed; falling back to DB: %s", exc)

    record = PasswordResetOtp.query.filter_by(email=email).first()
    if record is None:
        record = PasswordResetOtp(
            email=email,
            otp_hash=otp_hash,
            attempts=0,
            expires_at=expires_at,
            last_sent_at=now,
        )
        db.session.add(record)
    else:
        record.otp_hash = otp_hash
        record.attempts = 0
        record.expires_at = expires_at
        record.last_sent_at = now
    db.session.commit()


def _load_otp_state(email: str) -> tuple[str, dict[str, Any] | PasswordResetOtp] | None:
    client = get_redis_client()
    if client is not None:
        try:
            otp_key = redis_key("auth", "pwd_reset", email)
            raw = client.get(otp_key)
            if raw:
                return ("redis", json.loads(raw))
        except (RedisError, OSError, ValueError) as exc:
            current_app.logger.warning("Redis OTP load failed; checking DB fallback: %s", exc)

    record = PasswordResetOtp.query.filter_by(email=email).first()
    if record is None:
        return None
    return ("db", record)


def _delete_otp(email: str, backend: str | None = None) -> None:
    if backend in (None, "redis"):
        client = get_redis_client()
        if client is not None:
            try:
                client.delete(redis_key("auth", "pwd_reset", email))
            except (RedisError, OSError) as exc:
                current_app.logger.warning("Redis OTP delete failed: %s", exc)
    record = PasswordResetOtp.query.filter_by(email=email).first()
    if record is not None:
        db.session.delete(record)


def _record_wrong_otp_attempt(
    email: str,
    backend: str,
    state: dict[str, Any] | PasswordResetOtp,
    max_attempts: int,
) -> bool:
    """Increment wrong OTP attempts. Returns True if OTP was invalidated."""
    if backend == "redis":
        payload = dict(state)  # type: ignore[arg-type]
        attempts = int(payload.get("attempts") or 0) + 1
        client = get_redis_client()
        otp_key = redis_key("auth", "pwd_reset", email)
        if attempts >= max_attempts:
            _delete_otp(email, "redis")
            return True
        payload["attempts"] = attempts
        if client is not None:
            try:
                ttl = int(client.ttl(otp_key))
                if ttl > 0:
                    client.setex(otp_key, ttl, json.dumps(payload))
                else:
                    client.delete(otp_key)
                    return True
            except (RedisError, OSError):
                pass
        return False

    record = state  # type: ignore[assignment]
    assert isinstance(record, PasswordResetOtp)
    record.attempts = int(record.attempts or 0) + 1
    if record.attempts >= max_attempts:
        db.session.delete(record)
        db.session.commit()
        return True
    db.session.commit()
    return False


def _send_otp_email(user: User, otp: str, ttl_seconds: int) -> None:
    smtp_host = str(current_app.config.get("SMTP_HOST", "")).strip()
    if not smtp_host:
        return
    minutes = max(1, math.ceil(ttl_seconds / 60))
    body = (
        f"Hello {user.full_name},\n\n"
        f"Your Kindro Talent password reset verification code is:\n\n"
        f"    {otp}\n\n"
        f"This 6-digit code expires in {minutes} minutes and can only be used once.\n"
        f"If you did not request a password reset, you can safely ignore this email.\n"
    )
    try:
        send_smtp_email(
            to_email=user.email,
            subject="Kindro Talent — Password Reset Code",
            body_text=body,
        )
    except Exception:
        current_app.logger.exception("Failed to send password reset OTP email to %s", user.email)


def _send_password_changed_email(user: User) -> None:
    smtp_host = str(current_app.config.get("SMTP_HOST", "")).strip()
    if not smtp_host:
        return
    body = (
        f"Hello {user.full_name},\n\n"
        f"Your Kindro Talent account password was just reset.\n"
        f"If you did not make this change, please contact an administrator immediately.\n"
    )
    try:
        send_smtp_email(
            to_email=user.email,
            subject="Kindro Talent — Password Changed",
            body_text=body,
        )
    except Exception:
        current_app.logger.exception("Failed to send password change confirmation to %s", user.email)


def request_password_reset_otp(raw_email: str) -> dict[str, Any]:
    """Generate and email a 6-digit password reset OTP without revealing user existence."""
    email = _normalize_email(raw_email)
    ttl_seconds, cooldown_seconds, _ = _otp_config()
    _enforce_and_set_cooldown(email, cooldown_seconds)

    user = User.query.filter_by(email=email).first()
    if user is not None and user.is_active and not user.is_deleted:
        otp = f"{secrets.randbelow(1_000_000):06d}"
        otp_hash = generate_password_hash(otp)
        _store_otp(email, otp_hash, ttl_seconds)
        _send_otp_email(user, otp, ttl_seconds)
        record_audit_log("user", "password_reset_requested", user.id, actor_user_id=user.id)
        db.session.commit()

    return {
        "message": "If an active account exists for this email, a 6-digit verification code has been sent.",
        "expires_in_seconds": ttl_seconds,
        "resend_cooldown_seconds": cooldown_seconds,
    }


def verify_password_reset_otp(raw_email: str, raw_otp: str, *, consume: bool = False) -> User:
    """Validate a 6-digit OTP for email, optionally consuming it atomically."""
    email = _normalize_email(raw_email)
    otp = _normalize_otp(raw_otp)
    _, _, max_attempts = _otp_config()

    loaded = _load_otp_state(email)
    if loaded is None:
        abort(400, description="Invalid or expired verification code.")

    backend, state = loaded
    now = utcnow()
    if backend == "redis":
        payload = state  # type: ignore[assignment]
        assert isinstance(payload, dict)
        otp_hash = str(payload.get("otp_hash") or "")
        attempts = int(payload.get("attempts") or 0)
        expires_at = _as_utc(datetime.fromisoformat(payload["expires_at"])) if payload.get("expires_at") else None
    else:
        record = state  # type: ignore[assignment]
        assert isinstance(record, PasswordResetOtp)
        otp_hash = record.otp_hash
        attempts = int(record.attempts or 0)
        expires_at = _as_utc(record.expires_at)

    if expires_at is None or expires_at <= now or attempts >= max_attempts:
        _delete_otp(email, backend)
        db.session.commit()
        abort(400, description="Verification code has expired. Please request a new code.")

    user = User.query.filter_by(email=email).first()
    if user is None or not user.is_active or user.is_deleted:
        _delete_otp(email, backend)
        db.session.commit()
        abort(400, description="Invalid or expired verification code.")

    if not check_password_hash(otp_hash, otp):
        invalidated = _record_wrong_otp_attempt(email, backend, state, max_attempts)
        if invalidated:
            abort(
                400,
                description="Too many incorrect verification codes. Please request a new code.",
            )
        abort(400, description="Invalid or expired verification code.")

    if consume:
        _delete_otp(email, backend)
    return user


def reset_password_with_otp(raw_email: str, raw_otp: str, new_password: str) -> User:
    """Verify OTP, update password, clear login lockouts, and record audit log."""
    validate_password_strength(new_password)
    user = verify_password_reset_otp(raw_email, raw_otp, consume=True)
    user.set_password(new_password)
    clear_login_failures(user.email, scope="account", commit=False)
    record_audit_log("user", "password_reset_completed", user.id, actor_user_id=user.id)
    db.session.commit()
    _send_password_changed_email(user)
    return user
