"""Request and Response DTOs for Auth & Administration endpoints."""

from dataclasses import dataclass
from typing import Any

from recrument_management_app.dtos.base import RequestDTO, dto_field


@dataclass
class LoginDTO(RequestDTO):
    email: str = dto_field(required=True, strip=True, lower=True)
    password: str = dto_field(required=True)


@dataclass
class ForgotPasswordDTO(RequestDTO):
    email: str = dto_field(required=True, strip=True, lower=True, non_empty=True)


@dataclass
class VerifyResetOtpDTO(RequestDTO):
    email: str = dto_field(required=True, strip=True, lower=True, non_empty=True)
    otp: str = dto_field(required=True, strip=True, non_empty=True)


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
