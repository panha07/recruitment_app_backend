"use client";

import { JobIcon } from "./JobIcon";
import React, { useCallback, useEffect, useState } from "react";
import { Copy, Download, Edit3, FileText, MapPin, Plus, RotateCcw, Trash2, UploadCloud, UserRound, X } from "lucide-react";
import {
  CandidateItem,
  CandidatePayload,
  DeletedCandidateItem,
  createCandidate,
  downloadCandidateDocument,
  fetchCandidates,
  fetchDeletedCandidates,
  getStoredUser,
  restoreCandidate,
  softDeleteCandidate,
  updateCandidate,
  uploadCandidateDocument,
} from "@/lib/api";
import { STORAGE_KEYS, copyRecord, readLocalJson, removeLocalValue, useCopiedRecord, useLocalDraftPresence, writeLocalJson } from "@/lib/localStore";
import { DatePeriod, matchesAnyDatePeriod } from "@/lib/dateFilter";
import { BulkActionBar, DraftNotice, EmptyState, FilterToolbar, PageHeader, PasteCopiedButton, PasteCopiedNotice, ResumeDraftButton, SelectCheckbox, useSelection } from "./AdminListControls";
import { ConfirmModal, ConfirmTone } from "./ConfirmModal";
import { DataTable, DataTableColumn } from "./DataTable";
import { SearchableSelect } from "./SearchableSelect";
import { AdminPagination, usePagination } from "./AdminPagination";
import { TableSkeleton } from "./Skeleton";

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
function candidateToFormState(
  candidate: CandidateItem,
  forCopy = false
): { form: CandidatePayload; skillsText: string } {
  return {
    form: {
      full_name: candidate.full_name,
      email: forCopy ? "" : candidate.email || "",
      phone: forCopy ? "" : candidate.phone || "",
      current_position: candidate.current_position || "",
      current_company: candidate.current_company || "",
      location: candidate.location || "",
      experience_years: candidate.experience_years || 0,
      expected_salary: candidate.expected_salary ?? null,
      notice_period_days: candidate.notice_period_days || 0,
      status: (candidate.status as CandidatePayload["status"]) || "active",
      source: candidate.source || "",
    },
    skillsText: (candidate.skills || []).join(", "),
  };
}

type CandidateDraft = { form: CandidatePayload; skillsText: string };

