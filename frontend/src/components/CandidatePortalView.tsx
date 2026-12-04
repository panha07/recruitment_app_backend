"use client";

import { JobIcon } from "./JobIcon";
import React, { useCallback, useEffect, useState } from "react";
import { LogOut, MapPin, RefreshCw, Send } from "lucide-react";
import { splitJdAndJr } from "@/lib/jobHelpers";
import { JobContentEmptyState } from "./JobContentEmptyState";
import {
  AuthUser,
  CandidatePortalApplication,
  CandidatePortalJob,
  applyToCandidateJob,
  fetchCandidateApplications,
  fetchCandidateJobs,
} from "@/lib/api";

export function CandidatePortalView({ user, onSignOut }: { user: AuthUser; onSignOut: () => void }) {
  const [jobs, setJobs] = useState<CandidatePortalJob[]>([]);
  const [applications, setApplications] = useState<CandidatePortalApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyJobId, setBusyJobId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const appliedJobIds = new Set(applications.map((application) => application.job_id));

  const loadPortal = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [jobsResult, applicationsResult] = await Promise.all([
        fetchCandidateJobs(),
        fetchCandidateApplications(),
      ]);
      setJobs(jobsResult.items || []);
      setApplications(applicationsResult.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load candidate portal data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void Promise.resolve().then(loadPortal); }, [loadPortal]);

  const apply = async (job: CandidatePortalJob) => {
    setBusyJobId(job.id);
    setError(null);
    try {
      const application = await applyToCandidateJob(job.id);
      setApplications((current) => [application, ...current]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit application");
    } finally {
      setBusyJobId(null);
    }
  };

  return (
    <main style={{ minHeight: "100vh", padding: "clamp(18px, 4vw, 48px)", background: "var(--bg)", color: "var(--ink)", display: "grid", alignContent: "start", gap: 22 }}>
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, maxWidth: 1100, width: "100%", margin: "0 auto" }}>
        <div><span className="muted">Candidate portal</span><h1 style={{ margin: "4px 0" }}>Welcome, {user.full_name}</h1><p className="muted" style={{ margin: 0 }}>Browse open positions and track your applications.</p></div>
        <button type="button" className="btn" onClick={onSignOut}><LogOut size={15} /> Sign out</button>
      </header>

      <div style={{ maxWidth: 1100, width: "100%", margin: "0 auto", display: "grid", gap: 20 }}>
        <section className="card" style={{ padding: 18 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 14 }}>
            <h2 style={{ margin: 0 }}>Open jobs</h2>
            <button type="button" className="btn btn--sm" onClick={() => void loadPortal()} disabled={loading}><RefreshCw size={14} /> Refresh</button>
          </div>
          {error && <p role="alert" style={{ color: "var(--bad)" }}>{error}</p>}
          {loading ? <p className="muted">Loading public jobs...</p> : jobs.length === 0 ? <p className="muted">There are no public openings right now.</p> : (
            <div style={{ display: "grid", gap: 12 }}>
              {jobs.map((job) => {
                const applied = appliedJobIds.has(job.id);
                const jobContent = splitJdAndJr(job.description || "");
                return (
                  <article key={job.id} style={{ border: "1px solid var(--line, rgba(120,120,120,.18))", borderRadius: 16, padding: 16, display: "grid", gap: 10 }}>
                    <div style={{ display: "flex", alignItems: "start", justifyContent: "space-between", gap: 16 }}>
                      <div><h3 style={{ margin: "0 0 5px" }}>{job.title}</h3><div className="muted" style={{ display: "flex", gap: 10, flexWrap: "wrap" }}><span><JobIcon size={13} /> {job.department || job.employment_type}</span><span><MapPin size={13} /> {[job.province_city, job.district].filter(Boolean).join(" · ") || job.location || "Location not specified"}</span></div></div>
                      <button type="button" className={applied ? "btn" : "btn btn--primary"} disabled={applied || busyJobId !== null} onClick={() => void apply(job)}>
                        <Send size={14} /> {applied ? "Applied" : busyJobId === job.id ? "Applying..." : "Apply"}
                      </button>
                    </div>
                    <div style={{ display: "grid", gap: 8 }}>
                      {jobContent.description ? <p style={{ margin: 0, whiteSpace: "pre-line" }}>{jobContent.description}</p> : <JobContentEmptyState message="No job description provided." />}
                      {jobContent.requirements ? <p style={{ margin: 0, whiteSpace: "pre-line" }}><b>Job Requirements</b><br />{jobContent.requirements}</p> : <JobContentEmptyState message="No job requirements provided." />}
                    </div>
                    <small className="muted">{job.experience_years}+ years experience{job.required_skills?.length ? ` · ${job.required_skills.join(", ")}` : ""}{job.salary_min != null || job.salary_max != null ? ` · ${job.salary_min ?? "Negotiable"}–${job.salary_max ?? "Negotiable"} ${job.currency}` : ""}</small>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <section className="card" style={{ padding: 18 }}>
          <h2 style={{ margin: "0 0 14px" }}>My applications</h2>
          {applications.length === 0 ? <p className="muted">Your applications will appear here.</p> : (
            <div style={{ display: "grid", gap: 10 }}>
              {applications.map((application) => <div key={application.id} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "10px 0", borderBottom: "1px solid var(--line, rgba(120,120,120,.16))" }}><b>{application.job_title || `Job #${application.job_id}`}</b><span className="pill pill--plain">{application.stage.replaceAll("_", " ")}</span></div>)}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
