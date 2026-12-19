"""Application factory for the recruitment management Flask API."""

import click
from flask import Flask, jsonify

from recrument_management_app.config import INSTANCE_DIR, ProductionConfig, get_config
from recrument_management_app.errors import register_error_handlers
from recrument_management_app.extensions import db, jwt
from recrument_management_app.openapi import (
    SWAGGER_URL,
    create_swagger_ui_blueprint,
    docs_bp,
)
from recrument_management_app.routes.admin import admin_bp
from recrument_management_app.routes.auth import auth_bp
from recrument_management_app.routes.blog import blog_bp
from recrument_management_app.routes.crm import crm_bp
from recrument_management_app.routes.finance import finance_bp
from recrument_management_app.routes.health import health_bp
from recrument_management_app.routes.operations import operations_bp
from recrument_management_app.routes.portals import portals_bp
from recrument_management_app.routes.recruitment import recruitment_bp
from recrument_management_app.routes.selection import selection_bp
from recrument_management_app.routes.soft_delete import soft_delete_bp
from recrument_management_app.routes.telegram import telegram_bp
from recrument_management_app.seed import (
    seed_bulk_jobs,
    seed_defaults,
    seed_demo_data,
    seed_extended_demo_data,
)
from recrument_management_app.services.soft_delete import ensure_soft_delete_columns


def _register_jwt_error_handlers() -> None:
    """Return consistent JSON responses for JWT auth errors."""

    @jwt.unauthorized_loader
    def handle_missing_token(reason: str):
        return jsonify({"error": "Unauthorized", "message": reason, "status": 401}), 401

    @jwt.invalid_token_loader
    def handle_invalid_token(reason: str):
        return jsonify({"error": "Unauthorized", "message": reason, "status": 401}), 401

    @jwt.expired_token_loader
    def handle_expired_token(_jwt_header, _jwt_payload):
        return (
            jsonify(
                {
                    "error": "Unauthorized",
                    "message": "Token has expired.",
                    "status": 401,
                }
            ),
            401,
        )


def _register_cli_commands(app: Flask) -> None:
    """Register Flask CLI helper commands."""

    @app.cli.command("init-db")
    def init_db_command() -> None:
        """Create all database tables and ensure soft-delete columns exist."""
        db.create_all()
        ensure_soft_delete_columns()
        click.echo("Initialized the database.")

    @app.cli.command("seed-db")
    @click.option("--demo", is_flag=True, help="Also seed sample clients, locations, public jobs, and candidates.")
    def seed_db_command(demo: bool) -> None:
        """Create tables and seed default roles, permissions, org, and admin user."""
        db.create_all()
        ensure_soft_delete_columns()
        seed_defaults()
        click.echo("Seeded database defaults (admin@agency.local / Admin123!).")
        if demo:
            counts = seed_demo_data()
            click.echo(f"Seeded demo data: {counts}")

    @app.cli.command("seed-demo")
    def seed_demo_command() -> None:
        """Seed sample clients, agreements, locations, public jobs, and candidates."""
        db.create_all()
        ensure_soft_delete_columns()
        counts = seed_demo_data()
        click.echo(
            f"Seeded demo data ({counts['jobs']} jobs, {counts['clients']} clients, {counts['candidates']} candidates). "
            "Candidate login: candidate@agency.local / Candidate123!"
        )

    @app.cli.command("seed-jobs")
    @click.option("--count", default=500, show_default=True, type=int, help="Number of test jobs to seed.")
    def seed_jobs_command(count: int) -> None:
        """Seed bulk test job records across departments, locations, and statuses."""
        db.create_all()
        ensure_soft_delete_columns()
        result = seed_bulk_jobs(count=count)
        click.echo(
            f"Seeded {result['created']} new test jobs "
            f"(total jobs: {result['total_jobs']}, public jobs: {result['public_jobs']})."
        )

    @app.cli.command("seed-all")
    @click.option("--jobs", default=500, show_default=True, type=int, help="Number of bulk test jobs to ensure.")
    def seed_all_command(jobs: int) -> None:
        """Seed admin/staff users, CRM, ATS pipeline, finance, operations, and bulk jobs."""
        db.create_all()
        ensure_soft_delete_columns()
        summary = seed_extended_demo_data()
        bulk = seed_bulk_jobs(count=jobs)
        click.echo(f"Seeded all tables: {summary}")
        click.echo(
            f"Bulk jobs: created={bulk['created']}, total_jobs={bulk['total_jobs']}, public_jobs={bulk['public_jobs']}"
        )


def create_app(config_name: str | None = None) -> Flask:
    """Create and configure the Flask API application."""
    INSTANCE_DIR.mkdir(parents=True, exist_ok=True)

    cfg_cls = get_config(config_name)
    if cfg_cls is ProductionConfig:
        ProductionConfig.validate()

    app = Flask(__name__)
    app.config.from_object(cfg_cls)
    app.json.sort_keys = False

    db.init_app(app)
    jwt.init_app(app)
    _register_jwt_error_handlers()

    # Ensure all models are imported before create_all()
    from recrument_management_app import models  # noqa: F401

    register_error_handlers(app)

    # Health, Swagger/OpenAPI Docs & v1 APIs
    app.register_blueprint(health_bp, url_prefix="/api")
    app.register_blueprint(docs_bp, url_prefix="/api")
    app.register_blueprint(create_swagger_ui_blueprint(), url_prefix=SWAGGER_URL)
    app.register_blueprint(blog_bp, url_prefix="/api/v1")
    app.register_blueprint(auth_bp, url_prefix="/api/v1/auth")
    app.register_blueprint(admin_bp, url_prefix="/api/v1")
    app.register_blueprint(crm_bp, url_prefix="/api/v1")
    app.register_blueprint(recruitment_bp, url_prefix="/api/v1")
    app.register_blueprint(selection_bp, url_prefix="/api/v1")
    app.register_blueprint(finance_bp, url_prefix="/api/v1")
    app.register_blueprint(portals_bp, url_prefix="/api/v1")
    app.register_blueprint(operations_bp, url_prefix="/api/v1")
    app.register_blueprint(soft_delete_bp, url_prefix="/api/v1")
    app.register_blueprint(telegram_bp, url_prefix="/api/v1")

    _register_cli_commands(app)

    # Apply missing tables and additive compatibility columns before requests hit existing databases.
    if app.config.get("AUTO_SYNC_SCHEMA", True):
        with app.app_context():
            if not app.config.get("TESTING"):
                db.create_all()
            ensure_soft_delete_columns()

    return app
