"""AI integration for generating JD/JR content and parsing JD/JR files into Create Job form data."""

import io
import json
from pathlib import Path
import re
from typing import Any
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
import zipfile

from flask import abort, current_app
from pypdf import PdfReader

SUPPORTED_EXTENSIONS = {".txt", ".md", ".csv", ".json", ".docx", ".pdf"}

KNOWN_SKILLS = (
    "Python",
    "Java",
    "Flask",
    "Django",
    "FastAPI",
    "Spring Boot",
    "React",
    "Next.js",
    "TypeScript",
    "JavaScript",
    "SQL",
    "PostgreSQL",
    "MySQL",
    "Docker",
    "Kubernetes",
    "AWS",
    "Git",
    "REST API",
)


def extract_text_from_bytes(filename: str, data: bytes) -> str:
    """Extract plain text from .txt, .md, .csv, .json, .docx, or .pdf bytes."""
    ext = Path(filename or "").suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        abort(
            400,
            description=(
                f"Unsupported file format '{ext or 'unknown'}'. "
                f"Supported: {', '.join(sorted(SUPPORTED_EXTENSIONS))}."
            ),
        )

    if ext in {".txt", ".md", ".csv", ".json"}:
        try:
            text = data.decode("utf-8")
        except UnicodeDecodeError:
            text = data.decode("latin-1", errors="replace")
    elif ext == ".docx":
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as zf:
                xml_bytes = zf.read("word/document.xml")
            root = ET.fromstring(xml_bytes)
            paragraphs = []
            for p in root.iter():
                if p.tag.endswith("}p"):
                    runs = [t.text for t in p.iter() if t.tag.endswith("}t") and t.text]
                    if runs:
                        paragraphs.append("".join(runs))
            text = "\n".join(paragraphs)
        except (zipfile.BadZipFile, KeyError, ET.ParseError) as exc:
            abort(400, description=f"Failed to read DOCX file '{filename}': {exc}")
    else:  # .pdf
        try:
            reader = PdfReader(io.BytesIO(data))
            pages = [(page.extract_text() or "").strip() for page in reader.pages]
            text = "\n".join(p for p in pages if p)
        except Exception as exc:
            abort(400, description=f"Failed to read PDF file '{filename}': {exc}")

    cleaned = text.strip()
    if not cleaned:
        abort(400, description=f"Uploaded file '{filename}' contains no readable text.")
    return cleaned


def extract_text_from_upload(file_storage) -> str:
    """Read a Werkzeug FileStorage upload and extract its text."""
    filename = file_storage.filename or "upload.txt"
    data = file_storage.read()
    if not data:
        abort(400, description=f"Uploaded file '{filename}' is empty.")
    return extract_text_from_bytes(filename, data)


def post_ai_json(url: str, headers: dict[str, str], payload: dict[str, Any]) -> dict[str, Any]:
    """Perform an HTTP POST JSON request to the configured AI endpoint."""
    body = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=body, headers=headers, method="POST")
    with urllib.request.urlopen(req, timeout=25) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _strip_code_fences(raw_text: str) -> str:
    text = raw_text.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    return text.strip()


