"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { Building2, CheckCircle2, Copy, FileText, ImageUp, Pencil, Plus, Save, Star, Trash2, UploadCloud, Users, X } from "lucide-react";
import {
  ClientContactItem,
  ClientCreatePayload,
  ClientItem,
  createClient,
  fetchClients,
  getStoredUser,
  uploadClientAsset,
  updateClient,
} from "@/lib/api";
import { STORAGE_KEYS, copyRecord, readLocalJson, removeLocalValue, useCopiedRecord, useLocalDraftPresence, writeLocalJson } from "@/lib/localStore";
import { DatePeriod, matchesAnyDatePeriod } from "@/lib/dateFilter";
import { DraftNotice, EmptyState, FilterTabs, FilterToolbar, PageHeader, PasteCopiedButton, PasteCopiedNotice, ResumeDraftButton } from "./AdminListControls";
import { SearchableSelect } from "./SearchableSelect";
import { AdminPagination, usePagination } from "./AdminPagination";
import { CardGridSkeleton } from "./Skeleton";

const EMPTY_CONTACT: ClientContactItem = { name: "", title: "", phone: "", is_primary: true };
const EMPTY_FORM: ClientCreatePayload = {
  name: "",
  industry: "",
  company_reg: "",
  address: "",
  logo_url: "",
  company_email: "",
  telegram: "",
  contact_person: "",
  contact_phone: "",
  contact_position: "",
  contacts: [{ ...EMPTY_CONTACT }],
  referral_source: "",
  agreement_file_url: "",
};

function hasClientDraftContent(draft: ClientDraft | null | undefined): boolean {
  if (!draft?.form) return false;
  const f = draft.form;
  const hasAnyContact = (f.contacts ?? []).some(
    (c) => Boolean(c.name?.trim() || c.phone?.trim() || c.title?.trim())
  );
  return Boolean(
    f.name?.trim() ||
      f.industry?.trim() ||
      f.company_reg?.trim() ||
      f.address?.trim() ||
      f.company_email?.trim() ||
      f.telegram?.trim() ||
      f.contact_person?.trim() ||
      f.contact_phone?.trim() ||
      f.contact_position?.trim() ||
      hasAnyContact ||
      f.referral_source?.trim() ||
      f.logo_url?.trim() ||
      f.agreement_file_url?.trim()
  );
}
const CLIENT_STATUSES = [
  { value: "all", label: "All clients" },
  { value: "active", label: "Active" },
  { value: "draft", label: "Drafts" },
  { value: "inactive", label: "Inactive" },
  { value: "suspended", label: "Suspended" },
];
const CLIENT_STATUS_PILLS: Record<string, string> = {
  active: "pill--good",
  draft: "pill--warn",
  suspended: "pill--bad",
};

function clientToFormState(client: ClientItem): ClientCreatePayload {
  const initialContacts: ClientContactItem[] =
    client.contacts && client.contacts.length > 0
      ? client.contacts.map((c) => ({ ...c, id: undefined }))
      : client.contact_person || client.contact_phone || client.contact_position
        ? [{
            name: client.contact_person || "",
            phone: client.contact_phone || "",
            title: client.contact_position || "",
            is_primary: true,
          }]
        : [{ ...EMPTY_CONTACT }];
  return {
    name: client.name,
    industry: client.industry || "",
    company_reg: client.company_reg || "",
    address: client.address || "",
    logo_url: client.logo_url || "",
    company_email: client.company_email || "",
    telegram: client.telegram || "",
    contact_person: client.contact_person || "",
    contact_phone: client.contact_phone || "",
    contact_position: client.contact_position || "",
    contacts: initialContacts,
    referral_source: client.referral_source || "",
    agreement_file_url: client.agreement_file_url || "",
  };
}

type ClientDraft = { form: ClientCreatePayload };

