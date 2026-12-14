"""Telegram endpoints: Telegram Register/Login/Link, Job-Category Channel Routing & CV Deliveries."""

from datetime import datetime, timezone
from functools import lru_cache
import json
import secrets
from urllib.error import URLError
from urllib.request import urlopen

from flask import Blueprint, abort, current_app, g, jsonify, request
from flask_jwt_extended import create_access_token, create_refresh_token
from sqlalchemy import func
from werkzeug.exceptions import HTTPException

from recrument_management_app.dtos.base import apply_dto_updates
from recrument_management_app.dtos.telegram import (
    TelegramChannelCreateDTO,
    TelegramChannelUpdateDTO,
    TelegramLoginDTO,
    TelegramRegisterDTO,
)
from recrument_management_app.extensions import db
from recrument_management_app.models.foundation import MasterData, Organization, Role, User
from recrument_management_app.models.recruitment import Candidate, CandidateDocument
from recrument_management_app.models.telegram import TelegramChannel, TelegramDelivery
from recrument_management_app.routes.auth import _build_token_claims
from recrument_management_app.security.login_limiter import (
    clear_login_failures,
    enforce_login_rate_limit,
    format_failed_login_message,
    record_login_failure,
)
from recrument_management_app.security.rbac import require_auth, require_permission
from recrument_management_app.services.audit import record_audit_log
from recrument_management_app.services.crm_service import generate_code
from recrument_management_app.services.recruitment_service import (
    find_duplicate_candidates,
    normalize_phone,
)
from recrument_management_app.services.soft_delete import apply_deleted_filter
from recrument_management_app.services.telegram_service import (
    create_telegram_forum_topic,
    ensure_telegram_topic_for_category,
    retry_telegram_delivery,
    verify_telegram_auth,
)

telegram_bp = Blueprint("telegram", __name__)


@lru_cache(maxsize=4)
def _telegram_bot_username(bot_token: str) -> str:
    """Resolve the public bot username without exposing the bot token to the browser."""
    request_url = f"https://api.telegram.org/bot{bot_token}/getMe"
    try:
        with urlopen(request_url, timeout=4) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except (OSError, URLError, ValueError) as exc:
        raise RuntimeError("Telegram bot details could not be loaded.") from exc
    if not payload.get("ok") or not payload.get("result", {}).get("username"):
        raise RuntimeError("Telegram bot details could not be loaded.")
    return str(payload["result"]["username"])


@telegram_bp.get("/auth/telegram/config")
def telegram_auth_config():
    """Return public Telegram sign-in configuration for the browser widget."""
    bot_token = current_app.config.get("TELEGRAM_BOT_TOKEN", "")
    if not bot_token:
        return jsonify({"configured": False, "bot_username": None}), 200
    try:
        username = _telegram_bot_username(bot_token)
    except RuntimeError:
        abort(502, description="Could not load Telegram sign-in configuration.")
    return jsonify({"configured": True, "bot_username": username}), 200


# --- Register, Login & Link with Telegram ---


