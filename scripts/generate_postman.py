"""Generate a complete Postman v2.1.0 collection and local environment covering all Flask API routes and test cases."""

from __future__ import annotations

import json
from pathlib import Path
import re
import sys
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from recrument_management_app import create_app


PARAM_TOKEN_MAP = {
    "int:agreement_id": "{{agreement_id}}",
    "int:application_id": "{{application_id}}",
    "int:branch_id": "{{branch_id}}",
    "int:candidate_id": "{{candidate_id}}",
    "int:channel_id": "{{telegram_channel_id}}",
    "int:claim_id": "{{claim_id}}",
    "int:client_id": "{{client_id}}",
    "int:commission_id": "{{commission_id}}",
    "int:contact_id": "{{contact_id}}",
    "int:delivery_id": "{{telegram_delivery_id}}",
    "int:department_id": "{{department_id}}",
    "int:doc_id": "{{doc_id}}",
    "int:guarantee_id": "{{guarantee_id}}",
    "int:interview_id": "{{interview_id}}",
    "int:invoice_id": "{{invoice_id}}",
    "int:item_id": "{{master_data_id}}",
    "int:job_id": "{{job_id}}",
    "int:lead_id": "{{lead_id}}",
    "int:location_id": "{{location_id}}",
    "int:notification_id": "{{notification_id}}",
    "int:offer_id": "{{offer_id}}",
    "int:org_id": "{{org_id}}",
    "int:placement_id": "{{placement_id}}",
    "int:post_id": "{{blog_post_id}}",
    "int:role_id": "{{role_id}}",
    "int:task_id": "{{task_id}}",
    "int:team_id": "{{team_id}}",
    "int:user_id": "{{user_id}}",
    "job_id": "{{job_uuid}}",
    "path:filename": "{{avatar_filename}}",
}


def flask_rule_to_postman_url(rule: str, query_params: list[tuple[str, str]] | None = None) -> dict[str, Any]:
    """Convert a Flask URL rule like /api/v1/jobs/<job_id> to a Postman URL object."""
    converted = rule
    for flask_param, pm_var in PARAM_TOKEN_MAP.items():
        converted = converted.replace(f"<{flask_param}>", pm_var)
    # Fallback for any unknown <param>
    converted = re.sub(r"<(?:[a-z_]+:)?([a-zA-Z0-9_]+)>", r"{{\1}}", converted)

    raw = "{{base_url}}" + converted
    path_segments = [seg for seg in converted.lstrip("/").split("/") if seg]
    url_obj: dict[str, Any] = {
        "raw": raw,
        "host": ["{{base_url}}"],
        "path": path_segments,
    }
    if query_params:
        query_list = [{"key": k, "value": v} for k, v in query_params]
        raw_qs = "&".join(f"{k}={v}" for k, v in query_params)
        url_obj["raw"] = f"{raw}?{raw_qs}"
        url_obj["query"] = query_list
    return url_obj


def make_test_script(lines: list[str]) -> dict[str, Any]:
    """Build a Postman test event block."""
    return {
        "listen": "test",
        "script": {
            "type": "text/javascript",
            "exec": lines,
        },
    }


def default_test_lines(method: str, path: str, expected_statuses: list[int], capture_var: str | None = None) -> list[str]:
    """Generate sensible default Postman assertions and optional ID/token variable capture."""
    codes_literal = ", ".join(str(c) for c in expected_statuses)
    lines = [
        f"pm.test('Status code is in [{codes_literal}]', function () {{",
        f"    pm.expect([{codes_literal}]).to.include(pm.response.code);",
        "});",
        "pm.test('Response time is acceptable (< 5000ms)', function () {",
        "    pm.expect(pm.response.responseTime).to.be.below(5000);",
        "});",
    ]
    if 204 not in expected_statuses:
        lines.extend([
            "if (pm.response.headers.get('Content-Type') && pm.response.headers.get('Content-Type').includes('application/json')) {",
            "    const body = pm.response.json();",
            "    pm.test('JSON payload is an object or array', function () {",
            "        pm.expect(body).to.be.an('object');",
            "    });",
        ])
        if capture_var:
            lines.extend([
                "    if (pm.response.code >= 200 && pm.response.code < 300) {",
                "        const record = body.id ? body : (Array.isArray(body.items) && body.items.length ? body.items[0] : null);",
                f"        if (record && record.id) pm.collectionVariables.set('{capture_var}', String(record.id));",
                "    }",
            ])
        lines.append("}")
    return lines


def make_request(
    name: str,
    method: str,
    path: str,
    *,
    body: dict[str, Any] | list[Any] | None = None,
    auth: str | None = "staff",
    headers: list[tuple[str, str]] | None = None,
    query: list[tuple[str, str]] | None = None,
    expected_statuses: list[int] | None = None,
    test_lines: list[str] | None = None,
    capture_var: str | None = None,
    description: str = "",
) -> dict[str, Any]:
    """Create a complete Postman request item with headers, auth, body, and test script."""
    req_headers: list[dict[str, str]] = []
    if body is not None:
        req_headers.append({"key": "Content-Type", "value": "application/json"})
    for hk, hv in headers or []:
        req_headers.append({"key": hk, "value": hv})

    request_obj: dict[str, Any] = {
        "method": method.upper(),
        "header": req_headers,
        "url": flask_rule_to_postman_url(path, query),
    }
    if description:
        request_obj["description"] = description

    if auth == "staff":
        request_obj["auth"] = {
            "type": "bearer",
            "bearer": [{"key": "token", "value": "{{access_token}}", "type": "string"}],
        }
    elif auth == "candidate":
        request_obj["auth"] = {
            "type": "bearer",
            "bearer": [{"key": "token", "value": "{{candidate_token}}", "type": "string"}],
        }
    elif auth == "client":
        request_obj["auth"] = {
            "type": "bearer",
            "bearer": [{"key": "token", "value": "{{client_token}}", "type": "string"}],
        }
    elif auth == "refresh":
        request_obj["auth"] = {
            "type": "bearer",
            "bearer": [{"key": "token", "value": "{{refresh_token}}", "type": "string"}],
        }
    else:
        request_obj["auth"] = {"type": "noauth"}

    if body is not None:
        request_obj["body"] = {
            "mode": "raw",
            "raw": json.dumps(body, indent=2),
            "options": {"raw": {"language": "json"}},
        }

    statuses = expected_statuses or ([201] if method.upper() == "POST" else [200])
    script_lines = test_lines if test_lines is not None else default_test_lines(method, path, statuses, capture_var)

    return {
        "name": name,
        "event": [make_test_script(script_lines)],
        "request": request_obj,
        "response": [],
    }


def make_folder(name: str, items: list[dict[str, Any]], description: str = "") -> dict[str, Any]:
    folder: dict[str, Any] = {"name": name, "item": items}
    if description:
        folder["description"] = description
    return folder


