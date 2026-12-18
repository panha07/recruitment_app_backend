import { apiFetch } from "./client";

export interface RolePermissionEntry {
  resource: string;
  action: string;
  scope: string;
}

export interface RoleItem {
  id: number;
  name: string;
  description: string;
  is_system: boolean;
  permissions?: RolePermissionEntry[];
}

export interface AdminUserItem {
  id: number;
  organization_id: number;
  branch_id: number | null;
  department_id: number | null;
  team_id: number | null;
  role_id: number;
  role: string | null;
  email: string;
  full_name: string;
  portal_type: string;
  client_id: number | null;
  candidate_id: number | null;
  telegram_user_id?: string | null;
  telegram_username?: string | null;
  avatar_url?: string;
  is_active: boolean;
  created_at: string;
}

export interface DeletedAdminUserItem {
  id: number;
  email?: string;
  full_name?: string;
  role?: string | null;
  role_id?: number;
  portal_type?: string;
  deleted_at: string | null;
  deleted_by_id?: number | null;
}

export interface BranchItem {
  id: number;
  organization_id: number;
  name: string;
  code: string;
  location: string;
  is_active: boolean;
}

export interface DepartmentItem {
  id: number;
  organization_id: number;
  name: string;
  code: string;
  is_active: boolean;
}

export interface TeamItem {
  id: number;
  organization_id: number;
  branch_id: number | null;
  name: string;
  manager_id: number | null;
  is_active: boolean;
}

export interface AdminUserCreatePayload {
  email: string;
  password: string;
  full_name: string;
  role_id: number;
  branch_id?: number | null;
  department_id?: number | null;
  team_id?: number | null;
  portal_type?: "staff" | "client" | "candidate";
  is_active?: boolean;
}

export interface AdminUserUpdatePayload {
  full_name?: string;
  password?: string;
  role_id?: number;
  branch_id?: number | null;
  department_id?: number | null;
  team_id?: number | null;
  is_active?: boolean;
}

export async function fetchUsers(): Promise<{ items: AdminUserItem[] }> {
  return apiFetch<{ items: AdminUserItem[] }>("/users");
}

export async function fetchDeletedUsers(): Promise<{ items: DeletedAdminUserItem[] }> {
  return apiFetch<{ items: DeletedAdminUserItem[] }>("/users/deleted");
}

export async function createUser(payload: AdminUserCreatePayload): Promise<AdminUserItem> {
  return apiFetch<AdminUserItem>("/users", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateUser(
  userId: number,
  payload: AdminUserUpdatePayload
): Promise<AdminUserItem> {
  return apiFetch<AdminUserItem>(`/users/${userId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function softDeleteUser(userId: number): Promise<{ deleted: boolean; id: number }> {
  return apiFetch<{ deleted: boolean; id: number }>(`/users/${userId}`, {
    method: "DELETE",
  });
}

export async function restoreUser(userId: number): Promise<AdminUserItem> {
  return apiFetch<AdminUserItem>(`/users/${userId}/restore`, {
    method: "POST",
  });
}

export async function fetchRoles(): Promise<{ items: RoleItem[] }> {
  return apiFetch<{ items: RoleItem[] }>("/roles");
}

export async function createRole(payload: {
  name: string;
  description?: string;
  permissions?: RolePermissionEntry[];
}): Promise<RoleItem> {
  return apiFetch<RoleItem>("/roles", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateRole(
  roleId: number,
  payload: { name?: string; description?: string }
): Promise<RoleItem> {
  return apiFetch<RoleItem>(`/roles/${roleId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function deleteRole(roleId: number): Promise<{ deleted: boolean; id: number }> {
  return apiFetch<{ deleted: boolean; id: number }>(`/roles/${roleId}`, {
    method: "DELETE",
  });
}

export async function updateRolePermissions(
  roleId: number,
  permissions: RolePermissionEntry[]
): Promise<RoleItem> {
  return apiFetch<RoleItem>(`/roles/${roleId}/permissions`, {
    method: "PUT",
    body: JSON.stringify({ permissions }),
  });
}

export async function fetchBranches(): Promise<{ items: BranchItem[] }> {
  return apiFetch<{ items: BranchItem[] }>("/branches");
}

export async function fetchAdminDepartments(): Promise<{ items: DepartmentItem[] }> {
  return apiFetch<{ items: DepartmentItem[] }>("/departments");
}

export async function fetchTeams(): Promise<{ items: TeamItem[] }> {
  return apiFetch<{ items: TeamItem[] }>("/teams");
}
