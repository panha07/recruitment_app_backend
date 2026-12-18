"use client";

import { JobIcon } from "./JobIcon";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CirclePlus, Clock3, Download, ExternalLink, Eye, FileText, GripVertical, RefreshCw, Search, X } from "lucide-react";
import {
  ApplicationDetail,
  CandidateItem,
  JobItem,
  KanbanApplication,
  createApplication,
  downloadCandidateDocument,
  fetchApplication,
  fetchApplications,
  fetchCandidates,
  fetchJobs,
  transitionApplication,
} from "@/lib/api";
import { SearchableSelect } from "./SearchableSelect";
import { AdminPageSizeSelect, AdminPagination, ADMIN_PAGE_SIZE, usePagination } from "./AdminPagination";
import { PipelineSkeleton, Skeleton } from "./Skeleton";

const STAGES = ["applied", "screening", "shortlisted", "submitted", "interviewing", "offered", "accepted", "placed"];
const STAGE_LABELS: Record<string, string> = {
  applied: "Applied",
  screening: "Screening",
  shortlisted: "Shortlisted",
  submitted: "Submitted",
  interviewing: "Interviewing",
  offered: "Offered",
  accepted: "Accepted",
  placed: "Placed",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
  offer_declined: "Offer declined",
  no_show: "No show",
};
const TRANSITIONS: Record<string, string[]> = {
  applied: ["screening", "shortlisted", "rejected", "withdrawn"],
  screening: ["shortlisted", "rejected", "withdrawn"],
  shortlisted: ["submitted", "rejected", "withdrawn"],
  submitted: ["interviewing", "offered", "rejected", "withdrawn"],
  interviewing: ["offered", "rejected", "withdrawn"],
  offered: ["accepted", "offer_declined", "withdrawn", "rejected"],
  accepted: ["placed", "no_show", "withdrawn"],
  placed: [],
  rejected: [],
  withdrawn: [],
  offer_declined: [],
  no_show: [],
};

