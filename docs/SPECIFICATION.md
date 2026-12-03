# HR Recruitment Agency Management System

Full application workflow, functional requirements and technical design.

**Scope:** Permanent-placement recruitment agency. Temporary staffing, outsourced payroll, attendance, visa processing and overseas manpower recruitment are excluded. Pricing, tax, approvals and guarantee rules are configurable; examples are illustrative.

## 1. Overall application architecture

```mermaid
flowchart TD
 A[Recruitment Agency System] --> B[Administration]
 A --> C[CRM and Sales]
 A --> D[Recruitment Operations]
 A --> E[Finance]
 A --> F[Reports and Analytics]
 A --> G[External Portals]
 B --> B1[Users, Roles, Teams and Settings]
 C --> C1[Leads, Clients, Proposals and Agreements]
 D --> D1[Jobs, Candidates and Applications]
 D --> D2[Interviews, Offers and Placements]
 D --> D3[Guarantees and Replacements]
 E --> E1[Invoices, Payments, Commissions and Expenses]
 F --> F1[Business and Recruiter Performance]
 G --> G1[Client and Candidate Portals]
```

## 2. Full end-to-end business flow

```mermaid
flowchart TD
 A[Create Client Lead] --> B[Contact and Follow Up]
 B --> C[Prepare Proposal]
 C --> D{Client Accepts?}
 D -->|Negotiate| B
 D -->|Lost| DL[Close Lead]
 D -->|Yes| F[Register Client]
 F --> G[Sign Service Agreement]
 G --> H[Receive Job Request]
 H --> I[Review Job Requirements]
 I --> J{Manager Approved?}
 J -->|No| H
 J -->|Yes| K[Assign Recruitment Team]
 K --> L[Publish or Source Privately]
 L --> M[Source Candidates]
 M --> N[Screen Candidates]
 N --> O{Qualified?}
 O -->|No| P[Reject Application and Retain Eligible Profile]
 O -->|Yes| Q[Shortlist Candidate]
 Q --> R[Submit to Client]
 R --> S[Schedule Interview]
 S --> T{Client Approved?}
 T -->|No| P
 T -->|Yes| U[Prepare Job Offer]
 U --> V{Candidate Accepts?}
 V -->|No| P
 V -->|Yes| W[Confirm Joining Date]
 W --> X{Candidate Joined?}
 X -->|No| M
 X -->|Yes| Y[Create Placement]
 Y --> Z[Generate Invoice According to Agreement]
 Y --> AA[Start Guarantee Period]
 Z --> AB[Collect Payment]
 AB --> AC[Evaluate and Process Commission]
 AA --> AD{Guarantee Outcome?}
 AD -->|Eligible Claim| AE[Replacement, Credit or Refund]
 AE -->|Replacement| M
 AD -->|Completed| AF[Complete Guarantee]
 AC --> AG[Financial Completion]
 AF --> AH[Recruitment Completion]
 P --> M
```

## 3. Administration and initial setup

```mermaid
flowchart TD
 A[Super Admin Login] --> B[Setup Organization]
 B --> C[Create Branches and Departments]
 C --> D[Create Teams]
 D --> E[Configure Roles and Permissions]
 E --> F[Create Staff Accounts]
 F --> G[Configure Recruitment Pipeline]
 G --> H[Configure Fees and Commissions]
 H --> I[Configure Notifications and Approvals]
 I --> J[System Ready]
```

| Feature | Description |
|---|---|
| Organization | Company information and branding |
| Branches | Multiple office locations |
| Departments | Sales, recruitment, finance |
| Teams | Recruitment teams and managers |
| Staff | Internal employee accounts |
| Roles and permissions | Feature-level access and record scope |
| Approval workflow | Management approval rules |
| Master data | Industries, skills, positions, locations |
| Configuration | Currency, tax, notification and business rules |
| Audit logs | Track system activities |

## 4. CRM — Lead management

