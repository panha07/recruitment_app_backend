"use client";

import { HomeJobCarousel } from "./HomeJobCarousel";
import { JobIcon } from "./JobIcon";
import { usePublicLanguage } from "./usePublicLanguage";
import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { gsap } from "gsap";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ArrowUpRight,
  Code2,
  Landmark,
  MapPin,
  Megaphone,
  PackageCheck,
  PenTool,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
} from "lucide-react";
import { CAMBODIA_PROVINCES } from "@/lib/cambodiaLocations";
import { formatSalaryBand, getDepartmentTone } from "@/lib/jobHelpers";
import { PublicJobCard } from "./PublicJobCard";
import { PublicShell } from "./PublicShell";
import { SearchableSelect } from "./SearchableSelect";
import { useSession } from "./SessionContext";
import { PublicJobListSkeleton } from "./Skeleton";
import { usePublicJobsFeed } from "./usePublicJobsFeed";

const HERO_QUICK_TAGS = [
  { label: "Python", href: "/jobs?q=Python" },
  { label: "TypeScript", href: "/jobs?q=TypeScript" },
  { label: "Figma", href: "/jobs?q=Figma" },
  { label: "IFRS", href: "/jobs?q=IFRS" },
  { label: "Phnom Penh", href: "/jobs?province=Phnom%20Penh" },
  { label: "Siem Reap", href: "/jobs?province=Siem%20Reap" },
];

const PLACEMENT_STEPS = [
  {
    num: "01",
    title: "Curated Intake",
    desc: "Service agreements, headcount, and Cambodia province/district specs are verified before going live.",
  },
  {
    num: "02",
    title: "One Master Profile",
    desc: "Candidates register once via email or Telegram and apply across open roles without duplicating CVs.",
  },
  {
    num: "03",
    title: "Structured Interviews",
    desc: "Coordinated HR, technical, and client panels with scorecards and versioned job offers.",
  },
  {
    num: "04",
    title: "90-Day Guarantee",
    desc: "Confirmed placements include joining verification and a 90-day replacement warranty.",
  },
];

function getDepartmentIcon(department: string) {
  const key = department.toLowerCase();
  if (key.includes("tech") || key.includes("eng")) return <Code2 size={21} strokeWidth={1.9} />;
  if (key.includes("product") || key.includes("design")) return <PenTool size={21} strokeWidth={1.9} />;
  if (key.includes("finance") || key.includes("account")) return <Landmark size={21} strokeWidth={1.9} />;
  if (key.includes("operat") || key.includes("supply")) return <PackageCheck size={21} strokeWidth={1.9} />;
  if (key.includes("sales") || key.includes("business")) return <TrendingUp size={21} strokeWidth={1.9} />;
  if (key.includes("market")) return <Megaphone size={21} strokeWidth={1.9} />;
  if (key.includes("human") || key.includes("hr")) return <Users size={21} strokeWidth={1.9} />;
  return <JobIcon size={21} />;
}