export function PipelineView({
  isLiveConnected,
  onOpenAuth,
  onShowToast,
}: {
  isLiveConnected: boolean;
  onOpenAuth: () => void;
  onShowToast: (message: string) => void;
}) {
  const [applications, setApplications] = useState<KanbanApplication[]>([]);
  const [jobs, setJobs] = useState<JobItem[]>([]);
  const [candidates, setCandidates] = useState<CandidateItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [pageSize, setPageSize] = useState(ADMIN_PAGE_SIZE);
  const [jobFilter, setJobFilter] = useState("all");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [jobId, setJobId] = useState("");
  const [candidateId, setCandidateId] = useState("");
  const [creating, setCreating] = useState(false);
  const [movingId, setMovingId] = useState<number | null>(null);
  const [draggedId, setDraggedId] = useState<number | null>(null);
  const [detailTarget, setDetailTarget] = useState<KanbanApplication | null>(null);
  const [applicationDetail, setApplicationDetail] = useState<ApplicationDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [transitionDraft, setTransitionDraft] = useState<{ application: KanbanApplication; stage: string } | null>(null);
  const [transitionReason, setTransitionReason] = useState("");
  const [transitionNotes, setTransitionNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  const loadPipeline = useCallback(async () => {
    if (!isLiveConnected) return;
    setLoading(true);
    setError(null);
    try {
      const [appsResult, jobsResult, candidatesResult] = await Promise.all([
        fetchApplications(),
        fetchJobs(),
        fetchCandidates({ status: "active" }),
      ]);
      setApplications(appsResult.items || []);
      setJobs(jobsResult.items || []);
      setCandidates(candidatesResult.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the ATS pipeline");
    } finally {
      setLoading(false);
    }
  }, [isLiveConnected]);

  useEffect(() => { void Promise.resolve().then(loadPipeline); }, [loadPipeline]);

  const filtered = useMemo(() => applications.filter((application) => {
    if (jobFilter !== "all" && String(application.job_id) !== jobFilter) return false;
    const text = query.trim().toLowerCase();
    return !text || [application.candidate_name, application.job_title, String(application.id)]
      .some((value) => value?.toLowerCase().includes(text));
  }), [applications, jobFilter, query]);

  const grouped = useMemo(() => {
    const groups: Record<string, KanbanApplication[]> = Object.fromEntries(
      [...STAGES, "outcomes"].map((stage) => [stage, []])
    );
    filtered.forEach((application) => {
      const key = STAGES.includes(application.stage) ? application.stage : "outcomes";
      groups[key].push(application);
    });
    return groups;
  }, [filtered]);

  const commitApplicationMove = async (
    application: KanbanApplication,
    stage: string,
    reason = "",
    notes = ""
  ): Promise<boolean> => {
    if (stage === application.stage || !TRANSITIONS[application.stage]?.includes(stage)) return false;
    setMovingId(application.id);
    setError(null);
    try {
      const updated = await transitionApplication(application.id, stage, notes, reason);
      setApplications((current) => current.map((item) => item.id === updated.id ? { ...item, ...updated } : item));
      onShowToast(`${application.candidate_name || "Candidate"} moved to ${STAGE_LABELS[stage] || stage}`);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not move application");
      return false;
    } finally {
      setMovingId(null);
    }
  };

  const moveApplication = async (application: KanbanApplication, stage: string) => {
    if (stage === application.stage || !TRANSITIONS[application.stage]?.includes(stage)) return;
    if (["rejected", "withdrawn", "offer_declined", "no_show"].includes(stage)) {
      setError(null);
      setTransitionReason("");
      setTransitionNotes("");
      setTransitionDraft({ application, stage });
      return;
    }
    await commitApplicationMove(application, stage);
  };

  const openApplicationDetail = async (application: KanbanApplication) => {
    setDetailTarget(application);
    setApplicationDetail(null);
    setDetailError(null);
    setDetailLoading(true);
    try {
      const detail = await fetchApplication(application.id);
      setApplicationDetail(detail);
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : "Could not load application details");
    } finally {
      setDetailLoading(false);
    }
  };

  const submitTransition = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!transitionDraft) return;
    if (!transitionReason.trim()) {
      setError("Add a reason for this outcome before continuing.");
      return;
    }
    const moved = await commitApplicationMove(
      transitionDraft.application,
      transitionDraft.stage,
      transitionReason.trim(),
      transitionNotes.trim()
    );
    if (moved) setTransitionDraft(null);
  };

  const addApplication = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!jobId || !candidateId) {
      setError("Choose both a job and a candidate.");
      return;
    }
    setCreating(true);
    setError(null);
    try {
      await createApplication({ job_id: Number(jobId), candidate_id: Number(candidateId) });
      setDrawerOpen(false);
      setJobId("");
      setCandidateId("");
      onShowToast("Application added to the ATS pipeline");
      await loadPipeline();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create application");
    } finally {
      setCreating(false);
    }
  };

  const handleDownloadCv = async (cvDoc: { id: number; filename: string; download_url?: string }, candidateIdValue: number) => {
    setError(null);
    try {
      const url = cvDoc.download_url || `/candidates/${candidateIdValue}/documents/${cvDoc.id}/download`;
      await downloadCandidateDocument(url, cvDoc.filename || "candidate_cv.pdf");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not download candidate CV");
    }
  };

  const openJobs = jobs.filter((job) => ["open", "in_progress", "partially_filled"].includes(job.status));
  const outcomeApps = grouped.outcomes;

  if (!isLiveConnected) {
    return <div style={{ display: "grid", gap: 18 }}>
      <div className="phead"><div className="phead__text"><h1>Candidate Pipeline</h1><p>Track candidate applications across hiring stages.</p></div><button type="button" className="btn btn--primary" onClick={onOpenAuth}>Connect API</button></div>
      <section className="card" style={{ padding: 22, display: "grid", justifyItems: "start", gap: 10 }}><JobIcon size={24} /><b>Connect to load Candidate Pipeline</b><span className="muted">Sign in to manage applications and update recruitment stages.</span><button type="button" className="btn btn--primary" onClick={onOpenAuth}>Sign in</button></section>
    </div>;
  }

  return (
    <div className="admin-list-page" style={{ gap: 16, minWidth: 0 }}>
      <div className="phead">
        <div className="phead__text"><h1>Candidate Pipeline</h1><p>{filtered.length} application{filtered.length === 1 ? "" : "s"} · Drag cards between stages or select a stage below.</p></div>
        <div className="phead__actions">
          <button type="button" className="btn" onClick={() => void loadPipeline()} disabled={loading}><RefreshCw size={15} /> {loading ? "Loading..." : "Refresh"}</button>
          <button type="button" className="btn btn--primary" onClick={() => { setError(null); setDrawerOpen(true); }}><CirclePlus size={15} /> New application</button>
        </div>
      </div>

      <div className="toolbar">
        <div className="toolbar__search inwrap"><Search size={16} strokeWidth={1.8} /><input className="input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search candidate, job, or application ID..." /></div>
        <SearchableSelect
          autoWidth
          pill
          ariaLabel="Filter pipeline by job"
          placeholder="All jobs"
          searchPlaceholder="Search jobs..."
          value={jobFilter}
          onChange={setJobFilter}
          options={[{ value: "all", label: "All jobs" }, ...jobs.map((job) => ({ value: String(job.id), label: job.title, sub: job.job_code }))]}
        />
        <div className="admin-list-page-size">
          <AdminPageSizeSelect pageSize={pageSize} onPageSizeChange={setPageSize} />
        </div>
      </div>

      {error && <div role="alert" style={{ color: "var(--bad)", background: "var(--bad-soft)", borderRadius: 12, padding: "10px 14px" }}>{error}</div>}

      {loading && applications.length === 0 ? <PipelineSkeleton columns={5} /> : (
        <div className="pipeline-board">
          {STAGES.map((stage) => <StageColumn key={stage} stage={stage} pageSize={pageSize} applications={grouped[stage]} movingId={movingId} draggedId={draggedId} onDragStart={(id) => setDraggedId(id)} onDragEnd={() => setDraggedId(null)} onDrop={() => { const application = applications.find((item) => item.id === draggedId); setDraggedId(null); if (application) void moveApplication(application, stage); }} onMove={moveApplication} onView={openApplicationDetail} onDownloadCv={handleDownloadCv} />)}
          <StageColumn stage="outcomes" pageSize={pageSize} applications={outcomeApps} movingId={movingId} draggedId={draggedId} onDragStart={(id) => setDraggedId(id)} onDragEnd={() => setDraggedId(null)} onDrop={() => setDraggedId(null)} onMove={moveApplication} onView={openApplicationDetail} onDownloadCv={handleDownloadCv} />
        </div>
      )}

      {drawerOpen && <div className="layer" role="dialog" aria-modal="true" aria-label="New application">
        <div className="scrim" onClick={() => setDrawerOpen(false)} />
        <aside className="drawer drawer--wide">
          <div className="drawer__head"><div><h2>New Application</h2><p>Choose an open role and an active candidate to start the hiring workflow.</p></div><button type="button" className="ibtn ibtn--line" onClick={() => setDrawerOpen(false)} aria-label="Close application drawer"><X size={16} /></button></div>
          <form className="drawer__body" onSubmit={addApplication}>
            <section className="card" style={{ padding: 16, display: "grid", gap: 14 }}>
              <div className="field"><span>Open job *</span><SearchableSelect ariaLabel="Select open job" placeholder="Select a job..." searchPlaceholder="Search open jobs..." value={jobId} onChange={setJobId} options={openJobs.map((job) => ({ value: String(job.id), label: job.title, sub: job.job_code }))} /></div>
              <div className="field"><span>Candidate *</span><SearchableSelect ariaLabel="Select candidate" placeholder="Select a candidate..." searchPlaceholder="Search active candidates..." value={candidateId} onChange={setCandidateId} options={candidates.map((candidate) => ({ value: String(candidate.id), label: candidate.full_name, sub: `${candidate.code} · ${candidate.current_position || candidate.email || "Candidate"}` }))} /></div>
              {openJobs.length === 0 && <small className="muted">There are no open jobs available. Publish or reopen a job first.</small>}
              {candidates.length === 0 && <small className="muted">There are no active candidates in the talent pool.</small>}
            </section>
            {error && <div role="alert" style={{ color: "var(--bad)", background: "var(--bad-soft)", borderRadius: 12, padding: "10px 14px" }}>{error}</div>}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}><button type="button" className="btn" onClick={() => setDrawerOpen(false)}>Cancel</button><button type="submit" className="btn btn--primary" disabled={creating || openJobs.length === 0 || candidates.length === 0}>{creating ? "Adding..." : "Create application"}</button></div>
          </form>
        </aside>
      </div>}

      {detailTarget && <div className="layer" role="dialog" aria-modal="true" aria-label={`Application ${detailTarget.id} details`}>
        <div className="scrim" onClick={() => { setDetailTarget(null); setApplicationDetail(null); }} />
        <aside className="drawer drawer--wide">
          <div className="drawer__head">
            <div><h2>Application #{detailTarget.id}</h2><p>{detailTarget.candidate_name || `Candidate #${detailTarget.candidate_id}`} · {detailTarget.job_title || `Job #${detailTarget.job_id}`}</p></div>
            <button type="button" className="ibtn ibtn--line" onClick={() => { setDetailTarget(null); setApplicationDetail(null); }} aria-label="Close application details"><X size={16} /></button>
          </div>
          <div className="drawer__body">
            {detailLoading ? (
              <div role="status" aria-label="Loading application history" style={{ display: "grid", gap: 12 }}>
                <Skeleton style={{ width: "100%", height: 64 }} />
                <Skeleton style={{ width: "100%", height: 110 }} />
              </div>
            ) : detailError ? <div role="alert" style={{ color: "var(--bad)", background: "var(--bad-soft)", borderRadius: 12, padding: "10px 14px" }}>{detailError}</div> : applicationDetail && <>
            <section className="card" style={{ padding: 16, display: "grid", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <b>Current stage</b><span className="pill pill--info">{STAGE_LABELS[applicationDetail.stage] || applicationDetail.stage}</span>
              </div>
              {(applicationDetail.cv_document || applicationDetail.telegram_cv_url) && (
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "10px 12px", borderRadius: 12, background: "var(--well)" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: "var(--fs-sm)", fontWeight: 600 }}>
                    <FileText size={15} />
                    {applicationDetail.cv_document?.filename || "Candidate CV"}
                  </span>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {applicationDetail.cv_document && (
                      <button
                        type="button"
                        className="btn btn--sm"
                        onClick={() => void handleDownloadCv(applicationDetail.cv_document!, applicationDetail.candidate_id)}
                      >
                        <Download size={13} /> Download CV
                      </button>
                    )}
                    {applicationDetail.telegram_cv_url && (
                      <a
                        className="btn btn--lime btn--sm"
                        href={applicationDetail.telegram_cv_url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <ExternalLink size={13} /> Open in Telegram
                      </a>
                    )}
                  </div>
                </div>
              )}
              <div><small className="muted">Evaluation notes</small><p style={{ margin: "5px 0 0", whiteSpace: "pre-wrap" }}>{applicationDetail.evaluation_notes || "No evaluation notes yet."}</p></div>
              <div><small className="muted">Internal notes</small><p style={{ margin: "5px 0 0", whiteSpace: "pre-wrap" }}>{applicationDetail.internal_notes || "No internal notes."}</p></div>
              {applicationDetail.rejection_reason && <div><small className="muted">Outcome reason</small><p style={{ margin: "5px 0 0" }}>{applicationDetail.rejection_reason}</p></div>}
            </section>
            <section className="card" style={{ padding: 16, display: "grid", gap: 12 }}>
              <b style={{ display: "inline-flex", alignItems: "center", gap: 7 }}><Clock3 size={15} /> Stage history</b>
              {applicationDetail.history?.length ? applicationDetail.history.map((entry) => (
                <div key={entry.id} style={{ display: "grid", gridTemplateColumns: "12px 1fr", gap: 10 }}>
                  <span style={{ width: 9, height: 9, marginTop: 5, borderRadius: "50%", background: "var(--accent)" }} />
                  <div style={{ display: "grid", gap: 3 }}>
                    <b style={{ fontSize: "var(--fs-sm)" }}>{entry.from_stage ? `${STAGE_LABELS[entry.from_stage] || entry.from_stage} → ` : "Started at "}{STAGE_LABELS[entry.to_stage] || entry.to_stage}</b>
                    <small className="muted">{new Date(entry.created_at).toLocaleString()}{entry.reason ? ` · ${entry.reason}` : ""}</small>
                    {entry.notes && <small>{entry.notes}</small>}
                  </div>
                </div>
              )) : <span className="muted">No stage history recorded.</span>}
            </section>
            </>}
          </div>
        </aside>
      </div>}

      {transitionDraft && <div className="layer" role="dialog" aria-modal="true" aria-label="Confirm application outcome">
        <div className="scrim" onClick={() => setTransitionDraft(null)} />
        <aside className="drawer drawer--narrow">
          <div className="drawer__head">
            <div><h2>Record application outcome</h2><p>Moving {transitionDraft.application.candidate_name || "this candidate"} to {STAGE_LABELS[transitionDraft.stage] || transitionDraft.stage}.</p></div>
            <button type="button" className="ibtn ibtn--line" onClick={() => setTransitionDraft(null)} aria-label="Close outcome form"><X size={16} /></button>
          </div>
          <form className="drawer__body" onSubmit={(event) => void submitTransition(event)}>
            <label className="field"><span>Reason *</span><textarea className="input" rows={3} required value={transitionReason} onChange={(event) => setTransitionReason(event.target.value)} placeholder="Add a reason for this outcome" /></label>
            <label className="field"><span>Notes (optional)</span><textarea className="input" rows={4} value={transitionNotes} onChange={(event) => setTransitionNotes(event.target.value)} placeholder="Add internal notes" /></label>
            {error && <div role="alert" style={{ color: "var(--bad)", background: "var(--bad-soft)", borderRadius: 12, padding: "10px 14px" }}>{error}</div>}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}><button type="button" className="btn" onClick={() => setTransitionDraft(null)}>Cancel</button><button type="submit" className="btn btn--primary" disabled={movingId === transitionDraft.application.id || !transitionReason.trim()}>{movingId === transitionDraft.application.id ? "Saving..." : "Save outcome"}</button></div>
          </form>
        </aside>
      </div>}
    </div>
  );
}

