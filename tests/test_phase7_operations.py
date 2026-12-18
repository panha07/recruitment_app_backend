"""Phase 7 Operations & Analytics tests: Events, Auto-Tasks, Notifications, Scheduled Checks, KPIs."""

from datetime import date, datetime, timedelta, timezone
import unittest
from urllib.parse import urlencode

from recrument_management_app import create_app
from recrument_management_app.extensions import db
from recrument_management_app.models.foundation import Role, User
from recrument_management_app.seed import seed_defaults


class Phase7OperationsTestCase(unittest.TestCase):
    """Test suite for Phase 7 Domain Events, Tasks, Notifications, and Dashboard KPIs."""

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
                ("recruiter.a@agency.local", "Recruiter123!", "Recruiter A", roles["recruiter"].id),
                ("recruiter.b@agency.local", "Recruiter123!", "Recruiter B", roles["recruiter"].id),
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
            self.recruiter_a_id = created["recruiter.a@agency.local"].id
            self.recruiter_b_id = created["recruiter.b@agency.local"].id

    def tearDown(self) -> None:
        with self.app.app_context():
            db.session.remove()
            db.drop_all()

    def _headers(self, email: str, password: str) -> dict[str, str]:
        res = self.client.post("/api/v1/auth/login", json={"email": email, "password": password})
        self.assertEqual(res.status_code, 200)
        return {"Authorization": f"Bearer {res.get_json()['access_token']}"}

    def test_end_to_end_events_tasks_notifications_and_dashboard_kpis(self) -> None:
        admin = self._headers("admin@agency.local", "Admin123!")
        sales = self._headers("sales@agency.local", "Sales123!")
        manager = self._headers("manager@agency.local", "Manager123!")
        rec_a = self._headers("recruiter.a@agency.local", "Recruiter123!")
        rec_b = self._headers("recruiter.b@agency.local", "Recruiter123!")
        finance = self._headers("finance@agency.local", "Finance123!")

        # 1. Lead -> Convert -> Agreement (expiring in 10 days) -> Job -> Application -> Placement -> Payment
        lead = self.client.post(
            "/api/v1/leads",
            json={"company_name": "Kinetics Co", "contact_name": "Dara", "email": "dara@kinetics.com"},
            headers=sales,
        ).get_json()
        cli = self.client.post(f"/api/v1/leads/{lead['id']}/convert", headers=sales).get_json()["client"]

        soon_expiry = (date.today() + timedelta(days=10)).isoformat()
        agr = self.client.post(
            "/api/v1/agreements",
            json={
                "client_id": cli["id"],
                "start_date": "2026-01-01",
                "expiry_date": soon_expiry,
                "fee_type": "monthly_pct",
                "fee_value": 100.0,
            },
            headers=sales,
        ).get_json()
        self.client.post(f"/api/v1/agreements/{agr['id']}/submit", headers=sales)
        self.client.post(f"/api/v1/agreements/{agr['id']}/approve", headers=manager)

        job = self.client.post(
            "/api/v1/jobs",
            json={"client_id": cli["id"], "agreement_id": agr["id"], "title": "Tech Lead", "headcount": 2},
            headers=sales,
        ).get_json()
        self.client.post(
            f"/api/v1/jobs/{job['id']}/assignments",
            json={"user_id": self.recruiter_a_id},
            headers=manager,
        )
        self.client.post(f"/api/v1/jobs/{job['id']}/submit", headers=sales)
        self.client.post(f"/api/v1/jobs/{job['id']}/approve", headers=manager)

        cand = self.client.post(
            "/api/v1/candidates",
            json={"full_name": "Placed Star", "email": "star@example.com"},
            headers=rec_a,
        ).get_json()
        app_rec = self.client.post(
            "/api/v1/applications",
            json={"job_id": job["id"], "candidate_id": cand["id"]},
            headers=rec_a,
        ).get_json()
        for stg in ("screening", "shortlisted", "submitted"):
            self.client.post(
                f"/api/v1/applications/{app_rec['id']}/transition",
                json={"stage": stg},
                headers=rec_a,
            )
        iv = self.client.post(
            "/api/v1/interviews",
            json={"application_id": app_rec["id"], "scheduled_at": "2026-12-10T09:00:00+00:00"},
            headers=rec_a,
        ).get_json()
        self.client.post(
            f"/api/v1/interviews/{iv['id']}/feedback",
            json={"recommendation": "pass"},
            headers=rec_a,
        )
        offer = self.client.post(
            "/api/v1/offers",
            json={"application_id": app_rec["id"], "offered_salary": 2000, "proposed_joining_date": "2026-12-15"},
            headers=rec_a,
        ).get_json()
        self.client.post(f"/api/v1/offers/{offer['id']}/approve", headers=manager)
        self.client.post(f"/api/v1/offers/{offer['id']}/send", headers=rec_a)
        self.client.post(
            f"/api/v1/offers/{offer['id']}/respond",
            json={"response": "accept"},
            headers=rec_a,
        )
        plc = self.client.post(
            "/api/v1/placements",
            json={"application_id": app_rec["id"], "joining_evidence": "Signed contract"},
            headers=rec_a,
        ).get_json()

        # Approve invoice with past due date (overdue!) -> run scheduled checks twice (idempotent)
        inv = self.client.get("/api/v1/invoices", headers=finance).get_json()["items"][0]
        self.client.post(
            f"/api/v1/invoices/{inv['id']}/approve",
            json={"issue_date": "2026-01-01", "due_date": "2026-01-15"},
            headers=finance,
        )

        # Recruiter cannot run scheduled checks
        self.assertEqual(
            self.client.post("/api/v1/operations/run-scheduled-checks", headers=rec_a).status_code,
            403,
        )
        chk1 = self.client.post("/api/v1/operations/run-scheduled-checks", headers=manager)
        self.assertEqual(chk1.status_code, 200)
        self.assertEqual(chk1.get_json()["overdue_invoices_triggered"], 1)
        self.assertEqual(chk1.get_json()["expiring_agreements_triggered"], 1)

        # Running again is idempotent (0 new events)
        chk2 = self.client.post("/api/v1/operations/run-scheduled-checks", headers=manager).get_json()
        self.assertEqual(chk2["overdue_invoices_triggered"], 0)
        self.assertEqual(chk2["expiring_agreements_triggered"], 0)

        # Partial payment + commission + expense for dashboard KPIs
        self.client.post(
            f"/api/v1/invoices/{inv['id']}/payments",
            json={"amount": 1200.0},
            headers=finance,
        )
        self.client.post(
            "/api/v1/commissions/evaluate",
            json={"placement_id": plc["id"], "rate_pct": 10.0},
            headers=finance,
        )
        self.client.post(
            "/api/v1/expenses",
            json={"category": "ads", "amount": 100.0},
            headers=finance,
        )

        # Verify Domain Events recorded
        events = self.client.get("/api/v1/events", headers=admin).get_json()["items"]
        event_names = {e["event_name"] for e in events}
        for expected in (
            "LeadAssigned",
            "LeadConverted",
            "JobApproved",
            "ApplicationCreated",
            "CandidateShortlisted",
            "InterviewScheduled",
            "InterviewCompleted",
            "OfferSent",
            "OfferAccepted",
            "PlacementConfirmed",
            "InvoiceOverdue",
            "AgreementExpiring",
        ):
            self.assertIn(expected, event_names)

        # Verify automated tasks & notifications for Recruiter A
        rec_tasks = self.client.get("/api/v1/tasks", headers=rec_a).get_json()["items"]
        task_titles = {t["title"] for t in rec_tasks}
        self.assertIn("Screen candidate", task_titles)
        self.assertIn("Confirm candidate joining", task_titles)

        notifs = self.client.get("/api/v1/notifications?unread_only=true", headers=rec_a).get_json()["items"]
        self.assertTrue(len(notifs) >= 1)
        first_notif_id = notifs[0]["id"]
        # Recruiter B cannot mark Recruiter A's notification read
        self.assertEqual(
            self.client.post(
                f"/api/v1/notifications/{first_notif_id}/read", headers=rec_b
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/notifications/{first_notif_id}/read", headers=rec_a
            ).status_code,
            200,
        )

        # Dashboard KPIs (Manager all-scope vs Recruiter B own-scope)
        dash = self.client.get("/api/v1/dashboard/kpis", headers=manager).get_json()
        self.assertEqual(dash["scope"], "all")
        self.assertEqual(dash["kpis"]["active_clients"], 1)
        self.assertEqual(dash["kpis"]["open_vacancies"], 1)  # headcount=2, filled=1 -> partially_filled
        self.assertEqual(dash["kpis"]["successful_placements"], 1)
        self.assertEqual(dash["kpis"]["active_guarantees"], 1)
        self.assertEqual(dash["kpis"]["billed_revenue"], 2000.0)
        self.assertEqual(dash["kpis"]["collected_revenue"], 1200.0)
        self.assertEqual(dash["kpis"]["outstanding_payments"], 800.0)
        self.assertEqual(dash["kpis"]["total_commissions"], 200.0)
        self.assertEqual(dash["kpis"]["total_expenses"], 100.0)
        self.assertEqual(dash["funnel"]["placed"], 1)
        self.assertEqual(dash["conversion_rates"]["submission_to_interview_pct"], 100.0)
        self.assertEqual(dash["conversion_rates"]["offer_acceptance_pct"], 100.0)
        self.assertTrue(len(dash["monthly_revenue"]) >= 1)

        # Recruiter B has 0 placements in own-scope dashboard
        dash_b = self.client.get("/api/v1/dashboard/kpis", headers=rec_b).get_json()
        self.assertEqual(dash_b["scope"], "own")
        self.assertEqual(dash_b["kpis"]["successful_placements"], 0)

        # Date-range filtering (Today, Month, Year, and out-of-range past window)
        today_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
        today_end = today_start + timedelta(days=1)
        today_qs = urlencode(
            {"date_from": today_start.isoformat(), "date_to": today_end.isoformat()}
        )
        today_res = self.client.get(f"/api/v1/dashboard/kpis?{today_qs}", headers=manager)
        self.assertEqual(today_res.status_code, 200)
        dash_today = today_res.get_json()
        self.assertEqual(dash_today["kpis"]["total_expenses"], 100.0)
        self.assertEqual(dash_today["kpis"]["total_commissions"], 200.0)

        dec_qs = urlencode(
            {
                "date_from": "2026-12-01T00:00:00+00:00",
                "date_to": "2026-12-31T23:59:59+00:00",
            }
        )
        dec_res = self.client.get(f"/api/v1/dashboard/kpis?{dec_qs}", headers=manager)
        self.assertEqual(dec_res.status_code, 200)
        dash_dec = dec_res.get_json()
        self.assertEqual(dash_dec["kpis"]["successful_placements"], 1)
        self.assertEqual(dash_dec["kpis"]["billed_revenue"], 0.0)

        year_qs = urlencode(
            {
                "date_from": "2026-01-01T00:00:00+00:00",
                "date_to": "2026-12-31T23:59:59+00:00",
            }
        )
        year_res = self.client.get(f"/api/v1/dashboard/kpis?{year_qs}", headers=manager)
        self.assertEqual(year_res.status_code, 200)
        dash_year = year_res.get_json()
        self.assertEqual(dash_year["kpis"]["successful_placements"], 1)
        self.assertEqual(dash_year["kpis"]["billed_revenue"], 2000.0)

        past_qs = urlencode(
            {
                "date_from": "2025-01-01T00:00:00+00:00",
                "date_to": "2025-12-31T23:59:59+00:00",
            }
        )
        past_res = self.client.get(f"/api/v1/dashboard/kpis?{past_qs}", headers=manager)
        self.assertEqual(past_res.status_code, 200)
        dash_past = past_res.get_json()
        self.assertEqual(dash_past["kpis"]["successful_placements"], 0)
        self.assertEqual(dash_past["kpis"]["billed_revenue"], 0.0)
        self.assertEqual(dash_past["kpis"]["total_expenses"], 0.0)

    def test_manual_task_lifecycle_and_permissions(self) -> None:
        rec_a = self._headers("recruiter.a@agency.local", "Recruiter123!")
        rec_b = self._headers("recruiter.b@agency.local", "Recruiter123!")

        # Recruiter cannot assign task to another user
        self.assertEqual(
            self.client.post(
                "/api/v1/tasks",
                json={"title": "Delegate", "assigned_to_id": self.recruiter_b_id},
                headers=rec_a,
            ).status_code,
            403,
        )

        t_res = self.client.post(
            "/api/v1/tasks",
            json={"title": "Call reference", "priority": "high"},
            headers=rec_a,
        )
        self.assertEqual(t_res.status_code, 201)
        task_id = t_res.get_json()["id"]

        # Recruiter B cannot update Recruiter A's task
        self.assertEqual(
            self.client.patch(
                f"/api/v1/tasks/{task_id}", json={"status": "completed"}, headers=rec_b
            ).status_code,
            403,
        )

        # Transition to_do -> in_progress -> completed; completed cannot reopen
        self.assertEqual(
            self.client.patch(
                f"/api/v1/tasks/{task_id}", json={"status": "in_progress"}, headers=rec_a
            ).status_code,
            200,
        )
        done = self.client.patch(
            f"/api/v1/tasks/{task_id}", json={"status": "completed"}, headers=rec_a
        )
        self.assertEqual(done.status_code, 200)
        self.assertIsNotNone(done.get_json()["completed_at"])
        self.assertEqual(
            self.client.patch(
                f"/api/v1/tasks/{task_id}", json={"status": "to_do"}, headers=rec_a
            ).status_code,
            400,
        )


if __name__ == "__main__":
    unittest.main()
