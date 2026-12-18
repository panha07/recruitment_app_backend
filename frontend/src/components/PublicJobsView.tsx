"use client";

import { JobIcon } from "./JobIcon";
import { AdminPageSizeSelect, Pagination, usePagination } from "./AdminPagination";
import { usePublicLanguage } from "./usePublicLanguage";
import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowUpRight,
  Award,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  DollarSign,
  LayoutGrid,
  List,
  MapPin,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import {
  CAMBODIA_PROVINCES,
  getDistrictsForProvince,
} from "@/lib/cambodiaLocations";
import {
  formatEmploymentType,
  formatPublicLocation,
  formatSalaryBand,
  getDepartmentTone,
  parseRequirementsList,
  splitJdAndJr,
} from "@/lib/jobHelpers";
import { PublicJobCard } from "./PublicJobCard";
import { PublicApplyModal } from "./PublicApplyModal";
import { JobContentEmptyState } from "./JobContentEmptyState";
import { PublicShell } from "./PublicShell";
import { SearchableSelect } from "./SearchableSelect";
import { useSession } from "./SessionContext";
import { PublicJobListSkeleton } from "./Skeleton";
import { SortDropdown, SortOption } from "./SortDropdown";
import { usePublicJobsFeed } from "./usePublicJobsFeed";

const EMPLOYMENT_TYPES = [
  { value: "all", label: "All" },
  { value: "full_time", label: "Full-time" },
  { value: "part_time", label: "Part-time" },
  { value: "contract", label: "Contract" },
];

const EXPERIENCE_BANDS = [
  { value: "all", label: "Any" },
  { value: "0-2", label: "0–2 yrs" },
  { value: "3-5", label: "3–5 yrs" },
  { value: "5+", label: "5+ yrs" },
];

const SALARY_FLOORS = [
  { value: 0, label: "Any" },
  { value: 1000, label: "$1,000+" },
  { value: 1500, label: "$1,500+" },
  { value: 2000, label: "$2,000+" },
];

const JOBS_PER_PAGE = 10;
const PUBLIC_PAGE_SIZE_OPTIONS = [10, 20, 50] as const;

const QUICK_TAGS = ["Python", "TypeScript", "Figma", "IFRS", "Phnom Penh", "Siem Reap"];

type JobSortKey = "newest" | "salary" | "experience" | "deadline";

const SORT_OPTIONS: SortOption<JobSortKey>[] = [
  {
    value: "newest",
    label: "Newest first",
    sub: "Recently published vacancies",
    icon: <Sparkles size={15} strokeWidth={2} />,
    toneBg: "var(--accent-2)",
    toneFg: "var(--on-accent-2)",
  },
  {
    value: "salary",
    label: "Highest salary",
    sub: "Top monthly compensation",
    icon: <DollarSign size={15} strokeWidth={2} />,
    toneBg: "var(--leaf)",
    toneFg: "var(--leaf-ink)",
  },
  {
    value: "experience",
    label: "Least experience",
    sub: "Entry & mid-level roles first",
    icon: <Award size={15} strokeWidth={2} />,
    toneBg: "var(--sky)",
    toneFg: "var(--sky-ink)",
  },
  {
    value: "deadline",
    label: "Closing soon",
    sub: "Nearest application deadline",
    icon: <CalendarClock size={15} strokeWidth={2} />,
    toneBg: "var(--clay)",
    toneFg: "var(--clay-ink)",
  },
];

export function PublicJobsView() {
  const searchParams = useSearchParams();
  return <PublicJobsBoard key={searchParams.toString()} searchParams={searchParams} />;
}