@telegram_bp.post("/auth/telegram/register")
def telegram_register():
    """Verify Telegram Login Widget payload and register a Candidate + Portal User."""
    dto = TelegramRegisterDTO.from_request()
    tg_info = verify_telegram_auth(dto.provided_dict())
    tg_id = tg_info["telegram_user_id"]

    if User.query.filter_by(telegram_user_id=tg_id).first() is not None:
        abort(409, description="This Telegram account is already registered.")
    if Candidate.query.filter_by(telegram_user_id=tg_id).first() is not None:
        abort(409, description="A candidate profile is already linked to this Telegram account.")

    email = dto.email or f"tg_{tg_id}@telegram.local"
    norm_phone = normalize_phone(dto.phone)
    if User.query.filter_by(email=email).first():
        abort(409, description="Email is already registered.")
    if find_duplicate_candidates(email, norm_phone):
        abort(409, description="A candidate profile with this email or phone already exists.")

    org = Organization.query.first()
    role = Role.query.filter_by(name="candidate_portal").first()
    if org is None or role is None:
        abort(500, description="System baseline roles/organization are not initialized.")

    full_name = (
        f"{tg_info['first_name']} {tg_info['last_name']}".strip()
        or tg_info["telegram_username"]
        or f"Telegram User {tg_id}"
    )

    candidate = Candidate(
        code=generate_code(Candidate, "CAN"),
        full_name=full_name,
        email=email,
        phone=norm_phone,
        location=dto.location,
        current_position=dto.current_position,
        experience_years=dto.experience_years,
        skills_json=dto.skills,
        source="TELEGRAM",
        consent_given=dto.consent_given,
        consent_at=datetime.now(timezone.utc) if dto.consent_given else None,
        telegram_user_id=tg_id,
        telegram_username=tg_info["telegram_username"],
        telegram_chat_id=tg_id,
        avatar_url=(dto.photo_url or "").strip()[:500],
        status="active",
    )
    db.session.add(candidate)
    db.session.flush()

    if dto.cv_filename and dto.cv_storage_key:
        db.session.add(
            CandidateDocument(
                candidate_id=candidate.id,
                doc_type="cv",
                filename=dto.cv_filename,
                storage_key=dto.cv_storage_key,
            )
        )

    user = User(
        organization_id=org.id,
        role_id=role.id,
        email=email,
        full_name=full_name,
        portal_type="candidate",
        candidate_id=candidate.id,
        telegram_user_id=tg_id,
        telegram_username=tg_info["telegram_username"],
        avatar_url=(dto.photo_url or "").strip()[:500],
        is_active=True,
    )
    user.set_password(secrets.token_urlsafe(24))
    db.session.add(user)
    db.session.flush()

    claims = _build_token_claims(user)
    access_token = create_access_token(identity=str(user.id), additional_claims=claims)
    refresh_token = create_refresh_token(identity=str(user.id), additional_claims=claims)
    record_audit_log("user", "telegram_register", user.id, None, {"telegram_user_id": tg_id})
    db.session.commit()

    return (
        jsonify(
            {
                "access_token": access_token,
                "refresh_token": refresh_token,
                "user": user.to_dict(),
                "candidate": candidate.to_dict(),
            }
        ),
        201,
    )


@telegram_bp.post("/auth/telegram/login")
def telegram_login():
    """Authenticate an existing user via Telegram Login Widget HMAC verification."""
    dto = TelegramLoginDTO.from_request()
    tg_key = str(dto.id)
    enforce_login_rate_limit(tg_key, scope="telegram")

    try:
        tg_info = verify_telegram_auth(dto.provided_dict())
    except HTTPException as exc:
        if exc.code in (401, 403):
            limit_state = record_login_failure(tg_key, scope="telegram")
            abort(
                exc.code,
                description=format_failed_login_message(
                    exc.description or "Invalid Telegram authentication.", limit_state
                ),
            )
        raise

    tg_id = tg_info["telegram_user_id"]

    user = User.query.filter_by(telegram_user_id=tg_id).first()
    if user is None or user.is_deleted:
        limit_state = record_login_failure(tg_key, scope="telegram")
        abort(
            401,
            description=format_failed_login_message(
                "No account linked to this Telegram user. Please register first.", limit_state
            ),
        )
    if not user.is_active:
        limit_state = record_login_failure(tg_key, scope="telegram", user_id=user.id)
        abort(
            403,
            description=format_failed_login_message("User account is inactive.", limit_state),
        )

    clear_login_failures(tg_key, scope="telegram")

    if tg_info["telegram_username"] and user.telegram_username != tg_info["telegram_username"]:
        user.telegram_username = tg_info["telegram_username"]
    if dto.photo_url and not user.avatar_url:
        user.avatar_url = dto.photo_url.strip()[:500]

    claims = _build_token_claims(user)
    access_token = create_access_token(identity=str(user.id), additional_claims=claims)
    refresh_token = create_refresh_token(identity=str(user.id), additional_claims=claims)
    record_audit_log("user", "telegram_login", user.id, actor_user_id=user.id)
    db.session.commit()

    return (
        jsonify(
            {
                "access_token": access_token,
                "refresh_token": refresh_token,
                "user": user.to_dict(),
            }
        ),
        200,
    )


