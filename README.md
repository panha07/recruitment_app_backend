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

## Run the API

```bash
flask --app app run --debug
```

Or:

```bash
python app.py
```

The API listens on `http://127.0.0.1:5000`.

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