def call_ai_json(system_prompt: str, user_prompt: str) -> tuple[dict[str, Any] | None, str]:
    """Call Gemini or OpenAI-compatible JSON endpoint; return (parsed_dict, provider_name)."""
    api_key = str(current_app.config.get("AI_API_KEY", "")).strip()
    provider = str(current_app.config.get("AI_PROVIDER", "gemini")).strip().lower()
    model = str(current_app.config.get("AI_MODEL", "gemini-3.5-flash-lite")).strip()
    base_url = str(current_app.config.get("AI_BASE_URL", "")).strip().rstrip("/")
    allow_fallback = bool(current_app.config.get("AI_FALLBACK_ENABLED", False))

    if not api_key:
        if not allow_fallback:
            abort(503, description="AI provider API key is not configured.")
        return None, "template_fallback"

    try:
        if provider == "openai":
            url = f"{base_url or 'https://api.openai.com/v1'}/chat/completions"
            resp = post_ai_json(
                url,
                {
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {api_key}",
                },
                {
                    "model": model,
                    "temperature": 0.2,
                    "response_format": {"type": "json_object"},
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                },
            )
            content = resp["choices"][0]["message"]["content"]
            return json.loads(_strip_code_fences(content)), "openai"

        # Gemini Interactions API with JSON-constrained output.
        gemini_base = base_url or "https://generativelanguage.googleapis.com/v1beta"
        url = f"{gemini_base}/interactions"
        resp = post_ai_json(
            url,
            {"Content-Type": "application/json", "x-goog-api-key": api_key},
            {
                "model": model,
                "input": f"{system_prompt}\n\n{user_prompt}",
                "store": False,
                "response_format": {
                    "type": "text",
                    "mime_type": "application/json",
                    "schema": {
                        "type": "object",
                        "properties": {
                            "title": {"type": "string"},
                            "department": {"type": "string"},
                            "employment_type": {"type": "string"},
                            "headcount": {"type": "integer"},
                            "currency": {"type": "string"},
                            "province_city": {"type": "string"},
                            "district": {"type": "string"},
                            "address_detail": {"type": "string"},
                            "experience_years": {"type": "integer"},
                            "required_skills": {
                                "type": "array",
                                "items": {"type": "string"},
                            },
                            "priority": {"type": "string"},
                            "description": {"type": "string"},
                            "requirements": {"type": "string"},
                        },
                    },
                },
            },
        )
        output_text = [
            block["text"]
            for step in resp.get("steps", [])
            if step.get("type") == "model_output"
            for block in step.get("content", [])
            if block.get("type") == "text" and block.get("text")
        ]
        content = "\n".join(output_text)
        if not content:
            raise ValueError("Gemini returned no text output.")
        return json.loads(_strip_code_fences(content)), "gemini"
    except urllib.error.HTTPError as exc:
        response_text = exc.read().decode("utf-8", errors="replace")
        try:
            error_payload = json.loads(response_text)
            error_message = str(error_payload.get("error", {}).get("message") or "").strip()
        except (AttributeError, TypeError, ValueError):
            error_message = ""
        if error_message:
            error_message = error_message.replace(api_key, "[redacted]")
            detail = f"{provider.title()} API rejected the request (HTTP {exc.code}): {error_message}"
        else:
            detail = f"{provider.title()} API rejected the request (HTTP {exc.code})."
        if not allow_fallback:
            abort(502, description=detail)
        return None, "template_fallback"
    except (OSError, urllib.error.URLError, KeyError, IndexError, ValueError) as exc:
        if not allow_fallback:
            abort(502, description=f"AI service request failed: {exc}")
        return None, "template_fallback"


def _normalize_job_form(raw: dict[str, Any], defaults: dict[str, Any] | None = None) -> dict[str, Any]:
    base = defaults or {}
    skills = raw.get("required_skills") or base.get("required_skills") or []
    if isinstance(skills, str):
        skills = [s.strip() for s in skills.split(",") if s.strip()]

    description = str(raw.get("description") or base.get("description") or "").strip()
    requirements = str(raw.get("requirements") or base.get("requirements") or "").strip()
    formatted_parts = []
    if description:
        formatted_parts.append(f"Job Description:\n{description}")
    if requirements:
        formatted_parts.append(f"Job Requirements:\n{requirements}")
    formatted_description = "\n\n".join(formatted_parts)

    province_city = str(raw.get("province_city") or base.get("province_city") or "").strip()
    district = str(raw.get("district") or base.get("district") or "").strip()
    address_detail = str(raw.get("address_detail") or base.get("address_detail") or "").strip()
    location = str(raw.get("location") or base.get("location") or "").strip()
    if not location and any((address_detail, district, province_city)):
        location = ", ".join(p for p in (address_detail, district, province_city) if p)

    return {
        "title": str(raw.get("title") or base.get("title") or "").strip(),
        "department": str(raw.get("department") or base.get("department") or "").strip(),
        "employment_type": str(raw.get("employment_type") or base.get("employment_type") or "full_time"),
        "headcount": max(int(raw.get("headcount") or base.get("headcount") or 1), 1),
        "salary_min": raw.get("salary_min", base.get("salary_min")),
        "salary_max": raw.get("salary_max", base.get("salary_max")),
        "currency": str(raw.get("currency") or base.get("currency") or "USD"),
        "province_city": province_city,
        "district": district,
        "address_detail": address_detail,
        "location": location,
        "experience_years": max(int(raw.get("experience_years") or base.get("experience_years") or 0), 0),
        "required_skills": list(skills),
        "priority": str(raw.get("priority") or base.get("priority") or "medium"),
        "description": description,
        "requirements": requirements,
        "formatted_description": formatted_description,
    }


