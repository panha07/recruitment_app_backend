# Flask DB & API Implementation Plan — `recrument_management_app`

> **Reference:** [SPECIFICATION.md](./SPECIFICATION.md)
> **Target Stack:** Python 3.12, Flask 3.1+, Flask-SQLAlchemy (SQLite locally, PostgreSQL-ready via `DATABASE_URL`), Flask-JWT-Extended, RBAC with record-level scoping, `unittest` API test suite.

---

## 1. Architecture & Package Layout

We will evolve the existing starter in `recrument_management_app/` into a **modular monolith** with strict separation between HTTP routes (blueprints), business logic/state machines (services), persistence (SQLAlchemy models), and authorization (JWT + RBAC scopes).

```text
FIRST SOLUTION/
├── app.py
├── requirements.txt
├── docs/
│   ├── SPECIFICATION.md
│   └── IMPLEMENTATION_PLAN.md
├── instance/
│   └── recruitment.db                 # SQLite database (auto-created in dev)
├── recrument_management_app/
│   ├── __init__.py                    # App factory, extensions, blueprint registration
│   ├── config.py                      # SQLite default URI, JWT & env config
│   ├── extensions.py                  # db (SQLAlchemy), jwt (JWTManager)
│   ├── errors.py                      # Unified JSON error responses
│   ├── security/
│   │   ├── jwt.py                     # Token helpers & identity claims
│   │   └── rbac.py                    # Role permission matrix & record-scope filters
│   ├── models/
│   │   ├── __init__.py
│   │   ├── foundation.py              # Org, Branch, Dept, Team, Role, User, MasterData, AuditLog
│   │   ├── crm.py                     # Lead, LeadActivity, Proposal, Client, ClientContact, Agreement
│   │   ├── recruitment.py             # Job, JobAssignment, Candidate, Document, Application, History
│   │   ├── selection.py               # Interview, InterviewFeedback, Offer, Placement
│   │   ├── guarantee.py               # Guarantee, GuaranteeClaim
│   │   ├── finance.py                 # Invoice, InvoiceItem, Payment, CreditNote, Expense, Commission
│   │   └── operations.py              # Task, Notification, DomainEventOutbox
│   ├── services/
│   │   ├── audit.py                   # AuditLog writer
│   │   ├── state_machine.py           # Allowed status transition enforcement
│   │   ├── events.py                  # Transactional event outbox & task automation
│   │   ├── placement_service.py       # Headcount checks, idempotent placement/guarantee/invoice
│   │   └── finance_service.py         # Fee calculation, partial payments, commission eligibility
│   └── routes/
│       ├── health.py                  # /api/health
│       ├── auth.py                    # /api/v1/auth/*
│       ├── admin.py                   # /api/v1/organizations, branches, teams, users, roles, master-data, audit-logs
│       ├── crm.py                     # /api/v1/leads, proposals, clients, agreements
│       ├── jobs.py                    # /api/v1/jobs
│       ├── candidates.py              # /api/v1/candidates, applications
│       ├── selection.py               # /api/v1/interviews, offers, placements, guarantees
│       ├── finance.py                 # /api/v1/invoices, payments, commissions, expenses
│       ├── operations.py              # /api/v1/tasks, dashboard
│       └── portals.py                 # /api/v1/portal/client/*, /api/v1/portal/candidate/*
└── tests/
    └── ...
```

### Dependencies to add to `venv`
- `Flask-SQLAlchemy` (SQLAlchemy 2.x ORM; SQLite default, PostgreSQL via `DATABASE_URL`)
- `Flask-JWT-Extended` (Access/Refresh JWTs + custom claims)
- `Flask-Migrate` (optional Alembic migrations once models stabilize)

---

## 2. Database Design (SQLite / SQLAlchemy)

All tables include `id`, `created_at`, `updated_at`. Financial and audit tables are **append/void-only** (no hard deletes).

### 2.1 Foundation & RBAC (`foundation.py`)
| Table | Key Columns & Constraints |
|---|---|
| `organizations` | `id`, `name`, `currency` (default `'USD'`), `default_tax_rate`, `settings_json` |
| `branches` | `id`, `organization_id` (FK), `name`, `code`, `location` |
| `departments` | `id`, `organization_id` (FK), `name`, `code` |
| `teams` | `id`, `organization_id` (FK), `branch_id` (FK), `name`, `manager_id` (FK `users`) |
| `roles` | `id`, `name` (`admin`, `manager`, `sales`, `recruiter`, `finance`, `client_portal`, `candidate_portal`), `is_system` |
| `permissions` | `id`, `resource`, `action` (`view`, `create`, `manage`, `approve`, `full`) |
| `role_permissions` | `role_id` (FK), `permission_id` (FK), `scope` (`own`, `assigned`, `team`, `branch`, `all`) |
| `users` | `id`, `organization_id` (FK), `branch_id` (FK), `department_id` (FK), `team_id` (FK), `role_id` (FK), `email` (unique), `password_hash`, `full_name`, `portal_type` (`staff` \| `client` \| `candidate`), `client_id` (nullable FK), `candidate_id` (nullable FK), `is_active` |
| `master_data` | `id`, `category` (`industry`, `skill`, `position`, `location`, `lead_source`), `code`, `label`, `is_active` |
| `audit_logs` | `id`, `actor_user_id` (FK), `entity_type`, `entity_id`, `action`, `before_json`, `after_json`, `ip_address`, `created_at` |

