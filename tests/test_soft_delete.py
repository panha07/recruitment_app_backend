"""Tests for soft delete, view deleted (/deleted, ?deleted=only, /trash), and restore."""

import unittest

from recrument_management_app import create_app
from recrument_management_app.extensions import db
from recrument_management_app.models.foundation import Role, User
from recrument_management_app.seed import seed_defaults


class SoftDeleteRestoreTestCase(unittest.TestCase):
    """Test suite for uniform soft-delete, view-deleted, and restore behavior."""

    def setUp(self) -> None:
        self.app = create_app("testing")
        self.client = self.app.test_client()
        with self.app.app_context():
            db.create_all()
            seeded = seed_defaults()
            self.org_id = seeded["organization_id"]
            self.branch_id = seeded["branch_id"]
            self.team_a_id = seeded["team_id"]

            roles = {r.name: r for r in Role.query.all()}
            accounts = [
                ("manager@agency.local", "Manager123!", "Manager A", roles["manager"].id),
                ("sales.a@agency.local", "Sales123!", "Sales A", roles["sales"].id),
                ("sales.b@agency.local", "Sales123!", "Sales B", roles["sales"].id),
                ("recruiter@agency.local", "Recruiter123!", "Recruiter A", roles["recruiter"].id),
            ]
            created = {}
            for email, pwd, name, role_id in accounts:
                u = User(
                    organization_id=self.org_id,
                    branch_id=self.branch_id,
                    team_id=self.team_a_id,
                    role_id=role_id,
                    email=email,
                    full_name=name,
                )
                u.set_password(pwd)
                db.session.add(u)
                created[email] = u
            db.session.commit()
            self.recruiter_id = created["recruiter@agency.local"].id

    def tearDown(self) -> None:
        with self.app.app_context():
            db.session.remove()
            db.drop_all()

    def _headers(self, email: str, password: str) -> dict[str, str]:
        res = self.client.post("/api/v1/auth/login", json={"email": email, "password": password})
        self.assertEqual(res.status_code, 200)
        return {"Authorization": f"Bearer {res.get_json()['access_token']}"}

    def test_soft_delete_view_deleted_and_restore_across_resources(self) -> None:
        admin = self._headers("admin@agency.local", "Admin123!")
        sales_a = self._headers("sales.a@agency.local", "Sales123!")
        sales_b = self._headers("sales.b@agency.local", "Sales123!")
        manager = self._headers("manager@agency.local", "Manager123!")
        recruiter = self._headers("recruiter@agency.local", "Recruiter123!")

        # Create Lead, Candidate, Public Job, Task
        lead = self.client.post(
            "/api/v1/leads",
            json={"company_name": "Delete Test Co", "contact_name": "Sam"},
            headers=sales_a,
        ).get_json()
        cand = self.client.post(
            "/api/v1/candidates",
            json={"full_name": "Delete Candidate", "email": "delcand@example.com"},
            headers=recruiter,
        ).get_json()
        task = self.client.post(
            "/api/v1/tasks",
            json={"title": "Deletable Task"},
            headers=recruiter,
        ).get_json()

        # Restoring an active (non-deleted) record fails with 400
        self.assertEqual(
            self.client.post(f"/api/v1/leads/{lead['id']}/restore", headers=sales_a).status_code,
            400,
        )

        # Sales B cannot soft-delete Sales A's lead
        self.assertEqual(
            self.client.delete(f"/api/v1/leads/{lead['id']}", headers=sales_b).status_code,
            403,
        )

        # Soft-delete lead, candidate, and task
        del_lead = self.client.delete(f"/api/v1/leads/{lead['id']}", headers=sales_a)
        self.assertEqual(del_lead.status_code, 200)
        self.assertIsNotNone(del_lead.get_json()["deleted_at"])
        self.assertIsNotNone(del_lead.get_json()["deleted_by_id"])

        self.assertEqual(
            self.client.delete(f"/api/v1/candidates/{cand['id']}", headers=recruiter).status_code,
            200,
        )
        self.assertEqual(
            self.client.delete(f"/api/v1/tasks/{task['id']}", headers=recruiter).status_code,
            200,
        )

        # Double soft-delete -> 404
        self.assertEqual(
            self.client.delete(f"/api/v1/leads/{lead['id']}", headers=sales_a).status_code,
            404,
        )

        # Hidden from normal GET list, GET /<id>, and PATCH /<id>
        self.assertEqual(len(self.client.get("/api/v1/leads", headers=sales_a).get_json()["items"]), 0)
        self.assertEqual(self.client.get(f"/api/v1/leads/{lead['id']}", headers=sales_a).status_code, 404)
        self.assertEqual(
            self.client.patch(
                f"/api/v1/leads/{lead['id']}", json={"company_name": "X"}, headers=sales_a
            ).status_code,
            404,
        )
        self.assertEqual(
            len(self.client.get("/api/v1/candidates", headers=recruiter).get_json()["items"]), 0
        )
        self.assertEqual(
            len(self.client.get("/api/v1/tasks", headers=recruiter).get_json()["items"]), 0
        )

        # View deleted via /deleted and ?deleted=only and ?include_deleted=true
        self.assertEqual(
            len(self.client.get("/api/v1/leads/deleted", headers=sales_a).get_json()["items"]), 1
        )
        # Sales B still cannot see Sales A's deleted lead
        self.assertEqual(
            len(self.client.get("/api/v1/leads/deleted", headers=sales_b).get_json()["items"]), 0
        )
        self.assertEqual(
            len(self.client.get("/api/v1/leads?deleted=only", headers=sales_a).get_json()["items"]), 1
        )
        self.assertEqual(
            len(
                self.client.get("/api/v1/leads?include_deleted=true", headers=sales_a).get_json()[
                    "items"
                ]
            ),
            1,
        )

        # Admin /api/v1/trash overview lists all 3 deleted records; non-admin blocked (403)
        self.assertEqual(self.client.get("/api/v1/trash", headers=recruiter).status_code, 403)
        trash_all = self.client.get("/api/v1/trash", headers=admin).get_json()
        self.assertEqual(trash_all["count"], 3)
        trash_cands = self.client.get("/api/v1/trash?entity_type=candidate", headers=admin).get_json()
        self.assertEqual(trash_cands["count"], 1)

        # Restore lead, candidate, and task
        restored_lead = self.client.post(f"/api/v1/leads/{lead['id']}/restore", headers=sales_a)
        self.assertEqual(restored_lead.status_code, 200)
        self.assertIsNone(restored_lead.get_json()["deleted_at"])
        self.assertIsNone(restored_lead.get_json()["deleted_by_id"])

        self.assertEqual(
            self.client.post(f"/api/v1/candidates/{cand['id']}/restore", headers=recruiter).status_code,
            200,
        )
        self.assertEqual(
            self.client.post(f"/api/v1/tasks/{task['id']}/restore", headers=recruiter).status_code,
            200,
        )

        # Active again & absent from /deleted
        self.assertEqual(self.client.get(f"/api/v1/leads/{lead['id']}", headers=sales_a).status_code, 200)
        self.assertEqual(
            len(self.client.get("/api/v1/leads/deleted", headers=sales_a).get_json()["items"]), 0
        )

        # Audit logs recorded soft_delete and restore
        audit_actions = {
            (a["entity_type"], a["action"])
            for a in self.client.get("/api/v1/audit-logs", headers=admin).get_json()["items"]
        }
        self.assertIn(("lead", "soft_delete"), audit_actions)
        self.assertIn(("lead", "restore"), audit_actions)
        self.assertIsNotNone(manager)

    def test_user_soft_delete_guards_and_session_invalidation(self) -> None:
        admin = self._headers("admin@agency.local", "Admin123!")
        rec_headers = self._headers("recruiter@agency.local", "Recruiter123!")

        # Admin cannot self-delete
        me = self.client.get("/api/v1/auth/me", headers=admin).get_json()["user"]
        self.assertEqual(
            self.client.delete(f"/api/v1/users/{me['id']}", headers=admin).status_code,
            400,
        )

        # Soft-delete recruiter -> deactivates account -> existing token rejected -> restore reactivates
        self.assertEqual(
            self.client.delete(f"/api/v1/users/{self.recruiter_id}", headers=admin).status_code,
            200,
        )
        self.assertEqual(self.client.get("/api/v1/auth/me", headers=rec_headers).status_code, 401)
        self.assertEqual(
            self.client.get(f"/api/v1/users/{self.recruiter_id}", headers=admin).status_code,
            404,
        )
        self.assertEqual(
            len(self.client.get("/api/v1/users/deleted", headers=admin).get_json()["items"]),
            1,
        )

        self.assertEqual(
            self.client.post(f"/api/v1/users/{self.recruiter_id}/restore", headers=admin).status_code,
            200,
        )
        # Can log in again after restore
        self._headers("recruiter@agency.local", "Recruiter123!")

    def test_cannot_delete_placed_application_or_accepted_offer_or_public_job_leak(self) -> None:
        sales = self._headers("sales.a@agency.local", "Sales123!")
        manager = self._headers("manager@agency.local", "Manager123!")
        recruiter = self._headers("recruiter@agency.local", "Recruiter123!")

        cli = self.client.post(
            "/api/v1/clients", json={"name": "SoftDel Client", "status": "active"}, headers=sales
        ).get_json()
        agr = self.client.post(
            "/api/v1/agreements",
            json={
                "client_id": cli["id"],
                "start_date": "2026-12-01",
                "expiry_date": "2027-12-01",
                "fee_type": "fixed",
                "fee_value": 500,
            },
            headers=sales,
        ).get_json()
        self.client.post(f"/api/v1/agreements/{agr['id']}/submit", headers=sales)
        self.client.post(f"/api/v1/agreements/{agr['id']}/approve", headers=manager)

        job = self.client.post(
            "/api/v1/jobs",
            json={"client_id": cli["id"], "agreement_id": agr["id"], "title": "QA", "is_public": True},
            headers=sales,
        ).get_json()
        self.client.post(f"/api/v1/jobs/{job['id']}/submit", headers=sales)
        self.client.post(f"/api/v1/jobs/{job['id']}/approve", headers=manager)
        self.client.post(
            f"/api/v1/jobs/{job['id']}/assignments",
            json={"user_id": self.recruiter_id},
            headers=manager,
        )

        # Public job visible before soft-delete, hidden after soft-delete, visible again after restore
        self.assertEqual(len(self.client.get("/api/v1/public/jobs").get_json()["items"]), 1)
        self.assertEqual(
            self.client.delete(f"/api/v1/jobs/{job['id']}", headers=manager).status_code, 200
        )
        self.assertEqual(len(self.client.get("/api/v1/public/jobs").get_json()["items"]), 0)
        self.assertEqual(
            self.client.post(f"/api/v1/jobs/{job['id']}/restore", headers=manager).status_code, 200
        )
        self.assertEqual(len(self.client.get("/api/v1/public/jobs").get_json()["items"]), 1)

        # Accepted offer and placed application cannot be soft-deleted
        cand = self.client.post(
            "/api/v1/candidates",
            json={"full_name": "Placed Cand", "email": "placed.sd@example.com"},
            headers=recruiter,
        ).get_json()
        app_rec = self.client.post(
            "/api/v1/applications",
            json={"job_id": job["id"], "candidate_id": cand["id"]},
            headers=recruiter,
        ).get_json()
        for stg in ("screening", "shortlisted", "submitted"):
            self.client.post(
                f"/api/v1/applications/{app_rec['id']}/transition",
                json={"stage": stg},
                headers=recruiter,
            )
        offer = self.client.post(
            "/api/v1/offers",
            json={"application_id": app_rec["id"], "offered_salary": 1200, "proposed_joining_date": "2026-12-20"},
            headers=recruiter,
        ).get_json()
        self.client.post(f"/api/v1/offers/{offer['id']}/approve", headers=manager)
        self.client.post(f"/api/v1/offers/{offer['id']}/send", headers=recruiter)
        self.client.post(
            f"/api/v1/offers/{offer['id']}/respond",
            json={"response": "accept"},
            headers=recruiter,
        )
        self.client.post(
            "/api/v1/placements",
            json={"application_id": app_rec["id"], "joining_evidence": "Signed"},
            headers=recruiter,
        )

        self.assertEqual(
            self.client.delete(f"/api/v1/offers/{offer['id']}", headers=recruiter).status_code,
            400,
        )
        self.assertEqual(
            self.client.delete(f"/api/v1/applications/{app_rec['id']}", headers=recruiter).status_code,
            400,
        )


if __name__ == "__main__":
    unittest.main()
