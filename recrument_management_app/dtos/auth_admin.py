"""Request and Response DTOs for Auth & Administration endpoints."""

from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

from recrument_management_app.dtos.base import RequestDTO, ResponseDTO, dto_field

if TYPE_CHECKING:
    from recrument_management_app.models.foundation import User


@dataclass
class LoginDTO(RequestDTO):
    email: str = dto_field(required=True, strip=True, lower=True)
    password: str = dto_field(required=True)


@dataclass
class ForgotPasswordDTO(RequestDTO):
    email: str = dto_field(required=True, strip=True, lower=True, non_empty=True)


@dataclass
class RegisterOtpRequestDTO(RequestDTO):
    email: str = dto_field(required=True, strip=True, lower=True, non_empty=True)
    full_name: str = dto_field(default="", strip=True)


@dataclass
class VerifyResetOtpDTO(RequestDTO):
    email: str = dto_field(required=True, strip=True, lower=True, non_empty=True)
    otp: str = dto_field(required=True, strip=True, non_empty=True)


@dataclass
class UserProfileSelfUpdateDTO(RequestDTO):
    full_name: str | None = dto_field(default=None, strip=True)
    avatar_url: str | None = dto_field(default=None, strip=True)


@dataclass
class ResetPasswordDTO(RequestDTO):
    email: str = dto_field(required=True, strip=True, lower=True, non_empty=True)
    otp: str = dto_field(required=True, strip=True, non_empty=True)
    new_password: str = dto_field(required=True, non_empty=True)


@dataclass
class OrganizationUpdateDTO(RequestDTO):
    name: str | None = dto_field(default=None, strip=True, non_empty=True)
    currency: str | None = dto_field(default=None, strip=True)
    default_tax_rate: float | None = dto_field(default=None, min_value=0.0)
    settings_json: dict[str, Any] | None = dto_field(default=None, alias="settings")


@dataclass
class BranchCreateDTO(RequestDTO):
    name: str = dto_field(required=True, strip=True, non_empty=True)
    code: str = dto_field(required=True, strip=True, non_empty=True)
    organization_id: int | None = dto_field(default=None)
    location: str = dto_field(default="")
    is_active: bool = dto_field(default=True)


@dataclass
class BranchUpdateDTO(RequestDTO):
    name: str | None = dto_field(default=None, strip=True, non_empty=True)
    location: str | None = dto_field(default=None)
    is_active: bool | None = dto_field(default=None)


@dataclass
class DepartmentCreateDTO(RequestDTO):
    name: str = dto_field(required=True, strip=True, non_empty=True)
    code: str = dto_field(required=True, strip=True, non_empty=True)
    organization_id: int | None = dto_field(default=None)
    is_active: bool = dto_field(default=True)


@dataclass
class TeamCreateDTO(RequestDTO):
    name: str = dto_field(required=True, strip=True, non_empty=True)
    organization_id: int | None = dto_field(default=None)
    branch_id: int | None = dto_field(default=None)
    manager_id: int | None = dto_field(default=None)
    is_active: bool = dto_field(default=True)


@dataclass
class UserCreateDTO(RequestDTO):
    email: str = dto_field(required=True, strip=True, lower=True)
    password: str = dto_field(required=True, non_empty=True)
    full_name: str = dto_field(required=True, strip=True, non_empty=True)
    role_id: int = dto_field(required=True)
    organization_id: int | None = dto_field(default=None)
    branch_id: int | None = dto_field(default=None)
    department_id: int | None = dto_field(default=None)
    team_id: int | None = dto_field(default=None)
    portal_type: str = dto_field(default="staff", choices=("staff", "client", "candidate"))
    client_id: int | None = dto_field(default=None)
    candidate_id: int | None = dto_field(default=None)
    is_active: bool = dto_field(default=True)


@dataclass
class UserUpdateDTO(RequestDTO):
    full_name: str | None = dto_field(default=None, strip=True, non_empty=True)
    password: str | None = dto_field(default=None, non_empty=True)
    branch_id: int | None = dto_field(default=None)
    department_id: int | None = dto_field(default=None)
    team_id: int | None = dto_field(default=None)
    role_id: int | None = dto_field(default=None)
    is_active: bool | None = dto_field(default=None)


@dataclass
class RoleCreateDTO(RequestDTO):
    name: str = dto_field(required=True, strip=True, lower=True, non_empty=True)
    description: str = dto_field(default="", strip=True)
    permissions: list[dict[str, Any]] = dto_field(default_factory=list)


@dataclass
class RoleUpdateDTO(RequestDTO):
    name: str | None = dto_field(default=None, strip=True, lower=True, non_empty=True)
    description: str | None = dto_field(default=None, strip=True)


@dataclass
class RolePermissionsUpdateDTO(RequestDTO):
    permissions: list[dict[str, Any]] = dto_field(required=True)


@dataclass
class MasterDataCreateDTO(RequestDTO):
    category: str = dto_field(required=True, strip=True, non_empty=True)
    code: str = dto_field(required=True, strip=True, non_empty=True)
    label: str = dto_field(required=True, strip=True, non_empty=True)
    is_active: bool = dto_field(default=True)


@dataclass
class MasterDataUpdateDTO(RequestDTO):
    label: str | None = dto_field(default=None, strip=True, non_empty=True)
    is_active: bool | None = dto_field(default=None)


# --- Response DTOs ---


@dataclass(frozen=True)
class LoginResponseDTO(ResponseDTO):
    """Response payload for authenticated login endpoints."""

    access_token: str
    refresh_token: str
    user: dict[str, Any]

    @classmethod
    def from_user(
        cls,
        user: "User",
        access_token: str,
        refresh_token: str,
    ) -> "LoginResponseDTO":
        return cls(
            access_token=access_token,
            refresh_token=refresh_token,
            user=user.to_dict(),
        )


@dataclass(frozen=True)
class RefreshTokenResponseDTO(ResponseDTO):
    """Response payload for JWT token refresh."""

    access_token: str
    user: dict[str, Any]


@dataclass(frozen=True)
class AuthProfileResponseDTO(ResponseDTO):
    """Response payload for current authenticated user and effective permissions."""

    user: dict[str, Any]
    permissions: list[dict[str, Any]]

    @classmethod
    def from_user(cls, user: "User") -> "AuthProfileResponseDTO":
        permissions = (
            user.role.to_dict(include_permissions=True)["permissions"]
            if user.role
            else []
        )
        return cls(user=user.to_dict(), permissions=permissions)


@dataclass(frozen=True)
class UserProfileResponseDTO(ResponseDTO):
    """Response payload wrapping an updated user profile."""

    user: dict[str, Any]


@dataclass(frozen=True)
class AvatarResponseDTO(ResponseDTO):
    """Response payload for profile avatar upload or deletion."""

    avatar_url: str
    user: dict[str, Any]


@dataclass(frozen=True)
class MessageResponseDTO(ResponseDTO):
    """Generic message response payload."""

    message: str


@dataclass(frozen=True)
class VerifyResetOtpResponseDTO(ResponseDTO):
    """Response payload for password-reset OTP verification."""

    valid: bool
    message: str


@dataclass(frozen=True)
class ForgotPasswordResponseDTO(ResponseDTO):
    """Response payload for forgot-password OTP requests."""

    message: str
    expires_in_seconds: int
    resend_cooldown_seconds: int
