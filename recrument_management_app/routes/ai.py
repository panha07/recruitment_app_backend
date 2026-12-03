"""AI helper endpoints for generating JD/JR content and parsing JD/JR files into Create Job form."""

from flask import Blueprint, jsonify, request

from recrument_management_app.dtos.ai import AiJobGenerateDTO, AiJobParseTextDTO
from recrument_management_app.security.rbac import require_auth
from recrument_management_app.services.ai_service import (
    extract_text_from_upload,
    generate_job_content,
    parse_jd_jr_to_job_form,
)

ai_bp = Blueprint("ai", __name__)


@ai_bp.post("/ai/jobs/generate")
@require_auth
def generate_job_jd_jr():
    """Generate structured Job Description and/or Job Requirements for the Create Job form."""
    dto = AiJobGenerateDTO.from_request()
    result = generate_job_content(dto.provided_dict() | {"title": dto.title, "mode": dto.mode})
    return jsonify(result), 200


@ai_bp.post("/ai/jobs/parse-files")
@require_auth
def parse_jd_jr_files():
    """Read uploaded JD and/or JR files (.pdf, .docx, .txt, .md) and extract Create Job form fields."""
    jd_text = ""
    jr_text = ""
    sources: list[str] = []

    if request.files or request.form:
        jd_file = request.files.get("jd_file") or request.files.get("file")
        jr_file = request.files.get("jr_file")
        if jd_file and jd_file.filename:
            jd_text = extract_text_from_upload(jd_file)
            sources.append(jd_file.filename)
        if jr_file and jr_file.filename:
            jr_text = extract_text_from_upload(jr_file)
            sources.append(jr_file.filename)

        if not jd_text and request.form.get("jd_text"):
            jd_text = request.form["jd_text"]
        if not jr_text and request.form.get("jr_text"):
            jr_text = request.form["jr_text"]
    else:
        dto = AiJobParseTextDTO.from_request()
        jd_text = dto.jd_text
        jr_text = dto.jr_text

    result = parse_jd_jr_to_job_form(jd_text=jd_text, jr_text=jr_text, sources=sources)
    return jsonify(result), 200
