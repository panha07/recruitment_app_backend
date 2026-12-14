"""Authentication endpoints using JWT access and refresh tokens."""

from pathlib import Path
import uuid

from flask import Blueprint, abort, current_app, g, jsonify, request, send_file
from flask_jwt_extended import create_access_token, create_refresh_token, jwt_required
from werkzeug.security import check_password_hash, generate_password_hash

from recrument_management_app.dtos.auth_admin import (
    ForgotPasswordDTO,
    LoginDTO,
    ResetPasswordDTO,
    VerifyResetOtpDTO,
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
from recrument_management_app.security.rbac import load_authenticated_user, require_auth
from recrument_management_app.services.audit import record_audit_log
from recrument_management_app.services.password_reset_service import (
    request_password_reset_otp,
    reset_password_with_otp,
    verify_password_reset_otp,
)

auth_bp = Blueprint("auth", __name__)
_DUMMY_PASSWORD_HASH = generate_password_hash("dummy-timing-guard-password")


def _build_token_claims(user: User) -> dict:
    return {
        "role": user.role.name if user.role else None,
        "org_id": user.organization_id,
        "branch_id": user.branch_id,
        "team_id": user.team_id,
        "portal_type": user.portal_type,
        "client_id": user.client_id,
        "candidate_id": user.candidate_id,
    }


@auth_bp.post("/login")
def login():
    """Authenticate a user and issue JWT access and refresh tokens."""
    dto = LoginDTO.from_request()
    enforce_login_rate_limit(dto.email, scope="account")

    user = User.query.filter_by(email=dto.email).first()
    if user is None:
        check_password_hash(_DUMMY_PASSWORD_HASH, dto.password)
        limit_state = record_login_failure(dto.email, scope="account")
        abort(
            401,
            description=format_failed_login_message("Invalid email or password.", limit_state),
        )
    if not user.check_password(dto.password):
        limit_state = record_login_failure(dto.email, scope="account", user_id=user.id)
        abort(
            401,
            description=format_failed_login_message("Invalid email or password.", limit_state),
        )
    if not user.is_active:
        limit_state = record_login_failure(dto.email, scope="account", user_id=user.id)
        abort(
            403,
            description=format_failed_login_message("User account is inactive.", limit_state),
        )

    clear_login_failures(dto.email, scope="account")

    claims = _build_token_claims(user)
    identity = str(user.id)
    access_token = create_access_token(identity=identity, additional_claims=claims)
    refresh_token = create_refresh_token(identity=identity, additional_claims=claims)

    record_audit_log(
        entity_type="user",
        entity_id=user.id,
        action="login",
        actor_user_id=user.id,
    )
    db.session.commit()

    return (
        jsonify(
            {
                "access_token": access_token,
                "refresh_token": refresh_token,
                "user": user.to_dict(),
            }
        ),
        200,
    )


@auth_bp.post("/forgot-password")
def forgot_password():
    """Send a 6-digit password reset OTP email (always returns generic 200 to prevent enumeration)."""
    dto = ForgotPasswordDTO.from_request()
    result = request_password_reset_otp(dto.email)
    return jsonify(result), 200


@auth_bp.post("/verify-reset-otp")
def verify_reset_otp():
    """Validate a 6-digit password reset OTP without consuming it."""
    dto = VerifyResetOtpDTO.from_request()
    verify_password_reset_otp(dto.email, dto.otp, consume=False)
    return jsonify({"valid": True, "message": "Verification code is valid."}), 200


@auth_bp.post("/reset-password")
def reset_password():
    """Verify 6-digit OTP and reset the user's password."""
    dto = ResetPasswordDTO.from_request()
    reset_password_with_otp(dto.email, dto.otp, dto.new_password)
    return jsonify({"message": "Your password has been reset. You can now sign in."}), 200


@auth_bp.post("/refresh")
@jwt_required(refresh=True)
def refresh():
    """Issue a new access token using a valid refresh token."""
    user = load_authenticated_user(refresh=True)
    access_token = create_access_token(
        identity=str(user.id), additional_claims=_build_token_claims(user)
    )
    return jsonify({"access_token": access_token}), 200


@auth_bp.get("/me")
@require_auth
def me():
    """Return the authenticated user's profile and effective permissions."""
    user: User = g.current_user
    return (
        jsonify(
            {
                "user": user.to_dict(),
                "permissions": user.role.to_dict(include_permissions=True)["permissions"]
                if user.role
                else [],
            }
        ),
        200,
    )


ALLOWED_AVATAR_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".gif"}
MAX_AVATAR_BYTES = 5 * 1024 * 1024
LOCAL_AVATAR_PREFIX = "/api/v1/auth/avatars/"


