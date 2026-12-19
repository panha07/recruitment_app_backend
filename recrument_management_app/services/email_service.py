"""Outbound SMTP email helper for website contact inquiries."""

from email.message import EmailMessage
import smtplib
from typing import Any
import urllib.error

from flask import abort, current_app

from recrument_management_app.extensions import db
from recrument_management_app.models.crm import Client, ClientContact
from recrument_management_app.models.recruitment import Application, Candidate, Job
from recrument_management_app.models.selection import Interview
from recrument_management_app.services.audit import record_audit_log
from recrument_management_app.services.telegram_service import (
    resolve_telegram_channel,
    send_telegram_request,
)


def send_smtp_email(
    *,
    to_email: str,
    subject: str,
    body_text: str,
    reply_to: str = "",
) -> None:
    """Send an email via configured SMTP settings."""
    host = str(current_app.config.get("SMTP_HOST", "")).strip()
    port = int(current_app.config.get("SMTP_PORT", 587) or 587)
    user = str(current_app.config.get("SMTP_USER", "")).strip()
    password = str(current_app.config.get("SMTP_PASSWORD", "")).strip()
    raw_from = str(current_app.config.get("SMTP_FROM_EMAIL", "")).strip()
    from_email = raw_from or (user if "@" in user else "noreply@kindrotalent.local")
    use_ssl = bool(current_app.config.get("SMTP_USE_SSL", False)) or port == 465
    use_tls = bool(current_app.config.get("SMTP_USE_TLS", True)) and not use_ssl

    if not host or not from_email:
        raise RuntimeError("SMTP server is not configured.")

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = from_email
    msg["To"] = to_email
    if reply_to:
        msg["Reply-To"] = reply_to
    msg.set_content(body_text)

    if use_ssl:
        with smtplib.SMTP_SSL(host, port, timeout=15) as client:
            if user and password:
                client.login(user, password)
            client.send_message(msg)
    else:
        with smtplib.SMTP(host, port, timeout=15) as client:
            if use_tls:
                client.starttls()
            if user and password:
                client.login(user, password)
            client.send_message(msg)


def dispatch_contact_inquiry(
    *,
    name: str,
    reply_email: str,
    telegram: str = "",
    subject: str = "",
    message: str,
) -> dict[str, Any]:
    """Deliver a website contact inquiry via SMTP email and/or Telegram fallback."""
    recipient = str(
        current_app.config.get("CONTACT_RECIPIENT_EMAIL", "limhoung.charles.sturt@gmail.com")
    ).strip()
    smtp_host = str(current_app.config.get("SMTP_HOST", "")).strip()
    smtp_user = str(current_app.config.get("SMTP_USER", "")).strip()
    smtp_password = str(current_app.config.get("SMTP_PASSWORD", "")).strip()
    smtp_configured = bool(smtp_host and smtp_user and smtp_password)

    clean_subject = subject.strip() or f"Website inquiry from {name}"
    email_body = (
        f"New website inquiry received\n"
        f"{'-' * 36}\n"
        f"Name: {name}\n"
        f"Email: {reply_email}\n"
        f"Telegram: {telegram or 'N/A'}\n"
        f"Subject: {clean_subject}\n\n"
        f"Message:\n{message}\n"
    )

    email_sent = False
    smtp_error = ""
    if smtp_configured:
        try:
            send_smtp_email(
                to_email=recipient,
                subject=f"[Website Inquiry] {clean_subject}",
                body_text=email_body,
                reply_to=reply_email,
            )
            email_sent = True
        except Exception as exc:
            smtp_error = str(exc)

    telegram_sent = False
    bot_token = str(current_app.config.get("TELEGRAM_BOT_TOKEN", "")).strip()
    default_chat = str(current_app.config.get("TELEGRAM_DEFAULT_CHAT_ID", "")).strip()
    if bot_token and default_chat:
        try:
            resp = send_telegram_request(
                bot_token,
                "sendMessage",
                {"chat_id": default_chat, "text": email_body},
            )
            telegram_sent = bool(resp.get("ok"))
        except (OSError, urllib.error.URLError, ValueError):
            telegram_sent = False

    record_audit_log(
        "website_contact",
        "submit",
        None,
        None,
        {
            "name": name,
            "email": reply_email,
            "telegram": telegram,
            "subject": clean_subject,
            "email_sent": email_sent,
            "telegram_sent": telegram_sent,
            "recipient": recipient,
        },
    )
    db.session.commit()

    if smtp_configured and not email_sent:
        abort(502, description=f"Could not send email via SMTP: {smtp_error}")

    if not email_sent and not telegram_sent:
        abort(
            503,
            description=(
                "Direct email sending is not configured yet (set SMTP_HOST, SMTP_USER, and SMTP_PASSWORD in .env). "
                "Use 'Open email app' to send via your mail client."
            ),
        )

    return {
        "status": "sent" if email_sent else "forwarded",
        "email_sent": email_sent,
        "smtp_configured": smtp_configured,
        "telegram_sent": telegram_sent,
        "recipient": recipient,
    }