```mermaid
flowchart TD
 A[New Lead] --> B[Assign Sales Officer]
 B --> C[Contact Client]
 C --> D[Record Communication]
 D --> E[Schedule Meeting]
 E --> F[Understand Requirements]
 F --> G[Prepare Proposal]
 G --> H[Negotiation]
 H --> I{Result}
 I -->|Won| J[Convert to Client]
 I -->|Lost| K[Record Lost Reason]
 I -->|Pending| L[Schedule Follow Up]
 L --> D
```

**Statuses:** New → Assigned → Contacted → Qualified → Proposal Sent → Negotiation → Won / Lost.

Manage lead sources, contact persons, communication history, sales activities, follow-up reminders, proposal revisions, lost reasons and conversion rates.

## 5. Client management

```mermaid
flowchart TD
 A[Create Client Company] --> B[Register Contact Persons]
 B --> C[Configure Billing Information]
 C --> D[Create Service Agreement]
 D --> E[Review and Approve]
 E --> F[Activate Client]
 F --> G[Receive Job Requests]
 F --> H[Manage Communication]
 F --> I[Monitor Client Performance]
 F --> J[Manage Billing]
```

| Client information | Contract information |
|---|---|
| Company name | Agreement number |
| Industry | Start and expiry date |
| Address | Recruitment fee type |
| Contact persons | Recruitment fee amount |
| Email and phone | Payment terms |
| Company registration | Guarantee period |
| Billing information | Replacement policy |
| Account manager | Refund policy |
| Client status | Signed documents |

### Recruitment fee configuration

| Fee type | Example |
|---|---|
| Fixed fee | $500 per placement |
| Monthly salary percentage | 100% of one month's salary |
| Annual salary percentage | 15% of annual salary |
| Retainer fee | Upfront payment |
| Custom fee | Negotiated per position |

Pricing and billing milestones must follow each signed agreement and approved job-specific terms. Preserve historical agreement versions.

## 6. Job request management

```mermaid
flowchart TD
 A[Client Creates Job Request] --> B[Review Requirements]
 B --> C[Configure Headcount and Deadline]
 C --> D[Configure Recruitment Fee]
 D --> E{Approved?}
 E -->|No| F[Request Changes]
 F --> B
 E -->|Yes| G[Assign Recruitment Manager]
 G --> H[Assign Recruiters]
 H --> I[Publish Job or Source Privately]
 I --> J[Receive Applications]
 J --> K[Recruitment Process]
 K --> L{Headcount Filled?}
 L -->|No| J
 L -->|Yes| M[Close Job]
```

| Field | Example |
|---|---|
| Job code | JOB-2026-0001 |
| Client | ABC Company |
| Job title | Senior Java Developer |
| Department | Information Technology |
| Employment type | Full-time |
| Headcount | 5 |
| Salary range | $1,000–$1,500 |
| Location | Phnom Penh |
| Experience | 3+ years |
| Priority | High |
| Expected joining date | 15 January 2027 |
| Recruitment deadline | 31 December 2026 |
| Assigned recruiter | Recruitment Team A |
| Job description | Requirements and responsibilities |
| Recruitment fee | Based on agreement |

**Statuses:** Draft, Pending Approval, Open, In Progress, Partially Filled, Filled, Closed, On Hold, Cancelled, Expired.

## 7. Candidate management (Talent Pool)

```mermaid
flowchart TD
 A[Candidate Source] --> B[Register Candidate]
 B --> C{Duplicate Candidate?}
 C -->|Yes| D[Review Existing Profile]
 C -->|No| E[Create Candidate Profile]
 D --> F[Update Profile]
 E --> F
 F --> G[Review CV]
 G --> H[Classify Skills and Experience]
 H --> I[Candidate Talent Pool]
 I --> J[Match Available Jobs]
 J --> K[Create Job Application]
```

**Sources:** Company website, Facebook, LinkedIn, Telegram, employee referrals, job portals, manual CV upload and existing talent pool.

| Profile section | Information |
|---|---|
| Personal information | Name, phone, email, address |
| Professional information | Current position, company, experience |
| Education | School, university, degree |
| Skills | Technical and soft skills |
| Languages | Language and proficiency |
| Employment preferences | Job type, position, location |
| Salary | Current and expected salary, where appropriate |
| Availability | Notice period, available date |
| Documents | CV, certificates, portfolio |
| History | Applications, interviews, placements |
| Communication | Calls, emails, notes |
| Consent | Data collection and sharing preferences |

