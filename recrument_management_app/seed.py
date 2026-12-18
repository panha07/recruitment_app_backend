"""Idempotent database seeding for roles, permissions, org structure, master data, and demo records."""

from datetime import date, datetime, timedelta, timezone

from recrument_management_app.extensions import db
from recrument_management_app.models.blog import BlogPost
from recrument_management_app.models.crm import (
    Agreement,
    Client,
    ClientContact,
    Lead,
    LeadActivity,
    Proposal,
)
from recrument_management_app.models.finance import (
    Commission,
    CommissionRule,
    CreditNote,
    Expense,
    Guarantee,
    GuaranteeClaim,
    Invoice,
    InvoiceItem,
    Payment,
)
from recrument_management_app.models.foundation import (
    Branch,
    Department,
    MasterData,
    Organization,
    Permission,
    Role,
    RolePermission,
    Team,
    User,
)
from recrument_management_app.models.operations import DomainEvent, Notification, Task
from recrument_management_app.models.recruitment import (
    Application,
    ApplicationHistory,
    Candidate,
    CandidateDocument,
    Job,
    JobAssignment,
    Location,
)
from recrument_management_app.models.selection import (
    Interview,
    InterviewFeedback,
    Offer,
    Placement,
)
from recrument_management_app.models.telegram import TelegramChannel

ALL_RESOURCES = (
    "settings",
    "staff",
    "leads",
    "clients",
    "agreements",
    "jobs",
    "candidates",
    "applications",
    "interviews",
    "offers",
    "placements",
    "invoices",
    "payments",
    "commissions",
    "reports",
)

# Section 21 Role & Permission Matrix: role -> list of (resource, action, scope)
DEFAULT_ROLE_MATRIX: dict[str, list[tuple[str, str, str]]] = {
    "admin": [(res, "full", "all") for res in ALL_RESOURCES],
    "manager": [
        ("staff", "manage", "team"),
        ("leads", "full", "all"),
        ("clients", "full", "all"),
        ("agreements", "approve", "all"),
        ("jobs", "approve", "all"),
        ("candidates", "full", "all"),
        ("applications", "full", "all"),
        ("interviews", "full", "all"),
        ("offers", "approve", "all"),
        ("placements", "full", "all"),
        ("invoices", "view", "all"),
        ("payments", "view", "all"),
        ("commissions", "approve", "all"),
        ("reports", "full", "all"),
    ],
    "sales": [
        ("leads", "manage", "assigned"),
        ("clients", "manage", "assigned"),
        ("agreements", "manage", "assigned"),
        ("jobs", "create", "assigned"),
        ("candidates", "limited", "assigned"),
        ("applications", "view", "assigned"),
        ("interviews", "view", "assigned"),
        ("offers", "limited", "assigned"),
        ("placements", "view", "assigned"),
        ("invoices", "view", "assigned"),
        ("payments", "limited", "assigned"),
        ("commissions", "view", "own"),
        ("reports", "view", "own"),
    ],
    "recruiter": [
        ("clients", "view", "all"),
        ("agreements", "limited", "all"),
        ("jobs", "manage", "assigned"),
        ("candidates", "manage", "all"),
        ("applications", "manage", "assigned"),
        ("interviews", "manage", "assigned"),
        ("offers", "manage", "assigned"),
        ("placements", "manage", "assigned"),
        ("commissions", "view", "own"),
        ("reports", "view", "own"),
    ],
    "finance": [
        ("clients", "view", "all"),
        ("agreements", "view", "all"),
        ("jobs", "view", "all"),
        ("placements", "view", "all"),
        ("invoices", "manage", "all"),
        ("payments", "manage", "all"),
        ("commissions", "manage", "all"),
        ("reports", "view", "all"),
    ],
    "client_portal": [],
    "candidate_portal": [],
}

DEFAULT_MASTER_DATA: list[tuple[str, str, str]] = [
    ("job_department", "TECH_ENGINEERING", "Tech & Engineering"),
    ("job_department", "PRODUCT_DESIGN", "Product & Design"),
    ("job_department", "SALES_BUSINESS_DEVELOPMENT", "Sales & Business Development"),
    ("job_department", "MARKETING_GROWTH", "Marketing & Growth"),
    ("job_department", "FINANCE_ACCOUNTING", "Finance & Accounting"),
    ("job_department", "HUMAN_RESOURCES", "Human Resources"),
    ("job_department", "OPERATIONS_SUPPLY_CHAIN", "Operations & Supply Chain"),
    ("job_department", "CUSTOMER_SUPPORT", "Customer Support"),
    ("job_department", "HEALTHCARE_MEDICAL", "Healthcare & Medical"),
    ("job_department", "HOSPITALITY_F_AND_B", "Hospitality & F&B"),
    ("job_department", "LEGAL_COMPLIANCE", "Legal & Compliance"),
    ("job_department", "CONSTRUCTION_REAL_ESTATE", "Construction & Real Estate"),
    ("industry", "IT", "Information Technology"),
    ("industry", "FINANCE", "Banking & Finance"),
    ("lead_source", "LINKEDIN", "LinkedIn"),
    ("lead_source", "REFERRAL", "Employee Referral"),
    ("lead_source", "WEBSITE", "Company Website"),
    ("skill", "PYTHON", "Python"),
    ("skill", "JAVA", "Java"),
    ("location", "PHNOM_PENH", "Phnom Penh"),
    ("location", "REMOTE", "Remote"),
]


def _get_or_create_permission(resource: str, action: str) -> Permission:
    perm = Permission.query.filter_by(resource=resource, action=action).first()
    if perm is None:
        perm = Permission(resource=resource, action=action)
        db.session.add(perm)
        db.session.flush()
    return perm


def seed_defaults(
    admin_email: str = "admin@agency.local",
    admin_password: str = "Admin123!",
) -> dict[str, int]:
    """Seed baseline organization, roles, permissions, master data, and admin user."""
    for role_name, entries in DEFAULT_ROLE_MATRIX.items():
        role = Role.query.filter_by(name=role_name).first()
        if role is None:
            role = Role(
                name=role_name,
                description=f"System {role_name.replace('_', ' ')} role",
                is_system=True,
            )
            db.session.add(role)
            db.session.flush()

        for resource, action, scope in entries:
            perm = _get_or_create_permission(resource, action)
            existing_rp = RolePermission.query.filter_by(
                role_id=role.id, permission_id=perm.id
            ).first()
            if existing_rp is None:
                db.session.add(
                    RolePermission(role_id=role.id, permission_id=perm.id, scope=scope)
                )

    org = Organization.query.first()
    if org is None:
        org = Organization(name="Default Recruitment Agency", currency="USD", default_tax_rate=0.0)
        db.session.add(org)
        db.session.flush()

    branch = Branch.query.filter_by(organization_id=org.id, code="HQ").first()
    if branch is None:
        branch = Branch(organization_id=org.id, name="Headquarters", code="HQ", location="Phnom Penh")
        db.session.add(branch)
        db.session.flush()

    for code, name in (("SALES", "Sales"), ("REC", "Recruitment"), ("FIN", "Finance")):
        if Department.query.filter_by(organization_id=org.id, code=code).first() is None:
            db.session.add(Department(organization_id=org.id, code=code, name=name))

    team = Team.query.filter_by(organization_id=org.id, name="Recruitment Team A").first()
    if team is None:
        team = Team(organization_id=org.id, branch_id=branch.id, name="Recruitment Team A")
        db.session.add(team)
        db.session.flush()

    for category, code, label in DEFAULT_MASTER_DATA:
        if MasterData.query.filter_by(category=category, code=code).first() is None:
            db.session.add(MasterData(category=category, code=code, label=label))

    admin_role = Role.query.filter_by(name="admin").first()
    admin_user = User.query.filter_by(email=admin_email).first()
    if admin_user is None and admin_role is not None:
        admin_user = User(
            organization_id=org.id,
            branch_id=branch.id,
            team_id=team.id,
            role_id=admin_role.id,
            email=admin_email,
            full_name="System Administrator",
            portal_type="staff",
            is_active=True,
        )
        admin_user.set_password(admin_password)
        db.session.add(admin_user)
        db.session.flush()

    db.session.commit()
    return {"organization_id": org.id, "branch_id": branch.id, "team_id": team.id}


