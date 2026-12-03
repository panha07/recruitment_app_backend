"""Tests for Telegram Register/Login/Link and job-category CV bot automation."""

from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch

from recrument_management_app import create_app
from recrument_management_app.extensions import db
from recrument_management_app.models.foundation import Role, User
from recrument_management_app.seed import seed_defaults
from recrument_management_app.services.telegram_service import compute_telegram_hash


class TelegramIntegrationTestCase(unittest.TestCase):
    """Test suite for Telegram auth and automated job-category CV dispatch."""

    BOT_TOKEN = "123456:TEST_TELEGRAM_BOT_TOKEN"

    def setUp(self) -> None:
        self.app = create_app("testing")
        self.app.config["TELEGRAM_BOT_TOKEN"] = self.BOT_TOKEN
        self.client = self.app.test_client()
        with self.app.app_context():
            db.create_all()
            seeded = seed_defaults()
            org_id = seeded["organization_id"]
            branch_id = seeded["branch_id"]
            team_id = seeded["team_id"]
            roles = {r.name: r for r in Role.query.all()}

            for email, pwd, name, role_id in (
                ("manager@agency.local", "Manager123!", "Manager A", roles["manager"].id),
                ("sales@agency.local", "Sales123!", "Sales A", roles["sales"].id),
                ("recruiter@agency.local", "Recruiter123!", "Recruiter A", roles["recruiter"].id),
            ):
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

    def _signed_telegram_payload(
        self, tg_id: int = 987654321, username: str = "sokha_tg", auth_date: int | None = None
    ) -> dict:
        payload = {
            "id": tg_id,
            "first_name": "Sokha",
            "last_name": "Dev",
            "username": username,
            "auth_date": auth_date if auth_date is not None else int(time.time()),
        }
        payload["hash"] = compute_telegram_hash(payload, self.BOT_TOKEN)
        return payload

    def test_telegram_register_login_and_link_with_hmac_verification(self) -> None:
        # Bad signature -> 401
        bad_payload = self._signed_telegram_payload()
        bad_payload["hash"] = "0" * 64
        self.assertEqual(
            self.client.post("/api/v1/auth/telegram/login", json=bad_payload).status_code,
            401,
        )

        # Expired auth_date -> 401
        expired_payload = self._signed_telegram_payload(auth_date=int(time.time()) - 100000)
        self.assertEqual(
            self.client.post("/api/v1/auth/telegram/register", json=expired_payload).status_code,
            401,
        )

        # Unregistered user cannot login -> 401
        valid_tg = self._signed_telegram_payload()
        self.assertEqual(
            self.client.post("/api/v1/auth/telegram/login", json=valid_tg).status_code,
            401,
        )

        # Register via Telegram with extra profile + CV metadata
        reg_payload = {
            **valid_tg,
            "email": "sokha.tg@example.com",
            "phone": "+85512998877",
            "skills": ["Python", "Flask"],
            "cv_filename": "sokha_cv.pdf",
            "cv_storage_key": "cvs/sokha_cv.pdf",
        }
        reg_res = self.client.post("/api/v1/auth/telegram/register", json=reg_payload)
        self.assertEqual(reg_res.status_code, 201, reg_res.get_json())
        reg_data = reg_res.get_json()
        self.assertIn("access_token", reg_data)
        self.assertEqual(reg_data["user"]["telegram_user_id"], "987654321")
        self.assertEqual(reg_data["candidate"]["source"], "TELEGRAM")
        self.assertEqual(len(reg_data["candidate"]["documents"]), 1)

        # Duplicate Telegram registration rejected -> 409
        self.assertEqual(
            self.client.post("/api/v1/auth/telegram/register", json=reg_payload).status_code,
            409,
        )

        # Login via Telegram succeeds and accesses Candidate Portal
        login_res = self.client.post("/api/v1/auth/telegram/login", json=valid_tg)
        self.assertEqual(login_res.status_code, 200)
        tg_token = login_res.get_json()["access_token"]
        me_res = self.client.get(
            "/api/v1/portal/candidate/profile",
            headers={"Authorization": f"Bearer {tg_token}"},
        )
        self.assertEqual(me_res.status_code, 200)
        self.assertEqual(me_res.get_json()["telegram_username"], "sokha_tg")

        # Link another Telegram ID to existing staff user; linking an already-used ID -> 409
        rec_headers = self._headers("recruiter@agency.local", "Recruiter123!")
        self.assertEqual(
            self.client.post(
                "/api/v1/auth/telegram/link", json=valid_tg, headers=rec_headers
            ).status_code,
            409,
        )
        rec_tg = self._signed_telegram_payload(tg_id=555666777, username="recruiter_tg")
        link_res = self.client.post(
            "/api/v1/auth/telegram/link", json=rec_tg, headers=rec_headers
        )
        self.assertEqual(link_res.status_code, 200)
        self.assertEqual(link_res.get_json()["telegram_user_id"], "555666777")

    def test_telegram_cv_dispatch_by_job_category_and_retry(self) -> None:
        admin = self._headers("admin@agency.local", "Admin123!")
        sales = self._headers("sales@agency.local", "Sales123!")
        manager = self._headers("manager@agency.local", "Manager123!")
        recruiter = self._headers("recruiter@agency.local", "Recruiter123!")

        # Configure Telegram channels by job category
        it_chan = self.client.post(
            "/api/v1/telegram/channels",
            json={
                "job_category": "Information Technology",
                "chat_id": "-100111111",
                "topic_thread_id": 42,
                "description": "IT Hiring Group",
            },
            headers=admin,
        )
        self.assertEqual(it_chan.status_code, 201)
        default_chan = self.client.post(
            "/api/v1/telegram/channels",
            json={"job_category": "DEFAULT", "chat_id": "-100999999"},
            headers=admin,
        )
        self.assertEqual(default_chan.status_code, 201)

        # Create Client, Active Agreement, and 2 Jobs (IT vs Marketing)
        cli = self.client.post(
            "/api/v1/clients", json={"name": "Tech Client", "status": "active"}, headers=sales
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

        it_job = self.client.post(
            "/api/v1/jobs",
            json={
                "client_id": cli["id"],
                "agreement_id": agr["id"],
                "title": "Python Engineer",
                "department": "Information Technology",
                "is_public": True,
            },
            headers=sales,
        ).get_json()
        mkt_job = self.client.post(
            "/api/v1/jobs",
            json={
                "client_id": cli["id"],
                "agreement_id": agr["id"],
                "title": "Growth Lead",
                "department": "Marketing",
                "is_public": True,
            },
            headers=sales,
        ).get_json()
        for j in (it_job, mkt_job):
            self.client.post(f"/api/v1/jobs/{j['id']}/submit", headers=sales)
            self.client.post(f"/api/v1/jobs/{j['id']}/approve", headers=manager)

        # Create a real temporary CV file on disk for sendDocument testing
        with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as tmp:
            tmp.write(b"%PDF-1.4 sample cv bytes")
            tmp_path = tmp.name

        try:
            tg_payload = self._signed_telegram_payload(tg_id=11223344, username="tg_applicant")
            reg_res = self.client.post(
                "/api/v1/auth/telegram/register",
                json={
                    **tg_payload,
                    "email": "applicant@example.com",
                    "skills": ["Python", "SQL"],
                    "cv_filename": "applicant_cv.pdf",
                    "cv_storage_key": tmp_path,
                },
            ).get_json()
            cand_hdrs = {"Authorization": f"Bearer {reg_res['access_token']}"}
            cand_id = reg_res["candidate"]["id"]

            sent_calls = []

            def fake_send(bot_token, method, payload, file_path=None, filename=None):
                sent_calls.append(
                    {
                        "method": method,
                        "payload": payload,
                        "file_path": str(file_path) if file_path else None,
                        "filename": filename,
                    }
                )
                return {"ok": True, "result": {"message_id": 777 + len(sent_calls)}}

            with patch(
                "recrument_management_app.services.telegram_service.send_telegram_request",
                side_effect=fake_send,
            ):
                # 1. Candidate applies via Portal to IT job -> routed to IT channel (-100111111, thread 42) via sendDocument
                app_res = self.client.post(
                    "/api/v1/portal/candidate/applications",
                    json={"job_id": it_job["id"]},
                    headers=cand_hdrs,
                )
                self.assertEqual(app_res.status_code, 201)

                # 2. Candidate without local file applied by recruiter to Marketing job -> falls back to DEFAULT (-100999999)
                cand2 = self.client.post(
                    "/api/v1/candidates",
                    json={"full_name": "Marketer", "email": "mkt@example.com"},
                    headers=recruiter,
                ).get_json()
                app2_res = self.client.post(
                    "/api/v1/applications",
                    json={"job_id": mkt_job["id"], "candidate_id": cand2["id"]},
                    headers=manager,
                )
                self.assertEqual(app2_res.status_code, 201)

            self.assertEqual(len(sent_calls), 2)
            self.assertEqual(sent_calls[0]["method"], "sendDocument")
            self.assertEqual(sent_calls[0]["payload"]["chat_id"], "-100111111")
            self.assertEqual(sent_calls[0]["payload"]["message_thread_id"], 42)
            self.assertEqual(sent_calls[0]["file_path"], tmp_path)
            self.assertEqual(sent_calls[0]["filename"], "applicant_cv.pdf")

            self.assertEqual(sent_calls[1]["method"], "sendMessage")
            self.assertEqual(sent_calls[1]["payload"]["chat_id"], "-100999999")

            # Verify deliveries recorded
            deliveries = self.client.get(
                "/api/v1/telegram/deliveries?status=sent", headers=recruiter
            ).get_json()["items"]
            self.assertEqual(len(deliveries), 2)

            # Simulate Telegram failure -> non-blocking application + retry succeeds
            with patch(
                "recrument_management_app.services.telegram_service.send_telegram_request",
                side_effect=OSError("Telegram network timeout"),
            ):
                app3 = self.client.post(
                    "/api/v1/applications",
                    json={"job_id": mkt_job["id"], "candidate_id": cand_id},
                    headers=manager,
                )
                self.assertEqual(app3.status_code, 201)

            failed_list = self.client.get(
                "/api/v1/telegram/deliveries?status=failed", headers=recruiter
            ).get_json()["items"]
            self.assertEqual(len(failed_list), 1)

            with patch(
                "recrument_management_app.services.telegram_service.send_telegram_request",
                side_effect=fake_send,
            ):
                retry_res = self.client.post(
                    f"/api/v1/telegram/deliveries/{failed_list[0]['id']}/retry",
                    headers=manager,
                )
                self.assertEqual(retry_res.status_code, 200)
                self.assertEqual(retry_res.get_json()["status"], "sent")
        finally:
            Path(tmp_path).unlink(missing_ok=True)


if __name__ == "__main__":
    unittest.main()
