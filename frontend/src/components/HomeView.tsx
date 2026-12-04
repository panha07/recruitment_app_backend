"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Briefcase,
  Building2,
  CheckCircle2,
  Clock,
  LayoutDashboard,
  MapPin,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { CAMBODIA_PROVINCES } from "@/lib/cambodiaLocations";
import {
  formatEmploymentType,
  formatPublicLocation,
  formatSalaryBand,
  splitJdAndJr,
} from "@/lib/jobHelpers";
import { PublicShell } from "./PublicShell";
import { useSession } from "./SessionContext";
import { usePublicJobsFeed } from "./usePublicJobsFeed";

const POPULAR_CATEGORIES = [
  "Tech & Engineering",
  "Product & Design",
  "Finance & Accounting",
  "Operations & Supply Chain",
  "Sales & Business Development",
];

const PLACEMENT_STEPS = [
  {
    num: "01",
    title: "Verified Job Intake",
    desc: "Client service agreements, salary bands, and Cambodia province/district requirements are approved before publishing.",
  },
  {
    num: "02",
    title: "Curated Screening",
    desc: "One candidate profile applies across roles with duplicate safeguards, skill matching, and Telegram CV routing.",
  },
  {
    num: "03",
    title: "Structured Interviews",
    desc: "Coordinated HR, technical, and client interview rounds with scorecards and versioned offer management.",
  },
  {
    num: "04",
    title: "90-Day Guarantee",
    desc: "Confirmed placements include transparent joining verification, billing milestones, and replacement protection.",
  },
];