export function HomeView() {
  const { t } = usePublicLanguage();
  const dropdownMessages = {
    emptyLabel: t("No matching options"),
    clearSearchLabel: t("Clear search"),
  };
  const router = useRouter();
  const { user } = useSession();
  const { jobs, appliedJobIds, loading, error, isLiveApi, applyingId, handleApply, reload } =
    usePublicJobsFeed();

  const [keyword, setKeyword] = useState("");
  const [province, setProvince] = useState("all");
  const [department, setDepartment] = useState("all");
  const [featuredDept, setFeaturedDept] = useState("all");

  const heroIntroRef = useRef<HTMLDivElement>(null);
  const heroToolsRef = useRef<HTMLDivElement>(null);
  const homeSectionsRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const heroIntro = heroIntroRef.current;
    const heroTools = heroToolsRef.current;
    const homeSections = homeSectionsRef.current;
    if (!heroIntro || !heroTools || !homeSections) return;

    const motion = gsap.matchMedia();
    motion.add("(prefers-reduced-motion: no-preference)", (context) => {
      gsap.from(heroIntro.children, {
        opacity: 0,
        y: 14,
        duration: 0.55,
        stagger: 0.08,
        ease: "power2.out",
        clearProps: "opacity,transform",
      });

      const reveal = context.add("reveal", (target: Element) => {
        gsap.from(target, {
          opacity: 0.35,
          y: 12,
          duration: 0.45,
          ease: "power2.out",
          clearProps: "opacity,transform",
        });
      });

      const observer = new IntersectionObserver((entries) => {
        for (const { isIntersecting, target } of entries) {
          if (!isIntersecting) continue;
          observer.unobserve(target);
          if (!target.contains(document.activeElement)) reveal(target);
        }
      });

      for (const element of heroTools.children) observer.observe(element);
      homeSections.querySelectorAll("[data-home-reveal]").forEach((element) => observer.observe(element));
      return () => observer.disconnect();
    });

    return () => motion.revert();
  }, []);

  const { departments, departmentDetails, locations, topDepartments, topLocations } = useMemo(() => {
    const deptMap = new Map<string, number>();
    const detailMap = new Map<
      string,
      {
        name: string;
        count: number;
        topSalary: number | null;
        currency: string;
        skills: string[];
        sampleTitle: string;
      }
    >();
    const locMap = new Map<string, number>();
    for (const job of jobs) {
      if (job.department) {
        deptMap.set(job.department, (deptMap.get(job.department) ?? 0) + 1);
        const existing = detailMap.get(job.department);
        const jobTop = job.salary_max ?? job.salary_min ?? null;
        if (!existing) {
          detailMap.set(job.department, {
            name: job.department,
            count: 1,
            topSalary: jobTop,
            currency: job.currency || "USD",
            skills: [...(job.required_skills || [])].slice(0, 3),
            sampleTitle: job.title,
          });
        } else {
          existing.count += 1;
          if (jobTop !== null && (existing.topSalary === null || jobTop > existing.topSalary)) {
            existing.topSalary = jobTop;
          }
          for (const skill of job.required_skills || []) {
            if (!existing.skills.includes(skill) && existing.skills.length < 3) {
              existing.skills.push(skill);
            }
          }
        }
      }
      const loc = job.province_city || job.location;
      if (loc) locMap.set(loc, (locMap.get(loc) ?? 0) + 1);
    }
    const sortedDepts = [...deptMap].sort((a, b) => b[1] - a[1]).slice(0, 6);
    return {
      departments: deptMap,
      departmentDetails: sortedDepts.map(([name]) => detailMap.get(name)!),
      locations: locMap,
      topDepartments: sortedDepts,
      topLocations: [...locMap].sort((a, b) => b[1] - a[1]).slice(0, 6),
    };
  }, [jobs]);

  const provinceOptions = useMemo(
    () => [
      { value: "all", label: t("All Provinces / Cities"), sub: t("Nationwide openings") },
      ...CAMBODIA_PROVINCES.map((p) => ({
        value: p.name,
        label: t(p.name),
        sub: t("{count} districts", { count: p.districts.length }),
      })),
    ],
    [t]
  );

  const departmentOptions = useMemo(
    () => [
      { value: "all", label: t("All Departments"), sub: t("{count} open roles", { count: jobs.length }) },
      ...[...departments.keys()].sort().map((name) => ({
        value: name,
        label: name,
        sub: t("{count} open", { count: departments.get(name) ?? 0 }),
      })),
    ],
    [departments, jobs.length, t]
  );

  const featuredJobs = useMemo(() => {
    const list =
      featuredDept === "all"
        ? jobs
        : jobs.filter((job) => job.department === featuredDept);
    return list.slice(0, 6);
  }, [featuredDept, jobs]);

  function handleHeroSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (keyword.trim()) params.set("q", keyword.trim());
    if (province !== "all") params.set("province", province);
    if (department !== "all") params.set("department", department);
    router.push(params.size ? `/jobs?${params}` : "/jobs");
  }

  return (
    <PublicShell openJobsCount={jobs.length}>
      {/* Hero */}
      <section className="career-hero career-hero--home" aria-labelledby="home-title">
        <div className="career-frame career-hero__inner" ref={heroIntroRef}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
            <span className="pill pill--accent">
              <Sparkles size={13} strokeWidth={2} /> {t("Permanent-Placement Recruitment")}
            </span>
            <span className={`pill ${isLiveApi ? "pill--good" : "pill--plain"}`}>
              {loading
                ? t("Checking open roles…")
                : t("{count} live positions", { count: jobs.length })}
            </span>
          </div>

          <h1 id="home-title">
            {t("Find your next role")} <em className="career-highlight">{t("in Cambodia.")}</em>
          </h1>

          <p>
            {t("Search verified full-time and specialist roles across Phnom Penh, Siem Reap, and Preah Sihanouk—backed by transparent screening and a 90-day placement guarantee.")}
          </p>

        </div>

        <HomeJobCarousel jobs={jobs.slice(0, 6)} />

        <div className="career-frame career-hero__inner career-hero__tools" ref={heroToolsRef}>
          <form className="pub-search career-search" onSubmit={handleHeroSearch} role="search">
            <div className="pub-search__field">
              <Search size={17} strokeWidth={1.8} aria-hidden="true" />
              <input
                type="search"
                className="input"
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                placeholder={t("Job title, skill, or JOB code...")}
                aria-label={t("Job title or keywords")}
              />
            </div>

            <SearchableSelect
              {...dropdownMessages}
              value={province}
              onChange={setProvince}
              options={provinceOptions}
              icon={<MapPin size={16} strokeWidth={1.8} />}
              ariaLabel={t("Province or city")}
              placeholder={t("All locations")}
              searchPlaceholder={t("Search Cambodia provinces...")}
            />

            <SearchableSelect
              {...dropdownMessages}
              value={department}
              onChange={setDepartment}
              options={departmentOptions}
              icon={<JobIcon size={16} />}
              ariaLabel={t("Department")}
              placeholder={t("All departments")}
              searchPlaceholder={t("Search departments...")}
            />

            <button type="submit" className="btn btn--primary">
              {t("Find jobs")} <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
            </button>
          </form>

          <div className="pub-cats" style={{ justifyContent: "center" }}>
            <small className="muted" style={{ fontWeight: 700, marginRight: 2 }}>
              {t("Trending:")}
            </small>
            {HERO_QUICK_TAGS.map((tag) => (
              <Link key={tag.label} href={tag.href} className="chip">
                {t(tag.label)}
              </Link>
            ))}
          </div>

          <div className="career-stats" aria-label={t("Agency highlights")}>
            <div className="career-stat">
              <b>{jobs.length}</b>
              <small>{t("Open positions")}</small>
            </div>
            <div className="career-stat">
              <b>{Math.max(1, locations.size)}</b>
              <small>{t("Active hiring hubs")}</small>
            </div>
            <div className="career-stat">
              <b>{t("90 days")}</b>
              <small>{t("Replacement guarantee")}</small>
            </div>
            <div className="career-stat">
              <b>{t("1 profile")}</b>
              <small>{t("Apply across all roles")}</small>
            </div>
          </div>
        </div>
      </section>

      <div className="career-frame career-home" ref={homeSectionsRef}>
        {/* Featured Jobs with Live Department Tabs */}
        <section className="pub-section" id="featured-jobs">
          <div className="pub-section__head" data-home-reveal>
            <div>
              <h2>{t("Featured open positions")}</h2>
              <p className="muted">
                {loading
                  ? t("Checking for open positions…")
                  : t("Showing {featured} of {total} live permanent openings", { featured: featuredJobs.length, total: jobs.length })}
              </p>
            </div>
            <Link href="/jobs" className="btn">
              {t("Browse all")} {jobs.length} {t("jobs")} <ArrowRight size={15} strokeWidth={1.9} />
            </Link>
          </div>

          {topDepartments.length > 1 && (
            <div className="pub-cats" role="group" aria-label={t("Filter featured jobs by department")}>
              <button
                type="button"
                aria-pressed={featuredDept === "all"}
                className="chip"
                onClick={() => setFeaturedDept("all")}
              >
                {t("All (")}{jobs.length})
              </button>
              {topDepartments.map(([name, count]) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={featuredDept === name}
                  className="chip"
                  onClick={() => setFeaturedDept(name)}
                >
                  {name} ({count})
                </button>
              ))}
            </div>
          )}

          <div data-home-reveal>
            {loading ? (
              <PublicJobListSkeleton count={3} layoutMode="grid" />
            ) : error ? (
              <div className="card" style={{ padding: 24, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                <p className="muted">{error}</p>
                <button type="button" className="btn btn--sm" onClick={() => void reload()}>
                  {t("Retry")}
                </button>
              </div>
            ) : featuredJobs.length > 0 ? (
              <div className="career-featured">
                {featuredJobs.map((job) => (
                  <PublicJobCard
                    key={job.id}
                    job={job}
                    applied={appliedJobIds.has(job.id)}
                    applying={applyingId === job.id}
                    onApply={() => void handleApply(job)}
                  />
                ))}
              </div>
            ) : (
              <div className="card" style={{ padding: 24 }}>
                <p className="muted">{t("No positions match this department right now.")}</p>
              </div>
            )}
          </div>
        </section>

        {/* How First Solutions Works */}
        <section className="pub-section" aria-labelledby="flow-title">
          <div className="pub-section__head" data-home-reveal>
            <div>
              <h2 id="flow-title">{t("How First Solutions works")}</h2>
              <p className="muted">
                {t("End-to-end permanent placement workflow from intake to guarantee completion.")}
              </p>
            </div>
          </div>
          <div className="pub-flow-grid">
            {PLACEMENT_STEPS.map((step) => (
              <div key={step.num} className="pub-flow-step" data-home-reveal>
                <span className="pub-flow-step__num">{step.num}</span>
                <b style={{ fontSize: "var(--fs-lg)" }}>{t(step.title)}</b>
                <p className="muted" style={{ fontSize: "var(--fs-sm)", lineHeight: 1.5 }}>
                  {t(step.desc)}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Browse by Department */}
        {departmentDetails.length > 0 && (
          <section className="pub-section" aria-labelledby="departments-title">
            <div className="pub-section__head">
              <div>
                <h2 id="departments-title">{t("Browse by department")}</h2>
                <p className="muted">{t("Explore active teams, top skills, and salary ceilings.")}</p>
              </div>
              <Link href="/jobs" className="btn btn--sm">
                {t("View all")} <ArrowRight size={14} />
              </Link>
            </div>
            <div className="career-directory">
              {departmentDetails.map((dept) => {
                const tone = getDepartmentTone(dept.name);
                const sharePct = Math.max(14, Math.round((dept.count / Math.max(1, jobs.length)) * 100));
                return (
                  <Link
                    key={dept.name}
                    className="career-dept-card"
                    href={`/jobs?department=${encodeURIComponent(dept.name)}`}
                  >
                    <div className="career-dept-card__top">
                      <span
                        className="career-icon career-dept-card__ico"
                        style={{ background: tone.bg, color: tone.fg }}
                        aria-hidden="true"
                      >
                        {getDepartmentIcon(dept.name)}
                      </span>
                      <span className="pill pill--plain">
                        {t(dept.count === 1 ? "{count} open role" : "{count} open roles", { count: dept.count })}
                      </span>
                    </div>

                    <div style={{ display: "grid", gap: 4 }}>
                      <strong className="career-dept-card__title">{dept.name}</strong>
                      <small className="muted" style={{ fontSize: "var(--fs-sm)", fontWeight: 600 }}>
                        {dept.topSalary
                          ? formatSalaryBand(null, dept.topSalary, dept.currency, t)
                          : dept.sampleTitle}
                      </small>
                    </div>

                    {dept.skills.length > 0 && (
                      <div className="pub-skills">
                        {dept.skills.map((skill) => (
                          <span key={skill} className="pub-skill">
                            {skill}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="career-dept-card__foot">
                      <span className="meter" style={{ flex: 1 }} aria-hidden="true">
                        <i style={{ width: `${sharePct}%`, background: tone.fg }} />
                      </span>
                      <span className="career-dept-card__cta">
                        {t("Explore")} <ArrowUpRight size={15} aria-hidden="true" />
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* Browse by Location */}
        {topLocations.length > 0 && (
          <section className="pub-section" aria-labelledby="locations-title">
            <div className="pub-section__head">
              <div>
                <h2 id="locations-title">{t("Browse by location")}</h2>
                <p className="muted">{t("Explore opportunities across Cambodia's commercial hubs.")}</p>
              </div>
            </div>
            <div className="career-directory">
              {topLocations.map(([name, count]) => (
                <Link
                  key={name}
                  className="career-directory__link"
                  href={`/jobs?province=${encodeURIComponent(name)}`}
                >
                  <span
                    className="career-icon"
                    style={{ background: "var(--sage)", color: "var(--sage-ink)" }}
                    aria-hidden="true"
                  >
                    <MapPin size={19} strokeWidth={1.9} />
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <strong>{t(name)}</strong>
                    <small>{t(count === 1 ? "{count} open role" : "{count} open roles", { count })}</small>
                  </span>
                  <ArrowUpRight size={16} className="muted" aria-hidden="true" />
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Dual Portals */}
        <section className="pub-portals-grid career-portals" id="employers">
          <div className="card" data-home-reveal>
            <span className="pill pill--good">
              <Users size={13} strokeWidth={2} /> {t("For Candidates")}
            </span>
            <h2>{t("Manage your applications")}</h2>
            <p className="muted" style={{ lineHeight: 1.55 }}>
              {t("Apply with one profile, register with email or Telegram, confirm interview times, and respond to formal offers from your candidate portal.")}
            </p>
            <div className="career-job__actions" style={{ marginTop: 4 }}>
              <Link href="/jobs" className="btn btn--primary">
                {t("Browse jobs")} <ArrowRight size={15} />
              </Link>
              {user?.portal_type === "candidate" ? (
                <Link href="/portal" className="btn">{t("Candidate portal")}</Link>
              ) : (
                <Link href="/register" className="btn">
                  {t("Create a candidate account")}
                </Link>
              )}
            </div>
          </div>

          <div className="card" data-home-reveal>
            <span className="pill pill--accent">
              <ShieldCheck size={13} strokeWidth={2} /> {t("For Employers & Staff")}
            </span>
            <h2>{t("Hiring for your team?")}</h2>
            <p className="muted" style={{ lineHeight: 1.55 }}>
              {t("Coordinate hiring, from client relationships and job descriptions to interviews and placement guarantees.")}
            </p>
            <div className="career-job__actions" style={{ marginTop: 4 }}>
              {user?.portal_type === "staff" ? (
                <Link href="/admin/dashboard" className="btn btn--lime">
                  {t("Open staff workspace")} <ArrowRight size={15} />
                </Link>
              ) : (
                <Link href="/login?next=%2Fadmin%2Fdashboard" className="btn btn--lime">
                  {t("Staff sign in")}
                </Link>
              )}
            </div>
          </div>
        </section>
      </div>
    </PublicShell>
  );
}
