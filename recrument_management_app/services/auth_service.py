"""Authentication service for login, token issuance, and profile management."""

from __future__ import annotations

from pathlib import Path
from typing import Any, NoReturn
import uuid

from flask import Response, current_app
from flask_jwt_extended import (
    create_access_token,
    create_refresh_token,
    set_refresh_cookies,
    unset_jwt_cookies,
)
from werkzeug.security import check_password_hash, generate_password_hash

from recrument_management_app.dtos.auth_admin import (
    AuthProfileResponseDTO,
    AvatarResponseDTO,
    LoginResponseDTO,
    RefreshTokenResponseDTO,
    UserProfileResponseDTO,
)
from recrument_management_app.exceptions import (
    AppException,
    BadRequestError,
    ForbiddenError,
    NotFoundError,
    UnauthorizedError,
)
from recrument_management_app.extensions import db
from recrument_management_app.models.foundation import User
from recrument_management_app.models.recruitment import Candidate
from recrument_management_app.security.login_limiter import (
    clear_login_failures,
    enforce_login_rate_limit,
    format_failed_login_message,
    record_login_failure,
)
from recrument_management_app.services.audit import record_audit_log

_DUMMY_PASSWORD_HASH = generate_password_hash("dummy-timing-guard-password")

ALLOWED_AVATAR_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".gif"}
MAX_AVATAR_BYTES = 5 * 1024 * 1024
LOCAL_AVATAR_PREFIX = "/api/v1/auth/avatars/"


def build_token_claims(user: User) -> dict[str, Any]:
    """Build custom JWT claims for an authenticated user."""
    return {
        "role": user.role.name if user.role else None,
        "org_id": user.organization_id,
        "branch_id": user.branch_id,
        "team_id": user.team_id,
        "portal_type": user.portal_type,
        "client_id": user.client_id,
        "candidate_id": user.candidate_id,
    }


def issue_auth_tokens(user: User) -> tuple[str, str]:
    """Create JWT access and refresh tokens for the given user."""
    claims = build_token_claims(user)
    identity = str(user.id)
    access_token = create_access_token(identity=identity, additional_claims=claims)
    refresh_token = create_refresh_token(identity=identity, additional_claims=claims)
    return access_token, refresh_token


def attach_refresh_cookie(response: Response, refresh_token: str) -> Response:
    """Store the long-lived refresh token in an HttpOnly cookie on auth responses."""
    set_refresh_cookies(response, refresh_token)
    return response


def clear_refresh_cookie(response: Response) -> Response:
    """Clear any JWT refresh cookie on sign-out."""
    unset_jwt_cookies(response)
    return response


def _fail_login(
    identifier: str,
    message: str,
    exc_cls: type[AppException] = UnauthorizedError,
    *,
    scope: str = "account",
    user_id: int | None = None,
) -> NoReturn:
    limit_state = record_login_failure(identifier, scope=scope, user_id=user_id)
    raise exc_cls(format_failed_login_message(message, limit_state))


def _sync_candidate_profile(
    user: User,
    *,
    full_name: str | None = None,
    avatar_url: str | None = None,
) -> None:
    if user.candidate_id is None:
        return
    candidate = db.session.get(Candidate, user.candidate_id)
    if candidate is None:
        return
    if full_name is not None:
        candidate.full_name = full_name
    if avatar_url is not None:
        candidate.avatar_url = avatar_url


def _apply_avatar_change(user: User, next_avatar: str) -> None:
    if next_avatar != user.avatar_url:
        delete_old_local_avatar(user.avatar_url)
    user.avatar_url = next_avatar
    _sync_candidate_profile(user, avatar_url=next_avatar)


def _has_valid_image_signature(ext: str, header: bytes) -> bool:
    if ext == ".png":
        return header.startswith(b"\x89PNG\r\n\x1a\n")
    if ext in (".jpg", ".jpeg"):
        return header.startswith(b"\xff\xd8\xff")
    if ext == ".gif":
        return header.startswith(b"GIF87a") or header.startswith(b"GIF89a")
    if ext == ".webp":
        return header.startswith(b"RIFF") and header[8:12] == b"WEBP"
    return False


def _save_uploaded_avatar(user_id: int, file_storage) -> str:
    raw_name = (file_storage.filename or "").strip()
    if not raw_name:
        raise BadRequestError("Image filename is required.")
    ext = Path(raw_name).suffix.lower()
    if ext not in ALLOWED_AVATAR_EXTENSIONS:
        raise BadRequestError("Choose a PNG, JPG, WEBP, or GIF image.")
    data = file_storage.stream.read(MAX_AVATAR_BYTES + 1)
    if not data:
        raise BadRequestError("Uploaded image file is empty.")
    if len(data) > MAX_AVATAR_BYTES:
        raise BadRequestError("Profile image must be 5 MB or smaller.")
    if not _has_valid_image_signature(ext, data[:16]):
        raise BadRequestError("Uploaded file content does not match the selected image format.")

    root = avatars_dir()
    root.mkdir(parents=True, exist_ok=True)
    dest_name = f"user_{user_id}_{uuid.uuid4().hex[:10]}{ext}"
    (root / dest_name).write_bytes(data)
    return f"{LOCAL_AVATAR_PREFIX}{dest_name}"


