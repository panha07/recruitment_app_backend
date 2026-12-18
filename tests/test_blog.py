"""Regression coverage for the blog's management and publication boundaries."""

import unittest

from flask_jwt_extended import create_access_token

from recrument_management_app import create_app
from recrument_management_app.extensions import db
from recrument_management_app.models.foundation import Organization, Role, User
from recrument_management_app.seed import seed_defaults


ADMIN = "/api/v1/admin/blog/posts"
PUBLIC = "/api/v1/public/blog/posts"


class BlogTestCase(unittest.TestCase):
    def setUp(self):
        self.app = create_app("testing")
        self.client = self.app.test_client()
        with self.app.app_context():
            db.create_all()
            seeded = seed_defaults()
            admin = User.query.filter_by(email="admin@agency.local").one()
            self.admin = self._auth(admin)

            other_org = Organization(name="Other organization")
            db.session.add(other_org)
            db.session.flush()
            other_admin = User(
                organization_id=other_org.id, role_id=admin.role_id, portal_type="staff",
                email="other@example.com", full_name="Other administrator", password_hash="unused",
            )
            recruiter = User(
                organization_id=seeded["organization_id"],
                role_id=Role.query.filter_by(name="recruiter").one().id, portal_type="staff",
                email="recruiter@example.com", full_name="Recruiter", password_hash="unused",
            )
            db.session.add_all([other_admin, recruiter])
            db.session.flush()
            self.other_admin = self._auth(other_admin)
            self.recruiter = self._auth(recruiter)
            db.session.commit()

    @staticmethod
    def _auth(user):
        return {"Authorization": f"Bearer {create_access_token(identity=str(user.id))}"}

    def test_publication_lifecycle_and_organization_isolation(self):
        payload = {
            "title": "Community volunteering", "category": "csr",
            "summary": "The team helped at a local event.", "body": "Community event report.",
        }
        self.assertEqual(self.client.post(ADMIN, json=payload).status_code, 401)
        self.assertEqual(self.client.post(ADMIN, headers=self.recruiter, json=payload).status_code, 403)

        created = self.client.post(ADMIN, headers=self.admin, json=payload)
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.json["status"], "draft")
        admin_item = f"{ADMIN}/{created.json['id']}"
        public_item = f"{PUBLIC}/{created.json['id']}"
        self.assertEqual(self.client.get(public_item).status_code, 404)
        self.assertEqual(self.client.get(PUBLIC).json["total"], 0)
        self.assertEqual(self.client.get(ADMIN, headers=self.other_admin).json["total"], 0)
        self.assertEqual(self.client.get(admin_item, headers=self.other_admin).status_code, 404)

        self.assertIsNone(created.json["cover_url"])
        self.assertIsNone(created.json["author_name"])
        invalid_cover = self.client.patch(admin_item, headers=self.admin, json={"cover_url": "file:///example.png"})
        self.assertEqual(invalid_cover.status_code, 400)

        metadata = {
            "status": "published",
            "cover_url": "https://example.com/volunteering.webp",
            "author_name": "Community team",
        }
        published = self.client.patch(admin_item, headers=self.admin, json=metadata)
        self.assertEqual(published.status_code, 200)
        self.assertIsNotNone(published.json["published_at"])
        self.assertEqual(self.client.get(public_item).json["body"], payload["body"])
        self.assertEqual(self.client.get(f"{PUBLIC}?category=company_activity").json["total"], 0)
        csr = self.client.get(f"{PUBLIC}?category=csr").json
        self.assertEqual(csr["total"], 1)
        self.assertNotIn("body", csr["items"][0])
        self.assertEqual(csr["items"][0]["cover_url"], metadata["cover_url"])
        self.assertEqual(csr["items"][0]["author_name"], metadata["author_name"])

        edit = self.client.patch(admin_item, headers=self.admin, json={"title": "Updated title", "cover_url": ""})
        self.assertEqual(edit.json["published_at"], published.json["published_at"])
        self.assertIsNone(self.client.get(public_item).json["cover_url"])
        self.assertEqual(self.client.patch(admin_item, headers=self.admin, json={"title": None}).status_code, 400)
        self.assertEqual(self.client.get(public_item).json["title"], "Updated title")
        self.assertEqual(self.client.patch(admin_item, headers=self.admin, json={"status": "draft"}).status_code, 200)
        self.assertEqual(self.client.get(public_item).status_code, 404)

        self.assertEqual(self.client.patch(admin_item, headers=self.admin, json={"status": "published"}).status_code, 200)
        self.assertEqual(self.client.delete(admin_item, headers=self.admin).status_code, 204)
        self.assertEqual(self.client.get(public_item).status_code, 404)
        self.assertEqual(self.client.get(admin_item, headers=self.admin).status_code, 404)

    def test_admin_page_sizes_preserve_public_default(self):
        payload = {
            "category": "csr", "summary": "A community update.",
            "body": "Community event report.", "status": "published",
        }
        for index in range(26):
            created = self.client.post(ADMIN, headers=self.admin, json={
                **payload, "title": f"Community update {index}",
            })
            self.assertEqual(created.status_code, 201)

        first = self.client.get(f"{ADMIN}?category=csr&per_page=25", headers=self.admin).json
        second = self.client.get(f"{ADMIN}?category=csr&per_page=25&page=2", headers=self.admin).json
        self.assertEqual(first["total"], 26)
        self.assertEqual(len(first["items"]), 25)
        self.assertEqual(len(second["items"]), 1)
        self.assertNotIn(second["items"][0]["id"], {post["id"] for post in first["items"]})
        self.assertEqual(self.client.get(f"{ADMIN}?per_page=51", headers=self.admin).status_code, 400)
        self.assertEqual(len(self.client.get(f"{PUBLIC}?per_page=25").json["items"]), 10)

    def test_admin_search_and_filters_combine_before_pagination(self):
        payload = {"summary": "Local event", "body": "Event report", "category": "csr"}
        published = self.client.post(ADMIN, headers=self.admin, json={
            **payload, "title": "Mentoring event", "author_name": "Community Team", "status": "published",
        }).json
        self.client.post(ADMIN, headers=self.admin, json={
            **payload, "title": "Mentoring draft",
        })

        def list_posts(**params):
            return self.client.get(ADMIN, headers=self.admin, query_string=params)

        self.assertEqual(list_posts(q="MENTORING").json["total"], 2)
        self.assertEqual(list_posts(q="local event", status="draft").json["total"], 1)
        filtered = list_posts(q="community team", status="published", category="csr").json
        self.assertEqual([post["id"] for post in filtered["items"]], [published["id"]])
        self.assertEqual(filtered["status_counts"], {"draft": 1, "published": 1})
        other_org = self.client.get(ADMIN, headers=self.other_admin).json
        self.assertEqual(other_org["status_counts"], {"draft": 0, "published": 0})
        self.assertEqual(list_posts(q="mentoring", category="company_activity").json["total"], 0)
        self.assertEqual(list_posts(q="%").json["total"], 0)
        self.assertEqual(list_posts(status="invalid").status_code, 400)

        today = list_posts(
            date_from="2020-01-01T00:00:00+00:00",
            date_to="2099-12-31T23:59:59+00:00",
        )
        self.assertEqual(today.status_code, 200)
        self.assertEqual(today.json["total"], 2)
        past = list_posts(
            date_from="2020-01-01T00:00:00+00:00",
            date_to="2020-12-31T23:59:59+00:00",
        )
        self.assertEqual(past.status_code, 200)
        self.assertEqual(past.json["total"], 0)
        self.assertEqual(past.json["status_counts"], {"draft": 0, "published": 0})