### 2.2 CRM & Commercial Agreements (`crm.py`)
| Table | Key Columns & Constraints |
|---|---|
| `leads` | `id`, `code`, `company_name`, `contact_name`, `email`, `phone`, `source`, `status` (`new`..`won`/`lost`), `lost_reason`, `assigned_to_id` (FK `users`), `converted_client_id` (FK `clients`, nullable) |
| `lead_activities` | `id`, `lead_id` (FK), `user_id` (FK), `activity_type`, `summary`, `scheduled_at` |
| `proposals` | `id`, `lead_id` (FK), `version`, `fee_type`, `fee_value`, `terms_text`, `status` |
| `clients` | `id`, `name`, `industry`, `company_reg`, `address`, `billing_info_json`, `account_manager_id` (FK `users`), `status` (`draft`, `active`, `inactive`, `suspended`) |
| `client_contacts` | `id`, `client_id` (FK), `name`, `email`, `phone`, `title`, `is_primary` |
| `agreements` | `id`, `client_id` (FK), `agreement_number` (unique), `version`, `start_date`, `expiry_date`, `fee_type` (`fixed`, `monthly_pct`, `annual_pct`, `retainer`, `custom`), `fee_value`, `payment_terms_days`, `guarantee_days`, `replacement_policy`, `refund_policy`, `status` (`draft`, `pending_approval`, `active`, `expired`, `terminated`), `approved_by_id` (FK `users`) |

### 2.3 Jobs, Candidates & ATS (`recruitment.py`)
| Table | Key Columns & Constraints |
|---|---|
| `jobs` | `id`, `job_code` (unique e.g. `JOB-2026-0001`), `client_id` (FK), `agreement_id` (FK), `title`, `department`, `employment_type`, `headcount` (>= 1), `filled_count` (default 0), `allow_overfill` (bool), `salary_min`, `salary_max`, `location`, `experience_years`, `priority`, `expected_joining_date`, `deadline`, `description`, `fee_override_type`, `fee_override_value`, `status`, `is_public`, `approved_by_id` (FK) |
| `job_assignments` | `id`, `job_id` (FK), `user_id` (FK), `assignment_role` (`manager` \| `recruiter`), unique `(job_id, user_id)` |
| `candidates` | `id`, `full_name`, `email` (unique, indexed), `phone` (indexed), `location`, `current_position`, `current_company`, `experience_years`, `skills_json`, `education_json`, `languages_json`, `current_salary`, `expected_salary`, `notice_period_days`, `source`, `consent_given` (bool), `consent_at`, `retention_until`, `status` (`active`, `unavailable`, `archived`) |
| `candidate_documents` | `id`, `candidate_id` (FK), `doc_type` (`cv`, `certificate`, `portfolio`), `filename`, `storage_key`, `uploaded_by_id` |
| `applications` | `id`, `job_id` (FK), `candidate_id` (FK), `assigned_recruiter_id` (FK `users`), `stage` (`applied`..`placed`/`rejected`/`withdrawn`/`offer_declined`/`no_show`), `rejection_reason`, `internal_notes`, `is_client_visible`, unique `(job_id, candidate_id)` |
| `application_history` | `id`, `application_id` (FK), `from_stage`, `to_stage`, `changed_by_id` (FK `users`), `reason`, `notes`, `created_at` |