@telegram_bp.post("/auth/telegram/link")
@require_auth
def telegram_link():
    """Link a verified Telegram account to the currently authenticated user."""
    dto = TelegramLoginDTO.from_request()
    tg_info = verify_telegram_auth(dto.provided_dict())
    tg_id = tg_info["telegram_user_id"]

    existing = User.query.filter_by(telegram_user_id=tg_id).first()
    if existing is not None and existing.id != g.current_user.id:
        abort(409, description="This Telegram account is already linked to another user.")

    user: User = g.current_user
    user.telegram_user_id = tg_id
    user.telegram_username = tg_info["telegram_username"]

    if user.candidate_id is not None:
        cand = db.session.get(Candidate, user.candidate_id)
        if cand is not None:
            cand.telegram_user_id = tg_id
            cand.telegram_username = tg_info["telegram_username"]
            cand.telegram_chat_id = tg_id

    record_audit_log("user", "telegram_link", user.id, None, {"telegram_user_id": tg_id})
    db.session.commit()
    return jsonify(user.to_dict()), 200


# --- Telegram Job-Category Channel Routing ---


@telegram_bp.get("/telegram/channels")
@require_permission("settings", "view")
def list_telegram_channels():
    channels = apply_deleted_filter(TelegramChannel.query, TelegramChannel).order_by(
        TelegramChannel.job_category.asc()
    ).all()
    return jsonify({
        "items": [c.to_dict() for c in channels],
        "default_chat_id": str(current_app.config.get("TELEGRAM_DEFAULT_CHAT_ID", "")).strip(),
        "bot_configured": bool(str(current_app.config.get("TELEGRAM_BOT_TOKEN", "")).strip()),
    }), 200


@telegram_bp.post("/telegram/channels")
@require_permission("settings", "full")
def create_telegram_channel():
    dto = TelegramChannelCreateDTO.from_request()
    existing = TelegramChannel.query.filter(
        func.lower(TelegramChannel.job_category) == dto.job_category.lower()
    ).first()
    if existing is not None:
        if existing.is_deleted:
            existing.restore()
            existing.chat_id = dto.chat_id
            existing.topic_thread_id = dto.topic_thread_id
            existing.description = dto.description
            existing.is_active = dto.is_active
            db.session.commit()
            return jsonify(existing.to_dict()), 201
        abort(409, description=f"Telegram channel for job_category '{dto.job_category}' already exists.")

    channel = TelegramChannel(
        job_category=dto.job_category,
        chat_id=dto.chat_id,
        topic_thread_id=dto.topic_thread_id,
        description=dto.description,
        is_active=dto.is_active,
    )
    db.session.add(channel)
    db.session.flush()
    record_audit_log("telegram_channel", "create", channel.id, None, channel.to_dict())
    db.session.commit()
    return jsonify(channel.to_dict()), 201


@telegram_bp.post("/telegram/channels/create-topic")
@require_permission("settings", "full")
def create_telegram_topic_channel():
    """Create a real Forum Topic inside a Telegram Supergroup and link it to a job category."""
    data = request.get_json(silent=True) or {}
    job_category = str(data.get("job_category") or "").strip()
    topic_name = str(data.get("topic_name") or job_category).strip()
    chat_id = str(data.get("chat_id") or current_app.config.get("TELEGRAM_DEFAULT_CHAT_ID", "")).strip()
    description = str(data.get("description") or "").strip()

    if not job_category:
        abort(400, description="job_category is required.")
    if not chat_id:
        abort(400, description="chat_id (Supergroup Chat ID) is required.")

    bot_token = str(current_app.config.get("TELEGRAM_BOT_TOKEN", "")).strip()
    if not bot_token:
        abort(503, description="TELEGRAM_BOT_TOKEN is not configured on the server.")

    thread_id = create_telegram_forum_topic(bot_token, chat_id, topic_name)

    existing = TelegramChannel.query.filter(
        func.lower(TelegramChannel.job_category) == job_category.lower()
    ).first()
    if existing is not None:
        if existing.is_deleted:
            existing.restore()
        existing.chat_id = chat_id
        existing.topic_thread_id = thread_id
        if description:
            existing.description = description
        existing.is_active = True
        channel = existing
    else:
        channel = TelegramChannel(
            job_category=job_category,
            chat_id=chat_id,
            topic_thread_id=thread_id,
            description=description or f"Telegram Topic '{topic_name}'",
            is_active=True,
        )
        db.session.add(channel)

    db.session.flush()
    record_audit_log("telegram_channel", "create_topic", channel.id, None, channel.to_dict())
    db.session.commit()
    return jsonify(channel.to_dict()), 201