function StageColumn({
  stage,
  pageSize,
  applications,
  movingId,
  draggedId,
  onDragStart,
  onDragEnd,
  onDrop,
  onMove,
  onView,
  onDownloadCv,
}: {
  stage: string;
  pageSize: number;
  applications: KanbanApplication[];
  movingId: number | null;
  draggedId: number | null;
  onDragStart: (id: number) => void;
  onDragEnd: () => void;
  onDrop: () => void;
  onMove: (application: KanbanApplication, stage: string) => Promise<void>;
  onView: (application: KanbanApplication) => Promise<void>;
  onDownloadCv: (cvDoc: { id: number; filename: string; download_url?: string }, candidateId: number) => Promise<void>;
}) {
  const paginationResetKey = applications.map((item) => `${item.id}:${item.stage}`).join(",");
  const stagePagination = usePagination(applications, {
    pageSize,
    resetKey: paginationResetKey,
  });
  const isOutcome = stage === "outcomes";
  const [dropActive, setDropActive] = useState(false);
  return (
    <section
      className={`pipeline-col${dropActive && !isOutcome ? " is-drop-target" : ""}`}
      onDragOver={(event) => {
        if (!isOutcome) {
          event.preventDefault();
          if (!dropActive) setDropActive(true);
        }
      }}
      onDragLeave={() => { if (dropActive) setDropActive(false); }}
      onDrop={(event) => {
        event.preventDefault();
        setDropActive(false);
        if (draggedId !== null && !isOutcome) onDrop();
      }}
    >
      <header className="pipeline-col__head">
        <b className="pipeline-col__title">{isOutcome ? "Closed / Outcomes" : STAGE_LABELS[stage]}</b>
        <span className="pipeline-col__count">{applications.length}</span>
      </header>
      <div className="pipeline-col__list">
        {applications.length === 0 ? (
          <div className="pipeline-col__empty">{isOutcome ? "No closed applications" : "Drop application here"}</div>
        ) : stagePagination.pagedItems.map((application) => (
          <article
            key={application.id}
            className={`pipeline-card${draggedId === application.id ? " is-dragging" : ""}`}
            draggable={!isOutcome && movingId !== application.id}
            onDragStart={() => onDragStart(application.id)}
            onDragEnd={() => { setDropActive(false); onDragEnd(); }}
          >
            <div className="pipeline-card__head">
              <div className="pipeline-card__identity">
                <b className="pipeline-card__name" title={application.candidate_name || undefined}>
                  {application.candidate_name || `Candidate #${application.candidate_id}`}
                </b>
                <small className="pipeline-card__meta">
                  APP-{String(application.id).padStart(4, "0")}
                  {application.client_name ? ` · ${application.client_name}` : ""}
                </small>
              </div>
              {!isOutcome && <GripVertical size={15} className="muted" style={{ flex: "none" }} aria-hidden="true" />}
            </div>
            <div className="pipeline-card__job" title={application.job_title || undefined}>
              <JobIcon size={13} />
              <span>{application.job_title || `Job #${application.job_id}`}</span>
            </div>
            {application.created_at && (
              <small className="muted" style={{ fontSize: "var(--fs-2xs)" }}>
                Applied {new Date(application.created_at).toLocaleDateString()}
              </small>
            )}
            <div className="pipeline-card__actions" onMouseDown={(e) => e.stopPropagation()}>
              <button type="button" className="btn btn--sm" onClick={() => void onView(application)}><Eye size={13} /> Details</button>
              {application.cv_document && (
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() => void onDownloadCv(application.cv_document!, application.candidate_id)}
                  title={`Download ${application.cv_document.filename}`}
                >
                  <Download size={13} /> CV
                </button>
              )}
              {application.telegram_cv_url && (
                <a
                  className="btn btn--lime btn--sm"
                  href={application.telegram_cv_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Open CV in Telegram topic"
                >
                  <ExternalLink size={13} /> Telegram
                </a>
              )}
            </div>
            {TRANSITIONS[application.stage]?.length > 0 && (
              <div className="pipeline-card__move">
                <span className="pipeline-card__move-label">Move stage</span>
                <SearchableSelect
                  ariaLabel={`Move application ${application.id} to stage`}
                  placeholder="Select stage..."
                  searchPlaceholder="Search stages..."
                  disabled={movingId === application.id}
                  value=""
                  onChange={(next) => void onMove(application, next)}
                  options={TRANSITIONS[application.stage].map((next) => ({ value: next, label: STAGE_LABELS[next] }))}
                />
              </div>
            )}
          </article>
        ))}
      </div>
      <AdminPagination
        compact
        pagination={stagePagination}
        itemLabel="applications"
      />
    </section>
  );
}