function hasCandidateDraftContent(draft: CandidateDraft | null | undefined): boolean {
  if (!draft?.form) return false;
  const f = draft.form;
  return Boolean(
    f.full_name?.trim() ||
      f.email?.trim() ||
      f.phone?.trim() ||
      f.current_position?.trim() ||
      f.current_company?.trim() ||
      f.location?.trim() ||
      draft.skillsText?.trim()
  );
}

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
  const [periodFilter, setPeriodFilter] = useState<DatePeriod>("all");
  const [showDeleted, setShowDeleted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CandidateItem | null>(null);
  const [form, setForm] = useState<CandidatePayload>(EMPTY_FORM);
  const [skillsText, setSkillsText] = useState("");
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    tone: ConfirmTone;
    icon: "alert" | "restore";
    run: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const candidateDraftKey = STORAGE_KEYS.candidateDraft(getStoredUser()?.id);
  const [draftRestored, setDraftRestored] = useState(false);
  const hasSavedDraft = useLocalDraftPresence<CandidateDraft>(
    candidateDraftKey,
    hasCandidateDraftContent
  );
  const copiedCandidate = useCopiedRecord<CandidateDraft>(STORAGE_KEYS.copiedCandidate);

  useEffect(() => {
    if (!formOpen || editing) return;
    if (hasCandidateDraftContent({ form, skillsText })) {
      writeLocalJson<CandidateDraft>(candidateDraftKey, { form, skillsText });
    }
  }, [candidateDraftKey, editing, form, formOpen, skillsText]);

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

  const filteredCandidates = candidates.filter((candidate) =>
    matchesAnyDatePeriod([candidate.created_at, candidate.updated_at], periodFilter)
  );
  const filteredDeletedCandidates = deletedCandidates.filter((candidate) => {
    if (!matchesAnyDatePeriod([candidate.deleted_at], periodFilter)) return false;
    const query = search.trim().toLowerCase();
    return !query || [candidate.full_name, candidate.code, candidate.email]
      .some((value) => value?.toLowerCase().includes(query));
  });
  const resetKey = `${search}|${status}|${periodFilter}|${showDeleted}`;
  const candidateSelection = useSelection(filteredCandidates, (candidate) => candidate.id, resetKey);
  const deletedCandidateSelection = useSelection(filteredDeletedCandidates, (candidate) => candidate.id, resetKey);
  const activeSelection = showDeleted ? deletedCandidateSelection : candidateSelection;
  const candidatePagination = usePagination(filteredCandidates, { resetKey });
  const deletedCandidatePagination = usePagination(filteredDeletedCandidates, { resetKey });
  const activePagination = showDeleted ? deletedCandidatePagination : candidatePagination;

  const openCreate = () => {
    setEditing(null);
    setDraftRestored(false);
    setForm(EMPTY_FORM);
    setSkillsText("");
    setCvFile(null);
    setError(null);
    setFormOpen(true);
  };

  const resumeDraft = () => {
    const draft = readLocalJson<CandidateDraft>(candidateDraftKey);
    setEditing(null);
    setDraftRestored(true);
    setForm(draft?.form ?? EMPTY_FORM);
    setSkillsText(draft?.skillsText || "");
    setCvFile(null);
    setError(null);
    setFormOpen(true);
  };

  const discardDraft = () => {
    removeLocalValue(candidateDraftKey);
    setDraftRestored(false);
    setForm(EMPTY_FORM);
    setSkillsText("");
    onShowToast("Candidate draft discarded");
  };

  const openEdit = (candidate: CandidateItem) => {
    setEditing(candidate);
    const mapped = candidateToFormState(candidate);
    setForm(mapped.form);
    setSkillsText(mapped.skillsText);
    setCvFile(null);
    setError(null);
    setFormOpen(true);
  };

  const copyCandidateRecord = (candidate: CandidateItem) => {
    copyRecord(
      STORAGE_KEYS.copiedCandidate,
      `${candidate.code} · ${candidate.full_name}`,
      candidateToFormState(candidate, true)
    );
    onShowToast(`Copied "${candidate.full_name}" — paste into Add candidate to customize`);
  };

  const pasteCopiedCandidateIntoForm = () => {
    if (!copiedCandidate?.data) return;
    setDraftRestored(false);
    setForm({ ...copiedCandidate.data.form });
    setSkillsText(copiedCandidate.data.skillsText || "");
    setCvFile(null);
    setError(null);
    onShowToast(`Pasted "${copiedCandidate.data.form.full_name}" — enter a unique email and save`);
  };

  const openCreateWithCopiedCandidate = () => {
    if (!copiedCandidate?.data) return;
    setEditing(null);
    setDraftRestored(false);
    setForm({ ...copiedCandidate.data.form });
    setSkillsText(copiedCandidate.data.skillsText || "");
    setCvFile(null);
    setError(null);
    setFormOpen(true);
    onShowToast(`Pasted "${copiedCandidate.data.form.full_name}" — enter a unique email and save`);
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
        if (cvFile) {
          await uploadCandidateDocument(updated.id, cvFile, "cv");
        }
        setCandidates((current) => current.map((candidate) => candidate.id === updated.id ? updated : candidate));
        onShowToast(cvFile ? `Updated ${updated.full_name} & uploaded CV` : `Updated ${updated.full_name}`);
      } else {
        const created = await createCandidate(payload);
        if (cvFile) {
          await uploadCandidateDocument(created.id, cvFile, "cv");
        }
        setCandidates((current) => [created, ...current]);
        removeLocalValue(candidateDraftKey);
        onShowToast(cvFile ? `Added ${created.full_name} & uploaded CV` : `Added ${created.full_name} to the talent pool`);
      }
      setFormOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save candidate");
    } finally {
      setSaving(false);
    }
  };

  const deleteCandidate = (candidate: CandidateItem) => {
    setConfirmAction({
      title: `Move ${candidate.full_name} to deleted?`,
      description: "This moves the candidate profile into the deleted archive, where you can restore it later.",
      confirmLabel: "Yes, Delete",
      tone: "danger",
      icon: "alert",
      run: async () => {
        try {
          await softDeleteCandidate(candidate.id);
          candidateSelection.clear();
          onShowToast(`Moved ${candidate.full_name} to deleted candidates`);
          await loadCandidates();
        } catch (err) {
          setError(err instanceof Error ? err.message : "Could not delete candidate");
        }
      },
    });
  };

  const deleteSelectedCandidates = (items: CandidateItem[]) => {
    if (!items.length) return;
    setConfirmAction({
      title: `Delete ${items.length} selected ${items.length === 1 ? "candidate" : "candidates"}?`,
      description: "Selected candidate profiles will move to the deleted archive and can be restored anytime.",
      confirmLabel: `Delete (${items.length})`,
      tone: "danger",
      icon: "alert",
      run: async () => {
        try {
          await Promise.all(items.map((item) => softDeleteCandidate(item.id)));
          candidateSelection.clear();
          onShowToast(`Moved ${items.length} candidates to deleted archive`);
          await loadCandidates();
        } catch (err) {
          setError(err instanceof Error ? err.message : "Bulk delete failed");
        }
      },
    });
  };

  const restoreSelectedCandidates = (items: DeletedCandidateItem[]) => {
    if (!items.length) return;
    setConfirmAction({
      title: `Restore ${items.length} selected ${items.length === 1 ? "candidate" : "candidates"}?`,
      description: "Selected profiles will return from the deleted archive to the active talent pool.",
      confirmLabel: `Restore (${items.length})`,
      tone: "lime",
      icon: "restore",
      run: async () => {
        try {
          await Promise.all(items.map((item) => restoreCandidate(item.id)));
          deletedCandidateSelection.clear();
          onShowToast(`Restored ${items.length} candidates`);
          await loadCandidates();
        } catch (err) {
          setError(err instanceof Error ? err.message : "Bulk restore failed");
        }
      },
    });
  };

  const restore = async (candidate: DeletedCandidateItem) => {
    try {
      await restoreCandidate(candidate.id);
      deletedCandidateSelection.clear();
      onShowToast(`Restored ${candidate.full_name || candidate.code || "candidate"}`);
      await loadCandidates();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not restore candidate");
    }
  };

  const deletedCandidateColumns: DataTableColumn<DeletedCandidateItem>[] = [
    {
      key: "candidate",
      header: filteredDeletedCandidates.length > 0 ? (
        <span className="dt-select-head">
          <SelectCheckbox
            checked={deletedCandidateSelection.allSelected}
            indeterminate={deletedCandidateSelection.isPartial}
            onChange={deletedCandidateSelection.toggleAll}
            ariaLabel="Select all deleted candidates"
          />
          <span>Candidate</span>
        </span>
      ) : "Candidate",
      className: "td-main",
      render: (candidate) => (
        <div className="cell" style={{ gap: 10 }}>
          <SelectCheckbox
            checked={deletedCandidateSelection.isSelected(candidate.id)}
            onChange={() => deletedCandidateSelection.toggleItem(candidate.id)}
            ariaLabel={`Select ${candidate.full_name || candidate.code || "candidate"}`}
          />
          <span className="ibtn" style={{ overflow: "hidden", padding: 0 }}>
            {candidate.avatar_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={candidate.avatar_url}
                alt={candidate.full_name || "Candidate"}
                style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
              />
            ) : (
              <UserRound size={16} />
            )}
          </span>
          <span className="cell__text">
            <b>{candidate.full_name || "Candidate"}</b>
            <small>{candidate.code} · {candidate.email || "No email"}</small>
          </span>
        </div>
      ),
    },
    {
      key: "deleted_at",
      header: "Deleted At",
      className: "muted",
      render: (candidate) => (candidate.deleted_at ? new Date(candidate.deleted_at).toLocaleDateString() : "—"),
    },
    {
      key: "action",
      header: "Action",
      align: "right",
      className: "td-actions",
      render: (candidate) => (
        <button type="button" className="btn btn--sm" onClick={() => void restore(candidate)}>
          <RotateCcw size={14} /> Restore
        </button>
      ),
    },
  ];

  const candidateColumns: DataTableColumn<CandidateItem>[] = [
    {
      key: "candidate",
      header: filteredCandidates.length > 0 ? (
        <span className="dt-select-head">
          <SelectCheckbox
            checked={candidateSelection.allSelected}
            indeterminate={candidateSelection.isPartial}
            onChange={candidateSelection.toggleAll}
            ariaLabel="Select all filtered candidates"
          />
          <span>Candidate</span>
        </span>
      ) : "Candidate",
      className: "td-main",
      render: (candidate) => (
        <div className="cell" style={{ gap: 10 }}>
          <SelectCheckbox
            checked={candidateSelection.isSelected(candidate.id)}
            onChange={() => candidateSelection.toggleItem(candidate.id)}
            ariaLabel={`Select ${candidate.full_name}`}
          />
          <span className="ibtn" style={{ overflow: "hidden", padding: 0 }}>
            {candidate.avatar_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={candidate.avatar_url}
                alt={candidate.full_name || "Candidate"}
                style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
              />
            ) : (
              <UserRound size={16} />
            )}
          </span>
          <span className="cell__text" style={{ gap: 4 }}>
            <b>{candidate.full_name}</b>
            <small>{candidate.code} · {candidate.email || "Email hidden by permission"}</small>
            {candidate.skills?.length > 0 && (
              <span style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 2 }}>
                {candidate.skills.slice(0, 4).map((skill) => (
                  <span key={skill} className="tag">{skill}</span>
                ))}
              </span>
            )}
          </span>
        </div>
      ),
    },
    {
      key: "role",
      header: "Current Role",
      render: (candidate) => (
        <div className="cell">
          <JobIcon size={14} className="muted" />
          <span>
            {candidate.current_position || "Position not set"}
            {candidate.current_company ? ` at ${candidate.current_company}` : ""}
          </span>
        </div>
      ),
    },
    {
      key: "location",
      header: "Location",
      render: (candidate) => (
        <div className="cell">
          <MapPin size={14} className="muted" />
          <span>{candidate.location || "Location not set"}</span>
        </div>
      ),
    },
    {
      key: "experience",
      header: "Experience",
      render: (candidate) => (
        <>
          <b>{candidate.experience_years}</b> <small className="muted">years</small>
        </>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (candidate) => <span className="pill pill--plain">{candidate.status}</span>,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      className: "td-actions",
      render: (candidate) => {
        const latestCv = candidate.documents?.find((d) => d.doc_type === "cv") ?? candidate.documents?.[0];
        return (
          <div className="row-actions">
            {latestCv && (
              <button
                type="button"
                className="row-act-primary"
                onClick={() =>
                  void downloadCandidateDocument(
                    latestCv.download_url || `/candidates/${candidate.id}/documents/${latestCv.id}/download`,
                    latestCv.filename || "candidate_cv.pdf"
                  ).catch((err) => setError(err instanceof Error ? err.message : "Could not download CV"))
                }
                title={`Download ${latestCv.filename}`}
              >
                <Download size={13} strokeWidth={1.9} /> CV
              </button>
            )}
            <div className="row-actions__dock" role="group" aria-label={`Actions for ${candidate.full_name}`}>
              <button
                type="button"
                className="row-act-btn"
                onClick={() => copyCandidateRecord(candidate)}
                aria-label={`Copy ${candidate.full_name}`}
                title="Copy candidate to paste into Add candidate"
              >
                <Copy size={14} strokeWidth={1.85} />
              </button>
              <button
                type="button"
                className="row-act-btn"
                onClick={() => openEdit(candidate)}
                aria-label={`Edit ${candidate.full_name}`}
                title="Edit candidate"
              >
                <Edit3 size={14} strokeWidth={1.85} />
              </button>
              <span className="row-actions__sep" aria-hidden="true" />
              <button
                type="button"
                className="row-act-btn row-act-btn--danger"
                onClick={() => void deleteCandidate(candidate)}
                aria-label={`Delete ${candidate.full_name}`}
                title="Move to deleted"
              >
                <Trash2 size={14} strokeWidth={1.85} />
              </button>
            </div>
          </div>
        );
      },
    },
  ];

  return (
    <div className="admin-list-page" style={{ gap: 18 }}>
      <PageHeader
        title="Candidates"
        subtitle="Search and manage candidate profiles in the talent pool."
        onRefresh={isLiveConnected ? () => void loadCandidates() : undefined}
        refreshing={loading}
        refreshDisabled={loading}
        refreshLabel="Reload candidates"
        actions={
          isLiveConnected ? (
            <>
              <PasteCopiedButton
                visible={Boolean(copiedCandidate)}
                label="Paste copied candidate"
                onClick={openCreateWithCopiedCandidate}
              />
              <ResumeDraftButton visible={hasSavedDraft} onClick={resumeDraft} />
              <button type="button" className="btn btn--primary" onClick={openCreate}>
                <Plus size={15} /> Add candidate
              </button>
            </>
          ) : (
            <button type="button" className="btn btn--primary" onClick={onOpenAuth}>Connect API</button>
          )
        }
      />

      {!isLiveConnected ? (
        <section className="card" style={{ padding: 22, display: "grid", justifyItems: "start", gap: 10 }}>
          <UserRound size={24} /><b>Connect to load candidates</b>
          <span className="muted">Sign in to view and manage the agency talent pool.</span>
          <button type="button" className="btn btn--primary" onClick={onOpenAuth}>Sign in</button>
        </section>
      ) : <>
        <FilterToolbar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search candidate name, email, or role..."
          filters={
            <>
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
              <button type="button" className={showDeleted ? "btn btn--primary" : "btn"} onClick={() => setShowDeleted((value) => !value)}>
                {showDeleted ? "Show talent pool" : `Deleted (${deletedCandidates.length})`}
              </button>
            </>
          }
          periodFilter={periodFilter}
          onPeriodFilterChange={setPeriodFilter}
          pagination={activePagination}
        />

        <BulkActionBar
          selectedCount={activeSelection.selectedCount}
          itemLabel={showDeleted ? (activeSelection.selectedCount === 1 ? "deleted candidate" : "deleted candidates") : (activeSelection.selectedCount === 1 ? "candidate" : "candidates")}
          onClear={activeSelection.clear}
          actions={
            showDeleted ? (
              <button
                type="button"
                className="btn btn--lime btn--sm"
                onClick={() => restoreSelectedCandidates(deletedCandidateSelection.selectedItems)}
              >
                <RotateCcw size={13} /> Restore selected ({deletedCandidateSelection.selectedCount})
              </button>
            ) : (
              <button
                type="button"
                className="btn btn--danger btn--sm"
                onClick={() => deleteSelectedCandidates(candidateSelection.selectedItems)}
              >
                <Trash2 size={13} /> Delete selected ({candidateSelection.selectedCount})
              </button>
            )
          }
        />

        {error && <div role="alert" style={{ color: "var(--bad)", background: "var(--bad-soft)", borderRadius: 12, padding: "10px 14px" }}>{error}</div>}

        <div className="table-wrap">
          {loading && candidates.length === 0 && !showDeleted ? (
            <TableSkeleton rows={5} columns={6} label="Loading candidates…" />
          ) : showDeleted ? (
            <DataTable
              columns={deletedCandidateColumns}
              rows={deletedCandidatePagination.pagedItems}
              rowKey={(candidate) => candidate.id}
              rowClassName={(candidate) => (deletedCandidateSelection.isSelected(candidate.id) ? "is-selected" : undefined)}
              emptyMessage={
                <EmptyState
                  variant="table"
                  icon={<Trash2 size={20} strokeWidth={1.8} />}
                  title={search ? "No deleted candidates match this search" : "Deleted candidates archive is empty"}
                  description={
                    search
                      ? "Try a different search keyword or return to the talent pool."
                      : "Candidates moved to the deleted archive appear here for one-click restore."
                  }
                  actions={
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        setSearch("");
                        setShowDeleted(false);
                      }}
                    >
                      Show talent pool
                    </button>
                  }
                />
              }
            />
          ) : (
            <DataTable
              columns={candidateColumns}
              rows={candidatePagination.pagedItems}
              rowKey={(candidate) => candidate.id}
              rowClassName={(candidate) => (candidateSelection.isSelected(candidate.id) ? "is-selected" : undefined)}
              emptyMessage={
                <EmptyState
                  variant="table"
                  icon={<UserRound size={20} strokeWidth={1.8} />}
                  title={search || status || periodFilter !== "all" ? "No candidates match these filters" : "No candidates yet"}
                  description="Reset search filters or add a new candidate profile to your talent pool."
                  actions={
                    <>
                      {(search || status || periodFilter !== "all") && (
                        <button
                          type="button"
                          className="btn"
                          onClick={() => {
                            setSearch("");
                            setStatus("");
                            setPeriodFilter("all");
                          }}
                        >
                          Reset filters
                        </button>
                      )}
                      <button type="button" className="btn btn--primary" onClick={openCreate}>
                        <Plus size={15} /> Add candidate
                      </button>
                    </>
                  }
                />
              }
            />
          )}
        </div>
        <AdminPagination
          footer
          pagination={activePagination}
          itemLabel={showDeleted ? "deleted candidates" : "candidates"}
        />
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
              {!editing && (
                <PasteCopiedNotice
                  copiedLabel={copiedCandidate?.label}
                  entityName="candidate"
                  onPaste={pasteCopiedCandidateIntoForm}
                  onClear={() => removeLocalValue(STORAGE_KEYS.copiedCandidate)}
                />
              )}
              {!editing && <DraftNotice visible={draftRestored} onDiscard={discardDraft} />}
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
                {editing && (
                  <div className="field" role="radiogroup" aria-label="Candidate status" style={{ gridColumn: "1 / -1" }}>
                    <span>Status</span>
                    <div className="candidate-status-options">
                      {([
                        { value: "active", label: "Active", description: "Available for matching" },
                        { value: "unavailable", label: "Unavailable", description: "Temporarily not seeking" },
                        { value: "archived", label: "Archived", description: "Outside the active pool" },
                      ] as const).map((option) => (
                        <label key={option.value} className={`candidate-status-option candidate-status-option--${option.value}${(form.status || "active") === option.value ? " is-selected" : ""}`}>
                          <input
                            type="radio"
                            name="candidate-status"
                            value={option.value}
                            checked={(form.status || "active") === option.value}
                            onChange={() => setForm((current) => ({ ...current, status: option.value }))}
                          />
                          <span className="candidate-status-option__copy">
                            <b>{option.label}</b>
                            <small>{option.description}</small>
                          </span>
                          <span className="candidate-status-option__indicator" aria-hidden="true" />
                        </label>
                      ))}
                    </div>
                  </div>
                )}
                <label className="field" style={{ gridColumn: "1 / -1" }}><span>Skills (comma separated)</span><input className="input" value={skillsText} onChange={(event) => setSkillsText(event.target.value)} placeholder="React, Product design, SQL" /></label>
                <div className="field" style={{ gridColumn: "1 / -1" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                    <span>CV / Resume file (sent with applications to Telegram Topics)</span>
                    {editing?.documents?.[0] && (
                      <button
                        type="button"
                        className="btn btn--sm"
                        onClick={() => {
                          const doc = editing.documents!.find((d) => d.doc_type === "cv") ?? editing.documents![0];
                          void downloadCandidateDocument(
                            doc.download_url || `/candidates/${editing.id}/documents/${doc.id}/download`,
                            doc.filename || "candidate_cv.pdf"
                          ).catch((err) => setError(err instanceof Error ? err.message : "Could not download CV"));
                        }}
                      >
                        <Download size={13} /> Download {editing.documents[0].filename}
                      </button>
                    )}
                  </div>
                  <label className="client-upload-card">
                    <input
                      className="client-upload-card__input"
                      type="file"
                      accept=".pdf,.doc,.docx,application/pdf"
                      onChange={(event) => setCvFile(event.target.files?.[0] ?? null)}
                    />
                    <span className="client-upload-card__icon"><FileText size={20} /></span>
                    <span className="client-upload-card__copy">
                      <b>{cvFile ? cvFile.name : "Attach candidate CV (PDF, DOC, DOCX)"}</b>
                      <small>{cvFile ? "Click to choose a different file" : "Optional · auto-sent when candidate applies"}</small>
                    </span>
                    <UploadCloud className="client-upload-card__action" size={20} />
                  </label>
                </div>
              </div>
              </section>
              {error && <div role="alert" style={{ color: "var(--bad)" }}>{error}</div>}
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}><button type="button" className="btn" onClick={() => setFormOpen(false)}>Cancel</button><button type="submit" className="btn btn--primary" disabled={saving}>{saving ? "Saving..." : editing ? "Save changes" : "Create candidate"}</button></div>
            </form>
          </aside>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmAction)}
        title={confirmAction?.title || ""}
        description={confirmAction?.description || ""}
        confirmLabel={confirmAction?.confirmLabel || "Confirm"}
        tone={confirmAction?.tone || "primary"}
        icon={confirmAction?.icon || "alert"}
        loading={confirmBusy}
        onCancel={() => {
          if (!confirmBusy) setConfirmAction(null);
        }}
        onConfirm={async () => {
          if (!confirmAction) return;
          setConfirmBusy(true);
          try {
            await confirmAction.run();
          } finally {
            setConfirmBusy(false);
            setConfirmAction(null);
          }
        }}
      />
    </div>
  );
}

