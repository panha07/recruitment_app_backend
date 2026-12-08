"use client";

import { JobIcon } from "./JobIcon";
import React, { useCallback, useEffect, useState } from "react";
import { Calendar, CheckCircle2, FileText, LogOut, MapPin, Phone, RefreshCw, Send, UploadCloud, UserRound } from "lucide-react";
import { splitJdAndJr } from "@/lib/jobHelpers";
import { JobContentEmptyState } from "./JobContentEmptyState";
import {
  AuthUser,
  CandidateDocumentItem,
  CandidatePortalApplication,
  CandidatePortalJob,
  InterviewItem,
  applyToCandidateJob,
  fetchCandidateApplications,
  fetchCandidateInterviews,
  fetchCandidateJobs,
  fetchCandidatePortalDocuments,
  uploadCandidatePortalDocument,
} from "@/lib/api";

export function CandidatePortalView({ user, onSignOut }: { user: AuthUser; onSignOut: () => void }) {
  const [jobs, setJobs] = useState<CandidatePortalJob[]>([]);
  const [applications, setApplications] = useState<CandidatePortalApplication[]>([]);
  const [interviews, setInterviews] = useState<InterviewItem[]>([]);
  const [documents, setDocuments] = useState<CandidateDocumentItem[]>([]);
  const [uploadingCv, setUploadingCv] = useState(false);
  const [cvSuccess, setCvSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyJobId, setBusyJobId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const appliedJobIds = new Set(applications.map((application) => application.job_id));

  const loadPortal = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [jobsResult, applicationsResult, interviewsResult, docsResult] = await Promise.all([
        fetchCandidateJobs(),
        fetchCandidateApplications(),
        fetchCandidateInterviews().catch(() => ({ items: [] })),
        fetchCandidatePortalDocuments().catch(() => ({ items: [] })),
      ]);
      setJobs(jobsResult.items || []);
      setApplications(applicationsResult.items || []);
      setInterviews(interviewsResult.items || []);
      setDocuments(docsResult.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load candidate portal data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void Promise.resolve().then(loadPortal); }, [loadPortal]);

  const handleCvUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadingCv(true);
    setError(null);
    setCvSuccess(null);
    try {
      const doc = await uploadCandidatePortalDocument(file, "cv");
      setDocuments((current) => [doc, ...current]);
      setCvSuccess(`Uploaded "${doc.filename}". It will automatically attach when you apply!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload CV");
    } finally {
      setUploadingCv(false);
    }
  };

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

  const latestCv = documents.find((doc) => doc.doc_type === "cv") ?? documents[0];

  return (
    <main style={{ minHeight: "100vh", padding: "clamp(18px, 4vw, 48px)", background: "var(--bg)", color: "var(--ink)", display: "grid", alignContent: "start", gap: 22 }}>
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, maxWidth: 1100, width: "100%", margin: "0 auto" }}>
        <div><span className="muted">Candidate portal</span><h1 style={{ margin: "4px 0" }}>Welcome, {user.full_name}</h1><p className="muted" style={{ margin: 0 }}>Browse open positions and track your applications.</p></div>
        <button type="button" className="btn" onClick={onSignOut}><LogOut size={15} /> Sign out</button>
      </header>

      <div style={{ maxWidth: 1100, width: "100%", margin: "0 auto", display: "grid", gap: 20 }}>
        <section className="card" style={{ padding: 18, display: "grid", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
            <div>
              <h2 style={{ margin: 0 }}>My CV / Resume</h2>
              <small className="muted">Upload your CV (PDF, DOC, or DOCX) once so it goes directly to the hiring team on Telegram when you apply.</small>
            </div>
            {latestCv && (
              <span className="pill pill--good">
                <CheckCircle2 size={13} /> {latestCv.filename}
              </span>
            )}
          </div>
          <label
            className={`client-upload-card${uploadingCv ? " is-uploading" : ""}`}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              void handleCvUpload(event.dataTransfer.files?.[0]);
            }}
          >
            <input
              className="client-upload-card__input"
              type="file"
              accept=".pdf,.doc,.docx,application/pdf"
              disabled={uploadingCv}
              onChange={(event) => {
                void handleCvUpload(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
            <span className="client-upload-card__icon">
              <FileText size={21} />
            </span>
            <span className="client-upload-card__copy">
              <b>
                {uploadingCv
                  ? "Uploading CV..."
                  : latestCv
                    ? `Current CV: ${latestCv.filename}`
                    : "Drop or choose your CV file here"}
              </b>
              <small>
                {latestCv
                  ? "Click or drop a new file anytime to replace"
                  : "PDF, DOC, or DOCX · max 15 MB"}
              </small>
            </span>
            {uploadingCv ? (
              <span className="client-upload-card__spinner" />
            ) : (
              <UploadCloud className="client-upload-card__action" size={20} />
            )}
          </label>
          {cvSuccess && (
            <div role="status" style={{ color: "var(--good)", fontSize: "var(--fs-sm)", fontWeight: 600 }}>
              {cvSuccess}
            </div>
          )}
        </section>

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
          <h2 style={{ margin: "0 0 14px" }}>My interviews</h2>
          {interviews.length === 0 ? <p className="muted">Scheduled interviews and your assigned contact person will appear here.</p> : (
            <div style={{ display: "grid", gap: 10 }}>
              {interviews.map((iv) => (
                <div key={iv.id} style={{ display: "grid", gap: 6, padding: "12px 14px", borderRadius: 12, border: "1px solid var(--line, rgba(120,120,120,.16))" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <b style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <Calendar size={14} /> {new Date(iv.scheduled_at).toLocaleString()}
                    </b>
                    <span className="pill pill--plain">{iv.round_name} · {iv.interview_type} · {iv.status}</span>
                  </div>
                  {iv.location_or_link && <small className="muted">{iv.location_or_link}</small>}
                  {iv.contact_name && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 10, fontSize: "var(--fs-sm)", paddingTop: 4 }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                        <UserRound size={13} />
                        <b>{iv.contact_name}</b>
                        {iv.contact_position ? ` (${iv.contact_position})` : ""}
                      </span>
                      {iv.contact_phone && (
                        <a href={`tel:${iv.contact_phone}`} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                          <Phone size={13} /> {iv.contact_phone}
                        </a>
                      )}
                    </div>
                  )}
                </div>
              ))}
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
