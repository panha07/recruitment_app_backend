"""Comprehensive Phase 1 & Swagger/OpenAPI tests."""

import re
import unittest

from recrument_management_app import create_app
from recrument_management_app.extensions import db
from recrument_management_app.models.foundation import Role, Team, User
from recrument_management_app.seed import seed_defaults


class Phase1ComprehensiveTestCase(unittest.TestCase):
    """Comprehensive test suite for Auth, RBAC, Admin APIs, Audit Logs, and Swagger."""

    def setUp(self) -> None:
        self.app = create_app("testing")
        self.client = self.app.test_client()
        with self.app.app_context():
            db.create_all()
            seeded = seed_defaults()
            self.org_id = seeded["organization_id"]
            self.branch_id = seeded["branch_id"]
            self.team_a_id = seeded["team_id"]

            team_b = Team(
                organization_id=self.org_id,
                branch_id=self.branch_id,
                name="Recruitment Team B",
            )
            db.session.add(team_b)
            db.session.flush()
            self.team_b_id = team_b.id

            roles = {r.name: r for r in Role.query.all()}
            self.admin_role_id = roles["admin"].id
            self.manager_role_id = roles["manager"].id
            self.recruiter_role_id = roles["recruiter"].id
            self.sales_role_id = roles["sales"].id
            self.finance_role_id = roles["finance"].id

            users_to_create = [
                ("manager.a@agency.local", "Manager123!", "Manager Team A", roles["manager"].id, self.team_a_id, True),
                ("recruiter.a@agency.local", "Recruiter123!", "Recruiter Team A", roles["recruiter"].id, self.team_a_id, True),
                ("recruiter.b@agency.local", "Recruiter123!", "Recruiter Team B", roles["recruiter"].id, self.team_b_id, True),
                ("sales@agency.local", "Sales123!", "Sales Officer", roles["sales"].id, self.team_a_id, True),
                ("finance@agency.local", "Finance123!", "Finance Officer", roles["finance"].id, self.team_a_id, True),
                ("inactive@agency.local", "Inactive123!", "Inactive User", roles["recruiter"].id, self.team_a_id, False),
            ]
            created_users = {}
            for email, pwd, name, role_id, team_id, active in users_to_create:
                u = User(
                    organization_id=self.org_id,
                    branch_id=self.branch_id,
                    team_id=team_id,
                    role_id=role_id,
                    email=email,
                    full_name=name,
                    is_active=active,
                )
                u.set_password(pwd)
                db.session.add(u)
                created_users[email] = u

            db.session.commit()
            self.recruiter_a_id = created_users["recruiter.a@agency.local"].id
            self.recruiter_b_id = created_users["recruiter.b@agency.local"].id

    def tearDown(self) -> None:
        with self.app.app_context():
            db.session.remove()
            db.drop_all()

    def _login(self, email: str, password: str):
        return self.client.post("/api/v1/auth/login", json={"email": email, "password": password})

    def _token(self, email: str, password: str) -> str:
        res = self._login(email, password)
        self.assertEqual(res.status_code, 200, res.get_json())
        return res.get_json()["access_token"]

    def _auth_header(self, token: str) -> dict[str, str]:
        return {"Authorization": f"Bearer {token}"}

    # --- Swagger / OpenAPI Tests ---

    def test_swagger_ui_and_openapi_spec(self) -> None:
        spec_res = self.client.get("/api/openapi.json")
        self.assertEqual(spec_res.status_code, 200)
        spec = spec_res.get_json()
        self.assertEqual(spec["openapi"], "3.0.3")
        self.assertIn("bearerAuth", spec["components"]["securitySchemes"])

        # Verify every /api/... route (except docs/openapi itself) is documented in OpenAPI paths
        documented_paths = set(spec["paths"].keys())
        for rule in self.app.url_map.iter_rules():
            if not rule.rule.startswith("/api/"):
                continue
            if rule.rule.startswith("/api/docs") or rule.rule == "/api/openapi.json":
                continue
            # Convert Flask <int:id> converter to OpenAPI {id}
            openapi_path = re.sub(r"<(?:[^:>]+:)?([^>]+)>", r"{\1}", rule.rule)
            self.assertIn(openapi_path, documented_paths, f"Undocumented route: {rule.rule}")

        docs_res = self.client.get("/api/docs/")
        self.assertEqual(docs_res.status_code, 200)
        html = docs_res.get_data(as_text=True)
        self.assertIn("swagger-ui", html.lower())
        self.assertIn("/api/openapi.json", html)

    # --- Authentication Tests ---

    def test_auth_login_refresh_me_and_error_cases(self) -> None:
        # Missing / invalid JSON
        self.assertEqual(
            self.client.post("/api/v1/auth/login", data="not-json", content_type="application/json").status_code,
            400,
        )
        self.assertEqual(
            self.client.post("/api/v1/auth/login", json={"email": "admin@agency.local"}).status_code,
            400,
        )

        # Unknown email / bad password / inactive user
        self.assertEqual(self._login("nobody@agency.local", "Admin123!").status_code, 401)
        self.assertEqual(self._login("admin@agency.local", "WrongPass!").status_code, 401)
        self.assertEqual(self._login("inactive@agency.local", "Inactive123!").status_code, 403)

        # Missing & invalid JWT
        unauth = self.client.get("/api/v1/auth/me")
        self.assertEqual(unauth.status_code, 401)
        self.assertEqual(unauth.get_json()["status"], 401)

        bad_tok = self.client.get("/api/v1/auth/me", headers=self._auth_header("invalid.jwt.token"))
        self.assertEqual(bad_tok.status_code, 401)

        # Valid login -> me -> refresh -> cookie refresh CSRF guard -> logout
        login_res = self._login("admin@agency.local", "Admin123!")
        self.assertEqual(login_res.status_code, 200)
        tokens = login_res.get_json()
        set_cookie_header = login_res.headers.get("Set-Cookie", "")
        self.assertIn("kindro_refresh_token=", set_cookie_header)
        self.assertIn("HttpOnly", set_cookie_header)

        me_res = self.client.get("/api/v1/auth/me", headers=self._auth_header(tokens["access_token"]))
        self.assertEqual(me_res.status_code, 200)
        self.assertEqual(me_res.get_json()["user"]["role"], "admin")
        self.assertTrue(len(me_res.get_json()["permissions"]) > 0)

        refresh_res = self.client.post(
            "/api/v1/auth/refresh", headers=self._auth_header(tokens["refresh_token"])
        )
        self.assertEqual(refresh_res.status_code, 200)
        refresh_payload = refresh_res.get_json()
        self.assertIn("access_token", refresh_payload)
        self.assertEqual(refresh_payload["user"]["email"], "admin@agency.local")

        # Cookie-based refresh without X-Requested-With is rejected; with X-Requested-With succeeds
        csrf_blocked = self.client.post("/api/v1/auth/refresh")
        self.assertEqual(csrf_blocked.status_code, 401)
        cookie_refresh = self.client.post(
            "/api/v1/auth/refresh",
            headers={"X-Requested-With": "XMLHttpRequest"},
        )
        self.assertEqual(cookie_refresh.status_code, 200)
        self.assertIn("access_token", cookie_refresh.get_json())

        # Logout clears cookie and subsequent cookie refresh fails
        logout_res = self.client.post(
            "/api/v1/auth/logout",
            headers={"X-Requested-With": "XMLHttpRequest"},
        )
        self.assertEqual(logout_res.status_code, 200)
        after_logout = self.client.post(
            "/api/v1/auth/refresh",
            headers={"X-Requested-With": "XMLHttpRequest"},
        )
        self.assertEqual(after_logout.status_code, 401)

        refreshed_me = self.client.get(
            "/api/v1/auth/me", headers=self._auth_header(refresh_payload["access_token"])
        )
        self.assertEqual(refreshed_me.status_code, 200)
        self.assertEqual(refreshed_me.get_json()["user"]["role"], "admin")

        # Access token rejected on refresh endpoint; refresh token rejected on protected resource
        wrong_type_refresh = self.client.post(
            "/api/v1/auth/refresh", headers=self._auth_header(tokens["access_token"])
        )
        self.assertIn(wrong_type_refresh.status_code, (401, 422))
        wrong_type_me = self.client.get(
            "/api/v1/auth/me", headers=self._auth_header(tokens["refresh_token"])
        )
        self.assertIn(wrong_type_me.status_code, (401, 422))

        # Deactivated user with existing access & refresh tokens is rejected on next request
        rec_tokens = self._login("recruiter.a@agency.local", "Recruiter123!").get_json()
        admin_headers = self._auth_header(tokens["access_token"])
        self.client.patch(
            f"/api/v1/users/{self.recruiter_a_id}",
            json={"is_active": False},
            headers=admin_headers,
        )
        deactivated_me = self.client.get(
            "/api/v1/auth/me", headers=self._auth_header(rec_tokens["access_token"])
        )
        self.assertEqual(deactivated_me.status_code, 401)
        deactivated_refresh = self.client.post(
            "/api/v1/auth/refresh", headers=self._auth_header(rec_tokens["refresh_token"])
        )
        self.assertEqual(deactivated_refresh.status_code, 401)

    # --- Organization, Branches, Departments, Teams ---

    def test_admin_org_branch_department_team_endpoints(self) -> None:
        headers = self._auth_header(self._token("admin@agency.local", "Admin123!"))

        # Organizations
        orgs_res = self.client.get("/api/v1/organizations", headers=headers)
        self.assertEqual(orgs_res.status_code, 200)
        self.assertEqual(len(orgs_res.get_json()["items"]), 1)

        self.assertEqual(
            self.client.patch("/api/v1/organizations/9999", json={"name": "X"}, headers=headers).status_code,
            404,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/v1/organizations/{self.org_id}", json={}, headers=headers
            ).status_code,
            400,
        )
        org_patch = self.client.patch(
            f"/api/v1/organizations/{self.org_id}",
            json={"name": "Top Talent Agency", "currency": "USD", "default_tax_rate": 10.0, "settings": {"tz": "Asia/Phnom_Penh"}},
            headers=headers,
        )
        self.assertEqual(org_patch.status_code, 200)
        self.assertEqual(org_patch.get_json()["settings"]["tz"], "Asia/Phnom_Penh")

        # Branches
        self.assertEqual(self.client.get("/api/v1/branches", headers=headers).status_code, 200)
        self.assertEqual(
            self.client.post("/api/v1/branches", json={"name": "Missing Code"}, headers=headers).status_code,
            400,
        )
        b_create = self.client.post(
            "/api/v1/branches",
            json={"name": "Siem Reap", "code": "SR", "location": "Siem Reap"},
            headers=headers,
        )
        self.assertEqual(b_create.status_code, 201)
        branch_id = b_create.get_json()["id"]
        # Duplicate code -> 409
        self.assertEqual(
            self.client.post(
                "/api/v1/branches", json={"name": "Dup", "code": "SR"}, headers=headers
            ).status_code,
            409,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/v1/branches/{branch_id}", json={"location": "SR Central"}, headers=headers
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.patch("/api/v1/branches/9999", json={"name": "X"}, headers=headers).status_code,
            404,
        )
        self.assertEqual(
            self.client.patch(f"/api/v1/branches/{branch_id}", json={}, headers=headers).status_code,
            400,
        )

        # Departments
        self.assertEqual(self.client.get("/api/v1/departments", headers=headers).status_code, 200)
        self.assertEqual(
            self.client.post("/api/v1/departments", json={"name": "Exec Search", "code": "EXEC"}, headers=headers).status_code,
            201,
        )
        self.assertEqual(
            self.client.post("/api/v1/departments", json={"name": "Dup", "code": "EXEC"}, headers=headers).status_code,
            409,
        )

        # Teams
        teams_res = self.client.get("/api/v1/teams", headers=headers)
        self.assertEqual(teams_res.status_code, 200)
        self.assertEqual(len(teams_res.get_json()["items"]), 2)
        self.assertEqual(
            self.client.post("/api/v1/teams", json={"name": "Tech Team", "branch_id": branch_id}, headers=headers).status_code,
            201,
        )

    # --- Users & RBAC Matrix / Scope Enforcement ---

    def test_users_crud_password_reset_and_manager_team_scope(self) -> None:
        admin_headers = self._auth_header(self._token("admin@agency.local", "Admin123!"))
        mgr_headers = self._auth_header(self._token("manager.a@agency.local", "Manager123!"))

        # Admin creates a user and updates their password
        u_create = self.client.post(
            "/api/v1/users",
            json={
                "email": "staff.new@agency.local",
                "password": "OldPassword1!",
                "full_name": "New Staff",
                "role_id": self.recruiter_role_id,
                "team_id": self.team_b_id,
            },
            headers=admin_headers,
        )
        self.assertEqual(u_create.status_code, 201)
        new_user_id = u_create.get_json()["id"]

        # Duplicate email & invalid role_id
        self.assertEqual(
            self.client.post(
                "/api/v1/users",
                json={
                    "email": "staff.new@agency.local",
                    "password": "Pass123!",
                    "full_name": "Dup",
                    "role_id": self.recruiter_role_id,
                },
                headers=admin_headers,
            ).status_code,
            409,
        )
        self.assertEqual(
            self.client.post(
                "/api/v1/users",
                json={
                    "email": "badrole@agency.local",
                    "password": "Pass123!",
                    "full_name": "Bad Role",
                    "role_id": 9999,
                },
                headers=admin_headers,
            ).status_code,
            400,
        )

        # Admin updates user's password and verifies login works with new password
        self.assertEqual(
            self.client.patch(
                f"/api/v1/users/{new_user_id}",
                json={"password": "NewPassword2!"},
                headers=admin_headers,
            ).status_code,
            200,
        )
        self.assertEqual(self._login("staff.new@agency.local", "OldPassword1!").status_code, 401)
        self.assertEqual(self._login("staff.new@agency.local", "NewPassword2!").status_code, 200)

        # Manager scope checks on teams & users
        mgr_teams = self.client.get("/api/v1/teams", headers=mgr_headers)
        self.assertEqual(mgr_teams.status_code, 200)
        self.assertEqual([t["id"] for t in mgr_teams.get_json()["items"]], [self.team_a_id])
        self.assertEqual(
            self.client.post("/api/v1/teams", json={"name": "Rogue Team"}, headers=mgr_headers).status_code,
            403,
        )

        mgr_users = self.client.get("/api/v1/users", headers=mgr_headers)
        self.assertEqual(mgr_users.status_code, 200)
        emails = {u["email"] for u in mgr_users.get_json()["items"]}
        self.assertIn("recruiter.a@agency.local", emails)
        self.assertNotIn("recruiter.b@agency.local", emails)

        # Manager cannot view/update Team B user, create admin, or move user cross-team
        self.assertEqual(
            self.client.get(f"/api/v1/users/{self.recruiter_b_id}", headers=mgr_headers).status_code,
            403,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/v1/users/{self.recruiter_b_id}", json={"full_name": "X"}, headers=mgr_headers
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/v1/users/{self.recruiter_a_id}",
                json={"role_id": self.admin_role_id},
                headers=mgr_headers,
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/v1/users/{self.recruiter_a_id}",
                json={"team_id": self.team_b_id},
                headers=mgr_headers,
            ).status_code,
            403,
        )

        # Manager CAN update and create within Team A
        self.assertEqual(
            self.client.patch(
                f"/api/v1/users/{self.recruiter_a_id}",
                json={"full_name": "Updated Recruiter A"},
                headers=mgr_headers,
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.post(
                "/api/v1/users",
                json={
                    "email": "team.a.new@agency.local",
                    "password": "Password123!",
                    "full_name": "Team A New",
                    "role_id": self.recruiter_role_id,
                },
                headers=mgr_headers,
            ).status_code,
            201,
        )
        self.assertEqual(self.client.get("/api/v1/users/9999", headers=admin_headers).status_code, 404)

    def test_roles_permissions_master_data_audit_and_non_admin_denials(self) -> None:
        admin_headers = self._auth_header(self._token("admin@agency.local", "Admin123!"))
        sales_headers = self._auth_header(self._token("sales@agency.local", "Sales123!"))
        finance_headers = self._auth_header(self._token("finance@agency.local", "Finance123!"))
        rec_headers = self._auth_header(self._token("recruiter.a@agency.local", "Recruiter123!"))

        # Non-admin roles cannot view org settings, staff, roles, or audit logs
        for hdrs in (sales_headers, finance_headers, rec_headers):
            self.assertEqual(self.client.get("/api/v1/organizations", headers=hdrs).status_code, 403)
            self.assertEqual(self.client.get("/api/v1/users", headers=hdrs).status_code, 403)
            self.assertEqual(self.client.get("/api/v1/roles", headers=hdrs).status_code, 403)
            self.assertEqual(self.client.get("/api/v1/audit-logs", headers=hdrs).status_code, 403)
            # All staff roles CAN read master data
            self.assertEqual(
                self.client.get("/api/v1/master-data?category=skill", headers=hdrs).status_code,
                200,
            )

        # Admin manages Master Data
        md_create = self.client.post(
            "/api/v1/master-data",
            json={"category": "skill", "code": "SQL", "label": "SQL"},
            headers=admin_headers,
        )
        self.assertEqual(md_create.status_code, 201)
        md_id = md_create.get_json()["id"]
        self.assertEqual(
            self.client.post(
                "/api/v1/master-data",
                json={"category": "skill", "code": "SQL", "label": "Dup"},
                headers=admin_headers,
            ).status_code,
            409,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/v1/master-data/{md_id}",
                json={"label": "PostgreSQL / SQL"},
                headers=admin_headers,
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.patch("/api/v1/master-data/9999", json={"label": "X"}, headers=admin_headers).status_code,
            404,
        )

        # Admin inspects and updates Role Permissions, and effect is immediate
        roles_res = self.client.get("/api/v1/roles", headers=admin_headers)
        self.assertEqual(roles_res.status_code, 200)
        self.assertEqual(
            self.client.put(
                f"/api/v1/roles/{self.sales_role_id}/permissions",
                json={"permissions": "invalid"},
                headers=admin_headers,
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.put(
                "/api/v1/roles/9999/permissions",
                json={"permissions": []},
                headers=admin_headers,
            ).status_code,
            404,
        )
        # Grant sales `settings:view` and verify sales can now call GET /api/v1/organizations
        perm_update = self.client.put(
            f"/api/v1/roles/{self.sales_role_id}/permissions",
            json={
                "permissions": [
                    {"resource": "leads", "action": "manage", "scope": "assigned"},
                    {"resource": "settings", "action": "view", "scope": "all"},
                ]
            },
            headers=admin_headers,
        )
        self.assertEqual(perm_update.status_code, 200)
        self.assertEqual(self.client.get("/api/v1/organizations", headers=sales_headers).status_code, 200)

        # Audit logs filtered by entity_type
        audit_res = self.client.get("/api/v1/audit-logs?entity_type=role", headers=admin_headers)
        self.assertEqual(audit_res.status_code, 200)
        items = audit_res.get_json()["items"]
        self.assertTrue(len(items) >= 1)
        self.assertTrue(all(item["entity_type"] == "role" for item in items))

        # Custom role creation, rename, invalid permission validation, and safe deletion
        custom_role_res = self.client.post(
            "/api/v1/roles",
            json={
                "name": "Senior Coordinator",
                "description": "Coordinates intake and scheduling",
                "permissions": [
                    {"resource": "jobs", "action": "view", "scope": "all"},
                    {"resource": "interviews", "action": "manage", "scope": "team"},
                ],
            },
            headers=admin_headers,
        )
        self.assertEqual(custom_role_res.status_code, 201, custom_role_res.get_json())
        custom_role = custom_role_res.get_json()
        self.assertEqual(custom_role["name"], "senior_coordinator")
        self.assertFalse(custom_role["is_system"])
        self.assertEqual(len(custom_role["permissions"]), 2)

        # Invalid action or scope rejected
        self.assertEqual(
            self.client.put(
                f"/api/v1/roles/{custom_role['id']}/permissions",
                json={"permissions": [{"resource": "jobs", "action": "root", "scope": "all"}]},
                headers=admin_headers,
            ).status_code,
            400,
        )

        # Rename & update description on custom role succeeds; renaming system role fails
        rename_res = self.client.patch(
            f"/api/v1/roles/{custom_role['id']}",
            json={"name": "Lead Coordinator", "description": "Updated summary"},
            headers=admin_headers,
        )
        self.assertEqual(rename_res.status_code, 200, rename_res.get_json())
        self.assertEqual(rename_res.get_json()["name"], "lead_coordinator")
        self.assertEqual(
            self.client.patch(
                f"/api/v1/roles/{self.sales_role_id}",
                json={"name": "custom_sales"},
                headers=admin_headers,
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.delete(f"/api/v1/roles/{self.sales_role_id}", headers=admin_headers).status_code,
            400,
        )
        self.assertEqual(
            self.client.delete(f"/api/v1/roles/{custom_role['id']}", headers=admin_headers).status_code,
            200,
        )


if __name__ == "__main__":
    unittest.main()
