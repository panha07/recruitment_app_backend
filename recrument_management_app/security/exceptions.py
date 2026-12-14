"""Security-specific HTTP exceptions."""

from __future__ import annotations

import math

from werkzeug.exceptions import HTTPException


def format_wait_duration(seconds: int) -> str:
    """Format lockout wait duration cleanly for error messages."""
    seconds = max(1, int(seconds))
    if seconds >= 60:
        minutes = math.ceil(seconds / 60)
        return f"{minutes} minute" if minutes == 1 else f"{minutes} minutes"
    return f"{seconds} second" if seconds == 1 else f"{seconds} seconds"


class LoginRateLimitError(HTTPException):
    """HTTP 429 error raised when login attempts exceed the allowed threshold."""

    code = 429
    name = "Too Many Requests"

    def __init__(
        self,
        retry_after_seconds: int,
        scope: str = "account",
        description: str | None = None,
    ) -> None:
        self.retry_after_seconds = max(1, int(retry_after_seconds))
        self.scope = scope
        if description is None:
            wait_label = format_wait_duration(self.retry_after_seconds)
            target_label = "this network" if scope == "ip" else "this account"
            description = (
                f"Too many failed login attempts for {target_label}. Please try again in {wait_label}."
            )
        super().__init__(description=description)
