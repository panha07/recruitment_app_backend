"""OTP verification services for password reset and candidate registration (Redis primary + DB fallback)."""

from __future__ import annotations

from dataclasses import dataclass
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
    RegistrationOtp,
    User,
    utcnow,
)
from recrument_management_app.security.exceptions import LoginRateLimitError, format_wait_duration
from recrument_management_app.security.login_limiter import clear_login_failures, get_client_ip
from recrument_management_app.services.audit import record_audit_log
from recrument_management_app.services.email_service import send_smtp_email
from recrument_management_app.services.recruitment_service import find_duplicate_candidates
from recrument_management_app.services.redis_client import get_redis_client, redis_key

_OTP_PATTERN = re.compile(r"^\d{6}$")


@dataclass(frozen=True)
class _OtpFlowConfig:
    model_cls: type[PasswordResetOtp] | type[RegistrationOtp]
    redis_ns: str
    cooldown_scope: str


_PWD_RESET_FLOW = _OtpFlowConfig(
    model_cls=PasswordResetOtp,
    redis_ns="pwd_reset",
    cooldown_scope="pwd_reset_cd",
)
_REGISTER_FLOW = _OtpFlowConfig(
    model_cls=RegistrationOtp,
    redis_ns="reg_otp",
    cooldown_scope="reg_otp_cd",
)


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


def _enforce_and_set_cooldown(
    email: str, cooldown_seconds: int, flow: _OtpFlowConfig = _PWD_RESET_FLOW
) -> None:
    if cooldown_seconds <= 0:
        return
    now = utcnow()
    client = get_redis_client()
    if client is not None:
        try:
            cd_key = redis_key("auth", flow.cooldown_scope, email)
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
            current_app.logger.warning("Redis OTP cooldown failed; falling back to DB: %s", exc)

    guard = LoginAttemptGuard.query.filter_by(scope=flow.cooldown_scope, identifier=email).first()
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
        guard = LoginAttemptGuard(scope=flow.cooldown_scope, identifier=email, failed_attempts=0)
        db.session.add(guard)

    guard.failed_attempts = 1
    guard.window_started_at = now
    guard.locked_until = now + timedelta(seconds=cooldown_seconds)
    guard.last_attempt_at = now
    guard.last_ip = get_client_ip()
    db.session.commit()


