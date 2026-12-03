export interface DashboardKPIs {
  active_clients: number;
  open_vacancies: number;
  total_candidates: number;
  active_applications: number;
  successful_placements: number;
  active_guarantees: number;
  billed_revenue: number;
  collected_revenue: number;
  outstanding_payments: number;
  total_commissions: number;
  total_expenses: number;
}

export interface DashboardResponse {
  scope: {
    client_id: number | null;
    recruiter_id: number | null;
    date_from: string | null;
    date_to: string | null;
  };
  kpis: DashboardKPIs;
  funnel: Record<string, number>;
  conversion_rates: {
    submission_to_interview_pct: number;
    offer_acceptance_pct: number;
  };
  monthly_revenue: Array<{
    month: string;
    billed: number;
    collected: number;
  }>;
}

export interface TaskItem {
  id: number;
  title: string;
  description?: string;
  due_date?: string | null;
  priority: string;
  status: string;
  related_type?: string | null;
  related_id?: number | null;
}

export interface NotificationItem {
  id: number;
  title: string;
  message: string;
  kind?: string;
  is_read: boolean;
  created_at?: string;
}

export interface KanbanApplication {
  id: number;
  candidate_id: number;
  candidate_name?: string;
  job_id: number;
  job_title?: string;
  client_name?: string;
  stage: string;
  match_score?: number;
  applied_at?: string;
}

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  role_name?: string;
}

const TOKEN_KEY = "kindro:token";
const USER_KEY = "kindro:user";

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getStoredUser(): AuthUser | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

export function setAuthSession(token: string, user: AuthUser) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch {
    // ignore storage errors
  }
}

