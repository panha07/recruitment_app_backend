"use client";

import { JobIcon } from "./JobIcon";
import React, { useCallback, useEffect, useState } from "react";
import { MapPin, Plus, RefreshCw, RotateCcw, Search, Trash2, UserRound, X } from "lucide-react";
import {
  CandidateItem,
  CandidatePayload,
  DeletedCandidateItem,
  createCandidate,
  fetchCandidates,
  fetchDeletedCandidates,
  getStoredUser,
  restoreCandidate,
  softDeleteCandidate,
  updateCandidate,
} from "@/lib/api";
import { readLocalJson, removeLocalValue, writeLocalJson } from "@/lib/localStore";
import { SearchableSelect } from "./SearchableSelect";

const EMPTY_FORM: CandidatePayload = {
  full_name: "",
  email: "",
  phone: "",
  current_position: "",
  current_company: "",
  location: "",
  experience_years: 0,
  expected_salary: null,
  notice_period_days: 0,
};
type CandidateDraft = { form: CandidatePayload; skillsText: string };

export function CandidatesView({
  isLiveConnected,
  onOpenAuth,
  onShowToast,
}: {
  isLiveConnected: boolean;
  onOpenAuth: () => void;
  onShowToast: (message: string) => void;
}) {
  const [candidates, setCandidates] = useState<CandidateItem[]>([]);
  const [deletedCandidates, setDeletedCandidates] = useState<DeletedCandidateItem[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [showDeleted, setShowDeleted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CandidateItem | null>(null);
  const [form, setForm] = useState<CandidatePayload>(EMPTY_FORM);
  const [selectedCandidateIds, setSelectedCandidateIds] = useState<Set<number>>(() => new Set());
  const [skillsText, setSkillsText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const candidateDraftKey = `kindro:candidate-create-draft:${getStoredUser()?.id ?? "guest"}`;
  const [draftReady, setDraftReady] = useState(false);

  useEffect(() => {
    const draft = readLocalJson<CandidateDraft>(candidateDraftKey);
    if (draft?.form && typeof draft.form.full_name === "string") {
      setForm(draft.form);
      setSkillsText(draft.skillsText || "");
      setFormOpen(true);
    }
    setDraftReady(true);
  }, [candidateDraftKey]);

  useEffect(() => {
    if (!draftReady || !formOpen || editing) return;
    writeLocalJson<CandidateDraft>(candidateDraftKey, { form, skillsText });
  }, [candidateDraftKey, draftReady, editing, form, formOpen, skillsText]);

  const loadCandidates = useCallback(async () => {
    if (!isLiveConnected) return;
    setLoading(true);
    setError(null);
    try {
      const [activeResult, deletedResult] = await Promise.all([
        fetchCandidates({ q: search.trim(), status }),
        fetchDeletedCandidates().catch(() => ({ items: [] })),
      ]);
      setCandidates(activeResult.items || []);
      setDeletedCandidates(deletedResult.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load candidates");
    } finally {
      setLoading(false);
    }
  }, [isLiveConnected, search, status]);

  useEffect(() => {
    if (!isLiveConnected) return;
    const timer = window.setTimeout(() => { void loadCandidates(); }, 250);
    return () => window.clearTimeout(timer);
  }, [isLiveConnected, loadCandidates]);

  useEffect(() => {
    setSelectedCandidateIds(new Set());
  }, [search, status, showDeleted]);

  const allVisibleCandidatesSelected = candidates.length > 0 &&
    candidates.every((candidate) => selectedCandidateIds.has(candidate.id));

  const toggleSelectAllCandidates = () => {
    setSelectedCandidateIds((current) => {
      const next = new Set(current);
      if (allVisibleCandidatesSelected) candidates.forEach((candidate) => next.delete(candidate.id));
      else candidates.forEach((candidate) => next.add(candidate.id));
      return next;
    });
  };

  const filteredDeletedCandidates = deletedCandidates.filter((candidate) => {
    const query = search.trim().toLowerCase();
    return !query || [candidate.full_name, candidate.code, candidate.email]
      .some((value) => value?.toLowerCase().includes(query));
  });

  const openCreate = () => {
    setEditing(null);
    const draft = readLocalJson<CandidateDraft>(candidateDraftKey);
    setForm(draft?.form ?? EMPTY_FORM);
    setSkillsText(draft?.skillsText || "");
    setError(null);
    setFormOpen(true);
  };

  const openEdit = (candidate: CandidateItem) => {
    setEditing(candidate);
    setForm({
      full_name: candidate.full_name,
      email: candidate.email || "",
      phone: candidate.phone || "",
      current_position: candidate.current_position || "",
      current_company: candidate.current_company || "",
      location: candidate.location || "",
      experience_years: candidate.experience_years || 0,
      expected_salary: candidate.expected_salary ?? null,
      notice_period_days: candidate.notice_period_days || 0,
      status: candidate.status as CandidatePayload["status"],
      source: candidate.source || "",
    });
    setSkillsText((candidate.skills || []).join(", "));
    setError(null);
    setFormOpen(true);
  };

  const saveCandidate = async (event: React.FormEvent) => {
    event.preventDefault();
    const skills = skillsText.split(",").map((skill) => skill.trim()).filter(Boolean);
    setSaving(true);
    setError(null);
    try {
      const payload = { ...form, full_name: form.full_name.trim(), email: form.email.trim(), skills };
      if (editing) {
        const updated = await updateCandidate(editing.id, payload);
        setCandidates((current) => current.map((candidate) => candidate.id === updated.id ? updated : candidate));
        onShowToast(`Updated ${updated.full_name}`);
      } else {
        const created = await createCandidate(payload);
        setCandidates((current) => [created, ...current]);
        removeLocalValue(candidateDraftKey);
        onShowToast(`Added ${created.full_name} to the talent pool`);
      }
      setFormOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save candidate");
    } finally {
      setSaving(false);
    }
  };

  const deleteCandidate = async (candidate: CandidateItem) => {
    if (!window.confirm(`Move ${candidate.full_name} to deleted candidates?`)) return;
    try {
      await softDeleteCandidate(candidate.id);
      onShowToast(`Moved ${candidate.full_name} to deleted candidates`);
      await loadCandidates();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete candidate");
    }
  };

  const restore = async (candidate: DeletedCandidateItem) => {
    try {
      await restoreCandidate(candidate.id);
      onShowToast(`Restored ${candidate.full_name || candidate.code || "candidate"}`);
      await loadCandidates();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not restore candidate");
    }
  };

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div className="phead">
        <div className="phead__text"><h1>Candidates</h1><p>Search and manage candidate profiles in the talent pool.</p></div>
        <div className="phead__actions">
          {isLiveConnected ? <>
            <button type="button" className="btn" onClick={() => void loadCandidates()} disabled={loading}><RefreshCw size={15} /> Refresh</button>
            <button type="button" className="btn btn--primary" onClick={openCreate}><Plus size={15} /> Add candidate</button>
          </> : <button type="button" className="btn btn--primary" onClick={onOpenAuth}>Connect API</button>}
        </div>
      </div>

      {!isLiveConnected ? (
        <section className="card" style={{ padding: 22, display: "grid", justifyItems: "start", gap: 10 }}>
          <UserRound size={24} /><b>Connect to load candidates</b>
          <span className="muted">Sign in to view and manage the agency talent pool.</span>
          <button type="button" className="btn btn--primary" onClick={onOpenAuth}>Sign in</button>
        </section>
      ) : <>
        <div className="toolbar">
          <div className="toolbar__search inwrap">
            <Search size={16} strokeWidth={1.8} />
            <input className="input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search candidate name, email, or role..." />
          </div>
          {!showDeleted && <SearchableSelect
            autoWidth
            pill
            ariaLabel="Filter candidates by status"
            placeholder="All statuses"
            searchPlaceholder="Search status..."
            value={status || "all"}
            onChange={(value) => setStatus(value === "all" ? "" : value)}
            options={[
              { value: "all", label: "All statuses" },
              { value: "active", label: "Active" },
              { value: "unavailable", label: "Unavailable" },
              { value: "archived", label: "Archived" },
            ]}
          />}
          {!showDeleted && candidates.length > 0 && (
            <label style={{ display: "inline-flex", alignItems: "center", gap: 7, padding: "0 8px", fontSize: "var(--fs-sm)", fontWeight: 650, cursor: "pointer", whiteSpace: "nowrap" }}>
              <input
                type="checkbox"
                checked={allVisibleCandidatesSelected}
                onChange={toggleSelectAllCandidates}
                aria-label="Select all filtered candidates"
              />
              Select all ({candidates.length})
            </label>
          )}
          {!showDeleted && selectedCandidateIds.size > 0 && <span className="pill pill--info">{selectedCandidateIds.size} selected</span>}
          <button type="button" className={showDeleted ? "btn btn--primary" : "btn"} onClick={() => setShowDeleted((value) => !value)}>
            {showDeleted ? "Show talent pool" : `Deleted (${deletedCandidates.length})`}
          </button>
        </div>

        {error && <div role="alert" style={{ color: "var(--bad)", background: "var(--bad-soft)", borderRadius: 12, padding: "10px 14px" }}>{error}</div>}

        <section className="card" style={{ padding: 0, overflow: "hidden" }}>
          {loading && candidates.length === 0 && !showDeleted ? <div style={{ padding: 20 }} className="muted">Loading candidates...</div> : showDeleted ? (
            filteredDeletedCandidates.length === 0 ? <div style={{ padding: 22 }} className="muted">No deleted candidates match this search.</div> : filteredDeletedCandidates.map((candidate) => (
              <div key={candidate.id} style={rowStyle}>
                <div className="cell"><span className="ibtn"><UserRound size={16} /></span><span className="cell__text"><b>{candidate.full_name || "Candidate"}</b><small>{candidate.code} · {candidate.email || "No email"}</small></span></div>
                <button type="button" className="btn btn--sm" onClick={() => void restore(candidate)}><RotateCcw size={14} /> Restore</button>
              </div>
            ))
          ) : candidates.length === 0 ? <div style={{ padding: 22, display: "grid", justifyItems: "start", gap: 8 }}><UserRound size={22} /><b>No candidates found</b><span className="muted">Try a different search or add a candidate profile.</span></div> : candidates.map((candidate) => (
            <div key={candidate.id} style={rowStyle}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                <input
                  type="checkbox"
                  checked={selectedCandidateIds.has(candidate.id)}
                  onChange={() => setSelectedCandidateIds((current) => {
                    const next = new Set(current);
                    if (next.has(candidate.id)) next.delete(candidate.id);
                    else next.add(candidate.id);
                    return next;
                  })}
                  aria-label={`Select ${candidate.full_name}`}
                />
                <span className="ibtn"><UserRound size={16} /></span>
                <span className="cell__text"><b>{candidate.full_name}</b><small>{candidate.code} · {candidate.email || "Email hidden by permission"} · {candidate.status}</small>
                  <small style={{ display: "flex", gap: 10, flexWrap: "wrap" }}><span><JobIcon size={12} /> {candidate.current_position || "Position not set"}{candidate.current_company ? ` at ${candidate.current_company}` : ""}</span><span><MapPin size={12} /> {candidate.location || "Location not set"}</span><span>{candidate.experience_years} yrs</span></small>
                  {candidate.skills?.length > 0 && <small>{candidate.skills.slice(0, 6).join(" · ")}</small>}
                </span>
              </div>
              <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                <button type="button" className="btn btn--sm" onClick={() => openEdit(candidate)}>Edit</button>
                <button type="button" className="ibtn" onClick={() => void deleteCandidate(candidate)} aria-label={`Delete ${candidate.full_name}`} title="Move to deleted"><Trash2 size={15} /></button>
              </div>
            </div>
          ))}
        </section>
      </>}

      {formOpen && (
        <div className="layer" role="dialog" aria-modal="true" aria-label={editing ? "Edit candidate" : "Add candidate"}>
          <div className="scrim" onClick={() => setFormOpen(false)} />
          <aside className="drawer drawer--wide">
            <div className="drawer__head">
              <div><h2>{editing ? "Edit Candidate" : "Add New Candidate"}</h2><p>Build and update candidate profiles in the talent pool.</p></div>
              <button type="button" className="ibtn ibtn--line" onClick={() => setFormOpen(false)} aria-label="Close candidate drawer"><X size={16} /></button>
            </div>
            <form className="drawer__body" onSubmit={saveCandidate}>
              <section className="card" style={{ padding: 16, display: "grid", gap: 14 }}>
                <div><b>Candidate profile</b><small className="muted" style={{ display: "block", marginTop: 3 }}>Contact details and current work information.</small></div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 12 }}>
                <label className="field"><span>Full name *</span><input className="input" required value={form.full_name} onChange={(event) => setForm((current) => ({ ...current, full_name: event.target.value }))} /></label>
                <label className="field"><span>Email *</span><input type="email" className="input" required value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} /></label>
                <label className="field"><span>Phone</span><input className="input" value={form.phone || ""} onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))} /></label>
                <label className="field"><span>Location</span><input className="input" value={form.location || ""} onChange={(event) => setForm((current) => ({ ...current, location: event.target.value }))} /></label>
                <label className="field"><span>Current position</span><input className="input" value={form.current_position || ""} onChange={(event) => setForm((current) => ({ ...current, current_position: event.target.value }))} /></label>
                <label className="field"><span>Current company</span><input className="input" value={form.current_company || ""} onChange={(event) => setForm((current) => ({ ...current, current_company: event.target.value }))} /></label>
                <label className="field"><span>Experience (years)</span><input type="number" min={0} className="input" value={form.experience_years || 0} onChange={(event) => setForm((current) => ({ ...current, experience_years: Number(event.target.value) || 0 }))} /></label>
                <label className="field"><span>Notice period (days)</span><input type="number" min={0} className="input" value={form.notice_period_days || 0} onChange={(event) => setForm((current) => ({ ...current, notice_period_days: Number(event.target.value) || 0 }))} /></label>
                {editing && <label className="field"><span>Status</span><select className="input" value={form.status || "active"} onChange={(event) => setForm((current) => ({ ...current, status: event.target.value as CandidatePayload["status"] }))}><option value="active">Active</option><option value="unavailable">Unavailable</option><option value="archived">Archived</option></select></label>}
                <label className="field" style={{ gridColumn: "1 / -1" }}><span>Skills (comma separated)</span><input className="input" value={skillsText} onChange={(event) => setSkillsText(event.target.value)} placeholder="React, Product design, SQL" /></label>
              </div>
              </section>
              {error && <div role="alert" style={{ color: "var(--bad)" }}>{error}</div>}
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}><button type="button" className="btn" onClick={() => setFormOpen(false)}>Cancel</button><button type="submit" className="btn btn--primary" disabled={saving}>{saving ? "Saving..." : editing ? "Save changes" : "Create candidate"}</button></div>
            </form>
          </aside>
        </div>
      )}
    </div>
  );
}

const rowStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 14,
  padding: "15px 18px",
  borderBottom: "1px solid var(--line, rgba(120,120,120,.16))",
};
