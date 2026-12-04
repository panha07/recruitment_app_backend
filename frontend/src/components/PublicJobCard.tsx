import { JobIcon } from "./JobIcon";
import { usePublicLanguage } from "./usePublicLanguage";
import Link from "next/link";
import { ArrowUpRight, Calendar, CheckCircle2, Clock, MapPin } from "lucide-react";
import type { PublicJobItem } from "@/lib/api";
import {
  formatEmploymentType,
  formatPublicLocation,
  formatSalaryBand,
  getDepartmentTone,
} from "@/lib/jobHelpers";

export function PublicJobCard({
  job,
  applied,
  applying,
  onApply,
  onPreview,
  selected,
}: {
  job: PublicJobItem;
  applied: boolean;
  applying: boolean;
  onApply: () => void;
  onPreview?: () => void;
  selected?: boolean;
}) {
  const { t } = usePublicLanguage();
  const tone = getDepartmentTone(job.department);
  const skills = job.required_skills || [];
  const visibleSkills = skills.slice(0, 4);
  const extraSkills = skills.length - visibleSkills.length;

  return (
    <article className={`pub-job-card career-job${selected ? " career-job--selected" : ""}`}>
      <div style={{ display: "grid", gap: 12 }}>
        <div className="career-job__top">
          <div className="career-job__head">
            <span
              className="career-icon"
              style={{ background: tone.bg, color: tone.fg }}
              aria-hidden="true"
            >
              <JobIcon size={20} />
            </span>
            <div style={{ minWidth: 0 }}>
              <h3>
                <Link href={`/jobs/${job.id}`} className="pub-job-card__title">
                  {job.title}
                </Link>
              </h3>
              <span className="muted" style={{ fontWeight: 600 }}>
                {job.department || t("General")} · {job.job_code}
              </span>
            </div>
          </div>

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            {applied && (
              <span className="pill pill--good">
                {t("Applied")}
              </span>
            )}
            <span className="pill pill--info">{t(formatEmploymentType(job.employment_type))}</span>
          </div>
        </div>

        <div className="pub-job-card__meta">
          <span>
            <MapPin size={15} strokeWidth={1.8} aria-hidden="true" />
            {formatPublicLocation(job, t)}
          </span>
          <span>
            <Clock size={15} strokeWidth={1.8} aria-hidden="true" />
            {job.experience_years}{t("+ years")}
          </span>
          {job.deadline && (
            <span>
              <Calendar size={15} strokeWidth={1.8} aria-hidden="true" />
              {t("Due")} {job.deadline}
            </span>
          )}
        </div>

        {visibleSkills.length > 0 && (
          <div className="pub-skills">
            {visibleSkills.map((skill) => (
              <span key={skill} className="pub-skill">
                {skill}
              </span>
            ))}
            {extraSkills > 0 && (
              <span className="pub-skill">+{extraSkills}</span>
            )}
          </div>
        )}
      </div>

      <div className="pub-job-card__foot">
        <div style={{ display: "grid", gap: 1 }}>
          <small className="muted" style={{ fontSize: "var(--fs-2xs)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.04em" }}>
            {t("Monthly Salary")}
          </small>
          <strong style={{ fontSize: "var(--fs-md)" }}>
            {formatSalaryBand(job.salary_min, job.salary_max, job.currency, t)}
          </strong>
        </div>

        <div className="career-job__actions">
          {onPreview ? (
            <button
              type="button"
              className="btn btn--sm"
              aria-pressed={selected}
              onClick={onPreview}
            >
              {selected ? t("Close preview") : t("Quick view")}
            </button>
          ) : (
            <Link href={`/jobs/${job.id}`} className="btn btn--sm">
              {t("Details")} <ArrowUpRight size={14} aria-hidden="true" />
            </Link>
          )}
          <button
            type="button"
            className={applied ? "btn btn--sm" : "btn btn--sm btn--primary"}
            disabled={applied || applying}
            onClick={onApply}
          >
            {applied && <CheckCircle2 size={14} aria-hidden="true" />}
            {applied ? t("Applied") : applying ? t("Applying…") : t("Apply")}
          </button>
        </div>
      </div>
    </article>
  );
}
