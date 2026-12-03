"""Telegram Login Widget verification and job-category CV bot dispatch service."""

import hashlib
import hmac
import json
from pathlib import Path
import time
from typing import Any
import urllib.error
import urllib.request
import uuid

from flask import abort, current_app
from sqlalchemy import func

from recrument_management_app.extensions import db
from recrument_management_app.models.recruitment import (
    Application,
    Candidate,
    CandidateDocument,
    Job,
)
from recrument_management_app.models.telegram import TelegramChannel, TelegramDelivery

TELEGRAM_SIGNED_FIELDS = ("id", "first_name", "last_name", "username", "photo_url", "auth_date")


def compute_telegram_hash(auth_fields: dict[str, Any], bot_token: str) -> str:
    """Compute official Telegram Login Widget HMAC-SHA256 signature."""
    pairs = []
    for key in sorted(TELEGRAM_SIGNED_FIELDS):
        val = auth_fields.get(key)
        if val is not None and val != "":
            pairs.append(f"{key}={val}")
    data_check_string = "\n".join(pairs)
    secret_key = hashlib.sha256(bot_token.encode("utf-8")).digest()
    return hmac.new(secret_key, data_check_string.encode("utf-8"), hashlib.sha256).hexdigest()


def verify_telegram_auth(
    payload: dict[str, Any],
    bot_token: str | None = None,
    max_age_seconds: int | None = None,
) -> dict[str, Any]:
    """Verify Telegram Login Widget payload signature and auth_date freshness."""
    token = bot_token if bot_token is not None else current_app.config.get("TELEGRAM_BOT_TOKEN", "")
    if not token:
        abort(503, description="Telegram authentication is not configured (TELEGRAM_BOT_TOKEN missing).")

    provided_hash = str(payload.get("hash", "")).strip().lower()
    if not provided_hash:
        abort(400, description="Missing Telegram 'hash' signature.")

    try:
        auth_date = int(payload["auth_date"])
    except (KeyError, TypeError, ValueError):
        abort(400, description="Invalid or missing Telegram 'auth_date'.")

    max_age = (
        max_age_seconds
        if max_age_seconds is not None
        else int(current_app.config.get("TELEGRAM_AUTH_MAX_AGE_SECONDS", 86400))
    )
    if int(time.time()) - auth_date > max_age:
        abort(401, description="Telegram authentication data has expired.")

    expected_hash = compute_telegram_hash(payload, token)
    if not hmac.compare_digest(expected_hash, provided_hash):
        abort(401, description="Invalid Telegram authentication signature.")

    return {
        "telegram_user_id": str(payload["id"]),
        "telegram_username": payload.get("username") or "",
        "first_name": payload.get("first_name") or "",
        "last_name": payload.get("last_name") or "",
    }


def resolve_telegram_channel(job_category: str) -> tuple[TelegramChannel | None, str]:
    """Find active TelegramChannel matching job_category, or DEFAULT channel/config chat_id."""
    cat = (job_category or "").strip()
    if cat:
        channel = TelegramChannel.query.filter(
            func.lower(TelegramChannel.job_category) == cat.lower(),
            TelegramChannel.is_active.is_(True),
            TelegramChannel.deleted_at.is_(None),
        ).first()
        if channel is not None:
            return channel, channel.chat_id

    default_channel = TelegramChannel.query.filter(
        func.upper(TelegramChannel.job_category) == "DEFAULT",
        TelegramChannel.is_active.is_(True),
        TelegramChannel.deleted_at.is_(None),
    ).first()
    if default_channel is not None:
        return default_channel, default_channel.chat_id

    return None, str(current_app.config.get("TELEGRAM_DEFAULT_CHAT_ID", "")).strip()


def send_telegram_request(
    bot_token: str,
    method: str,
    payload: dict[str, Any],
    file_path: Path | None = None,
    filename: str | None = None,
) -> dict[str, Any]:
    """Send a JSON or multipart document request to the Telegram Bot API."""
    api_base = current_app.config.get("TELEGRAM_API_BASE_URL", "https://api.telegram.org").rstrip("/")
    url = f"{api_base}/bot{bot_token}/{method}"

    if file_path is None:
        body = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(
            url, data=body, headers={"Content-Type": "application/json"}, method="POST"
        )
    else:
        boundary = f"----AntigravityBoundary{uuid.uuid4().hex}"
        chunks: list[bytes] = []
        for k, v in payload.items():
            if v is None:
                continue
            chunks.append(
                f"--{boundary}\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n".encode(
                    "utf-8"
                )
            )
        file_bytes = file_path.read_bytes()
        upload_name = filename or file_path.name
        chunks.append(
            (
                f"--{boundary}\r\n"
                f"Content-Disposition: form-data; name=\"document\"; filename=\"{upload_name}\"\r\n"
                f"Content-Type: application/octet-stream\r\n\r\n"
            ).encode("utf-8")
            + file_bytes
            + b"\r\n"
        )
        chunks.append(f"--{boundary}--\r\n".encode("utf-8"))
        req = urllib.request.Request(
            url,
            data=b"".join(chunks),
            headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
            method="POST",
        )

    with urllib.request.urlopen(req, timeout=10) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _format_application_message(
    job: Job, candidate: Candidate, cv_doc: CandidateDocument | None
) -> str:
    skills = ", ".join(candidate.skills_json) if candidate.skills_json else "N/A"
    cv_line = f"{cv_doc.filename} ({cv_doc.storage_key})" if cv_doc else "No CV attached"
    return (
        f"New Job Application\n"
        f"Category: {job.department or 'General'}\n"
        f"Job: [{job.job_code}] {job.title}\n"
        f"Candidate: {candidate.full_name} ({candidate.code})\n"
        f"Contact: {candidate.email} | {candidate.phone or 'N/A'}\n"
        f"Experience: {candidate.experience_years} yrs\n"
        f"Skills: {skills}\n"
        f"CV: {cv_line}"
    )