export function ClientsView({
  isLiveConnected,
  onOpenAuth,
  onShowToast,
}: {
  isLiveConnected: boolean;
  onOpenAuth: () => void;
  onShowToast: (message: string) => void;
}) {
  const [clients, setClients] = useState<ClientItem[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [industryFilter, setIndustryFilter] = useState("all");
  const [periodFilter, setPeriodFilter] = useState<DatePeriod>("all");
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState<ClientCreatePayload>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState<"logo" | "agreement" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const clientDraftKey = STORAGE_KEYS.clientDraft(getStoredUser()?.id);
  const [draftRestored, setDraftRestored] = useState(false);
  const hasSavedDraft = useLocalDraftPresence<ClientDraft>(
    clientDraftKey,
    hasClientDraftContent
  );
  const copiedClient = useCopiedRecord<ClientCreatePayload>(STORAGE_KEYS.copiedClient);

  useEffect(() => {
    if (!drawerOpen || editingId !== null) return;
    if (hasClientDraftContent({ form })) {
      writeLocalJson<ClientDraft>(clientDraftKey, { form });
    }
  }, [clientDraftKey, drawerOpen, editingId, form]);

  const loadClients = useCallback(async () => {
    if (!isLiveConnected) return;
    setLoading(true);
    setError(null);
    try {
      const result = await fetchClients();
      setClients(result.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load clients");
    } finally {
      setLoading(false);
    }
  }, [isLiveConnected]);

  useEffect(() => {
    void Promise.resolve().then(loadClients);
  }, [loadClients]);

  const periodClients = useMemo(
    () =>
      clients.filter((client) =>
        matchesAnyDatePeriod([client.created_at, client.updated_at], periodFilter)
      ),
    [clients, periodFilter]
  );
  const industryOptions = useMemo(
    () => Array.from(new Set(periodClients.map((client) => client.industry).filter(Boolean))).sort(),
    [periodClients]
  );
  const filteredClients = useMemo(() => {
    const query = search.trim().toLowerCase();
    return periodClients.filter((client) => {
      if (statusFilter !== "all" && client.status !== statusFilter) return false;
      if (industryFilter !== "all" && client.industry !== industryFilter) return false;
      if (!query) return true;
      return [client.name, client.code, client.industry, client.address]
        .some((value) => value?.toLowerCase().includes(query));
    });
  }, [industryFilter, periodClients, search, statusFilter]);
  const clientPagination = usePagination(filteredClients, {
    resetKey: `${statusFilter}|${industryFilter}|${periodFilter}|${search}`,
  });

  const startEdit = (client: ClientItem) => {
    setEditingId(client.id);
    setForm(clientToFormState(client));
    setError(null);
    setDrawerOpen(true);
  };

  const copyClientRecord = (client: ClientItem) => {
    copyRecord(STORAGE_KEYS.copiedClient, `${client.code} · ${client.name}`, clientToFormState(client));
    onShowToast(`Copied "${client.name}" — paste into Add client to customize`);
  };

  const pasteCopiedClientIntoForm = () => {
    if (!copiedClient?.data) return;
    setDraftRestored(false);
    setForm({
      ...copiedClient.data,
      contacts: copiedClient.data.contacts?.map((c) => ({ ...c })) ?? [{ ...EMPTY_CONTACT }],
    });
    setError(null);
    onShowToast(`Pasted "${copiedClient.data.name}" into form`);
  };

  const openCreateWithCopiedClient = () => {
    if (!copiedClient?.data) return;
    setEditingId(null);
    setDraftRestored(false);
    setForm({
      ...copiedClient.data,
      contacts: copiedClient.data.contacts?.map((c) => ({ ...c })) ?? [{ ...EMPTY_CONTACT }],
    });
    setError(null);
    setDrawerOpen(true);
    onShowToast(`Pasted "${copiedClient.data.name}" — customize and save`);
  };

  const resetForm = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setError(null);
    setDrawerOpen(false);
  };

  const startCreate = () => {
    setEditingId(null);
    setDraftRestored(false);
    setForm(EMPTY_FORM);
    setError(null);
    setDrawerOpen(true);
  };

  const resumeDraft = () => {
    setEditingId(null);
    setDraftRestored(true);
    setForm(readLocalJson<ClientDraft>(clientDraftKey)?.form ?? EMPTY_FORM);
    setError(null);
    setDrawerOpen(true);
  };

  const discardDraft = () => {
    removeLocalValue(clientDraftKey);
    setDraftRestored(false);
    setForm(EMPTY_FORM);
    onShowToast("Client draft discarded");
  };

  const saveClient = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.name?.trim()) {
      setError("Client name is required.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const cleanedContacts = (form.contacts ?? [])
        .map((c) => ({
          ...c,
          name: c.name?.trim() || "",
          phone: c.phone?.trim() || "",
          title: c.title?.trim() || "",
        }))
        .filter((c) => Boolean(c.name));
      const primary =
        cleanedContacts.find((c) => c.is_primary) ?? cleanedContacts[0];
      const payload: ClientCreatePayload = {
        ...form,
        name: form.name.trim(),
        contacts: cleanedContacts,
        contact_person: primary?.name || "",
        contact_phone: primary?.phone || "",
        contact_position: primary?.title || "",
      };
      if (editingId !== null) {
        const updated = await updateClient(editingId, payload);
        setClients((current) => current.map((client) => client.id === updated.id ? updated : client));
        onShowToast(`Updated ${updated.name}`);
      } else {
        const created = await createClient(payload);
        setClients((current) => [created, ...current]);
        removeLocalValue(clientDraftKey);
        onShowToast(`Created ${created.name}`);
      }
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save client");
    } finally {
      setSaving(false);
    }
  };

  const handleAssetUpload = async (file: File | undefined, kind: "logo" | "agreement") => {
    if (!file) return;
    const isLogo = kind === "logo";
    const allowed = isLogo
      ? ["image/png", "image/jpeg", "image/webp", "image/svg+xml"]
      : ["application/pdf", "image/png", "image/jpeg", "image/webp"];
    if (!allowed.includes(file.type)) {
      setError(isLogo ? "Choose a PNG, JPG, WEBP, or SVG logo." : "Choose a PDF or image agreement.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("Files must be 10 MB or smaller.");
      return;
    }
    setUploadingAsset(kind);
    setError(null);
    try {
      const url = await uploadClientAsset(file, kind);
      setForm((current) => ({ ...current, [isLogo ? "logo_url" : "agreement_file_url"]: url }));
      onShowToast(`${isLogo ? "Logo" : "Agreement"} uploaded`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload file");
    } finally {
      setUploadingAsset(null);
    }
  };

  return (
    <div className="admin-list-page">
      <PageHeader
        title="Clients"
        meta={
          isLiveConnected && (clients.length > 0 || periodFilter !== "all")
            ? [
                `${periodClients.length} ${periodClients.length === 1 ? "client" : "clients"}`,
                `${periodClients.filter((client) => client.status === "active").length} active`,
              ]
            : undefined
        }
        onRefresh={isLiveConnected ? () => void loadClients() : undefined}
        refreshing={loading}
        refreshDisabled={loading}
        refreshLabel="Reload clients"
        actions={
          isLiveConnected ? (
            <>
              <PasteCopiedButton
                visible={Boolean(copiedClient)}
                label="Paste copied client"
                onClick={openCreateWithCopiedClient}
              />
              <ResumeDraftButton visible={hasSavedDraft} onClick={resumeDraft} />
              <button type="button" className="btn btn--primary" onClick={startCreate}>
                <Plus size={15} /> Add client
              </button>
            </>
          ) : (
            <button type="button" className="btn btn--primary" onClick={onOpenAuth}>Connect API</button>
          )
        }
      />

      {!isLiveConnected ? (
        <section className="card" style={{ padding: 22, display: "grid", justifyItems: "start", gap: 10 }}>
          <Building2 size={24} />
          <b>Connect to load your clients</b>
          <span className="muted">Sign in to view and manage client accounts from the Flask API.</span>
          <button type="button" className="btn btn--primary" onClick={onOpenAuth}>Sign in</button>
        </section>
      ) : (
        <>
          <FilterTabs
            tone="dark"
            ariaLabel="Client status filter"
            value={statusFilter}
            onChange={setStatusFilter}
            tabs={CLIENT_STATUSES.map(({ value, label }) => ({
              value,
              label,
              count: value === "all" ? periodClients.length : periodClients.filter((client) => client.status === value).length,
            }))}
          />
          <FilterToolbar
            searchValue={search}
            onSearchChange={setSearch}
            searchLabel="Search clients by name, code, industry, or address"
            searchPlaceholder="Search clients…"
            filters={
              <SearchableSelect
                autoWidth
                pill
                ariaLabel="Filter clients by industry"
                placeholder="All industries"
                searchPlaceholder="Search industry..."
                value={industryFilter}
                onChange={setIndustryFilter}
                options={[{ value: "all", label: "All industries" }, ...industryOptions.map((industry) => ({ value: industry, label: industry }))]}
              />
            }
            periodFilter={periodFilter}
            onPeriodFilterChange={setPeriodFilter}
            pagination={clientPagination}
          />
          {loading && clients.length === 0 ? (
            <CardGridSkeleton count={6} label="Loading clients…" />
          ) : (
          <section className="admin-card-grid" aria-label="Client accounts" aria-busy={loading}>
            {filteredClients.length === 0 ? (
              search || statusFilter !== "all" || industryFilter !== "all" || periodFilter !== "all" ? (
                <EmptyState
                  icon={<Building2 size={20} strokeWidth={1.8} />}
                  title={
                    statusFilter !== "all"
                      ? `No ${CLIENT_STATUSES.find((s) => s.value === statusFilter)?.label.toLowerCase() ?? statusFilter} clients`
                      : "No clients match these filters"
                  }
                  description="Try clearing your search or switching status filters to view other client accounts."
                  actions={
                    <>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => {
                          setSearch("");
                          setStatusFilter("all");
                          setIndustryFilter("all");
                        }}
                      >
                        Reset filters
                      </button>
                      <button type="button" className="btn btn--primary" onClick={startCreate}>
                        <Plus size={15} /> Add client
                      </button>
                    </>
                  }
                />
              ) : (
                <EmptyState
                  icon={<Building2 size={20} strokeWidth={1.8} />}
                  title="No clients yet"
                  description="Add your first client account to track hiring agreements and open roles."
                  actions={
                    <button type="button" className="btn btn--primary" onClick={startCreate}>
                      <Plus size={15} /> Add client
                    </button>
                  }
                />
              )
            ) : clientPagination.pagedItems.map((client) => (
              <article className="card admin-record-card" key={client.id}>
                <div className="admin-record-card__top">
                  <div className="admin-record-card__icon" aria-hidden="true">
                    <Building2 size={18} />
                    {client.logo_url && (
                      // Uploaded logos can originate from any configured storage host.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={client.logo_url} src={client.logo_url} alt="" loading="lazy" onError={(event) => { event.currentTarget.hidden = true; }} />
                    )}
                  </div>
                  <span className={`pill ${CLIENT_STATUS_PILLS[client.status] ?? "pill--plain"}`}>{client.status}</span>
                </div>
                <div>
                  <h2>{client.name}</h2>
                  <p className="muted">{client.industry || "Industry not set"}</p>
                </div>
                {(client.company_email || client.telegram || client.contact_person || client.contact_phone || client.contact_position || (client.contacts && client.contacts.length > 0) || client.referral_source) && (
                  <p className="muted">
                    {[
                      client.contact_person && (client.contact_position ? `${client.contact_person} (${client.contact_position})` : client.contact_person),
                      client.contact_phone,
                      client.contacts && client.contacts.length > 1 ? `+${client.contacts.length - 1} more contact${client.contacts.length > 2 ? "s" : ""}` : "",
                      client.company_email,
                      client.telegram,
                      client.referral_source && `Referral: ${client.referral_source}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
                <div className="admin-record-card__footer">
                  <small className="muted">{client.code}</small>
                  <div className="admin-record-card__actions">
                    {client.agreement_file_url && <a className="btn btn--sm" href={client.agreement_file_url} target="_blank" rel="noreferrer" aria-label={`Agreement for ${client.name}`}>Agreement</a>}
                    <button type="button" className="btn btn--sm" aria-label={`Copy ${client.name}`} onClick={() => copyClientRecord(client)}><Copy size={14} aria-hidden="true" /> Copy</button>
                    <button type="button" className="btn btn--sm" aria-label={`Edit ${client.name}`} onClick={() => startEdit(client)}><Pencil size={14} aria-hidden="true" /> Edit</button>
                  </div>
                </div>
              </article>
            ))}
          </section>
          )}
        </>
      )}

      {error && !drawerOpen && isLiveConnected && (
        <div role="alert" style={{ color: "var(--bad)", background: "var(--bad-soft)", borderRadius: 12, padding: "10px 14px" }}>{error}</div>
      )}

      {isLiveConnected && (
        <AdminPagination
          footer
          pagination={clientPagination}
          itemLabel="clients"
        />
      )}

      {drawerOpen && (
        <div className="layer" role="dialog" aria-modal="true" aria-label={editingId === null ? "Add client" : "Edit client"}>
          <div className="scrim" onClick={resetForm} />
          <aside className="drawer drawer--wide">
            <div className="drawer__head">
              <div>
                <h2>{editingId === null ? "Add New Client" : "Edit Client"}</h2>
                <p>Enter company details to manage agreements and job requests.</p>
              </div>
              <button type="button" className="ibtn ibtn--line" onClick={resetForm} aria-label="Close client drawer">
                <X size={16} strokeWidth={1.8} />
              </button>
            </div>
            <form className="drawer__body" onSubmit={saveClient}>
              {editingId === null && (
                <PasteCopiedNotice
                  copiedLabel={copiedClient?.label}
                  entityName="client"
                  onPaste={pasteCopiedClientIntoForm}
                  onClear={() => removeLocalValue(STORAGE_KEYS.copiedClient)}
                />
              )}
              {editingId === null && <DraftNotice visible={draftRestored} onDiscard={discardDraft} />}
              <section className="card" style={{ padding: 16, display: "grid", gap: 14 }}>
                <div><b>Company profile</b><small className="muted" style={{ display: "block", marginTop: 3 }}>Basic details for this client account.</small></div>
                <label className="field">
                  <span>Company name *</span>
                  <input autoFocus className="input" required value={form.name || ""} onChange={(e) => setForm((current) => ({ ...current, name: e.target.value }))} placeholder="e.g. Mekong Digital Co." />
                </label>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
                  <label className="field"><span>Industry</span><input className="input" value={form.industry || ""} onChange={(e) => setForm((current) => ({ ...current, industry: e.target.value }))} placeholder="Technology, Finance..." /></label>
                  <label className="field"><span>Registration number</span><input className="input" value={form.company_reg || ""} onChange={(e) => setForm((current) => ({ ...current, company_reg: e.target.value }))} placeholder="Company registration ID" /></label>
                </div>
                <label className="field"><span>Office address</span><textarea className="input" rows={3} value={form.address || ""} onChange={(e) => setForm((current) => ({ ...current, address: e.target.value }))} placeholder="Street, district, city" style={{ resize: "vertical" }} /></label>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
                  <label className="field"><span>Company email</span><input className="input" type="email" value={form.company_email || ""} onChange={(e) => setForm((current) => ({ ...current, company_email: e.target.value }))} placeholder="contact@company.com" /></label>
                  <label className="field"><span>Telegram</span><input className="input" value={form.telegram || ""} onChange={(e) => setForm((current) => ({ ...current, telegram: e.target.value }))} placeholder="@username or phone" /></label>
                  <label className="field"><span>Referral source</span><input className="input" value={form.referral_source || ""} onChange={(e) => setForm((current) => ({ ...current, referral_source: e.target.value }))} placeholder="Where did this client come from?" /></label>
                  <div className="field">
                    <span>Company logo</span>
                    <label
                      className={`client-upload-card${uploadingAsset === "logo" ? " is-uploading" : ""}`}
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={(event) => {
                        event.preventDefault();
                        void handleAssetUpload(event.dataTransfer.files?.[0], "logo");
                      }}
                    >
                      <input className="client-upload-card__input" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" disabled={uploadingAsset !== null} onChange={(event) => void handleAssetUpload(event.target.files?.[0], "logo")} />
                      {form.logo_url ? (
                        <Image
                          className="client-upload-card__logo"
                          src={form.logo_url}
                          alt="Company logo preview"
                          width={44}
                          height={44}
                          unoptimized
                        />
                      ) : (
                        <span className="client-upload-card__icon"><ImageUp size={21} /></span>
                      )}
                      <span className="client-upload-card__copy">
                        <b>{uploadingAsset === "logo" ? "Uploading logo..." : form.logo_url ? "Logo ready" : "Drop a logo here"}</b>
                        <small>{form.logo_url ? "Click to replace image" : "PNG, JPG, WEBP or SVG · up to 10 MB"}</small>
                      </span>
                      {uploadingAsset === "logo" ? <span className="client-upload-card__spinner" /> : form.logo_url ? <CheckCircle2 className="client-upload-card__success" size={19} /> : <UploadCloud className="client-upload-card__action" size={20} />}
                    </label>
                  </div>
                  <div className="field">
                    <span>Agreement file or image</span>
                    <label
                      className={`client-upload-card${uploadingAsset === "agreement" ? " is-uploading" : ""}`}
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={(event) => {
                        event.preventDefault();
                        void handleAssetUpload(event.dataTransfer.files?.[0], "agreement");
                      }}
                    >
                      <input className="client-upload-card__input" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" disabled={uploadingAsset !== null} onChange={(event) => void handleAssetUpload(event.target.files?.[0], "agreement")} />
                      <span className="client-upload-card__icon"><FileText size={21} /></span>
                      <span className="client-upload-card__copy">
                        <b>{uploadingAsset === "agreement" ? "Uploading agreement..." : form.agreement_file_url ? "Agreement uploaded" : "Drop signed agreement here"}</b>
                        <small>{form.agreement_file_url ? "Click to replace file" : "PDF or image · up to 10 MB"}</small>
                      </span>
                      {uploadingAsset === "agreement" ? <span className="client-upload-card__spinner" /> : form.agreement_file_url ? <CheckCircle2 className="client-upload-card__success" size={19} /> : <UploadCloud className="client-upload-card__action" size={20} />}
                    </label>
                    {form.agreement_file_url && (
                      <a className="client-upload-card__link" href={form.agreement_file_url} target="_blank" rel="noreferrer">View uploaded agreement</a>
                    )}
                  </div>
                </div>
              </section>

              <section className="card" style={{ padding: 16, display: "grid", gap: 12 }}>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <div>
                    <b style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <Users size={15} /> Contact Persons
                    </b>
                    <small className="muted" style={{ display: "block", marginTop: 2 }}>
                      Add one or more contacts. Recruiters pick one contact per candidate interview.
                    </small>
                  </div>
                  <button
                    type="button"
                    className="btn btn--sm"
                    onClick={() =>
                      setForm((current) => ({
                        ...current,
                        contacts: [
                          ...(current.contacts ?? []),
                          { name: "", title: "", phone: "", is_primary: (current.contacts ?? []).length === 0 },
                        ],
                      }))
                    }
                  >
                    <Plus size={13} /> Add contact
                  </button>
                </div>

                {(form.contacts ?? [{ ...EMPTY_CONTACT }]).map((contact, idx, list) => (
                  <div
                    key={contact.id ?? idx}
                    style={{
                      display: "grid",
                      gap: 10,
                      padding: 12,
                      borderRadius: 14,
                      border: contact.is_primary ? "1px solid var(--act)" : "1px solid var(--line)",
                      background: "var(--well)",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <span style={{ fontSize: "var(--fs-xs)", fontWeight: 700, color: "var(--ink-2)" }}>
                        Contact #{idx + 1}
                      </span>
                      <div style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                        <button
                          type="button"
                          className={contact.is_primary ? "btn btn--sm btn--lime" : "btn btn--sm"}
                          onClick={() =>
                            setForm((current) => ({
                              ...current,
                              contacts: (current.contacts ?? []).map((item, itemIdx) => ({
                                ...item,
                                is_primary: itemIdx === idx,
                              })),
                            }))
                          }
                        >
                          <Star size={12} /> {contact.is_primary ? "Primary" : "Set primary"}
                        </button>
                        {list.length > 1 && (
                          <button
                            type="button"
                            className="ibtn"
                            aria-label={`Remove contact ${idx + 1}`}
                            onClick={() =>
                              setForm((current) => {
                                const remaining = (current.contacts ?? []).filter((_, itemIdx) => itemIdx !== idx);
                                if (remaining.length > 0 && !remaining.some((item) => item.is_primary)) {
                                  remaining[0] = { ...remaining[0], is_primary: true };
                                }
                                return { ...current, contacts: remaining };
                              })
                            }
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
                      <label className="field">
                        <span>Name</span>
                        <input
                          className="input"
                          value={contact.name}
                          onChange={(e) =>
                            setForm((current) => ({
                              ...current,
                              contacts: (current.contacts ?? []).map((item, itemIdx) =>
                                itemIdx === idx ? { ...item, name: e.target.value } : item
                              ),
                            }))
                          }
                          placeholder="e.g. Sophea Chea"
                        />
                      </label>
                      <label className="field">
                        <span>Position</span>
                        <input
                          className="input"
                          value={contact.title || ""}
                          onChange={(e) =>
                            setForm((current) => ({
                              ...current,
                              contacts: (current.contacts ?? []).map((item, itemIdx) =>
                                itemIdx === idx ? { ...item, title: e.target.value } : item
                              ),
                            }))
                          }
                          placeholder="e.g. HR Manager"
                        />
                      </label>
                      <label className="field">
                        <span>Contact number</span>
                        <input
                          className="input"
                          type="tel"
                          value={contact.phone || ""}
                          onChange={(e) =>
                            setForm((current) => ({
                              ...current,
                              contacts: (current.contacts ?? []).map((item, itemIdx) =>
                                itemIdx === idx ? { ...item, phone: e.target.value } : item
                              ),
                            }))
                          }
                          placeholder="+855 12 345 678"
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </section>

              {error && <div role="alert" style={{ color: "var(--bad)", background: "var(--bad-soft)", borderRadius: 12, padding: "10px 14px" }}>{error}</div>}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" className="btn" onClick={resetForm}>Cancel</button>
                <button type="submit" className="btn btn--primary" disabled={saving}>
                  <Save size={15} /> {saving ? "Saving..." : editingId === null ? "Create client" : "Save changes"}
                </button>
              </div>
            </form>
          </aside>
        </div>
      )}
    </div>
  );
}
