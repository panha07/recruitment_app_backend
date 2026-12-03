"""OpenAPI 3.0.3 specification and Swagger UI integration."""

from flask import Blueprint, jsonify
from flask_swagger_ui import get_swaggerui_blueprint

SWAGGER_URL = "/api/docs"
OPENAPI_SPEC_URL = "/api/openapi.json"

docs_bp = Blueprint("docs", __name__)


def _id_param(name: str) -> dict:
    return {
        "name": name,
        "in": "path",
        "required": True,
        "schema": {"type": "integer"},
    }


def _json_body(schema_ref: str, required: bool = True) -> dict:
    return {
        "required": required,
        "content": {"application/json": {"schema": {"$ref": f"#/components/schemas/{schema_ref}"}}},
    }


def _error_responses(*codes: int) -> dict:
    mapping = {
        400: "Validation or malformed JSON error",
        401: "Unauthorized — missing, invalid, or expired JWT",
        403: "Forbidden — insufficient RBAC role or scope",
        404: "Resource not found",
        409: "Conflict — duplicate unique value",
    }
    return {
        str(code): {
            "description": mapping.get(code, "Error"),
            "content": {"application/json": {"schema": {"$ref": "#/components/schemas/ErrorResponse"}}},
        }
        for code in codes
    }


OPENAPI_SPEC: dict = {
    "openapi": "3.0.3",
    "info": {
        "title": "Recruitment Management App API",
        "version": "1.0.0",
        "description": (
            "REST API for the HR Recruitment Agency Management System. "
            "Seeded dev admin credentials: `admin@agency.local` / `Admin123!`. "
            "Login via `POST /api/v1/auth/login`, copy `access_token`, and click **Authorize**."
        ),
    },
    "servers": [{"url": "/"}],
    "components": {
        "securitySchemes": {
            "bearerAuth": {
                "type": "http",
                "scheme": "bearer",
                "bearerFormat": "JWT",
            }
        },
        "schemas": {
            "ErrorResponse": {
                "type": "object",
                "properties": {
                    "error": {"type": "string"},
                    "message": {"type": "string"},
                    "status": {"type": "integer"},
                },
            },
            "LoginRequest": {
                "type": "object",
                "required": ["email", "password"],
                "properties": {
                    "email": {"type": "string", "example": "admin@agency.local"},
                    "password": {"type": "string", "example": "Admin123!"},
                },
            },
            "OrganizationUpdate": {
                "type": "object",
                "properties": {
                    "name": {"type": "string", "example": "Top Talent Agency"},
                    "currency": {"type": "string", "example": "USD"},
                    "default_tax_rate": {"type": "number", "example": 10.0},
                    "settings": {"type": "object"},
                },
            },
            "BranchCreate": {
                "type": "object",
                "required": ["name", "code"],
                "properties": {
                    "name": {"type": "string", "example": "Phnom Penh HQ"},
                    "code": {"type": "string", "example": "PNH"},
                    "location": {"type": "string", "example": "Phnom Penh"},
                    "is_active": {"type": "boolean", "default": True},
                },
            },
            "BranchUpdate": {
                "type": "object",
                "properties": {
                    "name": {"type": "string"},
                    "location": {"type": "string"},
                    "is_active": {"type": "boolean"},
                },
            },
            "DepartmentCreate": {
                "type": "object",
                "required": ["name", "code"],
                "properties": {
                    "name": {"type": "string", "example": "Executive Search"},
                    "code": {"type": "string", "example": "EXEC"},
                    "is_active": {"type": "boolean", "default": True},
                },
            },
            "TeamCreate": {
                "type": "object",
                "required": ["name"],
                "properties": {
                    "name": {"type": "string", "example": "Tech Hiring Team"},
                    "branch_id": {"type": "integer", "example": 1},
                    "manager_id": {"type": "integer"},
                    "is_active": {"type": "boolean", "default": True},
                },
            },
            "UserCreate": {
                "type": "object",
                "required": ["email", "password", "full_name", "role_id"],
                "properties": {
                    "email": {"type": "string", "example": "recruiter@agency.local"},
                    "password": {"type": "string", "example": "Recruiter123!"},
                    "full_name": {"type": "string", "example": "Jane Recruiter"},
                    "role_id": {"type": "integer", "example": 4},
                    "branch_id": {"type": "integer", "example": 1},
                    "team_id": {"type": "integer", "example": 1},
                    "department_id": {"type": "integer"},
                    "portal_type": {"type": "string", "example": "staff"},
                    "is_active": {"type": "boolean", "default": True},
                },
            },
            "UserUpdate": {
                "type": "object",
                "properties": {
                    "full_name": {"type": "string"},
                    "password": {"type": "string"},
                    "branch_id": {"type": "integer"},
                    "department_id": {"type": "integer"},
                    "team_id": {"type": "integer"},
                    "role_id": {"type": "integer"},
                    "is_active": {"type": "boolean"},
                },
            },
            "RolePermissionsUpdate": {
                "type": "object",
                "required": ["permissions"],
                "properties": {
                    "permissions": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "required": ["resource", "action", "scope"],
                            "properties": {
                                "resource": {"type": "string", "example": "jobs"},
                                "action": {"type": "string", "example": "manage"},
                                "scope": {"type": "string", "example": "assigned"},
                            },
                        },
                    }
                },
            },
            "MasterDataCreate": {
                "type": "object",
                "required": ["category", "code", "label"],
                "properties": {
                    "category": {"type": "string", "example": "skill"},
                    "code": {"type": "string", "example": "FLASK"},
                    "label": {"type": "string", "example": "Flask"},
                    "is_active": {"type": "boolean", "default": True},
                },
            },
            "MasterDataUpdate": {
                "type": "object",
                "properties": {
                    "label": {"type": "string"},
                    "is_active": {"type": "boolean"},
                },
            },
            "JobInput": {
                "type": "object",
                "required": ["title", "department"],
                "properties": {
                    "title": {"type": "string", "example": "Senior Python Developer"},
                    "department": {"type": "string", "example": "Engineering"},
                    "status": {"type": "string", "example": "open"},
                    "location": {"type": "string", "example": "remote"},
                    "description": {"type": "string"},
                },
            },
            "CandidateInput": {
                "type": "object",
                "required": ["name", "email"],
                "properties": {
                    "name": {"type": "string", "example": "Alice Doe"},
                    "email": {"type": "string", "example": "alice@example.com"},
                    "stage": {"type": "string", "example": "applied"},
                    "job_id": {"type": "integer", "example": 1},
                    "notes": {"type": "string"},
                },
            },
        },
    },
    "paths": {
        "/api/health": {
            "get": {
                "tags": ["System"],
                "summary": "Health check",
                "responses": {"200": {"description": "Service is healthy"}},
            }
        },
        "/api/v1/auth/login": {
            "post": {
                "tags": ["Auth"],
                "summary": "Login and obtain JWT access & refresh tokens",
                "requestBody": _json_body("LoginRequest"),
                "responses": {
                    "200": {"description": "Tokens issued"},
                    **_error_responses(400, 401, 403),
                },
            }
        },
        "/api/v1/auth/refresh": {
            "post": {
                "tags": ["Auth"],
                "summary": "Refresh access token using a JWT refresh token",
                "security": [{"bearerAuth": []}],
                "responses": {
                    "200": {"description": "New access token"},
                    **_error_responses(401),
                },
            }
        },
        "/api/v1/auth/me": {
            "get": {
                "tags": ["Auth"],
                "summary": "Get current authenticated user and effective permissions",
                "security": [{"bearerAuth": []}],
                "responses": {
                    "200": {"description": "Current user profile"},
                    **_error_responses(401),
                },
            }
        },
        "/api/v1/organizations": {
            "get": {
                "tags": ["Admin"],
                "summary": "List organizations",
                "security": [{"bearerAuth": []}],
                "responses": {
                    "200": {"description": "Organization list"},
                    **_error_responses(401, 403),
                },
            }
        },
        "/api/v1/organizations/{org_id}": {
            "patch": {
                "tags": ["Admin"],
                "summary": "Update organization settings",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("org_id")],
                "requestBody": _json_body("OrganizationUpdate"),
                "responses": {
                    "200": {"description": "Organization updated"},
                    **_error_responses(400, 401, 403, 404),
                },
            }
        },
        "/api/v1/branches": {
            "get": {
                "tags": ["Admin"],
                "summary": "List branches",
                "security": [{"bearerAuth": []}],
                "responses": {"200": {"description": "Branch list"}, **_error_responses(401, 403)},
            },
            "post": {
                "tags": ["Admin"],
                "summary": "Create branch",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("BranchCreate"),
                "responses": {
                    "201": {"description": "Branch created"},
                    **_error_responses(400, 401, 403, 409),
                },
            },
        },
        "/api/v1/branches/{branch_id}": {
            "patch": {
                "tags": ["Admin"],
                "summary": "Update branch",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("branch_id")],
                "requestBody": _json_body("BranchUpdate"),
                "responses": {
                    "200": {"description": "Branch updated"},
                    **_error_responses(400, 401, 403, 404),
                },
            }
        },
        "/api/v1/departments": {
            "get": {
                "tags": ["Admin"],
                "summary": "List departments",
                "security": [{"bearerAuth": []}],
                "responses": {
                    "200": {"description": "Department list"},
                    **_error_responses(401, 403),
                },
            },
            "post": {
                "tags": ["Admin"],
                "summary": "Create department",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("DepartmentCreate"),
                "responses": {
                    "201": {"description": "Department created"},
                    **_error_responses(400, 401, 403, 409),
                },
            },
        },
        "/api/v1/teams": {
            "get": {
                "tags": ["Staff & Teams"],
                "summary": "List teams (scoped by RBAC)",
                "security": [{"bearerAuth": []}],
                "responses": {"200": {"description": "Team list"}, **_error_responses(401, 403)},
            },
            "post": {
                "tags": ["Staff & Teams"],
                "summary": "Create team (admin only)",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("TeamCreate"),
                "responses": {
                    "201": {"description": "Team created"},
                    **_error_responses(400, 401, 403),
                },
            },
        },
        "/api/v1/users": {
            "get": {
                "tags": ["Staff & Teams"],
                "summary": "List users (scoped: admin=all, manager=team)",
                "security": [{"bearerAuth": []}],
                "responses": {"200": {"description": "User list"}, **_error_responses(401, 403)},
            },
            "post": {
                "tags": ["Staff & Teams"],
                "summary": "Create user (scoped: admin=all, manager=own team non-admin)",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("UserCreate"),
                "responses": {
                    "201": {"description": "User created"},
                    **_error_responses(400, 401, 403, 409),
                },
            },
        },
        "/api/v1/users/{user_id}": {
            "get": {
                "tags": ["Staff & Teams"],
                "summary": "Get user by ID",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("user_id")],
                "responses": {
                    "200": {"description": "User detail"},
                    **_error_responses(401, 403, 404),
                },
            },
            "patch": {
                "tags": ["Staff & Teams"],
                "summary": "Update user",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("user_id")],
                "requestBody": _json_body("UserUpdate"),
                "responses": {
                    "200": {"description": "User updated"},
                    **_error_responses(400, 401, 403, 404),
                },
            },
        },
        "/api/v1/roles": {
            "get": {
                "tags": ["RBAC"],
                "summary": "List roles and assigned permissions",
                "security": [{"bearerAuth": []}],
                "responses": {"200": {"description": "Role list"}, **_error_responses(401, 403)},
            }
        },
        "/api/v1/roles/{role_id}/permissions": {
            "put": {
                "tags": ["RBAC"],
                "summary": "Replace permissions for a role",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("role_id")],
                "requestBody": _json_body("RolePermissionsUpdate"),
                "responses": {
                    "200": {"description": "Permissions updated"},
                    **_error_responses(400, 401, 403, 404),
                },
            }
        },
        "/api/v1/master-data": {
            "get": {
                "tags": ["Master Data"],
                "summary": "List master lookup items",
                "security": [{"bearerAuth": []}],
                "parameters": [
                    {
                        "name": "category",
                        "in": "query",
                        "required": False,
                        "schema": {"type": "string"},
                    }
                ],
                "responses": {
                    "200": {"description": "Master data list"},
                    **_error_responses(401),
                },
            },
            "post": {
                "tags": ["Master Data"],
                "summary": "Create master data item",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("MasterDataCreate"),
                "responses": {
                    "201": {"description": "Created"},
                    **_error_responses(400, 401, 403, 409),
                },
            },
        },
        "/api/v1/master-data/{item_id}": {
            "patch": {
                "tags": ["Master Data"],
                "summary": "Update master data item",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("item_id")],
                "requestBody": _json_body("MasterDataUpdate"),
                "responses": {
                    "200": {"description": "Updated"},
                    **_error_responses(400, 401, 403, 404),
                },
            }
        },
        "/api/v1/audit-logs": {
            "get": {
                "tags": ["Audit"],
                "summary": "List recent audit log entries",
                "security": [{"bearerAuth": []}],
                "parameters": [
                    {
                        "name": "entity_type",
                        "in": "query",
                        "required": False,
                        "schema": {"type": "string"},
                    }
                ],
                "responses": {
                    "200": {"description": "Audit log entries"},
                    **_error_responses(401, 403),
                },
            }
        },
        "/api/jobs": {
            "get": {
                "tags": ["Starter Recruitment"],
                "summary": "List starter jobs (in-memory)",
                "responses": {"200": {"description": "Jobs list"}},
            },
            "post": {
                "tags": ["Starter Recruitment"],
                "summary": "Create starter job (in-memory)",
                "requestBody": _json_body("JobInput"),
                "responses": {"201": {"description": "Job created"}, **_error_responses(400)},
            },
        },
        "/api/jobs/{item_id}": {
            "get": {
                "tags": ["Starter Recruitment"],
                "summary": "Get starter job",
                "parameters": [_id_param("item_id")],
                "responses": {"200": {"description": "Job detail"}, **_error_responses(404)},
            },
            "patch": {
                "tags": ["Starter Recruitment"],
                "summary": "Update starter job",
                "parameters": [_id_param("item_id")],
                "requestBody": _json_body("JobInput"),
                "responses": {"200": {"description": "Job updated"}, **_error_responses(400, 404)},
            },
            "delete": {
                "tags": ["Starter Recruitment"],
                "summary": "Delete starter job",
                "parameters": [_id_param("item_id")],
                "responses": {"204": {"description": "Job deleted"}, **_error_responses(404)},
            },
        },
        "/api/candidates": {
            "get": {
                "tags": ["Starter Recruitment"],
                "summary": "List starter candidates (in-memory)",
                "responses": {"200": {"description": "Candidates list"}},
            },
            "post": {
                "tags": ["Starter Recruitment"],
                "summary": "Create starter candidate (in-memory)",
                "requestBody": _json_body("CandidateInput"),
                "responses": {"201": {"description": "Candidate created"}, **_error_responses(400)},
            },
        },
        "/api/candidates/{item_id}": {
            "get": {
                "tags": ["Starter Recruitment"],
                "summary": "Get starter candidate",
                "parameters": [_id_param("item_id")],
                "responses": {
                    "200": {"description": "Candidate detail"},
                    **_error_responses(404),
                },
            },
            "patch": {
                "tags": ["Starter Recruitment"],
                "summary": "Update starter candidate",
                "parameters": [_id_param("item_id")],
                "requestBody": _json_body("CandidateInput"),
                "responses": {
                    "200": {"description": "Candidate updated"},
                    **_error_responses(400, 404),
                },
            },
            "delete": {
                "tags": ["Starter Recruitment"],
                "summary": "Delete starter candidate",
                "parameters": [_id_param("item_id")],
                "responses": {
                    "204": {"description": "Candidate deleted"},
                    **_error_responses(404),
                },
            },
        },
    },
}


@docs_bp.get("/openapi.json")
def openapi_spec():
    """Serve the OpenAPI 3.0.3 JSON specification."""
    return jsonify(OPENAPI_SPEC), 200


def create_swagger_ui_blueprint():
    """Build the Swagger UI blueprint pointing at /api/openapi.json."""
    return get_swaggerui_blueprint(
        SWAGGER_URL,
        OPENAPI_SPEC_URL,
        config={
            "app_name": "Recruitment Management App API",
            "persistAuthorization": True,
        },
    )