function PublicJobsBoard({ searchParams }: { searchParams: ReturnType<typeof useSearchParams> }) {
  const { t } = usePublicLanguage();
  const dropdownMessages = {
    emptyLabel: t("No matching options"),
    clearSearchLabel: t("Clear search"),
  };
  const { showToast } = useSession();

  const [query, setQuery] = useState(() => searchParams.get("q") ?? "");
  const [province, setProvince] = useState(() => searchParams.get("province") ?? "all");
  const [district, setDistrict] = useState(() => searchParams.get("district") ?? "all");
  const [department, setDepartment] = useState(() => searchParams.get("department") ?? "all");
  const [empType, setEmpType] = useState(() => searchParams.get("type") ?? "all");
  const [expBand, setExpBand] = useState("all");
  const [minSalary, setMinSalary] = useState<number>(0);
  const [sortBy, setSortBy] = useState<JobSortKey>("newest");
  const [layoutMode, setLayoutMode] = useState<"list" | "grid">("list");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const resultsHeadingRef = useRef<HTMLHeadingElement>(null);
  const filterKey = JSON.stringify([query.trim(), province, district, department, empType, expBand, minSalary, sortBy]);

  const {
    jobs,
    appliedJobIds,
    loading,
    error,
    isLiveApi,
    applyingId,
    applyTarget,
    closeApplyModal,
    markJobApplied,
    reload,
    handleApply,
  } = usePublicJobsFeed();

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

  const districtOptions = useMemo(() => {
    const districts = province !== "all" ? getDistrictsForProvince(province) : [];
    return [
      {
        value: "all",
        label: t("All Districts / Khans"),
        sub: province === "all" ? t("Select a province first") : t("All in {province}", { province: t(province) }),
      },
      ...districts.map((d) => ({ value: d, label: d })),
    ];
  }, [province, t]);

  const departmentCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const job of jobs) {
      if (job.department) {
        map.set(job.department, (map.get(job.department) ?? 0) + 1);
      }
    }
    return map;
  }, [jobs]);

  const departmentOptions = useMemo(() => {
    const unique = Array.from(departmentCounts.keys()).sort();
    return [
      { value: "all", label: t("All Departments"), sub: t("{count} total roles", { count: jobs.length }) },
      ...unique.map((d) => ({
        value: d,
        label: d,
        sub: t("{count} open", { count: departmentCounts.get(d) ?? 0 }),
      })),
    ];
  }, [departmentCounts, jobs.length, t]);

  const empTypeCounts = useMemo(() => {
    const counts: Record<string, number> = { all: jobs.length };
    for (const job of jobs) {
      counts[job.employment_type] = (counts[job.employment_type] ?? 0) + 1;
    }
    return counts;
  }, [jobs]);

  const filteredJobs = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = jobs.filter((job) => {
      if (province !== "all") {
        const provMatch =
          job.province_city?.toLowerCase() === province.toLowerCase() ||
          job.location?.toLowerCase().includes(province.toLowerCase());
        if (!provMatch) return false;
      }
      if (district !== "all") {
        const distMatch =
          job.district?.toLowerCase() === district.toLowerCase() ||
          job.location?.toLowerCase().includes(district.toLowerCase());
        if (!distMatch) return false;
      }
      if (department !== "all" && job.department !== department) return false;
      if (empType !== "all" && job.employment_type !== empType) return false;
      if (expBand === "0-2" && job.experience_years > 2) return false;
      if (expBand === "3-5" && (job.experience_years < 3 || job.experience_years > 5)) return false;
      if (expBand === "5+" && job.experience_years < 5) return false;
      if (minSalary > 0) {
        const topSal = job.salary_max ?? job.salary_min ?? 0;
        if (topSal < minSalary) return false;
      }

      if (!q) return true;
      const haystack = [
        job.title,
        job.job_code,
        job.department,
        job.province_city,
        job.province_city && t(job.province_city),
        job.district,
        job.location,
        job.description,
        ...(job.required_skills || []),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });

    if (sortBy === "salary") {
      return [...list].sort(
        (a, b) => (b.salary_max ?? b.salary_min ?? 0) - (a.salary_max ?? a.salary_min ?? 0)
      );
    }
    if (sortBy === "experience") {
      return [...list].sort((a, b) => a.experience_years - b.experience_years);
    }
    if (sortBy === "deadline") {
      return [...list].sort((a, b) => {
        if (!a.deadline && !b.deadline) return b.id - a.id;
        if (!a.deadline) return 1;
        if (!b.deadline) return -1;
        return a.deadline.localeCompare(b.deadline);
      });
    }
    return [...list].sort((a, b) => b.id - a.id);
  }, [department, district, empType, expBand, jobs, minSalary, province, query, sortBy, t]);

  const jobPagination = usePagination(filteredJobs, {
    initialPageSize: JOBS_PER_PAGE,
    resetKey: filterKey,
  });
  const visibleJobs = jobPagination.pagedItems;
  const activeJob = visibleJobs.find((job) => job.id === selectedId) ?? null;

  function changePage(page: number) {
    jobPagination.setPage(page);
    setSelectedId(null);
    resultsHeadingRef.current?.focus({ preventScroll: true });
    resultsHeadingRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function changePageSize(size: number) {
    jobPagination.setPageSize(size);
    setSelectedId(null);
    resultsHeadingRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const activeFilterTags = useMemo(() => {
    const tags: Array<{ key: string; label: string; clear: () => void }> = [];
    if (query.trim()) {
      tags.push({ key: "q", label: t('Search: "{query}"', { query: query.trim() }), clear: () => setQuery("") });
    }
    if (province !== "all") {
      tags.push({
        key: "province",
        label: t("Province: {province}", { province: t(province) }),
        clear: () => {
          setProvince("all");
          setDistrict("all");
        },
      });
    }
    if (district !== "all") {
      tags.push({ key: "district", label: t("District: {district}", { district }), clear: () => setDistrict("all") });
    }
    if (department !== "all") {
      tags.push({ key: "dept", label: t("Dept: {department}", { department }), clear: () => setDepartment("all") });
    }
    if (empType !== "all") {
      tags.push({
        key: "type",
        label: t("Type: {type}", { type: t(formatEmploymentType(empType)) }),
        clear: () => setEmpType("all"),
      });
    }
    if (expBand !== "all") {
      tags.push({ key: "exp", label: t("Exp: {band} yrs", { band: expBand }), clear: () => setExpBand("all") });
    }
    if (minSalary > 0) {
      tags.push({
        key: "sal",
        label: t("Salary: ${amount}+", { amount: minSalary.toLocaleString("en-US") }),
        clear: () => setMinSalary(0),
      });
    }
    return tags;
  }, [department, district, empType, expBand, minSalary, province, query, t]);

  const clearFilters = () => {
    setQuery("");
    setProvince("all");
    setDistrict("all");
    setDepartment("all");
    setEmpType("all");
    setExpBand("all");
    setMinSalary(0);
  };

  const handleCopyLink = async (jobId: number) => {
    const url =
      typeof window !== "undefined" ? `${window.location.origin}/jobs/${jobId}` : `/jobs/${jobId}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast(t("Job link copied to clipboard"));
    } catch {
      showToast(t("Share link: {url}", { url: `/jobs/${jobId}` }));
    }
  };

  const activeJobParts = activeJob ? splitJdAndJr(activeJob.description) : null;
  const activeReqItems = activeJobParts?.requirements
    ? parseRequirementsList(activeJobParts.requirements)
    : [];
  const activeApplied = activeJob ? appliedJobIds.has(activeJob.id) : false;
  const activeTone = activeJob ? getDepartmentTone(activeJob.department) : null;

  return (
    <PublicShell openJobsCount={jobs.length}>
      {/* Hero Search Header */}
      <section className="career-hero career-hero--jobs" aria-labelledby="jobs-title">
        <div className="career-frame career-hero__inner">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
            <span className="pill pill--accent">
              <Sparkles size={13} strokeWidth={2} /> {t("Permanent Positions · Cambodia")}
            </span>
            <span className={`pill ${isLiveApi ? "pill--good" : "pill--plain"}`}>
              {isLiveApi ? t("Live API Synced") : t("Preview Vacancies")}
            </span>
          </div>

          <h1 id="jobs-title">{t("Browse open jobs")}</h1>
          <p>{t("Filter verified permanent roles by keyword, province, department, and salary.")}</p>

          <div
            className="pub-search career-search career-search--jobs"
            role="search"
            aria-label={t("Search and filter jobs")}
          >
            <div className="pub-search__field">
              <Search size={17} strokeWidth={1.8} aria-hidden="true" />
              <input
                type="search"
                className="input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("Role title, skill (Python, Figma), or JOB code...")}
                aria-label={t("Search open jobs")}
              />
            </div>

            <SearchableSelect
              {...dropdownMessages}
              value={province}
              onChange={(val) => {
                setProvince(val);
                setDistrict("all");
              }}
              options={provinceOptions}
              icon={<MapPin size={16} strokeWidth={1.8} />}
              ariaLabel={t("Filter by province or city")}
              placeholder={t("Province / City")}
              searchPlaceholder={t("Search Cambodia provinces...")}
            />

            <SearchableSelect
              {...dropdownMessages}
              value={department}
              onChange={setDepartment}
              options={departmentOptions}
              icon={<JobIcon size={16} />}
              ariaLabel={t("Filter by department")}
              placeholder={t("Department")}
              searchPlaceholder={t("Search departments…")}
            />

            {activeFilterTags.length > 0 ? (
              <button
                type="button"
                className="btn"
                onClick={clearFilters}
              >
                <RotateCcw size={15} strokeWidth={1.9} /> {t("Clear")}
              </button>
            ) : (
              <a href="#job-results" className="btn btn--primary">
                {t("Explore (")}{filteredJobs.length})
              </a>
            )}
          </div>

          <div className="pub-cats" style={{ justifyContent: "center" }}>
            <small className="muted" style={{ fontWeight: 700, marginRight: 2 }}>
              {t("Quick tags:")}
            </small>
            {QUICK_TAGS.map((tag) => {
              const isSelected = query.trim().toLowerCase() === tag.toLowerCase();
              return (
                <button
                  key={tag}
                  type="button"
                  className="chip"
                  aria-pressed={isSelected}
                  onClick={() => setQuery(isSelected ? "" : tag)}
                >
                  {t(tag)}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Main 2-Column Browse Layout */}
      <div className="career-frame career-listing" id="job-results">
        {/* Left Sticky Sidebar */}
        <aside className="card career-filters" aria-label={t("Refine job filters")}>
          <div className="career-filters__heading">
            <h2>
              <SlidersHorizontal size={17} strokeWidth={1.9} aria-hidden="true" />
              {t("Refine Results")}
              {activeFilterTags.length > 0 && (
                <span className="nav__count">{activeFilterTags.length}</span>
              )}
            </h2>
            {activeFilterTags.length > 0 && (
              <button type="button" className="btn btn--sm" onClick={clearFilters}>
                {t("Reset")}
              </button>
            )}
          </div>

          <div className="career-filter-group">
            <small className="career-filter-label">{t("District / Khan")}</small>
            <SearchableSelect
              {...dropdownMessages}
              value={district}
              onChange={setDistrict}
              options={districtOptions}
              disabled={province === "all"}
              ariaLabel={t("Filter by district or khan")}
              placeholder={t("District / Khan")}
              searchPlaceholder={t("Search districts...")}
            />
            {province === "all" && (
              <small className="muted" style={{ fontSize: "var(--fs-2xs)" }}>
                {t("Choose a province above to narrow by district.")}
              </small>
            )}
          </div>

          <div className="career-filter-group">
            <small className="career-filter-label">{t("Employment Type")}</small>
            <div className="career-chip-grid">
              {EMPLOYMENT_TYPES.map((item) => {
                const count = empTypeCounts[item.value] ?? 0;
                return (
                  <button
                    key={item.value}
                    type="button"
                    className="chip"
                    aria-pressed={empType === item.value}
                    onClick={() => setEmpType(item.value)}
                  >
                    <span>{t(item.label)}</span>
                    <span style={{ opacity: 0.7 }}>({count})</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="career-filter-group">
            <small className="career-filter-label">{t("Experience Level")}</small>
            <div className="career-chip-grid">
              {EXPERIENCE_BANDS.map((band) => (
                <button
                  key={band.value}
                  type="button"
                  className="chip"
                  aria-pressed={expBand === band.value}
                  onClick={() => setExpBand(band.value)}
                >
                  {t(band.label)}
                </button>
              ))}
            </div>
          </div>

          <div className="career-filter-group">
            <small className="career-filter-label">{t("Minimum Salary")}</small>
            <div className="career-chip-grid">
              {SALARY_FLOORS.map((tier) => (
                <button
                  key={tier.value}
                  type="button"
                  className="chip"
                  aria-pressed={minSalary === tier.value}
                  onClick={() => setMinSalary(tier.value)}
                >
                  {t(tier.label)}
                </button>
              ))}
            </div>
          </div>

          <div className="career-filter-group" style={{ paddingTop: 14, borderTop: "1px solid var(--line)" }}>
            <small className="muted" style={{ fontSize: "var(--fs-xs)", lineHeight: 1.45 }}>
              {t("Recruiter or hiring manager?")}
            </small>
            <Link href="/contact" className="btn btn--sm" style={{ width: "100%" }}>
              {t("Hire with our team")} <ArrowUpRight size={14} />
            </Link>
          </div>
        </aside>

        {/* Results Column */}
        <section className="career-results" aria-label={t("Job results")}>
          <div className="card career-results__bar">
            <div role="status" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <h2 ref={resultsHeadingRef} tabIndex={-1} className="career-results__heading">
                {t(filteredJobs.length === 1 ? "{count} position found" : "{count} positions found", { count: filteredJobs.length })}
              </h2>
              <span className={`pill ${isLiveApi ? "pill--good" : "pill--plain"}`}>
                {loading ? t("Syncing…") : isLiveApi ? t("Live") : t("Offline")}
              </span>
            </div>

            <div className="career-results__tools">
              <div className="career-view-toggle" role="group" aria-label={t("Results layout")}>
                <button
                  type="button"
                  className="ibtn ibtn--sm"
                  aria-pressed={layoutMode === "list"}
                  onClick={() => setLayoutMode("list")}
                  title={t("List view with quick preview")}
                  aria-label={t("List view")}
                >
                  <List size={15} />
                </button>
                <button
                  type="button"
                  className="ibtn ibtn--sm"
                  aria-pressed={layoutMode === "grid"}
                  onClick={() => {
                    setLayoutMode("grid");
                    setSelectedId(null);
                  }}
                  title={t("Grid view")}
                  aria-label={t("Grid view")}
                >
                  <LayoutGrid size={15} />
                </button>
              </div>

              <SortDropdown
                options={SORT_OPTIONS.map((option) => ({ ...option, label: t(option.label), sub: option.sub && t(option.sub) }))}
                value={sortBy}
                onChange={setSortBy}
                ariaLabel={t("Sort open jobs")}
              />

              <AdminPageSizeSelect
                pageSize={jobPagination.pageSize}
                onPageSizeChange={changePageSize}
                options={PUBLIC_PAGE_SIZE_OPTIONS}
                label={t("Show")}
                ariaLabel={t("Jobs per page")}
                perPageLabel={t("per page")}
              />

              <button
                type="button"
                className="btn btn--sm"
                onClick={() => void reload()}
                disabled={loading}
              >
                <RefreshCw size={14} aria-hidden="true" /> {loading ? t("Syncing…") : t("Refresh")}
              </button>
            </div>
          </div>

          {activeFilterTags.length > 0 && (
            <div className="career-active-tags" aria-label={t("Active filters")}>
              {activeFilterTags.map((tag) => (
                <button
                  key={tag.key}
                  type="button"
                  className="chip"
                  aria-pressed="true"
                  onClick={tag.clear}
                >
                  <span>{tag.label}</span>
                  <X size={13} aria-hidden="true" />
                </button>
              ))}
              <button
                type="button"
                className="btn btn--sm"
                onClick={clearFilters}
              >
                {t("Clear all")}
              </button>
            </div>
          )}

          {loading && jobs.length === 0 ? (
            <PublicJobListSkeleton count={4} layoutMode={layoutMode} />
          ) : error && jobs.length === 0 ? (
            <section
              className="card"
              role="alert"
              style={{
                textAlign: "center",
                padding: "48px 24px",
                display: "grid",
                gap: 12,
                justifyItems: "center",
              }}
            >
              <h2 style={{ font: "600 var(--fs-2xl)/1.2 var(--font-head)" }}>
                {t("Could not load open positions")}
              </h2>
              <p className="muted" style={{ maxWidth: 440 }}>{error}</p>
              <button type="button" className="btn btn--primary" onClick={() => void reload()}>
                <RefreshCw size={15} /> {t("Retry")}
              </button>
            </section>
          ) : filteredJobs.length === 0 ? (
            <section
              className="card"
              style={{
                textAlign: "center",
                padding: "48px 24px",
                display: "grid",
                gap: 12,
                justifyItems: "center",
              }}
            >
              <span
                className="career-icon"
                style={{ background: "var(--well)", color: "var(--muted)" }}
                aria-hidden="true"
              >
                <JobIcon size={22} />
              </span>
              <h2 style={{ font: "600 var(--fs-2xl)/1.2 var(--font-head)" }}>
                {t("No matching open positions")}
              </h2>
              <p className="muted" style={{ maxWidth: 440 }}>
                {t("Try clearing one of your location, department, salary, or keyword filters to see all open permanent roles.")}
              </p>
              <button type="button" className="btn btn--primary" onClick={clearFilters}>
                <RotateCcw size={15} /> {t("Reset all filters")}
              </button>
            </section>
          ) : (
            <div className={layoutMode === "grid" ? "career-featured" : "pub-board__list"}>
              {visibleJobs.map((job) => (
                <React.Fragment key={job.id}>
                  <PublicJobCard
                    job={job}
                    applied={appliedJobIds.has(job.id)}
                    applying={applyingId === job.id}
                    selected={layoutMode === "list" && activeJob?.id === job.id}
                    onApply={() => void handleApply(job)}
                  />

                  {layoutMode === "list" && activeJob?.id === job.id && (
                    <aside className="card career-job-detail" aria-label={t("Selected job details")}>
                      <div className="career-job-detail__head">
                        <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                          <span
                            className="career-icon"
                            style={activeTone ? { background: activeTone.bg, color: activeTone.fg } : undefined}
                            aria-hidden="true"
                          >
                            <JobIcon size={20} />
                          </span>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 4 }}>
                              <span className="pill pill--plain">{activeJob.job_code}</span>
                              <span className="pill pill--info">
                                {t(formatEmploymentType(activeJob.employment_type))}
                              </span>
                              {activeApplied && <span className="pill pill--good">{t("Applied")}</span>}
                            </div>
                            <h2 style={{ font: "600 var(--fs-2xl)/1.18 var(--font-head)", letterSpacing: "-0.02em" }}>
                              {activeJob.title}
                            </h2>
                            <p className="muted" style={{ marginTop: 2, fontWeight: 600 }}>
                              {activeJob.department || t("General")}
                            </p>
                          </div>
                        </div>

                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            className="btn btn--sm"
                            onClick={() => void handleCopyLink(activeJob.id)}
                          >
                            <Copy size={13} /> {t("Share")}
                          </button>
                          <button
                            type="button"
                            className="ibtn ibtn--line ibtn--sm"
                            onClick={() => setSelectedId(null)}
                            aria-label={t("Close job preview")}
                          >
                            <X size={14} />
                          </button>
                        </div>
                      </div>

                      <div className="career-spec-grid">
                        <div className="pub-pulse-tile">
                          <small>{t("Monthly Compensation")}</small>
                          <b style={{ fontSize: "var(--fs-md)" }}>
                            {formatSalaryBand(activeJob.salary_min, activeJob.salary_max, activeJob.currency, t)}
                          </b>
                        </div>
                        <div className="pub-pulse-tile">
                          <small>{t("Location")}</small>
                          <b style={{ fontSize: "var(--fs-md)" }}>
                            {formatPublicLocation(activeJob, t)}
                          </b>
                        </div>
                        <div className="pub-pulse-tile">
                          <small>{t("Experience")}</small>
                          <b style={{ fontSize: "var(--fs-md)" }}>
                            {activeJob.experience_years}{t("+ years")}
                          </b>
                        </div>
                        <div className="pub-pulse-tile">
                          <small>{t("Deadline")}</small>
                          <b style={{ fontSize: "var(--fs-md)" }}>
                            {activeJob.deadline || t("Rolling intake")}
                          </b>
                        </div>
                      </div>

                      {activeJob.address_detail && (
                        <div className="pub-job-card__meta">
                          <span>
                            <MapPin size={14} strokeWidth={1.8} />
                            {[activeJob.province_city, activeJob.district, activeJob.address_detail]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                          {activeJob.deadline && (
                            <span>
                              <Calendar size={14} strokeWidth={1.8} />
                              {t("Apply before")} {activeJob.deadline}
                            </span>
                          )}
                        </div>
                      )}

                      {activeJob.required_skills?.length > 0 && (
                        <div style={{ display: "grid", gap: 8 }}>
                          <b style={{ fontSize: "var(--fs-sm)" }}>{t("Required Skills")}</b>
                          <div className="pub-skills">
                            {activeJob.required_skills.map((skill) => (
                              <span key={skill} className="pub-skill">
                                {skill}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      <div style={{ display: "grid", gap: 8 }}>
                        <b style={{ fontSize: "var(--fs-sm)" }}>{t("Job Description")}</b>
                        <div className="pub-prose">
                          {activeJobParts?.description || <JobContentEmptyState message={t("No job description provided.")} />}
                        </div>
                      </div>

                      {activeReqItems.length > 0 ? (
                        <div style={{ display: "grid", gap: 8 }}>
                          <b style={{ fontSize: "var(--fs-sm)" }}>{t("Job Requirements")}</b>
                          <ul className="career-req-list">
                            {activeReqItems.map((item) => (
                              <li key={item}>
                                <Check size={14} strokeWidth={2.2} aria-hidden="true" />
                                <span>{item}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : activeJobParts?.requirements ? (
                        <div style={{ display: "grid", gap: 8 }}>
                          <b style={{ fontSize: "var(--fs-sm)" }}>{t("Job Requirements")}</b>
                          <div className="pub-prose">{activeJobParts.requirements}</div>
                        </div>
                      ) : (
                        <div style={{ display: "grid", gap: 8 }}>
                          <b style={{ fontSize: "var(--fs-sm)" }}>{t("Job Requirements")}</b>
                          <JobContentEmptyState message={t("No job requirements provided.")} />
                        </div>
                      )}

                      <div
                        style={{
                          display: "flex",
                          gap: 8,
                          flexWrap: "wrap",
                          paddingTop: 12,
                          borderTop: "1px solid var(--line)",
                        }}
                      >
                        <button
                          type="button"
                          className={activeApplied ? "btn" : "btn btn--primary"}
                          style={{ flex: 1 }}
                          disabled={activeApplied || applyingId === activeJob.id}
                          onClick={() => void handleApply(activeJob)}
                        >
                          {activeApplied ? (
                            <>
                              <CheckCircle2 size={16} /> {t("Application Submitted")}
                            </>
                          ) : (
                            <>
                              <Send size={15} />{" "}
                              {applyingId === activeJob.id
                                ? t("Submitting...")
                                : t("Apply for this Position")}
                            </>
                          )}
                        </button>
                        <Link href={`/jobs/${activeJob.id}`} className="btn">
                          {t("Open full page")} <ArrowUpRight size={15} />
                        </Link>
                      </div>
                    </aside>
                  )}
                </React.Fragment>
              ))}
            </div>
          )}

          <Pagination
            variant="career"
            pagination={jobPagination}
            onPageChange={changePage}
            ariaLabel={t("Job results pagination")}
            previousLabel={t("Previous")}
            nextLabel={t("Next")}
            goToLabel={t("Go to")}
            formatPageLabel={(page) => t("Page {page}", { page })}
            renderSummary={({ start, end, total }) =>
              t("Showing {first}–{last} of {total} jobs", { first: start, last: end, total })
            }
          />
        </section>
      </div>

      {applyTarget && (
        <PublicApplyModal
          key={applyTarget.id}
          job={applyTarget}
          onClose={closeApplyModal}
          onApplied={markJobApplied}
        />
      )}
    </PublicShell>
  );
}
