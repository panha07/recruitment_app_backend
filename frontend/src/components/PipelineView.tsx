"use client";

import { JobIcon } from "./JobIcon";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CirclePlus, GripVertical, RefreshCw, Search, X } from "lucide-react";
import {
  CandidateItem,
  JobItem,
  KanbanApplication,
  createApplication,
  fetchApplications,
  fetchCandidates,
  fetchJobs,
  transitionApplication,
} from "@/lib/api";
import { SearchableSelect } from "./SearchableSelect";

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
  const [jobFilter, setJobFilter] = useState("all");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [jobId, setJobId] = useState("");
  const [candidateId, setCandidateId] = useState("");
  const [creating, setCreating] = useState(false);
  const [movingId, setMovingId] = useState<number | null>(null);
  const [draggedId, setDraggedId] = useState<number | null>(null);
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

  const moveApplication = async (application: KanbanApplication, stage: string) => {
    if (stage === application.stage || !TRANSITIONS[application.stage]?.includes(stage)) return;
    setMovingId(application.id);
    setError(null);
    try {
      const updated = await transitionApplication(application.id, stage);
      setApplications((current) => current.map((item) => item.id === updated.id ? { ...item, ...updated } : item));
      onShowToast(`${application.candidate_name || "Candidate"} moved to ${STAGE_LABELS[stage] || stage}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not move application");
    } finally {
      setMovingId(null);
    }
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

  const openJobs = jobs.filter((job) => ["open", "in_progress", "partially_filled"].includes(job.status));
  const outcomeApps = grouped.outcomes;

  if (!isLiveConnected) {
    return <div style={{ display: "grid", gap: 18 }}>
      <div className="phead"><div className="phead__text"><h1>ATS Pipeline</h1><p>Track candidate applications across recruitment stages.</p></div><button type="button" className="btn btn--primary" onClick={onOpenAuth}>Connect API</button></div>
      <section className="card" style={{ padding: 22, display: "grid", justifyItems: "start", gap: 10 }}><JobIcon size={24} /><b>Connect to load the ATS pipeline</b><span className="muted">Sign in to manage applications and update recruitment stages.</span><button type="button" className="btn btn--primary" onClick={onOpenAuth}>Sign in</button></section>
    </div>;
  }

  return (
    <div style={{ display: "grid", gap: 16, minWidth: 0 }}>
      <div className="phead">
        <div className="phead__text"><h1>ATS Pipeline</h1><p>{filtered.length} application{filtered.length === 1 ? "" : "s"} · drag a card to move it or use its stage menu.</p></div>
        <div className="phead__actions">
          <button type="button" className="btn" onClick={() => void loadPipeline()} disabled={loading}><RefreshCw size={15} /> {loading ? "Loading..." : "Refresh"}</button>
          <button type="button" className="btn btn--primary" onClick={() => { setError(null); setDrawerOpen(true); }}><CirclePlus size={15} /> Add application</button>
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
      </div>

      {error && <div role="alert" style={{ color: "var(--bad)", background: "var(--bad-soft)", borderRadius: 12, padding: "10px 14px" }}>{error}</div>}

      {loading && applications.length === 0 ? <section className="card" style={{ padding: 20 }}>Loading pipeline...</section> : (
        <div className="pipeline-board" style={{ display: "flex", alignItems: "stretch", gap: 12, overflowX: "auto", paddingBottom: 12 }}>
          {STAGES.map((stage) => <StageColumn key={stage} stage={stage} applications={grouped[stage]} movingId={movingId} draggedId={draggedId} onDragStart={(id) => setDraggedId(id)} onDragEnd={() => setDraggedId(null)} onDrop={() => { const application = applications.find((item) => item.id === draggedId); setDraggedId(null); if (application) void moveApplication(application, stage); }} onMove={moveApplication} />)}
          <StageColumn stage="outcomes" applications={outcomeApps} movingId={movingId} draggedId={draggedId} onDragStart={(id) => setDraggedId(id)} onDragEnd={() => setDraggedId(null)} onDrop={() => setDraggedId(null)} onMove={moveApplication} />
        </div>
      )}

      {drawerOpen && <div className="layer" role="dialog" aria-modal="true" aria-label="Add application">
        <div className="scrim" onClick={() => setDrawerOpen(false)} />
        <aside className="drawer drawer--wide">
          <div className="drawer__head"><div><h2>Add Application</h2><p>Choose an open role and an active candidate to start the ATS workflow.</p></div><button type="button" className="ibtn ibtn--line" onClick={() => setDrawerOpen(false)} aria-label="Close application drawer"><X size={16} /></button></div>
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
    </div>
  );
}

function StageColumn({
  stage,
  applications,
  movingId,
  draggedId,
  onDragStart,
  onDragEnd,
  onDrop,
  onMove,
}: {
  stage: string;
  applications: KanbanApplication[];
  movingId: number | null;
  draggedId: number | null;
  onDragStart: (id: number) => void;
  onDragEnd: () => void;
  onDrop: () => void;
  onMove: (application: KanbanApplication, stage: string) => Promise<void>;
}) {
  const isOutcome = stage === "outcomes";
  return (
    <section
      onDragOver={(event) => { if (!isOutcome) event.preventDefault(); }}
      onDrop={(event) => {
        event.preventDefault();
        if (draggedId !== null && !isOutcome) onDrop();
      }}
      style={{ flex: "0 0 260px", width: 260, minHeight: 320, borderRadius: 18, background: "var(--well)", padding: 12, display: "grid", gridTemplateRows: "auto 1fr", alignContent: "start", gap: 10 }}
    >
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "3px 3px 7px" }}>
        <b>{isOutcome ? "Outcomes" : STAGE_LABELS[stage]}</b><span className="badge">{applications.length}</span>
      </header>
      <div style={{ display: "grid", alignContent: "start", gap: 9 }}>
        {applications.length === 0 ? <div className="muted" style={{ padding: "18px 8px", textAlign: "center", fontSize: "var(--fs-xs)" }}>{isOutcome ? "No closed applications" : "Drop application here"}</div> : applications.map((application) => (
          <article key={application.id} draggable={!isOutcome && movingId !== application.id} onDragStart={() => onDragStart(application.id)} onDragEnd={onDragEnd} style={{ borderRadius: 14, background: "var(--card)", padding: 12, boxShadow: "var(--shadow)", opacity: draggedId === application.id ? 0.5 : 1, display: "grid", gap: 9 }}>
            <div style={{ display: "flex", alignItems: "start", justifyContent: "space-between", gap: 8 }}>
              <div style={{ minWidth: 0 }}><b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis" }}>{application.candidate_name || `Candidate #${application.candidate_id}`}</b><small className="muted">Application #{application.id}</small></div>
              {!isOutcome && <GripVertical size={15} className="muted" aria-hidden="true" />}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "var(--fs-xs)" }}><JobIcon size={13} /><span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{application.job_title || `Job #${application.job_id}`}</span></div>
            {application.created_at && <small className="muted">Added {new Date(application.created_at).toLocaleDateString()}</small>}
            {TRANSITIONS[application.stage]?.length > 0 && <div className="field" style={{ gap: 4 }}><span style={{ fontSize: "var(--fs-xs)" }}>Move to</span><SearchableSelect ariaLabel={`Move application ${application.id} to stage`} placeholder="Choose stage..." searchPlaceholder="Search stages..." disabled={movingId === application.id} value="" onChange={(next) => void onMove(application, next)} options={TRANSITIONS[application.stage].map((next) => ({ value: next, label: STAGE_LABELS[next] }))} /></div>}
          </article>
        ))}
      </div>
    </section>
  );
}