def _attempt_telegram_send(delivery: TelegramDelivery, cv_doc: CandidateDocument | None, channel: TelegramChannel | None) -> None:
    bot_token = str(current_app.config.get("TELEGRAM_BOT_TOKEN", "")).strip()
    if not bot_token:
        delivery.status = "skipped"
        delivery.error_message = "TELEGRAM_BOT_TOKEN not configured."
        return
    if not delivery.chat_id:
        delivery.status = "skipped"
        delivery.error_message = f"No Telegram channel configured for category '{delivery.job_category}'."
        return

    payload: dict[str, Any] = {"chat_id": delivery.chat_id}
    if channel is not None and channel.topic_thread_id is not None:
        payload["message_thread_id"] = channel.topic_thread_id

    local_file: Path | None = None
    if cv_doc is not None and cv_doc.storage_key:
        candidate_path = Path(cv_doc.storage_key)
        if candidate_path.is_file():
            local_file = candidate_path

    try:
        if local_file is not None:
            payload["caption"] = delivery.message_text
            resp = send_telegram_request(
                bot_token,
                "sendDocument",
                payload,
                file_path=local_file,
                filename=cv_doc.filename if cv_doc else None,
            )
        else:
            payload["text"] = delivery.message_text
            resp = send_telegram_request(bot_token, "sendMessage", payload)

        if resp.get("ok"):
            delivery.status = "sent"
            delivery.error_message = ""
            result_obj = resp.get("result") or {}
            if "message_id" in result_obj:
                delivery.telegram_message_id = str(result_obj["message_id"])
        else:
            delivery.status = "failed"
            delivery.error_message = str(resp.get("description", "Telegram API error"))
    except (OSError, urllib.error.URLError, ValueError) as exc:
        delivery.status = "failed"
        delivery.error_message = str(exc)


def dispatch_application_cv_to_telegram(application_id: int) -> TelegramDelivery | None:
    """Route and send a candidate's application + CV to Telegram by job category."""
    app_record = db.session.get(Application, application_id)
    if app_record is None:
        return None
    job = db.session.get(Job, app_record.job_id)
    candidate = db.session.get(Candidate, app_record.candidate_id)
    if job is None or candidate is None:
        return None

    cv_doc = (
        CandidateDocument.query.filter_by(candidate_id=candidate.id, doc_type="cv")
        .order_by(CandidateDocument.id.desc())
        .first()
    )
    job_category = job.department or "General"
    channel, chat_id = resolve_telegram_channel(job_category)
    message_text = _format_application_message(job, candidate, cv_doc)

    delivery = TelegramDelivery(
        application_id=app_record.id,
        job_id=job.id,
        candidate_id=candidate.id,
        channel_id=channel.id if channel else None,
        job_category=job_category,
        chat_id=chat_id,
        cv_document_id=cv_doc.id if cv_doc else None,
        message_text=message_text,
        status="skipped",
    )
    _attempt_telegram_send(delivery, cv_doc, channel)
    db.session.add(delivery)
    db.session.flush()
    return delivery


def retry_telegram_delivery(delivery: TelegramDelivery) -> TelegramDelivery:
    """Retry sending a skipped or failed TelegramDelivery."""
    if delivery.status == "sent":
        abort(400, description="Telegram delivery has already been sent.")

    job = db.session.get(Job, delivery.job_id)
    channel, chat_id = resolve_telegram_channel(delivery.job_category or (job.department if job else ""))
    delivery.channel_id = channel.id if channel else delivery.channel_id
    delivery.chat_id = chat_id or delivery.chat_id
    cv_doc = (
        db.session.get(CandidateDocument, delivery.cv_document_id)
        if delivery.cv_document_id
        else None
    )
    _attempt_telegram_send(delivery, cv_doc, channel)
    db.session.flush()
    return delivery
