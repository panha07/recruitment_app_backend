"""API tests for health check and global JSON error handling."""

import unittest

from recrument_management_app import create_app


class SystemApiTestCase(unittest.TestCase):
    """Test suite for system health and global JSON error handlers."""

    def setUp(self) -> None:
        self.app = create_app("testing")
        self.client = self.app.test_client()

    def test_health_check(self) -> None:
        response = self.client.get("/api/health")
        self.assertEqual(response.status_code, 200)
        body = response.get_json()
        self.assertEqual(body["status"], "ok")
        self.assertEqual(body["service"], "recrument_management_app")
        self.assertIn("redis", body)

    def test_unknown_route_returns_json_404(self) -> None:
        response = self.client.get("/api/nonexistent")
        self.assertEqual(response.status_code, 404)
        body = response.get_json()
        self.assertEqual(body["status"], 404)
        self.assertEqual(body["error"], "Not Found")


if __name__ == "__main__":
    unittest.main()