@telegram_bp.post("/telegram/channels/sync-categories")
@require_permission("settings", "full")
def sync_job_category_telegram_topics():
    """Dynamically create Telegram Forum Topics for active job_department categories lacking a route."""
    categories = (
        apply_deleted_filter(MasterData.query, MasterData)
        .filter(
            MasterData.category == "job_department",
            MasterData.is_active.is_(True),
        )
        .order_by(MasterData.label.asc())
        .all()
    )

    created = []
    existing = []
    skipped = []
    failed = []

    for cat in categories:
        result = ensure_telegram_topic_for_category(cat.label)
        status = result.get("status")
        if status == "created":
            created.append(result["channel"])
        elif status == "existing":
            existing.append(result["channel"])
        elif status == "failed":
            failed.append({"job_category": cat.label, "error": result.get("error", "")})
        else:
            skipped.append({"job_category": cat.label, "reason": result.get("reason", "")})

    db.session.commit()
    channels = (
        apply_deleted_filter(TelegramChannel.query, TelegramChannel)
        .order_by(TelegramChannel.job_category.asc())
        .all()
    )
    return (
        jsonify(
            {
                "created": created,
                "existing": existing,
                "skipped": skipped,
                "failed": failed,
                "items": [c.to_dict() for c in channels],
            }
        ),
        200,
    )


@telegram_bp.patch("/telegram/channels/<int:channel_id>")
@require_permission("settings", "full")
def update_telegram_channel(channel_id: int):
    channel = db.session.get(TelegramChannel, channel_id)
    if channel is None or channel.is_deleted:
        abort(404, description="Telegram channel not found.")

    dto = TelegramChannelUpdateDTO.from_request()
    diff = apply_dto_updates(
        channel, dto, {"job_category", "chat_id", "topic_thread_id", "description", "is_active"}
    )
    if not diff["after"]:
        abort(400, description="No valid fields provided for update.")

    record_audit_log("telegram_channel", "update", channel.id, diff["before"], diff["after"])
    db.session.commit()
    return jsonify(channel.to_dict()), 200


# --- Telegram CV Delivery Logs & Retry ---


@telegram_bp.get("/telegram/deliveries")
@require_permission("applications", "view")
def list_telegram_deliveries():
    query = TelegramDelivery.query
    for arg, col in (
        ("status", TelegramDelivery.status),
        ("job_category", TelegramDelivery.job_category),
        ("application_id", TelegramDelivery.application_id),
    ):
        val = request.args.get(arg)
        if val:
            query = query.filter(col == val)
    items = query.order_by(TelegramDelivery.id.desc()).limit(100).all()
    return jsonify({"items": [d.to_dict() for d in items]}), 200


@telegram_bp.post("/telegram/deliveries/<int:delivery_id>/retry")
@require_permission("applications", "manage")
def retry_telegram_delivery_route(delivery_id: int):
    delivery = db.session.get(TelegramDelivery, delivery_id)
    if delivery is None:
        abort(404, description="Telegram delivery log not found.")
    updated = retry_telegram_delivery(delivery)
    db.session.commit()
    return jsonify(updated.to_dict()), 200
