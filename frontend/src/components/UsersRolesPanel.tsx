"use client";

import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useState,
} from "react";
import {
  Check,
  Edit3,
  KeyRound,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Shield,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X,
} from "lucide-react";
import {
  AdminUserCreatePayload,
  AdminUserItem,
  AdminUserUpdatePayload,
  BranchItem,
  createRole,
  createUser,
  DeletedAdminUserItem,
  deleteRole,
  DepartmentItem,
  fetchAdminDepartments,
  fetchBranches,
  fetchDeletedUsers,
  fetchRoles,
  fetchTeams,
  fetchUsers,
  getStoredUser,
  restoreUser,
  RoleItem,
  RolePermissionEntry,
  softDeleteUser,
  TeamItem,
  updateRole,
  updateRolePermissions,
  updateUser,
} from "@/lib/api";
import {
  BulkActionBar,
  EmptyState,
  FilterTabs,
  FilterToolbar,
  SelectCheckbox,
  useSelection,
} from "./AdminListControls";
import { AdminPagination, usePagination } from "./AdminPagination";
import { ConfirmModal, ConfirmTone } from "./ConfirmModal";
import { DataTable, DataTableColumn } from "./DataTable";
import { SearchableSelect } from "./SearchableSelect";

const RESOURCE_CATALOG: Array<{
  resource: string;
  label: string;
  hint: string;
}> = [
  { resource: "settings", label: "Settings & RBAC", hint: "Roles, permissions, master data & organization config" },
  { resource: "staff", label: "Users & Staff", hint: "Manage staff accounts, teams & branch assignments" },
  { resource: "leads", label: "Leads", hint: "Track sales leads and qualification pipeline" },
  { resource: "clients", label: "Clients", hint: "Manage hiring client organizations and contacts" },
  { resource: "agreements", label: "Agreements", hint: "Create, review, and approve client service agreements" },
  { resource: "jobs", label: "Jobs & Vacancies", hint: "Create, edit, approve, publish & archive job postings" },
  { resource: "candidates", label: "Candidates", hint: "Talent pool profiles, CVs & candidate documents" },
  { resource: "applications", label: "ATS Applications", hint: "Move applications across recruiting stages" },
  { resource: "interviews", label: "Interviews", hint: "Schedule interviews and collect interviewer feedback" },
  { resource: "offers", label: "Job Offers", hint: "Draft, approve, and track candidate job offers" },
  { resource: "placements", label: "Placements", hint: "Confirm hires, start dates & replacement guarantees" },
  { resource: "invoices", label: "Invoices", hint: "Issue client invoices and monitor billing status" },
  { resource: "payments", label: "Payments", hint: "Record partial or full invoice settlements" },
  { resource: "commissions", label: "Commissions", hint: "Calculate, approve & track recruiter payouts" },
  { resource: "reports", label: "Reports & Analytics", hint: "Access KPI dashboards, funnels & exports" },
];

const ACTION_OPTIONS = [
  { value: "", label: "No access", sub: "Hidden & blocked" },
  { value: "view", label: "View", sub: "Read-only access" },
  { value: "limited", label: "Limited", sub: "Restricted view & notes" },
  { value: "create", label: "Create", sub: "View & create drafts" },
  { value: "approve", label: "Approve", sub: "View, review & approve" },
  { value: "manage", label: "Manage", sub: "Create, update & workflow" },
  { value: "full", label: "Full", sub: "Complete admin control" },
];

const SCOPE_OPTIONS = [
  { value: "own", label: "Own", sub: "Created or owned only" },
  { value: "assigned", label: "Assigned", sub: "Assigned records" },
  { value: "team", label: "Team", sub: "Same team records" },
  { value: "branch", label: "Branch", sub: "Same branch records" },
  { value: "all", label: "All", sub: "Organization-wide" },
];

const ACTION_WEIGHT: Record<string, number> = {
  view: 1,
  limited: 2,
  create: 3,
  approve: 4,
  manage: 5,
  full: 6,
};

type UserTab = "all" | "active" | "inactive" | "deleted";

interface PendingConfirm {
  title: string;
  description: string;
  confirmLabel: string;
  tone: ConfirmTone;
  icon: "alert" | "restore" | "check";
  run: () => Promise<void>;
}

function formatRoleTitle(name: string | null | undefined): string {
  if (!name) return "Unassigned";
  return name
    .split("_")
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ""))
    .join(" ");
}

function toPermissionMap(entries: RolePermissionEntry[] | undefined): Record<string, { action: string; scope: string }> {
  const map: Record<string, { action: string; scope: string }> = {};
  for (const entry of entries || []) {
    const prev = map[entry.resource];
    if (!prev || (ACTION_WEIGHT[entry.action] ?? 0) >= (ACTION_WEIGHT[prev.action] ?? 0)) {
      map[entry.resource] = { action: entry.action, scope: entry.scope };
    }
  }
  return map;
}

function serializePermissionMap(map: Record<string, { action: string; scope: string }>): RolePermissionEntry[] {
  return Object.entries(map)
    .filter(([, cfg]) => Boolean(cfg.action))
    .map(([resource, cfg]) => ({
      resource,
      action: cfg.action,
      scope: cfg.scope || "own",
    }))
    .sort((a, b) => a.resource.localeCompare(b.resource));
}

export interface UsersRolesPanelHandle {
  refresh: () => void;
  openCreate: () => void;
}

export const UsersRolesPanel = forwardRef<
  UsersRolesPanelHandle,
  {
    mode: "users" | "roles";
    isLiveConnected: boolean;
    onOpenAuth: () => void;
    onShowToast: (message: string) => void;
    onCountsChange?: (counts: { users: number; roles: number }) => void;
  }
