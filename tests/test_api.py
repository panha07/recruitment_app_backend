"""API tests for recrument_management_app."""

import unittest

from recrument_management_app import create_app


class RecruitmentApiTestCase(unittest.TestCase):
    """Test suite for the recruitment management Flask API."""

    def setUp(self) -> None:
        self.app = create_app("testing")
        self.client = self.app.test_client()

    def test_health_check(self) -> None:
        response = self.client.get("/api/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.get_json(),
            {"status": "ok", "service": "recrument_management_app"},
        )

    def test_unknown_route_returns_json_404(self) -> None:
        response = self.client.get("/api/nonexistent")
        self.assertEqual(response.status_code, 404)
        body = response.get_json()
        self.assertEqual(body["status"], 404)
        self.assertEqual(body["error"], "Not Found")

    def test_jobs_crud_lifecycle(self) -> None:
        # Empty list initially
        res = self.client.get("/api/jobs")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.get_json(), {"items": [], "count": 0})

        # Validation error on missing required fields
        bad_res = self.client.post("/api/jobs", json={"title": "Backend Engineer"})
        self.assertEqual(bad_res.status_code, 400)
        self.assertIn("department", bad_res.get_json()["message"])

        # Create job
        create_res = self.client.post(
            "/api/jobs",
            json={"title": "Backend Engineer", "department": "Engineering"},
        )
        self.assertEqual(create_res.status_code, 201)
        job = create_res.get_json()
        self.assertEqual(job["id"], 1)
        self.assertEqual(job["status"], "open")
        self.assertEqual(job["location"], "remote")

        # Get job
        get_res = self.client.get("/api/jobs/1")
        self.assertEqual(get_res.status_code, 200)
        self.assertEqual(get_res.get_json()["title"], "Backend Engineer")

        # Update job
        patch_res = self.client.patch("/api/jobs/1", json={"status": "closed"})
        self.assertEqual(patch_res.status_code, 200)
        self.assertEqual(patch_res.get_json()["status"], "closed")

        # Delete job
        del_res = self.client.delete("/api/jobs/1")
        self.assertEqual(del_res.status_code, 204)

        # Confirm deleted
        missing_res = self.client.get("/api/jobs/1")
        self.assertEqual(missing_res.status_code, 404)

    def test_candidates_crud_lifecycle(self) -> None:
        # Create candidate
        create_res = self.client.post(
            "/api/candidates",
            json={"name": "Alice Doe", "email": "alice@example.com", "job_id": 1},
        )
        self.assertEqual(create_res.status_code, 201)
        candidate = create_res.get_json()
        self.assertEqual(candidate["id"], 1)
        self.assertEqual(candidate["stage"], "applied")

        # List candidates
        list_res = self.client.get("/api/candidates")
        self.assertEqual(list_res.status_code, 200)
        self.assertEqual(list_res.get_json()["count"], 1)

        # Reject empty required field on PATCH
        bad_patch = self.client.patch("/api/candidates/1", json={"email": ""})
        self.assertEqual(bad_patch.status_code, 400)

        # Update candidate stage
        patch_res = self.client.patch("/api/candidates/1", json={"stage": "interview"})
        self.assertEqual(patch_res.status_code, 200)
        self.assertEqual(patch_res.get_json()["stage"], "interview")

        # Delete candidate
        del_res = self.client.delete("/api/candidates/1")
        self.assertEqual(del_res.status_code, 204)


if __name__ == "__main__":
    unittest.main()
