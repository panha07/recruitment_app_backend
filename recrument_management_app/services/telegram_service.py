"""Telegram Login Widget verification and job-category CV bot dispatch service."""

import hashlib
import hmac
import json
from pathlib import Path
import re
import time
from typing import Any
import urllib.error
import urllib.request
import uuid

from flask import abort, current_app, redirect, send_file
from sqlalchemy import func
from werkzeug.utils import secure_filename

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
    """Find active TelegramChannel matching job_category (exact, keyword-token, or DEFAULT)."""
    cat = (job_category or "").strip()
    active_channels = TelegramChannel.query.filter(
        TelegramChannel.is_active.is_(True),
        TelegramChannel.deleted_at.is_(None),
    ).all()

    if cat:
        cat_lower = cat.lower()
        exact = next(
            (c for c in active_channels if c.job_category.strip().lower() == cat_lower),
            None,
        )
        if exact is not None:
            return exact, exact.chat_id

        # Match topic short names (e.g. topic "HR" matches job category "HR & Admin", "IT" matches "IT Department")
        token_match = next(
            (
                c
                for c in active_channels
                if c.job_category.strip().upper() != "DEFAULT"
                and (
                    re.search(rf"\b{re.escape(c.job_category.strip().lower())}\b", cat_lower)
                    or re.search(rf"\b{re.escape(cat_lower)}\b", c.job_category.strip().lower())
                )
            ),
            None,
        )
        if token_match is not None:
            return token_match, token_match.chat_id

    default_channel = next(
        (c for c in active_channels if c.job_category.strip().upper() == "DEFAULT"),
        None,
    )
    if default_channel is not None:
        return default_channel, default_channel.chat_id

    return None, str(current_app.config.get("TELEGRAM_DEFAULT_CHAT_ID", "")).strip()


ALLOWED_CV_EXTENSIONS = {".pdf", ".doc", ".docx"}
MAX_CV_BYTES = 15 * 1024 * 1024


def format_candidate_cv_filename(
    candidate_name: str | None, ext: str, fallback: str
) -> str:
    """Return a clean CV display/download filename named after the candidate only (e.g. 'Sokha Chan.pdf')."""
    cleaned = re.sub(r'[\\/:*?"<>|\r\n]+', " ", (candidate_name or "")).strip()
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" .")[:80]
    if cleaned:
        return f"{cleaned}{ext}"
    return fallback