def _avatars_dir() -> Path:
    return (Path(current_app.instance_path) / "uploads" / "avatars").resolve()


def _delete_old_local_avatar(avatar_url: str | None) -> None:
    if not avatar_url or not avatar_url.startswith(LOCAL_AVATAR_PREFIX):
        return
    filename = Path(avatar_url.removeprefix(LOCAL_AVATAR_PREFIX)).name
    if not filename:
        return
    target = (_avatars_dir() / filename).resolve()
    try:
        target.relative_to(_avatars_dir())
    except ValueError:
        return
    if target.is_file():
        target.unlink(missing_ok=True)


@auth_bp.patch("/me")
@require_auth
def update_me():
    """Allow an authenticated user to update their display name or avatar_url."""
    user: User = g.current_user
    data = request.get_json(silent=True) or {}
    if "full_name" in data:
        next_name = str(data.get("full_name") or "").strip()
        if len(next_name) < 2:
            abort(400, description="full_name must be at least 2 characters.")
        user.full_name = next_name
        if user.candidate_id is not None:
            cand = db.session.get(Candidate, user.candidate_id)
            if cand is not None:
                cand.full_name = next_name
    if "avatar_url" in data:
        next_avatar = str(data.get("avatar_url") or "").strip()[:500]
        if next_avatar != user.avatar_url:
            _delete_old_local_avatar(user.avatar_url)
        user.avatar_url = next_avatar
        if user.candidate_id is not None:
            cand = db.session.get(Candidate, user.candidate_id)
            if cand is not None:
                cand.avatar_url = next_avatar

    record_audit_log("user", "update_profile", user.id, actor_user_id=user.id)
    db.session.commit()
    return jsonify({"user": user.to_dict()}), 200


@auth_bp.post("/me/avatar")
@require_auth
def upload_my_avatar():
    """Upload a profile photo for the authenticated user (multipart image or URL JSON)."""
    user: User = g.current_user
    next_avatar = ""

    if request.files and "file" in request.files:
        file_storage = request.files["file"]
        raw_name = (file_storage.filename or "").strip()
        if not raw_name:
            abort(400, description="Image filename is required.")
        ext = Path(raw_name).suffix.lower()
        if ext not in ALLOWED_AVATAR_EXTENSIONS:
            abort(400, description="Choose a PNG, JPG, WEBP, or GIF image.")
        data = file_storage.read()
        if not data:
            abort(400, description="Uploaded image file is empty.")
        if len(data) > MAX_AVATAR_BYTES:
            abort(400, description="Profile image must be 5 MB or smaller.")

        avatars_dir = _avatars_dir()
        avatars_dir.mkdir(parents=True, exist_ok=True)
        dest_name = f"user_{user.id}_{uuid.uuid4().hex[:10]}{ext}"
        (avatars_dir / dest_name).write_bytes(data)
        _delete_old_local_avatar(user.avatar_url)
        next_avatar = f"{LOCAL_AVATAR_PREFIX}{dest_name}"
    else:
        data = request.get_json(silent=True) or {}
        next_avatar = str(data.get("avatar_url") or "").strip()[:500]
        if not next_avatar:
            abort(400, description="Provide an image file or avatar_url.")
        if next_avatar != user.avatar_url:
            _delete_old_local_avatar(user.avatar_url)

    user.avatar_url = next_avatar
    if user.candidate_id is not None:
        cand = db.session.get(Candidate, user.candidate_id)
        if cand is not None:
            cand.avatar_url = next_avatar

    record_audit_log("user", "upload_avatar", user.id, actor_user_id=user.id)
    db.session.commit()
    return jsonify({"avatar_url": user.avatar_url, "user": user.to_dict()}), 200


@auth_bp.delete("/me/avatar")
@require_auth
def delete_my_avatar():
    """Remove the authenticated user's profile photo."""
    user: User = g.current_user
    _delete_old_local_avatar(user.avatar_url)
    user.avatar_url = ""
    if user.candidate_id is not None:
        cand = db.session.get(Candidate, user.candidate_id)
        if cand is not None:
            cand.avatar_url = ""

    record_audit_log("user", "delete_avatar", user.id, actor_user_id=user.id)
    db.session.commit()
    return jsonify({"avatar_url": "", "user": user.to_dict()}), 200


@auth_bp.get("/avatars/<path:filename>")
def get_uploaded_avatar(filename: str):
    """Serve stored user profile images from instance/uploads/avatars."""
    safe_name = Path(filename).name
    avatars_dir = _avatars_dir()
    target = (avatars_dir / safe_name).resolve()
    try:
        target.relative_to(avatars_dir)
    except ValueError:
        abort(404, description="Avatar not found.")
    if not target.is_file():
        abort(404, description="Avatar not found.")
    return send_file(target)
