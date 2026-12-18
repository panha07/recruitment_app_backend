import { apiFetch } from "./client";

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
  due_at?: string | null;
  due_date?: string | null;
  assigned_to_id?: number | null;
  priority: string;
  status: string;
  is_auto_generated?: boolean;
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

export interface TelegramChannelItem {
  id: number;
  job_category: string;
  chat_id: string;
  topic_thread_id?: number | null;
  description: string;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface TelegramDeliveryItem {
  id: number;
  application_id: number;
  job_id: number;
  candidate_id: number;
  channel_id?: number | null;
  job_category: string;
  chat_id: string;
  topic_thread_id?: number | null;
  cv_document_id?: number | null;
  message_text: string;
  status: string;
  telegram_message_id?: string | null;
  telegram_message_url?: string | null;
  error_message: string;
  created_at: string;
}

export interface TelegramTopicSyncResult {
  status: string;
  channel?: TelegramChannelItem;
  error?: string;
  reason?: string;
}

export async function fetchDashboardKpis(params?: {
  recruiter_id?: number;
  client_id?: number;
  date_from?: string;
  date_to?: string;
}): Promise<DashboardResponse> {
  const qs = new URLSearchParams();
  if (params?.recruiter_id) qs.set("recruiter_id", String(params.recruiter_id));
  if (params?.client_id) qs.set("client_id", String(params.client_id));
  if (params?.date_from) qs.set("date_from", params.date_from);
  if (params?.date_to) qs.set("date_to", params.date_to);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<DashboardResponse>(`/dashboard/kpis${suffix}`);
}

export async function fetchTasks(): Promise<{ items: TaskItem[] }> {
  return apiFetch<{ items: TaskItem[] }>("/tasks");
}

export async function createTask(payload: {
  title: string;
  priority: string;
  due_at?: string | null;
}): Promise<TaskItem> {
  return apiFetch<TaskItem>("/tasks", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateTaskStatus(taskId: number, status: string): Promise<TaskItem> {
  return apiFetch<TaskItem>(`/tasks/${taskId}`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}

export async function fetchNotifications(): Promise<{
  items: NotificationItem[];
}> {
  return apiFetch<{ items: NotificationItem[] }>("/notifications");
}

export async function markNotificationRead(notificationId: number) {
  return apiFetch(`/notifications/${notificationId}/read`, {
    method: "POST",
  });
}

export async function fetchTelegramChannels(): Promise<{
  items: TelegramChannelItem[];
  default_chat_id?: string;
  bot_configured?: boolean;
}> {
  return apiFetch("/telegram/channels");
}

export async function createTelegramChannel(payload: {
  job_category: string;
  chat_id: string;
  topic_thread_id?: number | null;
  description?: string;
  is_active?: boolean;
}): Promise<TelegramChannelItem> {
  return apiFetch<TelegramChannelItem>("/telegram/channels", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateTelegramChannel(
  channelId: number,
  payload: {
    job_category?: string;
    chat_id?: string;
    topic_thread_id?: number | null;
    description?: string;
    is_active?: boolean;
  }
): Promise<TelegramChannelItem> {
  return apiFetch<TelegramChannelItem>(`/telegram/channels/${channelId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function createTelegramTopicChannel(payload: {
  job_category: string;
  chat_id?: string;
  topic_name?: string;
  description?: string;
}): Promise<TelegramChannelItem> {
  return apiFetch<TelegramChannelItem>("/telegram/channels/create-topic", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function syncTelegramCategoryTopics(): Promise<{
  created: TelegramChannelItem[];
  existing: TelegramChannelItem[];
  skipped: Array<{ job_category: string; reason: string }>;
  failed: Array<{ job_category: string; error: string }>;
  items: TelegramChannelItem[];
}> {
  return apiFetch("/telegram/channels/sync-categories", {
    method: "POST",
  });
}

export async function softDeleteTelegramChannel(channelId: number): Promise<void> {
  await apiFetch(`/telegram/channels/${channelId}`, { method: "DELETE" });
}

export async function fetchTelegramDeliveries(filters?: {
  status?: string;
  job_category?: string;
}): Promise<{ items: TelegramDeliveryItem[] }> {
  const qs = new URLSearchParams();
  if (filters?.status) qs.set("status", filters.status);
  if (filters?.job_category) qs.set("job_category", filters.job_category);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch(`/telegram/deliveries${suffix}`);
}

export async function retryTelegramDelivery(deliveryId: number): Promise<TelegramDeliveryItem> {
  return apiFetch<TelegramDeliveryItem>(`/telegram/deliveries/${deliveryId}/retry`, {
    method: "POST",
  });
}