def generate_job_content(params: dict[str, Any]) -> dict[str, Any]:
    """Generate Job Description and/or Job Requirements for the Create Job form."""
    title = params["title"]
    department = params.get("department") or "General"
    exp_years = int(params.get("experience_years") or 0)
    employment_type = params.get("employment_type") or "full_time"
    location = params.get("location") or params.get("province_city") or "Phnom Penh"
    key_skills = params.get("key_skills") or []
    notes = params.get("notes") or ""
    mode = params.get("mode") or "both"

    system_prompt = (
        "You are an expert HR recruitment specialist. Generate structured JSON for a job opening "
        "with keys: title, department, employment_type, experience_years, required_skills (array), "
        "description (role overview and responsibilities), requirements (qualifications and must-have skills)."
    )
    user_prompt = (
        f"Generate mode='{mode}' for:\n"
        f"Title: {title}\nDepartment/Category: {department}\n"
        f"Employment Type: {employment_type}\nMinimum Experience Years: {exp_years}\n"
        f"Location: {location}\nKey Skills: {', '.join(key_skills) if key_skills else 'Determine relevant skills'}\n"
        f"Additional Notes: {notes}"
    )

    ai_result, provider = call_ai_json(system_prompt, user_prompt)
    if ai_result is None:
        skills = list(key_skills) if key_skills else ["Communication", "Problem Solving"]
        desc_text = (
            f"We are seeking a {title} to join the {department} team ({employment_type.replace('_', ' ')}, "
            f"based in {location}). Responsibilities include delivering core {department.lower()} initiatives, "
            f"collaborating cross-functionally, and maintaining high quality standards."
            if mode in ("both", "description")
            else ""
        )
        req_text = (
            f"- {exp_years}+ years of relevant experience in {department}.\n"
            f"- Proficiency in {', '.join(skills)}.\n"
            f"- Strong analytical, teamwork, and communication skills."
            if mode in ("both", "requirements")
            else ""
        )
        ai_result = {
            "title": title,
            "department": department,
            "employment_type": employment_type,
            "experience_years": exp_years,
            "required_skills": skills,
            "description": desc_text,
            "requirements": req_text,
        }

    if mode == "description":
        ai_result["requirements"] = ""
    elif mode == "requirements":
        ai_result["description"] = ""

    return {
        "provider": provider,
        "mode": mode,
        "job_form": _normalize_job_form(
            ai_result,
            defaults={
                "title": title,
                "department": department,
                "employment_type": employment_type,
                "experience_years": exp_years,
                "location": location,
                "required_skills": key_skills,
            },
        ),
    }


def _extract_regex_field(text: str, labels: tuple[str, ...]) -> str:
    for label in labels:
        match = re.search(rf"(?im)^\s*{re.escape(label)}\s*[:\-]\s*(.+)$", text)
        if match:
            return match.group(1).strip()
    return ""