def seed_demo_blog_posts(organization_id: int) -> int:
    """Add sample blog posts while preserving existing content and visibility."""
    samples = (
        (
            "company_activity", "Demo: Recruiter skills workshop",
            "A sample recap of a team workshop on structured interviews and candidate feedback.",
            "The sample agenda pairs interview practice with a review of how recruiters write feedback. "
            "Teams compare their notes against a shared scorecard and agree on what evidence to record.",
            True,
        ),
        (
            "company_activity", "Demo: Behind the scenes of a hiring kickoff",
            "A sample look at how recruiters and hiring teams define a role before opening applications.",
            "A kickoff covers the role's responsibilities, the skills candidates need on day one, "
            "and the interview stages. The team leaves with a shared brief and a point of contact for questions.",
            True,
        ),
        (
            "csr", "Demo: Career readiness clinic",
            "A sample CSR story about resume reviews and mock interviews for first-time job seekers.",
            "In this example, volunteers help participants turn school projects, internships, and community "
            "work into resume examples. Participants practice introducing themselves and answering interview questions.",
            True,
        ),
        (
            "csr", "Demo: Skills-based volunteering day",
            "A sample update about helping community organizations write clearer volunteer role descriptions.",
            "In this example, staff help community partners define each role's responsibilities, time commitment, "
            "and support available. The revised descriptions give volunteers enough information to decide whether to apply.",
            True,
        ),
        (
            "company_activity", "Demo: Staff onboarding story",
            "A draft outline for introducing the staff onboarding program.",
            "Add approved details on the first-week schedule, peer support, and the training new team members receive.",
            False,
        ),
        (
            "csr", "Demo: Community mentoring program",
            "A draft outline for a community mentoring announcement.",
            "Add the confirmed partner, mentoring dates, eligibility, and registration information before publishing.",
            False,
        ),
    )
    added = 0
    for offset, (category, title, summary, body, published) in enumerate(samples):
        if BlogPost.query.filter_by(organization_id=organization_id, category=category, title=title).first():
            continue
        db.session.add(BlogPost(
            organization_id=organization_id,
            category=category,
            title=title,
            summary=summary,
            body=body,
            published_at=datetime.now(timezone.utc) - timedelta(days=offset) if published else None,
        ))
        added += 1
    return added


