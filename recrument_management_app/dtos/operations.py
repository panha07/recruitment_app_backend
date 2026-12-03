"""Request DTOs for Operations & Analytics endpoints."""

from dataclasses import dataclass
from datetime import datetime

from recrument_management_app.dtos.base import RequestDTO, dto_field
from recrument_management_app.services.state_machine import TASK_PRIORITIES


@dataclass
class TaskCreateDTO(RequestDTO):
    title: str = dto_field(required=True, strip=True, non_empty=True)
    description: str = dto_field(default="")
    assigned_to_id: int | None = dto_field(default=None)
    entity_type: str = dto_field(default="")
    entity_id: int | None = dto_field(default=None)
    priority: str = dto_field(default="medium", choices=TASK_PRIORITIES)
    due_at: datetime | None = dto_field(default=None)


@dataclass
class TaskUpdateDTO(RequestDTO):
    title: str | None = dto_field(default=None, strip=True, non_empty=True)
    description: str | None = dto_field(default=None)
    priority: str | None = dto_field(default=None, choices=TASK_PRIORITIES)
    status: str | None = dto_field(default=None)
    due_at: datetime | None = dto_field(default=None)