def authenticate_user(email: str, password: str) -> LoginResponseDTO:
    """Authenticate a user by email/password, enforce rate limits, and issue JWT tokens."""
    normalized_email = (email or "").strip().lower()
    enforce_login_rate_limit(normalized_email, scope="account")

    user = User.query.filter_by(email=normalized_email).first()
    if user is None or user.is_deleted:
        check_password_hash(_DUMMY_PASSWORD_HASH, password or "")
        _fail_login(normalized_email, "Invalid email or password.")

    if not user.check_password(password or ""):
        _fail_login(normalized_email, "Invalid email or password.", user_id=user.id)

    if not user.is_active:
        _fail_login(normalized_email, "User account is inactive.", ForbiddenError, user_id=user.id)

    clear_login_failures(normalized_email, scope="account")
    access_token, refresh_token = issue_auth_tokens(user)

    record_audit_log(
        entity_type="user",
        action="login",
        entity_id=user.id,
        actor_user_id=user.id,
    )
    db.session.commit()

    return LoginResponseDTO.from_user(user, access_token, refresh_token)


def refresh_access_token(user: User) -> RefreshTokenResponseDTO:
    """Issue a fresh JWT access token for a validated refresh-token user."""
    access_token = create_access_token(
        identity=str(user.id), additional_claims=build_token_claims(user)
    )
    return RefreshTokenResponseDTO(access_token=access_token, user=user.to_dict())


def get_authenticated_profile(user: User) -> AuthProfileResponseDTO:
    """Return profile and role permissions for the current authenticated user."""
    return AuthProfileResponseDTO.from_user(user)


def avatars_dir() -> Path:
    """Return the resolved local avatar upload directory."""
    return (Path(current_app.instance_path) / "uploads" / "avatars").resolve()


def delete_old_local_avatar(avatar_url: str | None) -> None:
    """Remove an old locally uploaded avatar file if it resides inside the avatars directory."""
    if not avatar_url or not avatar_url.startswith(LOCAL_AVATAR_PREFIX):
        return
    filename = Path(avatar_url.removeprefix(LOCAL_AVATAR_PREFIX)).name
    if not filename:
        return
    root = avatars_dir()
    target = (root / filename).resolve()
    try:
        target.relative_to(root)
    except ValueError:
        return
    if target.is_file():
        target.unlink(missing_ok=True)


def _commit_user_profile_action(user: User, action: str) -> None:
    record_audit_log(
        entity_type="user",
        action=action,
        entity_id=user.id,
        actor_user_id=user.id,
    )
    db.session.commit()


def update_user_profile(
    user: User,
    *,
    full_name: str | None = None,
    has_full_name: bool = False,
    avatar_url: str | None = None,
    has_avatar_url: bool = False,
) -> UserProfileResponseDTO:
    """Update the authenticated user's display name and/or avatar_url."""
    if has_full_name:
        next_name = str(full_name or "").strip()
        if len(next_name) < 2:
            raise BadRequestError("full_name must be at least 2 characters.")
        user.full_name = next_name
        _sync_candidate_profile(user, full_name=next_name)

    if has_avatar_url:
        _apply_avatar_change(user, str(avatar_url or "").strip()[:500])

    _commit_user_profile_action(user, "update_profile")
    return UserProfileResponseDTO(user=user.to_dict())


def update_user_avatar(
    user: User,
    *,
    file_storage=None,
    avatar_url: str | None = None,
) -> AvatarResponseDTO:
    """Persist an uploaded avatar image or remote avatar_url for the authenticated user."""
    if file_storage is not None:
        next_avatar = _save_uploaded_avatar(user.id, file_storage)
    else:
        next_avatar = str(avatar_url or "").strip()[:500]
        if not next_avatar:
            raise BadRequestError("Provide an image file or avatar_url.")

    _apply_avatar_change(user, next_avatar)
    _commit_user_profile_action(user, "upload_avatar")
    return AvatarResponseDTO(avatar_url=user.avatar_url, user=user.to_dict())


def remove_user_avatar(user: User) -> AvatarResponseDTO:
    """Remove the authenticated user's profile photo."""
    _apply_avatar_change(user, "")
    _commit_user_profile_action(user, "delete_avatar")
    return AvatarResponseDTO(avatar_url="", user=user.to_dict())


def resolve_avatar_file(filename: str) -> Path:
    """Resolve and validate a stored avatar image path inside instance/uploads/avatars."""
    safe_name = Path(filename).name
    root = avatars_dir()
    target = (root / safe_name).resolve()
    try:
        target.relative_to(root)
    except ValueError as exc:
        raise NotFoundError("Avatar not found.") from exc
    if not target.is_file():
        raise NotFoundError("Avatar not found.")
    return target