def seed_demo_data() -> dict[str, int]:
    """Seed realistic idempotent sample clients, agreements, locations, public jobs, and candidates."""
    seed_defaults()

    admin_user = User.query.filter_by(email="admin@agency.local").first()
    recruiter_role = Role.query.filter_by(name="recruiter").first()
    candidate_role = Role.query.filter_by(name="candidate_portal").first()
    org = Organization.query.first()
    branch = Branch.query.first()
    team = Team.query.first()

    recruiter_user = User.query.filter_by(email="recruiter@agency.local").first()
    if recruiter_user is None and recruiter_role is not None and org is not None:
        recruiter_user = User(
            organization_id=org.id,
            branch_id=branch.id if branch else None,
            team_id=team.id if team else None,
            role_id=recruiter_role.id,
            email="recruiter@agency.local",
            full_name="Sokha Chan (Lead Recruiter)",
            portal_type="staff",
            is_active=True,
        )
        recruiter_user.set_password("Recruiter123!")
        db.session.add(recruiter_user)
        db.session.flush()

    actor_id = admin_user.id if admin_user else None

    # Locations across Cambodia
    demo_locations = [
        ("Phnom Penh", "Chamkar Mon", "Preah Norodom Blvd, Tonle Bassac"),
        ("Phnom Penh", "Daun Penh", "Sisowath Quay, Tech Hub Floor 8"),
        ("Phnom Penh", "Toul Kork", "Street 315, Corporate Tower"),
        ("Siem Reap", "Krong Siem Reap", "Charles De Gaulle Ave, Operations Hub"),
        ("Preah Sihanouk", "Krong Preah Sihanouk", "Ekareach St, Commercial Plaza"),
    ]
    loc_map: dict[tuple[str, str], Location] = {}
    for province_city, district, address_detail in demo_locations:
        loc = Location.query.filter_by(province_city=province_city, district=district).first()
        if loc is None:
            loc = Location(
                province_city=province_city,
                district=district,
                address_detail=address_detail,
                is_active=True,
            )
            db.session.add(loc)
            db.session.flush()
        loc_map[(province_city, district)] = loc

    # Clients + Agreements
    demo_clients = [
        {
            "code": "CLI-2026-0001",
            "name": "Wing Digital Solutions",
            "industry": "FinTech",
            "address": "Preah Norodom Blvd, Chamkar Mon, Phnom Penh",
            "contact": ("Vanna Keo", "vanna@wingdigital.example", "+855 12 345 101", "VP Engineering"),
            "agr_num": "AGR-2026-0001",
            "fee_type": "monthly_pct",
            "fee_value": 100.0,
        },
        {
            "code": "CLI-2026-0002",
            "name": "Mekong Cloud Systems",
            "industry": "Cloud & SaaS",
            "address": "Sisowath Quay, Daun Penh, Phnom Penh",
            "contact": ("Dara Sok", "dara@mekongcloud.example", "+855 12 345 202", "Head of Product"),
            "agr_num": "AGR-2026-0002",
            "fee_type": "annual_pct",
            "fee_value": 15.0,
        },
        {
            "code": "CLI-2026-0003",
            "name": "Bayon Retail Group",
            "industry": "E-Commerce & Logistics",
            "address": "Charles De Gaulle Ave, Siem Reap",
            "contact": ("Nary Lim", "nary@bayonretail.example", "+855 12 345 303", "Operations Director"),
            "agr_num": "AGR-2026-0003",
            "fee_type": "fixed",
            "fee_value": 1800.0,
        },
        {
            "code": "CLI-2026-0004",
            "name": "Angkor Capital Partners",
            "industry": "Banking & Finance",
            "address": "Street 315, Toul Kork, Phnom Penh",
            "contact": ("Bora Phan", "bora@angkorcapital.example", "+855 12 345 404", "CFO"),
            "agr_num": "AGR-2026-0004",
            "fee_type": "monthly_pct",
            "fee_value": 120.0,
        },
    ]

    client_agreements: dict[str, tuple[Client, Agreement]] = {}
    today = date.today()
    for item in demo_clients:
        client = Client.query.filter_by(code=item["code"]).first()
        if client is None:
            client = Client(
                code=item["code"],
                name=item["name"],
                industry=item["industry"],
                address=item["address"],
                account_manager_id=actor_id,
                status="active",
            )
            db.session.add(client)
            db.session.flush()

            cname, cemail, cphone, ctitle = item["contact"]
            db.session.add(
                ClientContact(
                    client_id=client.id,
                    name=cname,
                    email=cemail,
                    phone=cphone,
                    title=ctitle,
                    is_primary=True,
                )
            )

        agr = Agreement.query.filter_by(agreement_number=item["agr_num"], version=1).first()
        if agr is None:
            agr = Agreement(
                client_id=client.id,
                agreement_number=item["agr_num"],
                version=1,
                start_date=today - timedelta(days=30),
                expiry_date=today + timedelta(days=335),
                fee_type=item["fee_type"],
                fee_value=item["fee_value"],
                currency="USD",
                payment_terms_days=30,
                guarantee_days=90,
                replacement_policy="One free replacement within 90 calendar days of joining.",
                refund_policy="50% credit note if replacement cannot be filled within 30 days.",
                status="active",
                is_current=True,
                approved_by_id=actor_id,
                approved_at=datetime.now(timezone.utc),
                created_by_id=actor_id,
            )
            db.session.add(agr)
            db.session.flush()
        client_agreements[item["code"]] = (client, agr)

    # Public & Open Jobs
    demo_jobs = [
        {
            "job_code": "JOB-2026-0101",
            "client_code": "CLI-2026-0001",
            "title": "Senior Backend Engineer (Python / Flask)",
            "department": "Tech & Engineering",
            "employment_type": "full_time",
            "headcount": 2,
            "salary_min": 1800.0,
            "salary_max": 2600.0,
            "loc": ("Phnom Penh", "Chamkar Mon"),
            "experience_years": 4,
            "education_level": "bachelor",
            "language_skills": [
                {"language": "Khmer", "level": "Native"},
                {"language": "English", "level": "Fluent"},
            ],
            "required_skills": ["Python", "Flask", "PostgreSQL", "Docker", "REST APIs"],
            "priority": "high",
            "deadline": today + timedelta(days=27),
            "description": (
                "Design scalable REST APIs, maintain SQLAlchemy data pipelines, and collaborate across FinTech product squads.\n\n"
                "Job Requirements:\n"
                "- 4+ years building production Python services with Flask or FastAPI\n"
                "- Strong PostgreSQL query optimization & schema migration experience\n"
                "- Experience with Docker, CI/CD, and automated unit testing"
            ),
            "status": "open",
        },
        {
            "job_code": "JOB-2026-0104",
            "client_code": "CLI-2026-0002",
            "title": "Full-Stack Product Engineer (Next.js / TypeScript)",
            "department": "Tech & Engineering",
            "employment_type": "full_time",
            "headcount": 2,
            "salary_min": 1500.0,
            "salary_max": 2300.0,
            "loc": ("Phnom Penh", "Daun Penh"),
            "experience_years": 3,
            "education_level": "bachelor",
            "language_skills": [{"language": "English", "level": "Fluent"}],
            "required_skills": ["TypeScript", "React", "Next.js", "Tailwind CSS", "Node.js"],
            "priority": "high",
            "deadline": today + timedelta(days=42),
            "description": (
                "Build high-craft web applications, reusable design-system components, and responsive client portals.\n\n"
                "Job Requirements:\n"
                "- 3+ years with React and TypeScript in production\n"
                "- Familiarity with Next.js App Router, REST APIs, and accessibility\n"
                "- Strong product sensibility and clean component architecture"
            ),
            "status": "open",
        },
        {
            "job_code": "JOB-2026-0105",
            "client_code": "CLI-2026-0004",
            "title": "Senior Financial Controller",
            "department": "Finance & Accounting",
            "employment_type": "full_time",
            "headcount": 1,
            "salary_min": 2000.0,
            "salary_max": 2900.0,
            "loc": ("Phnom Penh", "Toul Kork"),
            "experience_years": 5,
            "education_level": "master",
            "language_skills": [
                {"language": "Khmer", "level": "Native"},
                {"language": "English", "level": "Fluent"},
            ],
            "required_skills": ["IFRS", "Tax Compliance", "Budgeting", "ERP", "Audit"],
            "priority": "urgent",
            "deadline": today + timedelta(days=47),
            "description": (
                "Lead monthly close, Cambodia tax filings, cash-flow forecasting, and board financial reporting for a fast-growing group.\n\n"
                "Job Requirements:\n"
                "- Bachelor's or Master's in Accounting/Finance; ACCA or CPA preferred\n"
                "- 5+ years managing full-cycle accounting and external audits\n"
                "- Fluent English and Khmer for regulatory & executive communication"
            ),
            "status": "in_progress",
        },
        {
            "job_code": "JOB-2026-0106",
            "client_code": "CLI-2026-0002",
            "title": "Product Designer (Design Systems & UX)",
            "department": "Product & Design",
            "employment_type": "full_time",
            "headcount": 1,
            "salary_min": 1300.0,
            "salary_max": 1950.0,
            "loc": ("Phnom Penh", "Daun Penh"),
            "experience_years": 3,
            "education_level": "bachelor",
            "language_skills": [{"language": "English", "level": "Fluent"}],
            "required_skills": ["Figma", "Design Systems", "User Research", "Prototyping"],
            "priority": "medium",
            "deadline": today + timedelta(days=24),
            "description": (
                "Own end-to-end UX discovery, high-fidelity Figma component libraries, and usability testing across B2B workflows.\n\n"
                "Job Requirements:\n"
                "- Portfolio demonstrating B2B or SaaS product design impact\n"
                "- Mastery of Figma variables, auto-layout, and design tokens\n"
                "- Collaborative mindset working closely with engineers"
            ),
            "status": "open",
        },
        {
            "job_code": "JOB-2026-0107",
            "client_code": "CLI-2026-0003",
            "title": "Regional Operations & Logistics Coordinator",
            "department": "Operations & Supply Chain",
            "employment_type": "full_time",
            "headcount": 2,
            "salary_min": 950.0,
            "salary_max": 1400.0,
            "loc": ("Siem Reap", "Krong Siem Reap"),
            "experience_years": 2,
            "education_level": "bachelor",
            "language_skills": [
                {"language": "Khmer", "level": "Native"},
                {"language": "English", "level": "Business"},
            ],
            "required_skills": ["Supply Chain", "Vendor SLA", "Inventory", "Excel"],
            "priority": "medium",
            "deadline": today + timedelta(days=37),
            "description": (
                "Coordinate regional warehouse dispatch, carrier SLAs, and inventory accuracy across northern Cambodia hubs.\n\n"
                "Job Requirements:\n"
                "- 2+ years in logistics, fulfillment, or retail operations\n"
                "- Strong analytical tracking in Excel or ERP systems\n"
                "- Comfortable coordinating cross-provincial teams"
            ),
            "status": "open",
        },
        {
            "job_code": "JOB-2026-0108",
            "client_code": "CLI-2026-0003",
            "title": "Enterprise B2B Sales Executive",
            "department": "Sales & Business Development",
            "employment_type": "contract",
            "headcount": 1,
            "salary_min": 1100.0,
            "salary_max": 1700.0,
            "loc": ("Preah Sihanouk", "Krong Preah Sihanouk"),
            "experience_years": 3,
            "education_level": "bachelor",
            "language_skills": [
                {"language": "Khmer", "level": "Native"},
                {"language": "English", "level": "Fluent"},
                {"language": "Chinese (Mandarin)", "level": "Conversational"},
            ],
            "required_skills": ["B2B Sales", "Account Management", "Proposal Writing", "CRM"],
            "priority": "high",
            "deadline": today + timedelta(days=57),
            "description": (
                "Grow commercial partnerships along the coastal corridor, manage client onboarding, and deliver quarterly revenue targets.\n\n"
                "Job Requirements:\n"
                "- 3+ years in B2B account management or enterprise sales\n"
                "- Track record of closing service agreements and retaining key accounts\n"
                "- English & Khmer fluency; Mandarin is a strong plus"
            ),
            "status": "open",
        },
    ]

    seeded_jobs: list[Job] = []
    for item in demo_jobs:
        job = Job.query.filter_by(job_code=item["job_code"]).first()
        if job is None:
            client, agr = client_agreements[item["client_code"]]
            loc = loc_map[item["loc"]]
            job = Job(
                job_code=item["job_code"],
                client_id=client.id,
                agreement_id=agr.id,
                title=item["title"],
                department=item["department"],
                employment_type=item["employment_type"],
                headcount=item["headcount"],
                salary_min=item["salary_min"],
                salary_max=item["salary_max"],
                currency="USD",
                location_id=loc.id,
                province_city=loc.province_city,
                district=loc.district,
                address_detail=loc.address_detail,
                location=f"{loc.province_city} · {loc.district}",
                experience_years=item["experience_years"],
                gender="both",
                education_level=item["education_level"],
                language_skills_json=item["language_skills"],
                required_skills_json=item["required_skills"],
                priority=item["priority"],
                deadline=item["deadline"],
                description=item["description"],
                status=item["status"],
                is_public=True,
                created_by_id=actor_id,
                approved_by_id=actor_id,
                approved_at=datetime.now(timezone.utc),
            )
            db.session.add(job)
            db.session.flush()
            if recruiter_user is not None:
                db.session.add(
                    JobAssignment(
                        job_id=job.id,
                        user_id=recruiter_user.id,
                        assignment_role="recruiter",
                        assigned_by_id=actor_id,
                    )
                )
        seeded_jobs.append(job)

    # Sample Candidate + Portal User (candidate@agency.local / Candidate123!)
    demo_candidates = [
        {
            "code": "CAN-2026-0001",
            "full_name": "Rithy Meas",
            "email": "candidate@agency.local",
            "phone": "+85512900101",
            "location": "Phnom Penh · Chamkar Mon",
            "current_position": "Backend Developer",
            "current_company": "Kampuchea Labs",
            "experience_years": 4,
            "skills": ["Python", "Flask", "PostgreSQL", "Docker"],
            "expected_salary": 2200.0,
            "portal_password": "Candidate123!",
        },
        {
            "code": "CAN-2026-0002",
            "full_name": "Sreymom Pich",
            "email": "sreymom.pich@example.com",
            "phone": "+85512900202",
            "location": "Phnom Penh · Daun Penh",
            "current_position": "UI/UX Designer",
            "current_company": "Tonle Tech",
            "experience_years": 3,
            "skills": ["Figma", "Design Systems", "Prototyping", "User Research"],
            "expected_salary": 1700.0,
            "portal_password": None,
        },
    ]

    for citem in demo_candidates:
        cand = Candidate.query.filter_by(email=citem["email"]).first()
        if cand is None:
            cand = Candidate(
                code=citem["code"],
                full_name=citem["full_name"],
                email=citem["email"],
                phone=citem["phone"],
                location=citem["location"],
                current_position=citem["current_position"],
                current_company=citem["current_company"],
                experience_years=citem["experience_years"],
                skills_json=citem["skills"],
                expected_salary=citem["expected_salary"],
                notice_period_days=30,
                source="WEBSITE",
                consent_given=True,
                consent_at=datetime.now(timezone.utc),
                status="active",
                created_by_id=actor_id,
            )
            db.session.add(cand)
            db.session.flush()

        if citem["portal_password"] and candidate_role is not None and org is not None:
            if User.query.filter_by(email=citem["email"]).first() is None:
                cuser = User(
                    organization_id=org.id,
                    role_id=candidate_role.id,
                    email=citem["email"],
                    full_name=citem["full_name"],
                    portal_type="candidate",
                    candidate_id=cand.id,
                    is_active=True,
                )
                cuser.set_password(citem["portal_password"])
                db.session.add(cuser)
                db.session.flush()

        if seeded_jobs:
            target_job = seeded_jobs[0] if citem["code"] == "CAN-2026-0001" else seeded_jobs[3]
            if Application.query.filter_by(job_id=target_job.id, candidate_id=cand.id).first() is None:
                app_rec = Application(
                    job_id=target_job.id,
                    candidate_id=cand.id,
                    assigned_recruiter_id=recruiter_user.id if recruiter_user else actor_id,
                    stage="shortlisted" if citem["code"] == "CAN-2026-0001" else "screening",
                    evaluation_notes="Strong alignment with technical stack and experience band.",
                    created_by_id=actor_id,
                )
                db.session.add(app_rec)
                db.session.flush()
                db.session.add(
                    ApplicationHistory(
                        application_id=app_rec.id,
                        from_stage=None,
                        to_stage=app_rec.stage,
                        changed_by_id=actor_id,
                        notes="Seeded demo application",
                    )
                )

    blog_posts_added = seed_demo_blog_posts(org.id) if org is not None else 0
    db.session.commit()
    return {
        "blog_posts_added": blog_posts_added,
        "clients": Client.query.count(),
        "agreements": Agreement.query.count(),
        "locations": Location.query.count(),
        "jobs": Job.query.count(),
        "candidates": Candidate.query.count(),
        "applications": Application.query.count(),
    }


