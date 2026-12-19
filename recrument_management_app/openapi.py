"""OpenAPI 3.0.3 specification and Swagger UI integration."""

from flask import Blueprint, jsonify
from flask_swagger_ui import get_swaggerui_blueprint

from recrument_management_app.services.soft_delete import SOFT_DELETE_SPECS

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
        429: "Too Many Requests — temporary login lockout",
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
            "ForgotPasswordRequest": {
                "type": "object",
                "required": ["email"],
                "properties": {
                    "email": {"type": "string", "example": "admin@agency.local"},
                },
            },
            "VerifyResetOtpRequest": {
                "type": "object",
                "required": ["email", "otp"],
                "properties": {
                    "email": {"type": "string", "example": "admin@agency.local"},
                    "otp": {"type": "string", "example": "123456"},
                },
            },
            "ResetPasswordRequest": {
                "type": "object",
                "required": ["email", "otp", "new_password"],
                "properties": {
                    "email": {"type": "string", "example": "admin@agency.local"},
                    "otp": {"type": "string", "example": "123456"},
                    "new_password": {"type": "string", "example": "NewStrongPass1!"},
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
            "LocationInput": {
                "type": "object",
                "required": ["province_city"],
                "properties": {
                    "province_city": {"type": "string", "example": "Phnom Penh"},
                    "district": {"type": "string", "example": "Chamkar Mon"},
                    "address_detail": {"type": "string", "example": "#12, Street 310, BKK 1"},
                    "is_active": {"type": "boolean", "default": True},
                },
            },
            "JobInput": {
                "type": "object",
                "required": ["client_id", "agreement_id", "title"],
                "properties": {
                    "client_id": {"type": "integer", "example": 1},
                    "agreement_id": {"type": "integer", "example": 1},
                    "title": {"type": "string", "example": "Senior Python Developer"},
                    "department": {"type": "string", "example": "Information Technology"},
                    "employment_type": {"type": "string", "example": "full_time"},
                    "headcount": {"type": "integer", "example": 2},
                    "salary_min": {"type": "number", "example": 1000},
                    "salary_max": {"type": "number", "example": 1500},
                    "location_id": {"type": "integer", "example": 1},
                    "province_city": {"type": "string", "example": "Phnom Penh"},
                    "district": {"type": "string", "example": "Chamkar Mon"},
                    "address_detail": {"type": "string", "example": "#12, Street 310, BKK 1"},
                    "location": {"type": "string", "example": "Phnom Penh"},
                    "experience_years": {"type": "integer", "example": 3},
                    "required_skills": {"type": "array", "items": {"type": "string"}, "example": ["Python", "Flask"]},
                    "priority": {"type": "string", "example": "high"},
                    "description": {"type": "string"},
                },
            },
            "JobAssignmentInput": {
                "type": "object",
                "required": ["user_id"],
                "properties": {
                    "user_id": {"type": "integer", "example": 3},
                    "assignment_role": {"type": "string", "example": "recruiter"},
                },
            },
            "CandidateInput": {
                "type": "object",
                "required": ["full_name", "email"],
                "properties": {
                    "full_name": {"type": "string", "example": "Alice Doe"},
                    "email": {"type": "string", "example": "alice@example.com"},
                    "phone": {"type": "string", "example": "+85512999888"},
                    "location": {"type": "string", "example": "Phnom Penh"},
                    "current_position": {"type": "string", "example": "Backend Developer"},
                    "experience_years": {"type": "integer", "example": 4},
                    "skills": {"type": "array", "items": {"type": "string"}, "example": ["Python", "SQL"]},
                    "expected_salary": {"type": "number", "example": 1400},
                    "source": {"type": "string", "example": "LINKEDIN"},
                    "consent_given": {"type": "boolean", "example": True},
                },
            },
            "CandidateMergeInput": {
                "type": "object",
                "required": ["source_candidate_id", "target_candidate_id"],
                "properties": {
                    "source_candidate_id": {"type": "integer"},
                    "target_candidate_id": {"type": "integer"},
                },
            },
            "CandidateDocumentInput": {
                "type": "object",
                "required": ["filename", "storage_key"],
                "properties": {
                    "doc_type": {"type": "string", "example": "cv"},
                    "filename": {"type": "string", "example": "alice_cv.pdf"},
                    "storage_key": {"type": "string", "example": "private/cvs/alice_cv.pdf"},
                },
            },
            "ApplicationCreateInput": {
                "type": "object",
                "required": ["job_id", "candidate_id"],
                "properties": {
                    "job_id": {"type": "integer", "example": 1},
                    "candidate_id": {"type": "integer", "example": 1},
                    "assigned_recruiter_id": {"type": "integer"},
                    "evaluation_notes": {"type": "string"},
                },
            },
            "ApplicationTransitionInput": {
                "type": "object",
                "required": ["stage"],
                "properties": {
                    "stage": {"type": "string", "example": "screening"},
                    "reason": {"type": "string"},
                    "notes": {"type": "string"},
                    "evaluation_notes": {"type": "string"},
                    "internal_notes": {"type": "string"},
                },
            },
            "InterviewCreateInput": {
                "type": "object",
                "required": ["application_id", "scheduled_at"],
                "properties": {
                    "application_id": {"type": "integer", "example": 1},
                    "round_name": {"type": "string", "example": "technical"},
                    "interview_type": {"type": "string", "example": "online"},
                    "scheduled_at": {"type": "string", "example": "2026-12-15T10:00:00+00:00"},
                    "timezone": {"type": "string", "example": "Asia/Phnom_Penh"},
                    "location_or_link": {"type": "string", "example": "https://meet.example.com/abc"},
                    "interviewer_names": {"type": "array", "items": {"type": "string"}, "example": ["Tech Lead"]},
                },
            },
            "InterviewFeedbackInput": {
                "type": "object",
                "required": ["recommendation"],
                "properties": {
                    "score": {"type": "number", "example": 8.5},
                    "recommendation": {"type": "string", "example": "pass"},
                    "comments": {"type": "string", "example": "Strong Python and SQL skills."},
                    "is_internal": {"type": "boolean", "default": True},
                },
            },
            "OfferCreateInput": {
                "type": "object",
                "required": ["application_id", "offered_salary"],
                "properties": {
                    "application_id": {"type": "integer", "example": 1},
                    "offered_salary": {"type": "number", "example": 1500},
                    "currency": {"type": "string", "example": "USD"},
                    "benefits": {"type": "object", "example": {"health_insurance": True}},
                    "proposed_joining_date": {"type": "string", "example": "2027-01-15"},
                    "expiry_date": {"type": "string", "example": "2026-12-25"},
                },
            },
            "OfferRespondInput": {
                "type": "object",
                "required": ["response"],
                "properties": {
                    "response": {"type": "string", "example": "accept"},
                    "decline_reason": {"type": "string"},
                    "evidence_doc_key": {"type": "string", "example": "offers/signed_offer_1.pdf"},
                    "proposed_joining_date": {"type": "string", "example": "2027-01-15"},
                },
            },
            "PlacementCreateInput": {
                "type": "object",
                "required": ["application_id", "joining_evidence"],
                "properties": {
                    "application_id": {"type": "integer", "example": 1},
                    "joining_date": {"type": "string", "example": "2027-01-15"},
                    "joining_evidence": {"type": "string", "example": "Signed employment confirmation letter"},
                    "agreed_salary": {"type": "number", "example": 1500},
                    "replaces_placement_id": {"type": "integer"},
                },
            },
            "GuaranteeClaimCreateInput": {
                "type": "object",
                "required": ["claim_type", "reason"],
                "properties": {
                    "claim_type": {"type": "string", "example": "replacement"},
                    "reason": {"type": "string", "example": "Candidate resigned within 30 days"},
                    "evidence": {"type": "string", "example": "Resignation letter"},
                },
            },
            "GuaranteeClaimResolveInput": {
                "type": "object",
                "required": ["decision"],
                "properties": {
                    "decision": {"type": "string", "example": "approve"},
                    "resolution_notes": {"type": "string"},
                    "credit_amount": {"type": "number"},
                },
            },
            "InvoiceCreateInput": {
                "type": "object",
                "required": ["client_id", "agreement_id", "items"],
                "properties": {
                    "client_id": {"type": "integer", "example": 1},
                    "agreement_id": {"type": "integer", "example": 1},
                    "idempotency_key": {"type": "string"},
                    "tax_rate": {"type": "number", "example": 0.0},
                    "items": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "required": ["description", "amount"],
                            "properties": {
                                "placement_id": {"type": "integer"},
                                "description": {"type": "string", "example": "Retainer fee"},
                                "amount": {"type": "number", "example": 500},
                            },
                        },
                    },
                },
            },
            "PaymentCreateInput": {
                "type": "object",
                "required": ["amount"],
                "properties": {
                    "amount": {"type": "number", "example": 1500},
                    "method": {"type": "string", "example": "bank_transfer"},
                    "payment_date": {"type": "string", "example": "2027-01-20"},
                    "reference": {"type": "string", "example": "TXN-2027-001"},
                },
            },
            "CreditNoteCreateInput": {
                "type": "object",
                "required": ["invoice_id", "amount", "reason"],
                "properties": {
                    "invoice_id": {"type": "integer", "example": 1},
                    "amount": {"type": "number", "example": 500},
                    "reason": {"type": "string", "example": "Guarantee credit"},
                },
            },
            "ExpenseCreateInput": {
                "type": "object",
                "required": ["category", "amount"],
                "properties": {
                    "category": {"type": "string", "example": "job_portal_ads"},
                    "amount": {"type": "number", "example": 120},
                    "incurred_on": {"type": "string", "example": "2026-12-03"},
                    "description": {"type": "string"},
                },
            },
            "CommissionRuleCreateInput": {
                "type": "object",
                "required": ["name", "rate_pct"],
                "properties": {
                    "name": {"type": "string", "example": "Standard Recruiter 10%"},
                    "role_type": {"type": "string", "example": "recruiter"},
                    "rate_pct": {"type": "number", "example": 10.0},
                    "trigger_event": {"type": "string", "example": "paid"},
                },
            },
            "CommissionEvaluateInput": {
                "type": "object",
                "required": ["placement_id"],
                "properties": {
                    "placement_id": {"type": "integer", "example": 1},
                    "user_id": {"type": "integer"},
                    "rule_id": {"type": "integer"},
                    "rate_pct": {"type": "number"},
                },
            },
            "CandidatePortalRegisterInput": {
                "type": "object",
                "required": ["full_name", "email", "password", "otp"],
                "properties": {
                    "full_name": {"type": "string", "example": "Sokha Dev"},
                    "email": {"type": "string", "example": "sokha@example.com"},
                    "password": {"type": "string", "example": "Pass1234!"},
                    "otp": {"type": "string", "example": "123456"},
                    "phone": {"type": "string", "example": "+85512998877"},
                    "location": {"type": "string", "example": "Phnom Penh"},
                    "skills": {"type": "array", "items": {"type": "string"}, "example": ["Python"]},
                    "consent_given": {"type": "boolean", "default": True},
                },
            },
            "PortalApplyInput": {
                "type": "object",
                "required": ["job_id"],
                "properties": {"job_id": {"type": "integer", "example": 1}},
            },
            "ClientPortalJobInput": {
                "type": "object",
                "required": ["title"],
                "properties": {
                    "title": {"type": "string", "example": "QA Engineer"},
                    "department": {"type": "string", "example": "QA"},
                    "headcount": {"type": "integer", "example": 1},
                    "location_id": {"type": "integer", "example": 1},
                    "province_city": {"type": "string", "example": "Phnom Penh"},
                    "district": {"type": "string", "example": "Daun Penh"},
                    "address_detail": {"type": "string", "example": "Street 19"},
                    "location": {"type": "string", "example": "Phnom Penh"},
                    "description": {"type": "string"},
                },
            },
            "ClientSubmissionDecisionInput": {
                "type": "object",
                "required": ["decision"],
                "properties": {
                    "decision": {"type": "string", "example": "approve"},
                    "reason": {"type": "string"},
                    "notes": {"type": "string"},
                },
            },
            "ClientPortalClaimInput": {
                "type": "object",
                "required": ["placement_id", "claim_type", "reason"],
                "properties": {
                    "placement_id": {"type": "integer", "example": 1},
                    "claim_type": {"type": "string", "example": "replacement"},
                    "reason": {"type": "string", "example": "Employee resigned during guarantee"},
                    "evidence": {"type": "string"},
                },
            },
            "TaskCreateInput": {
                "type": "object",
                "required": ["title"],
                "properties": {
                    "title": {"type": "string", "example": "Follow up with client HR"},
                    "description": {"type": "string"},
                    "assigned_to_id": {"type": "integer"},
                    "entity_type": {"type": "string", "example": "client"},
                    "entity_id": {"type": "integer"},
                    "priority": {"type": "string", "example": "high"},
                    "due_at": {"type": "string"},
                },
            },
            "TaskUpdateInput": {
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "description": {"type": "string"},
                    "priority": {"type": "string"},
                    "status": {"type": "string", "example": "completed"},
                    "due_at": {"type": "string"},
                },
            },
            "TelegramLoginInput": {
                "type": "object",
                "required": ["id", "auth_date", "hash"],
                "properties": {
                    "id": {"type": "integer", "example": 123456789},
                    "auth_date": {"type": "integer", "example": 1764770000},
                    "hash": {"type": "string"},
                    "first_name": {"type": "string", "example": "Sokha"},
                    "last_name": {"type": "string", "example": "Dev"},
                    "username": {"type": "string", "example": "sokha_dev"},
                    "photo_url": {"type": "string"},
                },
            },
            "TelegramRegisterInput": {
                "type": "object",
                "required": ["id", "auth_date", "hash"],
                "properties": {
                    "id": {"type": "integer", "example": 123456789},
                    "auth_date": {"type": "integer", "example": 1764770000},
                    "hash": {"type": "string"},
                    "first_name": {"type": "string", "example": "Sokha"},
                    "last_name": {"type": "string", "example": "Dev"},
                    "username": {"type": "string", "example": "sokha_dev"},
                    "email": {"type": "string", "example": "sokha@example.com"},
                    "phone": {"type": "string", "example": "+85512998877"},
                    "skills": {"type": "array", "items": {"type": "string"}, "example": ["Python"]},
                    "cv_filename": {"type": "string", "example": "sokha_cv.pdf"},
                    "cv_storage_key": {"type": "string", "example": "cvs/sokha_cv.pdf"},
                },
            },
            "TelegramChannelInput": {
                "type": "object",
                "required": ["job_category", "chat_id"],
                "properties": {
                    "job_category": {"type": "string", "example": "Information Technology"},
                    "chat_id": {"type": "string", "example": "-1001234567890"},
                    "topic_thread_id": {"type": "integer"},
                    "description": {"type": "string", "example": "IT Recruiters Group"},
                    "is_active": {"type": "boolean", "default": True},
                },
            },
            "AiJobGenerateInput": {
                "type": "object",
                "required": ["title"],
                "properties": {
                    "title": {"type": "string", "example": "Senior Python Developer"},
                    "department": {"type": "string", "example": "Information Technology"},
                    "experience_years": {"type": "integer", "example": 3},
                    "employment_type": {"type": "string", "example": "full_time"},
                    "province_city": {"type": "string", "example": "Phnom Penh"},
                    "key_skills": {"type": "array", "items": {"type": "string"}, "example": ["Python", "Flask", "SQL"]},
                    "notes": {"type": "string"},
                    "mode": {"type": "string", "example": "both"},
                },
            },
            "LeadCreate": {
                "type": "object",
                "required": ["company_name", "contact_name"],
                "properties": {
                    "company_name": {"type": "string", "example": "ABC Tech Co."},
                    "contact_name": {"type": "string", "example": "Sokha Chan"},
                    "email": {"type": "string", "example": "sokha@abctech.com"},
                    "phone": {"type": "string", "example": "+85512345678"},
                    "industry": {"type": "string", "example": "IT"},
                    "source": {"type": "string", "example": "LINKEDIN"},
                    "assigned_to_id": {"type": "integer"},
                },
            },
            "LeadUpdate": {
                "type": "object",
                "properties": {
                    "company_name": {"type": "string"},
                    "contact_name": {"type": "string"},
                    "email": {"type": "string"},
                    "phone": {"type": "string"},
                    "status": {"type": "string", "example": "qualified"},
                    "lost_reason": {"type": "string"},
                    "next_follow_up_at": {"type": "string", "example": "2026-12-10T09:00:00+00:00"},
                },
            },
            "LeadActivityCreate": {
                "type": "object",
                "required": ["activity_type", "summary"],
                "properties": {
                    "activity_type": {"type": "string", "example": "call"},
                    "summary": {"type": "string", "example": "Discussed 5 developer openings."},
                    "scheduled_at": {"type": "string"},
                },
            },
            "ProposalCreate": {
                "type": "object",
                "required": ["fee_type", "fee_value"],
                "properties": {
                    "fee_type": {"type": "string", "example": "monthly_pct"},
                    "fee_value": {"type": "number", "example": 100.0},
                    "currency": {"type": "string", "example": "USD"},
                    "payment_terms_days": {"type": "integer", "example": 30},
                    "guarantee_days": {"type": "integer", "example": 90},
                    "terms_text": {"type": "string"},
                    "status": {"type": "string", "example": "sent"},
                },
            },
            "ClientCreate": {
                "type": "object",
                "required": ["name"],
                "properties": {
                    "name": {"type": "string", "example": "ABC Company"},
                    "industry": {"type": "string", "example": "IT"},
                    "company_reg": {"type": "string", "example": "REG-2026-88"},
                    "address": {"type": "string", "example": "Phnom Penh"},
                    "billing_info": {"type": "object"},
                    "status": {"type": "string", "example": "active"},
                },
            },
            "ClientContactCreate": {
                "type": "object",
                "required": ["name"],
                "properties": {
                    "name": {"type": "string", "example": "Dara Kim"},
                    "email": {"type": "string", "example": "dara@abc.com"},
                    "phone": {"type": "string", "example": "+85511223344"},
                    "title": {"type": "string", "example": "HR Manager"},
                    "is_primary": {"type": "boolean", "default": True},
                },
            },
            "AgreementCreate": {
                "type": "object",
                "required": ["client_id", "start_date", "expiry_date", "fee_type", "fee_value"],
                "properties": {
                    "client_id": {"type": "integer", "example": 1},
                    "start_date": {"type": "string", "example": "2026-12-01"},
                    "expiry_date": {"type": "string", "example": "2027-12-01"},
                    "fee_type": {"type": "string", "example": "monthly_pct"},
                    "fee_value": {"type": "number", "example": 100.0},
                    "currency": {"type": "string", "example": "USD"},
                    "payment_terms_days": {"type": "integer", "example": 30},
                    "guarantee_days": {"type": "integer", "example": 90},
                    "replacement_policy": {"type": "string", "example": "1 free replacement within 90 days"},
                    "refund_policy": {"type": "string"},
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
                    **_error_responses(400, 401, 403, 429),
                },
            }
        },
        "/api/v1/auth/forgot-password": {
            "post": {
                "tags": ["Auth"],
                "summary": "Request a 6-digit OTP verification code by email",
                "requestBody": _json_body("ForgotPasswordRequest"),
                "responses": {
                    "200": {"description": "Generic confirmation returned"},
                    **_error_responses(400, 429),
                },
            }
        },
        "/api/v1/auth/verify-reset-otp": {
            "post": {
                "tags": ["Auth"],
                "summary": "Verify a 6-digit password reset OTP before resetting password",
                "requestBody": _json_body("VerifyResetOtpRequest"),
                "responses": {
                    "200": {"description": "OTP is valid"},
                    **_error_responses(400),
                },
            }
        },
        "/api/v1/auth/reset-password": {
            "post": {
                "tags": ["Auth"],
                "summary": "Verify OTP and set a new account password",
                "requestBody": _json_body("ResetPasswordRequest"),
                "responses": {
                    "200": {"description": "Password reset complete"},
                    **_error_responses(400),
                },
            }
        },
        "/api/v1/auth/request-register-otp": {
            "post": {
                "tags": ["Auth"],
                "summary": "Send a 6-digit registration verification OTP by email",
                "requestBody": _json_body("ForgotPasswordRequest"),
                "responses": {
                    "200": {"description": "Verification code dispatched"},
                    **_error_responses(400, 409, 429),
                },
            }
        },
        "/api/v1/auth/verify-register-otp": {
            "post": {
                "tags": ["Auth"],
                "summary": "Verify a 6-digit registration OTP before account creation",
                "requestBody": _json_body("VerifyResetOtpRequest"),
                "responses": {
                    "200": {"description": "OTP is valid"},
                    **_error_responses(400),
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
            },
            "patch": {
                "tags": ["Auth"],
                "summary": "Update authenticated user display name or avatar_url",
                "security": [{"bearerAuth": []}],
                "responses": {
                    "200": {"description": "Updated user profile"},
                    **_error_responses(400, 401),
                },
            },
        },
        "/api/v1/auth/me/avatar": {
            "post": {
                "tags": ["Auth"],
                "summary": "Upload or set authenticated user profile photo",
                "security": [{"bearerAuth": []}],
                "responses": {
                    "200": {"description": "Avatar updated"},
                    **_error_responses(400, 401),
                },
            },
            "delete": {
                "tags": ["Auth"],
                "summary": "Remove authenticated user profile photo",
                "security": [{"bearerAuth": []}],
                "responses": {
                    "200": {"description": "Avatar removed"},
                    **_error_responses(401),
                },
            },
        },
        "/api/v1/auth/avatars/{filename}": {
            "get": {
                "tags": ["Auth"],
                "summary": "Serve uploaded user profile photo",
                "parameters": [{"name": "filename", "in": "path", "required": True, "schema": {"type": "string"}}],
                "responses": {"200": {"description": "Image bytes"}, **_error_responses(404)},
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
            },
            "post": {
                "tags": ["RBAC"],
                "summary": "Create a custom RBAC role",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("RoleCreate"),
                "responses": {
                    "201": {"description": "Role created"},
                    **_error_responses(400, 401, 403, 409),
                },
            },
        },
        "/api/v1/roles/{role_id}": {
            "patch": {
                "tags": ["RBAC"],
                "summary": "Update a custom RBAC role",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("role_id")],
                "requestBody": _json_body("RoleUpdate"),
                "responses": {
                    "200": {"description": "Role updated"},
                    **_error_responses(400, 401, 403, 404, 409),
                },
            },
            "delete": {
                "tags": ["RBAC"],
                "summary": "Delete an unused custom RBAC role",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("role_id")],
                "responses": {
                    "200": {"description": "Role deleted"},
                    **_error_responses(400, 401, 403, 404, 409),
                },
            },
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
        "/api/v1/leads": {
            "get": {
                "tags": ["CRM - Leads"],
                "summary": "List leads (scoped for sales)",
                "security": [{"bearerAuth": []}],
                "parameters": [{"name": "status", "in": "query", "schema": {"type": "string"}}],
                "responses": {"200": {"description": "Lead list"}, **_error_responses(401, 403)},
            },
            "post": {
                "tags": ["CRM - Leads"],
                "summary": "Create lead",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("LeadCreate"),
                "responses": {"201": {"description": "Lead created"}, **_error_responses(400, 401, 403)},
            },
        },
        "/api/v1/leads/{lead_id}": {
            "get": {
                "tags": ["CRM - Leads"],
                "summary": "Get lead by ID",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("lead_id")],
                "responses": {"200": {"description": "Lead detail"}, **_error_responses(401, 403, 404)},
            },
            "patch": {
                "tags": ["CRM - Leads"],
                "summary": "Update lead and transition status",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("lead_id")],
                "requestBody": _json_body("LeadUpdate"),
                "responses": {"200": {"description": "Lead updated"}, **_error_responses(400, 401, 403, 404)},
            },
        },
        "/api/v1/leads/{lead_id}/convert": {
            "post": {
                "tags": ["CRM - Leads"],
                "summary": "Convert lead to Client and primary contact",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("lead_id")],
                "responses": {"201": {"description": "Lead converted"}, **_error_responses(400, 401, 403, 404, 409)},
            }
        },
        "/api/v1/leads/{lead_id}/activities": {
            "get": {
                "tags": ["CRM - Leads"],
                "summary": "List communication/follow-up activities for a lead",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("lead_id")],
                "responses": {"200": {"description": "Activity list"}, **_error_responses(401, 403, 404)},
            },
            "post": {
                "tags": ["CRM - Leads"],
                "summary": "Log activity on a lead",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("lead_id")],
                "requestBody": _json_body("LeadActivityCreate"),
                "responses": {"201": {"description": "Activity logged"}, **_error_responses(400, 401, 403, 404)},
            },
        },
        "/api/v1/leads/{lead_id}/proposals": {
            "get": {
                "tags": ["CRM - Proposals"],
                "summary": "List proposal versions for a lead",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("lead_id")],
                "responses": {"200": {"description": "Proposal list"}, **_error_responses(401, 403, 404)},
            },
            "post": {
                "tags": ["CRM - Proposals"],
                "summary": "Create new proposal version for a lead",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("lead_id")],
                "requestBody": _json_body("ProposalCreate"),
                "responses": {"201": {"description": "Proposal created"}, **_error_responses(400, 401, 403, 404)},
            },
        },
        "/api/v1/clients": {
            "get": {
                "tags": ["CRM - Clients"],
                "summary": "List clients",
                "security": [{"bearerAuth": []}],
                "parameters": [{"name": "status", "in": "query", "schema": {"type": "string"}}],
                "responses": {"200": {"description": "Client list"}, **_error_responses(401, 403)},
            },
            "post": {
                "tags": ["CRM - Clients"],
                "summary": "Create client",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("ClientCreate"),
                "responses": {"201": {"description": "Client created"}, **_error_responses(400, 401, 403)},
            },
        },
        "/api/v1/clients/{client_id}": {
            "get": {
                "tags": ["CRM - Clients"],
                "summary": "Get client with contacts",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("client_id")],
                "responses": {"200": {"description": "Client detail"}, **_error_responses(401, 403, 404)},
            },
            "patch": {
                "tags": ["CRM - Clients"],
                "summary": "Update client",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("client_id")],
                "requestBody": _json_body("ClientCreate", required=False),
                "responses": {"200": {"description": "Client updated"}, **_error_responses(400, 401, 403, 404)},
            },
        },
        "/api/v1/clients/{client_id}/contacts": {
            "get": {
                "tags": ["CRM - Clients"],
                "summary": "List contacts for a client",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("client_id")],
                "responses": {"200": {"description": "Contact list"}, **_error_responses(401, 403, 404)},
            },
            "post": {
                "tags": ["CRM - Clients"],
                "summary": "Add contact person to a client",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("client_id")],
                "requestBody": _json_body("ClientContactCreate"),
                "responses": {"201": {"description": "Contact created"}, **_error_responses(400, 401, 403, 404)},
            },
        },
        "/api/v1/clients/{client_id}/contacts/{contact_id}": {
            "patch": {
                "tags": ["CRM - Clients"],
                "summary": "Update client contact person",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("client_id"), _id_param("contact_id")],
                "requestBody": _json_body("ClientContactCreate", required=False),
                "responses": {"200": {"description": "Contact updated"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/agreements": {
            "get": {
                "tags": ["CRM - Agreements"],
                "summary": "List agreements and versions",
                "security": [{"bearerAuth": []}],
                "parameters": [
                    {"name": "client_id", "in": "query", "schema": {"type": "integer"}},
                    {"name": "status", "in": "query", "schema": {"type": "string"}},
                    {"name": "is_current", "in": "query", "schema": {"type": "boolean"}},
                ],
                "responses": {"200": {"description": "Agreement list"}, **_error_responses(401, 403)},
            },
            "post": {
                "tags": ["CRM - Agreements"],
                "summary": "Create draft agreement v1",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("AgreementCreate"),
                "responses": {"201": {"description": "Agreement created"}, **_error_responses(400, 401, 403, 404, 409)},
            },
        },
        "/api/v1/agreements/{agreement_id}": {
            "get": {
                "tags": ["CRM - Agreements"],
                "summary": "Get agreement version",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("agreement_id")],
                "responses": {"200": {"description": "Agreement detail"}, **_error_responses(401, 403, 404)},
            },
            "patch": {
                "tags": ["CRM - Agreements"],
                "summary": "Update draft agreement",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("agreement_id")],
                "requestBody": _json_body("AgreementCreate", required=False),
                "responses": {"200": {"description": "Agreement updated"}, **_error_responses(400, 401, 403, 404)},
            },
        },
        "/api/v1/agreements/{agreement_id}/new-version": {
            "post": {
                "tags": ["CRM - Agreements"],
                "summary": "Clone an agreement into the next draft version",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("agreement_id")],
                "responses": {"201": {"description": "New version created"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/agreements/{agreement_id}/submit": {
            "post": {
                "tags": ["CRM - Agreements"],
                "summary": "Submit draft agreement for manager approval",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("agreement_id")],
                "responses": {"200": {"description": "Submitted for approval"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/agreements/{agreement_id}/approve": {
            "post": {
                "tags": ["CRM - Agreements"],
                "summary": "Approve pending agreement (Manager/Admin)",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("agreement_id")],
                "responses": {"200": {"description": "Agreement approved"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/agreements/{agreement_id}/reject": {
            "post": {
                "tags": ["CRM - Agreements"],
                "summary": "Return pending agreement to draft (Manager/Admin)",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("agreement_id")],
                "responses": {"200": {"description": "Agreement rejected to draft"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/locations": {
            "get": {
                "tags": ["Recruitment - Locations"],
                "summary": "List managed job locations (province/city, district, address detail)",
                "security": [{"bearerAuth": []}],
                "parameters": [
                    {"name": "province_city", "in": "query", "schema": {"type": "string"}},
                    {"name": "district", "in": "query", "schema": {"type": "string"}},
                    {"name": "q", "in": "query", "schema": {"type": "string"}},
                    {"name": "active_only", "in": "query", "schema": {"type": "boolean"}},
                ],
                "responses": {"200": {"description": "Location list"}, **_error_responses(401)},
            },
            "post": {
                "tags": ["Recruitment - Locations"],
                "summary": "Create job location entry",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("LocationInput"),
                "responses": {"201": {"description": "Location created"}, **_error_responses(400, 401, 403)},
            },
        },
        "/api/v1/locations/{location_id}": {
            "patch": {
                "tags": ["Recruitment - Locations"],
                "summary": "Update job location entry",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("location_id")],
                "requestBody": _json_body("LocationInput", required=False),
                "responses": {"200": {"description": "Location updated"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/jobs": {
            "get": {
                "tags": ["Recruitment - Jobs"],
                "summary": "List jobs (scoped by RBAC)",
                "security": [{"bearerAuth": []}],
                "parameters": [
                    {"name": "status", "in": "query", "schema": {"type": "string"}},
                    {"name": "client_id", "in": "query", "schema": {"type": "integer"}},
                    {"name": "priority", "in": "query", "schema": {"type": "string"}},
                    {"name": "province_city", "in": "query", "schema": {"type": "string"}},
                    {"name": "district", "in": "query", "schema": {"type": "string"}},
                ],
                "responses": {"200": {"description": "Jobs list"}, **_error_responses(401, 403)},
            },
            "post": {
                "tags": ["Recruitment - Jobs"],
                "summary": "Create draft job request against active agreement",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("JobInput"),
                "responses": {"201": {"description": "Job created"}, **_error_responses(400, 401, 403, 404)},
            },
        },
        "/api/v1/jobs/{job_id}": {
            "get": {
                "tags": ["Recruitment - Jobs"],
                "summary": "Get job detail with assignments",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("job_id")],
                "responses": {"200": {"description": "Job detail"}, **_error_responses(401, 403, 404)},
            },
            "patch": {
                "tags": ["Recruitment - Jobs"],
                "summary": "Update job",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("job_id")],
                "requestBody": _json_body("JobInput", required=False),
                "responses": {"200": {"description": "Job updated"}, **_error_responses(400, 401, 403, 404)},
            },
        },
        "/api/v1/jobs/{job_id}/submit": {
            "post": {
                "tags": ["Recruitment - Jobs"],
                "summary": "Submit draft job for approval",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("job_id")],
                "responses": {"200": {"description": "Job pending approval"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/jobs/{job_id}/approve": {
            "post": {
                "tags": ["Recruitment - Jobs"],
                "summary": "Approve job request to open (Manager/Admin)",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("job_id")],
                "responses": {"200": {"description": "Job approved"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/jobs/{job_id}/request-changes": {
            "post": {
                "tags": ["Recruitment - Jobs"],
                "summary": "Return pending job to draft (Manager/Admin)",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("job_id")],
                "responses": {"200": {"description": "Job returned to draft"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/jobs/{job_id}/offline": {
            "post": {
                "tags": ["Recruitment - Jobs"],
                "summary": "Take job offline and hide from public listings",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("job_id")],
                "responses": {"200": {"description": "Job marked offline"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/jobs/{job_id}/reopen": {
            "post": {
                "tags": ["Recruitment - Jobs"],
                "summary": "Reopen an offline or on-hold job to open",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("job_id")],
                "responses": {"200": {"description": "Job reopened"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/jobs/{job_id}/assignments": {
            "post": {
                "tags": ["Recruitment - Jobs"],
                "summary": "Assign manager or recruiter to job",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("job_id")],
                "requestBody": _json_body("JobAssignmentInput"),
                "responses": {"201": {"description": "Assigned"}, **_error_responses(400, 401, 403, 404, 409)},
            }
        },
        "/api/v1/jobs/{job_id}/assignments/{user_id}": {
            "delete": {
                "tags": ["Recruitment - Jobs"],
                "summary": "Remove recruiter assignment from job",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("job_id"), _id_param("user_id")],
                "responses": {"204": {"description": "Assignment removed"}, **_error_responses(401, 403, 404)},
            }
        },
        "/api/v1/jobs/{job_id}/matches": {
            "get": {
                "tags": ["Recruitment - Jobs"],
                "summary": "Match talent-pool candidates against job requirements",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("job_id")],
                "responses": {"200": {"description": "Ranked candidate matches"}, **_error_responses(401, 403, 404)},
            }
        },
        "/api/v1/candidates": {
            "get": {
                "tags": ["Recruitment - Candidates"],
                "summary": "List talent-pool candidates",
                "security": [{"bearerAuth": []}],
                "parameters": [
                    {"name": "status", "in": "query", "schema": {"type": "string"}},
                    {"name": "q", "in": "query", "schema": {"type": "string"}},
                ],
                "responses": {"200": {"description": "Candidate list"}, **_error_responses(401, 403)},
            },
            "post": {
                "tags": ["Recruitment - Candidates"],
                "summary": "Create candidate profile (with duplicate detection)",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("CandidateInput"),
                "responses": {"201": {"description": "Candidate created"}, **_error_responses(400, 401, 403, 409)},
            },
        },
        "/api/v1/candidates/{candidate_id}": {
            "get": {
                "tags": ["Recruitment - Candidates"],
                "summary": "Get candidate profile",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("candidate_id")],
                "responses": {"200": {"description": "Candidate profile"}, **_error_responses(401, 403, 404)},
            },
            "patch": {
                "tags": ["Recruitment - Candidates"],
                "summary": "Update candidate profile",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("candidate_id")],
                "requestBody": _json_body("CandidateInput", required=False),
                "responses": {"200": {"description": "Candidate updated"}, **_error_responses(400, 401, 403, 404, 409)},
            },
        },
        "/api/v1/candidates/merge": {
            "post": {
                "tags": ["Recruitment - Candidates"],
                "summary": "Merge duplicate source candidate into target profile",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("CandidateMergeInput"),
                "responses": {"200": {"description": "Merged candidate"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/candidates/{candidate_id}/documents": {
            "post": {
                "tags": ["Recruitment - Candidates"],
                "summary": "Attach protected CV/document metadata to candidate",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("candidate_id")],
                "requestBody": _json_body("CandidateDocumentInput"),
                "responses": {"201": {"description": "Document attached"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/candidates/{candidate_id}/documents/{doc_id}/download": {
            "get": {
                "tags": ["Recruitment - Candidates"],
                "summary": "Download stored candidate CV/document",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("candidate_id"), _id_param("doc_id")],
                "responses": {"200": {"description": "Document file stream"}, **_error_responses(401, 403, 404)},
            }
        },
        "/api/v1/applications": {
            "get": {
                "tags": ["Recruitment - ATS"],
                "summary": "List applications with filters",
                "security": [{"bearerAuth": []}],
                "parameters": [
                    {"name": "job_id", "in": "query", "schema": {"type": "integer"}},
                    {"name": "candidate_id", "in": "query", "schema": {"type": "integer"}},
                    {"name": "client_id", "in": "query", "schema": {"type": "integer"}},
                    {"name": "recruiter_id", "in": "query", "schema": {"type": "integer"}},
                    {"name": "stage", "in": "query", "schema": {"type": "string"}},
                ],
                "responses": {"200": {"description": "Application list"}, **_error_responses(401, 403)},
            },
            "post": {
                "tags": ["Recruitment - ATS"],
                "summary": "Create job application for candidate",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("ApplicationCreateInput"),
                "responses": {"201": {"description": "Application created"}, **_error_responses(400, 401, 403, 404, 409)},
            },
        },
        "/api/v1/applications/kanban": {
            "get": {
                "tags": ["Recruitment - ATS"],
                "summary": "Get ATS Kanban board grouped by stage",
                "security": [{"bearerAuth": []}],
                "parameters": [
                    {"name": "job_id", "in": "query", "schema": {"type": "integer"}},
                    {"name": "client_id", "in": "query", "schema": {"type": "integer"}},
                    {"name": "recruiter_id", "in": "query", "schema": {"type": "integer"}},
                ],
                "responses": {"200": {"description": "Kanban columns"}, **_error_responses(401, 403)},
            }
        },
        "/api/v1/applications/{application_id}": {
            "get": {
                "tags": ["Recruitment - ATS"],
                "summary": "Get application detail with stage history",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("application_id")],
                "responses": {"200": {"description": "Application detail"}, **_error_responses(401, 403, 404)},
            }
        },
        "/api/v1/applications/{application_id}/transition": {
            "post": {
                "tags": ["Recruitment - ATS"],
                "summary": "Transition application ATS stage (server-enforced)",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("application_id")],
                "requestBody": _json_body("ApplicationTransitionInput"),
                "responses": {"200": {"description": "Stage transitioned"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/interviews": {
            "get": {
                "tags": ["Selection - Interviews"],
                "summary": "List interviews",
                "security": [{"bearerAuth": []}],
                "parameters": [
                    {"name": "application_id", "in": "query", "schema": {"type": "integer"}},
                    {"name": "status", "in": "query", "schema": {"type": "string"}},
                    {"name": "result", "in": "query", "schema": {"type": "string"}},
                ],
                "responses": {"200": {"description": "Interview list"}, **_error_responses(401, 403)},
            },
            "post": {
                "tags": ["Selection - Interviews"],
                "summary": "Schedule interview round",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("InterviewCreateInput"),
                "responses": {"201": {"description": "Interview scheduled"}, **_error_responses(400, 401, 403, 404)},
            },
        },
        "/api/v1/interviews/{interview_id}": {
            "get": {
                "tags": ["Selection - Interviews"],
                "summary": "Get interview and feedback",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("interview_id")],
                "responses": {"200": {"description": "Interview detail"}, **_error_responses(401, 403, 404)},
            },
            "patch": {
                "tags": ["Selection - Interviews"],
                "summary": "Reschedule or update interview status/result",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("interview_id")],
                "requestBody": _json_body("InterviewCreateInput", required=False),
                "responses": {"200": {"description": "Interview updated"}, **_error_responses(400, 401, 403, 404)},
            },
        },
        "/api/v1/interviews/{interview_id}/feedback": {
            "post": {
                "tags": ["Selection - Interviews"],
                "summary": "Submit interview scorecard feedback",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("interview_id")],
                "requestBody": _json_body("InterviewFeedbackInput"),
                "responses": {"201": {"description": "Feedback recorded"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/offers": {
            "get": {
                "tags": ["Selection - Offers"],
                "summary": "List offers",
                "security": [{"bearerAuth": []}],
                "parameters": [
                    {"name": "application_id", "in": "query", "schema": {"type": "integer"}},
                    {"name": "status", "in": "query", "schema": {"type": "string"}},
                    {"name": "is_current", "in": "query", "schema": {"type": "boolean"}},
                ],
                "responses": {"200": {"description": "Offer list"}, **_error_responses(401, 403)},
            },
            "post": {
                "tags": ["Selection - Offers"],
                "summary": "Create versioned draft job offer",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("OfferCreateInput"),
                "responses": {"201": {"description": "Offer created"}, **_error_responses(400, 401, 403, 404, 409)},
            },
        },
        "/api/v1/offers/{offer_id}": {
            "get": {
                "tags": ["Selection - Offers"],
                "summary": "Get offer detail",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("offer_id")],
                "responses": {"200": {"description": "Offer detail"}, **_error_responses(401, 403, 404)},
            }
        },
        "/api/v1/offers/{offer_id}/approve": {
            "post": {
                "tags": ["Selection - Offers"],
                "summary": "Approve draft offer (Manager/Admin)",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("offer_id")],
                "responses": {"200": {"description": "Offer approved"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/offers/{offer_id}/send": {
            "post": {
                "tags": ["Selection - Offers"],
                "summary": "Send approved offer to candidate",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("offer_id")],
                "responses": {"200": {"description": "Offer sent"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/offers/{offer_id}/respond": {
            "post": {
                "tags": ["Selection - Offers"],
                "summary": "Record candidate response (accept, decline, negotiate)",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("offer_id")],
                "requestBody": _json_body("OfferRespondInput"),
                "responses": {"200": {"description": "Offer response recorded"}, **_error_responses(400, 401, 403, 404, 409)},
            }
        },
        "/api/v1/placements": {
            "get": {
                "tags": ["Placements"],
                "summary": "List confirmed placements",
                "security": [{"bearerAuth": []}],
                "parameters": [
                    {"name": "job_id", "in": "query", "schema": {"type": "integer"}},
                    {"name": "client_id", "in": "query", "schema": {"type": "integer"}},
                    {"name": "status", "in": "query", "schema": {"type": "string"}},
                ],
                "responses": {"200": {"description": "Placement list"}, **_error_responses(401, 403)},
            },
            "post": {
                "tags": ["Placements"],
                "summary": "Confirm candidate joining and create placement",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("PlacementCreateInput"),
                "responses": {"201": {"description": "Placement created"}, **_error_responses(400, 401, 403, 404, 409)},
            },
        },
        "/api/v1/placements/{placement_id}": {
            "get": {
                "tags": ["Placements"],
                "summary": "Get placement detail",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("placement_id")],
                "responses": {"200": {"description": "Placement detail"}, **_error_responses(401, 403, 404)},
            },
            "patch": {
                "tags": ["Placements"],
                "summary": "Update placement status",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("placement_id")],
                "responses": {"200": {"description": "Placement updated"}, **_error_responses(400, 401, 403, 404)},
            },
        },
        "/api/v1/guarantees": {
            "get": {
                "tags": ["Guarantees & Claims"],
                "summary": "List guarantees",
                "security": [{"bearerAuth": []}],
                "parameters": [{"name": "status", "in": "query", "schema": {"type": "string"}}],
                "responses": {"200": {"description": "Guarantee list"}, **_error_responses(401, 403)},
            }
        },
        "/api/v1/guarantees/{guarantee_id}": {
            "get": {
                "tags": ["Guarantees & Claims"],
                "summary": "Get guarantee with claims",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("guarantee_id")],
                "responses": {"200": {"description": "Guarantee detail"}, **_error_responses(401, 403, 404)},
            }
        },
        "/api/v1/guarantees/{guarantee_id}/complete": {
            "post": {
                "tags": ["Guarantees & Claims"],
                "summary": "Mark guarantee period completed",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("guarantee_id")],
                "responses": {"200": {"description": "Guarantee completed"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/guarantees/{guarantee_id}/claims": {
            "post": {
                "tags": ["Guarantees & Claims"],
                "summary": "Submit guarantee claim (replacement, credit, or refund)",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("guarantee_id")],
                "requestBody": _json_body("GuaranteeClaimCreateInput"),
                "responses": {"201": {"description": "Claim submitted"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/guarantee-claims": {
            "get": {
                "tags": ["Guarantees & Claims"],
                "summary": "List guarantee claims",
                "security": [{"bearerAuth": []}],
                "parameters": [{"name": "status", "in": "query", "schema": {"type": "string"}}],
                "responses": {"200": {"description": "Claim list"}, **_error_responses(401, 403)},
            }
        },
        "/api/v1/guarantee-claims/{claim_id}/resolve": {
            "post": {
                "tags": ["Guarantees & Claims"],
                "summary": "Approve or reject guarantee claim (Manager/Finance/Admin)",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("claim_id")],
                "requestBody": _json_body("GuaranteeClaimResolveInput"),
                "responses": {"200": {"description": "Claim resolved"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/invoices": {
            "get": {
                "tags": ["Finance - Invoices & Payments"],
                "summary": "List invoices",
                "security": [{"bearerAuth": []}],
                "parameters": [
                    {"name": "client_id", "in": "query", "schema": {"type": "integer"}},
                    {"name": "status", "in": "query", "schema": {"type": "string"}},
                    {"name": "overdue", "in": "query", "schema": {"type": "boolean"}},
                ],
                "responses": {"200": {"description": "Invoice list"}, **_error_responses(401, 403)},
            },
            "post": {
                "tags": ["Finance - Invoices & Payments"],
                "summary": "Create draft invoice (idempotent)",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("InvoiceCreateInput"),
                "responses": {"201": {"description": "Invoice created"}, **_error_responses(400, 401, 403, 404, 409)},
            },
        },
        "/api/v1/invoices/from-placement/{placement_id}": {
            "post": {
                "tags": ["Finance - Invoices & Payments"],
                "summary": "Idempotently create or return draft invoice for a placement",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("placement_id")],
                "responses": {"200": {"description": "Draft invoice"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/invoices/{invoice_id}": {
            "get": {
                "tags": ["Finance - Invoices & Payments"],
                "summary": "Get invoice with line items and payments",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("invoice_id")],
                "responses": {"200": {"description": "Invoice detail"}, **_error_responses(401, 403, 404)},
            }
        },
        "/api/v1/invoices/{invoice_id}/approve": {
            "post": {
                "tags": ["Finance - Invoices & Payments"],
                "summary": "Approve and issue draft invoice",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("invoice_id")],
                "responses": {"200": {"description": "Invoice issued"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/payments": {
            "get": {
                "tags": ["Finance - Invoices & Payments"],
                "summary": "List payment receipts with client and candidate references",
                "security": [{"bearerAuth": []}],
                "responses": {"200": {"description": "Receipt list"}, **_error_responses(401, 403)},
            }
        },
        "/api/v1/invoices/{invoice_id}/payments": {
            "post": {
                "tags": ["Finance - Invoices & Payments"],
                "summary": "Record full or partial payment and issue receipt",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("invoice_id")],
                "requestBody": _json_body("PaymentCreateInput"),
                "responses": {"201": {"description": "Payment recorded"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/invoices/{invoice_id}/void": {
            "post": {
                "tags": ["Finance - Invoices & Payments"],
                "summary": "Void unpaid invoice (audited, non-destructive)",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("invoice_id")],
                "responses": {"200": {"description": "Invoice voided"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/credit-notes": {
            "get": {
                "tags": ["Finance - Invoices & Payments"],
                "summary": "List credit notes",
                "security": [{"bearerAuth": []}],
                "responses": {"200": {"description": "Credit note list"}, **_error_responses(401, 403)},
            },
            "post": {
                "tags": ["Finance - Invoices & Payments"],
                "summary": "Issue credit note against an invoice",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("CreditNoteCreateInput"),
                "responses": {"201": {"description": "Credit note applied"}, **_error_responses(400, 401, 403, 404)},
            },
        },
        "/api/v1/expenses": {
            "get": {
                "tags": ["Finance - Expenses"],
                "summary": "List operational expenses",
                "security": [{"bearerAuth": []}],
                "responses": {"200": {"description": "Expense list"}, **_error_responses(401, 403)},
            },
            "post": {
                "tags": ["Finance - Expenses"],
                "summary": "Record operational expense",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("ExpenseCreateInput"),
                "responses": {"201": {"description": "Expense recorded"}, **_error_responses(400, 401, 403)},
            },
        },
        "/api/v1/commission-rules": {
            "get": {
                "tags": ["Finance - Commissions"],
                "summary": "List commission policies",
                "security": [{"bearerAuth": []}],
                "responses": {"200": {"description": "Commission rule list"}, **_error_responses(401, 403)},
            },
            "post": {
                "tags": ["Finance - Commissions"],
                "summary": "Create commission policy rule",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("CommissionRuleCreateInput"),
                "responses": {"201": {"description": "Rule created"}, **_error_responses(400, 401, 403, 409)},
            },
        },
        "/api/v1/commissions": {
            "get": {
                "tags": ["Finance - Commissions"],
                "summary": "List commissions (scoped to own for sales/recruiter)",
                "security": [{"bearerAuth": []}],
                "parameters": [{"name": "status", "in": "query", "schema": {"type": "string"}}],
                "responses": {"200": {"description": "Commission list"}, **_error_responses(401, 403)},
            }
        },
        "/api/v1/commissions/evaluate": {
            "post": {
                "tags": ["Finance - Commissions"],
                "summary": "Evaluate and create commission for a placement",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("CommissionEvaluateInput"),
                "responses": {"201": {"description": "Commission evaluated"}, **_error_responses(400, 401, 403, 404, 409)},
            }
        },
        "/api/v1/commissions/{commission_id}/approve": {
            "post": {
                "tags": ["Finance - Commissions"],
                "summary": "Manager approval for commission",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("commission_id")],
                "responses": {"200": {"description": "Commission approved"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/commissions/{commission_id}/mark-payable": {
            "post": {
                "tags": ["Finance - Commissions"],
                "summary": "Finance verification & mark commission payable (checks eligibility)",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("commission_id")],
                "responses": {"200": {"description": "Commission payable"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/commissions/{commission_id}/pay": {
            "post": {
                "tags": ["Finance - Commissions"],
                "summary": "Pay out commission",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("commission_id")],
                "responses": {"200": {"description": "Commission paid"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/public/jobs": {
            "get": {
                "tags": ["Public Jobs"],
                "summary": "Browse public open job listings",
                "parameters": [
                    {"name": "location", "in": "query", "schema": {"type": "string"}},
                    {"name": "province_city", "in": "query", "schema": {"type": "string"}},
                    {"name": "district", "in": "query", "schema": {"type": "string"}},
                ],
                "responses": {"200": {"description": "Public jobs"}},
            }
        },
        "/api/v1/public/jobs/{job_id}": {
            "get": {
                "tags": ["Public Jobs"],
                "summary": "View public open job detail",
                "parameters": [_id_param("job_id")],
                "responses": {"200": {"description": "Public job detail"}, **_error_responses(404)},
            }
        },
        "/api/v1/public/jobs/{job_id}/apply": {
            "post": {
                "tags": ["Public Jobs"],
                "summary": "Apply to a public job directly from the website with optional CV upload",
                "parameters": [_id_param("job_id")],
                "responses": {"201": {"description": "Applied and enrolled"}, **_error_responses(400, 404, 409)},
            }
        },
        "/api/v1/public/contact": {
            "post": {
                "tags": ["Public Jobs"],
                "summary": "Send a public website contact inquiry via SMTP email",
                "responses": {"200": {"description": "Inquiry dispatched"}, **_error_responses(400, 502, 503)},
            }
        },
        "/api/v1/portal/candidate/register": {
            "post": {
                "tags": ["Candidate Portal"],
                "summary": "Self-register candidate portal account",
                "requestBody": _json_body("CandidatePortalRegisterInput"),
                "responses": {"201": {"description": "Registered"}, **_error_responses(400, 409)},
            }
        },
        "/api/v1/portal/candidate/profile": {
            "get": {
                "tags": ["Candidate Portal"],
                "summary": "Get own candidate profile",
                "security": [{"bearerAuth": []}],
                "responses": {"200": {"description": "Profile"}, **_error_responses(401, 403)},
            },
            "patch": {
                "tags": ["Candidate Portal"],
                "summary": "Update own candidate profile and consent preferences",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("CandidateInput", required=False),
                "responses": {"200": {"description": "Updated profile"}, **_error_responses(400, 401, 403)},
            },
        },
        "/api/v1/portal/candidate/documents": {
            "get": {
                "tags": ["Candidate Portal"],
                "summary": "List candidate uploaded CV/documents",
                "security": [{"bearerAuth": []}],
                "responses": {"200": {"description": "Documents list"}, **_error_responses(401, 403)},
            },
            "post": {
                "tags": ["Candidate Portal"],
                "summary": "Upload CV/certificate file or metadata",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("CandidateDocumentInput", required=False),
                "responses": {"201": {"description": "Uploaded"}, **_error_responses(400, 401, 403)},
            },
        },
        "/api/v1/portal/candidate/documents/{doc_id}/download": {
            "get": {
                "tags": ["Candidate Portal"],
                "summary": "Download candidate own uploaded CV/document",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("doc_id")],
                "responses": {"200": {"description": "Document file stream"}, **_error_responses(401, 403, 404)},
            }
        },
        "/api/v1/portal/candidate/jobs": {
            "get": {
                "tags": ["Candidate Portal"],
                "summary": "Browse available public jobs",
                "security": [{"bearerAuth": []}],
                "responses": {"200": {"description": "Public jobs"}, **_error_responses(401, 403)},
            }
        },
        "/api/v1/portal/candidate/applications": {
            "get": {
                "tags": ["Candidate Portal"],
                "summary": "Track own applications",
                "security": [{"bearerAuth": []}],
                "responses": {"200": {"description": "Own applications"}, **_error_responses(401, 403)},
            },
            "post": {
                "tags": ["Candidate Portal"],
                "summary": "Apply for a public open job",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("PortalApplyInput"),
                "responses": {"201": {"description": "Application submitted"}, **_error_responses(400, 401, 403, 404, 409)},
            },
        },
        "/api/v1/portal/candidate/interviews": {
            "get": {
                "tags": ["Candidate Portal"],
                "summary": "List own interview invitations",
                "security": [{"bearerAuth": []}],
                "responses": {"200": {"description": "Interview invitations"}, **_error_responses(401, 403)},
            }
        },
        "/api/v1/portal/candidate/interviews/{interview_id}/confirm": {
            "post": {
                "tags": ["Candidate Portal"],
                "summary": "Confirm interview invitation",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("interview_id")],
                "responses": {"200": {"description": "Confirmed"}, **_error_responses(401, 403, 404)},
            }
        },
        "/api/v1/portal/candidate/offers": {
            "get": {
                "tags": ["Candidate Portal"],
                "summary": "View own authorized offers",
                "security": [{"bearerAuth": []}],
                "responses": {"200": {"description": "Offers"}, **_error_responses(401, 403)},
            }
        },
        "/api/v1/portal/candidate/offers/{offer_id}/respond": {
            "post": {
                "tags": ["Candidate Portal"],
                "summary": "Accept, decline, or negotiate own offer",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("offer_id")],
                "requestBody": _json_body("OfferRespondInput"),
                "responses": {"200": {"description": "Response recorded"}, **_error_responses(400, 401, 403, 404, 409)},
            }
        },
        "/api/v1/portal/client/dashboard": {
            "get": {
                "tags": ["Client Portal"],
                "summary": "Get client portal summary KPIs",
                "security": [{"bearerAuth": []}],
                "responses": {"200": {"description": "Dashboard summary"}, **_error_responses(401, 403)},
            }
        },
        "/api/v1/portal/client/jobs": {
            "get": {
                "tags": ["Client Portal"],
                "summary": "List own company jobs",
                "security": [{"bearerAuth": []}],
                "responses": {"200": {"description": "Client jobs"}, **_error_responses(401, 403)},
            },
            "post": {
                "tags": ["Client Portal"],
                "summary": "Submit new job request (pending agency approval)",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("ClientPortalJobInput"),
                "responses": {"201": {"description": "Job request submitted"}, **_error_responses(400, 401, 403)},
            },
        },
        "/api/v1/portal/client/submissions": {
            "get": {
                "tags": ["Client Portal"],
                "summary": "View authorized candidate submissions (internal notes hidden)",
                "security": [{"bearerAuth": []}],
                "responses": {"200": {"description": "Authorized submissions"}, **_error_responses(401, 403)},
            }
        },
        "/api/v1/portal/client/submissions/{application_id}/decision": {
            "post": {
                "tags": ["Client Portal"],
                "summary": "Approve or reject a submitted candidate",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("application_id")],
                "requestBody": _json_body("ClientSubmissionDecisionInput"),
                "responses": {"200": {"description": "Decision recorded"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/portal/client/interviews": {
            "get": {
                "tags": ["Client Portal"],
                "summary": "View interviews on own jobs (internal feedback hidden)",
                "security": [{"bearerAuth": []}],
                "responses": {"200": {"description": "Client interviews"}, **_error_responses(401, 403)},
            }
        },
        "/api/v1/portal/client/interviews/{interview_id}/feedback": {
            "post": {
                "tags": ["Client Portal"],
                "summary": "Submit client interview feedback",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("interview_id")],
                "requestBody": _json_body("InterviewFeedbackInput"),
                "responses": {"201": {"description": "Feedback recorded"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/portal/client/invoices": {
            "get": {
                "tags": ["Client Portal"],
                "summary": "View own non-draft invoices and payments",
                "security": [{"bearerAuth": []}],
                "responses": {"200": {"description": "Client invoices"}, **_error_responses(401, 403)},
            }
        },
        "/api/v1/portal/client/claims": {
            "get": {
                "tags": ["Client Portal"],
                "summary": "List own guarantee claims",
                "security": [{"bearerAuth": []}],
                "responses": {"200": {"description": "Claims"}, **_error_responses(401, 403)},
            },
            "post": {
                "tags": ["Client Portal"],
                "summary": "Submit replacement or guarantee claim for own placement",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("ClientPortalClaimInput"),
                "responses": {"201": {"description": "Claim submitted"}, **_error_responses(400, 401, 403, 404)},
            },
        },
        "/api/v1/tasks": {
            "get": {
                "tags": ["Operations - Tasks & Notifications"],
                "summary": "List tasks (own or agency-wide for managers/admins)",
                "security": [{"bearerAuth": []}],
                "parameters": [
                    {"name": "status", "in": "query", "schema": {"type": "string"}},
                    {"name": "priority", "in": "query", "schema": {"type": "string"}},
                    {"name": "entity_type", "in": "query", "schema": {"type": "string"}},
                ],
                "responses": {"200": {"description": "Task list"}, **_error_responses(401, 403)},
            },
            "post": {
                "tags": ["Operations - Tasks & Notifications"],
                "summary": "Create manual task",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("TaskCreateInput"),
                "responses": {"201": {"description": "Task created"}, **_error_responses(400, 401, 403)},
            },
        },
        "/api/v1/tasks/{task_id}": {
            "patch": {
                "tags": ["Operations - Tasks & Notifications"],
                "summary": "Update or transition task status",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("task_id")],
                "requestBody": _json_body("TaskUpdateInput"),
                "responses": {"200": {"description": "Task updated"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/notifications": {
            "get": {
                "tags": ["Operations - Tasks & Notifications"],
                "summary": "List current user's notifications",
                "security": [{"bearerAuth": []}],
                "parameters": [{"name": "unread_only", "in": "query", "schema": {"type": "boolean"}}],
                "responses": {"200": {"description": "Notifications"}, **_error_responses(401)},
            }
        },
        "/api/v1/notifications/{notification_id}/read": {
            "post": {
                "tags": ["Operations - Tasks & Notifications"],
                "summary": "Mark notification as read",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("notification_id")],
                "responses": {"200": {"description": "Marked read"}, **_error_responses(401, 403, 404)},
            }
        },
        "/api/v1/events": {
            "get": {
                "tags": ["Operations - Automation"],
                "summary": "List domain events outbox (Admin)",
                "security": [{"bearerAuth": []}],
                "parameters": [{"name": "event_name", "in": "query", "schema": {"type": "string"}}],
                "responses": {"200": {"description": "Domain events"}, **_error_responses(401, 403)},
            }
        },
        "/api/v1/operations/run-scheduled-checks": {
            "post": {
                "tags": ["Operations - Automation"],
                "summary": "Trigger overdue invoice and expiring agreement automation checks",
                "security": [{"bearerAuth": []}],
                "responses": {"200": {"description": "Check summary"}, **_error_responses(401, 403)},
            }
        },
        "/api/v1/dashboard/kpis": {
            "get": {
                "tags": ["Analytics - Dashboard"],
                "summary": "Get management dashboard KPIs, recruitment funnel, and monthly revenue",
                "security": [{"bearerAuth": []}],
                "parameters": [
                    {"name": "client_id", "in": "query", "schema": {"type": "integer"}},
                    {"name": "recruiter_id", "in": "query", "schema": {"type": "integer"}},
                    {"name": "date_from", "in": "query", "schema": {"type": "string"}},
                    {"name": "date_to", "in": "query", "schema": {"type": "string"}},
                ],
                "responses": {"200": {"description": "KPIs and funnel"}, **_error_responses(401, 403)},
            }
        },
        "/api/v1/trash": {
            "get": {
                "tags": ["Soft Delete & Restore"],
                "summary": "View all soft-deleted records across resources (Admin)",
                "security": [{"bearerAuth": []}],
                "parameters": [
                    {"name": "entity_type", "in": "query", "schema": {"type": "string"}}
                ],
                "responses": {"200": {"description": "Trash items"}, **_error_responses(401, 403)},
            }
        },
        "/api/v1/auth/telegram/register": {
            "post": {
                "tags": ["Telegram Integration"],
                "summary": "Register Candidate + Portal User using Telegram Login Widget signature",
                "requestBody": _json_body("TelegramRegisterInput"),
                "responses": {"201": {"description": "Registered"}, **_error_responses(400, 401, 409)},
            }
        },
        "/api/v1/auth/telegram/login": {
            "post": {
                "tags": ["Telegram Integration"],
                "summary": "Login with Telegram Login Widget signature",
                "requestBody": _json_body("TelegramLoginInput"),
                "responses": {"200": {"description": "JWT tokens issued"}, **_error_responses(400, 401, 403, 429)},
            }
        },
        "/api/v1/auth/telegram/link": {
            "post": {
                "tags": ["Telegram Integration"],
                "summary": "Link Telegram account to currently authenticated user",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("TelegramLoginInput"),
                "responses": {"200": {"description": "Telegram linked"}, **_error_responses(400, 401, 409)},
            }
        },
        "/api/v1/telegram/channels": {
            "get": {
                "tags": ["Telegram Integration"],
                "summary": "List job-category to Telegram chat mappings",
                "security": [{"bearerAuth": []}],
                "responses": {"200": {"description": "Channel list"}, **_error_responses(401, 403)},
            },
            "post": {
                "tags": ["Telegram Integration"],
                "summary": "Create job-category Telegram channel routing",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("TelegramChannelInput"),
                "responses": {"201": {"description": "Channel created"}, **_error_responses(400, 401, 403, 409)},
            },
        },
        "/api/v1/telegram/channels/create-topic": {
            "post": {
                "tags": ["Telegram Integration"],
                "summary": "Create a Telegram Forum Topic and map it to a job category",
                "security": [{"bearerAuth": []}],
                "responses": {"201": {"description": "Topic channel created"}, **_error_responses(400, 401, 403, 502, 503)},
            }
        },
        "/api/v1/telegram/channels/sync-categories": {
            "post": {
                "tags": ["Telegram Integration"],
                "summary": "Dynamically create Telegram Forum Topics for active job categories",
                "security": [{"bearerAuth": []}],
                "responses": {"200": {"description": "Category topics synced"}, **_error_responses(401, 403)},
            }
        },
        "/api/v1/telegram/channels/{channel_id}": {
            "patch": {
                "tags": ["Telegram Integration"],
                "summary": "Update Telegram channel mapping",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("channel_id")],
                "requestBody": _json_body("TelegramChannelInput", required=False),
                "responses": {"200": {"description": "Channel updated"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/telegram/deliveries": {
            "get": {
                "tags": ["Telegram Integration"],
                "summary": "List automated Telegram CV dispatch logs",
                "security": [{"bearerAuth": []}],
                "parameters": [
                    {"name": "status", "in": "query", "schema": {"type": "string"}},
                    {"name": "job_category", "in": "query", "schema": {"type": "string"}},
                    {"name": "application_id", "in": "query", "schema": {"type": "integer"}},
                ],
                "responses": {"200": {"description": "Deliveries"}, **_error_responses(401, 403)},
            }
        },
        "/api/v1/telegram/deliveries/{delivery_id}/retry": {
            "post": {
                "tags": ["Telegram Integration"],
                "summary": "Retry a failed or skipped Telegram CV delivery",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param("delivery_id")],
                "responses": {"200": {"description": "Retry result"}, **_error_responses(400, 401, 403, 404)},
            }
        },
        "/api/v1/ai/jobs/generate": {
            "post": {
                "tags": ["AI Job Assistant"],
                "summary": "Generate Job Description and/or Job Requirements with AI",
                "security": [{"bearerAuth": []}],
                "requestBody": _json_body("AiJobGenerateInput"),
                "responses": {"200": {"description": "Generated job form content"}, **_error_responses(400, 401, 502, 503)},
            }
        },
        "/api/v1/ai/jobs/parse-files": {
            "post": {
                "tags": ["AI Job Assistant"],
                "summary": "Read uploaded JD and/or JR files (.pdf, .docx, .txt, .md) into Create Job form fields",
                "security": [{"bearerAuth": []}],
                "requestBody": {
                    "required": True,
                    "content": {
                        "multipart/form-data": {
                            "schema": {
                                "type": "object",
                                "properties": {
                                    "jd_file": {"type": "string", "format": "binary"},
                                    "jr_file": {"type": "string", "format": "binary"},
                                    "jd_text": {"type": "string"},
                                    "jr_text": {"type": "string"},
                                },
                            }
                        },
                        "application/json": {
                            "schema": {
                                "type": "object",
                                "properties": {
                                    "jd_text": {"type": "string"},
                                    "jr_text": {"type": "string"},
                                },
                            }
                        },
                    },
                },
                "responses": {"200": {"description": "Parsed Create Job form fields"}, **_error_responses(400, 401, 502, 503)},
            }
        },
    },
}


def _register_soft_delete_openapi_paths() -> None:
    """Merge DELETE, /deleted, and /restore OpenAPI operations for all soft-deletable resources."""
    paths = OPENAPI_SPEC["paths"]
    for spec in SOFT_DELETE_SPECS.values():
        label = spec.entity_type.replace("_", " ")
        deleted_path = f"/api/v1/{spec.route_prefix}/deleted"
        item_path = f"/api/v1/{spec.route_prefix}/{{{spec.id_param}}}"
        restore_path = f"/api/v1/{spec.route_prefix}/{{{spec.id_param}}}/restore"

        paths[deleted_path] = {
            "get": {
                "tags": [spec.swagger_tag],
                "summary": f"View soft-deleted {label} records",
                "security": [{"bearerAuth": []}],
                "responses": {
                    "200": {"description": f"Deleted {label} list"},
                    **_error_responses(401, 403),
                },
            }
        }
        paths.setdefault(item_path, {})
        paths[item_path]["delete"] = {
            "tags": [spec.swagger_tag],
            "summary": f"Soft-delete {label}",
            "security": [{"bearerAuth": []}],
            "parameters": [_id_param(spec.id_param)],
            "responses": {
                "200": {"description": f"{label.capitalize()} soft-deleted"},
                **_error_responses(400, 401, 403, 404),
            },
        }
        paths[restore_path] = {
            "post": {
                "tags": [spec.swagger_tag],
                "summary": f"Restore soft-deleted {label}",
                "security": [{"bearerAuth": []}],
                "parameters": [_id_param(spec.id_param)],
                "responses": {
                    "200": {"description": f"{label.capitalize()} restored"},
                    **_error_responses(400, 401, 403, 404),
                },
            }
        }


def _register_blog_openapi_paths() -> None:
    schemas = OPENAPI_SPEC["components"]["schemas"]
    category = {"type": "string", "enum": ["company_activity", "csr"]}
    fields = {
        "title": {"type": "string", "minLength": 1, "maxLength": 180},
        "category": category,
        "summary": {"type": "string", "minLength": 1, "maxLength": 500},
        "body": {"type": "string", "minLength": 1, "maxLength": 40000},
        "cover_url": {"type": "string", "format": "uri", "maxLength": 1000, "nullable": True},
        "author_name": {"type": "string", "maxLength": 120, "nullable": True},
        "status": {"type": "string", "enum": ["draft", "published"], "default": "draft"},
    }
    schemas["BlogPostUpdate"] = {"type": "object", "properties": fields}
    schemas["BlogPostCreate"] = {
        "type": "object", "properties": fields,
        "required": ["title", "category", "summary", "body"],
    }
    schemas["BlogPostSummary"] = {
        "type": "object",
        "properties": {
            **{key: value for key, value in fields.items() if key != "body"},
            "id": {"type": "integer"},
            "published_at": {"type": "string", "format": "date-time", "nullable": True},
        },
    }
    schemas["BlogPost"] = {
        "allOf": [
            {"$ref": "#/components/schemas/BlogPostSummary"},
            {"type": "object", "properties": {"body": fields["body"]}},
        ],
    }
    schemas["BlogPostList"] = {
        "type": "object",
        "properties": {
            "items": {"type": "array", "items": {"$ref": "#/components/schemas/BlogPostSummary"}},
            "total": {"type": "integer"},
        },
    }

    def response(description, schema):
        return {
            "description": description,
            "content": {"application/json": {"schema": {"$ref": f"#/components/schemas/{schema}"}}},
        }

    paths = OPENAPI_SPEC["paths"]
    for audience in ("admin", "public"):
        collection = f"/api/v1/{audience}/blog/posts"
        item = collection + "/{post_id}"
        admin = audience == "admin"
        common = {"tags": ["Blog"], "security": [{"bearerAuth": []}] if admin else []}
        auth_errors = (401, 403) if admin else ()
        paths[collection] = {
            "get": {
                **common,
                "summary": "List organization blog posts" if admin else "List published blog posts",
                "parameters": [
                    {"name": "category", "in": "query", "schema": category},
                    {"name": "page", "in": "query", "schema": {"type": "integer", "minimum": 1}},
                ],
                "responses": {
                    "200": response("Page of up to 10 posts", "BlogPostList"),
                    **_error_responses(400, *auth_errors),
                },
            },
        }
        paths[item] = {
            "parameters": [_id_param("post_id")],
            "get": {
                **common, "summary": "Get a blog post" if admin else "Get a published blog post",
                "responses": {"200": response("Blog post", "BlogPost"), **_error_responses(404, *auth_errors)},
            },
        }
        if admin:
            paths[collection]["post"] = {
                **common, "summary": "Create a blog post",
                "requestBody": _json_body("BlogPostCreate"),
                "responses": {"201": response("Post created", "BlogPost"), **_error_responses(400, 401, 403)},
            }
            paths[item]["patch"] = {
                **common, "summary": "Edit, publish, or unpublish a blog post",
                "requestBody": _json_body("BlogPostUpdate"),
                "responses": {"200": response("Post updated", "BlogPost"), **_error_responses(400, 401, 403, 404)},
            }
            paths[item]["delete"] = {
                **common, "summary": "Delete a blog post",
                "responses": {"204": {"description": "Post deleted"}, **_error_responses(401, 403, 404)},
            }


_register_soft_delete_openapi_paths()
_register_blog_openapi_paths()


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