def build_collection() -> dict[str, Any]:
    """Assemble all folders and test cases covering every registered Flask API endpoint."""
    folders: list[dict[str, Any]] = []

    # 1. Health & OpenAPI Docs
    folders.append(make_folder("01. Health & OpenAPI Docs", [
        make_request(
            "Health Check (200)",
            "GET",
            "/api/health",
            auth=None,
            test_lines=[
                "pm.test('Health check returns 200 ok', function () {",
                "    pm.response.to.have.status(200);",
                "    const body = pm.response.json();",
                "    pm.expect(body.status).to.eql('ok');",
                "});",
            ],
        ),
        make_request(
            "OpenAPI 3.0 Spec (200)",
            "GET",
            "/api/openapi.json",
            auth=None,
            test_lines=[
                "pm.test('OpenAPI spec returns 200 and paths', function () {",
                "    pm.response.to.have.status(200);",
                "    const body = pm.response.json();",
                "    pm.expect(body.openapi).to.be.a('string');",
                "    pm.expect(body.paths).to.be.an('object');",
                "});",
            ],
        ),
        make_request(
            "Swagger UI Docs Page (200)",
            "GET",
            "/api/docs/",
            auth=None,
            expected_statuses=[200],
            test_lines=[
                "pm.test('Swagger UI HTML loads with 200', function () {",
                "    pm.response.to.have.status(200);",
                "});",
            ],
        ),
    ]))

    # 2. Authentication & Profile
    folders.append(make_folder("02. Authentication & Profile", [
        make_request(
            "[Case: Valid] Staff Admin Login -> captures access_token (200)",
            "POST",
            "/api/v1/auth/login",
            auth=None,
            body={"email": "{{admin_email}}", "password": "{{admin_password}}"},
            test_lines=[
                "pm.test('Admin login succeeds with tokens', function () {",
                "    pm.response.to.have.status(200);",
                "    const body = pm.response.json();",
                "    pm.expect(body.access_token).to.be.a('string').and.not.empty;",
                "    pm.expect(body.user.email).to.be.a('string');",
                "    pm.collectionVariables.set('access_token', body.access_token);",
                "    if (body.refresh_token) pm.collectionVariables.set('refresh_token', body.refresh_token);",
                "    if (body.user && body.user.id) pm.collectionVariables.set('user_id', String(body.user.id));",
                "});",
            ],
        ),
        make_request(
            "[Case: Negative] Login Invalid Password (401)",
            "POST",
            "/api/v1/auth/login",
            auth=None,
            body={"email": "{{admin_email}}", "password": "WrongPassword999!"},
            expected_statuses=[401],
        ),
        make_request(
            "[Case: Validation] Login Missing Password Field (400)",
            "POST",
            "/api/v1/auth/login",
            auth=None,
            body={"email": "{{admin_email}}"},
            expected_statuses=[400],
        ),
        make_request(
            "[Case: Valid] Candidate Login -> captures candidate_token (200)",
            "POST",
            "/api/v1/auth/login",
            auth=None,
            body={"email": "{{candidate_email}}", "password": "{{candidate_password}}"},
            test_lines=[
                "pm.test('Candidate login succeeds', function () {",
                "    pm.response.to.have.status(200);",
                "    const body = pm.response.json();",
                "    pm.expect(body.access_token).to.be.a('string');",
                "    pm.collectionVariables.set('candidate_token', body.access_token);",
                "});",
            ],
        ),
        make_request(
            "[Case: Valid] Client Login -> captures client_token (200)",
            "POST",
            "/api/v1/auth/login",
            auth=None,
            body={"email": "{{client_email}}", "password": "{{client_password}}"},
            test_lines=[
                "pm.test('Client portal login succeeds', function () {",
                "    pm.response.to.have.status(200);",
                "    const body = pm.response.json();",
                "    pm.expect(body.access_token).to.be.a('string');",
                "    pm.collectionVariables.set('client_token', body.access_token);",
                "});",
            ],
        ),
        make_request(
            "[Case: Security] Get Current Profile Unauthenticated (401)",
            "GET",
            "/api/v1/auth/me",
            auth=None,
            expected_statuses=[401],
        ),
        make_request(
            "[Case: Valid] Get Current Authenticated Profile (200)",
            "GET",
            "/api/v1/auth/me",
            expected_statuses=[200],
            test_lines=[
                "pm.test('Returns authenticated user and permissions', function () {",
                "    pm.response.to.have.status(200);",
                "    const body = pm.response.json();",
                "    pm.expect(body.user).to.be.an('object');",
                "    pm.expect(body.permissions).to.be.an('array');",
                "});",
            ],
        ),
        make_request(
            "Update Current User Profile (200)",
            "PATCH",
            "/api/v1/auth/me",
            body={"full_name": "System Administrator"},
            expected_statuses=[200],
        ),
        make_request(
            "Upload User Avatar via URL (200)",
            "POST",
            "/api/v1/auth/me/avatar",
            body={"avatar_url": "https://example.com/avatar.png"},
            expected_statuses=[200],
        ),
        make_request(
            "Get Uploaded Avatar (200 / 404 when empty)",
            "GET",
            "/api/v1/auth/avatars/<path:filename>",
            auth=None,
            expected_statuses=[200, 404],
        ),
        make_request(
            "Delete Current User Avatar (200)",
            "DELETE",
            "/api/v1/auth/me/avatar",
            expected_statuses=[200],
        ),
        make_request(
            "[Case: Valid] Refresh Access Token with Refresh Bearer (200)",
            "POST",
            "/api/v1/auth/refresh",
            auth="refresh",
            headers=[("X-Requested-With", "XMLHttpRequest")],
            expected_statuses=[200],
            test_lines=[
                "pm.test('Refresh returns new access_token', function () {",
                "    pm.response.to.have.status(200);",
                "    const body = pm.response.json();",
                "    pm.expect(body.access_token).to.be.a('string').and.not.empty;",
                "    pm.collectionVariables.set('access_token', body.access_token);",
                "});",
            ],
        ),
        make_request(
            "[Case: Negative] Refresh Missing Cookie/Token (401)",
            "POST",
            "/api/v1/auth/refresh",
            auth=None,
            expected_statuses=[401],
        ),
        make_request(
            "Forgot Password OTP Request (Always 200 anti-enumeration)",
            "POST",
            "/api/v1/auth/forgot-password",
            auth=None,
            body={"email": "{{admin_email}}"},
            expected_statuses=[200],
        ),
        make_request(
            "[Case: Negative] Verify Reset OTP Invalid Code (400)",
            "POST",
            "/api/v1/auth/verify-reset-otp",
            auth=None,
            body={"email": "{{admin_email}}", "otp": "000000"},
            expected_statuses=[400, 429],
        ),
        make_request(
            "[Case: Negative] Reset Password Invalid OTP (400)",
            "POST",
            "/api/v1/auth/reset-password",
            auth=None,
            body={"email": "{{admin_email}}", "otp": "000000", "new_password": "NewStrongPassword1!"},
            expected_statuses=[400, 429],
        ),
        make_request(
            "Request Registration OTP (200)",
            "POST",
            "/api/v1/auth/request-register-otp",
            auth=None,
            body={"email": "new.applicant.{{$timestamp}}@example.com", "full_name": "New Applicant"},
            expected_statuses=[200],
        ),
        make_request(
            "[Case: Negative] Verify Registration OTP Invalid Code (400)",
            "POST",
            "/api/v1/auth/verify-register-otp",
            auth=None,
            body={"email": "new.applicant@example.com", "otp": "000000"},
            expected_statuses=[400],
        ),
        make_request(
            "Logout (Clear Refresh Cookie) (200)",
            "POST",
            "/api/v1/auth/logout",
            auth=None,
            expected_statuses=[200],
        ),
    ]))

    # 3. Admin, Organization & RBAC
    folders.append(make_folder("03. Admin, Organization & RBAC", [
        make_request("List Organizations (200)", "GET", "/api/v1/organizations", expected_statuses=[200], capture_var="org_id"),
        make_request(
            "Update Organization (200)",
            "PATCH",
            "/api/v1/organizations/<int:org_id>",
            body={"currency": "USD", "default_tax_rate": 10.0},
            expected_statuses=[200],
        ),
        make_request("List Branches (200)", "GET", "/api/v1/branches", expected_statuses=[200], capture_var="branch_id"),
        make_request(
            "Create Branch (201)",
            "POST",
            "/api/v1/branches",
            body={"name": "Siem Reap Branch {{$timestamp}}", "code": "SR-{{$timestamp}}", "location": "Siem Reap", "is_active": True},
            expected_statuses=[201],
            capture_var="branch_id",
        ),
        make_request(
            "Update Branch (200)",
            "PATCH",
            "/api/v1/branches/<int:branch_id>",
            body={"location": "Siem Reap City"},
            expected_statuses=[200],
        ),
        make_request("List Departments (200)", "GET", "/api/v1/departments", expected_statuses=[200], capture_var="department_id"),
        make_request(
            "Create Department (201)",
            "POST",
            "/api/v1/departments",
            body={"name": "Engineering QA {{$timestamp}}", "code": "ENGQA-{{$timestamp}}", "is_active": True},
            expected_statuses=[201],
            capture_var="department_id",
        ),
        make_request("List Teams (200)", "GET", "/api/v1/teams", expected_statuses=[200], capture_var="team_id"),
        make_request(
            "Create Team (201)",
            "POST",
            "/api/v1/teams",
            body={"name": "Tech Delivery {{$timestamp}}", "is_active": True},
            expected_statuses=[201],
            capture_var="team_id",
        ),
        make_request("List Roles & Permissions (200)", "GET", "/api/v1/roles", expected_statuses=[200], capture_var="role_id"),
        make_request(
            "Create Role (201)",
            "POST",
            "/api/v1/roles",
            body={
                "name": "qa_reviewer_{{$timestamp}}",
                "description": "QA reviewer role",
                "permissions": [{"resource": "jobs", "action": "view", "scope": "all"}],
            },
            expected_statuses=[201],
            capture_var="role_id",
        ),
        make_request(
            "Update Role (200)",
            "PATCH",
            "/api/v1/roles/<int:role_id>",
            body={"description": "Updated QA reviewer description"},
            expected_statuses=[200],
        ),
        make_request(
            "Set Role Permissions Matrix (200)",
            "PUT",
            "/api/v1/roles/<int:role_id>/permissions",
            body={"permissions": [{"resource": "jobs", "action": "view", "scope": "all"}, {"resource": "candidates", "action": "view", "scope": "own"}]},
            expected_statuses=[200],
        ),
        make_request(
            "Delete Custom Role (200/204)",
            "DELETE",
            "/api/v1/roles/<int:role_id>",
            expected_statuses=[200, 204],
        ),
        make_request("List Users (200)", "GET", "/api/v1/users", expected_statuses=[200], capture_var="user_id"),
        make_request(
            "Create Staff User (201)",
            "POST",
            "/api/v1/users",
            body={
                "email": "staff.qa.{{$timestamp}}@agency.local",
                "password": "StrongPassword123!",
                "full_name": "QA Staff Member",
                "role_id": 2,
                "portal_type": "staff",
                "is_active": True,
            },
            expected_statuses=[201],
            capture_var="user_id",
        ),
        make_request(
            "[Case: Validation] Create User Missing Required Email (400)",
            "POST",
            "/api/v1/users",
            body={"password": "StrongPassword123!", "full_name": "Missing Email", "role_id": 2},
            expected_statuses=[400],
        ),
        make_request("Get User by ID (200)", "GET", "/api/v1/users/<int:user_id>", expected_statuses=[200]),
        make_request(
            "Update User (200)",
            "PATCH",
            "/api/v1/users/<int:user_id>",
            body={"full_name": "QA Staff Member Updated"},
            expected_statuses=[200],
        ),
        make_request("List Master Data (200)", "GET", "/api/v1/master-data", expected_statuses=[200], capture_var="master_data_id"),
        make_request(
            "Create Master Data Item (201)",
            "POST",
            "/api/v1/master-data",
            body={"category": "job_department", "code": "FINTECH_{{$timestamp}}", "label": "FinTech & Banking", "is_active": True},
            expected_statuses=[201],
            capture_var="master_data_id",
        ),
        make_request(
            "Update Master Data Item (200)",
            "PATCH",
            "/api/v1/master-data/<int:item_id>",
            body={"label": "FinTech & Digital Banking", "is_active": True},
            expected_statuses=[200],
        ),
        make_request("List Audit Logs (200)", "GET", "/api/v1/audit-logs", query=[("limit", "25")], expected_statuses=[200]),
    ]))

    # 4. CRM
    folders.append(make_folder("04. CRM — Leads, Proposals, Clients & Agreements", [
        make_request("List Leads (200)", "GET", "/api/v1/leads", expected_statuses=[200], capture_var="lead_id"),
        make_request(
            "Create Lead (201)",
            "POST",
            "/api/v1/leads",
            body={
                "company_name": "Mekong Tech Holdings {{$timestamp}}",
                "contact_name": "Sokha Dara",
                "email": "sokha.{{$timestamp}}@mekongtech.example",
                "phone": "+85512888999",
                "industry": "Technology",
                "source": "inbound",
                "status": "new",
            },
            expected_statuses=[201],
            capture_var="lead_id",
        ),
        make_request("Get Lead Detail (200)", "GET", "/api/v1/leads/<int:lead_id>", expected_statuses=[200]),
        make_request(
            "Update Lead Status (New -> Contacted) (200)",
            "PATCH",
            "/api/v1/leads/<int:lead_id>",
            body={"status": "contacted"},
            expected_statuses=[200],
        ),
        make_request(
            "Update Lead Status (Contacted -> Qualified) (200)",
            "PATCH",
            "/api/v1/leads/<int:lead_id>",
            body={"status": "qualified"},
            expected_statuses=[200],
        ),
        make_request("List Lead Activities (200)", "GET", "/api/v1/leads/<int:lead_id>/activities", expected_statuses=[200]),
        make_request(
            "Create Lead Activity (201)",
            "POST",
            "/api/v1/leads/<int:lead_id>/activities",
            body={"activity_type": "call", "summary": "Discovery call completed with HR Director."},
            expected_statuses=[201],
        ),
        make_request("List Lead Proposals (200)", "GET", "/api/v1/leads/<int:lead_id>/proposals", expected_statuses=[200]),
        make_request(
            "Create Lead Proposal (201)",
            "POST",
            "/api/v1/leads/<int:lead_id>/proposals",
            body={"fee_type": "annual_pct", "fee_value": 15.0, "currency": "USD", "payment_terms_days": 30, "guarantee_days": 90, "status": "sent"},
            expected_statuses=[201],
        ),
        make_request(
            "Convert Lead to Client (200/201)",
            "POST",
            "/api/v1/leads/<int:lead_id>/convert",
            body={"industry": "Technology", "contact_title": "HR Director"},
            expected_statuses=[200, 201],
            test_lines=[
                "pm.test('Lead converts to client', function () {",
                "    pm.expect([200, 201]).to.include(pm.response.code);",
                "    const body = pm.response.json();",
                "    const clientId = (body.client && body.client.id) || body.client_id;",
                "    if (clientId) pm.collectionVariables.set('client_id', String(clientId));",
                "});",
            ],
        ),
        make_request("List Clients (200)", "GET", "/api/v1/clients", expected_statuses=[200], capture_var="client_id"),
        make_request(
            "Create Client (201)",
            "POST",
            "/api/v1/clients",
            body={
                "name": "Angkor Enterprise Co. {{$timestamp}}",
                "industry": "Technology",
                "company_email": "hr.{{$timestamp}}@angkorenterprise.example",
                "contact_person": "Vannak Chan",
                "contact_phone": "+85512345678",
                "contact_position": "Talent Lead",
                "status": "active",
            },
            expected_statuses=[201],
            capture_var="client_id",
        ),
        make_request("Get Client Detail (200)", "GET", "/api/v1/clients/<int:client_id>", expected_statuses=[200]),
        make_request(
            "Update Client (200)",
            "PATCH",
            "/api/v1/clients/<int:client_id>",
            body={"address": "Phnom Penh Tower, Floor 10"},
            expected_statuses=[200],
        ),
        make_request("Get Client ImageKit Upload Auth (200/503)", "GET", "/api/v1/clients/imagekit-auth", expected_statuses=[200, 503]),
        make_request("List Client Contacts (200)", "GET", "/api/v1/clients/<int:client_id>/contacts", expected_statuses=[200], capture_var="contact_id"),
        make_request(
            "Create Client Contact (201)",
            "POST",
            "/api/v1/clients/<int:client_id>/contacts",
            body={"name": "Bopha Lim", "email": "bopha.{{$timestamp}}@client.example", "phone": "+85512555111", "title": "Hiring Manager", "is_primary": False, "is_active": True},
            expected_statuses=[201],
            capture_var="contact_id",
        ),
        make_request(
            "Update Client Contact (200)",
            "PATCH",
            "/api/v1/clients/<int:client_id>/contacts/<int:contact_id>",
            body={"title": "VP People"},
            expected_statuses=[200],
        ),
        make_request("List Agreements (200)", "GET", "/api/v1/agreements", expected_statuses=[200], capture_var="agreement_id"),
        make_request(
            "Create Agreement (201)",
            "POST",
            "/api/v1/agreements",
            body={
                "client_id": "{{client_id}}",
                "start_date": "2026-01-01",
                "expiry_date": "2027-01-01",
                "fee_type": "monthly_pct",
                "fee_value": 100.0,
                "currency": "USD",
                "payment_terms_days": 30,
                "guarantee_days": 90,
            },
            expected_statuses=[201],
            capture_var="agreement_id",
        ),
        make_request("Get Agreement Detail (200)", "GET", "/api/v1/agreements/<int:agreement_id>", expected_statuses=[200]),
        make_request(
            "Update Draft Agreement (200)",
            "PATCH",
            "/api/v1/agreements/<int:agreement_id>",
            body={"payment_terms_days": 15},
            expected_statuses=[200],
        ),
        make_request("Submit Agreement for Approval (200)", "POST", "/api/v1/agreements/<int:agreement_id>/submit", expected_statuses=[200]),
        make_request(
            "Reject Agreement Back to Draft (200)",
            "POST",
            "/api/v1/agreements/<int:agreement_id>/reject",
            body={"reason": "Please adjust guarantee days to 90."},
            expected_statuses=[200],
        ),
        make_request("Re-Submit Agreement (200)", "POST", "/api/v1/agreements/<int:agreement_id>/submit", expected_statuses=[200]),
        make_request("Approve Agreement (200)", "POST", "/api/v1/agreements/<int:agreement_id>/approve", expected_statuses=[200]),
        make_request(
            "Create New Agreement Version (201)",
            "POST",
            "/api/v1/agreements/<int:agreement_id>/new-version",
            body={"fee_value": 120.0},
            expected_statuses=[201],
        ),
    ]))

    # 5. Recruitment
    folders.append(make_folder("05. Recruitment — Locations, Jobs, Candidates & Applications", [
        make_request("List Locations (200)", "GET", "/api/v1/locations", expected_statuses=[200], capture_var="location_id"),
        make_request(
            "Create Location (201)",
            "POST",
            "/api/v1/locations",
            body={"province_city": "Phnom Penh", "district": "Toul Kork", "address_detail": "Street 315, Hub {{$timestamp}}", "is_active": True},
            expected_statuses=[201],
            capture_var="location_id",
        ),
        make_request(
            "Update Location (200)",
            "PATCH",
            "/api/v1/locations/<int:location_id>",
            body={"address_detail": "Street 315, Updated Hub"},
            expected_statuses=[200],
        ),
        make_request("List Jobs (200)", "GET", "/api/v1/jobs", query=[("page", "1"), ("page_size", "10")], expected_statuses=[200], capture_var="job_id"),
        make_request(
            "Create Draft Job (201) -> captures job_id & job_uuid",
            "POST",
            "/api/v1/jobs",
            body={
                "client_id": "{{client_id}}",
                "agreement_id": "{{agreement_id}}",
                "title": "Senior Backend Engineer {{$timestamp}}",
                "department": "Technology",
                "employment_type": "full_time",
                "headcount": 2,
                "salary_min": 1800,
                "salary_max": 3000,
                "currency": "USD",
                "province_city": "Phnom Penh",
                "district": "Chamkar Mon",
                "experience_years": 4,
                "gender": "both",
                "show_gender_public": True,
                "required_skills": ["Python", "PostgreSQL", "Docker"],
                "priority": "high",
                "description": "Build scalable recruitment APIs.\n\nJob Requirements:\n1. 4+ years Python\n2. PostgreSQL expertise",
                "is_public": True,
            },
            expected_statuses=[201],
            test_lines=[
                "pm.test('Job created with UUID and id', function () {",
                "    pm.response.to.have.status(201);",
                "    const body = pm.response.json();",
                "    pm.expect(body.id).to.be.a('number');",
                "    pm.expect(body.uuid).to.be.a('string').and.not.empty;",
                "    pm.collectionVariables.set('job_id', String(body.id));",
                "    pm.collectionVariables.set('job_uuid', body.uuid);",
                "});",
            ],
        ),
        make_request(
            "[Case: Validation] Create Job Missing Title (400)",
            "POST",
            "/api/v1/jobs",
            body={"client_id": "{{client_id}}", "agreement_id": "{{agreement_id}}"},
            expected_statuses=[400],
        ),
        make_request("Get Job by UUID (200)", "GET", "/api/v1/jobs/<job_id>", expected_statuses=[200]),
        make_request(
            "[Case: Negative] Get Non-Existent Job UUID (404)",
            "GET",
            "/api/v1/jobs/00000000-0000-0000-0000-000000000000",
            expected_statuses=[404],
        ),
        make_request(
            "Update Job (200)",
            "PATCH",
            "/api/v1/jobs/<job_id>",
            body={"priority": "urgent", "headcount": 3},
            expected_statuses=[200],
        ),
        make_request("Submit Job for Approval (200)", "POST", "/api/v1/jobs/<job_id>/submit", expected_statuses=[200]),
        make_request(
            "Request Changes on Job (200)",
            "POST",
            "/api/v1/jobs/<job_id>/request-changes",
            body={"reason": "Add English level expectation."},
            expected_statuses=[200],
        ),
        make_request("Re-Submit Job (200)", "POST", "/api/v1/jobs/<job_id>/submit", expected_statuses=[200]),
        make_request("Approve Job (Opens Vacancy) (200)", "POST", "/api/v1/jobs/<job_id>/approve", expected_statuses=[200]),
        make_request(
            "Assign Recruiter to Job (201)",
            "POST",
            "/api/v1/jobs/<job_id>/assignments",
            body={"user_id": "{{user_id}}", "assignment_role": "recruiter"},
            expected_statuses=[200, 201],
        ),
        make_request("Match Candidates for Job (200)", "GET", "/api/v1/jobs/<job_id>/matches", expected_statuses=[200]),
        make_request("Take Job Offline (200)", "POST", "/api/v1/jobs/<job_id>/offline", expected_statuses=[200]),
        make_request("Reopen Job (200)", "POST", "/api/v1/jobs/<job_id>/reopen", expected_statuses=[200]),
        make_request(
            "Remove Recruiter Assignment from Job (204)",
            "DELETE",
            "/api/v1/jobs/<job_id>/assignments/<int:user_id>",
            expected_statuses=[200, 204, 404],
        ),
        make_request("List Candidates (200)", "GET", "/api/v1/candidates", expected_statuses=[200], capture_var="candidate_id"),
        make_request(
            "Create Candidate (201)",
            "POST",
            "/api/v1/candidates",
            body={
                "full_name": "Kosal Sovan {{$timestamp}}",
                "email": "kosal.{{$timestamp}}@example.com",
                "phone": "+85512999{{$timestamp}}",
                "location": "Phnom Penh",
                "current_position": "Backend Developer",
                "current_company": "Khmer Tech",
                "experience_years": 5,
                "skills": ["Python", "PostgreSQL", "Docker"],
                "expected_salary": 2400,
                "source": "LINKEDIN",
                "consent_given": True,
            },
            expected_statuses=[201],
            capture_var="candidate_id",
        ),
        make_request("Get Candidate Detail (200)", "GET", "/api/v1/candidates/<int:candidate_id>", expected_statuses=[200]),
        make_request(
            "Update Candidate (200)",
            "PATCH",
            "/api/v1/candidates/<int:candidate_id>",
            body={"expected_salary": 2600},
            expected_statuses=[200],
        ),
        make_request(
            "Attach Candidate Document Metadata (201)",
            "POST",
            "/api/v1/candidates/<int:candidate_id>/documents",
            body={"filename": "kosal_cv.pdf", "storage_key": "uploads/cv/demo_kosal_cv.pdf", "doc_type": "cv"},
            expected_statuses=[201],
            capture_var="doc_id",
        ),
        make_request(
            "Download Candidate Document (200 / 404 if mock key)",
            "GET",
            "/api/v1/candidates/<int:candidate_id>/documents/<int:doc_id>/download",
            expected_statuses=[200, 404],
        ),
        make_request(
            "[Case: Validation] Merge Candidate Profiles Self-Merge Guard (400)",
            "POST",
            "/api/v1/candidates/merge",
            body={"source_candidate_id": "{{candidate_id}}", "target_candidate_id": "{{candidate_id}}"},
            expected_statuses=[400],
        ),
        make_request("List Applications (200)", "GET", "/api/v1/applications", expected_statuses=[200], capture_var="application_id"),
        make_request("Get Applications Kanban Snapshot (200)", "GET", "/api/v1/applications/kanban", expected_statuses=[200]),
        make_request(
            "Create Application (201)",
            "POST",
            "/api/v1/applications",
            body={"job_id": "{{job_id}}", "candidate_id": "{{candidate_id}}", "evaluation_notes": "Strong Python background."},
            expected_statuses=[201],
            capture_var="application_id",
        ),
        make_request("Get Application Detail (200)", "GET", "/api/v1/applications/<int:application_id>", expected_statuses=[200]),
        make_request(
            "Transition Application (Applied -> Shortlisted) (200)",
            "POST",
            "/api/v1/applications/<int:application_id>/transition",
            body={"stage": "shortlisted", "notes": "Passed initial screening."},
            expected_statuses=[200],
        ),
        make_request(
            "Transition Application (Shortlisted -> Submitted) (200)",
            "POST",
            "/api/v1/applications/<int:application_id>/transition",
            body={"stage": "submitted", "notes": "Submitted to client hiring manager."},
            expected_statuses=[200],
        ),
        make_request(
            "[Case: Validation] Invalid Application Stage Transition (400)",
            "POST",
            "/api/v1/applications/<int:application_id>/transition",
            body={"stage": "placed", "notes": "Should be rejected by state machine."},
            expected_statuses=[400],
        ),
    ]))

    # 6. Selection
    folders.append(make_folder("06. Selection — Interviews, Offers & Placements", [
        make_request("List Interviews (200)", "GET", "/api/v1/interviews", expected_statuses=[200], capture_var="interview_id"),
        make_request(
            "Schedule Interview (201)",
            "POST",
            "/api/v1/interviews",
            body={
                "application_id": "{{application_id}}",
                "scheduled_at": "2027-02-15T10:00:00+07:00",
                "round_name": "technical",
                "interview_type": "online",
                "timezone": "Asia/Phnom_Penh",
                "location_or_link": "https://meet.google.com/demo-room",
                "interviewer_names": ["Tech Lead"],
            },
            expected_statuses=[201],
            capture_var="interview_id",
        ),
        make_request("Get Interview Detail (200)", "GET", "/api/v1/interviews/<int:interview_id>", expected_statuses=[200]),
        make_request(
            "Reschedule / Update Interview (200)",
            "PATCH",
            "/api/v1/interviews/<int:interview_id>",
            body={"scheduled_at": "2027-02-16T14:00:00+07:00"},
            expected_statuses=[200],
        ),
        make_request(
            "Add Interview Feedback (201)",
            "POST",
            "/api/v1/interviews/<int:interview_id>/feedback",
            body={"recommendation": "pass", "score": 4.5, "comments": "Excellent architecture skills.", "is_internal": False, "result": "passed"},
            expected_statuses=[200, 201],
        ),
        make_request("List Offers (200)", "GET", "/api/v1/offers", expected_statuses=[200], capture_var="offer_id"),
        make_request(
            "Create Offer (201)",
            "POST",
            "/api/v1/offers",
            body={"application_id": "{{application_id}}", "offered_salary": 2500.0, "currency": "USD", "proposed_joining_date": "2027-03-01"},
            expected_statuses=[201],
            capture_var="offer_id",
        ),
        make_request("Get Offer Detail (200)", "GET", "/api/v1/offers/<int:offer_id>", expected_statuses=[200]),
        make_request("Approve Offer (200)", "POST", "/api/v1/offers/<int:offer_id>/approve", expected_statuses=[200]),
        make_request("Send Offer to Candidate (200)", "POST", "/api/v1/offers/<int:offer_id>/send", expected_statuses=[200]),
        make_request(
            "Respond to Offer (Accept) (200)",
            "POST",
            "/api/v1/offers/<int:offer_id>/respond",
            body={"response": "accept", "proposed_joining_date": "2027-03-01"},
            expected_statuses=[200],
        ),
        make_request("List Placements (200)", "GET", "/api/v1/placements", expected_statuses=[200], capture_var="placement_id"),
        make_request(
            "Create Placement (201)",
            "POST",
            "/api/v1/placements",
            body={"application_id": "{{application_id}}", "joining_evidence": "signed_contract.pdf", "agreed_salary": 2500.0, "joining_date": "2027-03-01", "currency": "USD", "guarantee_days": 90},
            expected_statuses=[201],
            capture_var="placement_id",
        ),
        make_request("Get Placement Detail (200)", "GET", "/api/v1/placements/<int:placement_id>", expected_statuses=[200]),
        make_request(
            "Update Placement Status (200)",
            "PATCH",
            "/api/v1/placements/<int:placement_id>",
            body={"status": "joined"},
            expected_statuses=[200],
        ),
    ]))

    # 7. Finance & Guarantees
    folders.append(make_folder("07. Finance — Invoices, Receipts, Credit Notes, Expenses, Guarantees & Commissions", [
        make_request("List Invoices (200)", "GET", "/api/v1/invoices", expected_statuses=[200]),
        make_request(
            "Generate Invoice from Placement (200/201)",
            "POST",
            "/api/v1/invoices/from-placement/<int:placement_id>",
            expected_statuses=[200, 201],
            capture_var="invoice_id",
        ),
        make_request(
            "Create Manual Invoice (201)",
            "POST",
            "/api/v1/invoices",
            body={
                "client_id": "{{client_id}}",
                "agreement_id": "{{agreement_id}}",
                "candidate_id": "{{candidate_id}}",
                "tax_rate": 10.0,
                "currency": "USD",
                "items": [{"description": "Recruitment Retainer Fee", "amount": 1500.0}],
            },
            expected_statuses=[201],
            capture_var="invoice_id",
        ),
        make_request("Get Invoice Detail (200)", "GET", "/api/v1/invoices/<int:invoice_id>", expected_statuses=[200]),
        make_request(
            "Approve Invoice (200)",
            "POST",
            "/api/v1/invoices/<int:invoice_id>/approve",
            body={"issue_date": "2026-12-19", "due_date": "2027-01-18"},
            expected_statuses=[200],
        ),
        make_request(
            "Record Invoice Payment Receipt (201)",
            "POST",
            "/api/v1/invoices/<int:invoice_id>/payments",
            body={"amount": 500.0, "method": "bank_transfer", "reference": "ABA-REF-{{$timestamp}}"},
            expected_statuses=[201],
        ),
        make_request("List Payment Receipts (200)", "GET", "/api/v1/payments", expected_statuses=[200]),
        make_request(
            "Issue Refund / Credit Note (201)",
            "POST",
            "/api/v1/credit-notes",
            body={"invoice_id": "{{invoice_id}}", "amount": 100.0, "reason": "Fee discount adjustment"},
            expected_statuses=[201],
        ),
        make_request("List Credit Notes (200)", "GET", "/api/v1/credit-notes", expected_statuses=[200]),
        make_request(
            "[Case: Validation] Void Paid Invoice Should Fail (400)",
            "POST",
            "/api/v1/invoices/<int:invoice_id>/void",
            body={"reason": "Cannot void already paid invoice"},
            expected_statuses=[400],
        ),
        make_request("List Expenses (200)", "GET", "/api/v1/expenses", expected_statuses=[200]),
        make_request(
            "Record Agency Expense (201)",
            "POST",
            "/api/v1/expenses",
            body={"category": "job_advertising", "amount": 75.0, "currency": "USD", "client_id": "{{client_id}}", "candidate_id": "{{candidate_id}}", "description": "Sponsored job boost"},
            expected_statuses=[201],
        ),
        make_request("List Guarantees (200)", "GET", "/api/v1/guarantees", expected_statuses=[200], capture_var="guarantee_id"),
        make_request("Get Guarantee Detail (200)", "GET", "/api/v1/guarantees/<int:guarantee_id>", expected_statuses=[200]),
        make_request(
            "Submit Guarantee Claim (201)",
            "POST",
            "/api/v1/guarantees/<int:guarantee_id>/claims",
            body={"claim_type": "replacement", "reason": "Candidate left within probation.", "evidence": "resignation.pdf"},
            expected_statuses=[201],
            capture_var="claim_id",
        ),
        make_request("List Guarantee Claims (200)", "GET", "/api/v1/guarantee-claims", expected_statuses=[200], capture_var="claim_id"),
        make_request(
            "Resolve Guarantee Claim (200)",
            "POST",
            "/api/v1/guarantee-claims/<int:claim_id>/resolve",
            body={"decision": "approve", "resolution_notes": "Replacement approved per SLA."},
            expected_statuses=[200],
        ),
        make_request("Complete Guarantee (200/400)", "POST", "/api/v1/guarantees/<int:guarantee_id>/complete", expected_statuses=[200, 400]),
        make_request("List Commission Rules (200)", "GET", "/api/v1/commission-rules", expected_statuses=[200], capture_var="commission_rule_id"),
        make_request(
            "Create Commission Rule (201)",
            "POST",
            "/api/v1/commission-rules",
            body={"name": "Senior Recruiter Bonus {{$timestamp}}", "rate_pct": 10.0, "role_type": "recruiter", "trigger_event": "joined", "is_active": True},
            expected_statuses=[201],
            capture_var="commission_rule_id",
        ),
        make_request(
            "Evaluate Commission for Placement (201)",
            "POST",
            "/api/v1/commissions/evaluate",
            body={"placement_id": "{{placement_id}}", "user_id": "{{user_id}}", "rule_id": "{{commission_rule_id}}"},
            expected_statuses=[201],
            capture_var="commission_id",
        ),
        make_request("List Commissions (200)", "GET", "/api/v1/commissions", expected_statuses=[200], capture_var="commission_id"),
        make_request("Approve Commission (200)", "POST", "/api/v1/commissions/<int:commission_id>/approve", expected_statuses=[200]),
        make_request("Mark Commission Payable (200)", "POST", "/api/v1/commissions/<int:commission_id>/mark-payable", expected_statuses=[200]),
        make_request("Pay Commission (200)", "POST", "/api/v1/commissions/<int:commission_id>/pay", expected_statuses=[200]),
    ]))

    # 8. Operations & Analytics
    folders.append(make_folder("08. Operations, Notifications & Dashboard KPIs", [
        make_request("Get Dashboard KPIs & Funnel (200)", "GET", "/api/v1/dashboard/kpis", expected_statuses=[200]),
        make_request("List Tasks (200)", "GET", "/api/v1/tasks", expected_statuses=[200], capture_var="task_id"),
        make_request(
            "Create Task (201)",
            "POST",
            "/api/v1/tasks",
            body={"title": "Follow up on offer acceptance", "description": "Check with candidate", "priority": "high"},
            expected_statuses=[201],
            capture_var="task_id",
        ),
        make_request(
            "Update Task Status to Completed (200)",
            "PATCH",
            "/api/v1/tasks/<int:task_id>",
            body={"status": "completed"},
            expected_statuses=[200],
        ),
        make_request("List Notifications (200)", "GET", "/api/v1/notifications", expected_statuses=[200], capture_var="notification_id"),
        make_request("Mark Notification Read (200/404 if none)", "POST", "/api/v1/notifications/<int:notification_id>/read", expected_statuses=[200, 404]),
        make_request("List Domain Events (200)", "GET", "/api/v1/events", expected_statuses=[200]),
        make_request("Run Scheduled Operational Checks (200)", "POST", "/api/v1/operations/run-scheduled-checks", expected_statuses=[200]),
    ]))

    # 9. Blog
    folders.append(make_folder("09. Blog — Admin & Public", [
        make_request("List Admin Blog Posts (200)", "GET", "/api/v1/admin/blog/posts", query=[("per_page", "10")], expected_statuses=[200], capture_var="blog_post_id"),
        make_request(
            "Create Blog Post (201)",
            "POST",
            "/api/v1/admin/blog/posts",
            body={
                "title": "Cambodia Tech Hiring Trends {{$timestamp}}",
                "summary": "Key insights for engineering teams in Phnom Penh.",
                "body": "Full article body covering engineering hiring benchmarks.",
                "category": "company_activity",
                "author_name": "First Solutions Editorial",
                "status": "published",
            },
            expected_statuses=[201],
            capture_var="blog_post_id",
        ),
        make_request(
            "[Case: Validation] Create Blog Post Invalid Category (400)",
            "POST",
            "/api/v1/admin/blog/posts",
            body={"title": "Bad Category", "summary": "Test", "body": "Test body", "category": "invalid_cat"},
            expected_statuses=[400],
        ),
        make_request("Get Admin Blog Post (200)", "GET", "/api/v1/admin/blog/posts/<int:post_id>", expected_statuses=[200]),
        make_request(
            "Update Blog Post (200)",
            "PATCH",
            "/api/v1/admin/blog/posts/<int:post_id>",
            body={"summary": "Updated summary for HR news."},
            expected_statuses=[200],
        ),
        make_request("List Public Blog Posts (200)", "GET", "/api/v1/public/blog/posts", auth=None, expected_statuses=[200]),
        make_request("Get Public Blog Post Detail (200)", "GET", "/api/v1/public/blog/posts/<int:post_id>", auth=None, expected_statuses=[200]),
        make_request("Soft Delete Blog Post (204)", "DELETE", "/api/v1/admin/blog/posts/<int:post_id>", expected_statuses=[204]),
    ]))

    # 10. Public Career Portal
    folders.append(make_folder("10. Public Career Portal & Contact", [
        make_request(
            "List Public Open Jobs with Facets (200)",
            "GET",
            "/api/v1/public/jobs",
            auth=None,
            query=[("include_facets", "1"), ("page", "1"), ("page_size", "10")],
            expected_statuses=[200],
            test_lines=[
                "pm.test('Public jobs returns items, total, and facets', function () {",
                "    pm.response.to.have.status(200);",
                "    const body = pm.response.json();",
                "    pm.expect(body.items).to.be.an('array');",
                "    pm.expect(body.facets).to.be.an('object');",
                "    if (body.items.length) {",
                "        const ref = body.items[0].uuid || String(body.items[0].id);",
                "        pm.collectionVariables.set('public_job_ref', ref);",
                "        if (!pm.collectionVariables.get('job_uuid')) pm.collectionVariables.set('job_uuid', ref);",
                "    }",
                "});",
            ],
        ),
        make_request("Get Public Job Detail by UUID (200)", "GET", "/api/v1/public/jobs/<job_id>", auth=None, expected_statuses=[200]),
        make_request(
            "[Case: Validation] One-Step Public Apply Invalid Email (400)",
            "POST",
            "/api/v1/public/jobs/<job_id>/apply",
            auth=None,
            body={"full_name": "Bad Email User", "email": "not-an-email", "password": "Password123!"},
            expected_statuses=[400],
        ),
        make_request(
            "One-Step Public Apply to Job (201)",
            "POST",
            "/api/v1/public/jobs/<job_id>/apply",
            auth=None,
            body={
                "full_name": "Public Applicant {{$timestamp}}",
                "email": "public.applicant.{{$timestamp}}@example.com",
                "password": "Password123!",
                "phone": "+85512000{{$timestamp}}",
                "location": "Phnom Penh",
                "current_position": "Software Engineer",
                "experience_years": 3,
                "skills": ["Python", "Next.js"],
                "notes": "Excited to join the team.",
            },
            expected_statuses=[201],
        ),
        make_request(
            "[Case: Validation] Public Contact Missing Message (400)",
            "POST",
            "/api/v1/public/contact",
            auth=None,
            body={"name": "Visitor", "email": "visitor@example.com", "message": ""},
            expected_statuses=[400],
        ),
        make_request(
            "Submit Public Contact Inquiry (200 / 503 if SMTP unconfigured)",
            "POST",
            "/api/v1/public/contact",
            auth=None,
            body={"name": "Sokha Visitor", "email": "visitor@example.com", "telegram": "@sokhavisitor", "subject": "Hiring Partnership", "message": "We would like to discuss IT recruitment services."},
            expected_statuses=[200, 503],
        ),
    ]))

    # 11. Candidate Portal
    folders.append(make_folder("11. Candidate Portal", [
        make_request(
            "[Case: Validation] Candidate Register Invalid OTP (400)",
            "POST",
            "/api/v1/portal/candidate/register",
            auth=None,
            body={"full_name": "OTP Test", "email": "otp.test.{{$timestamp}}@example.com", "password": "Password123!", "otp": "000000"},
            expected_statuses=[400],
        ),
        make_request(
            "[Case: Security] Staff User Accessing Candidate Portal Rejected (403)",
            "GET",
            "/api/v1/portal/candidate/profile",
            auth="staff",
            expected_statuses=[403],
        ),
        make_request("Get Candidate Portal Profile (200)", "GET", "/api/v1/portal/candidate/profile", auth="candidate", expected_statuses=[200]),
        make_request(
            "Update Candidate Portal Profile (200)",
            "PATCH",
            "/api/v1/portal/candidate/profile",
            auth="candidate",
            body={"location": "Phnom Penh · Toul Kork", "expected_salary": 2400},
            expected_statuses=[200],
        ),
        make_request("List Candidate Portal Open Jobs (200)", "GET", "/api/v1/portal/candidate/jobs", auth="candidate", expected_statuses=[200]),
        make_request("List Candidate Portal Applications (200)", "GET", "/api/v1/portal/candidate/applications", auth="candidate", expected_statuses=[200]),
        make_request(
            "Apply via Candidate Portal (201/409 if already applied)",
            "POST",
            "/api/v1/portal/candidate/applications",
            auth="candidate",
            body={"job_uuid": "{{job_uuid}}", "notes": "Applying from candidate portal."},
            expected_statuses=[201, 409],
        ),
        make_request("List Candidate Portal Documents (200)", "GET", "/api/v1/portal/candidate/documents", auth="candidate", expected_statuses=[200], capture_var="doc_id"),
        make_request(
            "Register Candidate Portal Document Metadata (201)",
            "POST",
            "/api/v1/portal/candidate/documents",
            auth="candidate",
            body={"filename": "my_cv.pdf", "storage_key": "uploads/cv/my_cv_demo.pdf", "doc_type": "cv"},
            expected_statuses=[201],
            capture_var="doc_id",
        ),
        make_request(
            "Download Own Candidate Portal Document (200/404 if mock key)",
            "GET",
            "/api/v1/portal/candidate/documents/<int:doc_id>/download",
            auth="candidate",
            expected_statuses=[200, 404],
        ),
        make_request("List Candidate Portal Interviews (200)", "GET", "/api/v1/portal/candidate/interviews", auth="candidate", expected_statuses=[200]),
        make_request(
            "Confirm Candidate Portal Interview (200/403/404)",
            "POST",
            "/api/v1/portal/candidate/interviews/<int:interview_id>/confirm",
            auth="candidate",
            expected_statuses=[200, 403, 404],
        ),
        make_request("List Candidate Portal Offers (200)", "GET", "/api/v1/portal/candidate/offers", auth="candidate", expected_statuses=[200]),
        make_request(
            "Respond to Candidate Portal Offer (200/403/404)",
            "POST",
            "/api/v1/portal/candidate/offers/<int:offer_id>/respond",
            auth="candidate",
            body={"response": "negotiate", "decline_reason": "Requesting joining bonus review."},
            expected_statuses=[200, 400, 403, 404],
        ),
    ]))

    # 12. Client Portal
    folders.append(make_folder("12. Client Portal", [
        make_request(
            "[Case: Security] Candidate Accessing Client Portal Rejected (403)",
            "GET",
            "/api/v1/portal/client/dashboard",
            auth="candidate",
            expected_statuses=[403],
        ),
        make_request("Get Client Portal Dashboard (200)", "GET", "/api/v1/portal/client/dashboard", auth="client", expected_statuses=[200]),
        make_request("List Client Portal Jobs (200)", "GET", "/api/v1/portal/client/jobs", auth="client", expected_statuses=[200]),
        make_request(
            "Create Job Request via Client Portal (201/400 if no active agreement)",
            "POST",
            "/api/v1/portal/client/jobs",
            auth="client",
            body={"title": "Product Manager {{$timestamp}}", "department": "Product", "employment_type": "full_time", "headcount": 1, "experience_years": 3, "description": "Own roadmap and delivery."},
            expected_statuses=[201, 400],
        ),
        make_request("List Client Portal Submissions (200)", "GET", "/api/v1/portal/client/submissions", auth="client", expected_statuses=[200]),
        make_request(
            "Decide Client Portal Submission (200/403/404)",
            "POST",
            "/api/v1/portal/client/submissions/<int:application_id>/decision",
            auth="client",
            body={"decision": "approve", "notes": "Proceed to interview."},
            expected_statuses=[200, 400, 403, 404],
        ),
        make_request("List Client Portal Interviews (200)", "GET", "/api/v1/portal/client/interviews", auth="client", expected_statuses=[200]),
        make_request(
            "Submit Client Portal Interview Feedback (200/201/403/404)",
            "POST",
            "/api/v1/portal/client/interviews/<int:interview_id>/feedback",
            auth="client",
            body={"recommendation": "pass", "score": 4.0, "comments": "Great culture fit.", "is_internal": False},
            expected_statuses=[200, 201, 403, 404],
        ),
        make_request("List Client Portal Invoices (200)", "GET", "/api/v1/portal/client/invoices", auth="client", expected_statuses=[200]),
        make_request("List Client Portal Guarantee Claims (200)", "GET", "/api/v1/portal/client/claims", auth="client", expected_statuses=[200]),
        make_request(
            "Submit Client Portal Guarantee Claim (201/403/404)",
            "POST",
            "/api/v1/portal/client/claims",
            auth="client",
            body={"placement_id": "{{placement_id}}", "claim_type": "replacement", "reason": "Candidate resigned during guarantee window."},
            expected_statuses=[201, 400, 403, 404],
        ),
    ]))

    # 13. Telegram Integration
    folders.append(make_folder("13. Telegram Integration", [
        make_request("Get Telegram Auth Config (200)", "GET", "/api/v1/auth/telegram/config", auth=None, expected_statuses=[200]),
        make_request(
            "[Case: Security] Telegram Login Invalid Hash Rejected (401/400/503)",
            "POST",
            "/api/v1/auth/telegram/login",
            auth=None,
            body={"id": 999000111, "auth_date": 1700000000, "hash": "invalid_hash", "first_name": "Demo"},
            expected_statuses=[400, 401, 503],
        ),
        make_request(
            "[Case: Security] Telegram Register Invalid Hash Rejected (401/400/503)",
            "POST",
            "/api/v1/auth/telegram/register",
            auth=None,
            body={"id": 999000111, "auth_date": 1700000000, "hash": "invalid_hash", "first_name": "Demo", "consent_given": True},
            expected_statuses=[400, 401, 503],
        ),
        make_request(
            "[Case: Security] Telegram Link Invalid Hash Rejected (401/400/503)",
            "POST",
            "/api/v1/auth/telegram/link",
            auth="candidate",
            body={"id": 999000111, "auth_date": 1700000000, "hash": "invalid_hash", "first_name": "Demo"},
            expected_statuses=[400, 401, 503],
        ),
        make_request("List Telegram Channels (200)", "GET", "/api/v1/telegram/channels", expected_statuses=[200], capture_var="telegram_channel_id"),
        make_request(
            "Create Telegram Channel Mapping (201)",
            "POST",
            "/api/v1/telegram/channels",
            body={"job_category": "QA Testing {{$timestamp}}", "chat_id": "-1001234567890", "topic_thread_id": 42, "description": "QA routed CVs", "is_active": True},
            expected_statuses=[201],
            capture_var="telegram_channel_id",
        ),
        make_request(
            "Update Telegram Channel Mapping (200)",
            "PATCH",
            "/api/v1/telegram/channels/<int:channel_id>",
            body={"description": "Updated QA Telegram Topic"},
            expected_statuses=[200],
        ),
        make_request(
            "Create Real Telegram Forum Topic (201/503 if no bot token)",
            "POST",
            "/api/v1/telegram/channels/create-topic",
            body={"job_category": "Data Engineering {{$timestamp}}", "topic_name": "Data Engineering"},
            expected_statuses=[201, 400, 502, 503],
        ),
        make_request(
            "Sync Job Categories to Telegram Topics (200/503 if no bot token)",
            "POST",
            "/api/v1/telegram/channels/sync-categories",
            expected_statuses=[200, 400, 503],
        ),
        make_request("List Telegram Deliveries (200)", "GET", "/api/v1/telegram/deliveries", expected_statuses=[200], capture_var="telegram_delivery_id"),
        make_request(
            "Retry Failed Telegram Delivery (200/400/404)",
            "POST",
            "/api/v1/telegram/deliveries/<int:delivery_id>/retry",
            expected_statuses=[200, 400, 404, 502, 503],
        ),
    ]))

    # 14. Soft Delete & Trash
    soft_delete_specs = [
        ("Branches", "branches", "branch_id"),
        ("Departments", "departments", "department_id"),
        ("Teams", "teams", "team_id"),
        ("Users", "users", "user_id"),
        ("Master Data", "master-data", "item_id"),
        ("Leads", "leads", "lead_id"),
        ("Clients", "clients", "client_id"),
        ("Agreements", "agreements", "agreement_id"),
        ("Locations", "locations", "location_id"),
        ("Jobs", "jobs", "job_id"),
        ("Candidates", "candidates", "candidate_id"),
        ("Applications", "applications", "application_id"),
        ("Interviews", "interviews", "interview_id"),
        ("Offers", "offers", "offer_id"),
        ("Tasks", "tasks", "task_id"),
        ("Telegram Channels", "telegram-channels", "channel_id"),
    ]
    trash_items: list[dict[str, Any]] = [
        make_request("List Unified Trash Overview (200)", "GET", "/api/v1/trash", expected_statuses=[200]),
    ]
    for label, prefix, id_param in soft_delete_specs:
        trash_items.extend([
            make_request(f"List Deleted {label} (200)", "GET", f"/api/v1/{prefix}/deleted", expected_statuses=[200]),
            make_request(f"Soft Delete {label} (200)", "DELETE", f"/api/v1/{prefix}/<int:{id_param}>", expected_statuses=[200, 400, 404]),
            make_request(f"Restore {label} (200)", "POST", f"/api/v1/{prefix}/<int:{id_param}>/restore", expected_statuses=[200, 400, 404]),
        ])
    folders.append(make_folder("14. Soft Delete & Trash Management", trash_items))

    return {
        "info": {
            "_postman_id": "a7c1f2e0-5b4a-4f3e-9a88-202612190001",
            "name": "First Solutions Recruitment Platform API",
            "description": "Complete API test suite covering all 231 Flask endpoints with happy-path, validation, RBAC security, and soft-delete test cases.",
            "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
        },
        "auth": {
            "type": "bearer",
            "bearer": [{"key": "token", "value": "{{access_token}}", "type": "string"}],
        },
        "variable": [
            {"key": "base_url", "value": "http://127.0.0.1:5000"},
            {"key": "access_token", "value": ""},
            {"key": "refresh_token", "value": ""},
            {"key": "candidate_token", "value": ""},
            {"key": "client_token", "value": ""},
            {"key": "org_id", "value": "1"},
            {"key": "branch_id", "value": "1"},
            {"key": "department_id", "value": "1"},
            {"key": "team_id", "value": "1"},
            {"key": "role_id", "value": "1"},
            {"key": "user_id", "value": "1"},
            {"key": "master_data_id", "value": "1"},
            {"key": "lead_id", "value": "1"},
            {"key": "client_id", "value": "1"},
            {"key": "contact_id", "value": "1"},
            {"key": "agreement_id", "value": "1"},
            {"key": "location_id", "value": "1"},
            {"key": "job_id", "value": "1"},
            {"key": "job_uuid", "value": ""},
            {"key": "candidate_id", "value": "1"},
            {"key": "doc_id", "value": "1"},
            {"key": "candidate_doc_id", "value": "1"},
            {"key": "application_id", "value": "1"},
            {"key": "interview_id", "value": "1"},
            {"key": "offer_id", "value": "1"},
            {"key": "placement_id", "value": "1"},
            {"key": "invoice_id", "value": "1"},
            {"key": "guarantee_id", "value": "1"},
            {"key": "claim_id", "value": "1"},
            {"key": "commission_rule_id", "value": "1"},
            {"key": "commission_id", "value": "1"},
            {"key": "task_id", "value": "1"},
            {"key": "notification_id", "value": "1"},
            {"key": "blog_post_id", "value": "1"},
            {"key": "telegram_channel_id", "value": "1"},
            {"key": "telegram_delivery_id", "value": "1"},
            {"key": "avatar_filename", "value": "demo.png"},
        ],
        "item": folders,
    }


