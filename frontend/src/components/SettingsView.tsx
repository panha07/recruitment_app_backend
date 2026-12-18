"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Pencil, Plus, RotateCcw, Tags, Trash2, X } from "lucide-react";
import {
  createMasterData,
  DeletedMasterDataItem,
  fetchDeletedMasterData,
  fetchMasterData,
  MasterDataItem,
  restoreMasterData,
  softDeleteMasterData,
  updateMasterData,
} from "@/lib/api";
import {
  BulkActionBar,
  EmptyState,
  FilterTabs,
  FilterToolbar,
  PageHeader,
  SelectCheckbox,
  useSelection,
} from "./AdminListControls";
import { AdminPagination, usePagination } from "./AdminPagination";
import { ConfirmModal, ConfirmTone } from "./ConfirmModal";
import { DataTable, DataTableColumn } from "./DataTable";
import { TelegramTopicsPanel } from "./TelegramTopicsPanel";
import { UsersRolesPanel, UsersRolesPanelHandle } from "./UsersRolesPanel";

const CATEGORY_GROUP = "job_department";

type SettingsSection = "categories" | "telegram" | "users" | "roles";
type CategoryTab = "all" | "active" | "inactive" | "deleted";

interface PendingConfirmAction {
  title: string;
  description: string;
  confirmLabel: string;
  tone: ConfirmTone;
  icon: "alert" | "restore" | "check";
  run: () => Promise<void>;
}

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
  const [section, setSection] = useState<SettingsSection>("categories");
  const [items, setItems] = useState<MasterDataItem[]>([]);
  const [deletedItems, setDeletedItems] = useState<DeletedMasterDataItem[]>([]);
  const [tab, setTab] = useState<CategoryTab>("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<MasterDataItem | null>(null);
  const [labelInput, setLabelInput] = useState("");
  const [isActiveInput, setIsActiveInput] = useState(true);
  const [autoCreateTopicInput, setAutoCreateTopicInput] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  const [confirmAction, setConfirmAction] = useState<PendingConfirmAction | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const usersRolesRef = useRef<UsersRolesPanelHandle | null>(null);
  const [rbacCounts, setRbacCounts] = useState<{ users: number; roles: number } | null>(null);

  const loadCategories = useCallback(async () => {
    if (!isLiveConnected) return;
    setLoading(true);
    setError(null);
    try {
      const [activeRes, deletedRes] = await Promise.all([
        fetchMasterData(CATEGORY_GROUP),
        fetchDeletedMasterData(CATEGORY_GROUP).catch(() => ({ items: [] })),
      ]);
      const sorted = [...(activeRes.items || [])].sort((a, b) =>
        a.label.localeCompare(b.label)
      );
      setItems(sorted);
      setDeletedItems(deletedRes.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load job categories");
    } finally {
      setLoading(false);
    }
  }, [isLiveConnected]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadCategories();
    });
    return () => {
      active = false;
    };
  }, [loadCategories]);

  const activeCount = useMemo(() => items.filter((item) => item.is_active).length, [items]);
  const inactiveCount = items.length - activeCount;

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (tab === "active" && !item.is_active) return false;
      if (tab === "inactive" && item.is_active) return false;
      if (!q) return true;
      return item.label.toLowerCase().includes(q) || item.code.toLowerCase().includes(q);
    });
  }, [items, search, tab]);

  const filteredDeleted = useMemo(() => {
    const q = search.trim().toLowerCase();
    return deletedItems.filter((item) => {
      if (!q) return true;
      return item.label.toLowerCase().includes(q) || item.code.toLowerCase().includes(q);
    });
  }, [deletedItems, search]);

  const resetKey = `${tab}|${search}`;
  const categorySelection = useSelection(filteredItems, (item) => item.id, resetKey);
  const deletedSelection = useSelection(filteredDeleted, (item) => item.id, resetKey);
  const categoryPagination = usePagination(filteredItems, { resetKey });
  const deletedPagination = usePagination(filteredDeleted, { resetKey });
  const activePagination = tab === "deleted" ? deletedPagination : categoryPagination;

  const openCreateDrawer = () => {
    setEditing(null);
    setLabelInput("");
    setIsActiveInput(true);
    setAutoCreateTopicInput(true);
    setFormError(null);
    setDrawerOpen(true);
  };

  const openEditDrawer = (item: MasterDataItem) => {
    setEditing(item);
    setLabelInput(item.label);
    setIsActiveInput(item.is_active);
    setAutoCreateTopicInput(true);
    setFormError(null);
    setDrawerOpen(true);
  };

  const handleSaveCategory = async (event: React.FormEvent) => {
    event.preventDefault();
    const nextLabel = labelInput.trim();
    if (!nextLabel) {
      setFormError("Category name is required.");
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      if (editing) {
        const updated = await updateMasterData(editing.id, {
          label: nextLabel,
          is_active: isActiveInput,
          auto_create_telegram_topic: autoCreateTopicInput,
        });
        setItems((current) =>
          current
            .map((value) => (value.id === updated.id ? updated : value))
            .sort((a, b) => a.label.localeCompare(b.label))
        );
        if (updated.telegram_topic?.status === "created") {
          onShowToast(
            `Updated ${updated.label} & created Telegram topic (Thread #${updated.telegram_topic.channel?.topic_thread_id ?? ""})`
          );
        } else {
          onShowToast(`Updated ${updated.label}`);
        }
      } else {
        const code = categoryCode(nextLabel);
        if (!code) {
          setFormError("Include letters or numbers so a category code can be generated.");
          return;
        }
        const created = await createMasterData({
          category: CATEGORY_GROUP,
          code,
          label: nextLabel,
          is_active: isActiveInput,
          auto_create_telegram_topic: autoCreateTopicInput,
        });
        setItems((current) =>
          [...current, created].sort((a, b) => a.label.localeCompare(b.label))
        );
        if (created.telegram_topic?.status === "created") {
          onShowToast(
            `Added ${created.label} & created Telegram topic (Thread #${created.telegram_topic.channel?.topic_thread_id ?? ""})`
          );
        } else if (created.telegram_topic?.status === "failed") {
          onShowToast(
            `Added ${created.label} (Telegram topic failed: ${created.telegram_topic.error || "check bot admin permissions"})`
          );
        } else {
          onShowToast(`Added ${created.label}`);
        }
      }
      setDrawerOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save category");
    } finally {
      setSaving(false);
    }
  };

  const toggleCategory = async (item: MasterDataItem) => {
    setSaving(true);
    setError(null);
    try {
      const updated = await updateMasterData(item.id, { is_active: !item.is_active });
      setItems((current) =>
        current.map((value) => (value.id === updated.id ? updated : value))
      );
      onShowToast(`${updated.label} ${updated.is_active ? "activated" : "deactivated"}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update category");
    } finally {
      setSaving(false);
    }
  };

  const bulkSetStatus = async (targets: MasterDataItem[], isActive: boolean) => {
    if (!targets.length) return;
    setSaving(true);
    setError(null);
    try {
      const updatedList = await Promise.all(
        targets.map((item) => updateMasterData(item.id, { is_active: isActive }))
      );
      const byId = new Map(updatedList.map((u) => [u.id, u]));
      setItems((current) => current.map((value) => byId.get(value.id) ?? value));
      categorySelection.clear();
      onShowToast(
        `${targets.length} ${targets.length === 1 ? "category" : "categories"} ${
          isActive ? "activated" : "deactivated"
        }`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update categories");
    } finally {
      setSaving(false);
    }
  };

  const runDeleteCategories = async (targets: MasterDataItem[]) => {
    if (!targets.length) return;
    setError(null);
    try {
      await Promise.all(targets.map((item) => softDeleteMasterData(item.id)));
      categorySelection.clear();
      await loadCategories();
      onShowToast(
        `Moved ${targets.length} ${targets.length === 1 ? "category" : "categories"} to deleted archive`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete categories");
    }
  };

  const runRestoreCategories = async (targets: DeletedMasterDataItem[]) => {
    if (!targets.length) return;
    setError(null);
    try {
      await Promise.all(targets.map((item) => restoreMasterData(item.id)));
      deletedSelection.clear();
      await loadCategories();
      onShowToast(
        `Restored ${targets.length} ${targets.length === 1 ? "category" : "categories"}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not restore categories");
    }
  };

  const selectedInactive = categorySelection.selectedItems.filter((item) => !item.is_active);
  const selectedActive = categorySelection.selectedItems.filter((item) => item.is_active);

  const categoryColumns: DataTableColumn<MasterDataItem>[] = [
    {
      key: "category",
      header: filteredItems.length > 0 ? (
        <span className="dt-select-head">
          <SelectCheckbox
            checked={categorySelection.allSelected}
            indeterminate={categorySelection.isPartial}
            onChange={categorySelection.toggleAll}
            ariaLabel="Select all filtered job categories"
          />
          <span>Category / Department</span>
        </span>
      ) : "Category / Department",
      className: "td-main",
      render: (item) => (
        <div className="cell" style={{ gap: 10 }}>
          <SelectCheckbox
            checked={categorySelection.isSelected(item.id)}
            onChange={() => categorySelection.toggleItem(item.id)}
            ariaLabel={`Select ${item.label}`}
          />
          <span className="ibtn" aria-hidden="true">
            <Tags size={15} />
          </span>
          <span className="cell__text" style={{ gap: 2 }}>
            <b>{item.label}</b>
            <small>{item.code}</small>
          </span>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (item) => (
        <span className={`pill ${item.is_active ? "pill--good" : "pill--plain"}`}>
          {item.is_active ? "Active" : "Inactive"}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      className: "td-actions",
      render: (item) => (
        <div style={{ display: "inline-flex", gap: 6, alignItems: "center", justifyContent: "flex-end", flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn--sm"
            onClick={() => openEditDrawer(item)}
            disabled={saving}
          >
            <Pencil size={13} /> Edit
          </button>
          <button
            type="button"
            className={item.is_active ? "btn btn--sm" : "btn btn--sm btn--lime"}
            onClick={() => void toggleCategory(item)}
            disabled={saving}
          >
            {item.is_active ? "Deactivate" : <><Check size={13} /> Activate</>}
          </button>
          <button
            type="button"
            className="ibtn"
            disabled={saving}
            onClick={() =>
              setConfirmAction({
                title: `Delete "${item.label}"?`,
                description:
                  "This moves the category to the Deleted archive tab. Existing jobs keep their label, and you can restore it anytime.",
                confirmLabel: "Yes, Delete",
                tone: "danger",
                icon: "alert",
                run: () => runDeleteCategories([item]),
              })
            }
            aria-label={`Delete ${item.label}`}
            title="Move to deleted"
          >
            <Trash2 size={15} />
          </button>
        </div>
      ),
    },
  ];

  const deletedColumns: DataTableColumn<DeletedMasterDataItem>[] = [
    {
      key: "category",
      header: filteredDeleted.length > 0 ? (
        <span className="dt-select-head">
          <SelectCheckbox
            checked={deletedSelection.allSelected}
            indeterminate={deletedSelection.isPartial}
            onChange={deletedSelection.toggleAll}
            ariaLabel="Select all deleted categories"
          />
          <span>Category / Department</span>
        </span>
      ) : "Category / Department",
      className: "td-main",
      render: (item) => (
        <div className="cell" style={{ gap: 10 }}>
          <SelectCheckbox
            checked={deletedSelection.isSelected(item.id)}
            onChange={() => deletedSelection.toggleItem(item.id)}
            ariaLabel={`Select ${item.label}`}
          />
          <span className="ibtn" aria-hidden="true">
            <Tags size={15} />
          </span>
          <span className="cell__text" style={{ gap: 2 }}>
            <b>{item.label}</b>
            <small>{item.code}</small>
          </span>
        </div>
      ),
    },
    {
      key: "deleted_at",
      header: "Deleted At",
      className: "muted",
      dataLabel: "Deleted",
      render: (item) => (item.deleted_at ? new Date(item.deleted_at).toLocaleString() : "—"),
    },
    {
      key: "restore",
      header: "Restore",
      align: "right",
      className: "td-actions",
      render: (item) => (
        <button
          type="button"
          className="btn btn--lime btn--sm"
          onClick={() =>
            setConfirmAction({
              title: `Restore "${item.label}"?`,
              description: "This returns the category back to your Job Categories & Departments list.",
              confirmLabel: "Yes, Restore",
              tone: "lime",
              icon: "restore",
              run: () => runRestoreCategories([item]),
            })
          }
        >
          <RotateCcw size={13} strokeWidth={1.8} /> Restore
        </button>
      ),
    },
  ];

  return (
    <div className="admin-list-page">
      <PageHeader
        title={
          section === "telegram"
            ? "Telegram CV Routing"
            : section === "users"
              ? "Users & Staff Accounts"
              : section === "roles"
                ? "Roles & Permissions"
                : "Job Categories & Departments"
        }
        subtitle={
          section === "telegram"
            ? "Automatically dispatch candidate CVs to matching Telegram forum topics by job category."
            : section === "users"
              ? "Create staff accounts, assign RBAC roles, and organize team or branch access scopes."
              : section === "roles"
                ? "Configure module permissions and record-level scopes per role with instant enforcement."
                : "Active categories appear in job create and edit forms across the workspace."
        }
        meta={
          section === "categories" && isLiveConnected && items.length > 0
            ? [
                `${items.length} ${items.length === 1 ? "category" : "categories"}`,
                `${activeCount} active`,
                ...(inactiveCount > 0 ? [`${inactiveCount} inactive`] : []),
              ]
            : undefined
        }
        onRefresh={
          !isLiveConnected
            ? undefined
            : section === "categories"
              ? () => void loadCategories()
              : section === "users" || section === "roles"
                ? () => usersRolesRef.current?.refresh()
                : undefined
        }
        refreshing={loading}
        refreshDisabled={loading}
        refreshLabel={
          section === "users"
            ? "Reload users"
            : section === "roles"
              ? "Reload roles"
              : "Reload categories"
        }
        actions={
          !isLiveConnected ? (
            <button type="button" className="btn btn--primary" onClick={onOpenAuth}>
              Connect API
            </button>
          ) : section === "categories" ? (
            <button type="button" className="btn btn--primary" onClick={openCreateDrawer}>
              <Plus size={15} /> Add category
            </button>
          ) : section === "users" ? (
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => usersRolesRef.current?.openCreate()}
            >
              <Plus size={15} /> Add user
            </button>
          ) : section === "roles" ? (
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => usersRolesRef.current?.openCreate()}
            >
              <Plus size={15} /> Add role
            </button>
          ) : undefined
        }
      />

      <FilterTabs<SettingsSection>
        tone="lime"
        ariaLabel="Settings sections"
        value={section}
        onChange={setSection}
        tabs={[
          { value: "categories", label: "Job Categories", count: items.length },
          { value: "telegram", label: "Telegram Topics & CV Routing" },
          { value: "users", label: "Users & Staff", count: rbacCounts?.users },
          { value: "roles", label: "Roles & Permissions", count: rbacCounts?.roles },
        ]}
      />

      {section === "telegram" ? (
        <TelegramTopicsPanel
          isLiveConnected={isLiveConnected}
          categories={items}
          onOpenAuth={onOpenAuth}
          onShowToast={onShowToast}
        />
      ) : section === "users" || section === "roles" ? (
        <UsersRolesPanel
          ref={usersRolesRef}
          mode={section}
          isLiveConnected={isLiveConnected}
          onOpenAuth={onOpenAuth}
          onShowToast={onShowToast}
          onCountsChange={setRbacCounts}
        />
      ) : !isLiveConnected ? (
        <EmptyState
          icon={<Tags size={20} strokeWidth={1.8} />}
          title="Connect to manage job categories"
          description="Sign in to add, rename, activate, deactivate, or restore department options in your workspace."
          actions={
            <button type="button" className="btn btn--primary" onClick={onOpenAuth}>
              Sign in
            </button>
          }
        />
      ) : (
        <>
          <FilterTabs<CategoryTab>
            tone="dark"
            ariaLabel="Category status filter"
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "all", label: "All categories", count: items.length },
              { value: "active", label: "Active", count: activeCount },
              { value: "inactive", label: "Inactive", count: inactiveCount },
              { value: "deleted", label: "Deleted", count: deletedItems.length },
            ]}
          />

          <FilterToolbar
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search category name or code..."
            searchLabel="Search job categories and departments"
            pagination={activePagination}
          />

          <BulkActionBar
            selectedCount={tab === "deleted" ? deletedSelection.selectedCount : categorySelection.selectedCount}
            itemLabel={
              tab === "deleted"
                ? deletedSelection.selectedCount === 1
                  ? "deleted category"
                  : "deleted categories"
                : categorySelection.selectedCount === 1
                  ? "category"
                  : "categories"
            }
            onClear={tab === "deleted" ? deletedSelection.clear : categorySelection.clear}
            actions={
              tab === "deleted" ? (
                <button
                  type="button"
                  className="btn btn--lime btn--sm"
                  onClick={() =>
                    setConfirmAction({
                      title: `Restore ${deletedSelection.selectedCount} ${
                        deletedSelection.selectedCount === 1 ? "category" : "categories"
                      }?`,
                      description: "Selected categories will return from the deleted archive.",
                      confirmLabel: `Restore (${deletedSelection.selectedCount})`,
                      tone: "lime",
                      icon: "restore",
                      run: () => runRestoreCategories(deletedSelection.selectedItems),
                    })
                  }
                >
                  <RotateCcw size={13} strokeWidth={1.8} /> Restore ({deletedSelection.selectedCount})
                </button>
              ) : (
                <>
                  {selectedInactive.length > 0 && (
                    <button
                      type="button"
                      className="btn btn--lime btn--sm"
                      disabled={saving}
                      onClick={() => void bulkSetStatus(selectedInactive, true)}
                    >
                      <Check size={13} /> Activate ({selectedInactive.length})
                    </button>
                  )}
                  {selectedActive.length > 0 && (
                    <button
                      type="button"
                      className="btn btn--sm"
                      disabled={saving}
                      onClick={() => void bulkSetStatus(selectedActive, false)}
                    >
                      Deactivate ({selectedActive.length})
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn--danger btn--sm"
                    disabled={saving}
                    onClick={() =>
                      setConfirmAction({
                        title: `Delete ${categorySelection.selectedCount} ${
                          categorySelection.selectedCount === 1 ? "category" : "categories"
                        }?`,
                        description: "Selected categories will move to the Deleted archive tab.",
                        confirmLabel: `Delete (${categorySelection.selectedCount})`,
                        tone: "danger",
                        icon: "alert",
                        run: () => runDeleteCategories(categorySelection.selectedItems),
                      })
                    }
                  >
                    <Trash2 size={13} strokeWidth={1.8} /> Delete ({categorySelection.selectedCount})
                  </button>
                </>
              )
            }
          />

          {error && (
            <div
              role="alert"
              style={{
                color: "var(--bad)",
                background: "var(--bad-soft)",
                borderRadius: 12,
                padding: "10px 14px",
              }}
            >
              {error}
            </div>
          )}

          <div className="table-wrap">
            {loading && items.length === 0 && tab !== "deleted" ? (
              <EmptyState
                variant="table"
                loading
                icon={<Tags size={20} strokeWidth={1.8} />}
                title="Loading categories…"
                description="Syncing department options from your workspace."
              />
            ) : tab === "deleted" ? (
              <DataTable
                columns={deletedColumns}
                rows={deletedPagination.pagedItems}
                rowKey={(item) => item.id}
                rowClassName={(item) => (deletedSelection.isSelected(item.id) ? "is-selected" : undefined)}
                emptyMessage={
                  <EmptyState
                    variant="table"
                    icon={<Trash2 size={20} strokeWidth={1.8} />}
                    title={search ? "No deleted categories match this search" : "Deleted archive is empty"}
                    description={
                      search
                        ? "Try clearing your search or switch back to active categories."
                        : "Soft-deleted job categories appear here so you can restore them anytime."
                    }
                    actions={
                      <button
                        type="button"
                        className="btn"
                        onClick={() => {
                          setSearch("");
                          setTab("all");
                        }}
                      >
                        View all categories
                      </button>
                    }
                  />
                }
              />
            ) : (
              <DataTable
                columns={categoryColumns}
                rows={categoryPagination.pagedItems}
                rowKey={(item) => item.id}
                rowClassName={(item) => (categorySelection.isSelected(item.id) ? "is-selected" : undefined)}
                emptyMessage={
                  <EmptyState
                    variant="table"
                    icon={<Tags size={20} strokeWidth={1.8} />}
                    title={
                      search || tab !== "all"
                        ? "No categories match these filters"
                        : "No job categories configured yet"
                    }
                    description="Add a category or clear active filters to see existing job departments."
                    actions={
                      <>
                        {(search || tab !== "all") && (
                          <button
                            type="button"
                            className="btn"
                            onClick={() => {
                              setSearch("");
                              setTab("all");
                            }}
                          >
                            Reset filters
                          </button>
                        )}
                        <button type="button" className="btn btn--primary" onClick={openCreateDrawer}>
                          <Plus size={15} /> Add category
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
            itemLabel={tab === "deleted" ? "deleted categories" : "categories"}
          />
        </>
      )}

      {drawerOpen && (
        <div
          className="layer"
          role="dialog"
          aria-modal="true"
          aria-label={editing ? "Edit job category" : "Add job category"}
        >
          <div className="scrim" onClick={() => !saving && setDrawerOpen(false)} />
          <aside className="drawer">
            <div className="drawer__head">
              <div>
                <h2>{editing ? "Edit Category" : "Add Job Category"}</h2>
                <p>Active categories appear in job creation and filtering dropdowns.</p>
              </div>
              <button
                type="button"
                className="ibtn ibtn--line"
                onClick={() => !saving && setDrawerOpen(false)}
                aria-label="Close category drawer"
              >
                <X size={16} />
              </button>
            </div>

            <form className="drawer__body" onSubmit={handleSaveCategory}>
              <section className="card" style={{ padding: 16, display: "grid", gap: 14 }}>
                <label className="field">
                  <span>Category / Department Name *</span>
                  <input
                    className="input"
                    required
                    autoFocus
                    maxLength={150}
                    value={labelInput}
                    onChange={(event) => setLabelInput(event.target.value)}
                    placeholder="e.g. Tech & Engineering, Finance & Accounting"
                  />
                </label>

                <div className="field">
                  <span>Code</span>
                  <input
                    className="input"
                    readOnly
                    value={editing ? editing.code : categoryCode(labelInput) || "AUTO_GENERATED"}
                    aria-label="Category code"
                    style={{ opacity: 0.72 }}
                  />
                </div>

                <label
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 10,
                    fontSize: "var(--fs-sm)",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  <SelectCheckbox
                    checked={isActiveInput}
                    onChange={() => setIsActiveInput((current) => !current)}
                    ariaLabel="Active category"
                  />
                  <span>Active (available in job forms)</span>
                </label>

                <label
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 10,
                    fontSize: "var(--fs-sm)",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  <SelectCheckbox
                    checked={autoCreateTopicInput}
                    onChange={() => setAutoCreateTopicInput((current) => !current)}
                    ariaLabel="Auto-create Telegram topic"
                  />
                  <span>Auto-create Telegram topic in CV group</span>
                </label>
              </section>

              {formError && (
                <div role="alert" style={{ color: "var(--bad)", background: "var(--bad-soft)", borderRadius: 12, padding: "10px 14px" }}>
                  {formError}
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setDrawerOpen(false)}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn--primary"
                  disabled={saving || !labelInput.trim()}
                >
                  {saving ? "Saving…" : editing ? "Save Changes" : "Add Category"}
                </button>
              </div>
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
