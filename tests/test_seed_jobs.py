"""Unit tests for bulk job test-data seeding."""

import unittest

from recrument_management_app import create_app
from recrument_management_app.extensions import db
from recrument_management_app.models.recruitment import Job
from recrument_management_app.seed import seed_bulk_jobs


class SeedBulkJobsTestCase(unittest.TestCase):
    """Verify idempotent bulk job seeding and public jobs API listing."""

    def setUp(self) -> None:
        self.app = create_app("testing")
        self.client = self.app.test_client()
        with self.app.app_context():
            db.create_all()

    def tearDown(self) -> None:
        with self.app.app_context():
            db.session.remove()
            db.drop_all()

    def test_seed_bulk_jobs_is_idempotent_and_serves_public_jobs(self) -> None:
        with self.app.app_context():
            first = seed_bulk_jobs(count=25)
            self.assertEqual(first["created"], 25)
            self.assertEqual(first["total_jobs"], Job.query.count())
            self.assertGreater(first["public_jobs"], 0)

            second = seed_bulk_jobs(count=25)
            self.assertEqual(second["created"], 0)
            self.assertEqual(second["total_jobs"], first["total_jobs"])

        res = self.client.get("/api/v1/public/jobs")
        self.assertEqual(res.status_code, 200)
        items = res.get_json()["items"]
        self.assertGreater(len(items), 15)


if __name__ == "__main__":
    unittest.main()
