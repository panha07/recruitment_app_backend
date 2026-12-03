"""Recruitment API resource blueprints."""

from recrument_management_app.routes.crud import create_crud_blueprint

jobs_bp = create_crud_blueprint(
    name="jobs",
    store_key="jobs",
    required_fields=("title", "department"),
    defaults={"status": "open", "location": "remote", "description": ""},
)

candidates_bp = create_crud_blueprint(
    name="candidates",
    store_key="candidates",
    required_fields=("name", "email"),
    defaults={"stage": "applied", "job_id": None, "notes": ""},
)