def _build_client_recipient_emails(
    client: Client | None, contact: ClientContact | None
) -> list[str]:
    emails: list[str] = []
    candidates = []
    if contact is not None and contact.email:
        candidates.append(contact.email)
    if client is not None:
        if client.company_email:
            candidates.append(client.company_email)
        if not candidates:
            active_contacts = [c for c in client.contacts if not c.is_deleted and c.is_active]
            active_contacts.sort(key=lambda c: (not c.is_primary, c.id or 0))
            for item in active_contacts:
                if item.email:
                    candidates.append(item.email)
                    break

    seen: set[str] = set()
    for raw in candidates:
        clean = raw.strip()
        lower = clean.lower()
        if clean and "@" in clean and lower not in seen:
            seen.add(lower)
            emails.append(clean)
    return emails


def _dispatch_interview_telegrams(
    result: dict[str, Any],
    candidate: Candidate | None,
    *,
    job_category: str,
    job_code: str,
    job_title: str,
    company_name: str,
    cand_name: str,
    cand_code: str,
    scheduled_str: str,
    tz_label: str,
    round_label: str,
    type_label: str,
    location_line: str,
    contact_summary: str,
    interviewers_str: str,
) -> None:
    bot_token = str(current_app.config.get("TELEGRAM_BOT_TOKEN", "")).strip()
    if not bot_token:
        return

    channel, chat_id = resolve_telegram_channel(job_category)
    if chat_id:
        tg_text = (
            f"Interview Scheduled\n"
            f"Job: {job_code}{job_title} ({job_category or 'General'})\n"
            f"Company: {company_name}\n"
            f"Candidate: {cand_name}{f' ({cand_code})' if cand_code else ''}\n"
            f"When: {scheduled_str} {tz_label}\n"
            f"Round: {round_label} · {type_label}\n"
            f"Where / Link: {location_line}\n"
            f"Contact Person: {contact_summary}\n"
            f"Interviewers: {interviewers_str}"
        )
        payload: dict[str, Any] = {"chat_id": chat_id, "text": tg_text}
        if channel is not None and channel.topic_thread_id is not None:
            payload["message_thread_id"] = channel.topic_thread_id
        try:
            resp = send_telegram_request(bot_token, "sendMessage", payload)
            result["telegram_group_sent"] = bool(resp.get("ok"))
            if not resp.get("ok"):
                result["errors"].append(
                    f"Telegram group: {resp.get('description', 'API error')}"
                )
        except (OSError, urllib.error.URLError, ValueError) as exc:
            result["errors"].append(f"Telegram group: {exc}")

    if candidate and candidate.telegram_chat_id:
        cand_tg_text = (
            f"Interview Invitation\n"
            f"Hello {cand_name},\n"
            f"Your {round_label} interview for {job_title} at {company_name} is scheduled:\n"
            f"Date & Time: {scheduled_str} {tz_label}\n"
            f"Format: {type_label}\n"
            f"Location / Link: {location_line}\n"
            f"Contact Person: {contact_summary}"
        )
        try:
            resp = send_telegram_request(
                bot_token,
                "sendMessage",
                {"chat_id": candidate.telegram_chat_id, "text": cand_tg_text},
            )
            result["telegram_candidate_sent"] = bool(resp.get("ok"))
        except (OSError, urllib.error.URLError, ValueError) as exc:
            result["errors"].append(f"Telegram candidate: {exc}")