A candidate has one master profile and may have multiple applications. Use duplicate detection and authorized merge workflows; respect consent and retention rules.

## 8. Applicant Tracking System (ATS)

Provide a Kanban board and list view, filtered by job, client, recruiter, stage and date. Example columns: Applied, Screening, Shortlisted, Submitted, Interview, Offered, Placed.

```mermaid
flowchart TD
 A[New Application] --> B[CV Review]
 B --> C[Phone Screening]
 C --> D{Qualified?}
 D -->|No| E[Rejected]
 D -->|Yes| F[Shortlisted]
 F --> G[Manager Review]
 G --> H[Submit to Client]
 H --> I{Client Interested?}
 I -->|No| E
 I -->|Yes| J[Interview]
 J --> K{Interview Passed?}
 K -->|No| E
 K -->|Additional Round| J
 K -->|Yes| L[Job Offer]
 L --> M{Offer Accepted?}
 M -->|No| N[Offer Declined]
 M -->|Yes| O[Pre-boarding]
 O --> P{Candidate Joined?}
 P -->|No| Q[No Show]
 P -->|Yes| R[Placed]
```

Each application records status history, assigned recruiter, evaluation, rejection or withdrawal reason, attachments, comments and activity timeline. Enforce valid transitions on the server. Rejected candidates can remain in the talent pool when permitted.

## 9. Interview management

```mermaid
flowchart TD
 A[Client Requests Interview] --> B[Select Interview Round]
 B --> C[Propose Date and Time]
 C --> D[Confirm Candidate Availability]
 D --> E[Confirm Interviewer Availability]
 E --> F[Schedule Interview]
 F --> G[Send Notification]
 G --> H[Conduct Interview]
 H --> I[Collect Feedback]
 I --> J{Decision}
 J -->|Passed| K[Next Round or Offer]
 J -->|Failed| L[Reject Application]
 J -->|Pending| M[Follow Up]
 M --> I
 J -->|Reschedule| C
```

| Feature | Description |
|---|---|
| Interview rounds | HR, technical, management, final |
| Interview type | Online, phone, onsite |
| Calendar | Interview scheduling and time zones |
| Interviewers | Client and agency staff |
| Evaluation | Scorecard and feedback |
| Notifications | Confirmation and reminders |
| Rescheduling | Change date and time |
| Results | Passed, failed, pending, no-show |

## 10. Offer management

```mermaid
flowchart TD
 A[Candidate Selected] --> B[Receive Client Offer]
 B --> C[Record Salary and Benefits]
 C --> D[Send Offer to Candidate]
 D --> E{Candidate Response}
 E -->|Negotiate| F[Discuss with Client]
 F --> C
 E -->|Decline| G[Record Reason]
 E -->|Accept| H[Confirm Joining Date]
 H --> I[Upload Accepted Offer]
 I --> J[Pre-boarding Follow Up]
 J --> K[Confirm Employment]
```

Support offer revisions, salary and benefit details, approval, expiry dates and acceptance evidence. Preserve earlier versions and allow only one accepted current offer per application.

## 11. Placement management

```mermaid
flowchart TD
 A[Accepted Offer] --> B[Monitor Joining Date]
 B --> C[Confirm with Candidate]
 C --> D[Confirm with Client]
 D --> E{Successfully Joined?}
 E -->|No| F[Record No Show]
 F --> G[Resume Recruitment]
 E -->|Yes| H[Create Placement Record]
 H --> I[Update Filled Headcount]
 H --> J[Trigger Billing According to Agreement]
 H --> K[Start Guarantee Period]
 H --> L[Calculate Commission Eligibility]
```

| Placement field | Example |
|---|---|
| Placement code | PLC-2026-0001 |
| Client | ABC Company |
| Job | Senior Developer |
| Candidate | Candidate A |
| Recruiter | Recruiter A |
| Agreed salary | $1,500 |
| Joining date | 15 January 2027 |
| Recruitment fee | $1,500 |
| Guarantee period | 90 days |
| Placement status | Joined |