_BULK_JOB_TEMPLATES: tuple[dict[str, object], ...] = (
    {
        "department": "Tech & Engineering",
        "roles": (
            "Backend Engineer (Python / Flask)",
            "Full-Stack Engineer (Next.js / TypeScript)",
            "DevOps & Cloud Platform Engineer",
            "Mobile Engineer (Flutter / React Native)",
            "QA Automation Engineer",
            "Data Engineer (PostgreSQL / ETL)",
        ),
        "skills": ("Python", "TypeScript", "PostgreSQL", "Docker", "REST APIs", "CI/CD"),
        "salary_band": (1200.0, 2800.0),
    },
    {
        "department": "Product & Design",
        "roles": (
            "Product Designer (Design Systems)",
            "UX Researcher & Journey Strategist",
            "Technical Product Manager",
            "UI/UX Designer (Mobile & Web)",
        ),
        "skills": ("Figma", "Design Systems", "User Research", "Prototyping", "Product Strategy"),
        "salary_band": (1000.0, 2400.0),
    },
    {
        "department": "Sales & Business Development",
        "roles": (
            "Enterprise B2B Sales Executive",
            "Key Account Manager",
            "Business Development Lead",
            "Partnership & Channel Specialist",
        ),
        "skills": ("B2B Sales", "Account Management", "CRM", "Negotiation", "Proposal Writing"),
        "salary_band": (800.0, 2000.0),
    },
    {
        "department": "Marketing & Growth",
        "roles": (
            "Digital Marketing Specialist",
            "Performance & Paid Media Manager",
            "Brand & Content Strategist",
            "SEO & Growth Analyst",
        ),
        "skills": ("Digital Marketing", "SEO", "Content Strategy", "Analytics", "Paid Social"),
        "salary_band": (700.0, 1750.0),
    },
    {
        "department": "Finance & Accounting",
        "roles": (
            "Financial Controller",
            "Senior Tax & Compliance Accountant",
            "FP&A Analyst",
            "Accounts Receivable & Billing Specialist",
        ),
        "skills": ("IFRS", "Tax Compliance", "Budgeting", "ERP", "Financial Modeling"),
        "salary_band": (900.0, 2600.0),
    },
    {
        "department": "Human Resources",
        "roles": (
            "HR Business Partner",
            "Talent Acquisition Specialist",
            "Compensation & Benefits Lead",
            "People Operations Coordinator",
        ),
        "skills": ("Talent Acquisition", "Employee Relations", "Payroll", "HRIS", "Labor Law"),
        "salary_band": (750.0, 1900.0),
    },
    {
        "department": "Operations & Supply Chain",
        "roles": (
            "Supply Chain Operations Lead",
            "Logistics & Warehouse Coordinator",
            "Procurement Specialist",
            "Fleet & Dispatch Supervisor",
        ),
        "skills": ("Supply Chain", "Vendor SLA", "Inventory", "Procurement", "Excel"),
        "salary_band": (800.0, 2100.0),
    },
    {
        "department": "Customer Support",
        "roles": (
            "Customer Success Manager",
            "Technical Support Specialist",
            "Client Onboarding Coordinator",
        ),
        "skills": ("Customer Success", "CRM", "SLA Management", "Troubleshooting"),
        "salary_band": (550.0, 1300.0),
    },
    {
        "department": "Healthcare & Medical",
        "roles": (
            "Clinic Operations Coordinator",
            "Medical Affairs Officer",
            "Registered Pharmacist",
        ),
        "skills": ("Healthcare Operations", "Regulatory Compliance", "Patient Care", "QA"),
        "salary_band": (850.0, 2100.0),
    },
    {
        "department": "Hospitality & F&B",
        "roles": (
            "Hotel Operations Manager",
            "F&B Outlet Supervisor",
            "Guest Experience Lead",
        ),
        "skills": ("Hospitality", "F&B Operations", "Staff Scheduling", "Service Excellence"),
        "salary_band": (650.0, 1800.0),
    },
    {
        "department": "Legal & Compliance",
        "roles": (
            "Corporate Legal Counsel",
            "AML & Regulatory Compliance Officer",
            "Contract Specialist",
        ),
        "skills": ("Contract Review", "Corporate Law", "AML", "Risk Assessment"),
        "salary_band": (1100.0, 2700.0),
    },
    {
        "department": "Construction & Real Estate",
        "roles": (
            "Civil Site Engineer",
            "Quantity Surveyor",
            "Commercial Property Manager",
        ),
        "skills": ("AutoCAD", "Project Management", "Cost Estimation", "Site Supervision"),
        "salary_band": (950.0, 2300.0),
    },
)


