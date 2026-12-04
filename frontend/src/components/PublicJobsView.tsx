"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowUpRight,
  Briefcase,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  MapPin,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  SlidersHorizontal,
} from "lucide-react";
import {
  CAMBODIA_PROVINCES,
  getDistrictsForProvince,
} from "@/lib/cambodiaLocations";
import {
  formatEmploymentType,
  formatPublicLocation,
  formatSalaryBand,
  splitJdAndJr,
} from "@/lib/jobHelpers";
import { PublicShell } from "./PublicShell";
import { SearchableSelect } from "./SearchableSelect";
import { useSession } from "./SessionContext";
import { usePublicJobsFeed } from "./usePublicJobsFeed";

const EMPLOYMENT_TYPES = [
  { value: "all", label: "All Types" },
  { value: "full_time", label: "Full-time" },
  { value: "part_time", label: "Part-time" },
  { value: "contract", label: "Contract" },
];

const EXPERIENCE_BANDS = [
  { value: "all", label: "Any experience" },
  { value: "0-2", label: "0 – 2 years" },
  { value: "3-5", label: "3 – 5 years" },
  { value: "5+", label: "5+ years" },
];

export function PublicJobsView() {
  const searchParams = useSearchParams();
  const { showToast } = useSession();

  const [query, setQuery] = useState(() => searchParams.get("q") ?? "");
  const [province, setProvince] = useState(() => searchParams.get("province") ?? "all");
  const [district, setDistrict] = useState(() => searchParams.get("district") ?? "all");
  const [department, setDepartment] = useState(() => searchParams.get("department") ?? "all");
  const [empType, setEmpType] = useState(() => searchParams.get("type") ?? "all");
  const [expBand, setExpBand] = useState("all");
  const [sortBy, setSortBy] = useState<"newest" | "salary" | "experience">("newest");
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const { jobs, appliedJobIds, loading, isLiveApi, applyingId, reload, handleApply } =
    usePublicJobsFeed({
      province_city: province,
      district,
    });

  const provinceOptions = useMemo(
    () => [
      { value: "all", label: "All Provinces / Cities", sub: "Nationwide openings" },
      ...CAMBODIA_PROVINCES.map((p) => ({
        value: p.name,
        label: p.name,
        sub: `${p.districts.length} districts`,
      })),
    ],
    []
  );

  const districtOptions = useMemo(() => {
    const districts = province !== "all" ? getDistrictsForProvince(province) : [];
    return [
      { value: "all", label: "All Districts / Khans", sub: province === "all" ? "Select a province first" : `All in ${province}` },
      ...districts.map((d) => ({ value: d, label: d })),
    ];
  }, [province]);

  const departmentOptions = useMemo(() => {
    const unique = Array.from(
      new Set(jobs.map((j) => j.department).filter(Boolean))
    ).sort();
    return [
      { value: "all", label: "All Departments" },
      ...unique.map((d) => ({ value: d, label: d })),
    ];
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

      if (!q) return true;
      const haystack = [
        job.title,
        job.job_code,
        job.department,
        job.province_city,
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
    return [...list].sort((a, b) => b.id - a.id);
  }, [department, district, empType, expBand, jobs, province, query, sortBy]);

  const activeJob = useMemo(
    () => filteredJobs.find((j) => j.id === selectedId) ?? filteredJobs[0] ?? null,
    [filteredJobs, selectedId]
  );

  const hasFilters =
    Boolean(query.trim()) ||
    province !== "all" ||
    district !== "all" ||
    department !== "all" ||
    empType !== "all" ||
    expBand !== "all";

  const clearFilters = () => {
    setQuery("");
    setProvince("all");
    setDistrict("all");
    setDepartment("all");
    setEmpType("all");
    setExpBand("all");
  };

  const handleCopyLink = async (jobId: number) => {
    const url =
      typeof window !== "undefined" ? `${window.location.origin}/jobs/${jobId}` : `/jobs/${jobId}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast("Job link copied to clipboard");
    } catch {
      showToast(`Share link: /jobs/${jobId}`);
    }
  };

  const activeJobParts = activeJob ? splitJdAndJr(activeJob.description) : null;
  const activeApplied = activeJob ? appliedJobIds.has(activeJob.id) : false;

  return (
    <PublicShell openJobsCount={jobs.length}>
      <div className="pub-wrap">
        {/* Header */}
        <div className="phead" style={{ marginBottom: 0 }}>
          <div className="phead__text">
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 6 }}>
              <span className={`pill ${isLiveApi ? "pill--good" : "pill--plain"}`}>
                {isLiveApi ? "Live Public Vacancies" : "Preview Mode"}
              </span>
              <span className="pill pill--accent">
                {filteredJobs.length} {filteredJobs.length === 1 ? "role" : "roles"} available
              </span>
            </div>
            <h1>Open Jobs</h1>
            <p>
              Search permanent-placement vacancies by role, skill, department, and Cambodia province or district.
            </p>
          </div>

          <div className="phead__actions">
            <button type="button" className="btn" onClick={() => void reload()} disabled={loading}>
              <RefreshCw size={15} strokeWidth={1.8} /> {loading ? "Syncing..." : "Refresh"}
            </button>
            <Link href="/workspace?section=jobs" className="btn btn--lime">
              Manage in Workspace <ArrowUpRight size={15} strokeWidth={2} />
            </Link>
          </div>
        </div>

        {/* Filter Bar */}
        <section className="card pub-filterbar" aria-label="Filter jobs">
          <div className="pub-filterbar__row">
            <div className="inwrap">
              <Search size={16} strokeWidth={1.8} />
              <input
                type="search"
                className="input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search title, skill (e.g. Python, Figma), or JOB code..."
                aria-label="Search open jobs"
              />
            </div>

            <SearchableSelect
              value={province}
              onChange={(val) => {
                setProvince(val);
                setDistrict("all");
              }}
              options={provinceOptions}
              placeholder="Province / City"
              searchPlaceholder="Search Cambodia provinces..."
            />

            <SearchableSelect
              value={district}
              onChange={setDistrict}
              options={districtOptions}
              disabled={province === "all"}
              placeholder="District / Khan"
              searchPlaceholder="Search districts..."
            />

            <SearchableSelect
              value={department}
              onChange={setDepartment}
              options={departmentOptions}
              placeholder="Department"
              searchPlaceholder="Filter department..."
            />

            <select
              className="select"
              value={expBand}
              onChange={(e) => setExpBand(e.target.value)}
              aria-label="Filter by experience"
            >
              {EXPERIENCE_BANDS.map((band) => (
                <option key={band.value} value={band.value}>
                  {band.label}
                </option>
              ))}
            </select>
          </div>

          <div className="pub-filterbar__chips">
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              <span className="muted" style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: "var(--fs-xs)", fontWeight: 700 }}>
                <SlidersHorizontal size={13} strokeWidth={1.9} /> Type:
              </span>
              {EMPLOYMENT_TYPES.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  className="chip"
                  aria-pressed={empType === item.value}
                  onClick={() => setEmpType(item.value)}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <select
                className="select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as "newest" | "salary" | "experience")}
                aria-label="Sort jobs"
                style={{ width: "auto", minWidth: 165 }}
              >
                <option value="newest">Sort: Newest first</option>
                <option value="salary">Sort: Highest salary</option>
                <option value="experience">Sort: Experience</option>
              </select>

              {hasFilters && (
                <button type="button" className="btn btn--sm" onClick={clearFilters}>
                  <RotateCcw size={13} strokeWidth={1.9} /> Clear filters
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Split Master-Detail Job Board */}
        {filteredJobs.length === 0 ? (
          <section className="card" style={{ textAlign: "center", padding: "42px 24px", display: "grid", gap: 12, justifyItems: "center" }}>
            <Briefcase size={28} strokeWidth={1.6} className="muted" />
            <h2 style={{ font: "600 var(--fs-2xl)/1.2 var(--font-head)" }}>
              No matching open positions
            </h2>
            <p className="muted" style={{ maxWidth: 460 }}>
              Try clearing one of your province, department, or keyword filters to see all available permanent roles.
            </p>
            <button type="button" className="btn btn--primary" onClick={clearFilters}>
              <RotateCcw size={15} /> Reset all filters
            </button>
          </section>
        ) : (
          <div className="pub-board">
            {/* List Column */}
            <div className="pub-board__list">
              {filteredJobs.map((job) => {
                const isSelected = activeJob?.id === job.id;
                const applied = appliedJobIds.has(job.id);
                const { description } = splitJdAndJr(job.description);

                return (
                  <article
                    key={job.id}
                    className={`pub-job-card${isSelected ? " pub-job-card--selected" : ""}`}
                    onClick={() => setSelectedId(job.id)}
                    style={{ cursor: "pointer" }}
                  >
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
                      <Link
                        href={`/jobs/${job.id}`}
                        className="pub-job-card__title"
                        onClick={(e) => e.stopPropagation()}
                      >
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
                      <span style={{ color: "var(--ink)", fontWeight: 700 }}>
                        {formatSalaryBand(job.salary_min, job.salary_max, job.currency)}
                      </span>
                    </div>

                    <p className="pub-job-card__desc">{description}</p>

                    {job.required_skills?.length > 0 && (
                      <div className="pub-skills">
                        {job.required_skills.slice(0, 5).map((skill) => (
                          <span key={skill} className="pub-skill">
                            {skill}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="pub-job-card__foot">
                      <Link
                        href={`/jobs/${job.id}`}
                        className="btn btn--sm"
                        onClick={(e) => e.stopPropagation()}
                      >
                        Full details <ArrowUpRight size={14} />
                      </Link>
                      <button
                        type="button"
                        className={applied ? "btn btn--sm" : "btn btn--primary btn--sm"}
                        disabled={applied || applyingId === job.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleApply(job);
                        }}
                      >
                        {applied ? (
                          <>
                            <CheckCircle2 size={14} /> Applied
                          </>
                        ) : (
                          <>
                            <Send size={14} /> {applyingId === job.id ? "Applying..." : "Apply"}
                          </>
                        )}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Sticky Preview Panel */}
            {activeJob && (
              <aside className="card pub-board__detail" aria-label="Selected job details">
                <div style={{ display: "grid", gap: 10 }}>
                  <div className="pub-job-card__top">
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <span className="pill pill--plain">{activeJob.job_code}</span>
                      <span className="pill pill--info">
                        {formatEmploymentType(activeJob.employment_type)}
                      </span>
                      {activeApplied && <span className="pill pill--good">Applied</span>}
                    </div>
                    <button
                      type="button"
                      className="btn btn--sm"
                      onClick={() => void handleCopyLink(activeJob.id)}
                    >
                      <Copy size={13} /> Share
                    </button>
                  </div>

                  <div>
                    <h2 style={{ font: "600 var(--fs-2xl)/1.18 var(--font-head)", letterSpacing: "-0.02em" }}>
                      {activeJob.title}
                    </h2>
                    <p className="muted" style={{ marginTop: 4, fontWeight: 600 }}>
                      {activeJob.department || "General"}
                    </p>
                  </div>

                  <div className="pub-pulse-grid">
                    <div className="pub-pulse-tile">
                      <small>Compensation</small>
                      <b style={{ fontSize: "var(--fs-lg)" }}>
                        {formatSalaryBand(activeJob.salary_min, activeJob.salary_max, activeJob.currency)}
                      </b>
                    </div>
                    <div className="pub-pulse-tile">
                      <small>Experience</small>
                      <b style={{ fontSize: "var(--fs-lg)" }}>
                        {activeJob.experience_years}+ years
                      </b>
                    </div>
                  </div>

                  <div className="pub-job-card__meta">
                    <span>
                      <MapPin size={14} strokeWidth={1.8} />
                      {[activeJob.province_city, activeJob.district, activeJob.address_detail]
                        .filter(Boolean)
                        .join(" · ") || activeJob.location || "Cambodia"}
                    </span>
                    {activeJob.deadline && (
                      <span>
                        <Calendar size={14} strokeWidth={1.8} />
                        Apply before {activeJob.deadline}
                      </span>
                    )}
                  </div>

                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", paddingTop: 4 }}>
                    <button
                      type="button"
                      className={activeApplied ? "btn" : "btn btn--primary"}
                      style={{ flex: 1 }}
                      disabled={activeApplied || applyingId === activeJob.id}
                      onClick={() => void handleApply(activeJob)}
                    >
                      {activeApplied ? (
                        <>
                          <CheckCircle2 size={16} /> Application Submitted
                        </>
                      ) : (
                        <>
                          <Send size={15} /> {applyingId === activeJob.id ? "Submitting..." : "Apply for this Position"}
                        </>
                      )}
                    </button>
                    <Link href={`/jobs/${activeJob.id}`} className="btn">
                      Open Page <ArrowUpRight size={15} />
                    </Link>
                  </div>
                </div>

                <hr style={{ border: 0, borderTop: "1px solid var(--line)", margin: 0 }} />

                {activeJob.required_skills?.length > 0 && (
                  <div style={{ display: "grid", gap: 8 }}>
                    <b style={{ fontSize: "var(--fs-sm)" }}>Required Skills</b>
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
                  <b style={{ fontSize: "var(--fs-sm)" }}>Job Description</b>
                  <div className="pub-prose">
                    {activeJobParts?.description || "No job description provided."}
                  </div>
                </div>

                {activeJobParts?.requirements && (
                  <div style={{ display: "grid", gap: 8 }}>
                    <b style={{ fontSize: "var(--fs-sm)" }}>Job Requirements</b>
                    <div className="pub-prose">{activeJobParts.requirements}</div>
                  </div>
                )}
              </aside>
            )}
          </div>
        )}
      </div>
    </PublicShell>
  );
}
