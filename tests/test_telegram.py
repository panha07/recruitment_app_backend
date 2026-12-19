"""Tests for Telegram Register/Login/Link and job-category CV bot automation."""

import io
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

    def test_create_topic_keyword_matching_and_multipart_cv_upload(self) -> None:
        admin = self._headers("admin@agency.local", "Admin123!")
        sales = self._headers("sales@agency.local", "Sales123!")
        manager = self._headers("manager@agency.local", "Manager123!")
        self.app.config["TELEGRAM_DEFAULT_CHAT_ID"] = "-100555555"

        # Register candidate user via Telegram
        payload = self._signed_telegram_payload(tg_id=881002, username="topic_cand")
        reg = self.client.post(
            "/api/v1/auth/telegram/register",
            json={**payload, "email": "sokha.topic@example.com"},
        )
        self.assertEqual(reg.status_code, 201, reg.get_json())
        cand_hdrs = {"Authorization": f"Bearer {reg.get_json()['access_token']}"}

        created_files: list[Path] = []
        try:
            # 1. Admin creates HR topic directly in Telegram via /create-topic
            def fake_tg_send(bot_token, method, payload=None, file_path=None, filename=None):
                if method == "createForumTopic":
                    return {"ok": True, "result": {"message_thread_id": 88, "name": payload["name"]}}
                return {"ok": True, "result": {"message_id": 901}}

            with patch(
                "recrument_management_app.services.telegram_service.send_telegram_request",
                side_effect=fake_tg_send,
            ):
                topic_res = self.client.post(
                    "/api/v1/telegram/channels/create-topic",
                    json={"job_category": "HR", "topic_name": "HR"},
                    headers=admin,
                )
            self.assertEqual(topic_res.status_code, 201, topic_res.get_json())
            self.assertEqual(topic_res.get_json()["topic_thread_id"], 88)
            self.assertEqual(topic_res.get_json()["chat_id"], "-100555555")

            # 2. Candidate uploads multipart PDF CV via portal endpoint
            up_res = self.client.post(
                "/api/v1/portal/candidate/documents",
                data={
                    "document_type": "cv",
                    "file": (io.BytesIO(b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\n"), "sokha_cv.pdf"),
                },
                content_type="multipart/form-data",
                headers=cand_hdrs,
            )
            self.assertEqual(up_res.status_code, 201, up_res.get_json())
            doc_data = up_res.get_json()
            self.assertEqual(doc_data["filename"], "Sokha Dev.pdf")
            saved_cv_path = Path(doc_data["storage_key"])
            created_files.append(saved_cv_path)
            self.assertTrue(saved_cv_path.exists())

            list_res = self.client.get("/api/v1/portal/candidate/documents", headers=cand_hdrs)
            self.assertEqual(list_res.status_code, 200)
            self.assertEqual(len(list_res.get_json()["items"]), 1)

            # 3. Job with department "HR & Admin" matches short topic token "HR" (thread 88)
            client_obj = self.client.post(
                "/api/v1/clients",
                json={"name": "Bayon Corp", "status": "active"},
                headers=sales,
            ).get_json()
            agr = self.client.post(
                "/api/v1/agreements",
                json={
                    "client_id": client_obj["id"],
                    "start_date": "2026-12-01",
                    "expiry_date": "2027-12-01",
                    "fee_type": "fixed",
                    "fee_value": 500,
                },
                headers=sales,
            ).get_json()
            self.client.post(f"/api/v1/agreements/{agr['id']}/submit", headers=sales)
            self.client.post(f"/api/v1/agreements/{agr['id']}/approve", headers=manager)

            hr_job = self.client.post(
                "/api/v1/jobs",
                json={
                    "client_id": client_obj["id"],
                    "agreement_id": agr["id"],
                    "title": "People Partner",
                    "department": "HR & Admin",
                    "is_public": True,
                },
                headers=sales,
            ).get_json()
            self.client.post(f"/api/v1/jobs/{hr_job['id']}/submit", headers=sales)
            self.client.post(f"/api/v1/jobs/{hr_job['id']}/approve", headers=manager)

            dispatched = []

            def fake_dispatch(bot_token, method, payload=None, file_path=None, filename=None):
                dispatched.append(
                    {
                        "method": method,
                        "payload": payload,
                        "file_path": str(file_path) if file_path else None,
                        "filename": filename,
                    }
                )
                return {"ok": True, "result": {"message_id": 902}}

            with patch(
                "recrument_management_app.services.telegram_service.send_telegram_request",
                side_effect=fake_dispatch,
            ):
                apply_res = self.client.post(
                    "/api/v1/portal/candidate/applications",
                    json={"job_id": hr_job["id"]},
                    headers=cand_hdrs,
                )
            self.assertEqual(apply_res.status_code, 201, apply_res.get_json())
            self.assertEqual(len(dispatched), 1)
            self.assertEqual(dispatched[0]["method"], "sendDocument")
            self.assertEqual(dispatched[0]["payload"]["chat_id"], "-100555555")
            self.assertEqual(dispatched[0]["payload"]["message_thread_id"], 88)
            self.assertEqual(dispatched[0]["filename"], "Sokha Dev.pdf")

            # 4. Application detail & Telegram deliveries expose CV download URL and Telegram deep link
            app_id = apply_res.get_json()["id"]
            cand_id = reg.get_json()["candidate"]["id"]
            doc_id = doc_data["id"]
            app_detail = self.client.get(f"/api/v1/applications/{app_id}", headers=manager)
            self.assertEqual(app_detail.status_code, 200)
            app_json = app_detail.get_json()
            self.assertEqual(app_json["telegram_cv_url"], "https://t.me/c/555555/88/902")
            self.assertEqual(app_json["cv_document"]["id"], doc_id)
            self.assertEqual(app_json["cv_document"]["filename"], "Sokha Dev.pdf")

            deliveries_res = self.client.get("/api/v1/telegram/deliveries", headers=manager)
            self.assertEqual(deliveries_res.status_code, 200)
            self.assertEqual(
                deliveries_res.get_json()["items"][0]["telegram_message_url"],
                "https://t.me/c/555555/88/902",
            )

            # 5. Authenticated staff and owning candidate can download the CV file
            staff_dl = self.client.get(app_json["cv_document"]["download_url"], headers=manager)
            self.assertEqual(staff_dl.status_code, 200)
            self.assertTrue(staff_dl.data.startswith(b"%PDF-1.4"))
            staff_dl.close()

            portal_dl = self.client.get(
                f"/api/v1/portal/candidate/documents/{doc_id}/download",
                headers=cand_hdrs,
            )
            self.assertEqual(portal_dl.status_code, 200)
            self.assertTrue(portal_dl.data.startswith(b"%PDF-1.4"))
            portal_dl.close()

            # Unsafe local storage_key outside instance/uploads is blocked
            bad_doc = self.client.post(
                f"/api/v1/candidates/{cand_id}/documents",
                json={"doc_type": "cv", "filename": "passwd", "storage_key": "/etc/passwd"},
                headers=manager,
            )
            self.assertEqual(bad_doc.status_code, 201)
            bad_dl = self.client.get(
                f"/api/v1/candidates/{cand_id}/documents/{bad_doc.get_json()['id']}/download",
                headers=manager,
            )
            self.assertEqual(bad_dl.status_code, 404)
        finally:
            for p in created_files:
                p.unlink(missing_ok=True)

    def test_dynamic_telegram_topic_on_job_department_create_and_sync(self) -> None:
        admin = self._headers("admin@agency.local", "Admin123!")
        self.app.config["TELEGRAM_DEFAULT_CHAT_ID"] = "-100777888"

        created_topics: list[dict] = []

        def fake_topic_api(bot_token, method, payload=None, file_path=None, filename=None):
            if method == "createForumTopic":
                created_topics.append(payload)
                return {
                    "ok": True,
                    "result": {"message_thread_id": 200 + len(created_topics), "name": payload["name"]},
                }
            return {"ok": True, "result": {"message_id": 1}}

        # 1. Creating a job_department automatically creates its Telegram topic
        with patch(
            "recrument_management_app.services.telegram_service.send_telegram_request",
            side_effect=fake_topic_api,
        ):
            res = self.client.post(
                "/api/v1/master-data",
                json={
                    "category": "job_department",
                    "code": "LOGISTICS_OPS",
                    "label": "Logistics",
                    "is_active": True,
                },
                headers=admin,
            )
        self.assertEqual(res.status_code, 201, res.get_json())
        body = res.get_json()
        self.assertEqual(body["telegram_topic"]["status"], "created")
        self.assertEqual(body["telegram_topic"]["channel"]["job_category"], "Logistics")
        self.assertEqual(body["telegram_topic"]["channel"]["topic_thread_id"], 201)

        # 2. Creating an unmapped category when opt-out or offline leaves DB valid & can sync later
        off_res = self.client.post(
            "/api/v1/master-data",
            json={
                "category": "job_department",
                "code": "CYBER_SEC",
                "label": "Cybersecurity",
                "is_active": True,
                "auto_create_telegram_topic": False,
            },
            headers=admin,
        )
        self.assertEqual(off_res.status_code, 201)
        self.assertNotIn("telegram_topic", off_res.get_json())

        # Sync creates missing topics (seeded departments + Cybersecurity) without duplicating Logistics
        with patch(
            "recrument_management_app.services.telegram_service.send_telegram_request",
            side_effect=fake_topic_api,
        ):
            sync_res = self.client.post("/api/v1/telegram/channels/sync-categories", headers=admin)
        self.assertEqual(sync_res.status_code, 200, sync_res.get_json())
        sync_body = sync_res.get_json()
        created_names = {c["job_category"] for c in sync_body["created"]}
        existing_names = {c["job_category"] for c in sync_body["existing"]}
        self.assertIn("Cybersecurity", created_names)
        self.assertIn("Logistics", existing_names)

        # 3. Network error during master-data create must still succeed cleanly
        with patch(
            "recrument_management_app.services.telegram_service.send_telegram_request",
            side_effect=OSError("Telegram unreachable"),
        ):
            res_err = self.client.post(
                "/api/v1/master-data",
                json={
                    "category": "job_department",
                    "code": "QA_TESTING",
                    "label": "QA Testing",
                    "is_active": True,
                },
                headers=admin,
            )
        self.assertEqual(res_err.status_code, 201)
        self.assertEqual(res_err.get_json()["telegram_topic"]["status"], "failed")

    def test_public_website_one_step_job_application_with_cv(self) -> None:
        admin = self._headers("admin@agency.local", "Admin123!")
        sales = self._headers("sales@agency.local", "Sales123!")
        manager = self._headers("manager@agency.local", "Manager123!")
        self.app.config["TELEGRAM_DEFAULT_CHAT_ID"] = "-100444333"

        created_files: list[Path] = []
        try:
            def fake_tg(bot_token, method, payload=None, file_path=None, filename=None):
                if method == "createForumTopic":
                    return {"ok": True, "result": {"message_thread_id": 55, "name": payload["name"]}}
                return {"ok": True, "result": {"message_id": 701}}

            with patch(
                "recrument_management_app.services.telegram_service.send_telegram_request",
                side_effect=fake_tg,
            ):
                self.client.post(
                    "/api/v1/master-data",
                    json={"category": "job_department", "code": "DESIGN", "label": "Design"},
                    headers=admin,
                )

            cli = self.client.post(
                "/api/v1/clients", json={"name": "Khmer Studio", "status": "active"}, headers=sales
            ).get_json()
            agr = self.client.post(
                "/api/v1/agreements",
                json={
                    "client_id": cli["id"],
                    "start_date": "2026-12-01",
                    "expiry_date": "2027-12-01",
                    "fee_type": "fixed",
                    "fee_value": 400,
                },
                headers=sales,
            ).get_json()
            self.client.post(f"/api/v1/agreements/{agr['id']}/submit", headers=sales)
            self.client.post(f"/api/v1/agreements/{agr['id']}/approve", headers=manager)

            job1 = self.client.post(
                "/api/v1/jobs",
                json={
                    "client_id": cli["id"],
                    "agreement_id": agr["id"],
                    "title": "UI Designer",
                    "department": "Design",
                    "is_public": True,
                },
                headers=sales,
            ).get_json()
            job2 = self.client.post(
                "/api/v1/jobs",
                json={
                    "client_id": cli["id"],
                    "agreement_id": agr["id"],
                    "title": "UX Lead",
                    "department": "Design",
                    "is_public": True,
                },
                headers=sales,
            ).get_json()
            for j in (job1, job2):
                self.client.post(f"/api/v1/jobs/{j['id']}/submit", headers=sales)
                self.client.post(f"/api/v1/jobs/{j['id']}/approve", headers=manager)

            sent_calls = []

            def record_dispatch(bot_token, method, payload=None, file_path=None, filename=None):
                sent_calls.append({"method": method, "payload": payload, "filename": filename})
                return {"ok": True, "result": {"message_id": 700 + len(sent_calls)}}

            with patch(
                "recrument_management_app.services.telegram_service.send_telegram_request",
                side_effect=record_dispatch,
            ):
                # New candidate applies in one step via website multipart form
                res1 = self.client.post(
                    f"/api/v1/public/jobs/{job1['id']}/apply",
                    data={
                        "full_name": "Nita Website",
                        "email": "nita.web@example.com",
                        "password": "Password123!",
                        "phone": "+85512990011",
                        "current_position": "Product Designer",
                        "experience_years": "4",
                        "skills": "Figma, Prototyping",
                        "notes": "Excited to join Khmer Studio.",
                        "file": (io.BytesIO(b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\n"), "nita_cv.pdf"),
                    },
                    content_type="multipart/form-data",
                )
            self.assertEqual(res1.status_code, 201, res1.get_json())
            body1 = res1.get_json()
            self.assertIn("access_token", body1)
            self.assertEqual(body1["application"]["job_id"], job1["id"])
            created_files.append(Path(body1["cv_document"]["storage_key"]))
            self.assertEqual(len(sent_calls), 1)
            self.assertEqual(sent_calls[0]["payload"]["message_thread_id"], 55)
            self.assertEqual(sent_calls[0]["filename"], "Nita Website.pdf")

            # Returning candidate with wrong password -> 409
            bad_ret = self.client.post(
                f"/api/v1/public/jobs/{job2['id']}/apply",
                data={"email": "nita.web@example.com", "password": "WrongPassword!"},
                content_type="multipart/form-data",
            )
            self.assertEqual(bad_ret.status_code, 409)

            # Returning candidate with correct password applies to job2
            with patch(
                "recrument_management_app.services.telegram_service.send_telegram_request",
                side_effect=record_dispatch,
            ):
                res2 = self.client.post(
                    f"/api/v1/public/jobs/{job2['id']}/apply",
                    data={
                        "email": "nita.web@example.com",
                        "password": "Password123!",
                        "notes": "Applying for UX Lead too.",
                    },
                    content_type="multipart/form-data",
                )
            self.assertEqual(res2.status_code, 201, res2.get_json())
            self.assertEqual(len(sent_calls), 2)
        finally:
            for p in created_files:
                p.unlink(missing_ok=True)

    def test_interview_scheduled_sends_telegram_and_emails_to_candidate_and_client(self) -> None:
        admin = self._headers("admin@agency.local", "Admin123!")
        sales = self._headers("sales@agency.local", "Sales123!")
        manager = self._headers("manager@agency.local", "Manager123!")
        recruiter = self._headers("recruiter@agency.local", "Recruiter123!")

        self.app.config["TELEGRAM_BOT_TOKEN"] = self.BOT_TOKEN
        self.app.config["TELEGRAM_DEFAULT_CHAT_ID"] = "-100999777"
        self.app.config["SMTP_HOST"] = "sandbox.smtp.mailtrap.io"
        self.app.config["SMTP_USER"] = "9b1f6c26058889"
        self.app.config["SMTP_PASSWORD"] = "secret"

        with patch(
            "recrument_management_app.services.telegram_service.send_telegram_request",
            return_value={"ok": True, "result": {"message_thread_id": 66, "name": "IT"}},
        ):
            self.client.post(
                "/api/v1/master-data",
                json={"category": "job_department", "code": "IT_DEPT", "label": "IT"},
                headers=admin,
            )

        cli = self.client.post(
            "/api/v1/clients",
            json={
                "name": "Mekong Tech",
                "company_email": "hr@mekongtech.example",
                "status": "active",
            },
            headers=sales,
        ).get_json()
        contact = self.client.post(
            f"/api/v1/clients/{cli['id']}/contacts",
            json={
                "name": "Rithy Contact",
                "email": "rithy@mekongtech.example",
                "phone": "+85512888999",
                "title": "Engineering Manager",
                "is_primary": True,
            },
            headers=sales,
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
            json={
                "client_id": cli["id"],
                "agreement_id": agr["id"],
                "title": "Backend Engineer",
                "department": "IT",
                "is_public": True,
            },
            headers=sales,
        ).get_json()
        self.client.post(f"/api/v1/jobs/{job['id']}/submit", headers=sales)
        self.client.post(f"/api/v1/jobs/{job['id']}/approve", headers=manager)

        tg_reg = self.client.post(
            "/api/v1/auth/telegram/register",
            json={
                **self._signed_telegram_payload(tg_id=33445566, username="dara_dev"),
                "email": "dara.dev@example.com",
            },
        ).get_json()
        cand_id = tg_reg["candidate"]["id"]

        app_res = self.client.post(
            "/api/v1/applications",
            json={"job_id": job["id"], "candidate_id": cand_id},
            headers=manager,
        )
        self.assertEqual(app_res.status_code, 201, app_res.get_json())
        app_obj = app_res.get_json()
        for stg in ("screening", "shortlisted", "submitted"):
            tr = self.client.post(
                f"/api/v1/applications/{app_obj['id']}/transition",
                json={"stage": stg},
                headers=manager,
            )
            self.assertEqual(tr.status_code, 200, tr.get_json())

        tg_calls = []
        email_calls = []

        def fake_tg_send(bot_token, method, payload=None, file_path=None, filename=None):
            tg_calls.append({"method": method, "payload": payload})
            return {"ok": True, "result": {"message_id": 500 + len(tg_calls)}}

        def fake_smtp_send(*, to_email, subject, body_text, reply_to=""):
            email_calls.append({"to": to_email, "subject": subject, "body": body_text})

        with patch(
            "recrument_management_app.services.email_service.send_telegram_request",
            side_effect=fake_tg_send,
        ), patch(
            "recrument_management_app.services.email_service.send_smtp_email",
            side_effect=fake_smtp_send,
        ):
            iv_res = self.client.post(
                "/api/v1/interviews",
                json={
                    "application_id": app_obj["id"],
                    "scheduled_at": "2026-12-15T09:30:00+07:00",
                    "round_name": "technical",
                    "interview_type": "online",
                    "timezone": "Asia/Phnom_Penh",
                    "location_or_link": "https://meet.google.com/abc-xyz",
                    "client_contact_id": contact["id"],
                    "interviewer_names": ["Rithy Contact"],
                },
                headers=manager,
            )

        self.assertEqual(iv_res.status_code, 201, iv_res.get_json())
        notif = iv_res.get_json()["notifications"]
        self.assertTrue(notif["telegram_group_sent"])
        self.assertTrue(notif["telegram_candidate_sent"])
        self.assertTrue(notif["candidate_email_sent"])
        self.assertEqual(
            set(notif["client_emails_sent"]),
            {"rithy@mekongtech.example", "hr@mekongtech.example"},
        )

        # Verify Telegram group topic message + direct candidate DM
        self.assertEqual(len(tg_calls), 2)
        self.assertEqual(tg_calls[0]["payload"]["chat_id"], "-100999777")
        self.assertEqual(tg_calls[0]["payload"]["message_thread_id"], 66)
        self.assertEqual(tg_calls[1]["payload"]["chat_id"], "33445566")

        # Verify emails sent to candidate and client
        recipients = {c["to"] for c in email_calls}
        self.assertEqual(
            recipients,
            {"dara.dev@example.com", "rithy@mekongtech.example", "hr@mekongtech.example"},
        )

    def test_general_topic_omits_thread_id_and_falls_back_on_missing_thread(self) -> None:
        admin = self._headers("admin@agency.local", "Admin123!")
        sales = self._headers("sales@agency.local", "Sales123!")
        manager = self._headers("manager@agency.local", "Manager123!")
        recruiter = self._headers("recruiter@agency.local", "Recruiter123!")

        cli = self.client.post("/api/v1/clients", json={"name": "Support Corp", "status": "active"}, headers=sales).get_json()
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

        # Configure DEFAULT with topic_thread_id=1 (General) and deleted-topic channel with stale thread_id=999
        r_def = self.client.post(
            "/api/v1/telegram/channels",
            json={"job_category": "DEFAULT", "chat_id": "-1005892682992", "topic_thread_id": 1},
            headers=admin,
        )
        self.assertEqual(r_def.status_code, 201, r_def.get_json())
        r_leg = self.client.post(
            "/api/v1/telegram/channels",
            json={"job_category": "Legacy Topic", "chat_id": "-1005892682992", "topic_thread_id": 999},
            headers=admin,
        )
        self.assertEqual(r_leg.status_code, 201, r_leg.get_json())

        cs_job = self.client.post(
            "/api/v1/jobs",
            json={
                "client_id": cli["id"],
                "agreement_id": agr["id"],
                "title": "Onboarding Coordinator",
                "department": "Customer Support",
                "is_public": True,
            },
            headers=sales,
        ).get_json()
        self.client.post(f"/api/v1/jobs/{cs_job['id']}/submit", headers=sales)
        self.client.post(f"/api/v1/jobs/{cs_job['id']}/approve", headers=manager)

        legacy_job = self.client.post(
            "/api/v1/jobs",
            json={
                "client_id": cli["id"],
                "agreement_id": agr["id"],
                "title": "Legacy Specialist",
                "department": "Legacy Topic",
                "is_public": True,
            },
            headers=sales,
        ).get_json()
        self.client.post(f"/api/v1/jobs/{legacy_job['id']}/submit", headers=sales)
        self.client.post(f"/api/v1/jobs/{legacy_job['id']}/approve", headers=manager)

        cand = self.client.post(
            "/api/v1/candidates",
            json={"full_name": "Sokha Support", "email": "sokha.sup@example.com"},
            headers=recruiter,
        ).get_json()

        tg_calls: list[dict] = []

        def fake_send(bot_token: str, method: str, payload: dict, file_path=None, filename=None):
            tg_calls.append({"method": method, "payload": dict(payload)})
            if payload.get("message_thread_id") == 999:
                return {"ok": False, "error_code": 400, "description": "Bad Request: message thread not found"}
            return {"ok": True, "result": {"message_id": 500 + len(tg_calls)}}

        with patch("recrument_management_app.services.telegram_service.send_telegram_request", side_effect=fake_send):
            res1 = self.client.post(
                "/api/v1/applications",
                json={"job_id": cs_job["id"], "candidate_id": cand["id"], "evaluation_notes": "Available immediately"},
                headers=manager,
            )
            self.assertEqual(res1.status_code, 201)

            res2 = self.client.post(
                "/api/v1/applications",
                json={"job_id": legacy_job["id"], "candidate_id": cand["id"]},
                headers=manager,
            )
            self.assertEqual(res2.status_code, 201)

        # Call 1 (Customer Support -> DEFAULT thread_id=1) omitted message_thread_id cleanly
        self.assertNotIn("message_thread_id", tg_calls[0]["payload"])
        self.assertIn("Cover Note: Available immediately", tg_calls[0]["payload"]["text"])
        # Call 2 tried thread 999, got "message thread not found", and Call 3 retried without message_thread_id
        self.assertEqual(tg_calls[1]["payload"]["message_thread_id"], 999)
        self.assertNotIn("message_thread_id", tg_calls[2]["payload"])

        deliveries = self.client.get("/api/v1/telegram/deliveries", headers=recruiter).get_json()["items"]
        self.assertEqual(len(deliveries), 2)
        self.assertTrue(all(d["status"] == "sent" for d in deliveries))


if __name__ == "__main__":
    unittest.main()
