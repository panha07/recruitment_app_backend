"""Tests for AI Job Description / Requirement generation and JD/JR file parsing."""

import io
import json
import unittest
from unittest.mock import patch
import zipfile

from recrument_management_app import create_app
from recrument_management_app.extensions import db
from recrument_management_app.models.foundation import Role, User
from recrument_management_app.seed import seed_defaults


def _make_minimal_docx(paragraphs: list[str]) -> bytes:
    """Create a minimal valid .docx archive in memory for testing."""
    buf = io.BytesIO()
    body = "".join(
        f"<w:p><w:r><w:t>{p}</w:t></w:r></w:p>"
        for p in paragraphs
    )
    xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        f"<w:body>{body}</w:body></w:document>"
    )
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("word/document.xml", xml)
    return buf.getvalue()


class AiJobsTestCase(unittest.TestCase):
    """Test suite for AI JD/JR generation and JD/JR file parsing."""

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
            for email, pwd, name, role_id in (
                ("manager@agency.local", "Manager123!", "Manager A", roles["manager"].id),
                ("sales@agency.local", "Sales123!", "Sales A", roles["sales"].id),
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

    def test_generate_jd_jr_fallback_strict_and_ai_providers(self) -> None:
        sales = self._headers("sales@agency.local", "Sales123!")

        # Unauthenticated blocked
        self.assertEqual(
            self.client.post("/api/v1/ai/jobs/generate", json={"title": "Dev"}).status_code,
            401,
        )

        # Fallback mode (both / description / requirements)
        self.app.config["AI_FALLBACK_ENABLED"] = True
        res_both = self.client.post(
            "/api/v1/ai/jobs/generate",
            json={
                "title": "Senior Python Developer",
                "department": "Information Technology",
                "experience_years": 4,
                "province_city": "Phnom Penh",
                "key_skills": ["Python", "Flask", "PostgreSQL"],
                "mode": "both",
            },
            headers=sales,
        )
        self.assertEqual(res_both.status_code, 200)
        data = res_both.get_json()
        self.assertEqual(data["provider"], "template_fallback")
        self.assertTrue(data["job_form"]["description"])
        self.assertTrue(data["job_form"]["requirements"])
        self.assertIn("Python", data["job_form"]["required_skills"])

        res_desc_only = self.client.post(
            "/api/v1/ai/jobs/generate",
            json={"title": "QA Engineer", "mode": "description"},
            headers=sales,
        ).get_json()
        self.assertTrue(res_desc_only["job_form"]["description"])
        self.assertEqual(res_desc_only["job_form"]["requirements"], "")

        # Strict mode without API key returns 503
        self.app.config["AI_FALLBACK_ENABLED"] = False
        self.assertEqual(
            self.client.post(
                "/api/v1/ai/jobs/generate", json={"title": "QA Engineer"}, headers=sales
            ).status_code,
            503,
        )

        # Gemini provider mocked
        self.app.config["AI_PROVIDER"] = "gemini"
        self.app.config["AI_API_KEY"] = "test-gemini-key"
        gemini_payload = {
            "title": "Senior Python Developer",
            "department": "Information Technology",
            "employment_type": "full_time",
            "experience_years": 5,
            "required_skills": ["Python", "Flask", "Docker"],
            "description": "Design and scale backend APIs.",
            "requirements": "5+ years Python experience.",
        }
        with patch(
            "recrument_management_app.services.ai_service.post_ai_json",
            return_value={
                "steps": [
                    {
                        "type": "model_output",
                        "content": [{"type": "text", "text": json.dumps(gemini_payload)}],
                    }
                ]
            },
        ):
            gem_res = self.client.post(
                "/api/v1/ai/jobs/generate",
                json={"title": "Senior Python Developer"},
                headers=sales,
            )
            self.assertEqual(gem_res.status_code, 200)
            self.assertEqual(gem_res.get_json()["provider"], "gemini")
            self.assertEqual(gem_res.get_json()["job_form"]["experience_years"], 5)

        # OpenAI provider mocked
        self.app.config["AI_PROVIDER"] = "openai"
        with patch(
            "recrument_management_app.services.ai_service.post_ai_json",
            return_value={
                "choices": [{"message": {"content": json.dumps(gemini_payload)}}]
            },
        ):
            oai_res = self.client.post(
                "/api/v1/ai/jobs/generate",
                json={"title": "Senior Python Developer"},
                headers=sales,
            )
            self.assertEqual(oai_res.status_code, 200)
            self.assertEqual(oai_res.get_json()["provider"], "openai")

    def test_parse_jd_and_jr_files_and_create_job_from_parsed_form(self) -> None:
        sales = self._headers("sales@agency.local", "Sales123!")
        manager = self._headers("manager@agency.local", "Manager123!")

        # Prepare active client + agreement to test feeding parsed job_form straight into POST /api/v1/jobs
        cli = self.client.post(
            "/api/v1/clients", json={"name": "AI Job Client", "status": "active"}, headers=sales
        ).get_json()
        agr = self.client.post(
            "/api/v1/agreements",
            json={
                "client_id": cli["id"],
                "start_date": "2026-12-01",
                "expiry_date": "2027-12-01",
                "fee_type": "monthly_pct",
                "fee_value": 100.0,
            },
            headers=sales,
        ).get_json()
        self.client.post(f"/api/v1/agreements/{agr['id']}/submit", headers=sales)
        self.client.post(f"/api/v1/agreements/{agr['id']}/approve", headers=manager)

        jd_bytes = (
            b"Job Title: Backend Python Engineer\n"
            b"Department: Information Technology\n"
            b"Province/City: Phnom Penh\n"
            b"District: Chamkar Mon\n"
            b"Address Detail: #12 Street 310\n"
            b"Headcount: 3\n"
            b"Salary Range: $1,200 - $1,800\n"
            b"Build and maintain scalable REST APIs."
        )
        jr_bytes = _make_minimal_docx(
            [
                "Requirements:",
                "- 4+ years experience in backend development",
                "- Strong skills in Python, Flask, SQL, and Docker",
            ]
        )

        # Unsupported file type rejected -> 400
        bad_ext = self.client.post(
            "/api/v1/ai/jobs/parse-files",
            data={"jd_file": (io.BytesIO(b"binary"), "malware.exe")},
            content_type="multipart/form-data",
            headers=sales,
        )
        self.assertEqual(bad_ext.status_code, 400)

        # Upload JD (.txt) + JR (.docx) -> returns pre-filled Create Job form
        parse_res = self.client.post(
            "/api/v1/ai/jobs/parse-files",
            data={
                "jd_file": (io.BytesIO(jd_bytes), "jd.txt"),
                "jr_file": (io.BytesIO(jr_bytes), "jr.docx"),
            },
            content_type="multipart/form-data",
            headers=sales,
        )
        self.assertEqual(parse_res.status_code, 200, parse_res.get_json())
        parsed = parse_res.get_json()
        self.assertEqual(parsed["sources"], ["jd.txt", "jr.docx"])
        form = parsed["job_form"]
        self.assertEqual(form["title"], "Backend Python Engineer")
        self.assertEqual(form["department"], "Information Technology")
        self.assertEqual(form["headcount"], 3)
        self.assertEqual(form["salary_min"], 1200.0)
        self.assertEqual(form["salary_max"], 1800.0)
        self.assertEqual(form["province_city"], "Phnom Penh")
        self.assertEqual(form["district"], "Chamkar Mon")
        self.assertEqual(form["address_detail"], "#12 Street 310")
        self.assertEqual(form["experience_years"], 4)
        self.assertIn("Python", form["required_skills"])
        self.assertIn("Flask", form["required_skills"])

        # Feed parsed job_form directly into Create Job API
        create_job_payload = {
            "client_id": cli["id"],
            "agreement_id": agr["id"],
            "title": form["title"],
            "department": form["department"],
            "headcount": form["headcount"],
            "salary_min": form["salary_min"],
            "salary_max": form["salary_max"],
            "province_city": form["province_city"],
            "district": form["district"],
            "address_detail": form["address_detail"],
            "experience_years": form["experience_years"],
            "required_skills": form["required_skills"],
            "description": form["formatted_description"],
        }
        job_res = self.client.post("/api/v1/jobs", json=create_job_payload, headers=sales)
        self.assertEqual(job_res.status_code, 201)
        created_job = job_res.get_json()
        self.assertEqual(created_job["title"], "Backend Python Engineer")
        self.assertEqual(created_job["district"], "Chamkar Mon")
        self.assertEqual(created_job["headcount"], 3)

        # PDF extraction path tested cleanly
        fake_page = type("FakePage", (), {"extract_text": lambda self: "Job Title: PDF Architect\nSkills: Python, AWS"})()
        with patch("recrument_management_app.services.ai_service.PdfReader") as mock_pdf:
            mock_pdf.return_value.pages = [fake_page]
            pdf_res = self.client.post(
                "/api/v1/ai/jobs/parse-files",
                data={"jd_file": (io.BytesIO(b"%PDF-1.4 dummy"), "jd.pdf")},
                content_type="multipart/form-data",
                headers=sales,
            )
            self.assertEqual(pdf_res.status_code, 200)
            self.assertEqual(pdf_res.get_json()["job_form"]["title"], "PDF Architect")
            self.assertIn("AWS", pdf_res.get_json()["job_form"]["required_skills"])


if __name__ == "__main__":
    unittest.main()