def _store_otp(
    email: str, otp_hash: str, ttl_seconds: int, flow: _OtpFlowConfig = _PWD_RESET_FLOW
) -> None:
    now = utcnow()
    expires_at = now + timedelta(seconds=ttl_seconds)

    client = get_redis_client()
    if client is not None:
        try:
            otp_key = redis_key("auth", flow.redis_ns, email)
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

    record = flow.model_cls.query.filter_by(email=email).first()
    if record is None:
        record = flow.model_cls(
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


def _load_otp_state(
    email: str, flow: _OtpFlowConfig = _PWD_RESET_FLOW
) -> tuple[str, dict[str, Any] | PasswordResetOtp | RegistrationOtp] | None:
    client = get_redis_client()
    if client is not None:
        try:
            otp_key = redis_key("auth", flow.redis_ns, email)
            raw = client.get(otp_key)
            if raw:
                return ("redis", json.loads(raw))
        except (RedisError, OSError, ValueError) as exc:
            current_app.logger.warning("Redis OTP load failed; checking DB fallback: %s", exc)

    record = flow.model_cls.query.filter_by(email=email).first()
    if record is None:
        return None
    return ("db", record)


def _delete_otp(
    email: str, backend: str | None = None, flow: _OtpFlowConfig = _PWD_RESET_FLOW
) -> None:
    if backend in (None, "redis"):
        client = get_redis_client()
        if client is not None:
            try:
                client.delete(redis_key("auth", flow.redis_ns, email))
            except (RedisError, OSError) as exc:
                current_app.logger.warning("Redis OTP delete failed: %s", exc)
    record = flow.model_cls.query.filter_by(email=email).first()
    if record is not None:
        db.session.delete(record)


def _record_wrong_otp_attempt(
    email: str,
    backend: str,
    state: dict[str, Any] | PasswordResetOtp | RegistrationOtp,
    max_attempts: int,
    flow: _OtpFlowConfig = _PWD_RESET_FLOW,
) -> bool:
    """Increment wrong OTP attempts. Returns True if OTP was invalidated."""
    if backend == "redis":
        payload = dict(state)  # type: ignore[arg-type]
        attempts = int(payload.get("attempts") or 0) + 1
        client = get_redis_client()
        otp_key = redis_key("auth", flow.redis_ns, email)
        if attempts >= max_attempts:
            _delete_otp(email, "redis", flow=flow)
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

    record = state
    assert isinstance(record, (PasswordResetOtp, RegistrationOtp))
    record.attempts = int(record.attempts or 0) + 1
    if record.attempts >= max_attempts:
        db.session.delete(record)
        db.session.commit()
        return True
    db.session.commit()
    return False


def _verify_stored_otp(
    email: str, otp: str, max_attempts: int, *, consume: bool, flow: _OtpFlowConfig
) -> None:
    loaded = _load_otp_state(email, flow=flow)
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
        record = state
        assert isinstance(record, (PasswordResetOtp, RegistrationOtp))
        otp_hash = record.otp_hash
        attempts = int(record.attempts or 0)
        expires_at = _as_utc(record.expires_at)

    if expires_at is None or expires_at <= now or attempts >= max_attempts:
        _delete_otp(email, backend, flow=flow)
        db.session.commit()
        abort(400, description="Verification code has expired. Please request a new code.")

    if not check_password_hash(otp_hash, otp):
        invalidated = _record_wrong_otp_attempt(email, backend, state, max_attempts, flow=flow)
        if invalidated:
            abort(
                400,
                description="Too many incorrect verification codes. Please request a new code.",
            )
        abort(400, description="Invalid or expired verification code.")

    if consume:
        _delete_otp(email, backend, flow=flow)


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


def _send_registration_otp_email(email: str, full_name: str, otp: str, ttl_seconds: int) -> None:
    smtp_host = str(current_app.config.get("SMTP_HOST", "")).strip()
    if not smtp_host:
        if current_app.debug and not current_app.testing:
            current_app.logger.info("SMTP not configured; registration OTP for %s is %s", email, otp)
        return
    minutes = max(1, math.ceil(ttl_seconds / 60))
    greeting = f"Hello {full_name.strip()}," if full_name.strip() else "Hello,"
    body = (
        f"{greeting}\n\n"
        f"Your First Solutions account registration verification code is:\n\n"
        f"    {otp}\n\n"
        f"This 6-digit code expires in {minutes} minutes and can only be used once.\n"
        f"If you did not try to create an account, you can safely ignore this email.\n"
    )
    try:
        send_smtp_email(
            to_email=email,
            subject="First Solutions — Registration Verification Code",
            body_text=body,
        )
    except Exception:
        current_app.logger.exception("Failed to send registration OTP email to %s", email)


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
    _enforce_and_set_cooldown(email, cooldown_seconds, flow=_PWD_RESET_FLOW)

    user = User.query.filter_by(email=email).first()
    if user is not None and user.is_active and not user.is_deleted:
        otp = f"{secrets.randbelow(1_000_000):06d}"
        otp_hash = generate_password_hash(otp)
        _store_otp(email, otp_hash, ttl_seconds, flow=_PWD_RESET_FLOW)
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

    user = User.query.filter_by(email=email).first()
    _verify_stored_otp(email, otp, max_attempts, consume=False, flow=_PWD_RESET_FLOW)

    if user is None or not user.is_active or user.is_deleted:
        _delete_otp(email, flow=_PWD_RESET_FLOW)
        db.session.commit()
        abort(400, description="Invalid or expired verification code.")

    if consume:
        _delete_otp(email, flow=_PWD_RESET_FLOW)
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


def request_registration_otp(raw_email: str, full_name: str = "") -> dict[str, Any]:
    """Generate and email a 6-digit OTP to verify a new candidate signup email."""
    email = _normalize_email(raw_email)
    if User.query.filter_by(email=email).first():
        abort(409, description="Email is already registered.")
    if find_duplicate_candidates(email, ""):
        abort(409, description="A candidate profile with this email already exists.")

    ttl_seconds, cooldown_seconds, _ = _otp_config()
    _enforce_and_set_cooldown(email, cooldown_seconds, flow=_REGISTER_FLOW)

    otp = f"{secrets.randbelow(1_000_000):06d}"
    otp_hash = generate_password_hash(otp)
    _store_otp(email, otp_hash, ttl_seconds, flow=_REGISTER_FLOW)
    _send_registration_otp_email(email, full_name, otp, ttl_seconds)

    return {
        "message": f"A 6-digit verification code has been sent to {email}.",
        "expires_in_seconds": ttl_seconds,
        "resend_cooldown_seconds": cooldown_seconds,
    }


def verify_registration_otp(raw_email: str, raw_otp: str, *, consume: bool = False) -> None:
    """Validate (and optionally consume) a 6-digit registration OTP for email."""
    email = _normalize_email(raw_email)
    otp = _normalize_otp(raw_otp)
    _, _, max_attempts = _otp_config()
    _verify_stored_otp(email, otp, max_attempts, consume=consume, flow=_REGISTER_FLOW)