def build_environment() -> dict[str, Any]:
    """Create a ready-to-import Postman local environment with seeded credentials."""
    return {
        "id": "a7c1f2e0-5b4a-4f3e-9a88-202612190002",
        "name": "First Solutions Local",
        "values": [
            {"key": "base_url", "value": "http://127.0.0.1:5000", "type": "default", "enabled": True},
            {"key": "admin_email", "value": "admin@agency.local", "type": "default", "enabled": True},
            {"key": "admin_password", "value": "Admin123!", "type": "secret", "enabled": True},
            {"key": "recruiter_email", "value": "recruiter@agency.local", "type": "default", "enabled": True},
            {"key": "recruiter_password", "value": "Recruiter123!", "type": "secret", "enabled": True},
            {"key": "candidate_email", "value": "candidate@agency.local", "type": "default", "enabled": True},
            {"key": "candidate_password", "value": "Candidate123!", "type": "secret", "enabled": True},
            {"key": "client_email", "value": "client@wingdigital.example", "type": "default", "enabled": True},
            {"key": "client_password", "value": "Client123!", "type": "secret", "enabled": True},
        ],
        "_postman_variable_scope": "environment",
    }


def normalize_postman_path(url_obj: dict[str, Any]) -> str:
    """Reconstruct normalized parameterized path from Postman URL path segments for coverage checking."""
    reverse_map = {v: f"<{k}>" for k, v in PARAM_TOKEN_MAP.items() if k != "job_id"}
    reverse_map["{{job_uuid}}"] = "<job_id>"
    reverse_map["{{candidate_doc_id}}"] = "<int:doc_id>"
    reverse_map["{{avatar_filename}}"] = "<path:filename>"
    reverse_map["00000000-0000-0000-0000-000000000000"] = "<job_id>"

    segments = url_obj.get("path", [])
    norm_segs = [reverse_map.get(seg, seg) for seg in segments]
    joined = "/" + "/".join(norm_segs)
    if joined == "/api/docs":
        joined = "/api/docs/"
    return joined


