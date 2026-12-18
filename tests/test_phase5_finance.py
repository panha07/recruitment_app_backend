"""Phase 5 Guarantees, Replacements, Finance, Expenses, and Staff Commissions tests."""

import unittest

from recrument_management_app import create_app
from recrument_management_app.extensions import db
from recrument_management_app.models.foundation import Role, User
from recrument_management_app.seed import seed_defaults


class Phase5FinanceTestCase(unittest.TestCase):
    """Test suite for Phase 5 Guarantees & Finance APIs."""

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

    def tearDown(self) -> None:
        with self.app.app_context():
            db.session.remove()
            db.drop_all()

    def _headers(self, email: str, password: str) -> dict[str, str]:
        res = self.client.post("/api/v1/auth/login", json={"email": email, "password": password})
        self.assertEqual(res.status_code, 200)
        return {"Authorization": f"Bearer {res.get_json()['access_token']}"}

    def _create_placed_candidate(
        self,
        sales,
        manager,
        recruiter,
        email: str,
        salary: float = 1500.0,
        job_id: int | None = None,
        replaces_placement_id: int | None = None,
    ) -> dict:
        if job_id is None:
            cli = self.client.post(
                "/api/v1/clients", json={"name": f"Client {email}", "status": "active"}, headers=sales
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
                json={"client_id": cli["id"], "agreement_id": agr["id"], "title": "Senior Dev"},
                headers=sales,
            ).get_json()
            self.client.post(f"/api/v1/jobs/{job['id']}/submit", headers=sales)
            self.client.post(f"/api/v1/jobs/{job['id']}/approve", headers=manager)
            job_id = job["id"]

        # Ensure recruiter is assigned to the job
        self.client.post(
            f"/api/v1/jobs/{job_id}/assignments",
            json={"user_id": self.recruiter_a_id},
            headers=manager,
        )

        cand = self.client.post(
            "/api/v1/candidates",
            json={"full_name": f"Cand {email}", "email": email},
            headers=recruiter,
        ).get_json()
        app_rec = self.client.post(
            "/api/v1/applications",
            json={"job_id": job_id, "candidate_id": cand["id"]},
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
            json={
                "application_id": app_rec["id"],
                "offered_salary": salary,
                "proposed_joining_date": "2026-12-10",
            },
            headers=recruiter,
        ).get_json()
        self.client.post(f"/api/v1/offers/{offer['id']}/approve", headers=manager)
        self.client.post(f"/api/v1/offers/{offer['id']}/send", headers=recruiter)
        self.client.post(
            f"/api/v1/offers/{offer['id']}/respond",
            json={"response": "accept"},
            headers=recruiter,
        )
        payload = {"application_id": app_rec["id"], "joining_evidence": "Signed joining form"}
        if replaces_placement_id is not None:
            payload["replaces_placement_id"] = replaces_placement_id
        plc_res = self.client.post("/api/v1/placements", json=payload, headers=recruiter)
        self.assertEqual(plc_res.status_code, 201, plc_res.get_json())
        return plc_res.get_json()

    def test_invoice_payments_overdue_and_commission_lifecycle(self) -> None:
        sales = self._headers("sales@agency.local", "Sales123!")
        manager = self._headers("manager@agency.local", "Manager123!")
        rec_a = self._headers("recruiter.a@agency.local", "Recruiter123!")
        rec_b = self._headers("recruiter.b@agency.local", "Recruiter123!")
        finance = self._headers("finance@agency.local", "Finance123!")

        plc = self._create_placed_candidate(sales, manager, rec_a, "p1@example.com", salary=1500.0)

        # Auto-created guarantee & draft invoice
        guarantees = self.client.get("/api/v1/guarantees", headers=rec_a).get_json()["items"]
        self.assertEqual(len(guarantees), 1)
        self.assertEqual(guarantees[0]["status"], "active")

        invoices = self.client.get("/api/v1/invoices", headers=finance).get_json()["items"]
        self.assertEqual(len(invoices), 1)
        inv = invoices[0]
        self.assertEqual(inv["status"], "draft")
        self.assertEqual(inv["total_amount"], 1500.0)

        # Idempotent from-placement returns the same invoice
        idem_inv = self.client.post(
            f"/api/v1/invoices/from-placement/{plc['id']}", headers=finance
        )
        self.assertEqual(idem_inv.status_code, 200)
        self.assertEqual(idem_inv.get_json()["id"], inv["id"])

        # Recruiter cannot approve invoice
        self.assertEqual(
            self.client.post(f"/api/v1/invoices/{inv['id']}/approve", headers=rec_a).status_code,
            403,
        )

        # Finance approves with past due date -> derived is_overdue == True
        approved_inv = self.client.post(
            f"/api/v1/invoices/{inv['id']}/approve",
            json={"issue_date": "2026-01-01", "due_date": "2026-01-15"},
            headers=finance,
        )
        self.assertEqual(approved_inv.status_code, 200)
        self.assertEqual(approved_inv.get_json()["status"], "issued")
        self.assertTrue(approved_inv.get_json()["is_overdue"])
        self.assertEqual(
            len(self.client.get("/api/v1/invoices?overdue=true", headers=finance).get_json()["items"]),
            1,
        )

        # Partial payment of $500; overpayment rejected
        self.assertEqual(
            self.client.post(
                f"/api/v1/invoices/{inv['id']}/payments",
                json={"amount": 2000.0},
                headers=finance,
            ).status_code,
            400,
        )
        p1 = self.client.post(
            f"/api/v1/invoices/{inv['id']}/payments",
            json={"amount": 500.0, "method": "bank_transfer", "reference": "TXN-1"},
            headers=finance,
        )
        self.assertEqual(p1.status_code, 201)
        self.assertEqual(p1.get_json()["invoice"]["status"], "partially_paid")
        self.assertEqual(p1.get_json()["invoice"]["remaining_balance"], 1000.0)

        # Commission rule (10%, trigger=paid) & evaluation ($150)
        rule = self.client.post(
            "/api/v1/commission-rules",
            json={"name": "Recruiter 10% Paid", "rate_pct": 10.0, "trigger_event": "paid"},
            headers=finance,
        )
        self.assertEqual(rule.status_code, 201)
        comm_res = self.client.post(
            "/api/v1/commissions/evaluate",
            json={"placement_id": plc["id"], "rule_id": rule.get_json()["id"]},
            headers=finance,
        )
        self.assertEqual(comm_res.status_code, 201)
        comm = comm_res.get_json()
        self.assertEqual(comm["amount"], 150.0)
        self.assertEqual(comm["status"], "pending")

        # Duplicate evaluation rejected
        self.assertEqual(
            self.client.post(
                "/api/v1/commissions/evaluate",
                json={"placement_id": plc["id"]},
                headers=finance,
            ).status_code,
            409,
        )

        # Finance cannot approve commission; Manager approves -> Finance cannot mark-payable until invoice paid
        self.assertEqual(
            self.client.post(
                f"/api/v1/commissions/{comm['id']}/approve", headers=finance
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/commissions/{comm['id']}/approve", headers=manager
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/commissions/{comm['id']}/mark-payable", headers=finance
            ).status_code,
            400,
        )

        # Collect remaining $1,000 -> invoice paid -> commission payable -> paid
        p2 = self.client.post(
            f"/api/v1/invoices/{inv['id']}/payments",
            json={"amount": 1000.0, "reference": "TXN-2"},
            headers=finance,
        )
        self.assertEqual(p2.status_code, 201)
        self.assertEqual(p2.get_json()["invoice"]["status"], "paid")
        self.assertFalse(p2.get_json()["invoice"]["is_overdue"])

        # Payment receipts list endpoint enriched with client & candidate
        receipts_res = self.client.get("/api/v1/payments", headers=finance)
        self.assertEqual(receipts_res.status_code, 200)
        receipts = receipts_res.get_json()["items"]
        self.assertEqual(len(receipts), 2)
        self.assertEqual(receipts[0]["client_id"], plc["client_id"])
        self.assertEqual(receipts[0]["candidate_id"], plc["candidate_id"])
        self.assertTrue(bool(receipts[0]["client_name"]))
        self.assertTrue(bool(receipts[0]["candidate_name"]))

        # Placement-generated invoice also carries candidate_id & candidate_name
        inv_list = self.client.get("/api/v1/invoices", headers=finance).get_json()["items"]
        self.assertEqual(inv_list[0]["candidate_id"], plc["candidate_id"])
        self.assertTrue(bool(inv_list[0]["candidate_name"]))

        self.assertEqual(
            self.client.post(
                f"/api/v1/commissions/{comm['id']}/mark-payable", headers=finance
            ).status_code,
            200,
        )
        paid_comm = self.client.post(
            f"/api/v1/commissions/{comm['id']}/pay", headers=finance
        )
        self.assertEqual(paid_comm.status_code, 200)
        self.assertEqual(paid_comm.get_json()["status"], "paid")

        # Own scope: Recruiter A sees 1 commission, Recruiter B sees 0
        self.assertEqual(
            len(self.client.get("/api/v1/commissions", headers=rec_a).get_json()["items"]), 1
        )
        self.assertEqual(
            len(self.client.get("/api/v1/commissions", headers=rec_b).get_json()["items"]), 0
        )

    def test_guarantee_replacement_credit_note_void_and_expenses(self) -> None:
        sales = self._headers("sales@agency.local", "Sales123!")
        manager = self._headers("manager@agency.local", "Manager123!")
        rec_a = self._headers("recruiter.a@agency.local", "Recruiter123!")
        finance = self._headers("finance@agency.local", "Finance123!")

        # 1) Replacement flow: claim -> approve creates replacement job -> replacement placement resolves without duplicate invoice
        plc1 = self._create_placed_candidate(sales, manager, rec_a, "rep1@example.com", salary=1500.0)
        g1 = self.client.get("/api/v1/guarantees", headers=rec_a).get_json()["items"][0]

        claim_res = self.client.post(
            f"/api/v1/guarantees/{g1['id']}/claims",
            json={"claim_type": "replacement", "reason": "Resigned in week 3"},
            headers=rec_a,
        )
        self.assertEqual(claim_res.status_code, 201)
        claim1_id = claim_res.get_json()["id"]

        # Recruiter cannot resolve claim
        self.assertEqual(
            self.client.post(
                f"/api/v1/guarantee-claims/{claim1_id}/resolve",
                json={"decision": "approve"},
                headers=rec_a,
            ).status_code,
            403,
        )

        resolved_rep = self.client.post(
            f"/api/v1/guarantee-claims/{claim1_id}/resolve",
            json={"decision": "approve", "resolution_notes": "Approved replacement search"},
            headers=manager,
        )
        self.assertEqual(resolved_rep.status_code, 200)
        rep_job_id = resolved_rep.get_json()["replacement_job_id"]
        self.assertIsNotNone(rep_job_id)

        inv_count_before = len(self.client.get("/api/v1/invoices", headers=finance).get_json()["items"])
        plc_rep = self._create_placed_candidate(
            sales,
            manager,
            rec_a,
            "rep2@example.com",
            salary=1500.0,
            job_id=rep_job_id,
            replaces_placement_id=plc1["id"],
        )
        # No duplicate fee invoice created for replacement placement
        inv_count_after = len(self.client.get("/api/v1/invoices", headers=finance).get_json()["items"])
        self.assertEqual(inv_count_before, inv_count_after)

        claims = self.client.get("/api/v1/guarantee-claims", headers=manager).get_json()["items"]
        claim1_after = next(c for c in claims if c["id"] == claim1_id)
        self.assertEqual(claim1_after["status"], "resolved")
        self.assertEqual(claim1_after["replacement_placement_id"], plc_rep["id"])

        # 2) Credit note claim + manual invoice idempotency + duplicate billing guard + void + expenses
        plc2 = self._create_placed_candidate(sales, manager, rec_a, "cred@example.com", salary=1000.0)
        g2 = next(
            g
            for g in self.client.get("/api/v1/guarantees", headers=manager).get_json()["items"]
            if g["placement_id"] == plc2["id"]
        )
        inv2 = next(
            i
            for i in self.client.get("/api/v1/invoices", headers=finance).get_json()["items"]
            if i["client_id"] == plc2["client_id"]
        )
        self.client.post(f"/api/v1/invoices/{inv2['id']}/approve", headers=finance)

        # Duplicate billing of plc2 blocked
        self.assertEqual(
            self.client.post(
                "/api/v1/invoices",
                json={
                    "client_id": plc2["client_id"],
                    "agreement_id": inv2["agreement_id"],
                    "items": [{"placement_id": plc2["id"], "description": "Dup", "amount": 1000}],
                },
                headers=finance,
            ).status_code,
            409,
        )

        # Submit & resolve credit claim
        c_claim = self.client.post(
            f"/api/v1/guarantees/{g2['id']}/claims",
            json={"claim_type": "credit", "reason": "Early departure credit"},
            headers=rec_a,
        ).get_json()
        res_credit = self.client.post(
            f"/api/v1/guarantee-claims/{c_claim['id']}/resolve",
            json={"decision": "approve", "credit_amount": 400.0},
            headers=finance,
        )
        self.assertEqual(res_credit.status_code, 200)
        self.assertEqual(res_credit.get_json()["status"], "resolved")
        self.assertIsNotNone(res_credit.get_json()["credit_note_id"])

        inv2_after = self.client.get(f"/api/v1/invoices/{inv2['id']}", headers=finance).get_json()
        self.assertEqual(inv2_after["credited_amount"], 400.0)
        self.assertEqual(inv2_after["remaining_balance"], 600.0)

        # Manual retainer invoice idempotency + voiding
        m1 = self.client.post(
            "/api/v1/invoices",
            json={
                "client_id": plc2["client_id"],
                "agreement_id": inv2["agreement_id"],
                "idempotency_key": "retainer-2026-01",
                "items": [{"description": "Retainer", "amount": 500}],
            },
            headers=finance,
        )
        self.assertEqual(m1.status_code, 201)
        m2 = self.client.post(
            "/api/v1/invoices",
            json={
                "client_id": plc2["client_id"],
                "agreement_id": inv2["agreement_id"],
                "idempotency_key": "retainer-2026-01",
                "items": [{"description": "Retainer", "amount": 500}],
            },
            headers=finance,
        )
        self.assertEqual(m2.status_code, 200)
        self.assertEqual(m1.get_json()["id"], m2.get_json()["id"])

        void_res = self.client.post(
            f"/api/v1/invoices/{m1.get_json()['id']}/void",
            json={"reason": "Cancelled retainer"},
            headers=finance,
        )
        self.assertEqual(void_res.status_code, 200)
        self.assertEqual(void_res.get_json()["status"], "void")

        # Expenses (with optional client & candidate links)
        exp_res = self.client.post(
            "/api/v1/expenses",
            json={
                "category": "job_board",
                "amount": 95.5,
                "client_id": plc2["client_id"],
                "candidate_id": plc2["candidate_id"],
                "description": "LinkedIn slot",
            },
            headers=finance,
        )
        self.assertEqual(exp_res.status_code, 201, exp_res.get_json())
        self.assertEqual(exp_res.get_json()["client_id"], plc2["client_id"])
        self.assertEqual(exp_res.get_json()["candidate_id"], plc2["candidate_id"])
        exp_list = self.client.get("/api/v1/expenses", headers=finance).get_json()["items"]
        self.assertEqual(len(exp_list), 1)
        self.assertTrue(bool(exp_list[0]["client_name"]))
        self.assertTrue(bool(exp_list[0]["candidate_name"]))

        # Credit notes list enriched with client & candidate
        cn_list = self.client.get("/api/v1/credit-notes", headers=finance).get_json()["items"]
        self.assertEqual(len(cn_list), 1)
        self.assertEqual(cn_list[0]["client_id"], plc2["client_id"])
        self.assertEqual(cn_list[0]["candidate_id"], plc2["candidate_id"])
        self.assertTrue(bool(cn_list[0]["client_name"]))
        self.assertTrue(bool(cn_list[0]["candidate_name"]))


if __name__ == "__main__":
    unittest.main()