## 12. Guarantee and replacement management

```mermaid
flowchart TD
 A[Placement Confirmed] --> B[Start Guarantee Period]
 B --> C[Periodic Follow Up]
 C --> D{Employment Status}
 D -->|Still Working| E{Guarantee Expired?}
 E -->|No| C
 E -->|Yes| F[Guarantee Completed]
 D -->|Resigned or Terminated| G[Create Guarantee Claim]
 G --> H[Review Agreement]
 H --> I{Eligible?}
 I -->|No| J[Reject Claim]
 I -->|Yes| K{Resolution Type}
 K -->|Replacement| L[Create Linked Replacement Request]
 K -->|Refund| M[Process Refund]
 K -->|Credit| N[Issue Credit Note]
 L --> O[Recruit Replacement]
 O --> P[Confirm New Placement]
```

Link replacement placements to original placements and claims. Avoid duplicate charges unless authorized by agreement. Track claim deadlines, evidence, approval and resolution.

## 13. Finance management

```mermaid
flowchart TD
 A[Billable Recruitment Milestone] --> B[Calculate Service Fee]
 B --> C[Create Draft Invoice]
 C --> D[Finance Review]
 D --> E[Approve Invoice]
 E --> F[Send Invoice to Client]
 F --> G{Payment Status}
 G -->|Unpaid| H[Payment Reminder]
 H --> G
 G -->|Partial| I[Record Partial Payment]
 I --> G
 G -->|Paid| J[Issue Receipt]
 J --> K[Financial Reconciliation]
 K --> L[Evaluate Eligible Commission]
 L --> M[Financial Report]
```

Example: monthly salary $1,500; recruitment fee 100%; commission 10%; illustrative tax 0%.

- Recruitment fee = $1,500 × 100% = $1,500.
- Invoice total = fee + applicable tax = $1,500 in this example.
- Recruiter commission = $1,500 × 10% = $150.
- Revenue after commission, before other expenses = $1,350 (not net profit).

Manage invoices, invoice items, credit notes, receipts, partial payments, outstanding balances, refunds, expenses and financial reports. Retainers and milestone invoices may be generated before placement when required by contract.

## 14. Staff commission management

```mermaid
flowchart TD
 A[Successful Placement] --> B[Find Commission Policy]
 B --> C[Calculate Commission]
 C --> D{Eligibility Conditions Met?}
 D -->|No| E[Pending Commission]
 E --> D
 D -->|Yes| F[Manager Approval]
 F --> G[Finance Approval]
 G --> H[Commission Payable]
 H --> I[Pay Commission]
 I --> J[Commission History]
```

Support commission rules for sales officers, recruiters, managers and teams. Eligibility may depend on joining, client payment or guarantee completion. Define splits, reversals and adjustments in policy.

## 15. Task and activity management

```mermaid
flowchart TD
 A[Create Task Manually or Automatically] --> B[Assign Staff]
 B --> C[Set Priority and Due Date]
 D[Notify Assignee]
 C --> D
 D --> E[In Progress]
 E --> F{Task Completed?}
 F -->|No| G[Reminder or Escalation]
 G --> E
 F -->|Yes| H[Complete Task]
```

| Automatic task | Trigger |
|---|---|
| Follow up lead | New lead assigned |
| Review job request | New vacancy received |
| Screen candidate | New application |
| Confirm interview | Interview scheduled |
| Collect feedback | Interview completed |
| Follow up offer | Offer sent |
| Confirm joining | Joining date approaching |
| Follow up payment | Invoice due |
| Check employment status | During guarantee period |
| Renew agreement | Contract expiry approaching |

## 16. Backoffice sidebar structure

- **Overview:** Dashboard, Calendar, My Tasks
- **CRM & Sales:** Leads, Clients, Agreements, Proposals
- **Recruitment:** Jobs, Candidates, Applications, Interviews, Job Offers, Placements, Guarantees
- **Finance:** Invoices, Payments, Commissions, Expenses
- **Management:** Reports, Teams, Staff, Notifications
- **Administration:** Roles & Permissions, Master Data, Audit Logs, Settings

## 17. Management dashboard