### 2.4 Interviews, Offers, Placements & Guarantees (`selection.py`, `guarantee.py`)
| Table | Key Columns & Constraints |
|---|---|
| `interviews` | `id`, `application_id` (FK), `round_name` (`hr`, `technical`, `management`, `final`), `interview_type` (`online`, `phone`, `onsite`), `scheduled_at`, `timezone`, `status` (`pending`, `scheduled`, `completed`, `rescheduled`, `cancelled`, `no_show`), `result` (`passed`, `failed`, `pending`, `no_show`) |
| `interview_feedback` | `id`, `interview_id` (FK), `reviewer_user_id` (FK), `score`, `recommendation`, `comments`, `is_internal` |
| `offers` | `id`, `application_id` (FK), `version`, `offered_salary`, `benefits_json`, `proposed_joining_date`, `expiry_date`, `status` (`draft`, `sent`, `negotiating`, `accepted`, `declined`, `expired`), `decline_reason`, `evidence_doc_key`, `is_current` |
| `placements` | `id`, `placement_code` (unique `PLC-2026-0001`), `application_id` (unique FK), `job_id` (FK), `client_id` (FK), `candidate_id` (FK), `recruiter_id` (FK `users`), `agreed_salary`, `calculated_fee`, `joining_date`, `joining_evidence`, `guarantee_days`, `status` (`joined`, `terminated`, `completed`, `cancelled`), `replaces_placement_id` (nullable self-FK) |
| `guarantees` | `id`, `placement_id` (unique FK), `start_date`, `end_date`, `status` (`pending`, `active`, `completed`, `claimed`) |
| `guarantee_claims` | `id`, `guarantee_id` (FK), `claim_type` (`replacement`, `refund`, `credit`), `reason`, `evidence`, `status` (`submitted`, `under_review`, `approved`, `rejected`, `resolved`), `replacement_job_id` (nullable FK), `reviewed_by_id` (FK) |

### 2.5 Finance, Commissions & Operations (`finance.py`, `operations.py`)
| Table | Key Columns & Constraints |
|---|---|
| `invoices` | `id`, `invoice_number` (unique), `client_id` (FK), `agreement_id` (FK), `status` (`draft`, `issued`, `partially_paid`, `paid`, `void`), `issue_date`, `due_date`, `subtotal`, `tax_amount`, `total_amount`, `paid_amount`, `idempotency_key` (unique) |
| `invoice_items` | `id`, `invoice_id` (FK), `placement_id` (nullable FK), `description`, `amount`, `tax_amount` |
| `payments` | `id`, `invoice_id` (FK), `amount`, `payment_date`, `method`, `reference`, `recorded_by_id` (FK) |
| `credit_notes` | `id`, `invoice_id` (FK), `guarantee_claim_id` (nullable FK), `amount`, `reason`, `status` |
| `expenses` | `id`, `category`, `amount`, `incurred_on`, `description`, `recorded_by_id` (FK) |
| `commission_rules` | `id`, `name`, `role_type`, `rate_pct`, `trigger_event` (`joined` \| `paid` \| `guarantee_completed`), `is_active` |
| `commissions` | `id`, `placement_id` (FK), `user_id` (FK), `rule_id` (FK), `amount`, `status` (`pending`, `approved`, `payable`, `paid`, `cancelled`), unique `(placement_id, user_id)` |
| `tasks` | `id`, `title`, `assigned_to_id` (FK), `entity_type`, `entity_id`, `priority`, `due_at`, `status` (`to_do`, `in_progress`, `completed`, `cancelled`), `is_auto_generated` |
| `domain_events` | `id`, `event_name`, `entity_type`, `entity_id`, `payload_json`, `idempotency_key` (unique), `processed_at` |

---

## 3. JWT & RBAC Authorization Design

### 3.1 Authentication (`/api/v1/auth`)
- `POST /api/v1/auth/login` — Verifies password (`werkzeug.security.check_password_hash`), returns `access_token` + `refresh_token` containing claims (`role`, `org_id`, `branch_id`, `team_id`, `portal_type`, `client_id`, `candidate_id`).
- `POST /api/v1/auth/refresh` — Issues fresh access token.
- `GET /api/v1/auth/me` — Returns current user profile and effective permissions.

### 3.2 Permission & Scope Enforcement (`security/rbac.py`)
Decorator `@require_permission(resource, action)` checks `role_permissions` on the backend before executing any handler and attaches the caller's `scope` (`all`, `branch`, `team`, `assigned`, `own`) to the query builder:
- **Admin:** `all` scope across system settings, staff, CRM, recruitment, finance, audit logs.
- **Manager:** `all` or `branch`/`team` scope; exclusive `approve` rights on agreements, jobs, offers, and commissions.
- **Sales:** `assigned`/`own` scope for leads, clients, agreements; `create` on jobs; `own` on commissions/reports.
- **Recruiter:** `assigned` scope on jobs; `manage` on candidates, applications, interviews, offers, placements; `own` on commissions/reports.
- **Finance:** `manage` on invoices, payments, credit notes, expenses, and payout step of commissions; `view` on clients, agreements, jobs, placements.
- **Portal Isolation:** `client_portal` users are strictly scoped to `client_id == current_user.client_id`, filtering out `internal_notes`, `is_internal` interview feedback, `commissions`, and non-submitted candidates. `candidate_portal` users are strictly scoped to `candidate_id == current_user.candidate_id`.