def _has_valid_cv_signature(ext: str, header: bytes) -> bool:
    if ext == ".pdf":
        return header.lstrip().startswith(b"%PDF-")
    if ext == ".docx":
        return header.startswith(b"PK\x03\x04") or header.startswith(b"PK\x05\x06")
    if ext == ".doc":
        return header.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1") or header.lstrip().startswith(b"{\\rtf")
    return False


def save_uploaded_cv_file(
    file_storage, candidate_id: int, candidate_name: str | None = None
) -> tuple[str, str]:
    """Persist an uploaded CV file safely under instance/uploads/cvs and return (filename, storage_key)."""
    raw_name = (file_storage.filename or "").strip()
    if not raw_name:
        abort(400, description="CV filename is required.")

    ext = Path(raw_name).suffix.lower()
    if ext not in ALLOWED_CV_EXTENSIONS:
        abort(400, description="Choose a PDF, DOC, or DOCX CV file.")

    file_bytes = file_storage.stream.read(MAX_CV_BYTES + 1)
    if not file_bytes:
        abort(400, description="Uploaded CV file is empty.")
    if len(file_bytes) > MAX_CV_BYTES:
        abort(400, description="CV file must be 15 MB or smaller.")
    if not _has_valid_cv_signature(ext, file_bytes[:16]):
        abort(400, description="Uploaded file content does not match a valid PDF, DOC, or DOCX document.")

    display_name = format_candidate_cv_filename(candidate_name, ext, raw_name)
    safe_name = secure_filename(display_name) or f"cv{ext}"
    upload_dir = Path(current_app.instance_path) / "uploads" / "cvs"
    upload_dir.mkdir(parents=True, exist_ok=True)
    dest = upload_dir / f"can_{candidate_id}_{uuid.uuid4().hex[:10]}_{safe_name}"
    dest.write_bytes(file_bytes)
    return display_name, str(dest)


def build_telegram_message_url(
    chat_id: str | None,
    telegram_message_id: str | None,
    topic_thread_id: int | None = None,
) -> str | None:
    """Build a direct Telegram message/topic URL for a supergroup (-100...) chat."""
    raw_chat = (chat_id or "").strip()
    raw_msg = (telegram_message_id or "").strip()
    if not raw_chat.startswith("-100") or not raw_msg:
        return None
    short_chat = raw_chat[4:]
    if not short_chat:
        return None
    if topic_thread_id:
        return f"https://t.me/c/{short_chat}/{int(topic_thread_id)}/{raw_msg}"
    return f"https://t.me/c/{short_chat}/{raw_msg}"


def serve_candidate_document_download(doc: CandidateDocument):
    """Stream a stored candidate CV/document from disk (instance/uploads) or redirect to remote URL."""
    storage_val = (doc.storage_key or "").strip()
    if not storage_val:
        abort(404, description="Document has no stored file.")
    if storage_val.startswith(("http://", "https://")):
        return redirect(storage_val)

    uploads_root = (Path(current_app.instance_path) / "uploads").resolve()
    target_path = Path(storage_val).resolve()
    try:
        target_path.relative_to(uploads_root)
    except ValueError:
        abort(404, description="Document file is not stored locally for download.")

    if not target_path.is_file():
        abort(404, description="CV file not found on disk.")

    return send_file(
        target_path,
        as_attachment=True,
        download_name=doc.filename or target_path.name,
    )


def create_telegram_forum_topic(bot_token: str, chat_id: str, name: str) -> int:
    """Create a Forum Topic in a Telegram Supergroup and return its message_thread_id."""
    clean_name = name.strip()[:128]
    if not clean_name:
        abort(400, description="Topic name is required.")
    try:
        resp = send_telegram_request(
            bot_token,
            "createForumTopic",
            {"chat_id": chat_id, "name": clean_name},
        )
    except (OSError, urllib.error.URLError, ValueError) as exc:
        abort(502, description=f"Could not create Telegram topic: {exc}")

    if not resp.get("ok"):
        abort(
            502,
            description=str(resp.get("description") or "Telegram rejected createForumTopic request."),
        )
    result = resp.get("result") or {}
    thread_id = result.get("message_thread_id")
    if thread_id is None:
        abort(502, description="Telegram did not return a message_thread_id for the new topic.")
    return int(thread_id)


def _resolve_forum_supergroup_chat_id() -> str:
    """Return the configured Telegram Forum Supergroup chat_id (-100...) if available."""
    default_chat = str(current_app.config.get("TELEGRAM_DEFAULT_CHAT_ID", "")).strip()
    if default_chat.startswith("-100"):
        return default_chat

    default_channel = TelegramChannel.query.filter(
        func.upper(TelegramChannel.job_category) == "DEFAULT",
        TelegramChannel.is_active.is_(True),
        TelegramChannel.deleted_at.is_(None),
    ).first()
    if default_channel and str(default_channel.chat_id).strip().startswith("-100"):
        return str(default_channel.chat_id).strip()

    any_supergroup = TelegramChannel.query.filter(
        TelegramChannel.is_active.is_(True),
        TelegramChannel.deleted_at.is_(None),
        TelegramChannel.chat_id.like("-100%"),
    ).first()
    if any_supergroup:
        return str(any_supergroup.chat_id).strip()
    return ""


def ensure_telegram_topic_for_category(category_label: str) -> dict[str, Any]:
    """Ensure an active Telegram Forum Topic route exists for a job category, creating it dynamically if possible."""
    clean_label = (category_label or "").strip()
    if not clean_label or clean_label.upper() == "DEFAULT":
        return {"status": "skipped", "reason": "Reserved or empty category."}

    existing = TelegramChannel.query.filter(
        func.lower(TelegramChannel.job_category) == clean_label.lower()
    ).first()
    if existing is not None and not existing.is_deleted and existing.is_active and existing.topic_thread_id is not None:
        return {"status": "existing", "channel": existing.to_dict()}

    bot_token = str(current_app.config.get("TELEGRAM_BOT_TOKEN", "")).strip()
    if not bot_token:
        return {"status": "skipped", "reason": "TELEGRAM_BOT_TOKEN is not configured."}

    chat_id = (
        str(existing.chat_id).strip()
        if existing is not None and str(existing.chat_id).strip().startswith("-100")
        else _resolve_forum_supergroup_chat_id()
    )
    if not chat_id:
        return {"status": "skipped", "reason": "No forum supergroup chat_id (-100...) configured."}

    if existing is not None and existing.is_deleted:
        existing.restore()
    if existing is not None and existing.topic_thread_id is not None:
        existing.is_active = True
        existing.chat_id = chat_id
        db.session.flush()
        return {"status": "existing", "channel": existing.to_dict()}

    try:
        resp = send_telegram_request(
            bot_token,
            "createForumTopic",
            {"chat_id": chat_id, "name": clean_label[:128]},
        )
    except (OSError, urllib.error.URLError, ValueError) as exc:
        return {"status": "failed", "error": str(exc)}

    if not resp.get("ok"):
        return {
            "status": "failed",
            "error": str(resp.get("description") or "Telegram rejected createForumTopic request."),
        }

    thread_id = (resp.get("result") or {}).get("message_thread_id")
    if thread_id is None:
        return {"status": "failed", "error": "Telegram did not return a message_thread_id."}

    if existing is not None:
        existing.chat_id = chat_id
        existing.topic_thread_id = int(thread_id)
        existing.is_active = True
        if not existing.description:
            existing.description = f"Telegram Topic '{clean_label}'"
        channel = existing
    else:
        channel = TelegramChannel(
            job_category=clean_label,
            chat_id=chat_id,
            topic_thread_id=int(thread_id),
            description=f"Telegram Topic '{clean_label}'",
            is_active=True,
        )
        db.session.add(channel)

    db.session.flush()
    return {"status": "created", "channel": channel.to_dict()}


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

    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        raw_body = exc.read().decode("utf-8", errors="replace")
        try:
            parsed = json.loads(raw_body)
            if isinstance(parsed, dict):
                parsed.setdefault("ok", False)
                return parsed
        except ValueError:
            pass
        return {
            "ok": False,
            "error_code": exc.code,
            "description": raw_body or str(exc),
        }


def _format_application_message(
    job: Job,
    candidate: Candidate,
    cv_doc: CandidateDocument | None,
    app_record: Application | None = None,
) -> str:
    skills = ", ".join(candidate.skills_json) if candidate.skills_json else "N/A"
    cv_line = cv_doc.filename if cv_doc else "No CV attached"
    lines = [
        "New Job Application",
        f"Category: {job.department or 'General'}",
        f"Job: [{job.job_code}] {job.title}",
        f"Candidate: {candidate.full_name} ({candidate.code})",
        f"Contact: {candidate.email} | {candidate.phone or 'N/A'}",
        f"Experience: {candidate.experience_years} yrs",
        f"Skills: {skills}",
        f"CV: {cv_line}",
    ]
    note = (app_record.evaluation_notes or "").strip() if app_record else ""
    if note:
        lines.append(f"Cover Note: {note[:400]}")
    return "\n".join(lines)


def _send_delivery_payload(
    bot_token: str,
    delivery: TelegramDelivery,
    cv_doc: CandidateDocument | None,
    payload: dict[str, Any],
    local_file: Path | None,
    remote_url: str | None,
) -> dict[str, Any]:
    if local_file is not None:
        doc_payload = {**payload, "caption": delivery.message_text[:1024]}
        return send_telegram_request(
            bot_token,
            "sendDocument",
            doc_payload,
            file_path=local_file,
            filename=cv_doc.filename if cv_doc else None,
        )
    if remote_url is not None:
        doc_payload = {**payload, "document": remote_url, "caption": delivery.message_text[:1024]}
        return send_telegram_request(bot_token, "sendDocument", doc_payload)
    msg_payload = {**payload, "text": delivery.message_text[:4096]}
    return send_telegram_request(bot_token, "sendMessage", msg_payload)


def _attempt_telegram_send(
    delivery: TelegramDelivery,
    cv_doc: CandidateDocument | None,
    channel: TelegramChannel | None,
) -> None:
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
    # Telegram's General topic uses id 1; passing message_thread_id=1 on Bot API sends fails with "message thread not found".
    if channel is not None and channel.topic_thread_id is not None and int(channel.topic_thread_id) > 1:
        payload["message_thread_id"] = int(channel.topic_thread_id)

    local_file: Path | None = None
    remote_url: str | None = None
    if cv_doc is not None and cv_doc.storage_key:
        storage_val = cv_doc.storage_key.strip()
        if storage_val.startswith(("http://", "https://")):
            remote_url = storage_val
        else:
            candidate_path = Path(storage_val)
            if candidate_path.is_file():
                local_file = candidate_path

    try:
        resp = _send_delivery_payload(bot_token, delivery, cv_doc, payload, local_file, remote_url)
        if (
            not resp.get("ok")
            and "message_thread_id" in payload
            and "thread not found" in str(resp.get("description", "")).lower()
        ):
            fallback_payload = {"chat_id": delivery.chat_id}
            resp = _send_delivery_payload(
                bot_token, delivery, cv_doc, fallback_payload, local_file, remote_url
            )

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
    message_text = _format_application_message(job, candidate, cv_doc, app_record=app_record)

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