Illustrative dashboard data (not actual agency results):

| KPI | Sample value |
|---|---:|
| Active clients | 48 |
| Open vacancies | 125 |
| Total candidates | 2,480 |
| Active applications | 368 |
| Successful placements | 32 |
| Active guarantees | 26 |
| Monthly revenue | $24,500 |
| Outstanding payments | $6,200 |

Example recruitment funnel for a defined cohort: Applications 368 → Screened 210 → Shortlisted 145 → Client interviews 85 → Offered 45 → Placed 32.

Track time to fill, time to hire, offer acceptance, submission-to-interview conversion, recruiter targets, client retention, guarantee claims, monthly revenue and overdue invoices. Provide date, branch, team, recruiter and client filters. Define metric denominators and date rules consistently.

Sample monthly revenue series: Jul $12,500; Aug $16,200; Sep $14,800; Oct $19,500; Nov $21,800; Dec $24,500.

## 18. Client portal

```mermaid
flowchart TD
 A[Client Login] --> B[Client Dashboard]
 B --> C[Create Job Request]
 B --> D[View Recruitment Progress]
 B --> E[Review Submitted Candidates]
 E --> F[Approve or Reject Candidate]
 F -->|Approve| G[Request Interview]
 G --> H[Provide Interview Feedback]
 H --> I[Confirm Offer]
 I --> J[Confirm Candidate Joining]
 B --> K[View Invoices and Payments]
 B --> L[Request Replacement]
```

Clients see only their own company records and authorized candidate submissions. Hide internal notes, commission amounts and other clients' information.

## 19. Candidate portal

```mermaid
flowchart TD
 A[Candidate Registration] --> B[Complete Profile]
 B --> C[Upload CV]
 C --> D[Browse Available Jobs]
 D --> E[Apply for Job]
 E --> F[Track Application Status]
 F --> G[Receive Interview Invitation]
 G --> H[Confirm Interview]
 H --> I[Receive Offer]
 I --> J[Accept or Decline Offer]
 J -->|Accept| K[Confirm Joining]
```

Candidates see only their own profile, applications, interview invitations and authorized offers. Include profile updates, communication preferences and privacy requests.

## 20. Core database entity relationships

```mermaid
erDiagram
 ORGANIZATION ||--o{ USER : contains
 ORGANIZATION ||--o{ TEAM : contains
 TEAM ||--o{ USER : has
 USER ||--o{ LEAD : manages
 LEAD |o--o| CLIENT : converts
 CLIENT ||--o{ CLIENT_CONTACT : has
 CLIENT ||--o{ AGREEMENT : signs
 CLIENT ||--o{ JOB : requests
 AGREEMENT ||--o{ JOB : governs
 JOB ||--o{ JOB_ASSIGNMENT : has
 USER ||--o{ JOB_ASSIGNMENT : receives
 JOB ||--o{ APPLICATION : receives
 CANDIDATE ||--o{ APPLICATION : submits
 APPLICATION ||--o{ APPLICATION_HISTORY : records
 APPLICATION ||--o{ INTERVIEW : schedules
 INTERVIEW ||--o{ INTERVIEW_FEEDBACK : receives
 APPLICATION ||--o{ OFFER : receives
 APPLICATION ||--o| PLACEMENT : results
 PLACEMENT ||--o| GUARANTEE : has
 GUARANTEE ||--o{ GUARANTEE_CLAIM : receives
 PLACEMENT ||--o{ COMMISSION : generates
 CLIENT ||--o{ INVOICE : receives
 INVOICE ||--|{ INVOICE_ITEM : contains
 PLACEMENT |o--o{ INVOICE_ITEM : references
 INVOICE ||--o{ PAYMENT : receives
 USER ||--o{ TASK : handles
```