def verify_route_coverage(collection: dict[str, Any]) -> tuple[int, int, list[str]]:
    """Verify every registered Flask API route (excluding Swagger static asset wildcard) is covered."""
    app = create_app("testing")
    expected_routes: set[tuple[str, str]] = set()
    for r in app.url_map.iter_rules():
        if r.endpoint == "static" or r.rule == "/api/docs/<path:path>":
            continue
        for method in r.methods:
            if method not in ("HEAD", "OPTIONS"):
                expected_routes.add((method, r.rule))

    covered: set[tuple[str, str]] = set()
    request_count = 0
    for folder in collection["item"]:
        for item in folder["item"]:
            request_count += 1
            req = item["request"]
            covered.add((req["method"], normalize_postman_path(req["url"])))

    missing = sorted(f"{m} {p}" for m, p in (expected_routes - covered))
    return len(expected_routes), request_count, missing


def main() -> int:
    out_dir = ROOT_DIR / "docs" / "postman"
    out_dir.mkdir(parents=True, exist_ok=True)

    collection = build_collection()
    environment = build_environment()

    expected_count, request_count, missing = verify_route_coverage(collection)
    if missing:
        print(f"ERROR: Missing {len(missing)} routes from Postman collection:")
        for m in missing:
            print(f"  - {m}")
        return 1

    col_path = out_dir / "First_Solutions_API.postman_collection.json"
    env_path = out_dir / "First_Solutions_Local.postman_environment.json"
    col_path.write_text(json.dumps(collection, indent=2) + "\n", encoding="utf-8")
    env_path.write_text(json.dumps(environment, indent=2) + "\n", encoding="utf-8")

    print(f"Generated {col_path} ({request_count} test requests covering {expected_count}/{expected_count} API endpoints)")
    print(f"Generated {env_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
