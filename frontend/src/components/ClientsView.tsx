"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Building2, Plus, RefreshCw, Save, Search, X } from "lucide-react";
import {
  ClientCreatePayload,
  ClientItem,
  createClient,
  fetchClients,
  getStoredUser,
  updateClient,
} from "@/lib/api";
import { readLocalJson, removeLocalValue, writeLocalJson } from "@/lib/localStore";
import { SearchableSelect } from "./SearchableSelect";

const EMPTY_FORM: ClientCreatePayload = { name: "", industry: "", company_reg: "", address: "" };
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
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState<ClientCreatePayload>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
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

  const startEdit = (client: ClientItem) => {
    setEditingId(client.id);
    setForm({
      name: client.name,
      industry: client.industry || "",
      company_reg: client.company_reg || "",
      address: client.address || "",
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

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div className="phead">
        <div className="phead__text">
          <h1>Clients</h1>
          <p>Manage client accounts from the recruitment API.</p>
        </div>
        <div className="phead__actions">
          {isLiveConnected ? (
            <>
              <button type="button" className="btn" onClick={() => void loadClients()} disabled={loading}>
                <RefreshCw size={15} /> {loading ? "Loading..." : "Refresh"}
              </button>
              <button type="button" className="btn btn--primary" onClick={startCreate}>
                <Plus size={15} /> Add client
              </button>
            </>
          ) : (
            <button type="button" className="btn btn--primary" onClick={onOpenAuth}>Connect API</button>
          )}
        </div>
      </div>

      {!isLiveConnected ? (
        <section className="card" style={{ padding: 22, display: "grid", justifyItems: "start", gap: 10 }}>
          <Building2 size={24} />
          <b>Connect to load your clients</b>
          <span className="muted">Sign in to view and manage client accounts from the Flask API.</span>
          <button type="button" className="btn btn--primary" onClick={onOpenAuth}>Sign in</button>
        </section>
      ) : (
        <>
          <div className="toolbar">
            <div className="toolbar__search inwrap">
              <Search size={16} strokeWidth={1.8} />
              <input className="input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search client name, code, industry, or address..." />
            </div>
            <SearchableSelect
              autoWidth
              pill
              ariaLabel="Filter clients by status"
              placeholder="All statuses"
              searchPlaceholder="Search status..."
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: "all", label: "All statuses" },
                { value: "active", label: "Active" },
                { value: "draft", label: "Draft" },
                { value: "inactive", label: "Inactive" },
                { value: "suspended", label: "Suspended" },
              ]}
            />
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
          </div>
          <section className="card" style={{ padding: 0, overflow: "hidden" }}>
            {loading && clients.length === 0 ? <div style={{ padding: 20 }}>Loading clients...</div> : filteredClients.length === 0 ? (
              search || statusFilter !== "all" || industryFilter !== "all" ? <div style={{ padding: 22 }} className="muted">No clients match these filters.</div> :
              <div style={{ padding: 22, display: "grid", justifyItems: "start", gap: 8 }}><Building2 size={22} /><b>No clients yet</b><span className="muted">Add a client above to start building your CRM list.</span></div>
            ) : filteredClients.map((client) => (
              <div key={client.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, padding: "15px 18px", borderBottom: "1px solid var(--line, rgba(120,120,120,.16))" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                  <span className="ibtn" aria-hidden="true"><Building2 size={17} /></span>
                  <span className="cell__text"><b>{client.name}</b><small>{client.code} · {client.industry || "Industry not set"} · {client.status}</small></span>
                </div>
                <button type="button" className="btn btn--sm" onClick={() => startEdit(client)}>Edit</button>
              </div>
            ))}
          </section>
        </>
      )}

      {error && !drawerOpen && isLiveConnected && (
        <div role="alert" style={{ color: "var(--bad)", background: "var(--bad-soft)", borderRadius: 12, padding: "10px 14px" }}>{error}</div>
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
