"""Phase 2 CRM & Sales tests: Leads, Activities, Proposals, Clients, Contacts, Versioned Agreements."""

import unittest

from recrument_management_app import create_app
from recrument_management_app.extensions import db
from recrument_management_app.models.foundation import Role, User
from recrument_management_app.seed import seed_defaults


class Phase2CrmTestCase(unittest.TestCase):
    """Test suite for Phase 2 CRM & Sales APIs."""

    def setUp(self) -> None:
        self.app = create_app("testing")
        self.client = self.app.test_client()
        with self.app.app_context():
            db.create_all()
            seeded = seed_defaults()
            org_id = seeded["organization_id"]
            branch_id = seeded["branch_id"]
            team_id = seeded["team_id"]

            roles = {r.name: r for r in Role.query.all()}
            accounts = [
                ("manager@agency.local", "Manager123!", "Sales Manager", roles["manager"].id),
                ("sales.a@agency.local", "Sales123!", "Sales Officer A", roles["sales"].id),
                ("sales.b@agency.local", "Sales123!", "Sales Officer B", roles["sales"].id),
                ("recruiter@agency.local", "Recruiter123!", "Recruiter A", roles["recruiter"].id),
                ("finance@agency.local", "Finance123!", "Finance Officer", roles["finance"].id),
            ]
            for email, pwd, name, role_id in accounts:
                u = User(
                    organization_id=org_id,
                    branch_id=branch_id,
                    team_id=team_id,
                    role_id=role_id,
                    email=email,
                    full_name=name,
                )
                u.set_password(pwd)
                db.session.add(u)
            db.session.commit()

    def tearDown(self) -> None:
        with self.app.app_context():
            db.session.remove()
            db.drop_all()

    def _headers(self, email: str, password: str) -> dict[str, str]:
        res = self.client.post("/api/v1/auth/login", json={"email": email, "password": password})
        self.assertEqual(res.status_code, 200)
        return {"Authorization": f"Bearer {res.get_json()['access_token']}"}

    def test_lead_lifecycle_activities_proposals_and_conversion(self) -> None:
        sales_a = self._headers("sales.a@agency.local", "Sales123!")
        admin = self._headers("admin@agency.local", "Admin123!")

        # Create lead
        lead_res = self.client.post(
            "/api/v1/leads",
            json={
                "company_name": "ABC Tech",
                "contact_name": "Sokha Chan",
                "email": "sokha@abctech.com",
                "phone": "+85512345678",
                "industry": "IT",
                "source": "LINKEDIN",
            },
            headers=sales_a,
        )
        self.assertEqual(lead_res.status_code, 201)
        lead = lead_res.get_json()
        lead_id = lead["id"]
        self.assertTrue(lead["code"].startswith("LEAD-"))
        self.assertEqual(lead["status"], "assigned")

        # Invalid status transition blocked
        self.assertEqual(
            self.client.patch(
                f"/api/v1/leads/{lead_id}", json={"status": "won"}, headers=sales_a
            ).status_code,
            400,
        )

        # Valid progression: assigned -> contacted -> qualified
        self.assertEqual(
            self.client.patch(
                f"/api/v1/leads/{lead_id}", json={"status": "contacted"}, headers=sales_a
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/v1/leads/{lead_id}", json={"status": "qualified"}, headers=sales_a
            ).status_code,
            200,
        )

        # Activities
        self.assertEqual(
            self.client.post(
                f"/api/v1/leads/{lead_id}/activities",
                json={"activity_type": "invalid", "summary": "Oops"},
                headers=sales_a,
            ).status_code,
            400,
        )
        act_res = self.client.post(
            f"/api/v1/leads/{lead_id}/activities",
            json={"activity_type": "call", "summary": "Confirmed hiring plan for Q1."},
            headers=sales_a,
        )
        self.assertEqual(act_res.status_code, 201)
        self.assertEqual(
            len(self.client.get(f"/api/v1/leads/{lead_id}/activities", headers=sales_a).get_json()["items"]),
            1,
        )

        # Proposals versioning (v1 and v2)
        p1 = self.client.post(
            f"/api/v1/leads/{lead_id}/proposals",
            json={"fee_type": "monthly_pct", "fee_value": 100.0, "status": "sent"},
            headers=sales_a,
        )
        self.assertEqual(p1.status_code, 201)
        self.assertEqual(p1.get_json()["version"], 1)

        p2 = self.client.post(
            f"/api/v1/leads/{lead_id}/proposals",
            json={"fee_type": "annual_pct", "fee_value": 15.0, "status": "accepted"},
            headers=sales_a,
        )
        self.assertEqual(p2.status_code, 201)
        self.assertEqual(p2.get_json()["version"], 2)

        # Convert lead to client + primary contact
        conv_res = self.client.post(
            f"/api/v1/leads/{lead_id}/convert",
            json={"address": "Phnom Penh", "contact_title": "CTO"},
            headers=sales_a,
        )
        self.assertEqual(conv_res.status_code, 201)
        conv = conv_res.get_json()
        self.assertEqual(conv["lead"]["status"], "won")
        self.assertEqual(conv["client"]["name"], "ABC Tech")
        self.assertEqual(len(conv["client"]["contacts"]), 1)
        self.assertTrue(conv["client"]["contacts"][0]["is_primary"])

        # Double conversion prevented
        self.assertEqual(
            self.client.post(f"/api/v1/leads/{lead_id}/convert", headers=sales_a).status_code,
            409,
        )

        # Lost lead validation and conversion prevention
        lost_lead = self.client.post(
            "/api/v1/leads",
            json={"company_name": "Lost Co", "contact_name": "Bob"},
            headers=sales_a,
        ).get_json()
        self.assertEqual(
            self.client.patch(
                f"/api/v1/leads/{lost_lead['id']}", json={"status": "lost"}, headers=sales_a
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/v1/leads/{lost_lead['id']}",
                json={"status": "lost", "lost_reason": "Budget frozen"},
                headers=sales_a,
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/leads/{lost_lead['id']}/convert", headers=admin
            ).status_code,
            400,
        )

    def test_clients_contacts_and_versioned_agreements(self) -> None:
        sales_a = self._headers("sales.a@agency.local", "Sales123!")
        manager = self._headers("manager@agency.local", "Manager123!")

        # Create client & manage contacts
        client_res = self.client.post(
            "/api/v1/clients",
            json={"name": "Global Corp", "industry": "FINANCE", "status": "draft"},
            headers=sales_a,
        )
        self.assertEqual(client_res.status_code, 201)
        client_id = client_res.get_json()["id"]

        self.assertEqual(
            self.client.patch(
                f"/api/v1/clients/{client_id}", json={"status": "active"}, headers=sales_a
            ).status_code,
            200,
        )

        c1 = self.client.post(
            f"/api/v1/clients/{client_id}/contacts",
            json={"name": "Contact One", "email": "c1@global.com", "is_primary": True},
            headers=sales_a,
        ).get_json()
        c2 = self.client.post(
            f"/api/v1/clients/{client_id}/contacts",
            json={"name": "Contact Two", "email": "c2@global.com", "is_primary": True},
            headers=sales_a,
        ).get_json()
        self.assertTrue(c2["is_primary"])
        contacts = self.client.get(
            f"/api/v1/clients/{client_id}/contacts", headers=sales_a
        ).get_json()["items"]
        c1_reloaded = next(c for c in contacts if c["id"] == c1["id"])
        self.assertFalse(c1_reloaded["is_primary"])

        # Agreement validation checks
        self.assertEqual(
            self.client.post(
                "/api/v1/agreements",
                json={
                    "client_id": client_id,
                    "start_date": "2026-12-10",
                    "expiry_date": "2026-12-01",
                    "fee_type": "fixed",
                    "fee_value": 500,
                },
                headers=sales_a,
            ).status_code,
            400,
        )

        # Create draft agreement v1
        agr_v1 = self.client.post(
            "/api/v1/agreements",
            json={
                "client_id": client_id,
                "start_date": "2026-12-01",
                "expiry_date": "2027-12-01",
                "fee_type": "monthly_pct",
                "fee_value": 100.0,
                "guarantee_days": 90,
            },
            headers=sales_a,
        )
        self.assertEqual(agr_v1.status_code, 201)
        v1 = agr_v1.get_json()
        self.assertEqual(v1["version"], 1)
        self.assertEqual(v1["status"], "draft")
        self.assertFalse(v1["is_current"])

        # Submit v1 for approval -> Sales cannot approve -> Manager rejects -> resubmit -> Manager approves
        self.assertEqual(
            self.client.post(f"/api/v1/agreements/{v1['id']}/submit", headers=sales_a).status_code,
            200,
        )
        # Cannot edit while pending_approval
        self.assertEqual(
            self.client.patch(
                f"/api/v1/agreements/{v1['id']}", json={"fee_value": 120.0}, headers=sales_a
            ).status_code,
            400,
        )
        # Sales cannot approve
        self.assertEqual(
            self.client.post(f"/api/v1/agreements/{v1['id']}/approve", headers=sales_a).status_code,
            403,
        )
        # Manager rejects back to draft, sales edits and resubmits, manager approves
        self.assertEqual(
            self.client.post(
                f"/api/v1/agreements/{v1['id']}/reject",
                json={"reason": "Update guarantee to 60 days"},
                headers=manager,
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/v1/agreements/{v1['id']}", json={"guarantee_days": 60}, headers=sales_a
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.post(f"/api/v1/agreements/{v1['id']}/submit", headers=sales_a).status_code,
            200,
        )
        v1_approved = self.client.post(
            f"/api/v1/agreements/{v1['id']}/approve", headers=manager
        )
        self.assertEqual(v1_approved.status_code, 200)
        self.assertEqual(v1_approved.get_json()["status"], "active")
        self.assertTrue(v1_approved.get_json()["is_current"])

        # Create v2 preserving v1 history
        agr_v2 = self.client.post(
            f"/api/v1/agreements/{v1['id']}/new-version",
            json={"fee_type": "annual_pct", "fee_value": 15.0, "guarantee_days": 90},
            headers=sales_a,
        )
        self.assertEqual(agr_v2.status_code, 201)
        v2 = agr_v2.get_json()
        self.assertEqual(v2["agreement_number"], v1["agreement_number"])
        self.assertEqual(v2["version"], 2)
        self.assertEqual(v2["status"], "draft")
        self.assertFalse(v2["is_current"])

        # Submit & approve v2 -> v2 becomes is_current=True, v1 becomes is_current=False
        self.assertEqual(
            self.client.post(f"/api/v1/agreements/{v2['id']}/submit", headers=sales_a).status_code,
            200,
        )
        v2_approved = self.client.post(
            f"/api/v1/agreements/{v2['id']}/approve", headers=manager
        )
        self.assertEqual(v2_approved.status_code, 200)
        self.assertTrue(v2_approved.get_json()["is_current"])

        v1_after = self.client.get(f"/api/v1/agreements/{v1['id']}", headers=manager).get_json()
        self.assertFalse(v1_after["is_current"])
        self.assertEqual(v1_after["status"], "active")

    def test_crm_rbac_and_sales_isolation(self) -> None:
        sales_a = self._headers("sales.a@agency.local", "Sales123!")
        sales_b = self._headers("sales.b@agency.local", "Sales123!")
        recruiter = self._headers("recruiter@agency.local", "Recruiter123!")
        finance = self._headers("finance@agency.local", "Finance123!")

        # Sales A creates a lead, client, and agreement
        lead_id = self.client.post(
            "/api/v1/leads",
            json={"company_name": "Scoped Lead Co", "contact_name": "Alice"},
            headers=sales_a,
        ).get_json()["id"]
        client_id = self.client.post(
            "/api/v1/clients",
            json={"name": "Scoped Client Co"},
            headers=sales_a,
        ).get_json()["id"]
        agr_id = self.client.post(
            "/api/v1/agreements",
            json={
                "client_id": client_id,
                "start_date": "2026-12-01",
                "expiry_date": "2027-12-01",
                "fee_type": "fixed",
                "fee_value": 500,
                "signed_document_ref": "s3://private/signed.pdf",
            },
            headers=sales_a,
        ).get_json()["id"]

        # Sales B cannot view or modify Sales A's assigned records
        self.assertEqual(
            self.client.get(f"/api/v1/leads/{lead_id}", headers=sales_b).status_code, 403
        )
        self.assertEqual(
            self.client.get(f"/api/v1/clients/{client_id}", headers=sales_b).status_code, 403
        )
        self.assertEqual(
            self.client.get(f"/api/v1/agreements/{agr_id}", headers=sales_b).status_code, 403
        )
        self.assertEqual(len(self.client.get("/api/v1/leads", headers=sales_b).get_json()["items"]), 0)

        # Recruiter & Finance blocked from Leads
        for hdrs in (recruiter, finance):
            self.assertEqual(self.client.get("/api/v1/leads", headers=hdrs).status_code, 403)
            self.assertEqual(self.client.get("/api/v1/clients", headers=hdrs).status_code, 200)
            self.assertEqual(
                self.client.post("/api/v1/clients", json={"name": "Nope"}, headers=hdrs).status_code,
                403,
            )
            self.assertEqual(
                self.client.post(
                    f"/api/v1/agreements/{agr_id}/approve", headers=hdrs
                ).status_code,
                403,
            )

        # Recruiter receives limited view on Agreements (no fee_value / signed_document_ref)
        rec_agr = self.client.get(f"/api/v1/agreements/{agr_id}", headers=recruiter).get_json()
        self.assertNotIn("fee_value", rec_agr)
        self.assertNotIn("signed_document_ref", rec_agr)
        self.assertIn("fee_type", rec_agr)

        # Finance receives full view on Agreements (read-only)
        fin_agr = self.client.get(f"/api/v1/agreements/{agr_id}", headers=finance).get_json()
        self.assertEqual(fin_agr["fee_value"], 500.0)


if __name__ == "__main__":
    unittest.main()
