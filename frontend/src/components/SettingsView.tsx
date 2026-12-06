"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Check, Plus, RefreshCw, Save, Tags } from "lucide-react";
import {
  createMasterData,
  fetchMasterData,
  MasterDataItem,
  updateMasterData,
} from "@/lib/api";

const CATEGORY_GROUP = "job_department";

function categoryCode(label: string) {
  return label
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
}

export function SettingsView({
  isLiveConnected,
  onOpenAuth,
  onShowToast,
}: {
  isLiveConnected: boolean;
  onOpenAuth: () => void;
  onShowToast: (message: string) => void;
}) {
  const [items, setItems] = useState<MasterDataItem[]>([]);
  const [label, setLabel] = useState("");
  const [renames, setRenames] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadCategories = useCallback(async () => {
    if (!isLiveConnected) return;
    setLoading(true);
    setError(null);
    try {
      const result = await fetchMasterData(CATEGORY_GROUP);
      setItems(result.items || []);
      setRenames(Object.fromEntries((result.items || []).map((item) => [item.id, item.label])));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load job categories");
    } finally {
      setLoading(false);
    }
  }, [isLiveConnected]);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  const addCategory = async (event: React.FormEvent) => {
    event.preventDefault();
    const nextLabel = label.trim();
    const code = categoryCode(nextLabel);
    if (!nextLabel || !code) return;
    setSaving(true);
    setError(null);
    try {
      const created = await createMasterData({ category: CATEGORY_GROUP, code, label: nextLabel });
      setItems((current) => [...current, created].sort((a, b) => a.label.localeCompare(b.label)));
      setRenames((current) => ({ ...current, [created.id]: created.label }));
      setLabel("");
      onShowToast(`Added ${created.label}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add job category");
    } finally {
      setSaving(false);
    }
  };

  const saveCategory = async (item: MasterDataItem) => {
    const nextLabel = (renames[item.id] || "").trim();
    if (!nextLabel) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await updateMasterData(item.id, { label: nextLabel });
      setItems((current) => current.map((value) => value.id === updated.id ? updated : value));
      onShowToast(`Updated ${updated.label}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update category");
    } finally {
      setSaving(false);
    }
  };

  const toggleCategory = async (item: MasterDataItem) => {
    setSaving(true);
    setError(null);
    try {
      const updated = await updateMasterData(item.id, { is_active: !item.is_active });
      setItems((current) => current.map((value) => value.id === updated.id ? updated : value));
      onShowToast(`${updated.label} ${updated.is_active ? "activated" : "deactivated"}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update category");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div className="phead">
        <div className="phead__text">
          <h1>Settings</h1>
          <p>Manage the job categories and departments available to recruiters.</p>
        </div>
        {isLiveConnected && (
          <button type="button" className="btn" onClick={() => void loadCategories()} disabled={loading}>
            <RefreshCw size={15} /> {loading ? "Loading..." : "Refresh"}
          </button>
        )}
      </div>

      {!isLiveConnected ? (
        <section className="card" style={{ display: "grid", justifyItems: "start", gap: 10 }}>
          <Tags size={22} />
          <b>Connect to manage job categories</b>
          <span className="muted">Sign in to add, rename, or deactivate categories in your workspace.</span>
          <button type="button" className="btn btn--primary" onClick={onOpenAuth}>Connect API</button>
        </section>
      ) : (
        <section className="card" style={{ display: "grid", gap: 16 }}>
          <div className="cell" style={{ gap: 12 }}>
            <span className="ibtn" aria-hidden="true"><Tags size={17} /></span>
            <span className="cell__text">
              <b>Job categories / departments</b>
              <small>Active entries appear in the job create and edit category selector.</small>
            </span>
          </div>

          <form onSubmit={addCategory} style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <input
              className="input"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              placeholder="New job category or department"
              aria-label="New job category or department"
              maxLength={150}
              required
              style={{ flex: "1 1 260px" }}
            />
            <button type="submit" className="btn btn--primary" disabled={saving || !label.trim()}>
              <Plus size={15} /> Add category
            </button>
          </form>

          {error && <div role="alert" style={{ color: "var(--bad)", background: "var(--bad-soft)", borderRadius: 12, padding: "10px 14px" }}>{error}</div>}
          {loading && !items.length ? <p className="muted">Loading categories...</p> : items.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>No categories configured yet. Add one above.</p>
          ) : (
            <div style={{ display: "grid", gap: 8 }}>
              {items.map((item) => (
                <div key={item.id} style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8, padding: 10, border: "1px solid var(--line)", borderRadius: 12, opacity: item.is_active ? 1 : .62 }}>
                  <input
                    className="input"
                    value={renames[item.id] ?? item.label}
                    onChange={(event) => setRenames((current) => ({ ...current, [item.id]: event.target.value }))}
                    aria-label={`Category name for ${item.label}`}
                    maxLength={150}
                    style={{ flex: "1 1 220px" }}
                  />
                  <span className={`pill ${item.is_active ? "pill--good" : "pill--plain"}`}>{item.is_active ? "Active" : "Inactive"}</span>
                  <button type="button" className="btn btn--sm" onClick={() => void saveCategory(item)} disabled={saving || !(renames[item.id] || "").trim()}>
                    <Save size={14} /> Save name
                  </button>
                  <button type="button" className={item.is_active ? "btn btn--sm" : "btn btn--sm btn--primary"} onClick={() => void toggleCategory(item)} disabled={saving}>
                    {item.is_active ? "Deactivate" : <><Check size={14} /> Activate</>}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