def _dispatch_interview_emails(
    result: dict[str, Any],
    interview: Interview,
    candidate: Candidate | None,
    client: Client | None,
    contact: ClientContact | None,
    *,
    job_code: str,
    job_title: str,
    company_name: str,
    cand_name: str,
    cand_code: str,
    scheduled_str: str,
    tz_label: str,
    round_label: str,
    type_label: str,
    location_line: str,
    contact_summary: str,
    interviewers_str: str,
) -> None:
    smtp_host = str(current_app.config.get("SMTP_HOST", "")).strip()
    smtp_user = str(current_app.config.get("SMTP_USER", "")).strip()
    smtp_password = str(current_app.config.get("SMTP_PASSWORD", "")).strip()
    if not (smtp_host and smtp_user and smtp_password):
        return

    if candidate and candidate.email and "@" in candidate.email:
        result["candidate_email"] = candidate.email
        cand_email_body = (
            f"Hello {cand_name},\n\n"
            f"Your interview has been scheduled for the {job_title} position at {company_name}.\n\n"
            f"Interview Details:\n"
            f"- Round: {round_label} ({type_label})\n"
            f"- Date & Time: {scheduled_str} {tz_label}\n"
            f"- Location / Meeting Link: {location_line}\n"
            f"- Your Contact Person: {contact_summary}\n\n"
            f"Please reply to this email or contact {contact_summary} if you need to reschedule.\n\n"
            f"Best regards,\nRecruitment Team"
        )
        try:
            send_smtp_email(
                to_email=candidate.email,
                subject=f"Interview Invitation: {job_title} at {company_name}",
                body_text=cand_email_body,
            )
            result["candidate_email_sent"] = True
        except Exception as exc:
            result["errors"].append(f"Candidate email ({candidate.email}): {exc}")

    for recipient_email in _build_client_recipient_emails(client, contact):
        greet_name = (
            interview.contact_name
            or (contact.name if contact else "")
            or company_name
        )
        client_email_body = (
            f"Hello {greet_name},\n\n"
            f"An interview has been scheduled for your open position {job_code}{job_title}.\n\n"
            f"Candidate: {cand_name}{f' ({cand_code})' if cand_code else ''}\n"
            f"Experience: {candidate.experience_years if candidate else 0} yrs\n"
            f"Round: {round_label} ({type_label})\n"
            f"Date & Time: {scheduled_str} {tz_label}\n"
            f"Location / Meeting Link: {location_line}\n"
            f"Interviewers: {interviewers_str}\n"
            f"Company Contact Assigned: {contact_summary}\n\n"
            f"Best regards,\nRecruitment Team"
        )
        try:
            send_smtp_email(
                to_email=recipient_email,
                subject=f"Interview Scheduled: {cand_name} for {job_title}",
                body_text=client_email_body,
                reply_to=candidate.email if candidate and "@" in (candidate.email or "") else "",
            )
            result["client_emails_sent"].append(recipient_email)
        except Exception as exc:
            result["errors"].append(f"Client email ({recipient_email}): {exc}")


def send_interview_notifications(interview_id: int) -> dict[str, Any]:
    """Send Telegram alert and candidate/client emails when an interview is scheduled (non-blocking)."""
    result: dict[str, Any] = {
        "telegram_group_sent": False,
        "telegram_candidate_sent": False,
        "candidate_email_sent": False,
        "candidate_email": "",
        "client_emails_sent": [],
        "errors": [],
    }

    interview = db.session.get(Interview, interview_id)
    if interview is None:
        return result
    app_record = db.session.get(Application, interview.application_id)
    if app_record is None:
        return result

    job = db.session.get(Job, app_record.job_id) if app_record.job_id else None
    candidate = db.session.get(Candidate, app_record.candidate_id) if app_record.candidate_id else None
    client = db.session.get(Client, job.client_id) if job and job.client_id else None
    contact = (
        db.session.get(ClientContact, interview.client_contact_id)
        if interview.client_contact_id
        else None
    )

    context = {
        "job_title": job.title if job else f"Job #{app_record.job_id}",
        "job_code": f"[{job.job_code}] " if job and job.job_code else "",
        "company_name": client.name if client else "Hiring Company",
        "cand_name": candidate.full_name if candidate else f"Candidate #{app_record.candidate_id}",
        "cand_code": candidate.code if candidate else "",
        "scheduled_str": interview.scheduled_at.strftime("%Y-%m-%d %H:%M") if interview.scheduled_at else "",
        "tz_label": interview.timezone or "UTC",
        "location_line": interview.location_or_link or "TBD",
        "round_label": (interview.round_name or "hr").upper(),
        "type_label": (interview.interview_type or "online").title(),
        "interviewers_str": ", ".join(interview.interviewer_names_json or []) or "TBD",
        "contact_summary": " · ".join(
            p
            for p in (
                interview.contact_name,
                f"({interview.contact_position})" if interview.contact_position else "",
                interview.contact_phone,
            )
            if p
        )
        or "Assigned by recruitment team",
    }

    _dispatch_interview_telegrams(
        result,
        candidate,
        job_category=(job.department or "").strip() if job else "",
        **context,
    )
    _dispatch_interview_emails(result, interview, candidate, client, contact, **context)

    record_audit_log("interview", "notify", interview.id, None, result)
    return result
