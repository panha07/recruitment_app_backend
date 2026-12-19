"use client";

import { JobIcon } from "./JobIcon";
import { usePublicLanguage } from "./usePublicLanguage";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  MapPin,
  Send,
} from "lucide-react";
import { PublicJobItem, fetchPublicJob } from "@/lib/api";
import { copyJobShareUrl } from "@/lib/formatters";
import {
  formatEmploymentType,
  formatPublicLocation,
  formatSalaryBand,
  getDepartmentTone,
  getJobRouteRef,
  parseRequirementsList,
  splitJdAndJr,
} from "@/lib/jobHelpers";
import { PublicShell } from "./PublicShell";
import { PublicApplyModal } from "./PublicApplyModal";
import { JobContentEmptyState } from "./JobContentEmptyState";
import { JobDetailSkeleton } from "./Skeleton";
import { useSession } from "./SessionContext";
import { usePublicJobsFeed } from "./usePublicJobsFeed";

export function PublicJobDetailView() {
  const { t } = usePublicLanguage();
  const params = useParams<{ id: string }>();
  const jobId = params?.id ?? "";
  const { user, openAuth, showToast } = useSession();
  const {
    jobs,
    totalCount,
    appliedJobIds,
    applyingId,
    applyTarget,
    closeApplyModal,
    markJobApplied,
    handleApply,
  } = usePublicJobsFeed({ page: 1, page_size: 4 });

  const [fetchedState, setFetchedState] = useState<{
    id: string;
    job: PublicJobItem | null;
    notFound: boolean;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    fetchPublicJob(jobId, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setFetchedState({ id: jobId, job: res, notFound: false });
        if (typeof window !== "undefined" && res.uuid && jobId !== res.uuid) {
          window.history.replaceState(null, "", `/jobs/${res.uuid}`);
        }
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setFetchedState({
          id: jobId,
          job: null,
          notFound: true,
        });
      });

    return () => {
      controller.abort();
    };
  }, [jobId]);

  const resolved = fetchedState?.id === jobId ? fetchedState : null;
  const loading = resolved === null;
  const job = resolved ? resolved.job : null;
  const notFoundError = resolved ? resolved.notFound : false;

  const relatedJobs = useMemo(() => {
    return jobs
      .filter((item) =>
        job
          ? item.id !== job.id
          : String(item.id) !== String(jobId) && item.uuid !== jobId
      )
      .slice(0, 3);
  }, [job, jobId, jobs]);

  const handleCopyLink = async () => {
    const { copied } = await copyJobShareUrl(job ? getJobRouteRef(job) : jobId);
    showToast(
      copied ? t("Job link copied to clipboard") : t("Share URL ready in your browser address bar")
    );
  };

  if (loading && !job) {
    return (
      <PublicShell openJobsCount={totalCount}>
        <JobDetailSkeleton />
      </PublicShell>
    );
  }

  if (notFoundError || !job) {
    return (
      <PublicShell openJobsCount={totalCount}>
        <div className="pub-wrap">
          <section className="card" style={{ display: "grid", gap: 14, justifyItems: "start" }}>
            <span className="pill pill--warn">{t("Position unavailable")}</span>
            <h1 style={{ font: "600 var(--fs-3xl)/1.1 var(--font-head)" }}>
              {t("Public job not found")}
            </h1>
            <p className="muted">
              {t("This vacancy may have been filled, closed, or switched to private sourcing.")}
            </p>
            <Link href="/jobs" className="btn btn--primary">
              <ArrowLeft size={15} /> {t("Back to Open Jobs")}
            </Link>
          </section>
        </div>
      </PublicShell>
    );
  }

  const applied = appliedJobIds.has(job.id);
  const { description, requirements } = splitJdAndJr(job.description);
  const reqItems = requirements ? parseRequirementsList(requirements) : [];
  const deptTone = getDepartmentTone(job.department);

  return (
    <PublicShell openJobsCount={totalCount}>
      <div className="pub-wrap">
        {/* Breadcrumb */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
          <div className="daysum">
            <Link href="/">{t("Home")}</Link>
            <i />
            <Link href="/jobs">{t("Open Jobs")}</Link>
            <i />
            <span className="muted">{job.job_code}</span>
          </div>

          <Link href="/jobs" className="btn btn--sm">
            <ArrowLeft size={14} /> {t("All Open Jobs")}
          </Link>
        </div>

        <div className="pub-detail-grid">
          {/* Main JD / JR Card */}
          <article className="card pub-job-detail__info">
            <div style={{ display: "grid", gap: 10 }}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                <span
                  className="career-icon"
                  style={{ width: 34, height: 34, borderRadius: 10, background: deptTone.bg, color: deptTone.fg }}
                  aria-hidden="true"
                >
                  <JobIcon size={16} />
                </span>
                <span className="pill pill--plain">{job.job_code}</span>
                <span className="pill pill--info">{t(formatEmploymentType(job.employment_type))}</span>
                {applied && <span className="pill pill--good">{t("Applied")}</span>}
              </div>

              <h1 style={{ font: "600 clamp(26px, 2.8vw, 38px)/1.08 var(--font-head)", letterSpacing: "-0.025em" }}>
                {job.title}
              </h1>

              <div className="pub-job-card__meta" style={{ paddingTop: 4 }}>
                <span>
                  <MapPin size={15} strokeWidth={1.8} />
                  {[job.province_city, job.district, job.address_detail]
                    .filter(Boolean)
                    .map((part) => t(part || ""))
                    .join(" · ") || formatPublicLocation(job, t)}
                </span>
                {job.deadline && (
                  <span>
                    <Calendar size={15} strokeWidth={1.8} />
                    {t("Deadline:")} {job.deadline}
                  </span>
                )}
              </div>
            </div>

            {job.required_skills?.length > 0 && (
              <div style={{ display: "grid", gap: 8 }}>
                <b style={{ fontSize: "var(--fs-sm)" }}>{t("Required Skills")}</b>
                <div className="pub-skills">
                  {job.required_skills.map((skill) => (
                    <span key={skill} className="pub-skill">
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <hr style={{ border: 0, borderTop: "1px solid var(--line)", margin: 0 }} />

            <section style={{ display: "grid", gap: 10 }}>
              <h2 style={{ font: "600 var(--fs-xl)/1.2 var(--font-head)" }}>
                {t("Job Description")}
              </h2>
              <div className="pub-prose">
                {description || <JobContentEmptyState message={t("No job description provided.")} />}
              </div>
            </section>

            {reqItems.length > 0 ? (
              <section style={{ display: "grid", gap: 10 }}>
                <h2 style={{ font: "600 var(--fs-xl)/1.2 var(--font-head)" }}>
                  {t("Job Requirements")}
                </h2>
                <ul className="career-req-list">
                  {reqItems.map((item) => (
                    <li key={item}>
                      <Check size={15} strokeWidth={2.2} aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : requirements ? (
              <section style={{ display: "grid", gap: 10 }}>
                <h2 style={{ font: "600 var(--fs-xl)/1.2 var(--font-head)" }}>
                  {t("Job Requirements")}
                </h2>
                <div className="pub-prose">{requirements}</div>
              </section>
            ) : (
              <section style={{ display: "grid", gap: 10 }}>
                <h2 style={{ font: "600 var(--fs-xl)/1.2 var(--font-head)" }}>{t("Job Requirements")}</h2>
                <JobContentEmptyState message={t("No job requirements provided.")} />
              </section>
            )}
          </article>

          {/* Sticky Apply Sidebar */}
          <aside className="pub-detail-sticky">
            <div className="card pub-job-detail__compensation">
              <div className="pub-job-detail__salary-row">
                <div>
                  <small className="muted" style={{ fontWeight: 700 }}>
                    {t("Monthly Compensation")}
                  </small>
                  <div style={{ font: "600 var(--fs-2xl)/1.15 var(--font-head)", marginTop: 4 }}>
                    {formatSalaryBand(job.salary_min, job.salary_max, job.currency, t)}
                  </div>
                </div>
                <div className="pub-job-detail__actions">
                  <button
                    type="button"
                    className={applied ? "btn btn--sm" : "btn btn--primary btn--sm"}
                    disabled={applied || applyingId === job.id}
                    onClick={() => void handleApply(job)}
                  >
                    {applied ? <><CheckCircle2 size={14} /> {t("Applied")}</> : <><Send size={14} /> {applyingId === job.id ? t("Submitting...") : t("Apply Now")}</>}
                  </button>
                  <button type="button" className="btn btn--sm" onClick={() => void handleCopyLink()}>
                    <Copy size={13} /> {t("Copy")}
                  </button>
                </div>
              </div>

              <div className="pub-pulse-grid pub-job-detail__facts">
                <div className="pub-pulse-tile">
                  <small>{t("Experience")}</small>
                  <b style={{ fontSize: "var(--fs-md)" }}>
                    {job.experience_years}{t("+ years")}
                  </b>
                </div>
                <div className="pub-pulse-tile">
                  <small>{t("Category")}</small>
                  <b style={{ fontSize: "var(--fs-md)" }}>{job.department || t("General")}</b>
                </div>
                {(job.show_gender_public ?? true) && job.gender && (
                  <div className="pub-pulse-tile">
                    <small>{t("Gender")}</small>
                    <b style={{ fontSize: "var(--fs-md)" }}>{t(job.gender)}</b>
                  </div>
                )}
                <div className="pub-pulse-tile">
                  <small>{t("Headcount")}</small>
                  <b style={{ fontSize: "var(--fs-md)" }}>{job.headcount ?? 1}</b>
                </div>
                <div className="pub-pulse-tile pub-job-detail__language-tile">
                  <small>{t("Language Skills")}</small>
                  {job.language_skills?.length ? (
                    <div className="pub-job-detail__language-list">
                      {job.language_skills.map(({ language, level }, index) => (
                        <span className="pub-job-detail__language-chip" key={`${language}-${index}`}>
                          <b>{language}</b>
                          <span>{level}</span>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="pub-job-detail__language-empty">{t("Not specified")}</span>
                  )}
                </div>
              </div>

              {!user && (
                <button
                  type="button"
                  className="btn"
                  style={{ width: "100%" }}
                  onClick={() => openAuth("login")}
                >
                  {t("Already have an account? Sign in")}
                </button>
              )}

              {user?.portal_type === "candidate" && (
                <Link href="/portal" className="btn" style={{ width: "100%" }}>
                  {t("Track my applications")}
                </Link>
              )}
            </div>

            {relatedJobs.length > 0 && (
              <div className="card pub-job-detail__related">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <b style={{ fontSize: "var(--fs-md)" }}>{t("More Open Roles")}</b>
                  <Link href="/jobs" className="muted" style={{ fontSize: "var(--fs-xs)", fontWeight: 700 }}>
                    {t("View all")}
                  </Link>
                </div>
                <div className="pub-job-detail__related-list">
                  {relatedJobs.map((rel) => (
                    <Link
                      key={rel.id}
                      href={`/jobs/${getJobRouteRef(rel)}`}
                      className="pub-job-detail__related-item"
                    >
                      <b style={{ fontSize: "var(--fs-sm)" }}>{rel.title}</b>
                      <small className="muted" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <JobIcon size={12} /> {formatPublicLocation(rel, t)} ·{" "}
                        {formatSalaryBand(rel.salary_min, rel.salary_max, rel.currency, t)}
                      </small>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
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
