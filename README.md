# recrument_management_app

API-only Flask modular monolith for an HR Recruitment Agency Management System.

See [docs/SPECIFICATION.md](./docs/SPECIFICATION.md) and [docs/IMPLEMENTATION_PLAN.md](./docs/IMPLEMENTATION_PLAN.md) for the full design and roadmap.

## Setup

Activate the existing virtual environment and initialize the SQLite database:

```bash
source venv/bin/activate
flask --app app seed-db
```

This creates `instance/recruitment.db` and seeds baseline organization, branch, departments, team, master data, RBAC roles/permissions, and the initial admin account (`admin@agency.local` / `Admin123!`).

## Company Blog

For an existing database, run `flask --app app init-db` to create the blog table.
Staff with `settings:full` at `all` scope can open **Blog** in the admin
workspace at `/admin/blog`. Posts are saved as drafts by default. Set visibility
to **Published** to show a post at `/blog`, or change it back to **Draft** to
take it offline.

The management API is at `/api/v1/admin/blog/posts`. The public API is at
`/api/v1/public/blog/posts`. Both list endpoints accept a one-based `page`
and an optional `category` of `company_activity` or `csr`.

## Run the API

```bash
flask --app app run --debug
```

Or:

```bash
python app.py
```

The API listens on `http://127.0.0.1:5000`.

## Swagger UI & OpenAPI Spec

- Swagger UI: `http://127.0.0.1:5000/api/docs`
- OpenAPI 3.0.3 JSON: `http://127.0.0.1:5000/api/openapi.json`

Use `POST /api/v1/auth/login` with `admin@agency.local` / `Admin123!`, copy `access_token`, and click **Authorize** in Swagger UI to test protected endpoints.

## Run Tests

```bash
python -m unittest discover -s tests -v
```

## Phase 1 Endpoints (`/api/v1`)

- `GET /api/health` — Service health check
- `POST /api/v1/auth/login` — Authenticate and receive JWT access/refresh tokens
- `POST /api/v1/auth/refresh` — Refresh JWT access token
- `GET /api/v1/auth/me` — Current user profile & permissions
- `GET/PATCH /api/v1/organizations` — Organization settings
- `GET/POST/PATCH /api/v1/branches` — Branch management
- `GET/POST /api/v1/departments` — Department management
- `GET/POST /api/v1/teams` — Team management (scoped)
- `GET/POST/PATCH /api/v1/users` — Staff user management (Admin: `all`, Manager: `team` scope)
- `GET /api/v1/roles`, `PUT /api/v1/roles/<id>/permissions` — RBAC role permissions
- `GET/POST/PATCH /api/v1/master-data` — Master lookup values
- `GET /api/v1/audit-logs` — System audit trail

## Phase 2 Endpoints (`/api/v1` CRM & Sales)

- `GET/POST /api/v1/leads`, `GET/PATCH /api/v1/leads/<id>` — Lead management & status workflow
- `POST /api/v1/leads/<id>/convert` — Convert lead into Client + primary contact
- `GET/POST /api/v1/leads/<id>/activities` — Sales calls, meetings, and follow-up activities
- `GET/POST /api/v1/leads/<id>/proposals` — Versioned commercial proposals
- `GET/POST /api/v1/clients`, `GET/PATCH /api/v1/clients/<id>` — Client accounts
- `GET/POST/PATCH /api/v1/clients/<id>/contacts` — Client contact persons
- `GET/POST/PATCH /api/v1/agreements`, `/new-version`, `/submit`, `/approve`, `/reject` — Versioned service agreements & approval workflow

## Phase 3 Endpoints (`/api/v1` Core Recruitment & ATS)

- `GET/POST/PATCH /api/v1/locations` — Manage job locations (`province_city`, `district`, `address_detail`)
- `GET/POST/PATCH /api/v1/jobs`, `/submit`, `/approve`, `/request-changes` — Job requests & approval workflow (with structured location support)
- `POST/DELETE /api/v1/jobs/<id>/assignments` — Assign managers/recruiters to jobs
- `GET /api/v1/jobs/<id>/matches` — Candidate matching against job requirements
- `GET/POST/PATCH /api/v1/candidates`, `/merge`, `/<id>/documents` — Talent pool, duplicate detection, profile merge & CV metadata
- `GET/POST /api/v1/applications`, `/kanban`, `/<id>`, `/<id>/transition` — ATS pipeline, stage history & Kanban board

## Phase 4 Endpoints (`/api/v1` Selection & Placement)

- `GET/POST/PATCH /api/v1/interviews`, `/<id>/feedback` — Interview scheduling, rescheduling & scorecards
- `GET/POST /api/v1/offers`, `/<id>/approve`, `/<id>/send`, `/<id>/respond` — Versioned job offers & acceptance
- `GET/POST/PATCH /api/v1/placements` — Joining confirmation, headcount tracking & placement fee calculation

## Phase 5 Endpoints (`/api/v1` Guarantees & Finance)

