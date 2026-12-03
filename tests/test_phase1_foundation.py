"""Phase 1 Foundation tests: SQLite/SQLAlchemy, JWT auth, RBAC scopes, Admin APIs, Audit logs."""

import unittest

from recrument_management_app import create_app
from recrument_management_app.extensions import db
from recrument_management_app.models.foundation import Role, Team, User
from recrument_management_app.seed import seed_defaults


class Phase1FoundationTestCase(unittest.TestCase):
    """Test suite for Phase 1 Foundation APIs."""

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

            manager_role = Role.query.filter_by(name="manager").first()
            recruiter_role = Role.query.filter_by(name="recruiter").first()
            self.recruiter_role_id = recruiter_role.id
            self.admin_role_id = Role.query.filter_by(name="admin").first().id

            manager_a = User(
                organization_id=self.org_id,
                branch_id=self.branch_id,
                team_id=self.team_a_id,
                role_id=manager_role.id,
                email="manager.a@agency.local",
                full_name="Manager Team A",
            )
            manager_a.set_password("Manager123!")

            recruiter_a = User(
                organization_id=self.org_id,
                branch_id=self.branch_id,
                team_id=self.team_a_id,
                role_id=recruiter_role.id,
                email="recruiter.a@agency.local",
                full_name="Recruiter Team A",
            )
            recruiter_a.set_password("Recruiter123!")

            recruiter_b = User(
                organization_id=self.org_id,
                branch_id=self.branch_id,
                team_id=self.team_b_id,
                role_id=recruiter_role.id,
                email="recruiter.b@agency.local",
                full_name="Recruiter Team B",
            )
            recruiter_b.set_password("Recruiter123!")

            db.session.add_all([manager_a, recruiter_a, recruiter_b])
            db.session.commit()
            self.recruiter_b_id = recruiter_b.id

    def tearDown(self) -> None:
        with self.app.app_context():
            db.session.remove()
            db.drop_all()

    def _login(self, email: str, password: str) -> dict:
        res = self.client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": password},
        )
        return res

    def _auth_header(self, token: str) -> dict[str, str]:
        return {"Authorization": f"Bearer {token}"}

    def test_jwt_login_refresh_and_me(self) -> None:
        # Missing token rejected consistently
        unauth = self.client.get("/api/v1/auth/me")
        self.assertEqual(unauth.status_code, 401)
        self.assertEqual(unauth.get_json()["status"], 401)

        # Bad credentials rejected
        bad_login = self._login("admin@agency.local", "wrong-password")
        self.assertEqual(bad_login.status_code, 401)

        # Valid login
        login_res = self._login("admin@agency.local", "Admin123!")
        self.assertEqual(login_res.status_code, 200)
        tokens = login_res.get_json()
        self.assertIn("access_token", tokens)
        self.assertIn("refresh_token", tokens)

        # Fetch profile & permissions
        me_res = self.client.get(
            "/api/v1/auth/me", headers=self._auth_header(tokens["access_token"])
        )
        self.assertEqual(me_res.status_code, 200)
        me_data = me_res.get_json()
        self.assertEqual(me_data["user"]["role"], "admin")
        self.assertTrue(len(me_data["permissions"]) > 0)

        # Refresh token works
        refresh_res = self.client.post(
            "/api/v1/auth/refresh", headers=self._auth_header(tokens["refresh_token"])
        )
        self.assertEqual(refresh_res.status_code, 200)
        self.assertIn("access_token", refresh_res.get_json())

    def test_admin_crud_and_audit_logs(self) -> None:
        admin_token = self._login("admin@agency.local", "Admin123!").get_json()["access_token"]
        headers = self._auth_header(admin_token)

        # Update organization
        org_patch = self.client.patch(
            f"/api/v1/organizations/{self.org_id}",
            json={"name": "Top Talent Agency", "default_tax_rate": 10.0},
            headers=headers,
        )
        self.assertEqual(org_patch.status_code, 200)
        self.assertEqual(org_patch.get_json()["name"], "Top Talent Agency")

        # Create branch & master data
        branch_res = self.client.post(
            "/api/v1/branches",
            json={"name": "Siem Reap Office", "code": "SR", "location": "Siem Reap"},
            headers=headers,
        )
        self.assertEqual(branch_res.status_code, 201)

        md_res = self.client.post(
            "/api/v1/master-data",
            json={"category": "skill", "code": "FLASK", "label": "Flask"},
            headers=headers,
        )
        self.assertEqual(md_res.status_code, 201)

        # Audit logs recorded
        audit_res = self.client.get("/api/v1/audit-logs", headers=headers)
        self.assertEqual(audit_res.status_code, 200)
        actions = {(log["entity_type"], log["action"]) for log in audit_res.get_json()["items"]}
        self.assertIn(("organization", "update"), actions)
        self.assertIn(("branch", "create"), actions)
        self.assertIn(("master_data", "create"), actions)

    def test_recruiter_rbac_restrictions(self) -> None:
        rec_token = self._login("recruiter.a@agency.local", "Recruiter123!").get_json()[
            "access_token"
        ]
        headers = self._auth_header(rec_token)

        # Recruiter can read master data
        md_list = self.client.get("/api/v1/master-data?category=skill", headers=headers)
        self.assertEqual(md_list.status_code, 200)

        # Recruiter cannot mutate master data, view org settings, or view staff
        self.assertEqual(
            self.client.post(
                "/api/v1/master-data",
                json={"category": "skill", "code": "SQL", "label": "SQL"},
                headers=headers,
            ).status_code,
            403,
        )
        self.assertEqual(self.client.get("/api/v1/organizations", headers=headers).status_code, 403)
        self.assertEqual(self.client.get("/api/v1/users", headers=headers).status_code, 403)
        self.assertEqual(self.client.get("/api/v1/audit-logs", headers=headers).status_code, 403)

    def test_manager_team_scope_enforcement(self) -> None:
        mgr_token = self._login("manager.a@agency.local", "Manager123!").get_json()["access_token"]
        headers = self._auth_header(mgr_token)

        # Manager sees only Team A users (admin, manager_a, recruiter_a), NOT recruiter_b
        users_res = self.client.get("/api/v1/users", headers=headers)
        self.assertEqual(users_res.status_code, 200)
        emails = {u["email"] for u in users_res.get_json()["items"]}
        self.assertIn("recruiter.a@agency.local", emails)
        self.assertNotIn("recruiter.b@agency.local", emails)

        # Manager cannot inspect or edit Team B user
        self.assertEqual(
            self.client.get(f"/api/v1/users/{self.recruiter_b_id}", headers=headers).status_code,
            403,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/v1/users/{self.recruiter_b_id}",
                json={"full_name": "Hacked"},
                headers=headers,
            ).status_code,
            403,
        )

        # Manager cannot create an admin user or a user in Team B
        self.assertEqual(
            self.client.post(
                "/api/v1/users",
                json={
                    "email": "rogue.admin@agency.local",
                    "password": "Password123!",
                    "full_name": "Rogue Admin",
                    "role_id": self.admin_role_id,
                },
                headers=headers,
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(
                "/api/v1/users",
                json={
                    "email": "cross.team@agency.local",
                    "password": "Password123!",
                    "full_name": "Cross Team",
                    "role_id": self.recruiter_role_id,
                    "team_id": self.team_b_id,
                },
                headers=headers,
            ).status_code,
            403,
        )

        # Manager CAN create a non-admin user in their own team
        create_res = self.client.post(
            "/api/v1/users",
            json={
                "email": "new.recruiter@agency.local",
                "password": "Password123!",
                "full_name": "New Team A Recruiter",
                "role_id": self.recruiter_role_id,
            },
            headers=headers,
        )
        self.assertEqual(create_res.status_code, 201)
        self.assertEqual(create_res.get_json()["team_id"], self.team_a_id)


if __name__ == "__main__":
    unittest.main()