>(function UsersRolesPanel(
  {
    mode,
    isLiveConnected,
    onOpenAuth,
    onShowToast,
    onCountsChange,
  },
  ref
) {
  const currentUser = getStoredUser();

  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [deletedUsers, setDeletedUsers] = useState<DeletedAdminUserItem[]>([]);
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [teams, setTeams] = useState<TeamItem[]>([]);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Users filters
  const [userTab, setUserTab] = useState<UserTab>("all");
  const [userSearch, setUserSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");

  // User Create / Edit Drawer
  const [userDrawerOpen, setUserDrawerOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AdminUserItem | null>(null);
  const [userFormError, setUserFormError] = useState<string | null>(null);
  const [userForm, setUserForm] = useState({
    full_name: "",
    email: "",
    password: "",
    role_id: "",
    branch_id: "",
    department_id: "",
    team_id: "",
    portal_type: "staff" as "staff" | "client" | "candidate",
    is_active: true,
  });

  // Role Selection & Permission Matrix
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(null);
  const [resourceFilter, setResourceFilter] = useState("");
  const [editedMatrixState, setEditedMatrixState] = useState<{
    roleId: number;
    entries: Record<string, { action: string; scope: string }>;
  } | null>(null);

  // Role Create / Edit Drawer
  const [roleDrawerOpen, setRoleDrawerOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<RoleItem | null>(null);
  const [roleFormError, setRoleFormError] = useState<string | null>(null);
  const [roleForm, setRoleForm] = useState({
    name: "",
    description: "",
    templateRoleId: "",
  });

  const [confirmAction, setConfirmAction] = useState<PendingConfirm | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const loadAll = useCallback(async () => {
    if (!isLiveConnected) return;
    setLoading(true);
    setError(null);
    try {
      const [usersRes, deletedRes, rolesRes, branchesRes, deptsRes, teamsRes] = await Promise.all([
        fetchUsers(),
        fetchDeletedUsers().catch(() => ({ items: [] })),
        fetchRoles(),
        fetchBranches().catch(() => ({ items: [] })),
        fetchAdminDepartments().catch(() => ({ items: [] })),
        fetchTeams().catch(() => ({ items: [] })),
      ]);
      const nextUsers = usersRes.items || [];
      const nextRoles = rolesRes.items || [];
      setUsers(nextUsers);
      setDeletedUsers(deletedRes.items || []);
      setRoles(nextRoles);
      setBranches(branchesRes.items || []);
      setDepartments(deptsRes.items || []);
      setTeams(teamsRes.items || []);
      onCountsChange?.({ users: nextUsers.length, roles: nextRoles.length });
      setSelectedRoleId((prev) =>
        prev && nextRoles.some((r) => r.id === prev) ? prev : (nextRoles[0]?.id ?? null)
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load users and roles");
    } finally {
      setLoading(false);
    }
  }, [isLiveConnected, onCountsChange]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadAll();
    });
    return () => {
      active = false;
    };
  }, [loadAll]);

  const activeRole = useMemo(
    () => roles.find((r) => r.id === selectedRoleId) ?? roles[0] ?? null,
    [roles, selectedRoleId]
  );

  const savedMatrix = useMemo(
    () => toPermissionMap(activeRole?.permissions),
    [activeRole]
  );

  const draftMatrix = useMemo(
    () =>
      activeRole && editedMatrixState?.roleId === activeRole.id
        ? editedMatrixState.entries
        : savedMatrix,
    [activeRole, editedMatrixState, savedMatrix]
  );

  const updateDraftMatrix = useCallback(
    (
      updater:
        | Record<string, { action: string; scope: string }>
        | ((
            prev: Record<string, { action: string; scope: string }>
          ) => Record<string, { action: string; scope: string }>)
    ) => {
      if (!activeRole) return;
      setEditedMatrixState((prev) => {
        const base = prev && prev.roleId === activeRole.id ? prev.entries : savedMatrix;
        const nextEntries = typeof updater === "function" ? updater(base) : updater;
        return { roleId: activeRole.id, entries: nextEntries };
      });
    },
    [activeRole, savedMatrix]
  );

  const openCreateUser = useCallback(() => {
    const defaultRole =
      roles.find((r) => r.name === "recruiter") ??
      roles.find((r) => r.name !== "client_portal" && r.name !== "candidate_portal") ??
      roles[0];
    setEditingUser(null);
    setUserFormError(null);
    setUserForm({
      full_name: "",
      email: "",
      password: "",
      role_id: defaultRole ? String(defaultRole.id) : "",
      branch_id: branches[0] ? String(branches[0].id) : "",
      department_id: "",
      team_id: teams[0] ? String(teams[0].id) : "",
      portal_type: "staff",
      is_active: true,
    });
    setUserDrawerOpen(true);
  }, [branches, roles, teams]);

  const openCreateRole = useCallback(() => {
    setEditingRole(null);
    setRoleFormError(null);
    setRoleForm({
      name: "",
      description: "",
      templateRoleId: "",
    });
    setRoleDrawerOpen(true);
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      refresh: () => {
        void loadAll();
      },
      openCreate: () => {
        if (mode === "users") {
          openCreateUser();
        } else {
          openCreateRole();
        }
      },
    }),
    [loadAll, mode, openCreateRole, openCreateUser]
  );

  const openEditUser = (u: AdminUserItem) => {
    setEditingUser(u);
    setUserFormError(null);
    setUserForm({
      full_name: u.full_name,
      email: u.email,
      password: "",
      role_id: String(u.role_id),
      branch_id: u.branch_id ? String(u.branch_id) : "",
      department_id: u.department_id ? String(u.department_id) : "",
      team_id: u.team_id ? String(u.team_id) : "",
      portal_type: (u.portal_type as "staff" | "client" | "candidate") || "staff",
      is_active: u.is_active,
    });
    setUserDrawerOpen(true);
  };

  const openEditRole = (role: RoleItem) => {
    setEditingRole(role);
    setRoleFormError(null);
    setRoleForm({
      name: role.name,
      description: role.description || "",
      templateRoleId: "",
    });
    setRoleDrawerOpen(true);
  };

  const branchMap = useMemo(() => new Map(branches.map((b) => [b.id, b.name])), [branches]);
  const deptMap = useMemo(() => new Map(departments.map((d) => [d.id, d.name])), [departments]);
  const teamMap = useMemo(() => new Map(teams.map((t) => [t.id, t.name])), [teams]);
  const userCountByRole = useMemo(() => {
    const counts = new Map<number, number>();
    for (const u of users) {
      counts.set(u.role_id, (counts.get(u.role_id) ?? 0) + 1);
    }
    return counts;
  }, [users]);

  const activeUserCount = useMemo(() => users.filter((u) => u.is_active).length, [users]);
  const inactiveUserCount = users.length - activeUserCount;

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (userTab === "active" && !u.is_active) return false;
      if (userTab === "inactive" && u.is_active) return false;
      if (roleFilter !== "all" && String(u.role_id) !== roleFilter) return false;
      if (!q) return true;
      return (
        u.full_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.role || "").toLowerCase().includes(q)
      );
    });
  }, [roleFilter, userSearch, userTab, users]);

  const filteredDeletedUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return deletedUsers;
    return deletedUsers.filter(
      (u) =>
        (u.full_name || "").toLowerCase().includes(q) ||
        (u.email || "").toLowerCase().includes(q) ||
        (u.role || "").toLowerCase().includes(q)
    );
  }, [deletedUsers, userSearch]);

  const resetKey = `${userTab}|${userSearch}|${roleFilter}`;
  const userPagination = usePagination(filteredUsers, { resetKey });
  const deletedPagination = usePagination(filteredDeletedUsers, { resetKey });
  const activeUserPagination = userTab === "deleted" ? deletedPagination : userPagination;

  const userSelection = useSelection(filteredUsers, (u) => u.id, resetKey);
  const deletedSelection = useSelection(filteredDeletedUsers, (u) => u.id, resetKey);

  const selectedInactive = useMemo(
    () => userSelection.selectedItems.filter((u) => !u.is_active),
    [userSelection.selectedItems]
  );
  const selectedActive = useMemo(
    () => userSelection.selectedItems.filter((u) => u.is_active && u.id !== currentUser?.id),
    [currentUser?.id, userSelection.selectedItems]
  );
  const selectedDeletable = useMemo(
    () => userSelection.selectedItems.filter((u) => u.id !== currentUser?.id),
    [currentUser?.id, userSelection.selectedItems]
  );

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserFormError(null);

    if (!userForm.full_name.trim()) {
      setUserFormError("Full name is required.");
      return;
    }
    if (!editingUser && !userForm.email.trim()) {
      setUserFormError("Email address is required.");
      return;
    }
    if (!editingUser && !userForm.password.trim()) {
      setUserFormError("Initial password is required for new users.");
      return;
    }
    if (!userForm.role_id) {
      setUserFormError("Please select a role.");
      return;
    }

    setSaving(true);
    try {
      if (editingUser) {
        const payload: AdminUserUpdatePayload = {
          full_name: userForm.full_name.trim(),
          role_id: Number(userForm.role_id),
          branch_id: userForm.branch_id ? Number(userForm.branch_id) : null,
          department_id: userForm.department_id ? Number(userForm.department_id) : null,
          team_id: userForm.team_id ? Number(userForm.team_id) : null,
          is_active: userForm.is_active,
        };
        if (userForm.password.trim()) {
          payload.password = userForm.password;
        }
        await updateUser(editingUser.id, payload);
        onShowToast(`Updated ${payload.full_name}`);
      } else {
        const payload: AdminUserCreatePayload = {
          full_name: userForm.full_name.trim(),
          email: userForm.email.trim().toLowerCase(),
          password: userForm.password,
          role_id: Number(userForm.role_id),
          branch_id: userForm.branch_id ? Number(userForm.branch_id) : null,
          department_id: userForm.department_id ? Number(userForm.department_id) : null,
          team_id: userForm.team_id ? Number(userForm.team_id) : null,
          portal_type: userForm.portal_type,
          is_active: userForm.is_active,
        };
        await createUser(payload);
        onShowToast(`Created user ${payload.full_name}`);
      }
      setUserDrawerOpen(false);
      await loadAll();
    } catch (err) {
      setUserFormError(err instanceof Error ? err.message : "Failed to save user");
    } finally {
      setSaving(false);
    }
  };

  const toggleUserActive = async (target: AdminUserItem) => {
    setSaving(true);
    try {
      await updateUser(target.id, { is_active: !target.is_active });
      onShowToast(`${target.full_name} ${!target.is_active ? "activated" : "deactivated"}`);
      await loadAll();
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : "Failed to update user");
    } finally {
      setSaving(false);
    }
  };

  const bulkSetUsersActive = async (targets: AdminUserItem[], isActive: boolean) => {
    if (!targets.length) return;
    setSaving(true);
    try {
      const results = await Promise.allSettled(
        targets.map((u) => updateUser(u.id, { is_active: isActive }))
      );
      const ok = results.filter((r) => r.status === "fulfilled").length;
      const fail = results.length - ok;
      onShowToast(
        fail
          ? `${ok} updated, ${fail} could not be updated`
          : `${ok} ${ok === 1 ? "user" : "users"} ${isActive ? "activated" : "deactivated"}`
      );
      userSelection.clear();
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  const runDeleteUsers = async (targets: AdminUserItem[]) => {
    if (!targets.length) return;
    setSaving(true);
    try {
      const results = await Promise.allSettled(targets.map((u) => softDeleteUser(u.id)));
      const ok = results.filter((r) => r.status === "fulfilled").length;
      const fail = results.length - ok;
      onShowToast(
        fail
          ? `${ok} moved to deleted, ${fail} blocked`
          : `${ok} ${ok === 1 ? "user" : "users"} moved to deleted archive`
      );
      userSelection.clear();
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  const runRestoreUsers = async (targets: DeletedAdminUserItem[]) => {
    if (!targets.length) return;
    setSaving(true);
    try {
      const results = await Promise.allSettled(targets.map((u) => restoreUser(u.id)));
      const ok = results.filter((r) => r.status === "fulfilled").length;
      onShowToast(`${ok} ${ok === 1 ? "user" : "users"} restored`);
      deletedSelection.clear();
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  // --- Roles & Permission Matrix handlers ---
  const resourcesList = useMemo(() => {
    const known = new Map(RESOURCE_CATALOG.map((r) => [r.resource, r]));
    const extras: Array<{ resource: string; label: string; hint: string }> = [];
    for (const r of Object.keys(draftMatrix)) {
      if (!known.has(r)) {
        extras.push({
          resource: r,
          label: formatRoleTitle(r),
          hint: "Custom permission resource",
        });
      }
    }
    const all = [...RESOURCE_CATALOG, ...extras];
    const q = resourceFilter.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (item) =>
        item.resource.toLowerCase().includes(q) ||
        item.label.toLowerCase().includes(q) ||
        item.hint.toLowerCase().includes(q)
    );
  }, [draftMatrix, resourceFilter]);

  const isMatrixDirty = useMemo(() => {
    if (!activeRole) return false;
    const saved = JSON.stringify(serializePermissionMap(toPermissionMap(activeRole.permissions)));
    const draft = JSON.stringify(serializePermissionMap(draftMatrix));
    return saved !== draft;
  }, [activeRole, draftMatrix]);

  const executeSavePermissions = async () => {
    if (!activeRole) return;
    setSaving(true);
    try {
      const payload = serializePermissionMap(draftMatrix);
      await updateRolePermissions(activeRole.id, payload);
      setEditedMatrixState(null);
      onShowToast(`Saved ${payload.length} permissions for ${formatRoleTitle(activeRole.name)}`);
      await loadAll();
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : "Failed to save role permissions");
    } finally {
      setSaving(false);
    }
  };

  const handleSavePermissions = () => {
    if (!activeRole) return;
    const isEditingSelfRole =
      currentUser?.role === activeRole.name &&
      draftMatrix.settings?.action !== "full";

    if (isEditingSelfRole) {
      setConfirmAction({
        title: "Restrict your own role's settings access?",
        description:
          "Removing Full access to Settings on your current role will prevent you from editing RBAC permissions afterward.",
        confirmLabel: "Save Anyway",
        tone: "warn",
        icon: "alert",
        run: executeSavePermissions,
      });
      return;
    }
    void executeSavePermissions();
  };

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    setRoleFormError(null);
    if (!roleForm.name.trim()) {
      setRoleFormError("Role name is required.");
      return;
    }

    setSaving(true);
    try {
      if (editingRole) {
        await updateRole(editingRole.id, {
          ...(editingRole.is_system ? {} : { name: roleForm.name.trim() }),
          description: roleForm.description.trim(),
        });
        onShowToast(`Updated role ${formatRoleTitle(editingRole.is_system ? editingRole.name : roleForm.name)}`);
      } else {
        const template = roles.find((r) => String(r.id) === roleForm.templateRoleId);
        const created = await createRole({
          name: roleForm.name.trim(),
          description: roleForm.description.trim(),
          permissions: template?.permissions ? [...template.permissions] : [],
        });
        setSelectedRoleId(created.id);
        onShowToast(`Created role ${formatRoleTitle(created.name)}`);
      }
      setRoleDrawerOpen(false);
      await loadAll();
    } catch (err) {
      setRoleFormError(err instanceof Error ? err.message : "Failed to save role");
    } finally {
      setSaving(false);
    }
  };

  const userColumns: DataTableColumn<AdminUserItem>[] = [
    {
      key: "user",
      header:
        filteredUsers.length > 0 ? (
          <span className="dt-select-head">
            <SelectCheckbox
              checked={userSelection.allSelected}
              indeterminate={userSelection.isPartial}
              onChange={userSelection.toggleAll}
              ariaLabel="Select all users"
            />
            <span>User</span>
          </span>
        ) : (
          "User"
        ),
      className: "td-main",
      render: (u) => {
        const initials = u.full_name
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((w) => w[0].toUpperCase())
          .join("");
        const isSelf = currentUser?.id === u.id;
        return (
          <div className="cell" style={{ gap: 10 }}>
            <SelectCheckbox
              checked={userSelection.isSelected(u.id)}
              onChange={() => userSelection.toggleItem(u.id)}
              ariaLabel={`Select ${u.full_name}`}
            />
            <span
              className="av av--sm"
              style={{
                background: "var(--accent-2)",
                color: "var(--on-accent-2)",
                flexShrink: 0,
              }}
            >
              {initials || "U"}
            </span>
            <div className="cell__text">
              <div style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <b>{u.full_name}</b>
                {isSelf && (
                  <span className="tag" style={{ background: "var(--sky)", color: "var(--av-ink)" }}>
                    You
                  </span>
                )}
              </div>
              <small>{u.email}</small>
            </div>
          </div>
        );
      },
    },
    {
      key: "role",
      header: "Role",
      render: (u) => (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
          <span className="pill pill--info">
            <Shield size={11} strokeWidth={2.2} style={{ marginRight: 4 }} />
            {formatRoleTitle(u.role)}
          </span>
          {u.portal_type !== "staff" && <span className="tag">{u.portal_type}</span>}
        </div>
      ),
    },
    {
      key: "org",
      header: "Branch & Team",
      render: (u) => {
        const parts = [
          u.branch_id ? branchMap.get(u.branch_id) : null,
          u.department_id ? deptMap.get(u.department_id) : null,
          u.team_id ? teamMap.get(u.team_id) : null,
        ].filter(Boolean);
        return parts.length ? (
          <span style={{ fontSize: "var(--fs-sm)", color: "var(--ink-2)" }}>{parts.join(" · ")}</span>
        ) : (
          <span className="muted" style={{ fontSize: "var(--fs-sm)" }}>
            Organization-wide
          </span>
        );
      },
    },
    {
      key: "status",
      header: "Status",
      render: (u) => (
        <span className={`pill ${u.is_active ? "pill--good" : "pill--warn"}`}>
          {u.is_active ? "Active" : "Inactive"}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      className: "td-actions",
      render: (u) => {
        const isSelf = currentUser?.id === u.id;
        return (
          <div className="row-actions">
            <div className="row-actions__dock" role="group" aria-label={`Actions for ${u.full_name}`}>
              <button
                type="button"
                className={`row-act-btn${u.is_active ? " row-act-btn--warn" : ""}`}
                disabled={saving || isSelf}
                onClick={() => void toggleUserActive(u)}
                title={
                  isSelf
                    ? "Cannot deactivate your current account"
                    : u.is_active
                      ? "Deactivate user"
                      : "Activate user"
                }
                aria-label={u.is_active ? `Deactivate ${u.full_name}` : `Activate ${u.full_name}`}
              >
                {u.is_active ? <UserX size={14} strokeWidth={1.85} /> : <UserCheck size={14} strokeWidth={1.85} />}
              </button>
              <button
                type="button"
                className="row-act-btn"
                onClick={() => openEditUser(u)}
                title="Edit user & role"
                aria-label={`Edit ${u.full_name}`}
              >
                <Edit3 size={14} strokeWidth={1.85} />
              </button>
              <span className="row-actions__sep" aria-hidden="true" />
              <button
                type="button"
                className="row-act-btn row-act-btn--danger"
                disabled={saving || isSelf}
                onClick={() =>
                  setConfirmAction({
                    title: `Delete ${u.full_name}?`,
                    description:
                      "Move this account to the Deleted archive? You can restore access later from the Deleted tab.",
                    confirmLabel: "Yes, Delete",
                    tone: "danger",
                    icon: "alert",
                    run: () => runDeleteUsers([u]),
                  })
                }
                title={isSelf ? "Cannot delete your own active account" : "Move user to deleted archive"}
                aria-label={`Delete ${u.full_name}`}
              >
                <Trash2 size={14} strokeWidth={1.85} />
              </button>
            </div>
          </div>
        );
      },
    },
  ];

  const deletedUserColumns: DataTableColumn<DeletedAdminUserItem>[] = [
    {
      key: "user",
      header:
        filteredDeletedUsers.length > 0 ? (
          <span className="dt-select-head">
            <SelectCheckbox
              checked={deletedSelection.allSelected}
              indeterminate={deletedSelection.isPartial}
              onChange={deletedSelection.toggleAll}
              ariaLabel="Select all deleted users"
            />
            <span>User</span>
          </span>
        ) : (
          "User"
        ),
      className: "td-main",
      render: (item) => (
        <div className="cell" style={{ gap: 10 }}>
          <SelectCheckbox
            checked={deletedSelection.isSelected(item.id)}
            onChange={() => deletedSelection.toggleItem(item.id)}
            ariaLabel={`Select ${item.full_name || item.email || item.id}`}
          />
          <div className="cell__text">
            <b>{item.full_name || `User #${item.id}`}</b>
            <small>{item.email || "—"}</small>
          </div>
        </div>
      ),
    },
    {
      key: "role",
      header: "Role",
      render: (item) => <span className="tag">{formatRoleTitle(item.role)}</span>,
    },
    {
      key: "deleted_at",
      header: "Deleted At",
      className: "muted",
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
          className="row-act-primary row-act-primary--approve"
          onClick={() =>
            setConfirmAction({
              title: `Restore ${item.full_name || item.email}?`,
              description: "Restoring returns this account to the Users list (you can re-enable login via Edit).",
              confirmLabel: "Yes, Restore",
              tone: "lime",
              icon: "restore",
              run: () => runRestoreUsers([item]),
            })
          }
        >
          <RotateCcw size={13} strokeWidth={1.9} /> Restore
        </button>
      ),
    },
  ];

  if (!isLiveConnected) {
    return (
      <EmptyState
        icon={mode === "users" ? <Users size={20} strokeWidth={1.8} /> : <ShieldCheck size={20} strokeWidth={1.8} />}
        title={mode === "users" ? "Connect to manage users & staff" : "Connect to configure roles & permissions"}
        description="Sign in with an administrator or manager account to manage user roles, teams, and RBAC permission scopes."
        actions={
          <button type="button" className="btn btn--primary" onClick={onOpenAuth}>
            Sign in
          </button>
        }
      />
    );
  }

  return (
    <>
      {error && (
        <div
          className="card"
          role="alert"
          style={{
            borderColor: "var(--bad)",
            background: "var(--bad-soft)",
            color: "var(--bad)",
            fontWeight: 600,
          }}
        >
          {error}
        </div>
      )}

      {mode === "users" ? (
        <>
          <FilterTabs<UserTab>
            tone="dark"
            ariaLabel="User status filter"
            value={userTab}
            onChange={setUserTab}
            tabs={[
              { value: "all", label: "All users", count: users.length },
              { value: "active", label: "Active", count: activeUserCount },
              { value: "inactive", label: "Inactive", count: inactiveUserCount },
              { value: "deleted", label: "Deleted", count: deletedUsers.length },
            ]}
          />

          <FilterToolbar
            searchValue={userSearch}
            onSearchChange={setUserSearch}
            searchPlaceholder="Search name, email, or role..."
            searchLabel="Search users"
            filters={
              userTab !== "deleted" && roles.length > 0 ? (
                <SearchableSelect
                  autoWidth
                  pill
                  searchable={false}
                  ariaLabel="Filter users by role"
                  value={roleFilter}
                  onChange={setRoleFilter}
                  options={[
                    { value: "all", label: "All roles" },
                    ...roles.map((r) => ({
                      value: String(r.id),
                      label: formatRoleTitle(r.name),
                      badge: String(userCountByRole.get(r.id) ?? 0),
                    })),
                  ]}
                />
              ) : undefined
            }
            pagination={activeUserPagination}
          />

          <BulkActionBar
            selectedCount={userTab === "deleted" ? deletedSelection.selectedCount : userSelection.selectedCount}
            itemLabel={
              userTab === "deleted"
                ? deletedSelection.selectedCount === 1
                  ? "deleted user"
                  : "deleted users"
                : userSelection.selectedCount === 1
                  ? "user"
                  : "users"
            }
            onClear={userTab === "deleted" ? deletedSelection.clear : userSelection.clear}
            actions={
              userTab === "deleted" ? (
                <button
                  type="button"
                  className="btn btn--lime btn--sm"
                  onClick={() =>
                    setConfirmAction({
                      title: `Restore ${deletedSelection.selectedCount} ${
                        deletedSelection.selectedCount === 1 ? "user" : "users"
                      }?`,
                      description: "Selected accounts will be restored from the deleted archive.",
                      confirmLabel: `Restore (${deletedSelection.selectedCount})`,
                      tone: "lime",
                      icon: "restore",
                      run: () => runRestoreUsers(deletedSelection.selectedItems),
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
                      onClick={() => void bulkSetUsersActive(selectedInactive, true)}
                    >
                      <Check size={13} /> Activate ({selectedInactive.length})
                    </button>
                  )}
                  {selectedActive.length > 0 && (
                    <button
                      type="button"
                      className="btn btn--sm"
                      disabled={saving}
                      onClick={() => void bulkSetUsersActive(selectedActive, false)}
                    >
                      Deactivate ({selectedActive.length})
                    </button>
                  )}
                  {selectedDeletable.length > 0 && (
                    <button
                      type="button"
                      className="btn btn--danger btn--sm"
                      disabled={saving}
                      onClick={() =>
                        setConfirmAction({
                          title: `Delete ${selectedDeletable.length} ${
                            selectedDeletable.length === 1 ? "user" : "users"
                          }?`,
                          description: "Selected accounts will move to the Deleted archive tab.",
                          confirmLabel: `Delete (${selectedDeletable.length})`,
                          tone: "danger",
                          icon: "alert",
                          run: () => runDeleteUsers(selectedDeletable),
                        })
                      }
                    >
                      <Trash2 size={13} strokeWidth={1.8} /> Delete ({selectedDeletable.length})
                    </button>
                  )}
                </>
              )
            }
          />

          <div className="table-wrap">
            {userTab === "deleted" ? (
              <DataTable
                columns={deletedUserColumns}
                rows={deletedPagination.pagedItems}
                rowKey={(item) => item.id}
                rowClassName={(item) => (deletedSelection.isSelected(item.id) ? "is-selected" : undefined)}
                emptyMessage={
                  <EmptyState
                    variant="table"
                    icon={<Trash2 size={18} strokeWidth={1.8} />}
                    title="No deleted users"
                    description="Soft-deleted staff or portal accounts appear here and can be restored anytime."
                  />
                }
              />
            ) : (
              <DataTable
                columns={userColumns}
                rows={userPagination.pagedItems}
                rowKey={(u) => u.id}
                rowClassName={(u) => (userSelection.isSelected(u.id) ? "is-selected" : undefined)}
                emptyMessage={
                  <EmptyState
                    variant="table"
                    loading={loading && users.length === 0}
                    icon={<Users size={18} strokeWidth={1.8} />}
                    title={loading ? "Loading users..." : "No matching users"}
                    description="Adjust your filters or add a new staff member."
                    actions={
                      <button type="button" className="btn btn--primary" onClick={openCreateUser}>
                        <UserPlus size={14} /> Add user
                      </button>
                    }
                  />
                }
              />
            )}
          </div>

          <AdminPagination pagination={activeUserPagination} itemLabel="users" />
        </>
      ) : (
        <div className="rbac-grid">
          <aside className="card rbac-roles-panel" aria-label="Roles list">
            <div className="rbac-roles-panel__head">
              <div>
                <h2 style={{ fontSize: "var(--fs-lg)", fontWeight: 700 }}>Roles</h2>
                <small className="muted">{roles.length} configured</small>
              </div>
              <button type="button" className="btn btn--sm btn--primary" onClick={openCreateRole}>
                <Plus size={14} /> New role
              </button>
            </div>

            <div className="rbac-role-list" role="listbox" aria-label="Select a role to edit">
              {roles.map((role) => {
                const selected = activeRole?.id === role.id;
                const permCount = (role.permissions || []).length;
                const usersUsing = userCountByRole.get(role.id) ?? 0;
                return (
                  <button
                    key={role.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={`rbac-role-item${selected ? " is-active" : ""}`}
                    onClick={() => {
                      setSelectedRoleId(role.id);
                      setEditedMatrixState(null);
                    }}
                  >
                    <div className="rbac-role-item__top">
                      <b>{formatRoleTitle(role.name)}</b>
                      <span className={`tag${role.is_system ? "" : " rbac-custom-tag"}`}>
                        {role.is_system ? "System" : "Custom"}
                      </span>
                    </div>
                    <small className="muted">
                      {permCount} {permCount === 1 ? "rule" : "rules"} · {usersUsing}{" "}
                      {usersUsing === 1 ? "user" : "users"}
                    </small>
                  </button>
                );
              })}
            </div>
          </aside>

          <section className="card rbac-matrix-panel" aria-label="Role permissions editor">
            {activeRole ? (
              <>
                <div className="rbac-matrix-head">
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <h2 style={{ fontSize: "var(--fs-xl)", fontWeight: 700 }}>
                        {formatRoleTitle(activeRole.name)} Permissions
                      </h2>
                      <span className="tag">{activeRole.name}</span>
                      {isMatrixDirty && (
                        <span className="pill pill--warn">Unsaved changes</span>
                      )}
                    </div>
                    <p className="muted" style={{ fontSize: "var(--fs-sm)", marginTop: 4 }}>
                      {activeRole.description || "Choose the access action and record scope per module."}
                    </p>
                  </div>

                  <div className="row-actions">
                    <button
                      type="button"
                      className="btn btn--sm"
                      onClick={() => openEditRole(activeRole)}
                      title="Edit role details"
                    >
                      <Edit3 size={13} /> Edit role
                    </button>
                    {!activeRole.is_system && (
                      <button
                        type="button"
                        className="btn btn--sm btn--danger"
                        disabled={(userCountByRole.get(activeRole.id) ?? 0) > 0}
                        title={
                          (userCountByRole.get(activeRole.id) ?? 0) > 0
                            ? "Reassign users before deleting this custom role"
                            : "Delete custom role"
                        }
                        onClick={() =>
                          setConfirmAction({
                            title: `Delete role "${formatRoleTitle(activeRole.name)}"?`,
                            description: "This permanently removes the custom role and its permissions.",
                            confirmLabel: "Delete Role",
                            tone: "danger",
                            icon: "alert",
                            run: async () => {
                              await deleteRole(activeRole.id);
                              onShowToast(`Deleted role ${formatRoleTitle(activeRole.name)}`);
                              setSelectedRoleId(null);
                              await loadAll();
                            },
                          })
                        }
                      >
                        <Trash2 size={13} /> Delete
                      </button>
                    )}
                  </div>
                </div>

                <div className="rbac-matrix-toolbar">
                  <div className="search" style={{ minWidth: 220, flex: 1 }}>
                    <input
                      className="input"
                      style={{ height: 36 }}
                      value={resourceFilter}
                      onChange={(e) => setResourceFilter(e.target.value)}
                      placeholder="Filter modules (e.g. jobs, candidates, finance)..."
                      aria-label="Filter RBAC resources"
                    />
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="btn btn--sm"
                      onClick={() => {
                        const next: Record<string, { action: string; scope: string }> = {};
                        for (const item of RESOURCE_CATALOG) {
                          next[item.resource] = { action: "view", scope: "all" };
                        }
                        updateDraftMatrix(next);
                      }}
                    >
                      View All
                    </button>
                    <button
                      type="button"
                      className="btn btn--sm"
                      onClick={() => {
                        const next: Record<string, { action: string; scope: string }> = {};
                        for (const item of RESOURCE_CATALOG) {
                          next[item.resource] = { action: "full", scope: "all" };
                        }
                        updateDraftMatrix(next);
                      }}
                    >
                      Full All
                    </button>
                    <button
                      type="button"
                      className="btn btn--sm"
                      onClick={() => updateDraftMatrix({})}
                    >
                      Clear All
                    </button>
                  </div>
                </div>

                <div className="rbac-matrix-list">
                  {resourcesList.map((item) => {
                    const current = draftMatrix[item.resource] ?? { action: "", scope: "own" };
                    const hasAccess = Boolean(current.action);
                    return (
                      <div
                        key={item.resource}
                        className={`rbac-matrix-row${hasAccess ? " is-enabled" : ""}`}
                      >
                        <div className="rbac-matrix-row__info">
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <b>{item.label}</b>
                            <span className="tag">{item.resource}</span>
                          </div>
                          <small className="muted">{item.hint}</small>
                        </div>

                        <div className="rbac-matrix-row__controls">
                          <SearchableSelect
                            searchable={false}
                            ariaLabel={`${item.label} access level`}
                            value={current.action}
                            onChange={(nextAction) =>
                              updateDraftMatrix((prev) => {
                                if (!nextAction) {
                                  const clone = { ...prev };
                                  delete clone[item.resource];
                                  return clone;
                                }
                                return {
                                  ...prev,
                                  [item.resource]: {
                                    action: nextAction,
                                    scope: prev[item.resource]?.scope || "all",
                                  },
                                };
                              })
                            }
                            options={ACTION_OPTIONS}
                          />

                          <SearchableSelect
                            searchable={false}
                            disabled={!hasAccess}
                            ariaLabel={`${item.label} record scope`}
                            value={hasAccess ? current.scope : "own"}
                            onChange={(nextScope) =>
                              updateDraftMatrix((prev) => ({
                                ...prev,
                                [item.resource]: {
                                  action: prev[item.resource]?.action || "view",
                                  scope: nextScope,
                                },
                              }))
                            }
                            options={SCOPE_OPTIONS}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="rbac-matrix-foot">
                  <small className="muted">
                    {Object.keys(draftMatrix).length} of {resourcesList.length} modules enabled · Changes
                    take effect immediately on next API request.
                  </small>
                  <div style={{ display: "flex", gap: 8 }}>
                    {isMatrixDirty && (
                      <button
                        type="button"
                        className="btn btn--sm"
                        disabled={saving}
                        onClick={() => setEditedMatrixState(null)}
                      >
                        Discard
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn--primary btn--sm"
                      disabled={saving || !isMatrixDirty}
                      onClick={handleSavePermissions}
                    >
                      <Save size={14} /> {saving ? "Saving..." : "Save Permissions"}
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <EmptyState
                icon={<Lock size={20} />}
                title="No roles found"
                description="Create a role to configure module permissions."
              />
            )}
          </section>
        </div>
      )}

      {/* Create / Edit User Drawer */}
      {userDrawerOpen && (
        <div
          className="layer"
          role="dialog"
          aria-modal="true"
          aria-label={editingUser ? "Edit user" : "Create user"}
        >
          <div className="scrim" onClick={() => setUserDrawerOpen(false)} />
          <aside className="drawer drawer--wide">
            <div className="drawer__head">
              <div>
                <h2>{editingUser ? `Edit ${editingUser.full_name}` : "Add Staff / Portal User"}</h2>
                <p>Assign role permissions, branch, department, and team scope.</p>
              </div>
              <button
                type="button"
                className="ibtn ibtn--line"
                aria-label="Close user drawer"
                onClick={() => setUserDrawerOpen(false)}
              >
                <X size={16} strokeWidth={1.8} />
              </button>
            </div>

            <form className="drawer__body" onSubmit={handleSaveUser}>
              <div className="formgrid">
                <label className="field span2">
                  <span>Full Name *</span>
                  <input
                    className="input"
                    required
                    value={userForm.full_name}
                    onChange={(e) => setUserForm((f) => ({ ...f, full_name: e.target.value }))}
                    placeholder="e.g. Sokha Dara"
                  />
                </label>

                <label className="field">
                  <span>Email Address *</span>
                  <input
                    className="input"
                    type="email"
                    required
                    disabled={Boolean(editingUser)}
                    value={userForm.email}
                    onChange={(e) => setUserForm((f) => ({ ...f, email: e.target.value }))}
                    placeholder="name@agency.local"
                  />
                </label>

                <label className="field">
                  <span>
                    <KeyRound size={12} style={{ display: "inline", marginRight: 4 }} />
                    {editingUser ? "New Password (optional)" : "Password *"}
                  </span>
                  <input
                    className="input"
                    type="password"
                    required={!editingUser}
                    value={userForm.password}
                    onChange={(e) => setUserForm((f) => ({ ...f, password: e.target.value }))}
                    placeholder={editingUser ? "Leave blank to keep current" : "Minimum 6 characters"}
                  />
                </label>

                <div className="field">
                  <span>Assigned Role *</span>
                  <SearchableSelect
                    searchable={false}
                    ariaLabel="Select user role"
                    value={userForm.role_id}
                    onChange={(val) => setUserForm((f) => ({ ...f, role_id: val }))}
                    options={roles.map((r) => ({
                      value: String(r.id),
                      label: formatRoleTitle(r.name),
                      sub: `${(r.permissions || []).length} permission rules`,
                    }))}
                  />
                </div>

                <div className="field">
                  <span>Account Type</span>
                  <SearchableSelect
                    searchable={false}
                    disabled={Boolean(editingUser)}
                    ariaLabel="Select portal type"
                    value={userForm.portal_type}
                    onChange={(val) =>
                      setUserForm((f) => ({
                        ...f,
                        portal_type: val as "staff" | "client" | "candidate",
                      }))
                    }
                    options={[
                      { value: "staff", label: "Internal Staff" },
                      { value: "client", label: "Client Portal" },
                      { value: "candidate", label: "Candidate Portal" },
                    ]}
                  />
                </div>

                <div className="field">
                  <span>Branch</span>
                  <SearchableSelect
                    searchable={false}
                    ariaLabel="Select branch"
                    value={userForm.branch_id}
                    onChange={(val) => setUserForm((f) => ({ ...f, branch_id: val }))}
                    options={[
                      { value: "", label: "Unassigned / All" },
                      ...branches.map((b) => ({
                        value: String(b.id),
                        label: b.name,
                        badge: b.code,
                      })),
                    ]}
                  />
                </div>

                <div className="field">
                  <span>Department</span>
                  <SearchableSelect
                    searchable={false}
                    ariaLabel="Select department"
                    value={userForm.department_id}
                    onChange={(val) => setUserForm((f) => ({ ...f, department_id: val }))}
                    options={[
                      { value: "", label: "None" },
                      ...departments.map((d) => ({
                        value: String(d.id),
                        label: d.name,
                        badge: d.code,
                      })),
                    ]}
                  />
                </div>

                <div className="field span2">
                  <span>Team</span>
                  <SearchableSelect
                    searchable={false}
                    ariaLabel="Select team"
                    value={userForm.team_id}
                    onChange={(val) => setUserForm((f) => ({ ...f, team_id: val }))}
                    options={[
                      { value: "", label: "No specific team" },
                      ...teams.map((t) => ({
                        value: String(t.id),
                        label: t.name,
                      })),
                    ]}
                  />
                </div>

                <label
                  className="span2"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                    fontSize: "var(--fs-sm)",
                    fontWeight: 600,
                    paddingTop: 4,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={userForm.is_active}
                    onChange={(e) => setUserForm((f) => ({ ...f, is_active: e.target.checked }))}
                    style={{ width: 16, height: 16, accentColor: "var(--act)" }}
                  />
                  Active account (user can sign in)
                </label>
              </div>

              {userFormError && (
                <div
                  style={{
                    background: "var(--bad-soft)",
                    color: "var(--bad)",
                    borderRadius: 12,
                    padding: "10px 12px",
                    fontSize: "var(--fs-sm)",
                    fontWeight: 600,
                  }}
                >
                  {userFormError}
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" className="btn" onClick={() => setUserDrawerOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn--primary" disabled={saving}>
                  {saving ? "Saving..." : editingUser ? "Save User" : "Create User"}
                </button>
              </div>
            </form>
          </aside>
        </div>
      )}

      {/* Create / Edit Role Drawer */}
      {roleDrawerOpen && (
        <div
          className="layer"
          role="dialog"
          aria-modal="true"
          aria-label={editingRole ? "Edit role" : "Create role"}
        >
          <div className="scrim" onClick={() => setRoleDrawerOpen(false)} />
          <aside className="drawer">
            <div className="drawer__head">
              <div>
                <h2>{editingRole ? `Edit ${formatRoleTitle(editingRole.name)}` : "Create Custom Role"}</h2>
                <p>
                  {editingRole?.is_system
                    ? "Built-in system role names are fixed; you can update the description."
                    : "Define a new RBAC role and optionally copy permissions from an existing role."}
                </p>
              </div>
              <button
                type="button"
                className="ibtn ibtn--line"
                aria-label="Close role drawer"
                onClick={() => setRoleDrawerOpen(false)}
              >
                <X size={16} strokeWidth={1.8} />
              </button>
            </div>

            <form className="drawer__body" onSubmit={handleSaveRole}>
              <label className="field">
                <span>Role Name *</span>
                <input
                  className="input"
                  required
                  disabled={Boolean(editingRole?.is_system)}
                  value={roleForm.name}
                  onChange={(e) => setRoleForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. Senior Recruiter"
                />
              </label>

              <label className="field">
                <span>Description</span>
                <textarea
                  className="textarea"
                  rows={3}
                  value={roleForm.description}
                  onChange={(e) => setRoleForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Responsibilities and access summary for this role..."
                />
              </label>

              {!editingRole && (
                <div className="field">
                  <span>Copy Initial Permissions From (Optional)</span>
                  <SearchableSelect
                    searchable={false}
                    ariaLabel="Copy permissions from template role"
                    value={roleForm.templateRoleId}
                    onChange={(val) => setRoleForm((f) => ({ ...f, templateRoleId: val }))}
                    options={[
                      { value: "", label: "Start empty (0 permissions)" },
                      ...roles.map((r) => ({
                        value: String(r.id),
                        label: formatRoleTitle(r.name),
                        sub: `${(r.permissions || []).length} rules`,
                      })),
                    ]}
                  />
                </div>
              )}

              {roleFormError && (
                <div
                  style={{
                    background: "var(--bad-soft)",
                    color: "var(--bad)",
                    borderRadius: 12,
                    padding: "10px 12px",
                    fontSize: "var(--fs-sm)",
                    fontWeight: 600,
                  }}
                >
                  {roleFormError}
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" className="btn" onClick={() => setRoleDrawerOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn--primary" disabled={saving}>
                  {saving ? "Saving..." : editingRole ? "Save Role" : "Create Role"}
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
        tone={confirmAction?.tone || "danger"}
        icon={confirmAction?.icon || "alert"}
        loading={confirmBusy}
        onCancel={() => !confirmBusy && setConfirmAction(null)}
        onConfirm={async () => {
          if (!confirmAction) return;
          setConfirmBusy(true);
          try {
            await confirmAction.run();
            setConfirmAction(null);
          } catch (err) {
            onShowToast(err instanceof Error ? err.message : "Action failed");
          } finally {
            setConfirmBusy(false);
          }
        }}
      />
    </>
  );
});