export function HomeView() {
  const router = useRouter();
  const { user, openAuth } = useSession();
  const { jobs, appliedJobIds, loading, isLiveApi, applyingId, handleApply } =
    usePublicJobsFeed();

  const [keyword, setKeyword] = useState("");
  const [province, setProvince] = useState("");

  const featuredJobs = useMemo(() => jobs.slice(0, 6), [jobs]);

  const locationCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const job of jobs) {
      const loc = job.province_city || job.location || "Cambodia";
      map.set(loc, (map.get(loc) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);
  }, [jobs]);

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (keyword.trim()) params.set("q", keyword.trim());
    if (province) params.set("province", province);
    const suffix = params.toString() ? `?${params.toString()}` : "";
    router.push(`/jobs${suffix}`);
  };

  return (
    <PublicShell openJobsCount={jobs.length}>
      <div className="pub-wrap">
        {/* Hero */}
        <section className="pub-hero" aria-label="Agency introduction and job search">
          <div className="pub-hero__main">
            <div style={{ display: "grid", gap: 16 }}>
              <div className="pub-hero__eyebrow">
                <span className="pill pill--accent">
                  <Sparkles size={13} strokeWidth={2} /> Permanent-Placement Agency
                </span>
                <span className={`pill ${isLiveApi ? "pill--good" : "pill--plain"}`}>
                  {isLiveApi ? "Live Flask API Connected" : "Showcase Preview"}
                </span>
              </div>

              <h1 className="pub-hero__title">
                Place vetted talent in roles built to last.
              </h1>

              <p className="pub-hero__sub">
                Discover permanent career opportunities across Cambodia&apos;s leading tech, finance, product, and operations teams—backed by transparent screening and a 90-day placement guarantee.
              </p>
            </div>

            <form className="pub-search" onSubmit={handleHeroSearch} role="search">
              <div className="pub-search__field">
                <Search size={17} strokeWidth={1.8} />
                <input
                  type="search"
                  className="input"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder="Role title, skill, or JOB code..."
                  aria-label="Search jobs by keyword"
                />
              </div>

              <div className="pub-search__field">
                <MapPin size={17} strokeWidth={1.8} />
                <select
                  className="select"
                  value={province}
                  onChange={(e) => setProvince(e.target.value)}
                  aria-label="Filter by province or city"
                >
                  <option value="">All Provinces / Cities</option>
                  {CAMBODIA_PROVINCES.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <button type="submit" className="btn btn--primary" style={{ height: 44, padding: "0 20px" }}>
                Explore Jobs <ArrowRight size={16} strokeWidth={2} />
              </button>
            </form>

            <div className="pub-cats">
              <small className="muted" style={{ fontWeight: 700, marginRight: 4 }}>
                Popular:
              </small>
              {POPULAR_CATEGORIES.map((category) => (
                <Link
                  key={category}
                  href={`/jobs?department=${encodeURIComponent(category)}`}
                  className="chip"
                >
                  {category}
                </Link>
              ))}
            </div>
          </div>

          <aside className="card pub-hero__aside">
            <div style={{ display: "grid", gap: 14 }}>
              <div className="card__head" style={{ marginBottom: 0 }}>
                <div>
                  <div className="card__title">Hiring Pulse</div>
                  <div className="card__sub">Permanent roles open right now</div>
                </div>
                <span
                  className="ibtn"
                  style={{ background: "var(--accent-2)", color: "var(--on-accent-2)" }}
                  aria-hidden="true"
                >
                  <Briefcase size={17} strokeWidth={1.9} />
                </span>
              </div>

              <div className="pub-pulse-grid">
                <div className="pub-pulse-tile">
                  <b>{jobs.length}</b>
                  <small>Public open roles</small>
                </div>
                <div className="pub-pulse-tile">
                  <b>90 days</b>
                  <small>Replacement guarantee</small>
                </div>
                <div className="pub-pulse-tile">
                  <b>4 stages</b>
                  <small>Transparent ATS tracking</small>
                </div>
                <div className="pub-pulse-tile">
                  <b>1 profile</b>
                  <small>Apply across all openings</small>
                </div>
              </div>

              <div style={{ display: "grid", gap: 8 }}>
                <small className="muted" style={{ fontWeight: 700 }}>
                  Active hiring hubs
                </small>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {locationCounts.map(([loc, count]) => (
                    <Link
                      key={loc}
                      href={`/jobs?province=${encodeURIComponent(loc)}`}
                      className="pill pill--plain"
                    >
                      <MapPin size={12} strokeWidth={2} /> {loc} ({count})
                    </Link>
                  ))}
                </div>
              </div>
            </div>

            <div style={{ display: "grid", gap: 8, paddingTop: 12, borderTop: "1px solid var(--line)" }}>
              {user?.portal_type === "candidate" ? (
                <Link href="/portal" className="btn btn--primary" style={{ width: "100%" }}>
                  <UserCheck size={16} strokeWidth={1.8} /> Open Candidate Portal
                </Link>
              ) : user ? (
                <Link href="/workspace" className="btn btn--primary" style={{ width: "100%" }}>
                  <LayoutDashboard size={16} strokeWidth={1.8} /> Open Agency Workspace
                </Link>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn btn--primary"
                    style={{ width: "100%" }}
                    onClick={() => openAuth("register")}
                  >
                    <UserPlus size={16} strokeWidth={1.8} /> Create Candidate Account
                  </button>
                  <Link href="/workspace" className="btn" style={{ width: "100%" }}>
                    <LayoutDashboard size={16} strokeWidth={1.8} /> Agency Staff Workspace
                  </Link>
                </>
              )}
            </div>
          </aside>
        </section>

        {/* Featured Jobs */}
        <section className="pub-section" id="featured-jobs">
          <div className="pub-section__head">
            <div>
              <h2>Featured open positions</h2>
              <p className="muted" style={{ marginTop: 4 }}>
                {loading
                  ? "Fetching active vacancies..."
                  : `Showing ${featuredJobs.length} of ${jobs.length} verified permanent roles`}
              </p>
            </div>
            <Link href="/jobs" className="btn">
              Browse all {jobs.length} jobs <ArrowRight size={15} strokeWidth={1.9} />
            </Link>
          </div>

          <div className="pub-jobs-grid">
            {featuredJobs.map((job) => {
              const applied = appliedJobIds.has(job.id);
              const { description } = splitJdAndJr(job.description);
              return (
                <article key={job.id} className="pub-job-card">
                  <div style={{ display: "grid", gap: 10 }}>
                    <div className="pub-job-card__top">
                      <span className="pill pill--plain">{job.job_code}</span>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {applied && <span className="pill pill--good">Applied</span>}
                        <span className="pill pill--info">
                          {formatEmploymentType(job.employment_type)}
                        </span>
                      </div>
                    </div>

                    <div>
                      <Link href={`/jobs/${job.id}`} className="pub-job-card__title">
                        {job.title}
                      </Link>
                      <small className="muted" style={{ fontWeight: 600 }}>
                        {job.department || "General"}
                      </small>
                    </div>

                    <div className="pub-job-card__meta">
                      <span>
                        <MapPin size={14} strokeWidth={1.8} />
                        {formatPublicLocation(job)}
                      </span>
                      <span>
                        <Clock size={14} strokeWidth={1.8} />
                        {job.experience_years}+ yrs exp
                      </span>
                    </div>

                    <div style={{ fontWeight: 700, fontSize: "var(--fs-md)" }}>
                      {formatSalaryBand(job.salary_min, job.salary_max, job.currency)}
                    </div>

                    <p className="pub-job-card__desc">
                      {description || "View full role overview and responsibilities."}
                    </p>

                    {job.required_skills?.length > 0 && (
                      <div className="pub-skills">
                        {job.required_skills.slice(0, 4).map((skill) => (
                          <span key={skill} className="pub-skill">
                            {skill}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="pub-job-card__foot">
                    <Link href={`/jobs/${job.id}`} className="btn btn--sm">
                      View details
                    </Link>
                    <button
                      type="button"
                      className={applied ? "btn btn--sm" : "btn btn--primary btn--sm"}
                      disabled={applied || applyingId === job.id}
                      onClick={() => void handleApply(job)}
                    >
                      {applied ? (
                        <>
                          <CheckCircle2 size={14} strokeWidth={2} /> Applied
                        </>
                      ) : (
                        <>
                          <Send size={14} strokeWidth={1.8} />{" "}
                          {applyingId === job.id ? "Applying..." : "Quick Apply"}
                        </>
                      )}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* How It Works */}
        <section className="pub-section" aria-label="Permanent placement workflow">
          <div className="pub-section__head">
            <div>
              <h2>How Kindro Talent works</h2>
              <p className="muted" style={{ marginTop: 4 }}>
                End-to-end permanent placement workflow from intake to guarantee completion.
              </p>
            </div>
          </div>

          <div className="pub-flow-grid">
            {PLACEMENT_STEPS.map((step) => (
              <div key={step.num} className="pub-flow-step">
                <span className="pub-flow-step__num">{step.num}</span>
                <b style={{ fontSize: "var(--fs-lg)" }}>{step.title}</b>
                <p className="muted" style={{ fontSize: "var(--fs-sm)", lineHeight: 1.5 }}>
                  {step.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Dual Portal Callout */}
        <section className="pub-portals-grid" id="employers">
          <div className="card" style={{ display: "grid", gap: 14, alignContent: "space-between" }}>
            <div style={{ display: "grid", gap: 10 }}>
              <span className="pill pill--good" style={{ width: "fit-content" }}>
                <Users size={13} strokeWidth={2} /> For Candidates
              </span>
              <h3 style={{ font: "600 var(--fs-2xl)/1.18 var(--font-head)" }}>
                One master profile. Full stage visibility.
              </h3>
              <p className="muted" style={{ fontSize: "var(--fs-base)", lineHeight: 1.55 }}>
                Register with email or Telegram, apply to verified vacancies without recreating your CV, confirm interview slots, and respond to formal job offers in one place.
              </p>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              <Link href="/jobs" className="btn btn--primary">
                Browse Open Jobs <ArrowRight size={15} />
              </Link>
              {user?.portal_type === "candidate" ? (
                <Link href="/portal" className="btn">
                  Go to My Portal
                </Link>
              ) : (
                <button type="button" className="btn" onClick={() => openAuth("register")}>
                  Register Free
                </button>
              )}
            </div>
          </div>

          <div className="card" style={{ display: "grid", gap: 14, alignContent: "space-between" }}>
            <div style={{ display: "grid", gap: 10 }}>
              <span className="pill pill--accent" style={{ width: "fit-content" }}>
                <ShieldCheck size={13} strokeWidth={2} /> For Agency Teams &amp; Clients
              </span>
              <h3 style={{ font: "600 var(--fs-2xl)/1.18 var(--font-head)" }}>
                Backoffice ATS, CRM, AI JD &amp; Finance
              </h3>
              <p className="muted" style={{ fontSize: "var(--fs-base)", lineHeight: 1.55 }}>
                Manage leads, service agreements, AI-generated job descriptions, Kanban candidate pipelines, interview schedules, placements, and guarantees from the agency workspace.
              </p>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              <Link href="/workspace" className="btn btn--lime">
                <Building2 size={15} strokeWidth={1.9} /> Open Workspace
              </Link>
              <Link href="/workspace?section=jobs" className="btn">
                Manage Job Requests
              </Link>
            </div>
          </div>
        </section>
      </div>
    </PublicShell>
  );
}
