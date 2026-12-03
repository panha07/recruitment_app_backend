"""Request DTOs for AI Job Description / Requirement generation and JD/JR file parsing."""

from dataclasses import dataclass

from recrument_management_app.dtos.base import RequestDTO, dto_field


@dataclass
class AiJobGenerateDTO(RequestDTO):
    title: str = dto_field(required=True, strip=True, non_empty=True)
    department: str = dto_field(default="", strip=True)
    experience_years: int = dto_field(default=0, min_value=0)
    employment_type: str = dto_field(default="full_time")
    location: str = dto_field(default="")
    province_city: str = dto_field(default="")
    key_skills: list[str] = dto_field(default_factory=list)
    notes: str = dto_field(default="")
    mode: str = dto_field(default="both", choices=("both", "description", "requirements"))


@dataclass
class AiJobParseTextDTO(RequestDTO):
    jd_text: str = dto_field(default="")
    jr_text: str = dto_field(default="")
