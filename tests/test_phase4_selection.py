"""Phase 4 Selection & Placement tests: Interviews, Feedback, Versioned Offers, Placements."""

import unittest

from recrument_management_app import create_app
from recrument_management_app.extensions import db
from recrument_management_app.models.foundation import Role, User
from recrument_management_app.seed import seed_defaults


class Phase4SelectionTestCase(unittest.TestCase):
    """Test suite for Phase 4 Selection & Placement APIs."""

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
                ("manager@agency.local", "Manager123!", "Manager A", roles["manager"].id),
                ("sales@agency.local", "Sales123!", "Sales A", roles["sales"].id),
                ("recruiter@agency.local", "Recruiter123!", "Recruiter A", roles["recruiter"].id),
                ("finance@agency.local", "Finance123!", "Finance A", roles["finance"].id),
            ]
            created = {}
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

    def _setup_submitted_applications(self, sales, manager, recruiter, headcount=1):
        cli = self.client.post(
            "/api/v1/clients", json={"name": "ABC Co", "status": "active"}, headers=sales
        ).get_json()
        agr = self.client.post(
            "/api/v1/agreements",
            json={
                "client_id": cli["id"],
                "start_date": "2026-12-01",
                "expiry_date": "2027-12-01",
                "fee_type": "monthly_pct",
                "fee_value": 100.0,
                "guarantee_days": 90,
            },
            headers=sales,
        ).get_json()
        self.client.post(f"/api/v1/agreements/{agr['id']}/submit", headers=sales)
        self.client.post(f"/api/v1/agreements/{agr['id']}/approve", headers=manager)

        job = self.client.post(
            "/api/v1/jobs",
            json={
                "client_id": cli["id"],
                "agreement_id": agr["id"],
                "title": "Senior Developer",
                "headcount": headcount,
            },
            headers=sales,
        ).get_json()
        self.client.post(f"/api/v1/jobs/{job['id']}/submit", headers=sales)
        self.client.post(f"/api/v1/jobs/{job['id']}/approve", headers=manager)
        self.client.post(
            f"/api/v1/jobs/{job['id']}/assignments",
            json={"user_id": self.recruiter_id},
            headers=manager,
        )

        app_ids = []
        for idx in (1, 2):
            cand = self.client.post(
                "/api/v1/candidates",
                json={"full_name": f"Candidate {idx}", "email": f"cand{idx}@example.com"},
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
            app_ids.append(app_rec["id"])

        return job["id"], app_ids[0], app_ids[1]

    def test_interviews_offers_and_placement_full_lifecycle(self) -> None:
        sales = self._headers("sales@agency.local", "Sales123!")
        manager = self._headers("manager@agency.local", "Manager123!")
        recruiter = self._headers("recruiter@agency.local", "Recruiter123!")
        finance = self._headers("finance@agency.local", "Finance123!")

        job_id, app1_id, app2_id = self._setup_submitted_applications(
            sales, manager, recruiter, headcount=1
        )

        # Schedule interview on submitted app1 -> transitions app1 to 'interviewing'
        iv_res = self.client.post(
            "/api/v1/interviews",
            json={
                "application_id": app1_id,
                "round_name": "technical",
                "interview_type": "online",
                "scheduled_at": "2026-12-15T10:00:00+00:00",
                "interviewer_names": ["CTO"],
            },
            headers=recruiter,
        )
        self.assertEqual(iv_res.status_code, 201)
        iv_id = iv_res.get_json()["id"]
        self.assertEqual(
            self.client.get(f"/api/v1/applications/{app1_id}", headers=recruiter).get_json()["stage"],
            "interviewing",
        )

        # Reschedule & submit scorecard feedback
        resched = self.client.patch(
            f"/api/v1/interviews/{iv_id}",
            json={"scheduled_at": "2026-12-16T14:00:00+00:00"},
            headers=recruiter,
        )
        self.assertEqual(resched.status_code, 200)
        self.assertEqual(resched.get_json()["status"], "rescheduled")

        fb_res = self.client.post(
            f"/api/v1/interviews/{iv_id}/feedback",
            json={"score": 9.0, "recommendation": "pass", "comments": "Excellent"},
            headers=recruiter,
        )
        self.assertEqual(fb_res.status_code, 201)
        self.assertEqual(fb_res.get_json()["status"], "completed")
        self.assertEqual(fb_res.get_json()["result"], "passed")

        # Create Offer v1 (draft) -> cannot send before approval -> Recruiter cannot approve
        o1_res = self.client.post(
            "/api/v1/offers",
            json={
                "application_id": app1_id,
                "offered_salary": 1400,
                "proposed_joining_date": "2027-01-15",
            },
            headers=recruiter,
        )
        self.assertEqual(o1_res.status_code, 201)
        o1_id = o1_res.get_json()["id"]

        self.assertEqual(
            self.client.post(f"/api/v1/offers/{o1_id}/send", headers=recruiter).status_code, 400
        )
        self.assertEqual(
            self.client.post(f"/api/v1/offers/{o1_id}/approve", headers=recruiter).status_code, 403
        )

        # Manager approves v1, Recruiter sends v1, candidate negotiates -> create v2 -> approve & send & accept
        self.assertEqual(
            self.client.post(f"/api/v1/offers/{o1_id}/approve", headers=manager).status_code, 200
        )
        self.assertEqual(
            self.client.post(f"/api/v1/offers/{o1_id}/send", headers=recruiter).status_code, 200
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/offers/{o1_id}/respond",
                json={"response": "negotiate"},
                headers=recruiter,
            ).status_code,
            200,
        )

        o2_res = self.client.post(
            "/api/v1/offers",
            json={
                "application_id": app1_id,
                "offered_salary": 1500,
                "proposed_joining_date": "2027-01-15",
            },
            headers=recruiter,
        )
        self.assertEqual(o2_res.status_code, 201)
        o2_id = o2_res.get_json()["id"]
        self.assertEqual(o2_res.get_json()["version"], 2)
        self.assertFalse(
            self.client.get(f"/api/v1/offers/{o1_id}", headers=recruiter).get_json()["is_current"]
        )

        self.assertEqual(
            self.client.post(f"/api/v1/offers/{o2_id}/approve", headers=manager).status_code, 200
        )
        self.assertEqual(
            self.client.post(f"/api/v1/offers/{o2_id}/send", headers=recruiter).status_code, 200
        )
        accept_res = self.client.post(
            f"/api/v1/offers/{o2_id}/respond",
            json={"response": "accept", "evidence_doc_key": "offers/signed_v2.pdf"},
            headers=recruiter,
        )
        self.assertEqual(accept_res.status_code, 200)
        self.assertEqual(accept_res.get_json()["status"], "accepted")
        self.assertEqual(
            self.client.get(f"/api/v1/applications/{app1_id}", headers=recruiter).get_json()["stage"],
            "accepted",
        )

        # Cannot create another offer or accept v1 after v2 accepted
        self.assertEqual(
            self.client.post(
                "/api/v1/offers",
                json={"application_id": app1_id, "offered_salary": 1600},
                headers=recruiter,
            ).status_code,
            409,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/offers/{o1_id}/respond",
                json={"response": "accept"},
                headers=recruiter,
            ).status_code,
            409,
        )

        # Sales receives limited offer view (no offered_salary)
        sales_offer = self.client.get(f"/api/v1/offers/{o2_id}", headers=sales).get_json()
        self.assertNotIn("offered_salary", sales_offer)

        # Confirm Placement (missing evidence -> 400; valid -> 201)
        self.assertEqual(
            self.client.post(
                "/api/v1/placements",
                json={"application_id": app1_id, "joining_evidence": ""},
                headers=recruiter,
            ).status_code,
            400,
        )
        plc_res = self.client.post(
            "/api/v1/placements",
            json={
                "application_id": app1_id,
                "joining_evidence": "Signed onboarding confirmation from client HR",
            },
            headers=recruiter,
        )
        self.assertEqual(plc_res.status_code, 201)
        plc = plc_res.get_json()
        self.assertTrue(plc["placement_code"].startswith("PLC-"))
        self.assertEqual(plc["agreed_salary"], 1500.0)
        self.assertEqual(plc["calculated_fee"], 1500.0)
        self.assertEqual(plc["guarantee_days"], 90)
        self.assertEqual(plc["status"], "joined")

        # Duplicate placement prevented (application stage is now 'placed' -> 400 or 409)
        self.assertIn(
            self.client.post(
                "/api/v1/placements",
                json={"application_id": app1_id, "joining_evidence": "Dup"},
                headers=recruiter,
            ).status_code,
            (400, 409),
        )

        # Job headcount is now filled
        job_after = self.client.get(f"/api/v1/jobs/{job_id}", headers=recruiter).get_json()
        self.assertEqual(job_after["filled_count"], 1)
        self.assertEqual(job_after["status"], "filled")

        # Second candidate cannot be placed on filled headcount=1 job
        o_app2 = self.client.post(
            "/api/v1/offers",
            json={"application_id": app2_id, "offered_salary": 1500, "proposed_joining_date": "2027-01-20"},
            headers=recruiter,
        ).get_json()
        self.client.post(f"/api/v1/offers/{o_app2['id']}/approve", headers=manager)
        self.client.post(f"/api/v1/offers/{o_app2['id']}/send", headers=recruiter)
        self.client.post(
            f"/api/v1/offers/{o_app2['id']}/respond",
            json={"response": "accept"},
            headers=recruiter,
        )
        self.assertEqual(
            self.client.post(
                "/api/v1/placements",
                json={"application_id": app2_id, "joining_evidence": "Overfill"},
                headers=recruiter,
            ).status_code,
            400,
        )

        # Finance can view placements but cannot mutate placements or view interviews/offers
        self.assertEqual(self.client.get("/api/v1/placements", headers=finance).status_code, 200)
        self.assertEqual(
            self.client.patch(
                f"/api/v1/placements/{plc['id']}", json={"status": "completed"}, headers=finance
            ).status_code,
            403,
        )
        self.assertEqual(self.client.get("/api/v1/interviews", headers=finance).status_code, 403)
        self.assertEqual(self.client.get("/api/v1/offers", headers=finance).status_code, 403)

    def test_offer_decline_and_no_show_flows(self) -> None:
        sales = self._headers("sales@agency.local", "Sales123!")
        manager = self._headers("manager@agency.local", "Manager123!")
        recruiter = self._headers("recruiter@agency.local", "Recruiter123!")

        _, app1_id, app2_id = self._setup_submitted_applications(sales, manager, recruiter, headcount=2)

        # App 1: offer declined -> requires reason, transitions app to offer_declined
        o1 = self.client.post(
            "/api/v1/offers",
            json={"application_id": app1_id, "offered_salary": 1200},
            headers=recruiter,
        ).get_json()
        self.client.post(f"/api/v1/offers/{o1['id']}/approve", headers=manager)
        self.client.post(f"/api/v1/offers/{o1['id']}/send", headers=recruiter)

        self.assertEqual(
            self.client.post(
                f"/api/v1/offers/{o1['id']}/respond",
                json={"response": "decline"},
                headers=recruiter,
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/offers/{o1['id']}/respond",
                json={"response": "decline", "decline_reason": "Accepted counter-offer"},
                headers=recruiter,
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.get(f"/api/v1/applications/{app1_id}", headers=recruiter).get_json()["stage"],
            "offer_declined",
        )

        # App 2: offer accepted -> candidate fails to join -> no_show
        o2 = self.client.post(
            "/api/v1/offers",
            json={"application_id": app2_id, "offered_salary": 1300},
            headers=recruiter,
        ).get_json()
        self.client.post(f"/api/v1/offers/{o2['id']}/approve", headers=manager)
        self.client.post(f"/api/v1/offers/{o2['id']}/send", headers=recruiter)
        self.client.post(
            f"/api/v1/offers/{o2['id']}/respond",
            json={"response": "accept"},
            headers=recruiter,
        )
        ns = self.client.post(
            f"/api/v1/applications/{app2_id}/transition",
            json={"stage": "no_show", "reason": "Did not report on joining date"},
            headers=recruiter,
        )
        self.assertEqual(ns.status_code, 200)
        self.assertEqual(ns.get_json()["stage"], "no_show")


if __name__ == "__main__":
    unittest.main()
