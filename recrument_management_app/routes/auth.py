"""Authentication endpoints using JWT access and refresh tokens."""

from flask import Blueprint, abort, g, request, send_file
from flask_jwt_extended import jwt_required

from recrument_management_app.dtos.auth_admin import (
    ForgotPasswordDTO,
    ForgotPasswordResponseDTO,
    LoginDTO,
    MessageResponseDTO,
    RegisterOtpRequestDTO,
    ResetPasswordDTO,
    UserProfileSelfUpdateDTO,
    VerifyResetOtpDTO,
    VerifyResetOtpResponseDTO,
)
from recrument_management_app.security.rbac import load_authenticated_user, require_auth
from recrument_management_app.services.auth_service import (
    attach_refresh_cookie,
    authenticate_user,
    clear_refresh_cookie,
    get_authenticated_profile,
    refresh_access_token,
    remove_user_avatar,
    resolve_avatar_file,
    update_user_avatar,
    update_user_profile,
)
from recrument_management_app.services.password_reset_service import (
    request_password_reset_otp,
    request_registration_otp,
    reset_password_with_otp,
    verify_password_reset_otp,
    verify_registration_otp,
)

auth_bp = Blueprint("auth", __name__)


@auth_bp.post("/login")
def login():
    """Authenticate a user and issue JWT access and refresh tokens."""
    dto = LoginDTO.from_request()
    result = authenticate_user(dto.email, dto.password)
    return attach_refresh_cookie(result.to_response(200), result.refresh_token)


@auth_bp.post("/forgot-password")
def forgot_password():
    """Send a 6-digit password reset OTP email (always returns generic 200 to prevent enumeration)."""
    dto = ForgotPasswordDTO.from_request()
    result = request_password_reset_otp(dto.email)
    return ForgotPasswordResponseDTO(**result).to_response(200)


@auth_bp.post("/verify-reset-otp")
def verify_reset_otp():
    """Validate a 6-digit password reset OTP without consuming it."""
    dto = VerifyResetOtpDTO.from_request()
    verify_password_reset_otp(dto.email, dto.otp, consume=False)
    return VerifyResetOtpResponseDTO(
        valid=True, message="Verification code is valid."
    ).to_response(200)


@auth_bp.post("/reset-password")
def reset_password():
    """Verify 6-digit OTP and reset the user's password."""
    dto = ResetPasswordDTO.from_request()
    reset_password_with_otp(dto.email, dto.otp, dto.new_password)
    return MessageResponseDTO(
        message="Your password has been reset. You can now sign in."
    ).to_response(200)


@auth_bp.post("/request-register-otp")
def request_register_otp():
    """Send a 6-digit registration verification OTP email to confirm signup."""
    dto = RegisterOtpRequestDTO.from_request()
    result = request_registration_otp(dto.email, dto.full_name)
    return ForgotPasswordResponseDTO(**result).to_response(200)


@auth_bp.post("/verify-register-otp")
def verify_register_otp():
    """Validate a 6-digit registration OTP without consuming it."""
    dto = VerifyResetOtpDTO.from_request()
    verify_registration_otp(dto.email, dto.otp, consume=False)
    return VerifyResetOtpResponseDTO(
        valid=True, message="Verification code is valid."
    ).to_response(200)


@auth_bp.post("/refresh")
@jwt_required(refresh=True)
def refresh():
    """Issue a new access token using a valid refresh token (header or HttpOnly cookie)."""
    if not request.headers.get("Authorization") and request.headers.get("X-Requested-With") != "XMLHttpRequest":
        abort(401, description="Missing CSRF header for cookie refresh.")
    user = load_authenticated_user(refresh=True)
    return refresh_access_token(user).to_response(200)


@auth_bp.post("/logout")
def logout():
    """Clear the HttpOnly JWT refresh cookie on sign-out."""
    resp = MessageResponseDTO(message="Signed out.").to_response(200)
    return clear_refresh_cookie(resp)


@auth_bp.get("/me")
@require_auth
def me():
    """Return the authenticated user's profile and effective permissions."""
    return get_authenticated_profile(g.current_user).to_response(200)


@auth_bp.patch("/me")
@require_auth
def update_me():
    """Allow an authenticated user to update their display name or avatar_url."""
    dto = UserProfileSelfUpdateDTO.from_request(allow_empty_body=True)
    return update_user_profile(
        g.current_user,
        full_name=dto.full_name,
        has_full_name=dto.has_field("full_name"),
        avatar_url=dto.avatar_url,
        has_avatar_url=dto.has_field("avatar_url"),
    ).to_response(200)


@auth_bp.post("/me/avatar")
@require_auth
def upload_my_avatar():
    """Upload a profile photo for the authenticated user (multipart image or URL JSON)."""
    if request.files and "file" in request.files:
        result = update_user_avatar(g.current_user, file_storage=request.files["file"])
    else:
        data = request.get_json(silent=True) or {}
        result = update_user_avatar(g.current_user, avatar_url=data.get("avatar_url"))
    return result.to_response(200)


@auth_bp.delete("/me/avatar")
@require_auth
def delete_my_avatar():
    """Remove the authenticated user's profile photo."""
    return remove_user_avatar(g.current_user).to_response(200)


@auth_bp.get("/avatars/<path:filename>")
def get_uploaded_avatar(filename: str):
    """Serve stored user profile images from instance/uploads/avatars."""
    return send_file(resolve_avatar_file(filename))