- `GET /api/v1/guarantees`, `/<id>/complete`, `/<id>/claims`, `GET /api/v1/guarantee-claims`, `POST /api/v1/guarantee-claims/<id>/resolve` — Warranty tracking, claims & linked replacement jobs
- `GET/POST /api/v1/invoices`, `/from-placement/<id>`, `/<id>/approve`, `/<id>/payments`, `/<id>/void` — Billing, partial/full payments & non-destructive voiding
- `GET/POST /api/v1/credit-notes`, `GET/POST /api/v1/expenses` — Credit notes & operational expenses
- `GET/POST /api/v1/commission-rules`, `/commissions`, `/evaluate`, `/approve`, `/mark-payable`, `/pay` — Staff commission policies, eligibility & payout workflow

## Phase 6 Endpoints (`/api/v1` External Portals & Public Jobs)

- `GET /api/v1/public/jobs`, `/api/v1/public/jobs/<id>` — Public open job listings (no commercial/internal data)
- `POST /api/v1/portal/candidate/register`, `GET/PATCH /profile`, `POST /documents`, `GET /jobs`, `GET/POST /applications`, `GET /interviews`, `POST /interviews/<id>/confirm`, `GET /offers`, `POST /offers/<id>/respond` — Candidate portal
- `GET /api/v1/portal/client/dashboard`, `GET/POST /jobs`, `GET /submissions`, `POST /submissions/<id>/decision`, `GET /interviews`, `POST /interviews/<id>/feedback`, `GET /invoices`, `GET/POST /claims` — Client portal (strict company & submission isolation)

## Phase 7 Endpoints (`/api/v1` Operations & Analytics)

- `GET/POST /api/v1/tasks`, `PATCH /api/v1/tasks/<id>` — Manual & event-driven operational tasks
- `GET /api/v1/notifications`, `POST /api/v1/notifications/<id>/read` — User notifications
- `GET /api/v1/events`, `POST /api/v1/operations/run-scheduled-checks` — Idempotent domain events & scheduled overdue/expiry checks
- `GET /api/v1/dashboard/kpis` — Management KPIs, recruitment funnel, conversion rates & monthly revenue series

## Soft Delete, Restore & View Deleted

Supported across `branches`, `departments`, `teams`, `users`, `master-data`, `leads`, `clients`, `agreements`, `jobs`, `candidates`, `applications`, `interviews`, `offers`, and `tasks`:

- `DELETE /api/v1/<resource>/<id>` — Soft-delete record (audited; keeps financial/audit records immutable)
- `GET /api/v1/<resource>/deleted` (or `?deleted=only` / `?include_deleted=true`) — View soft-deleted records
- `POST /api/v1/<resource>/<id>/restore` — Restore soft-deleted record
- `GET /api/v1/trash` — Admin overview of all soft-deleted records

## Telegram Auth & CV Bot Automation

Configure `TELEGRAM_BOT_TOKEN` (and optional `TELEGRAM_DEFAULT_CHAT_ID`) via environment variables:

- `POST /api/v1/auth/telegram/register`, `/login`, `/link` — Telegram Login Widget HMAC-SHA256 registration, login, and account linking
- `GET/POST/PATCH /api/v1/telegram/channels` — Map `job_category` (`job.department` or `DEFAULT`) to Telegram `chat_id` / `topic_thread_id`
- `GET /api/v1/telegram/deliveries`, `POST /api/v1/telegram/deliveries/<id>/retry` — Automatic CV & application delivery tracking when candidates apply

## AI Job Assistant (JD / JR Generation & File Parsing)

Configure the backend `.env` file or environment with `AI_PROVIDER` (`gemini` or `openai`), the corresponding `GEMINI_API_KEY` or `OPENAI_API_KEY`, and `AI_MODEL` (defaults to `gemini-3.5-flash-lite`). Gemini requests use the Interactions API with structured JSON output and are not stored server-side. Local `.env` values load when the Flask app starts; keep that file private and uncommitted. The Create Job **Generate with AI** action sends requests through the authenticated Flask API; the provider key stays on the server. Generation fails with a clear error if no key is configured. Set `AI_FALLBACK_ENABLED=true` only if you explicitly want generated template content when the real provider is unavailable.

- `POST /api/v1/ai/jobs/generate` — Generate Job Description (`description`) and/or Job Requirements (`requirements`, `required_skills`) for the Create Job form
- `POST /api/v1/ai/jobs/parse-files` — Read uploaded `jd_file` and/or `jr_file` (`.pdf`, `.docx`, `.txt`, `.md`) and extract pre-filled Create Job form fields

## Client Asset Uploads

Set `IMAGEKIT_PUBLIC_KEY` and `IMAGEKIT_PRIVATE_KEY` in the backend `.env` or environment. The private key stays on the server; authenticated users with client management permission receive short-lived upload signatures from `GET /api/v1/clients/imagekit-auth`. Client logos and agreement PDFs/images upload directly to ImageKit, and their returned URLs are saved with the client record.

