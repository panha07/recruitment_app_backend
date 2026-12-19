"""Application configuration classes."""

from datetime import timedelta
import importlib.util
import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
INSTANCE_DIR = BASE_DIR / "instance"

# Keep local provider credentials out of source and load them for every app entrypoint.
load_dotenv(BASE_DIR / ".env", override=False)


def _normalize_database_url(raw_url: str) -> str:
    """Normalize PostgreSQL URLs for SQLAlchemy 2.x and installed psycopg2 driver."""
    url = raw_url.strip()
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if (
        url.startswith("postgresql://")
        and importlib.util.find_spec("psycopg") is None
        and importlib.util.find_spec("psycopg2") is not None
    ):
        return "postgresql+psycopg2://" + url[len("postgresql://"):]
    return url


class Config:
    """Base configuration."""

    TESTING = False
    DEBUG = False
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    MAX_CONTENT_LENGTH = int(os.getenv("MAX_CONTENT_LENGTH_MB", "32")) * 1024 * 1024
    AUTO_SYNC_SCHEMA = os.getenv("AUTO_SYNC_SCHEMA", "true").lower() in ("1", "true", "yes")
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(hours=1)
    JWT_REFRESH_TOKEN_EXPIRES = timedelta(days=7)
    JWT_TOKEN_LOCATION = ["headers", "cookies"]
    JWT_REFRESH_COOKIE_NAME = "kindro_refresh_token"
    JWT_REFRESH_COOKIE_PATH = "/api/v1/auth"
    JWT_COOKIE_SAMESITE = "Lax"
    JWT_COOKIE_CSRF_PROTECT = False
    JWT_COOKIE_SECURE = os.getenv("JWT_COOKIE_SECURE", "false").lower() in ("1", "true", "yes")
    TELEGRAM_BOT_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN", "")
    TELEGRAM_DEFAULT_CHAT_ID = os.getenv("TELEGRAM_DEFAULT_CHAT_ID", "")
    TELEGRAM_AUTH_MAX_AGE_SECONDS = int(os.getenv("TELEGRAM_AUTH_MAX_AGE_SECONDS", "86400"))
    TELEGRAM_API_BASE_URL = os.getenv("TELEGRAM_API_BASE_URL", "https://api.telegram.org")
    CONTACT_RECIPIENT_EMAIL = os.getenv("CONTACT_RECIPIENT_EMAIL", "limhoung.charles.sturt@gmail.com")
    SMTP_HOST = os.getenv("SMTP_HOST", "")
    SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
    SMTP_USER = os.getenv("SMTP_USER", "")
    SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "")
    SMTP_FROM_EMAIL = os.getenv("SMTP_FROM_EMAIL", "")
    SMTP_USE_TLS = os.getenv("SMTP_USE_TLS", "true").lower() in ("1", "true", "yes")
    SMTP_USE_SSL = os.getenv("SMTP_USE_SSL", "false").lower() in ("1", "true", "yes")
    IMAGEKIT_PUBLIC_KEY = os.getenv("IMAGEKIT_PUBLIC_KEY", "")
    IMAGEKIT_PRIVATE_KEY = os.getenv("IMAGEKIT_PRIVATE_KEY", "")
    AUTH_LOGIN_LIMIT_ENABLED = os.getenv("AUTH_LOGIN_LIMIT_ENABLED", "true").lower() in (
        "1",
        "true",
        "yes",
    )
    AUTH_LOGIN_MAX_ATTEMPTS = int(os.getenv("AUTH_LOGIN_MAX_ATTEMPTS", "5"))
    AUTH_LOGIN_IP_MAX_ATTEMPTS = int(os.getenv("AUTH_LOGIN_IP_MAX_ATTEMPTS", "15"))
    AUTH_LOGIN_WINDOW_SECONDS = int(os.getenv("AUTH_LOGIN_WINDOW_SECONDS", "900"))
    AUTH_LOGIN_LOCKOUT_SECONDS = int(os.getenv("AUTH_LOGIN_LOCKOUT_SECONDS", "900"))
    AUTH_RATE_LIMIT_TRUST_PROXY = os.getenv("AUTH_RATE_LIMIT_TRUST_PROXY", "false").lower() in (
        "1",
        "true",
        "yes",
    )
    REDIS_URL = os.getenv("REDIS_URL", "")
    REDIS_KEY_PREFIX = os.getenv("REDIS_KEY_PREFIX", "kindro:")
    AUTH_PASSWORD_RESET_OTP_TTL_SECONDS = int(
        os.getenv("AUTH_PASSWORD_RESET_OTP_TTL_SECONDS", "600")
    )
    AUTH_PASSWORD_RESET_RESEND_COOLDOWN_SECONDS = int(
        os.getenv("AUTH_PASSWORD_RESET_RESEND_COOLDOWN_SECONDS", "60")
    )
    AUTH_PASSWORD_RESET_MAX_ATTEMPTS = int(
        os.getenv("AUTH_PASSWORD_RESET_MAX_ATTEMPTS", "5")
    )


class DevelopmentConfig(Config):
    """Development configuration using PostgreSQL when DATABASE_URL is set, else SQLite."""

    DEBUG = True
    SQLALCHEMY_DATABASE_URI = _normalize_database_url(
        os.getenv("DATABASE_URL") or f"sqlite:///{INSTANCE_DIR / 'recruitment.db'}"
    )
    JWT_SECRET_KEY = os.getenv(
        "JWT_SECRET_KEY", "dev-insecure-jwt-secret-key-at-least-32-bytes"
    )


class TestingConfig(Config):
    """Testing configuration using in-memory SQLite."""

    TESTING = True
    AUTH_RATE_LIMIT_TRUST_PROXY = True
    SQLALCHEMY_DATABASE_URI = _normalize_database_url(
        os.getenv("TEST_DATABASE_URL") or "sqlite:///:memory:"
    )
    REDIS_URL = os.getenv("TEST_REDIS_URL", "")
    JWT_SECRET_KEY = "test-jwt-secret-key-at-least-32-bytes"
    TELEGRAM_BOT_TOKEN = ""
    TELEGRAM_DEFAULT_CHAT_ID = ""
    SMTP_HOST = ""
    SMTP_USER = ""
    SMTP_PASSWORD = ""


class ProductionConfig(Config):
    """Production configuration."""

    DEBUG = False
    SQLALCHEMY_DATABASE_URI = os.getenv("DATABASE_URL")
    JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY")

    @classmethod
    def validate(cls) -> None:
        if not cls.SQLALCHEMY_DATABASE_URI:
            raise RuntimeError("DATABASE_URL must be configured in production.")
        secret = cls.JWT_SECRET_KEY or ""
        if len(secret) < 32 or secret.startswith("dev-insecure-"):
            raise RuntimeError("JWT_SECRET_KEY must be at least 32 characters in production.")


CONFIG_MAP = {
    "development": DevelopmentConfig,
    "testing": TestingConfig,
    "production": ProductionConfig,
}


def get_config(config_name: str | None = None) -> type[Config]:
    """Return the config class matching the given name or FLASK_ENV."""
    name = (config_name or os.getenv("FLASK_ENV", "development")).lower()
    return CONFIG_MAP.get(name, DevelopmentConfig)