| Entity | Responsibility |
|---|---|
| Organization, Team, User | Internal structure and accounts |
| Lead, Proposal | Sales opportunity and proposal versions |
| Client, ClientContact | Company and contact master information |
| Agreement | Commercial terms and versions |
| Job, JobAssignment | Recruitment requirements and recruiter assignment |
| Candidate | Candidate master profile |
| Application | Candidate's application for a specific job |
| ApplicationHistory | Recruitment status changes |
| Interview, InterviewFeedback | Interview rounds and evaluation |
| Offer | Employment offer and revisions |
| Placement | Successful employment record |
| Guarantee, GuaranteeClaim | Warranty period and replacement/refund request |
| Invoice, InvoiceItem | Client billing and billable services |
| Payment | Payment records |
| Commission | Staff recruitment incentive |
| Task | Operational activities |
| AuditLog | System activity history |

The ER diagram is a conceptual model, not a complete physical database schema. Additional tables may be needed for membership, RBAC, documents, consent, proposal versions, expenses, credit notes, refund and payment allocation.

## 21. Role and permission management

| Feature | Admin | Manager | Sales | Recruiter | Finance |
|---|---|---|---|---|---|
| System settings | Full | — | — | — | — |
| Staff management | Full | Team | — | — | — |
| Leads | Full | Full | Assigned | — | — |
| Clients | Full | Full | Assigned | View | View |
| Agreements | Full | Approve | Manage | Limited | View |
| Jobs | Full | Approve | Create | Assigned | View |
| Candidates | Full | Full | Limited | Manage | — |
| Applications | Full | Full | View | Manage | — |
| Interviews | Full | Full | View | Manage | — |
| Offers | Full | Approve | Limited | Manage | — |
| Placements | Full | Full | View | Manage | View |
| Invoices | Full | View | View | — | Manage |
| Payments | Full | View | Limited | — | Manage |
| Commissions | Full | Approve | Own | Own | Manage |
| Reports | Full | Full | Own | Own | Financial |

Apply least privilege and record-level scopes: own, assigned, team, branch or all records. External portal roles are separate. Enforce all access checks on the backend, not only the UI. Final permissions and approval thresholds require stakeholder approval.

## 22. Status management

| Entity | Statuses |
|---|---|
| Lead | New, Assigned, Contacted, Qualified, Proposal Sent, Negotiating, Won, Lost |
| Client | Draft, Active, Inactive, Suspended |
| Agreement | Draft, Pending Approval, Active, Expired, Terminated |
| Job | Draft, Pending Approval, Open, In Progress, Partially Filled, Filled, Closed, On Hold, Cancelled, Expired |
| Candidate | Active, Unavailable, Archived |
| Application | Applied, Screening, Shortlisted, Submitted, Interviewing, Offered, Accepted, Placed, Rejected, Withdrawn, Offer Declined, No Show |
| Interview | Pending, Scheduled, Completed, Rescheduled, Cancelled, No Show |
| Offer | Draft, Sent, Negotiating, Accepted, Declined, Expired |
| Placement | Joined, Terminated, Completed, Cancelled |
| Guarantee | Pending, Active, Completed, Claimed |
| Guarantee Claim | Submitted, Under Review, Approved, Rejected, Resolved |
| Invoice | Draft, Issued, Partially Paid, Paid, Overdue, Void |
| Commission | Pending, Approved, Payable, Paid, Cancelled |
| Task | To Do, In Progress, Completed, Cancelled |

Maintain independent lifecycles. Invoice overdue status may be derived from due date and unpaid balance rather than a mutually exclusive payment status.

## 23. System event automation

```mermaid
flowchart TD
 A[Business Event] --> B[Event Handler]
 B --> C[Update Related Records]
 B --> D[Create Task]
 B --> E[Send Notification]
 B --> F[Record Audit History]
 B --> G[Update Reports]
```

| Business event | Automated action |
|---|---|
| LeadConverted | Create client profile |
| JobApproved | Notify assigned recruiters |
| ApplicationCreated | Create screening task |
| CandidateShortlisted | Create review task |
| InterviewScheduled | Notify candidate and interviewer |
| InterviewCompleted | Request feedback |
| OfferAccepted | Create pre-boarding task |
| CandidateJoined | Create placement and trigger billing rules |
| PlacementConfirmed | Start guarantee and evaluate commission |
| InvoiceOverdue | Notify finance and account manager |
| PaymentCompleted | Evaluate commission eligibility |
| GuaranteeClaimApproved | Initiate replacement, credit or refund |
| GuaranteeCompleted | Complete guarantee record |

