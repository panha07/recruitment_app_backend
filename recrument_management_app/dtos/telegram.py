"""Request DTOs for Telegram authentication, channel routing, and CV dispatch."""

from dataclasses import dataclass

from recrument_management_app.dtos.base import RequestDTO, dto_field


@dataclass
class TelegramLoginDTO(RequestDTO):
    id: int = dto_field(required=True)
    auth_date: int = dto_field(required=True)
    hash: str = dto_field(required=True, strip=True, non_empty=True)
    first_name: str = dto_field(default="")
    last_name: str = dto_field(default="")
    username: str = dto_field(default="", strip=True)
    photo_url: str = dto_field(default="")


@dataclass
class TelegramRegisterDTO(TelegramLoginDTO):
    email: str | None = dto_field(default=None, strip=True, lower=True)
    phone: str = dto_field(default="")
    location: str = dto_field(default="")
    current_position: str = dto_field(default="")
    experience_years: int = dto_field(default=0, min_value=0)
    skills: list[str] = dto_field(default_factory=list)
    cv_filename: str | None = dto_field(default=None, strip=True)
    cv_storage_key: str | None = dto_field(default=None, strip=True)
    consent_given: bool = dto_field(default=True)


@dataclass
class TelegramChannelCreateDTO(RequestDTO):
    job_category: str = dto_field(required=True, strip=True, non_empty=True)
    chat_id: str = dto_field(required=True, strip=True, non_empty=True)
    topic_thread_id: int | None = dto_field(default=None)
    description: str = dto_field(default="")
    is_active: bool = dto_field(default=True)


@dataclass
class TelegramChannelUpdateDTO(RequestDTO):
    job_category: str | None = dto_field(default=None, strip=True, non_empty=True)
    chat_id: str | None = dto_field(default=None, strip=True, non_empty=True)
    topic_thread_id: int | None = dto_field(default=None)
    description: str | None = dto_field(default=None)
    is_active: bool | None = dto_field(default=None)
