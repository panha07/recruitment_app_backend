"""Phase 6 External Portals tests: Public Jobs, Candidate Portal, Client Portal & Strict Isolation."""

import io
import re
import unittest
from unittest.mock import patch

from recrument_management_app import create_app
from recrument_management_app.extensions import db
from recrument_management_app.models.foundation import Role, User
from recrument_management_app.seed import seed_defaults


class Phase6PortalsTestCase(unittest.TestCase):
    """Test suite for Phase 6 External Portals and Public Job Listings."""

    def setUp(self) -> None:
        self.app = create_app("testing")
        self.client = self.app.test_client()
        with self.app.app_context():
            db.create_all()
            seeded = seed_defaults()
            self.org_id = seeded["organization_id"]
            self.branch_id = seeded["branch_id"]
            self.team_id = seeded["team_id"]

            roles = {r.name: r for r in Role.query.all()}
            self.client_portal_role_id = roles["client_portal"].id

            accounts = [
                ("manager@agency.local", "Manager123!", "Manager A", roles["manager"].id),
                ("sales@agency.local", "Sales123!", "Sales A", roles["sales"].id),
                ("recruiter@agency.local", "Recruiter123!", "Recruiter A", roles["recruiter"].id),
                ("finance@agency.local", "Finance123!", "Finance A", roles["finance"].id),
            ]
            created = {}
            for email, pwd, name, role_id in accounts:
                u = User(
                    organization_id=self.org_id,
                    branch_id=self.branch_id,
                    team_id=self.team_id,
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

    def _register_candidate_with_otp(self, full_name: str, email: str, password: str, **extra):
        self.app.config["SMTP_HOST"] = "smtp.gmail.com"
        sent_emails: list[dict] = []

        def fake_send(*, to_email: str, subject: str, body_text: str, reply_to: str = ""):
            sent_emails.append({"to_email": to_email, "subject": subject, "body_text": body_text})

        with patch("recrument_management_app.services.password_reset_service.send_smtp_email", side_effect=fake_send):
            req_res = self.client.post(
                "/api/v1/auth/request-register-otp",
                json={"email": email, "full_name": full_name},
            )
        self.assertEqual(req_res.status_code, 200, req_res.get_json())
        match = re.search(r"\b(\d{6})\b", sent_emails[-1]["body_text"])
        self.assertIsNotNone(match)
        otp = match.group(1)

        return self.client.post(
            "/api/v1/portal/candidate/register",
            json={
                "full_name": full_name,
                "email": email,
                "password": password,
                "otp": otp,
                **extra,
            },
        )

    def _headers(self, email: str, password: str) -> dict[str, str]:
        res = self.client.post("/api/v1/auth/login", json={"email": email, "password": password})
        self.assertEqual(res.status_code, 200, res.get_json())
        return {"Authorization": f"Bearer {res.get_json()['access_token']}"}

    def _create_client_user(self, sales, manager, name: str, email: str):
        cli = self.client.post(
            "/api/v1/clients", json={"name": name, "status": "active"}, headers=sales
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

        with self.app.app_context():
            portal_user = User(
                organization_id=self.org_id,
                role_id=self.client_portal_role_id,
                email=email,
                full_name=f"{name} Portal User",
                portal_type="client",
                client_id=cli["id"],
                is_active=True,
            )
            portal_user.set_password("ClientPass123!")
            db.session.add(portal_user)
            db.session.commit()

        return cli["id"], agr["id"], self._headers(email, "ClientPass123!")

    def test_public_jobs_and_candidate_portal_lifecycle(self) -> None:
        sales = self._headers("sales@agency.local", "Sales123!")
        manager = self._headers("manager@agency.local", "Manager123!")
        recruiter = self._headers("recruiter@agency.local", "Recruiter123!")

        cli_id, agr_id, client_a_hdrs = self._create_client_user(
            sales, manager, "Public Co", "client.pub@example.com"
        )

        # Create 1 public open job and 1 private open job
        pub_job = self.client.post(
            "/api/v1/jobs",
            json={
                "client_id": cli_id,
                "agreement_id": agr_id,
                "title": "Public Python Engineer",
                "location": "Phnom Penh",
                "is_public": True,
            },
            headers=sales,
        ).get_json()
        priv_job = self.client.post(
            "/api/v1/jobs",
            json={
                "client_id": cli_id,
                "agreement_id": agr_id,
                "title": "Confidential Executive",
                "is_public": False,
            },
            headers=sales,
        ).get_json()
        for j in (pub_job, priv_job):
            self.client.post(f"/api/v1/jobs/{j['id']}/submit", headers=sales)
            self.client.post(f"/api/v1/jobs/{j['id']}/approve", headers=manager)
            self.client.post(
                f"/api/v1/jobs/{j['id']}/assignments",
                json={"user_id": self.recruiter_id},
                headers=manager,
            )

        # Public listing shows only public open job and hides client_id / agreement_id
        pub_list = self.client.get("/api/v1/public/jobs").get_json()["items"]
        self.assertEqual(len(pub_list), 1)
        self.assertEqual(pub_list[0]["id"], pub_job["id"])
        self.assertNotIn("client_id", pub_list[0])
        self.assertNotIn("agreement_id", pub_list[0])
        self.assertEqual(self.client.get(f"/api/v1/public/jobs/{priv_job['id']}").status_code, 404)

        # Registration requires valid OTP (missing/invalid OTP is rejected)
        self.assertEqual(
            self.client.post(
                "/api/v1/portal/candidate/register",
                json={
                    "full_name": "Sokha Dev",
                    "email": "sokha@example.com",
                    "password": "Password123!",
                    "skills": ["Python"],
                },
            ).status_code,
            400,
        )

        # Candidate self-registration with OTP confirmation & duplicate guard
        reg_res = self._register_candidate_with_otp(
            "Sokha Dev",
            "sokha@example.com",
            "Password123!",
            skills=["Python"],
        )
        self.assertEqual(reg_res.status_code, 201)
        cand_hdrs = {"Authorization": f"Bearer {reg_res.get_json()['access_token']}"}
        self.assertEqual(
            self.client.post(
                "/api/v1/portal/candidate/register",
                json={"full_name": "Dup", "email": "sokha@example.com", "password": "Password123!", "otp": "123456"},
            ).status_code,
            409,
        )

        # Second candidate for cross-candidate isolation
        reg_b = self._register_candidate_with_otp(
            "Other Cand",
            "other.cand@example.com",
            "Password123!",
        )
        cand_b_hdrs = {"Authorization": f"Bearer {reg_b.get_json()['access_token']}"}

        # Profile update (including skills, languages, education, and work experience) & CV upload
        prof_patch = self.client.patch(
            "/api/v1/portal/candidate/profile",
            json={
                "location": "Phnom Penh",
                "experience_years": 4,
                "skills": ["Python", "Flask", "PostgreSQL"],
                "languages": [{"language": "Khmer", "level": "Native"}, {"language": "English", "level": "Fluent"}],
                "education": [{"school": "RUPP", "degree": "Bachelor's Degree", "field": "Computer Science", "year": "2022"}],
                "preferences": {
                    "bio": "Backend engineer focused on APIs.",
                    "work_experience": [{"role": "Software Engineer", "company": "TechCo", "period": "2022 - Present", "summary": "Built Flask microservices."}],
                },
            },
            headers=cand_hdrs,
        )
        self.assertEqual(prof_patch.status_code, 200)
        prof_body = prof_patch.get_json()
        self.assertEqual(prof_body["languages"][0]["language"], "Khmer")
        self.assertEqual(prof_body["education"][0]["school"], "RUPP")
        self.assertEqual(prof_body["preferences"]["work_experience"][0]["company"], "TechCo")

        # Profile avatar upload, public serving, and removal
        bad_avatar = self.client.post(
            "/api/v1/auth/me/avatar",
            data={"file": (io.BytesIO(b"not an image"), "bad.txt")},
            content_type="multipart/form-data",
            headers=cand_hdrs,
        )
        self.assertEqual(bad_avatar.status_code, 400)

        av_res = self.client.post(
            "/api/v1/auth/me/avatar",
            data={"file": (io.BytesIO(b"\x89PNG\r\n\x1a\nfake_png_bytes"), "me.png")},
            content_type="multipart/form-data",
            headers=cand_hdrs,
        )
        self.assertEqual(av_res.status_code, 200)
        av_url = av_res.get_json()["avatar_url"]
        self.assertTrue(av_url.startswith("/api/v1/auth/avatars/"))
        img_res = self.client.get(av_url)
        self.assertEqual(img_res.status_code, 200)
        self.assertTrue(img_res.data.startswith(b"\x89PNG"))
        img_res.close()

        prof_with_av = self.client.get("/api/v1/portal/candidate/profile", headers=cand_hdrs).get_json()
        self.assertEqual(prof_with_av["avatar_url"], av_url)

        del_av = self.client.delete("/api/v1/auth/me/avatar", headers=cand_hdrs)
        self.assertEqual(del_av.status_code, 200)
        self.assertEqual(del_av.get_json()["avatar_url"], "")
        self.assertEqual(self.client.get(av_url).status_code, 404)
        self.assertEqual(
            self.client.post(
                "/api/v1/portal/candidate/documents",
                json={"doc_type": "cv", "filename": "sokha.pdf", "storage_key": "cvs/sokha.pdf"},
                headers=cand_hdrs,
            ).status_code,
            201,
        )

        # Apply to public job (cannot apply to private job or apply twice)
        self.assertEqual(
            self.client.post(
                "/api/v1/portal/candidate/applications",
                json={"job_id": priv_job["id"]},
                headers=cand_hdrs,
            ).status_code,
            404,
        )
        app_res = self.client.post(
            "/api/v1/portal/candidate/applications",
            json={"job_id": pub_job["id"]},
            headers=cand_hdrs,
        )
        self.assertEqual(app_res.status_code, 201)
        app_id = app_res.get_json()["id"]
        self.assertNotIn("internal_notes", app_res.get_json())
        self.assertEqual(
            self.client.post(
                "/api/v1/portal/candidate/applications",
                json={"job_id": pub_job["id"]},
                headers=cand_hdrs,
            ).status_code,
            409,
        )

        # Recruiter advances app, adds internal note, schedules interview, creates draft & sent offer
        for stg in ("screening", "shortlisted", "submitted"):
            self.client.post(
                f"/api/v1/applications/{app_id}/transition",
                json={"stage": stg, "internal_notes": "Secret internal salary note"},
                headers=recruiter,
            )
        iv = self.client.post(
            "/api/v1/interviews",
            json={"application_id": app_id, "scheduled_at": "2026-12-20T09:00:00+00:00"},
            headers=recruiter,
        ).get_json()
        # Internal feedback hidden from candidate
        self.client.post(
            f"/api/v1/interviews/{iv['id']}/feedback",
            json={"recommendation": "pass", "comments": "Internal note", "is_internal": True},
            headers=recruiter,
        )

        cand_apps = self.client.get(
            "/api/v1/portal/candidate/applications", headers=cand_hdrs
        ).get_json()["items"]
        self.assertNotIn("internal_notes", cand_apps[0])

        cand_ivs = self.client.get(
            "/api/v1/portal/candidate/interviews", headers=cand_hdrs
        ).get_json()["items"]
        self.assertEqual(len(cand_ivs[0]["feedbacks"]), 0)

        # Cross-candidate isolation
        self.assertEqual(
            self.client.post(
                f"/api/v1/portal/candidate/interviews/{iv['id']}/confirm", headers=cand_b_hdrs
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/portal/candidate/interviews/{iv['id']}/confirm", headers=cand_hdrs
            ).status_code,
            200,
        )

        # Draft offer hidden; sent offer visible and acceptable by candidate
        o1 = self.client.post(
            "/api/v1/offers",
            json={"application_id": app_id, "offered_salary": 1600},
            headers=recruiter,
        ).get_json()
        self.assertEqual(
            len(self.client.get("/api/v1/portal/candidate/offers", headers=cand_hdrs).get_json()["items"]),
            0,
        )
        self.client.post(f"/api/v1/offers/{o1['id']}/approve", headers=manager)
        self.client.post(f"/api/v1/offers/{o1['id']}/send", headers=recruiter)

        self.assertEqual(
            len(self.client.get("/api/v1/portal/candidate/offers", headers=cand_hdrs).get_json()["items"]),
            1,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/portal/candidate/offers/{o1['id']}/respond",
                json={"response": "accept"},
                headers=cand_b_hdrs,
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/portal/candidate/offers/{o1['id']}/respond",
                json={"response": "accept"},
                headers=cand_hdrs,
            ).status_code,
            200,
        )

        # Candidate portal cannot access backoffice or client portal endpoints
        self.assertEqual(self.client.get("/api/v1/clients", headers=cand_hdrs).status_code, 403)
        self.assertEqual(
            self.client.get("/api/v1/portal/client/dashboard", headers=cand_hdrs).status_code, 403
        )
        # Unused variable check
        self.assertIsNotNone(client_a_hdrs)

    def test_client_portal_strict_isolation_and_workflows(self) -> None:
        sales = self._headers("sales@agency.local", "Sales123!")
        manager = self._headers("manager@agency.local", "Manager123!")
        recruiter = self._headers("recruiter@agency.local", "Recruiter123!")
        finance = self._headers("finance@agency.local", "Finance123!")

        cli_a_id, agr_a_id, client_a = self._create_client_user(
            sales, manager, "Client Alpha", "alpha@client.com"
        )
        _, _, client_b = self._create_client_user(
            sales, manager, "Client Beta", "beta@client.com"
        )

        # Client A submits job request -> pending_approval -> Manager approves -> assigns recruiter
        job_res = self.client.post(
            "/api/v1/portal/client/jobs",
            json={"title": "Data Engineer", "department": "Data", "headcount": 1},
            headers=client_a,
        )
        self.assertEqual(job_res.status_code, 201)
        job_a = job_res.get_json()
        self.assertEqual(job_a["status"], "pending_approval")
        self.client.post(f"/api/v1/jobs/{job_a['id']}/approve", headers=manager)
        self.client.post(
            f"/api/v1/jobs/{job_a['id']}/assignments",
            json={"user_id": self.recruiter_id},
            headers=manager,
        )

        # Create 2 candidates: C1 submitted (client visible), C2 still applied (not visible to client)
        c1 = self.client.post(
            "/api/v1/candidates",
            json={"full_name": "Submitted Cand", "email": "sub1@example.com"},
            headers=recruiter,
        ).get_json()
        c2 = self.client.post(
            "/api/v1/candidates",
            json={"full_name": "Screening Cand", "email": "scr2@example.com"},
            headers=recruiter,
        ).get_json()
        app1 = self.client.post(
            "/api/v1/applications",
            json={"job_id": job_a["id"], "candidate_id": c1["id"]},
            headers=recruiter,
        ).get_json()
        app2 = self.client.post(
            "/api/v1/applications",
            json={"job_id": job_a["id"], "candidate_id": c2["id"]},
            headers=recruiter,
        ).get_json()
        for stg in ("screening", "shortlisted", "submitted"):
            self.client.post(
                f"/api/v1/applications/{app1['id']}/transition",
                json={"stage": stg, "internal_notes": "Agency private margin note"},
                headers=recruiter,
            )

        # Client A sees ONLY submitted candidate, without internal_notes
        subs_a = self.client.get("/api/v1/portal/client/submissions", headers=client_a).get_json()[
            "items"
        ]
        self.assertEqual(len(subs_a), 1)
        self.assertEqual(subs_a[0]["id"], app1["id"])
        self.assertNotIn("internal_notes", subs_a[0])

        # Client B sees 0 submissions and gets 403 acting on Client A's submission
        self.assertEqual(
            len(self.client.get("/api/v1/portal/client/submissions", headers=client_b).get_json()["items"]),
            0,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/portal/client/submissions/{app1['id']}/decision",
                json={"decision": "approve"},
                headers=client_b,
            ).status_code,
            403,
        )
        # Client A cannot act on unsubmitted app2
        self.assertEqual(
            self.client.post(
                f"/api/v1/portal/client/submissions/{app2['id']}/decision",
                json={"decision": "approve"},
                headers=client_a,
            ).status_code,
            400,
        )

        # Client A approves submission -> interview scheduled -> internal vs client feedback visibility
        self.assertEqual(
            self.client.post(
                f"/api/v1/portal/client/submissions/{app1['id']}/decision",
                json={"decision": "approve"},
                headers=client_a,
            ).status_code,
            200,
        )
        iv = self.client.post(
            "/api/v1/interviews",
            json={"application_id": app1["id"], "scheduled_at": "2026-12-21T10:00:00+00:00"},
            headers=recruiter,
        ).get_json()
        self.client.post(
            f"/api/v1/interviews/{iv['id']}/feedback",
            json={"recommendation": "hold", "comments": "Internal fee discussion", "is_internal": True},
            headers=recruiter,
        )
        # Client B blocked from Client A's interview feedback
        self.assertEqual(
            self.client.post(
                f"/api/v1/portal/client/interviews/{iv['id']}/feedback",
                json={"recommendation": "pass"},
                headers=client_b,
            ).status_code,
            403,
        )
        fb_res = self.client.post(
            f"/api/v1/portal/client/interviews/{iv['id']}/feedback",
            json={"recommendation": "pass", "score": 9, "comments": "Great culture fit"},
            headers=client_a,
        )
        self.assertEqual(fb_res.status_code, 201)
        # Only client-visible feedback appears; internal feedback is hidden
        self.assertEqual(len(fb_res.get_json()["feedbacks"]), 1)
        self.assertEqual(fb_res.get_json()["feedbacks"][0]["comments"], "Great culture fit")

        # Complete offer -> placement -> issued invoice -> Client A views invoice & files claim
        offer = self.client.post(
            "/api/v1/offers",
            json={"application_id": app1["id"], "offered_salary": 1500, "proposed_joining_date": "2026-12-25"},
            headers=recruiter,
        ).get_json()
        self.client.post(f"/api/v1/offers/{offer['id']}/approve", headers=manager)
        self.client.post(f"/api/v1/offers/{offer['id']}/send", headers=recruiter)
        self.client.post(
            f"/api/v1/offers/{offer['id']}/respond",
            json={"response": "accept"},
            headers=recruiter,
        )
        plc = self.client.post(
            "/api/v1/placements",
            json={"application_id": app1["id"], "joining_evidence": "Signed contract"},
            headers=recruiter,
        ).get_json()

        # Draft invoice is hidden from Client A until Finance approves/issues it
        self.assertEqual(
            len(self.client.get("/api/v1/portal/client/invoices", headers=client_a).get_json()["items"]),
            0,
        )
        inv = self.client.get(f"/api/v1/invoices?client_id={cli_a_id}", headers=finance).get_json()["items"][0]
        self.client.post(f"/api/v1/invoices/{inv['id']}/approve", headers=finance)

        invs_a = self.client.get("/api/v1/portal/client/invoices", headers=client_a).get_json()["items"]
        self.assertEqual(len(invs_a), 1)
        self.assertEqual(invs_a[0]["total_amount"], 1500.0)
        self.assertEqual(
            len(self.client.get("/api/v1/portal/client/invoices", headers=client_b).get_json()["items"]),
            0,
        )

        # Dashboard & Guarantee Claim isolation
        dash_a = self.client.get("/api/v1/portal/client/dashboard", headers=client_a).get_json()
        self.assertEqual(dash_a["outstanding_balance"], 1500.0)
        self.assertEqual(dash_a["active_placements"], 1)

        self.assertEqual(
            self.client.post(
                "/api/v1/portal/client/claims",
                json={"placement_id": plc["id"], "claim_type": "replacement", "reason": "Unauthorized"},
                headers=client_b,
            ).status_code,
            403,
        )
        claim_a = self.client.post(
            "/api/v1/portal/client/claims",
            json={"placement_id": plc["id"], "claim_type": "replacement", "reason": "Left early"},
            headers=client_a,
        )
        self.assertEqual(claim_a.status_code, 201)

        # Client portal user blocked from internal backoffice & candidate portal endpoints
        self.assertEqual(self.client.get("/api/v1/commissions", headers=client_a).status_code, 403)
        self.assertEqual(self.client.get("/api/v1/leads", headers=client_a).status_code, 403)
        self.assertEqual(
            self.client.get("/api/v1/portal/candidate/profile", headers=client_a).status_code, 403
        )
        self.assertIsNotNone(agr_a_id)

    def test_public_contact_email_and_telegram_fallback(self) -> None:
        # Missing fields -> 400
        self.assertEqual(
            self.client.post("/api/v1/public/contact", json={"name": "A", "email": "bad"}).status_code,
            400,
        )

        # When neither SMTP nor Telegram is configured -> 503 actionable error
        self.app.config["SMTP_HOST"] = ""
        self.app.config["TELEGRAM_BOT_TOKEN"] = ""
        res_503 = self.client.post(
            "/api/v1/public/contact",
            json={"name": "Sokha", "email": "sokha@example.com", "message": "Need hiring help."},
        )
        self.assertEqual(res_503.status_code, 503)

        # Mocked SMTP configured -> sends real inquiry email
        self.app.config["SMTP_HOST"] = "smtp.gmail.com"
        self.app.config["SMTP_USER"] = "noreply@example.com"
        self.app.config["SMTP_PASSWORD"] = "app-pass"
        with patch("recrument_management_app.services.email_service.send_smtp_email") as mock_smtp:
            res_200 = self.client.post(
                "/api/v1/public/contact",
                json={
                    "name": "Sokha",
                    "email": "sokha@example.com",
                    "telegram": "@sokha_kh",
                    "subject": "Hiring Question",
                    "message": "Looking for software engineers.",
                },
            )
        self.assertEqual(res_200.status_code, 200)
        self.assertTrue(res_200.get_json()["email_sent"])
        mock_smtp.assert_called_once()
        self.assertEqual(mock_smtp.call_args.kwargs["reply_to"], "sokha@example.com")

    def test_public_job_gender_visibility_toggle(self) -> None:
        manager = self._headers("manager@agency.local", "Manager123!")
        sales = self._headers("sales@agency.local", "Sales123!")
        cli_id, agr_id, _ = self._create_client_user(sales, manager, "Gender Visibility Co", "gv@client.local")

        res = self.client.post(
            "/api/v1/jobs",
            json={
                "client_id": cli_id,
                "agreement_id": agr_id,
                "title": "Public Visibility QA Engineer",
                "gender": "female",
                "is_public": True,
            },
            headers=sales,
        )
        self.assertEqual(res.status_code, 201, res.get_json())
        job_data = res.get_json()
        self.assertTrue(job_data["show_gender_public"])
        self.assertEqual(job_data["gender"], "female")

        res_submit = self.client.post(f"/api/v1/jobs/{job_data['id']}/submit", headers=sales)
        self.assertEqual(res_submit.status_code, 200)
        res_approve = self.client.post(f"/api/v1/jobs/{job_data['id']}/approve", headers=manager)
        self.assertEqual(res_approve.status_code, 200)

        # Default: gender is visible on public endpoint
        pub_default = self.client.get(f"/api/v1/public/jobs/{job_data['id']}")
        self.assertEqual(pub_default.status_code, 200)
        self.assertTrue(pub_default.get_json()["show_gender_public"])
        self.assertEqual(pub_default.get_json()["gender"], "female")

        # Hide gender on public endpoint while preserving internal value
        res_patch = self.client.patch(
            f"/api/v1/jobs/{job_data['id']}",
            json={"show_gender_public": False},
            headers=manager,
        )
        self.assertEqual(res_patch.status_code, 200, res_patch.get_json())
        self.assertFalse(res_patch.get_json()["show_gender_public"])
        self.assertEqual(res_patch.get_json()["gender"], "female")

        pub_hidden = self.client.get(f"/api/v1/public/jobs/{job_data['id']}")
        self.assertEqual(pub_hidden.status_code, 200)
        self.assertFalse(pub_hidden.get_json()["show_gender_public"])
        self.assertIsNone(pub_hidden.get_json()["gender"])

    def test_job_uuid_lookup_and_portal_apply(self) -> None:
        manager = self._headers("manager@agency.local", "Manager123!")
        sales = self._headers("sales@agency.local", "Sales123!")
        cli_id, agr_id, _ = self._create_client_user(sales, manager, "UUID Corp", "uuid@client.local")

        res = self.client.post(
            "/api/v1/jobs",
            json={
                "client_id": cli_id,
                "agreement_id": agr_id,
                "title": "UUID Platform Engineer",
                "is_public": True,
            },
            headers=sales,
        )
        self.assertEqual(res.status_code, 201, res.get_json())
        job_data = res.get_json()
        job_uuid = job_data.get("uuid", "")
        self.assertRegex(job_uuid, r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")

        # Internal submit & approve using UUID path
        self.assertEqual(
            self.client.post(f"/api/v1/jobs/{job_uuid}/submit", headers=sales).status_code, 200
        )
        self.assertEqual(
            self.client.post(f"/api/v1/jobs/{job_uuid}/approve", headers=manager).status_code, 200
        )
        internal_get = self.client.get(f"/api/v1/jobs/{job_uuid}", headers=manager)
        self.assertEqual(internal_get.status_code, 200)
        self.assertEqual(internal_get.get_json()["id"], job_data["id"])

        # Public listing + detail lookup by UUID + 404 on unknown UUID
        pub_get = self.client.get(f"/api/v1/public/jobs/{job_uuid}")
        self.assertEqual(pub_get.status_code, 200)
        self.assertEqual(pub_get.get_json()["uuid"], job_uuid)
        self.assertEqual(
            self.client.get("/api/v1/public/jobs/00000000-0000-0000-0000-000000000000").status_code,
            404,
        )

        # Reject disguised non-PDF file on public apply
        bad_cv = self.client.post(
            f"/api/v1/public/jobs/{job_uuid}/apply",
            data={
                "full_name": "Bad Upload",
                "email": "bad.upload@example.com",
                "password": "Password123!",
                "file": (io.BytesIO(b"#!/bin/sh\nrm -rf /"), "fake.pdf"),
            },
            content_type="multipart/form-data",
        )
        self.assertEqual(bad_cv.status_code, 400)

        # Public apply by UUID
        pub_apply = self.client.post(
            f"/api/v1/public/jobs/{job_uuid}/apply",
            data={
                "full_name": "Bopha Candidate",
                "email": "bopha.uuid@example.com",
                "password": "Password123!",
                "notes": "Excited to join.",
                "file": (io.BytesIO(b"%PDF-1.4\ntest"), "bopha_cv.pdf"),
            },
            content_type="multipart/form-data",
        )
        self.assertEqual(pub_apply.status_code, 201, pub_apply.get_json())
        self.assertEqual(pub_apply.get_json()["application"]["job_uuid"], job_uuid)

        # Candidate portal apply with job_uuid on another public job
        job2 = self.client.post(
            "/api/v1/jobs",
            json={
                "client_id": cli_id,
                "agreement_id": agr_id,
                "title": "UUID Security Analyst",
                "is_public": True,
            },
            headers=sales,
        ).get_json()
        self.client.post(f"/api/v1/jobs/{job2['uuid']}/submit", headers=sales)
        self.client.post(f"/api/v1/jobs/{job2['uuid']}/approve", headers=manager)

        cand_hdrs = {"Authorization": f"Bearer {pub_apply.get_json()['access_token']}"}
        portal_apply = self.client.post(
            "/api/v1/portal/candidate/applications",
            json={"job_uuid": job2["uuid"], "notes": "Portal UUID apply"},
            headers=cand_hdrs,
        )
        self.assertEqual(portal_apply.status_code, 201, portal_apply.get_json())
        self.assertEqual(portal_apply.get_json()["job_uuid"], job2["uuid"])


if __name__ == "__main__":
    unittest.main()
