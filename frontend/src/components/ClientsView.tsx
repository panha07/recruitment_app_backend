"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Building2, CheckCircle2, FileText, ImageUp, Pencil, Plus, RefreshCw, Save, Search, UploadCloud, X } from "lucide-react";
import {
  ClientCreatePayload,
  ClientItem,
  createClient,
  fetchClients,
  getStoredUser,
  uploadClientAsset,
  updateClient,
} from "@/lib/api";
import { readLocalJson, removeLocalValue, writeLocalJson } from "@/lib/localStore";
import { SearchableSelect } from "./SearchableSelect";
import { AdminPageSizeSelect, AdminPagination, ADMIN_PAGE_SIZE } from "./AdminPagination";

const EMPTY_FORM: ClientCreatePayload = { name: "", industry: "", company_reg: "", address: "", logo_url: "", company_email: "", telegram: "", contact_person: "", referral_source: "", agreement_file_url: "" };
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
  const [clientPage, setClientPage] = useState(1);
  const [clientPageSize, setClientPageSize] = useState(ADMIN_PAGE_SIZE);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState<ClientCreatePayload>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState<"logo" | "agreement" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const clientDraftKey = `kindro:client-create-draft:${getStoredUser()?.id ?? "guest"}`;
  const [draftReady, setDraftReady] = useState(false);

  useEffect(() => {
    const draft = readLocalJson<ClientDraft>(clientDraftKey);
    if (draft?.form && typeof draft.form.name === "string") {
      setForm(draft.form);
      setDrawerOpen(true);
    }
    setDraftReady(true);
  }, [clientDraftKey]);

  useEffect(() => {
    if (!draftReady || !drawerOpen || editingId !== null) return;
    writeLocalJson<ClientDraft>(clientDraftKey, { form });
  }, [clientDraftKey, draftReady, drawerOpen, editingId, form]);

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

  const industryOptions = useMemo(
    () => Array.from(new Set(clients.map((client) => client.industry).filter(Boolean))).sort(),
    [clients]
  );
  const filteredClients = useMemo(() => {
    const query = search.trim().toLowerCase();
    return clients.filter((client) => {
      if (statusFilter !== "all" && client.status !== statusFilter) return false;
      if (industryFilter !== "all" && client.industry !== industryFilter) return false;
      if (!query) return true;
      return [client.name, client.code, client.industry, client.address]
        .some((value) => value?.toLowerCase().includes(query));
    });
  }, [clients, industryFilter, search, statusFilter]);
  const paginatedClients = useMemo(
    () => filteredClients.slice((clientPage - 1) * clientPageSize, clientPage * clientPageSize),
    [clientPage, clientPageSize, filteredClients]
  );

  const startEdit = (client: ClientItem) => {
    setEditingId(client.id);
    setForm({
      name: client.name,
      industry: client.industry || "",
      company_reg: client.company_reg || "",
      address: client.address || "",
      logo_url: client.logo_url || "",
      company_email: client.company_email || "",
      telegram: client.telegram || "",
      contact_person: client.contact_person || "",
      referral_source: client.referral_source || "",
      agreement_file_url: client.agreement_file_url || "",
    });
    setError(null);
    setDrawerOpen(true);
  };

  const resetForm = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setError(null);
    setDrawerOpen(false);
  };

  const startCreate = () => {
    setEditingId(null);
    setForm(readLocalJson<ClientDraft>(clientDraftKey)?.form ?? EMPTY_FORM);
    setError(null);
    setDrawerOpen(true);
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
      const payload = { ...form, name: form.name.trim() };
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
      <header className="phead">
        <div className="phead__text">
          <h1>Clients</h1>
          {isLiveConnected && clients.length > 0 && (
            <p className="daysum">
              <span>{clients.length} {clients.length === 1 ? "client" : "clients"}</span>
              <i aria-hidden="true" />
              <span>{clients.filter((client) => client.status === "active").length} active</span>
            </p>
          )}
        </div>
        <div className="phead__actions">
          {isLiveConnected ? (
            <>
              <button type="button" className="ibtn admin-list-refresh" onClick={() => void loadClients()} disabled={loading} title="Reload clients" aria-label="Reload clients">
                <RefreshCw size={16} strokeWidth={1.8} aria-hidden="true" className={loading ? "animate-spin" : undefined} />
              </button>
              <button type="button" className="btn btn--primary" onClick={startCreate}>
                <Plus size={15} /> Add client
              </button>
            </>
          ) : (
            <button type="button" className="btn btn--primary" onClick={onOpenAuth}>Connect API</button>
          )}
        </div>
      </header>

      {!isLiveConnected ? (
        <section className="card" style={{ padding: 22, display: "grid", justifyItems: "start", gap: 10 }}>
          <Building2 size={24} />
          <b>Connect to load your clients</b>
          <span className="muted">Sign in to view and manage client accounts from the Flask API.</span>
          <button type="button" className="btn btn--primary" onClick={onOpenAuth}>Sign in</button>
        </section>
      ) : (
        <>
          <div className="tabs client-directory-tabs" role="group" aria-label="Client status filter">
            {CLIENT_STATUSES.map(({ value, label }) => (
              <button key={value} type="button" aria-pressed={statusFilter === value} onClick={() => { setStatusFilter(value); setClientPage(1); }}>
                <span>{label}</span>
                <span className="badge">{value === "all" ? clients.length : clients.filter((client) => client.status === value).length}</span>
              </button>
            ))}
          </div>
          <div className="toolbar">
            <div className="toolbar__search inwrap">
              <Search size={16} strokeWidth={1.8} />
              <input className="input" value={search} onChange={(event) => { setSearch(event.target.value); setClientPage(1); }} aria-label="Search clients by name, code, industry, or address" placeholder="Search clients…" />
            </div>
            <SearchableSelect
              autoWidth
              pill
              ariaLabel="Filter clients by industry"
              placeholder="All industries"
              searchPlaceholder="Search industry..."
              value={industryFilter}
              onChange={(value) => { setIndustryFilter(value); setClientPage(1); }}
              options={[{ value: "all", label: "All industries" }, ...industryOptions.map((industry) => ({ value: industry, label: industry }))]}
            />
            <div className="admin-list-page-size">
              <AdminPageSizeSelect pageSize={clientPageSize} onPageSizeChange={(size) => { setClientPageSize(size); setClientPage(1); }} />
            </div>
          </div>
          <section className="admin-card-grid" aria-label="Client accounts" aria-busy={loading}>
            {filteredClients.length === 0 ? (
              <p className="card muted admin-card-grid__empty">
                {loading ? <span role="status">Loading clients…</span>
                  : search || statusFilter !== "all" || industryFilter !== "all" ? "No clients match these filters."
                  : "No clients yet. Add a client to start building your directory."}
              </p>
            ) : paginatedClients.map((client) => (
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
                {(client.company_email || client.telegram || client.contact_person || client.referral_source) && (
                  <p className="muted">
                    {[client.company_email, client.telegram, client.contact_person, client.referral_source && `Referral: ${client.referral_source}`]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
                <div className="admin-record-card__footer">
                  <small className="muted">{client.code}</small>
                  <div className="admin-record-card__actions">
                    {client.agreement_file_url && <a className="btn btn--sm" href={client.agreement_file_url} target="_blank" rel="noreferrer" aria-label={`Agreement for ${client.name}`}>Agreement</a>}
                    <button type="button" className="btn btn--sm" aria-label={`Edit ${client.name}`} onClick={() => startEdit(client)}><Pencil size={14} aria-hidden="true" /> Edit</button>
                  </div>
                </div>
              </article>
            ))}
          </section>
        </>
      )}

      {error && !drawerOpen && isLiveConnected && (
        <div role="alert" style={{ color: "var(--bad)", background: "var(--bad-soft)", borderRadius: 12, padding: "10px 14px" }}>{error}</div>
      )}

      {isLiveConnected && filteredClients.length > 0 && (
        <div className="admin-list-pagination">
          <AdminPagination
            currentPage={clientPage}
            totalItems={filteredClients.length}
            pageSize={clientPageSize}
            onPageChange={setClientPage}
            itemLabel="clients"
          />
        </div>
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
                  <label className="field"><span>Contact person</span><input className="input" value={form.contact_person || ""} onChange={(e) => setForm((current) => ({ ...current, contact_person: e.target.value }))} placeholder="Primary client contact" /></label>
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
                        <img className="client-upload-card__logo" src={form.logo_url} alt="Company logo preview" />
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