def seed_bulk_jobs(count: int = 500) -> dict[str, int]:
    """Idempotently seed `count` realistic job records for load, filter, and pagination testing."""
    count = max(1, int(count))
    seed_demo_data()

    admin_user = User.query.filter_by(email="admin@agency.local").first()
    recruiter_user = User.query.filter_by(email="recruiter@agency.local").first()
    actor_id = admin_user.id if admin_user else None

    extra_locations = (
        ("Phnom Penh", "Sen Sok", "Russian Federation Blvd, Sen Sok"),
        ("Phnom Penh", "Boeung Keng Kang", "Street 51, BKK1"),
        ("Battambang", "Krong Battambang", "National Road 5, Central Hub"),
        ("Kandal", "Ta Khmau", "Riverside Commercial District"),
    )
    for province_city, district, address_detail in extra_locations:
        if Location.query.filter_by(province_city=province_city, district=district).first() is None:
            db.session.add(
                Location(
                    province_city=province_city,
                    district=district,
                    address_detail=address_detail,
                    is_active=True,
                )
            )
    db.session.flush()

    locations = Location.query.filter_by(is_active=True).order_by(Location.id.asc()).all()
    clients = Client.query.order_by(Client.id.asc()).all()
    agreements_by_client: dict[int, Agreement] = {}
    for agr in Agreement.query.filter_by(is_current=True).order_by(Agreement.id.asc()).all():
        agreements_by_client.setdefault(agr.client_id, agr)
    valid_clients = [c for c in clients if c.id in agreements_by_client]
    if not valid_clients or not locations:
        raise RuntimeError("Baseline clients, agreements, and locations are required before seeding jobs.")

    existing_codes = {code for (code,) in db.session.query(Job.job_code).all()}
    seniorities = ("Junior", "Mid-Level", "Senior", "Lead", "Principal", "Manager")
    employment_types = ("full_time", "full_time", "full_time", "contract", "part_time")
    priorities = ("low", "medium", "medium", "high", "urgent")
    statuses = (
        "open",
        "open",
        "open",
        "open",
        "open",
        "open",
        "in_progress",
        "in_progress",
        "pending_approval",
        "draft",
        "offline",
    )
    education_levels = ("bachelor", "bachelor", "master", "associate")
    today = date.today()
    now_utc = datetime.now(timezone.utc)

    new_jobs: list[Job] = []
    for idx in range(count):
        job_code = f"JOB-2026-{1001 + idx:04d}"
        if job_code in existing_codes:
            continue

        tpl = _BULK_JOB_TEMPLATES[idx % len(_BULK_JOB_TEMPLATES)]
        roles = tpl["roles"]
        skills = tpl["skills"]
        min_band, max_band = tpl["salary_band"]  # type: ignore[misc]
        department = str(tpl["department"])
        role_title = str(roles[(idx // len(_BULK_JOB_TEMPLATES)) % len(roles)])  # type: ignore[index]
        seniority = seniorities[idx % len(seniorities)]
        title = f"{seniority} {role_title}"

        client = valid_clients[idx % len(valid_clients)]
        agreement = agreements_by_client[client.id]
        loc = locations[idx % len(locations)]
        status = statuses[idx % len(statuses)]
        is_public = status in ("open", "in_progress")
        exp_years = (idx % 7) + (1 if seniority in ("Senior", "Lead", "Principal", "Manager") else 0)
        salary_min = round(float(min_band) + (idx % 5) * 100.0, 2)
        salary_max = round(max(salary_min + 400.0, float(max_band) + (idx % 4) * 150.0), 2)
        skill_list = list(skills[: 3 + (idx % max(1, len(skills) - 2))])  # type: ignore[index]
        lang_skills = (
            [{"language": "Khmer", "level": "Native"}, {"language": "English", "level": "Fluent"}]
            if idx % 3 != 0
            else [{"language": "English", "level": "Fluent"}]
        )

        job = Job(
            job_code=job_code,
            client_id=client.id,
            agreement_id=agreement.id,
            title=title[:180],
            department=department,
            employment_type=employment_types[idx % len(employment_types)],
            headcount=1 + (idx % 3),
            salary_min=salary_min,
            salary_max=salary_max,
            currency="USD",
            location_id=loc.id,
            province_city=loc.province_city,
            district=loc.district,
            address_detail=loc.address_detail,
            location=f"{loc.province_city} · {loc.district}",
            experience_years=exp_years,
            gender="both",
            education_level=education_levels[idx % len(education_levels)],
            language_skills_json=lang_skills,
            required_skills_json=skill_list,
            priority=priorities[idx % len(priorities)],
            deadline=today + timedelta(days=14 + (idx % 60)),
            description=(
                f"Join {client.name} in {loc.province_city} as {title} within the {department} team.\n\n"
                "Job Requirements:\n"
                f"- {exp_years}+ years of relevant experience in {department}\n"
                f"- Practical proficiency with {', '.join(skill_list)}\n"
                "- Strong cross-functional communication and ownership"
            ),
            status=status,
            is_public=is_public,
            created_by_id=actor_id,
            approved_by_id=actor_id if status in ("open", "in_progress", "offline") else None,
            approved_at=now_utc if status in ("open", "in_progress", "offline") else None,
        )
        new_jobs.append(job)

    if new_jobs:
        db.session.add_all(new_jobs)
        db.session.flush()
        if recruiter_user is not None:
            db.session.add_all(
                [
                    JobAssignment(
                        job_id=job.id,
                        user_id=recruiter_user.id,
                        assignment_role="recruiter",
                        assigned_by_id=actor_id,
                    )
                    for job in new_jobs
                ]
            )
    db.session.commit()
    return {
        "created": len(new_jobs),
        "total_jobs": Job.query.count(),
        "public_jobs": Job.query.filter_by(is_public=True).count(),
    }


def _ensure_user(
    *,
    email: str,
    full_name: str,
    role_name: str,
    portal_type: str,
    password: str,
    org_id: int,
    branch_id: int | None,
    team_id: int | None,
    client_id: int | None = None,
) -> User:
    user = User.query.filter_by(email=email).first()
    if user is not None:
        return user
    role = Role.query.filter_by(name=role_name).first()
    user = User(
        organization_id=org_id,
        branch_id=branch_id,
        team_id=team_id,
        role_id=role.id if role else None,
        email=email,
        full_name=full_name,
        portal_type=portal_type,
        client_id=client_id,
        is_active=True,
    )
    user.set_password(password)
    db.session.add(user)
    db.session.flush()
    return user


def seed_extended_demo_data() -> dict[str, int]:
    """Idempotently populate CRM, ATS pipeline, selection, finance, operations, and Telegram tables."""
    seed_demo_data()

    org = Organization.query.first()
    branch = Branch.query.first()
    team = Team.query.first()
    admin_user = User.query.filter_by(email="admin@agency.local").first()
    recruiter_user = User.query.filter_by(email="recruiter@agency.local").first()
    if org is None or admin_user is None:
        return {}

    actor_id = admin_user.id
    recruiter_id = recruiter_user.id if recruiter_user else actor_id
    now_utc = datetime.now(timezone.utc)
    today = date.today()

    first_client = Client.query.filter_by(code="CLI-2026-0001").first() or Client.query.first()
    manager_user = _ensure_user(
        email="manager@agency.local",
        full_name="Piseth Kem (Recruitment Manager)",
        role_name="manager",
        portal_type="staff",
        password="Manager123!",
        org_id=org.id,
        branch_id=branch.id if branch else None,
        team_id=team.id if team else None,
    )
    sales_user = _ensure_user(
        email="sales@agency.local",
        full_name="DaraVuth Heng (Account Executive)",
        role_name="sales",
        portal_type="staff",
        password="Sales123!",
        org_id=org.id,
        branch_id=branch.id if branch else None,
        team_id=team.id if team else None,
    )
    _ensure_user(
        email="finance@agency.local",
        full_name="Malis Tep (Finance Officer)",
        role_name="finance",
        portal_type="staff",
        password="Finance123!",
        org_id=org.id,
        branch_id=branch.id if branch else None,
        team_id=team.id if team else None,
    )
    if first_client is not None:
        _ensure_user(
            email="client@wingdigital.example",
            full_name="Vanna Keo (Wing Digital)",
            role_name="client_portal",
            portal_type="client",
            password="Client123!",
            org_id=org.id,
            branch_id=branch.id if branch else None,
            team_id=team.id if team else None,
            client_id=first_client.id,
        )

    # Leads, Lead Activities, Proposals
    angkor_client = Client.query.filter_by(code="CLI-2026-0004").first()
    lead_specs = [
        ("LED-2026-0001", "Phnom Penh Logistics Hub", "Kosal Chea", "kosal@pplogistics.example", "+855 12 710 101", "E-Commerce & Logistics", "referral", "new", None),
        ("LED-2026-0002", "Chaktomuk Microfinance", "Sophea Nhem", "sophea@chaktomuk.example", "+855 12 710 202", "Banking & Finance", "website", "contacted", None),
        ("LED-2026-0003", "Tonle Health Network", "Ratha Keo", "ratha@tonlehealth.example", "+855 12 710 303", "Healthcare & Medical", "linkedin", "qualified", None),
        ("LED-2026-0004", "Angkor Capital Partners", "Bora Phan", "bora@angkorcapital.example", "+855 12 345 404", "Banking & Finance", "outbound", "converted", angkor_client.id if angkor_client else None),
    ]
    leads_by_code: dict[str, Lead] = {}
    for code, company, contact, email, phone, industry, source, status, conv_id in lead_specs:
        lead = Lead.query.filter_by(code=code).first()
        if lead is None:
            lead = Lead(
                code=code,
                company_name=company,
                contact_name=contact,
                email=email,
                phone=phone,
                industry=industry,
                source=source,
                status=status,
                next_follow_up_at=now_utc + timedelta(days=3),
                assigned_to_id=sales_user.id,
                created_by_id=actor_id,
                converted_client_id=conv_id,
            )
            db.session.add(lead)
            db.session.flush()
            db.session.add(
                LeadActivity(
                    lead_id=lead.id,
                    user_id=sales_user.id,
                    activity_type="call" if status in ("new", "contacted") else "meeting",
                    summary=f"Initial discovery discussion with {contact} at {company}.",
                    scheduled_at=now_utc - timedelta(days=2),
                    completed_at=now_utc - timedelta(days=2),
                )
            )
            if status in ("qualified", "converted"):
                db.session.add(
                    Proposal(
                        lead_id=lead.id,
                        version=1,
                        fee_type="monthly_pct",
                        fee_value=110.0,
                        currency="USD",
                        payment_terms_days=30,
                        guarantee_days=90,
                        terms_text="Standard permanent placement fee with 90-day replacement guarantee.",
                        status="accepted" if status == "converted" else "sent",
                        created_by_id=sales_user.id,
                    )
                )
        leads_by_code[code] = lead

    # Extra Candidates + Candidate Documents
    extra_candidates = [
        ("CAN-2026-0003", "Vicheka Touch", "vicheka.touch@example.com", "+85512900303", "Phnom Penh · Toul Kork", "Senior Accountant", "Mekong Audit", 6, ["IFRS", "Tax Compliance", "Budgeting", "ERP"], 2400.0),
        ("CAN-2026-0004", "Channary Ly", "channary.ly@example.com", "+85512900404", "Phnom Penh · Daun Penh", "Full-Stack Engineer", "KhmTech", 4, ["TypeScript", "React", "Next.js", "Node.js"], 1950.0),
        ("CAN-2026-0005", "Visal Ouk", "visal.ouk@example.com", "+85512900505", "Siem Reap · Krong Siem Reap", "Operations Supervisor", "Angkor Supply", 5, ["Supply Chain", "Vendor SLA", "Inventory", "Excel"], 1250.0),
        ("CAN-2026-0006", "Dalin Khiev", "dalin.khiev@example.com", "+85512900606", "Preah Sihanouk · Krong Preah Sihanouk", "B2B Account Executive", "Port Commerce", 4, ["B2B Sales", "Account Management", "CRM"], 1500.0),
        ("CAN-2026-0007", "Panhavuth Sun", "panhavuth.sun@example.com", "+85512900707", "Phnom Penh · Chamkar Mon", "DevOps Engineer", "Apsara Cloud", 5, ["Docker", "PostgreSQL", "Python", "CI/CD"], 2300.0),
        ("CAN-2026-0008", "Kunthea Mao", "kunthea.mao@example.com", "+85512900808", "Phnom Penh · Daun Penh", "Digital Marketing Lead", "Silk Media", 4, ["Digital Marketing", "SEO", "Analytics"], 1350.0),
    ]
    candidates_by_code: dict[str, Candidate] = {
        c.code: c for c in Candidate.query.all()
    }
    for code, full_name, email, phone, location, pos, company, exp, skills, exp_sal in extra_candidates:
        cand = Candidate.query.filter_by(email=email).first()
        if cand is None:
            cand = Candidate(
                code=code,
                full_name=full_name,
                email=email,
                phone=phone,
                location=location,
                current_position=pos,
                current_company=company,
                experience_years=exp,
                skills_json=skills,
                expected_salary=exp_sal,
                notice_period_days=30,
                source="WEBSITE",
                consent_given=True,
                consent_at=now_utc - timedelta(days=10),
                status="active",
                created_by_id=recruiter_id,
            )
            db.session.add(cand)
            db.session.flush()
        candidates_by_code[code] = cand
        if CandidateDocument.query.filter_by(candidate_id=cand.id).first() is None:
            db.session.add(
                CandidateDocument(
                    candidate_id=cand.id,
                    doc_type="cv",
                    filename=f"{code}_{full_name.replace(' ', '_')}_CV.pdf",
                    storage_key=f"seed/{code.lower()}_cv.pdf",
                    uploaded_by_id=recruiter_id,
                )
            )

    # Applications across pipeline stages + Interviews + Feedback + Offers + Placements
    jobs_by_code = {
        j.job_code: j
        for j in Job.query.filter(
            Job.job_code.in_(
                ["JOB-2026-0101", "JOB-2026-0104", "JOB-2026-0105", "JOB-2026-0106", "JOB-2026-0107", "JOB-2026-0108"]
            )
        ).all()
    }
    app_specs = [
        ("JOB-2026-0105", "CAN-2026-0003", "placed", "Strong IFRS and audit leadership."),
        ("JOB-2026-0104", "CAN-2026-0004", "placed", "Excellent Next.js and TypeScript portfolio."),
        ("JOB-2026-0107", "CAN-2026-0005", "offered", "Operations panel approved offer."),
        ("JOB-2026-0108", "CAN-2026-0006", "interviewing", "Client interview scheduled this week."),
        ("JOB-2026-0101", "CAN-2026-0007", "submitted", "Strong cloud and PostgreSQL background."),
        ("JOB-2026-0104", "CAN-2026-0008", "applied", "Inbound candidate profile under review."),
    ]
    apps_by_key: dict[tuple[str, str], Application] = {}
    for job_code, cand_code, stage, notes in app_specs:
        job = jobs_by_code.get(job_code)
        cand = candidates_by_code.get(cand_code)
        if job is None or cand is None:
            continue
        app_rec = Application.query.filter_by(job_id=job.id, candidate_id=cand.id).first()
        if app_rec is None:
            app_rec = Application(
                job_id=job.id,
                candidate_id=cand.id,
                assigned_recruiter_id=recruiter_id,
                stage=stage,
                evaluation_notes=notes,
                is_client_visible=stage in ("shortlisted", "submitted", "interviewing", "offered", "accepted", "placed"),
                created_by_id=recruiter_id,
            )
            db.session.add(app_rec)
            db.session.flush()
            db.session.add(
                ApplicationHistory(
                    application_id=app_rec.id,
                    from_stage=None,
                    to_stage=stage,
                    changed_by_id=recruiter_id,
                    notes=notes,
                )
            )
        apps_by_key[(job_code, cand_code)] = app_rec

    # Interviews & Feedback
    interview_specs = [
        ("JOB-2026-0105", "CAN-2026-0003", "management", "onsite", -18, "completed", "passed", 4.7, "pass", "Confident technical controller with clean audit track record."),
        ("JOB-2026-0104", "CAN-2026-0004", "technical", "online", -12, "completed", "passed", 4.5, "pass", "Strong architecture instincts and live coding clarity."),
        ("JOB-2026-0108", "CAN-2026-0006", "management", "online", 2, "scheduled", "pending", None, "hold", ""),
        ("JOB-2026-0101", "CAN-2026-0007", "hr", "online", 1, "scheduled", "pending", 4.1, "pass", "Good communication and notice period alignment."),
    ]
    for job_code, cand_code, rnd, itype, day_offset, istatus, result, score, rec, comment in interview_specs:
        app_rec = apps_by_key.get((job_code, cand_code))
        if app_rec is None:
            continue
        iv = Interview.query.filter_by(application_id=app_rec.id, round_name=rnd).first()
        if iv is None:
            job = jobs_by_code[job_code]
            contact = ClientContact.query.filter_by(client_id=job.client_id).first()
            iv = Interview(
                application_id=app_rec.id,
                round_name=rnd,
                interview_type=itype,
                scheduled_at=now_utc + timedelta(days=day_offset),
                timezone="Asia/Phnom_Penh",
                location_or_link="https://meet.example.com/first-solutions" if itype == "online" else "Client Head Office, Phnom Penh",
                interviewer_names_json=[manager_user.full_name, contact.name if contact else "Hiring Lead"],
                client_contact_id=contact.id if contact else None,
                contact_name=contact.name if contact else "",
                contact_phone=contact.phone if contact else "",
                contact_position=contact.title if contact else "",
                status=istatus,
                result=result,
                created_by_id=recruiter_id,
            )
            db.session.add(iv)
            db.session.flush()
            if score is not None:
                db.session.add(
                    InterviewFeedback(
                        interview_id=iv.id,
                        reviewer_user_id=manager_user.id,
                        score=score,
                        recommendation=rec,
                        comments=comment,
                        is_internal=True,
                    )
                )

    # Offers
    offer_specs = [
        ("JOB-2026-0105", "CAN-2026-0003", 2500.0, "accepted", -14),
        ("JOB-2026-0104", "CAN-2026-0004", 2000.0, "accepted", -8),
        ("JOB-2026-0107", "CAN-2026-0005", 1300.0, "sent", 14),
    ]
    for job_code, cand_code, salary, ostatus, join_offset in offer_specs:
        app_rec = apps_by_key.get((job_code, cand_code))
        if app_rec is None:
            continue
        if Offer.query.filter_by(application_id=app_rec.id, version=1).first() is None:
            db.session.add(
                Offer(
                    application_id=app_rec.id,
                    version=1,
                    offered_salary=salary,
                    currency="USD",
                    benefits_json={"health_insurance": True, "annual_leave_days": 18},
                    proposed_joining_date=today + timedelta(days=join_offset),
                    expiry_date=today + timedelta(days=max(join_offset + 5, 7)),
                    status=ostatus,
                    is_current=True,
                    approved_by_id=manager_user.id,
                    approved_at=now_utc - timedelta(days=15),
                    created_by_id=recruiter_id,
                )
            )

    # Placements, Guarantees, Claims, Invoices, Payments, Credit Notes, Commissions
    recruiter_rule = CommissionRule.query.filter_by(name="Standard Recruiter Placement 10%").first()
    if recruiter_rule is None:
        recruiter_rule = CommissionRule(
            name="Standard Recruiter Placement 10%",
            role_type="recruiter",
            rate_pct=10.0,
            trigger_event="paid",
            is_active=True,
        )
        db.session.add(recruiter_rule)
        db.session.flush()
    if CommissionRule.query.filter_by(name="Account Executive Commission 5%").first() is None:
        db.session.add(
            CommissionRule(
                name="Account Executive Commission 5%",
                role_type="sales",
                rate_pct=5.0,
                trigger_event="paid",
                is_active=True,
            )
        )
        db.session.flush()

    placement_specs = [
        ("PLC-2026-0001", "JOB-2026-0105", "CAN-2026-0003", 2500.0, 3000.0, -95, "completed", "INV-2026-0001", "paid", 3000.0, "PAY-2026-0001"),
        ("PLC-2026-0002", "JOB-2026-0104", "CAN-2026-0004", 2000.0, 3600.0, -10, "active", "INV-2026-0002", "partially_paid", 1800.0, "PAY-2026-0002"),
    ]
    for pcode, job_code, cand_code, salary, fee, join_offset, gstatus, inv_num, inv_status, paid_amt, pay_num in placement_specs:
        app_rec = apps_by_key.get((job_code, cand_code))
        if app_rec is None:
            continue
        job = jobs_by_code[job_code]
        plc = Placement.query.filter_by(placement_code=pcode).first()
        if plc is None:
            plc = Placement(
                placement_code=pcode,
                application_id=app_rec.id,
                job_id=job.id,
                client_id=job.client_id,
                candidate_id=app_rec.candidate_id,
                recruiter_id=recruiter_id,
                agreed_salary=salary,
                calculated_fee=fee,
                currency="USD",
                joining_date=today + timedelta(days=join_offset),
                joining_evidence="Signed employment contract & onboarding confirmation",
                guarantee_days=90,
                status="joined",
                created_by_id=actor_id,
            )
            db.session.add(plc)
            db.session.flush()

        guar = Guarantee.query.filter_by(placement_id=plc.id).first()
        if guar is None:
            guar = Guarantee(
                placement_id=plc.id,
                start_date=plc.joining_date,
                end_date=plc.joining_date + timedelta(days=90),
                status=gstatus,
                completed_at=now_utc - timedelta(days=5) if gstatus == "completed" else None,
            )
            db.session.add(guar)
            db.session.flush()

        inv = Invoice.query.filter_by(invoice_number=inv_num).first()
        if inv is None:
            credited = 300.0 if inv_status == "partially_paid" else 0.0
            inv = Invoice(
                invoice_number=inv_num,
                client_id=job.client_id,
                agreement_id=job.agreement_id,
                status=inv_status,
                issue_date=today + timedelta(days=join_offset + 1),
                due_date=today + timedelta(days=join_offset + 31),
                currency="USD",
                subtotal=fee,
                tax_rate=0.0,
                tax_amount=0.0,
                total_amount=fee,
                paid_amount=paid_amt,
                credited_amount=credited,
                approved_by_id=actor_id,
                approved_at=now_utc + timedelta(days=join_offset + 1),
                created_by_id=actor_id,
            )
            db.session.add(inv)
            db.session.flush()
            db.session.add(
                InvoiceItem(
                    invoice_id=inv.id,
                    placement_id=plc.id,
                    description=f"Placement fee for {job.title} ({pcode})",
                    amount=fee,
                    tax_amount=0.0,
                )
            )
            db.session.add(
                Payment(
                    receipt_number=pay_num,
                    invoice_id=inv.id,
                    amount=paid_amt,
                    payment_date=today + timedelta(days=max(join_offset + 4, -5)),
                    method="bank_transfer",
                    reference=f"ABA-{inv_num}",
                    recorded_by_id=actor_id,
                )
            )
            if credited > 0:
                claim = GuaranteeClaim.query.filter_by(guarantee_id=guar.id).first()
                if claim is None:
                    claim = GuaranteeClaim(
                        guarantee_id=guar.id,
                        claim_type="credit",
                        reason="Goodwill onboarding onboarding delay credit adjustment.",
                        evidence="Client email confirmation",
                        status="resolved",
                        reviewed_by_id=manager_user.id,
                        reviewed_at=now_utc - timedelta(days=2),
                        resolution_notes="Issued partial credit note CN-2026-0001.",
                        created_by_id=actor_id,
                    )
                    db.session.add(claim)
                    db.session.flush()
                if CreditNote.query.filter_by(credit_note_number="CN-2026-0001").first() is None:
                    cn = CreditNote(
                        credit_note_number="CN-2026-0001",
                        invoice_id=inv.id,
                        guarantee_claim_id=claim.id,
                        amount=credited,
                        reason="Guarantee goodwill adjustment",
                        status="applied",
                        created_by_id=actor_id,
                    )
                    db.session.add(cn)
                    db.session.flush()
                    claim.credit_note_id = cn.id

        if Commission.query.filter_by(placement_id=plc.id, user_id=recruiter_id).first() is None:
            comm_status = "paid" if inv_status == "paid" else "approved"
            db.session.add(
                Commission(
                    placement_id=plc.id,
                    user_id=recruiter_id,
                    rule_id=recruiter_rule.id,
                    rate_pct=recruiter_rule.rate_pct,
                    base_amount=fee,
                    amount=round(fee * recruiter_rule.rate_pct / 100.0, 2),
                    status=comm_status,
                    approved_by_id=manager_user.id,
                    approved_at=now_utc - timedelta(days=4),
                    paid_by_id=actor_id if comm_status == "paid" else None,
                    paid_at=now_utc - timedelta(days=2) if comm_status == "paid" else None,
                    created_by_id=actor_id,
                )
            )

    # Expenses
    expense_specs = [
        ("job_advertising", 180.0, -25, "Sponsored engineering job listings across Cambodia tech boards"),
        ("software_tools", 120.0, -15, "ATS & candidate sourcing subscription"),
        ("client_outreach", 85.0, -7, "Client kickoff lunch and partner materials"),
        ("office_operations", 210.0, -3, "Phnom Penh office utilities and interview room supplies"),
    ]
    for category, amount, day_offset, desc in expense_specs:
        if Expense.query.filter_by(category=category, description=desc).first() is None:
            db.session.add(
                Expense(
                    category=category,
                    amount=amount,
                    currency="USD",
                    incurred_on=today + timedelta(days=day_offset),
                    description=desc,
                    recorded_by_id=actor_id,
                )
            )

    # Tasks & Notifications & Telegram Channels & Domain Event
    task_specs = [
        ("Review shortlisted CVs for Senior Backend Engineer", "medium", "to_do", 2, recruiter_id),
        ("Follow up on Wing Digital invoice INV-2026-0002", "high", "in_progress", 3, actor_id),
        ("Prepare client scorecard for Enterprise B2B Sales Executive", "medium", "to_do", 1, manager_user.id),
        ("Confirm 90-day warranty check-in for PLC-2026-0001", "low", "completed", -5, recruiter_id),
    ]
    for title, priority, status, due_offset, assignee in task_specs:
        if Task.query.filter_by(title=title).first() is None:
            db.session.add(
                Task(
                    title=title,
                    description=title,
                    assigned_to_id=assignee,
                    entity_type="task",
                    priority=priority,
                    due_at=now_utc + timedelta(days=due_offset),
                    status=status,
                    completed_at=now_utc - timedelta(days=1) if status == "completed" else None,
                    created_by_id=actor_id,
                )
            )

    notif_specs = [
        (actor_id, "Placement confirmed", "PLC-2026-0002 joined Mekong Cloud Systems.", "placement", False),
        (actor_id, "Invoice payment recorded", "PAY-2026-0002 ($1,800) applied to INV-2026-0002.", "invoice", False),
        (recruiter_id, "Upcoming client interview", "Dalin Khiev client round scheduled in 2 days.", "interview", False),
        (recruiter_id, "Offer awaiting candidate reply", "Offer sent to Visal Ouk for Operations Coordinator.", "offer", True),
    ]
    for uid, title, msg, etype, is_read in notif_specs:
        if Notification.query.filter_by(user_id=uid, title=title).first() is None:
            db.session.add(
                Notification(
                    user_id=uid,
                    title=title,
                    message=msg,
                    entity_type=etype,
                    is_read=is_read,
                    read_at=now_utc - timedelta(hours=6) if is_read else None,
                )
            )

    tg_channels = [
        ("DEFAULT", "-1005892682992", 1, "General CV & application routing fallback"),
        ("Tech & Engineering", "-1005892682992", 12, "Software & engineering applications"),
        ("Finance & Accounting", "-1005892682992", 18, "Accounting & finance applications"),
    ]
    for cat, chat_id, thread_id, desc in tg_channels:
        if TelegramChannel.query.filter_by(job_category=cat).first() is None:
            db.session.add(
                TelegramChannel(
                    job_category=cat,
                    chat_id=chat_id,
                    topic_thread_id=thread_id,
                    description=desc,
                    is_active=True,
                )
            )

    if DomainEvent.query.filter_by(idempotency_key="seed:extended:v1").first() is None:
        db.session.add(
            DomainEvent(
                event_name="system.seed_extended",
                entity_type="organization",
                entity_id=org.id,
                payload_json={"seeded_by": actor_id},
                idempotency_key="seed:extended:v1",
                status="processed",
            )
        )

    db.session.commit()
    return {
        "users": User.query.count(),
        "leads": Lead.query.count(),
        "clients": Client.query.count(),
        "jobs": Job.query.count(),
        "candidates": Candidate.query.count(),
        "applications": Application.query.count(),
        "interviews": Interview.query.count(),
        "offers": Offer.query.count(),
        "placements": Placement.query.count(),
        "guarantees": Guarantee.query.count(),
        "invoices": Invoice.query.count(),
        "payments": Payment.query.count(),
        "commissions": Commission.query.count(),
        "expenses": Expense.query.count(),
        "tasks": Task.query.count(),
        "notifications": Notification.query.count(),
    }
