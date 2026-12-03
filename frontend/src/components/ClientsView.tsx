"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Building2, RefreshCw, Save, X } from "lucide-react";
import {
  ClientCreatePayload,
  ClientItem,
  createClient,
  fetchClients,
  updateClient,
} from "@/lib/api";

const EMPTY_FORM: ClientCreatePayload = { name: "", industry: "", company_reg: "", address: "" };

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
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState<ClientCreatePayload>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  const startEdit = (client: ClientItem) => {
    setEditingId(client.id);
    setForm({
      name: client.name,
      industry: client.industry || "",
      company_reg: client.company_reg || "",
      address: client.address || "",
    });
    setError(null);
  };

  const resetForm = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setError(null);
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
            <button type="button" className="btn" onClick={() => void loadClients()} disabled={loading}>
              <RefreshCw size={15} /> {loading ? "Loading..." : "Refresh"}
            </button>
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
          <form className="card" onSubmit={saveClient} style={{ padding: 18, display: "grid", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              <b>{editingId === null ? "Add client" : "Edit client"}</b>
              {editingId !== null && <button type="button" className="btn btn--sm" onClick={resetForm}><X size={14} /> Cancel</button>}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 10 }}>
              <label className="field"><span>Company name *</span><input className="input" required value={form.name || ""} onChange={(e) => setForm((current) => ({ ...current, name: e.target.value }))} /></label>
              <label className="field"><span>Industry</span><input className="input" value={form.industry || ""} onChange={(e) => setForm((current) => ({ ...current, industry: e.target.value }))} /></label>
              <label className="field"><span>Registration number</span><input className="input" value={form.company_reg || ""} onChange={(e) => setForm((current) => ({ ...current, company_reg: e.target.value }))} /></label>
              <label className="field"><span>Address</span><input className="input" value={form.address || ""} onChange={(e) => setForm((current) => ({ ...current, address: e.target.value }))} /></label>
            </div>
            {error && <div role="alert" style={{ color: "var(--bad)" }}>{error}</div>}
            <div><button type="submit" className="btn btn--primary" disabled={saving}><Save size={15} /> {saving ? "Saving..." : editingId === null ? "Create client" : "Save changes"}</button></div>
          </form>

          <section className="card" style={{ padding: 0, overflow: "hidden" }}>
            {loading && clients.length === 0 ? <div style={{ padding: 20 }}>Loading clients...</div> : clients.length === 0 ? (
              <div style={{ padding: 22, display: "grid", justifyItems: "start", gap: 8 }}><Building2 size={22} /><b>No clients yet</b><span className="muted">Add a client above to start building your CRM list.</span></div>
            ) : clients.map((client) => (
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
    </div>
  );
}