---

## 4. State Machines & Critical Business Rules

1. **Server-Side Transition Maps (`services/state_machine.py`):** Every status change validates `current_status -> target_status` against explicit transition dictionaries and writes an `ApplicationHistory` or `AuditLog` entry inside the same DB transaction.
2. **Duplicate Candidate Detection:** `POST /api/v1/candidates` checks normalized `email` and `phone` and returns `409 Conflict` with matching summary (plus an authorized merge endpoint for managers/recruiters).
3. **One Active Accepted Offer per Application:** Accepting an `Offer` atomically marks earlier versions non-current and rejects concurrent acceptance attempts.
4. **Headcount & Idempotent Placement Creation:** Confirming joining checks `job.filled_count < job.headcount` (unless `allow_overfill` is approved), creates `Placement` (unique on `application_id`), increments `job.filled_count`, updates `job.status` (`partially_filled` / `filled`), creates `Guarantee`, and triggers agreement-based `Invoice` + `Commission` evaluation with idempotency keys.
5. **Derived Invoice Overdue:** `overdue` is computed dynamically when `status in ('issued', 'partially_paid')` and `due_date < today` and `paid_amount < total_amount`.
6. **Non-Destructive Finance:** `DELETE` is disabled on invoices, payments, and commissions; corrections use `POST /invoices/<id>/void` or `POST /credit-notes`.

---

## 5. REST API Surface (`/api/v1`)

| Module | Endpoints |
|---|---|
| **Auth** | `POST /auth/login`, `POST /auth/refresh`, `GET /auth/me` |
| **Admin** | `CRUD /organizations`, `/branches`, `/teams`, `/users`, `/roles`, `/master-data`, `GET /audit-logs` |
| **CRM** | `CRUD /leads`, `POST /leads/<id>/convert`, `CRUD /leads/<id>/proposals`, `CRUD /clients`, `CRUD /agreements`, `POST /agreements/<id>/approve` |
| **Jobs** | `CRUD /jobs`, `POST /jobs/<id>/approve`, `POST /jobs/<id>/assignments` |
| **Candidates & ATS** | `CRUD /candidates`, `POST /candidates/merge`, `CRUD /applications`, `POST /applications/<id>/transition`, `GET /applications/kanban` |
| **Selection & Placement** | `CRUD /interviews`, `POST /interviews/<id>/feedback`, `CRUD /offers`, `POST /offers/<id>/respond`, `POST /placements`, `GET/PATCH /placements/<id>` |
| **Guarantees** | `GET /guarantees`, `POST /guarantees/<id>/claims`, `POST /guarantee-claims/<id>/resolve` |
| **Finance** | `CRUD /invoices`, `POST /invoices/<id>/approve`, `POST /invoices/<id>/payments`, `POST /invoices/<id>/void`, `CRUD /credit-notes`, `CRUD /commissions`, `POST /commissions/<id>/approve`, `POST /commissions/<id>/pay`, `CRUD /expenses` |
| **Operations** | `CRUD /tasks`, `GET /dashboard/kpis` |
| **Portals** | `GET/POST /portal/client/jobs`, `/submissions`, `/interviews`, `/invoices`, `/claims`; `GET/PATCH/POST /portal/candidate/profile`, `/jobs`, `/applications`, `/offers` |

---

## 6. Phased Execution Roadmap

| Phase | Deliverables |
|---|---|
| **Phase 1: Foundation** | SQLAlchemy + SQLite config, JWT auth, RBAC matrix & scope helpers, Organization/Branch/Team/User/Role/MasterData/AuditLog models & endpoints, seed script, auth & RBAC tests |
| **Phase 2: CRM & Sales** | Leads, LeadActivities, Proposals, Lead-to-Client conversion, Clients, Contacts, versioned Agreements & approval workflow |
| **Phase 3: Core Recruitment & ATS** | Jobs, approval & headcount rules, JobAssignments, Candidates + duplicate detection, Applications + server state machine + history + Kanban endpoint |
| **Phase 4: Selection & Placement** | Interviews + feedback, versioned Offers, Joining confirmation, transactional Placement creation |
| **Phase 5: Guarantees & Finance** | Guarantees, Claims & replacement links, agreement-driven Invoices, partial Payments, Credit Notes, Commission eligibility & approvals |
| **Phase 6: External Portals** | Scoped Client Portal & Candidate Portal endpoints with strict field filtering |
| **Phase 7: Operations & Analytics** | Auto-generated Tasks via domain events, Dashboard KPI & funnel endpoints |