def _heuristic_parse_jd_jr(jd_text: str, jr_text: str) -> dict[str, Any]:
    combined = "\n".join(part for part in (jd_text, jr_text) if part).strip()

    title = _extract_regex_field(combined, ("Job Title", "Title", "Position", "Role"))
    if not title:
        first_line = next((ln.strip("#* \t") for ln in combined.splitlines() if ln.strip()), "")
        title = first_line[:120] if first_line else "Untitled Position"

    department = _extract_regex_field(combined, ("Department", "Category", "Job Category", "Team"))
    province_city = _extract_regex_field(combined, ("Province/City", "Province", "City", "Location"))
    district = _extract_regex_field(combined, ("District",))
    address_detail = _extract_regex_field(combined, ("Address Detail", "Address"))

    headcount = 1
    hc_match = re.search(r"(?i)(?:headcount|openings?|vacancies)\s*[:\-]\s*(\d+)", combined)
    if hc_match:
        headcount = max(int(hc_match.group(1)), 1)

    exp_years = 0
    exp_match = re.search(r"(?i)(\d+)\s*\+?\s*years?(?:\s+of)?\s+experience", combined)
    if not exp_match:
        exp_match = re.search(r"(?i)experience\s*[:\-]\s*(\d+)", combined)
    if exp_match:
        exp_years = int(exp_match.group(1))

    salary_min = None
    salary_max = None
    sal_match = re.search(
        r"(?i)(?:salary(?:\s+range)?\s*[:\-]\s*)?\$?\s*([\d,]+)\s*[-–to]+\s*\$?\s*([\d,]+)",
        combined,
    )
    if sal_match:
        salary_min = float(sal_match.group(1).replace(",", ""))
        salary_max = float(sal_match.group(2).replace(",", ""))

    emp_type = "full_time"
    lowered = combined.lower()
    if "part-time" in lowered or "part time" in lowered:
        emp_type = "part_time"
    elif "contract" in lowered:
        emp_type = "contract"

    found_skills = [
        skill
        for skill in KNOWN_SKILLS
        if re.search(rf"(?i)(?<!\w){re.escape(skill)}(?!\w)", combined)
    ]

    return {
        "title": title,
        "department": department,
        "employment_type": emp_type,
        "headcount": headcount,
        "salary_min": salary_min,
        "salary_max": salary_max,
        "currency": "USD",
        "province_city": province_city,
        "district": district,
        "address_detail": address_detail,
        "experience_years": exp_years,
        "required_skills": found_skills,
        "description": jd_text.strip() or combined,
        "requirements": jr_text.strip(),
    }


def parse_jd_jr_to_job_form(
    jd_text: str = "",
    jr_text: str = "",
    sources: list[str] | None = None,
) -> dict[str, Any]:
    """Read JD and/or JR text into structured Create Job form fields using AI or fallback."""
    if not jd_text.strip() and not jr_text.strip():
        abort(400, description="Provide at least one JD or JR file or text field.")

    system_prompt = (
        "You extract structured HR Create Job form fields from Job Description (JD) and Job Requirement (JR) "
        "documents. Return JSON with keys: title, department, employment_type (full_time|part_time|contract), "
        "headcount (int), salary_min (number|null), salary_max (number|null), currency, province_city, "
        "district, address_detail, experience_years (int), required_skills (array of strings), "
        "priority (low|medium|high|urgent), description, requirements."
    )
    user_prompt = (
        f"[JOB DESCRIPTION (JD)]\n{jd_text or 'N/A'}\n\n"
        f"[JOB REQUIREMENTS (JR)]\n{jr_text or 'N/A'}"
    )

    ai_result, provider = call_ai_json(system_prompt, user_prompt)
    fallback_parsed = _heuristic_parse_jd_jr(jd_text, jr_text)
    merged = {**fallback_parsed, **(ai_result or {})}

    return {
        "provider": provider,
        "sources": sources or [],
        "extracted_text": {"jd": jd_text, "jr": jr_text},
        "job_form": _normalize_job_form(merged),
    }