Use transactional persistence, reliable event delivery, idempotent consumers and retry/error tracking to avoid duplicate invoices, placements and commissions.

## 24. Recommended development roadmap

| Phase | Scope |
|---|---|
| 1. Foundation | Organization, authentication, authorization, users, teams, master data, audit logs |
| 2. CRM & Sales | Leads, clients, proposals, agreements, follow-up tasks |
| 3. Core Recruitment | Job requests, candidate database, assignments, ATS, candidate matching |
| 4. Interview & Placement | Interviews, feedback, offers, joining confirmation and placement |
| 5. Guarantee & Finance | Replacement, invoices, payments, commissions and expenses |
| 6. External Portals | Client portal, candidate portal and public job listings |
| 7. Analytics & Automation | Dashboards, KPIs, notifications, workflow automation and advanced search |

## 25. Recommended technical architecture

Start with a modular monolith; separate business modules by clear boundaries and use domain events for integration.

```mermaid
flowchart TD
 A[Backoffice Web App] --> D[Backend REST API]
 B[Client Portal] --> D
 C[Candidate Portal] --> D
 D --> E[Authentication and Authorization]
 D --> F[Business Modules]
 F --> G[CRM]
 F --> H[Recruitment ATS]
 F --> I[Finance]
 F --> J[Reporting]
 F --> K[Notification]
 F --> L[Domain Events]
 F --> M[(PostgreSQL)]
 F --> N[(Redis)]
 F --> O[Object Storage]
 L --> P[Background Job Worker]
 P --> Q[Email and Telegram]
```

| Layer | Suggested technology |
|---|---|
| Frontend | Next.js / React |
| Backend | Java / Spring Boot |
| Authentication | Keycloak |
| Database | PostgreSQL |
| Cache | Redis |
| File storage | AWS S3 |
| Database migration | Flyway |
| Background jobs | JobRunr or Spring Scheduler |
| API documentation | OpenAPI / Swagger |
| Deployment | Docker |
| CI/CD | GitHub Actions or GitLab CI |
| Monitoring | Prometheus and Grafana |

## 26. Critical business rules

1. One candidate can apply for multiple jobs without duplicating their master profile. Recruitment stage belongs to the application, not the candidate.
2. One job can require multiple successful placements. Prevent overfilling headcount unless explicitly approved.
3. Preserve recruitment status history, timestamps, responsible users and reasons.
4. Recruitment fees must follow the applicable signed agreement and approved billing milestones.
5. Confirm joining with appropriate evidence before creating a confirmed placement.
6. Prevent duplicate placement, invoice and commission creation using transactional constraints and idempotency.
7. Commission calculations follow configurable eligibility rules.
8. Replacement requests must reference the original placement.
9. Financial records should not be permanently deleted; use audited corrections, voids and credit notes as appropriate.
10. Protect candidate information using access controls, consent or other applicable processing basis, retention rules and audit logs.
11. Clients must not see internal recruiter notes, commission amounts or other clients' information.
12. Important management actions should support configurable approval workflows.
13. Protect uploaded CVs and documents using private storage, malware scanning, restricted download access and audit trails.
14. Back up the database and documents; test restoration and monitor failures.

## 27. Final business lifecycle summary

```mermaid
flowchart TD
 A[CRM: Lead, Proposal, Client, Agreement] --> B[Job: Request, Approval, Assignment]
 B --> C[Recruitment: Sourcing, Screening, Shortlisting, Submission]
 C --> D[Selection: Interview, Evaluation, Offer]
 D --> E[Placement: Acceptance, Joining, Placement]
 E --> F[Finance: Invoice, Payment, Commission]
 E --> G[After-sales: Guarantee, Follow-up, Replacement or Completion]
 F --> H[Management: Reporting and Performance]
 G --> H
```

This document is a starting point for the Business Requirements Document (BRD), Software Requirements Specification (SRS), database design, UI/UX design and development backlog. The architecture, fee models, roles, examples and approval policies are recommendations, not confirmed agency-specific requirements. Mermaid diagrams require a compatible Markdown viewer to render.