export function clearAuthSession() {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch {
    // ignore
  }
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  const res = await fetch(path, { ...init, headers });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(text || `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export async function loginAccount(
  email: string,
  password: string
): Promise<{ access_token: string; user: AuthUser }> {
  const data = await apiFetch<{
    access_token: string;
    refresh_token: string;
    user: AuthUser;
  }>("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  setAuthSession(data.access_token, data.user);
  return { access_token: data.access_token, user: data.user };
}

export async function fetchDashboardKpis(params?: {
  recruiter_id?: number;
  client_id?: number;
}): Promise<DashboardResponse> {
  const qs = new URLSearchParams();
  if (params?.recruiter_id) qs.set("recruiter_id", String(params.recruiter_id));
  if (params?.client_id) qs.set("client_id", String(params.client_id));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<DashboardResponse>(`/api/v1/dashboard/kpis${suffix}`);
}

export async function fetchTasks(): Promise<{ items: TaskItem[] }> {
  return apiFetch<{ items: TaskItem[] }>("/api/v1/tasks");
}

export async function updateTaskStatus(taskId: number, status: string) {
  return apiFetch<{ task: TaskItem }>(`/api/v1/tasks/${taskId}`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}

export async function fetchNotifications(): Promise<{
  items: NotificationItem[];
}> {
  return apiFetch<{ items: NotificationItem[] }>("/api/v1/notifications");
}

export async function markNotificationRead(notificationId: number) {
  return apiFetch(`/api/v1/notifications/${notificationId}/read`, {
    method: "POST",
  });
}

export async function fetchKanban(): Promise<{
  columns: Record<string, KanbanApplication[]>;
  total: number;
}> {
  return apiFetch<{
    columns: Record<string, KanbanApplication[]>;
    total: number;
  }>("/api/v1/applications/kanban");
}

/* Fallback showcase dataset aligned cleanly with Flask API shape */
export const DEMO_DASHBOARD: DashboardResponse = {
  scope: { client_id: null, recruiter_id: null, date_from: null, date_to: null },
  kpis: {
    active_clients: 18,
    open_vacancies: 34,
    total_candidates: 412,
    active_applications: 128,
    successful_placements: 47,
    active_guarantees: 14,
    billed_revenue: 148500,
    collected_revenue: 126900,
    outstanding_payments: 21600,
    total_commissions: 29400,
    total_expenses: 18200,
  },
  funnel: {
    applied: 142,
    screening: 68,
    shortlisted: 49,
    submitted: 36,
    interviewing: 24,
    offered: 15,
    accepted: 12,
    placed: 47,
  },
  conversion_rates: {
    submission_to_interview_pct: 66.7,
    offer_acceptance_pct: 80.0,
  },
  monthly_revenue: [
    { month: "2026-05", billed: 16200, collected: 14100 },
    { month: "2026-06", billed: 19400, collected: 16800 },
    { month: "2026-07", billed: 21800, collected: 18900 },
    { month: "2026-08", billed: 18600, collected: 17100 },
    { month: "2026-09", billed: 24900, collected: 21300 },
    { month: "2026-10", billed: 23100, collected: 19800 },
    { month: "2026-11", billed: 24500, collected: 18900 },
  ],
};

export const DEMO_SCHEDULE_ITEMS = [
  {
    id: "sch-1",
    dayOffset: 0,
    time: "09:30",
    end: "10:15",
    kind: "Interview",
    title: "Technical Panel · Backend Engineer",
    candidate: "Sokha Chan",
    initials: "SC",
    client: "Wing Digital",
    stage: "Final Round",
    participants: 3,
    note: "Portfolio + system design evaluation with hiring lead.",
    avatarTone: 0,
  },
  {
    id: "sch-2",
    dayOffset: 0,
    time: "11:15",
    end: "12:00",
    kind: "Offer Call",
    title: "Offer Briefing · Product Designer",
    candidate: "Dara Sok",
    initials: "DS",
    client: "Kampuchea FinTech",
    stage: "Versioned Offer v2",
    participants: 2,
    note: "Confirm package & 90-day replacement guarantee clauses.",
    avatarTone: 1,
  },
  {
    id: "sch-3",
    dayOffset: 0,
    time: "14:00",
    end: "14:45",
    kind: "Screening",
    title: "AI JD Intake · DevOps Lead",
    candidate: "Vanna Keo",
    initials: "VK",
    client: "Mekong Cloud",
    stage: "Shortlist Review",
    participants: 2,
    note: "Verify Phnom Penh / hybrid location & salary band.",
    avatarTone: 2,
  },
  {
    id: "sch-4",
    dayOffset: 1,
    time: "10:00",
    end: "10:45",
    kind: "Interview",
    title: "Client Intro · Senior QA Analyst",
    candidate: "Nary Lim",
    initials: "NL",
    client: "Bayon Retail",
    stage: "Submitted",
    participants: 3,
    note: "Client portal CV review completed.",
    avatarTone: 3,
  },
  {
    id: "sch-5",
    dayOffset: 1,
    time: "15:30",
    end: "16:15",
    kind: "Follow-up",
    title: "Guarantee Day-60 Check-in",
    candidate: "Bora Phan",
    initials: "BP",
    client: "Angkor Logistics",
    stage: "Placed · Active Guarantee",
    participants: 2,
    note: "Milestone verification for recruiter commission release.",
    avatarTone: 4,
  },
];

export const DEMO_TASKS: TaskItem[] = [
  {
    id: 1,
    title: "Dispatch Telegram CV batch · Tech & Engineering",
    priority: "high",
    status: "pending",
    due_date: "Today · 16:00",
    related_type: "job",
  },
  {
    id: 2,
    title: "Approve Invoice #INV-2041 partial payment",
    priority: "medium",
    status: "pending",
    due_date: "Today · 17:30",
    related_type: "invoice",
  },
  {
    id: 3,
    title: "Review 3 restored candidate profiles",
    priority: "low",
    status: "pending",
    due_date: "Tomorrow",
    related_type: "candidate",
  },
];

export const DEMO_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 1,
    title: "Telegram CV dispatched",
    message: "New application from Sokha Chan sent to Engineering bot channel.",
    kind: "good",
    is_read: false,
    created_at: "8m ago",
  },
  {
    id: 2,
    title: "Offer v2 accepted",
    message: "Dara Sok confirmed joining date with Kampuchea FinTech.",
    kind: "info",
    is_read: false,
    created_at: "42m ago",
  },
  {
    id: 3,
    title: "Guarantee milestone approaching",
    message: "Placement #44 reaches Day-90 completion on Friday.",
    kind: "warn",
    is_read: true,
    created_at: "3h ago",
  },
];
