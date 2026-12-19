"""Phase 3 Core Recruitment & ATS tests: Jobs, Assignments, Candidates, Merge, Matching, ATS & Kanban."""

import unittest

from recrument_management_app import create_app
from recrument_management_app.extensions import db
from recrument_management_app.models.foundation import Role, User
from recrument_management_app.seed import seed_defaults


class Phase3RecruitmentTestCase(unittest.TestCase):
    """Test suite for Phase 3 Recruitment & ATS APIs."""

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
                ("sales.a@agency.local", "Sales123!", "Sales A", roles["sales"].id),
                ("sales.b@agency.local", "Sales123!", "Sales B", roles["sales"].id),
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

    def _create_client_and_active_agreement(self, sales_headers, manager_headers, name="ABC Co"):
        cli = self.client.post(
            "/api/v1/clients", json={"name": name, "status": "active"}, headers=sales_headers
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
            headers=sales_headers,
        ).get_json()
        self.client.post(f"/api/v1/agreements/{agr['id']}/submit", headers=sales_headers)
        self.client.post(f"/api/v1/agreements/{agr['id']}/approve", headers=manager_headers)
        return cli["id"], agr["id"]

    def test_job_workflow_agreement_guard_and_assignment_scoping(self) -> None:
        sales_a = self._headers("sales.a@agency.local", "Sales123!")
        sales_b = self._headers("sales.b@agency.local", "Sales123!")
        manager = self._headers("manager@agency.local", "Manager123!")
        rec_a = self._headers("recruiter.a@agency.local", "Recruiter123!")
        rec_b = self._headers("recruiter.b@agency.local", "Recruiter123!")
        finance = self._headers("finance@agency.local", "Finance123!")

        cli_id, active_agr_id = self._create_client_and_active_agreement(sales_a, manager)

        # Draft agreement rejected for job creation
        draft_agr = self.client.post(
            "/api/v1/agreements",
            json={
                "client_id": cli_id,
                "start_date": "2026-12-01",
                "expiry_date": "2027-12-01",
                "fee_type": "fixed",
                "fee_value": 500,
            },
            headers=sales_a,
        ).get_json()
        self.assertEqual(
            self.client.post(
                "/api/v1/jobs",
                json={"client_id": cli_id, "agreement_id": draft_agr["id"], "title": "Dev"},
                headers=sales_a,
            ).status_code,
            400,
        )

        # Sales A creates draft job -> submits -> Sales cannot approve -> Manager requests changes -> resubmit -> approve
        job_res = self.client.post(
            "/api/v1/jobs",
            json={
                "client_id": cli_id,
                "agreement_id": active_agr_id,
                "title": "Senior Python Developer",
                "department": "IT",
                "headcount": 2,
                "salary_min": 1200,
                "salary_max": 1800,
                "location": "Phnom Penh",
                "experience_years": 3,
                "required_skills": ["Python", "Flask", "SQL"],
            },
            headers=sales_a,
        )
        self.assertEqual(job_res.status_code, 201)
        job_id = job_res.get_json()["id"]
        self.assertTrue(job_res.get_json()["job_code"].startswith("JOB-"))

        self.assertEqual(
            self.client.post(f"/api/v1/jobs/{job_id}/submit", headers=sales_a).status_code, 200
        )
        self.assertEqual(
            self.client.post(f"/api/v1/jobs/{job_id}/approve", headers=sales_a).status_code, 403
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/jobs/{job_id}/request-changes",
                json={"reason": "Clarify tech stack"},
                headers=manager,
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.post(f"/api/v1/jobs/{job_id}/submit", headers=sales_a).status_code, 200
        )
        approve_res = self.client.post(f"/api/v1/jobs/{job_id}/approve", headers=manager)
        self.assertEqual(approve_res.status_code, 200)
        self.assertEqual(approve_res.get_json()["status"], "open")

        # Assign Recruiter A; duplicate -> 409; delete & re-assign
        self.assertEqual(
            self.client.post(
                f"/api/v1/jobs/{job_id}/assignments",
                json={"user_id": self.recruiter_a_id, "assignment_role": "recruiter"},
                headers=manager,
            ).status_code,
            201,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/jobs/{job_id}/assignments",
                json={"user_id": self.recruiter_a_id},
                headers=manager,
            ).status_code,
            409,
        )
        self.assertEqual(
            self.client.delete(
                f"/api/v1/jobs/{job_id}/assignments/{self.recruiter_a_id}", headers=manager
            ).status_code,
            204,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/jobs/{job_id}/assignments",
                json={"user_id": self.recruiter_a_id},
                headers=manager,
            ).status_code,
            201,
        )

        # Scoping: Recruiter A & Sales A & Finance see job; Recruiter B & Sales B get 403
        self.assertEqual(self.client.get(f"/api/v1/jobs/{job_id}", headers=rec_a).status_code, 200)
        self.assertEqual(self.client.get(f"/api/v1/jobs/{job_id}", headers=rec_b).status_code, 403)
        self.assertEqual(self.client.get(f"/api/v1/jobs/{job_id}", headers=sales_b).status_code, 403)
        self.assertEqual(self.client.get(f"/api/v1/jobs/{job_id}", headers=finance).status_code, 200)
        self.assertEqual(
            self.client.patch(
                f"/api/v1/jobs/{job_id}", json={"priority": "high"}, headers=finance
            ).status_code,
            403,
        )

    def test_candidates_duplicates_merge_documents_and_matching(self) -> None:
        sales_a = self._headers("sales.a@agency.local", "Sales123!")
        manager = self._headers("manager@agency.local", "Manager123!")
        rec_a = self._headers("recruiter.a@agency.local", "Recruiter123!")

        cli_id, agr_id = self._create_client_and_active_agreement(sales_a, manager)
        job = self.client.post(
            "/api/v1/jobs",
            json={
                "client_id": cli_id,
                "agreement_id": agr_id,
                "title": "Python Lead",
                "location": "Phnom Penh",
                "experience_years": 3,
                "salary_max": 2000,
                "required_skills": ["Python", "Flask", "Docker"],
            },
            headers=sales_a,
        ).get_json()
        self.client.post(f"/api/v1/jobs/{job['id']}/submit", headers=sales_a)
        self.client.post(f"/api/v1/jobs/{job['id']}/approve", headers=manager)

        # Create primary candidate
        c1 = self.client.post(
            "/api/v1/candidates",
            json={
                "full_name": "Alice Dev",
                "email": "Alice.Dev@example.com",
                "phone": "+855 12-345-678",
                "location": "Phnom Penh",
                "experience_years": 5,
                "skills": ["Python", "Flask", "Docker"],
                "expected_salary": 1800,
                "consent_given": True,
            },
            headers=rec_a,
        )
        self.assertEqual(c1.status_code, 201)
        c1_id = c1.get_json()["id"]

        # Duplicate email & duplicate normalized phone both return 409
        self.assertEqual(
            self.client.post(
                "/api/v1/candidates",
                json={"full_name": "Dup Email", "email": "alice.dev@example.com"},
                headers=rec_a,
            ).status_code,
            409,
        )
        self.assertEqual(
            self.client.post(
                "/api/v1/candidates",
                json={
                    "full_name": "Dup Phone",
                    "email": "other@example.com",
                    "phone": "+85512345678",
                },
                headers=rec_a,
            ).status_code,
            409,
        )

        # Create second candidate (lower match score) and attach document before merging
        c2 = self.client.post(
            "/api/v1/candidates",
            json={
                "full_name": "Bob Junior",
                "email": "bob@example.com",
                "skills": ["SQL"],
                "experience_years": 1,
            },
            headers=rec_a,
        ).get_json()
        self.assertEqual(
            self.client.post(
                f"/api/v1/candidates/{c2['id']}/documents",
                json={"doc_type": "cv", "filename": "bob_cv.pdf", "storage_key": "cvs/bob.pdf"},
                headers=rec_a,
            ).status_code,
            201,
        )

        # Matching ranks Alice above Bob
        matches = self.client.get(f"/api/v1/jobs/{job['id']}/matches", headers=rec_a).get_json()[
            "items"
        ]
        self.assertEqual(matches[0]["candidate"]["id"], c1_id)
        self.assertGreater(matches[0]["match_score"], matches[1]["match_score"])

        # Merge Bob into Alice -> skills merged, document transferred, Bob archived
        merge_res = self.client.post(
            "/api/v1/candidates/merge",
            json={"source_candidate_id": c2["id"], "target_candidate_id": c1_id},
            headers=rec_a,
        )
        self.assertEqual(merge_res.status_code, 200)
        merged = merge_res.get_json()
        self.assertIn("SQL", merged["skills"])
        self.assertEqual(len(merged["documents"]), 1)
        bob_after = self.client.get(f"/api/v1/candidates/{c2['id']}", headers=rec_a).get_json()
        self.assertEqual(bob_after["status"], "archived")

    def test_applications_ats_state_machine_history_and_kanban(self) -> None:
        sales_a = self._headers("sales.a@agency.local", "Sales123!")
        manager = self._headers("manager@agency.local", "Manager123!")
        rec_a = self._headers("recruiter.a@agency.local", "Recruiter123!")

        cli_id, agr_id = self._create_client_and_active_agreement(sales_a, manager)
        job1 = self.client.post(
            "/api/v1/jobs",
            json={"client_id": cli_id, "agreement_id": agr_id, "title": "Java Dev"},
            headers=sales_a,
        ).get_json()
        job2 = self.client.post(
            "/api/v1/jobs",
            json={"client_id": cli_id, "agreement_id": agr_id, "title": "Backend Lead"},
            headers=sales_a,
        ).get_json()

        # Cannot apply to draft job
        cand = self.client.post(
            "/api/v1/candidates",
            json={"full_name": "Multi Job Candidate", "email": "multi@example.com"},
            headers=rec_a,
        ).get_json()
        self.client.post(f"/api/v1/jobs/{job1['id']}/submit", headers=sales_a)
        self.client.post(f"/api/v1/jobs/{job1['id']}/approve", headers=manager)
        self.client.post(
            f"/api/v1/jobs/{job1['id']}/assignments",
            json={"user_id": self.recruiter_a_id},
            headers=manager,
        )

        # Draft job2 rejected for application
        self.assertEqual(
            self.client.post(
                "/api/v1/applications",
                json={"job_id": job2["id"], "candidate_id": cand["id"]},
                headers=manager,
            ).status_code,
            400,
        )

        # Approve job2 and assign Recruiter A
        self.client.post(f"/api/v1/jobs/{job2['id']}/submit", headers=sales_a)
        self.client.post(f"/api/v1/jobs/{job2['id']}/approve", headers=manager)
        self.client.post(
            f"/api/v1/jobs/{job2['id']}/assignments",
            json={"user_id": self.recruiter_a_id},
            headers=manager,
        )

        # Candidate applies to both job1 and job2 (1 master profile, multiple applications)
        app1_res = self.client.post(
            "/api/v1/applications",
            json={"job_id": job1["id"], "candidate_id": cand["id"]},
            headers=rec_a,
        )
        self.assertEqual(app1_res.status_code, 201)
        app1_id = app1_res.get_json()["id"]

        # Job1 moves automatically from open -> in_progress
        self.assertEqual(
            self.client.get(f"/api/v1/jobs/{job1['id']}", headers=rec_a).get_json()["status"],
            "in_progress",
        )

        # Duplicate application on same job -> 409
        self.assertEqual(
            self.client.post(
                "/api/v1/applications",
                json={"job_id": job1["id"], "candidate_id": cand["id"]},
                headers=rec_a,
            ).status_code,
            409,
        )

        app2_res = self.client.post(
            "/api/v1/applications",
            json={"job_id": job2["id"], "candidate_id": cand["id"]},
            headers=rec_a,
        )
        self.assertEqual(app2_res.status_code, 201)
        app2_id = app2_res.get_json()["id"]

        # Invalid stage skip blocked (applied -> offered)
        self.assertEqual(
            self.client.post(
                f"/api/v1/applications/{app1_id}/transition",
                json={"stage": "offered"},
                headers=rec_a,
            ).status_code,
            400,
        )

        # Progression through ATS pipeline
        for stage in ("screening", "shortlisted", "submitted"):
            tr = self.client.post(
                f"/api/v1/applications/{app1_id}/transition",
                json={"stage": stage, "notes": f"Moved to {stage}"},
                headers=rec_a,
            )
            self.assertEqual(tr.status_code, 200)

        app1_detail = self.client.get(f"/api/v1/applications/{app1_id}", headers=rec_a).get_json()
        self.assertTrue(app1_detail["is_client_visible"])
        self.assertEqual(len(app1_detail["history"]), 4)  # initial + 3 transitions

        # Rejection on app2 requires reason
        self.assertEqual(
            self.client.post(
                f"/api/v1/applications/{app2_id}/transition",
                json={"stage": "rejected"},
                headers=rec_a,
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/applications/{app2_id}/transition",
                json={"stage": "rejected", "reason": "Missing Java Spring experience"},
                headers=rec_a,
            ).status_code,
            200,
        )

        # Kanban board reflects stages
        kanban = self.client.get("/api/v1/applications/kanban", headers=rec_a).get_json()
        self.assertEqual(len(kanban["columns"]["submitted"]), 1)
        self.assertEqual(kanban["columns"]["submitted"][0]["id"], app1_id)

        # Sales gets limited view of candidate (hides email/salary)
        sales_cand = self.client.get(
            f"/api/v1/candidates/{cand['id']}", headers=sales_a
        ).get_json()
        self.assertNotIn("email", sales_cand)
        self.assertIn("full_name", sales_cand)

    def test_locations_management_and_structured_job_locations(self) -> None:
        admin = self._headers("admin@agency.local", "Admin123!")
        sales_a = self._headers("sales.a@agency.local", "Sales123!")
        manager = self._headers("manager@agency.local", "Manager123!")
        rec_a = self._headers("recruiter.a@agency.local", "Recruiter123!")

        cli_id, agr_id = self._create_client_and_active_agreement(sales_a, manager)

        # Admin creates managed locations; recruiter can read (200) but cannot mutate (403)
        self.assertEqual(
            self.client.post(
                "/api/v1/locations",
                json={"province_city": "Phnom Penh"},
                headers=rec_a,
            ).status_code,
            403,
        )
        loc1_res = self.client.post(
            "/api/v1/locations",
            json={
                "province_city": "Phnom Penh",
                "district": "Chamkar Mon",
                "address_detail": "#12, Street 310, BKK 1",
            },
            headers=admin,
        )
        self.assertEqual(loc1_res.status_code, 201)
        loc1 = loc1_res.get_json()
        self.assertEqual(loc1["full_address"], "#12, Street 310, BKK 1, Chamkar Mon, Phnom Penh")

        loc2 = self.client.post(
            "/api/v1/locations",
            json={
                "province_city": "Siem Reap",
                "district": "Svay Dangkum",
                "address_detail": "Pub Street Area",
                "is_active": False,
            },
            headers=admin,
        ).get_json()

        # Filtering locations
        self.assertEqual(
            len(
                self.client.get(
                    "/api/v1/locations?province_city=Phnom&district=Chamkar", headers=rec_a
                ).get_json()["items"]
            ),
            1,
        )

        # Inactive location_id rejected on job creation
        self.assertEqual(
            self.client.post(
                "/api/v1/jobs",
                json={
                    "client_id": cli_id,
                    "agreement_id": agr_id,
                    "title": "Blocked Loc Job",
                    "location_id": loc2["id"],
                },
                headers=sales_a,
            ).status_code,
            400,
        )

        # Job created via location_id + custom address_detail override
        job1_res = self.client.post(
            "/api/v1/jobs",
            json={
                "client_id": cli_id,
                "agreement_id": agr_id,
                "title": "Backend Engineer",
                "location_id": loc1["id"],
                "address_detail": "#99, Street 310, BKK 1",
                "is_public": True,
            },
            headers=sales_a,
        )
        self.assertEqual(job1_res.status_code, 201)
        job1 = job1_res.get_json()
        self.assertEqual(job1["province_city"], "Phnom Penh")
        self.assertEqual(job1["district"], "Chamkar Mon")
        self.assertEqual(job1["address_detail"], "#99, Street 310, BKK 1")
        self.assertIn("Chamkar Mon", job1["location"])

        # Job created directly with province_city, district, address_detail
        job2 = self.client.post(
            "/api/v1/jobs",
            json={
                "client_id": cli_id,
                "agreement_id": agr_id,
                "title": "Sales Executive",
                "province_city": "Phnom Penh",
                "district": "Daun Penh",
                "address_detail": "Riverside Tower",
                "is_public": True,
            },
            headers=sales_a,
        ).get_json()
        self.assertEqual(job2["location"], "Riverside Tower, Daun Penh, Phnom Penh")

        # Approve both jobs -> filter internal & public jobs by province_city and district
        for j in (job1, job2):
            self.client.post(f"/api/v1/jobs/{j['id']}/submit", headers=sales_a)
            self.client.post(f"/api/v1/jobs/{j['id']}/approve", headers=manager)

        self.assertEqual(
            len(self.client.get("/api/v1/jobs?province_city=Phnom Penh", headers=sales_a).get_json()["items"]),
            2,
        )
        self.assertEqual(
            len(self.client.get("/api/v1/jobs?district=Daun Penh", headers=sales_a).get_json()["items"]),
            1,
        )
        pub_filtered = self.client.get(
            "/api/v1/public/jobs?province_city=Phnom Penh&district=Chamkar Mon"
        ).get_json()["items"]
        self.assertEqual(len(pub_filtered), 1)
        self.assertEqual(pub_filtered[0]["id"], job1["id"])
        self.assertEqual(pub_filtered[0]["district"], "Chamkar Mon")

        # Update job structured location and soft-delete/restore Location
        patched = self.client.patch(
            f"/api/v1/jobs/{job2['id']}",
            json={"district": "Toul Kork", "address_detail": "TK Avenue"},
            headers=manager,
        ).get_json()
        self.assertEqual(patched["district"], "Toul Kork")
        self.assertEqual(patched["location"], "TK Avenue, Toul Kork, Phnom Penh")

        self.assertEqual(
            self.client.delete(f"/api/v1/locations/{loc1['id']}", headers=admin).status_code, 200
        )
        self.assertEqual(
            len(self.client.get("/api/v1/locations/deleted", headers=admin).get_json()["items"]), 1
        )
        self.assertEqual(
            self.client.post(f"/api/v1/locations/{loc1['id']}/restore", headers=admin).status_code, 200
        )

    def test_recruiter_candidate_scope_and_ai_routes_removed(self) -> None:
        sales_a = self._headers("sales.a@agency.local", "Sales123!")
        manager = self._headers("manager@agency.local", "Manager123!")
        rec_a = self._headers("recruiter.a@agency.local", "Recruiter123!")
        rec_b = self._headers("recruiter.b@agency.local", "Recruiter123!")
        admin = self._headers("admin@agency.local", "Admin123!")

        # Removed AI endpoints return 404
        self.assertEqual(
            self.client.post("/api/v1/ai/jobs/generate", json={"title": "Eng"}, headers=admin).status_code,
            404,
        )
        self.assertEqual(
            self.client.post("/api/v1/ai/jobs/parse-files", json={"jd_text": "hi"}, headers=admin).status_code,
            404,
        )

        # Restrict recruiter's candidates permissions to 'assigned' scope to verify scoping
        from recrument_management_app.models.foundation import Permission, RolePermission

        with self.app.app_context():
            rec_role = Role.query.filter_by(name="recruiter").first()
            cand_perm_ids = [p.id for p in Permission.query.filter_by(resource="candidates").all()]
            for rp in RolePermission.query.filter(
                RolePermission.role_id == rec_role.id,
                RolePermission.permission_id.in_(cand_perm_ids),
            ).all():
                rp.scope = "assigned"
            db.session.commit()

        cli_id, agr_id = self._create_client_and_active_agreement(sales_a, manager, "Scope Co")
        job = self.client.post(
            "/api/v1/jobs",
            json={"client_id": cli_id, "agreement_id": agr_id, "title": "Scoped Backend Dev"},
            headers=sales_a,
        ).get_json()
        self.client.post(f"/api/v1/jobs/{job['id']}/submit", headers=sales_a)
        self.client.post(f"/api/v1/jobs/{job['id']}/approve", headers=manager)
        self.client.post(
            f"/api/v1/jobs/{job['id']}/assignments",
            json={"user_id": self.recruiter_a_id},
            headers=manager,
        )

        cand = self.client.post(
            "/api/v1/candidates",
            json={"full_name": "Scoped Candidate", "email": "scoped.cand@example.com"},
            headers=manager,
        ).get_json()
        self.client.post(
            "/api/v1/applications",
            json={"job_id": job["id"], "candidate_id": cand["id"]},
            headers=manager,
        )

        # Assigned recruiter A sees the candidate; unassigned recruiter B does not
        rec_a_items = self.client.get("/api/v1/candidates", headers=rec_a).get_json()["items"]
        self.assertEqual([c["id"] for c in rec_a_items], [cand["id"]])
        self.assertEqual(self.client.get(f"/api/v1/candidates/{cand['id']}", headers=rec_a).status_code, 200)

        rec_b_items = self.client.get("/api/v1/candidates", headers=rec_b).get_json()["items"]
        self.assertEqual(rec_b_items, [])
        self.assertEqual(self.client.get(f"/api/v1/candidates/{cand['id']}", headers=rec_b).status_code, 403)


if __name__ == "__main__":
    unittest.main()
