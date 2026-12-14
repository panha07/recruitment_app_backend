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

export interface InterviewFeedbackItem {
  id: number;
  interview_id: number;
  reviewer_user_id: number;
  score?: number | null;
  recommendation: string;
  comments: string;
  is_internal: boolean;
  created_at: string;
}

export interface InterviewItem {
  id: number;
  application_id: number;
  round_name: string;
  interview_type: string;
  scheduled_at: string;
  timezone: string;
  location_or_link: string;
  interviewer_names: string[];
  client_contact_id?: number | null;
  contact_name?: string;
  contact_phone?: string;
  contact_position?: string;
  status: string;
  result: string;
  feedbacks?: InterviewFeedbackItem[];
  notifications?: {
    telegram_group_sent?: boolean;
    telegram_candidate_sent?: boolean;
    candidate_email_sent?: boolean;
    candidate_email?: string;
    client_emails_sent?: string[];
    errors?: string[];
  };
  created_at?: string;
  updated_at?: string;
}

export interface DeletedInterviewItem extends InterviewItem {
  deleted_at?: string | null;
  deleted_by_id?: number | null;
}

export interface InterviewCreatePayload {
  application_id: number;
  scheduled_at: string;
  round_name?: "hr" | "technical" | "management" | "final";
  interview_type?: "online" | "phone" | "onsite";
  timezone?: string;
  location_or_link?: string;
  interviewer_names?: string[];
  client_contact_id?: number | null;
  contact_name?: string;
  contact_phone?: string;
  contact_position?: string;
}

export interface InterviewUpdatePayload {
  scheduled_at?: string;
  status?: "scheduled" | "rescheduled" | "completed" | "cancelled" | "no_show";
  result?: "pending" | "passed" | "failed" | "no_show";
  round_name?: "hr" | "technical" | "management" | "final";
  interview_type?: "online" | "phone" | "onsite";
  timezone?: string;
  location_or_link?: string;
  interviewer_names?: string[];
  client_contact_id?: number | null;
  contact_name?: string;
  contact_phone?: string;
  contact_position?: string;
}

export interface InterviewFeedbackPayload {
  recommendation: "pass" | "fail" | "hold";
  score?: number | null;
  comments?: string;
  is_internal?: boolean;
  result?: "pending" | "passed" | "failed" | "no_show";
}

export interface ScheduleEvent {
  id: string | number;
  dayOffset: number;
  time: string;
  end: string;
  kind: string;
  title: string;
  candidate: string;
  initials: string;
  client: string;
  stage: string;
  participants: number;
  note: string;
  avatarTone: number;
}

export interface CandidateDocumentItem {
  id: number;
  candidate_id: number;
  doc_type: string;
  filename: string;
  storage_key: string;
  download_url?: string;
  has_file?: boolean;
  uploaded_by_id?: number | null;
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

export interface NotificationItem {
  id: number;
  title: string;
  message: string;
  kind?: string;
  is_read: boolean;
  created_at?: string;
}

export interface ApplicationCvDocumentSummary {
  id: number;
  filename: string;
  doc_type: string;
  download_url?: string;
}

export interface KanbanApplication {
  id: number;
  candidate_id: number;
  candidate_name?: string | null;
  job_id: number;
  client_id?: number | null;
  client_name?: string | null;
  job_title?: string | null;
  assigned_recruiter_id?: number | null;
  stage: string;
  evaluation_notes?: string;
  internal_notes?: string;
  rejection_reason?: string;
  cv_document?: ApplicationCvDocumentSummary | null;
  telegram_cv_url?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface ApplicationHistoryItem {
  id: number;
  from_stage?: string | null;
  to_stage: string;
  changed_by_id?: number | null;
  reason?: string;
  notes?: string;
  created_at: string;
}

export interface ApplicationDetail extends KanbanApplication {
  history: ApplicationHistoryItem[];
}

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  portal_type?: "staff" | "client" | "candidate";
  role?: string | null;
  role_name?: string;
  avatar_url?: string;
}

export interface TelegramAuthPayload {
  id: number;
  auth_date: number;
  hash: string;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
}

export async function fetchTelegramAuthConfig(): Promise<{
  configured: boolean;
  bot_username: string | null;
}> {
  return apiFetch<{ configured: boolean; bot_username: string | null }>(
    "/api/v1/auth/telegram/config"
  );
}

export interface CandidatePortalJob {
  id: number;
  job_code: string;
  title: string;
  department: string;
  employment_type: string;
  headcount?: number;
  gender?: string;
  language_skills?: LanguageSkill[];
  location_id?: number | null;
  province_city: string;
  district: string;
  address_detail?: string;
  location: string;
  experience_years: number;
  required_skills: string[];
  salary_min: number | null;
  salary_max: number | null;
  currency: string;
  description: string;
  deadline: string | null;
  status?: string;
}

export type PublicJobItem = CandidatePortalJob;

export interface CandidatePortalApplication {
  id: number;
  job_id: number;
  job_title: string | null;
  stage: string;
  rejection_reason?: string;
  history?: Array<{
    from_stage?: string | null;
    to_stage: string;
    created_at: string;
  }>;
  created_at: string;
}

export interface CandidateEducationEntry {
  school: string;
  degree: string;
  field: string;
  year?: string;
}

export interface CandidateWorkExperienceEntry {
  role: string;
  company: string;
  period: string;
  summary?: string;
}

export interface CandidatePreferences {
  bio?: string;
  work_experience?: CandidateWorkExperienceEntry[];
  [key: string]: unknown;
}

export interface CandidateItem {
  id: number;
  code: string;
  full_name: string;
  email?: string;
  phone?: string;
  location: string;
  current_position: string;
  current_company?: string;
  experience_years: number;
  skills: string[];
  education?: CandidateEducationEntry[];
  languages?: LanguageSkill[];
  preferences?: CandidatePreferences;
  status: string;
  avatar_url?: string;
  source?: string;
  expected_salary?: number | null;
  notice_period_days?: number;
  documents?: CandidateDocumentItem[];
}

export interface CandidatePayload {
  full_name: string;
  email: string;
  phone?: string;
  location?: string;
  current_position?: string;
  current_company?: string;
  experience_years?: number;
  skills?: string[];
  education?: CandidateEducationEntry[];
  languages?: LanguageSkill[];
  preferences?: CandidatePreferences;
  status?: "active" | "unavailable" | "archived";
  source?: string;
  expected_salary?: number | null;
  notice_period_days?: number;
  documents?: CandidateDocumentItem[];
}

export interface DeletedCandidateItem {
  id: number;
  code?: string;
  avatar_url?: string;
  full_name?: string;
  email?: string;
  deleted_at: string | null;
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

export interface LanguageSkill {
  language: string;
  level: string;
}

export interface JobItem {
  id: number;
  job_code: string;
  client_id: number;
  agreement_id: number;
  title: string;
  department: string;
  employment_type: string;
  headcount: number;
  filled_count: number;
  allow_overfill: boolean;
  salary_min: number | null;
  salary_max: number | null;
  currency: string;
  location_id: number | null;
  province_city: string;
  district: string;
  address_detail: string;
  location: string;
  experience_years: number;
  gender: string;
  education_level: string;
  language_skills: LanguageSkill[];
  required_skills: string[];
  priority: string;
  expected_joining_date: string | null;
  deadline: string | null;
  description: string;
  status: string;
  is_public: boolean;
  created_at: string;
  updated_at: string;
}

export interface DeletedJobItem {
  id: number;
  job_code?: string;
  title?: string;
  department?: string;
  status?: string;
  deleted_at: string | null;
}

export interface ClientContactItem {
  id?: number;
  client_id?: number;
  name: string;
  email?: string;
  phone?: string;
  title?: string;
  is_primary?: boolean;
  is_active?: boolean;
}

export interface ClientItem {
  id: number;
  code: string;
  name: string;
  industry: string;
  status: string;
  company_reg?: string;
  address?: string;
  logo_url?: string;
  company_email?: string;
  telegram?: string;
  contact_person?: string;
  contact_phone?: string;
  contact_position?: string;
  contacts?: ClientContactItem[];
  referral_source?: string;
  agreement_file_url?: string;
  account_manager_id?: number | null;
}

export interface ClientCreatePayload {
  name: string;
  industry?: string;
  company_reg?: string;
  address?: string;
  logo_url?: string;
  company_email?: string;
  telegram?: string;
  contact_person?: string;
  contact_phone?: string;
  contact_position?: string;
  contacts?: ClientContactItem[];
  referral_source?: string;
  agreement_file_url?: string;
  status?: string;
}

export interface AgreementItem {
  id: number;
  agreement_code: string;
  client_id: number;
  status: string;
  fee_type: string;
  fee_value: number;
  currency: string;
}

export interface LocationItem {
  id: number;
  province_city: string;
  district: string;
  address_detail: string;
  full_address?: string;
  is_active: boolean;
}

export interface TelegramTopicSyncResult {
  status: string;
  channel?: TelegramChannelItem;
  error?: string;
  reason?: string;
}

export interface MasterDataItem {
  id: number;
  category: string;
  code: string;
  label: string;
  is_active: boolean;
  telegram_topic?: TelegramTopicSyncResult;
}

export interface DeletedMasterDataItem extends MasterDataItem {
  deleted_at?: string | null;
  deleted_by_id?: number | null;
}

export interface AiJobFormResult {
  provider: string;
  sources?: string[];
  job_form: {
    title?: string;
    department?: string;
    employment_type?: string;
    headcount?: number;
    salary_min?: number | null;
    salary_max?: number | null;
    currency?: string;
    province_city?: string;
    district?: string;
    address_detail?: string;
    experience_years?: number;
    required_skills?: string[];
    priority?: string;
    description?: string;
    requirements?: string;
  };
}

export interface JobCreatePayload {
  client_id: number;
  agreement_id: number;
  title: string;
  department?: string;
  employment_type?: string;
  headcount?: number;
  salary_min?: number | null;
  salary_max?: number | null;
  currency?: string;
  location_id?: number | null;
  province_city?: string;
  district?: string;
  address_detail?: string;
  experience_years?: number;
  gender?: string;
  education_level?: string;
  language_skills?: LanguageSkill[];
  required_skills?: string[];
  priority?: string;
  description?: string;
  is_public?: boolean;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryAfterSeconds?: number,
    readonly rateLimitRemaining?: number
  ) {
    super(message);
  }
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const isFormData =
    typeof FormData !== "undefined" && init?.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  const res = await fetch(path, { ...init, headers });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    let message = text;
    let retryAfterSeconds: number | undefined;
    const retryHeader = res.headers.get("Retry-After");
    if (retryHeader && /^\d+$/.test(retryHeader.trim())) {
      retryAfterSeconds = Number(retryHeader.trim());
    }
    const remainingHeader = res.headers.get("X-RateLimit-Remaining");
    const rateLimitRemaining =
      remainingHeader !== null && /^\d+$/.test(remainingHeader.trim())
        ? Number(remainingHeader.trim())
        : undefined;
    try {
      const parsed = JSON.parse(text) as {
        message?: string;
        description?: string;
        error?: string;
        retry_after_seconds?: number;
      };
      message = parsed.description || parsed.message || parsed.error || message;
      if (typeof parsed.retry_after_seconds === "number") {
        retryAfterSeconds = parsed.retry_after_seconds;
      }
    } catch {
      // Keep the response body when the API doesn't return JSON.
    }
    throw new ApiError(
      message || `HTTP ${res.status}`,
      res.status,
      retryAfterSeconds,
      rateLimitRemaining
    );
  }
  if (res.status === 204) return {} as T;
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

export function requestPasswordResetOtp(email: string): Promise<{
  message: string;
  expires_in_seconds: number;
  resend_cooldown_seconds: number;
}> {
  return apiFetch("/api/v1/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export function verifyPasswordResetOtp(
  email: string,
  otp: string
): Promise<{ valid: boolean; message: string }> {
  return apiFetch("/api/v1/auth/verify-reset-otp", {
    method: "POST",
    body: JSON.stringify({ email, otp }),
  });
}

export function resetPasswordWithOtp(
  email: string,
  otp: string,
  new_password: string
): Promise<{ message: string }> {
  return apiFetch("/api/v1/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ email, otp, new_password }),
  });
}

export async function fetchCurrentUser(): Promise<{ user: AuthUser; permissions: { resource: string; action: string; scope: string }[] }> {
  return apiFetch<{ user: AuthUser; permissions: { resource: string; action: string; scope: string }[] }>("/api/v1/auth/me");
}

export async function uploadUserAvatar(
  file: File
): Promise<{ avatar_url: string; user: AuthUser }> {
  const form = new FormData();
  form.append("file", file);
  const res = await apiFetch<{ avatar_url: string; user: AuthUser }>("/api/v1/auth/me/avatar", {
    method: "POST",
    body: form,
  });
  const token = getStoredToken();
  if (token && res.user) {
    setAuthSession(token, res.user);
  }
  return res;
}

export async function removeUserAvatar(): Promise<{ avatar_url: string; user: AuthUser }> {
  const res = await apiFetch<{ avatar_url: string; user: AuthUser }>("/api/v1/auth/me/avatar", {
    method: "DELETE",
  });
  const token = getStoredToken();
  if (token && res.user) {
    setAuthSession(token, res.user);
  }
  return res;
}

export async function registerCandidate(payload: {
  full_name: string;
  email: string;
  password: string;
  phone?: string;
}): Promise<{ user: AuthUser }> {
  const data = await apiFetch<{
    access_token: string;
    refresh_token: string;
    user: AuthUser;
  }>("/api/v1/portal/candidate/register", {
    method: "POST",
    body: JSON.stringify({ ...payload, consent_given: true }),
  });
  setAuthSession(data.access_token, data.user);
  return { user: data.user };
}

async function storeTelegramAuthResponse(path: string, payload: object): Promise<{ user: AuthUser }> {
  const data = await apiFetch<{
    access_token: string;
    refresh_token: string;
    user: AuthUser;
  }>(path, { method: "POST", body: JSON.stringify(payload) });
  setAuthSession(data.access_token, data.user);
  return { user: data.user };
}

export function loginWithTelegram(payload: TelegramAuthPayload): Promise<{ user: AuthUser }> {
  return storeTelegramAuthResponse("/api/v1/auth/telegram/login", payload);
}

export function registerWithTelegram(
  payload: TelegramAuthPayload & {
    email?: string;
    phone?: string;
    consent_given: boolean;
  }
): Promise<{ user: AuthUser }> {
  return storeTelegramAuthResponse("/api/v1/auth/telegram/register", payload);
}

export async function fetchPublicJobs(filters?: {
  location?: string;
  province_city?: string;
  district?: string;
}): Promise<{ items: PublicJobItem[] }> {
  const qs = new URLSearchParams();
  if (filters?.location) qs.set("location", filters.location);
  if (filters?.province_city) qs.set("province_city", filters.province_city);
  if (filters?.district) qs.set("district", filters.district);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<{ items: PublicJobItem[] }>(`/api/v1/public/jobs${suffix}`);
}

export async function fetchPublicJob(jobId: number | string): Promise<PublicJobItem> {
  return apiFetch<PublicJobItem>(`/api/v1/public/jobs/${jobId}`);
}

export async function fetchCandidatePortalProfile(): Promise<CandidateItem> {
  return apiFetch<CandidateItem>("/api/v1/portal/candidate/profile");
}

export async function updateCandidatePortalProfile(
  payload: Partial<CandidatePayload>
): Promise<CandidateItem> {
  const updated = await apiFetch<CandidateItem>("/api/v1/portal/candidate/profile", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
  const storedUser = getStoredUser();
  const token = getStoredToken();
  if (storedUser && token && updated.full_name && storedUser.full_name !== updated.full_name) {
    setAuthSession(token, { ...storedUser, full_name: updated.full_name });
  }
  return updated;
}

export async function fetchCandidateJobs(): Promise<{ items: CandidatePortalJob[] }> {
  return apiFetch<{ items: CandidatePortalJob[] }>("/api/v1/portal/candidate/jobs");
}

export async function fetchCandidateApplications(): Promise<{
  items: CandidatePortalApplication[];
}> {
  return apiFetch<{ items: CandidatePortalApplication[] }>("/api/v1/portal/candidate/applications");
}

export async function fetchCandidateInterviews(): Promise<{ items: InterviewItem[] }> {
  return apiFetch<{ items: InterviewItem[] }>("/api/v1/portal/candidate/interviews");
}

export async function fetchCandidatePortalDocuments(): Promise<{
  items: CandidateDocumentItem[];
}> {
  return apiFetch<{ items: CandidateDocumentItem[] }>("/api/v1/portal/candidate/documents");
}

export async function uploadCandidatePortalDocument(
  file: File,
  docType = "cv"
): Promise<CandidateDocumentItem> {
  const form = new FormData();
  form.append("file", file);
  form.append("doc_type", docType);
  return apiFetch<CandidateDocumentItem>("/api/v1/portal/candidate/documents", {
    method: "POST",
    body: form,
  });
}

export async function uploadCandidateDocument(
  candidateId: number,
  file: File,
  docType = "cv"
): Promise<CandidateDocumentItem> {
  const form = new FormData();
  form.append("file", file);
  form.append("doc_type", docType);
  return apiFetch<CandidateDocumentItem>(`/api/v1/candidates/${candidateId}/documents`, {
    method: "POST",
    body: form,
  });
}

export async function downloadCandidateDocument(
  downloadPath: string,
  fallbackFilename = "candidate_cv.pdf"
): Promise<void> {
  const token = getStoredToken();
  const headers: Record<string, string> = {};
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  const res = await fetch(downloadPath, { headers });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    let message = text;
    try {
      const parsed = JSON.parse(text) as { message?: string; description?: string };
      message = parsed.description || parsed.message || message;
    } catch {
      // keep raw message
    }
    throw new ApiError(message || `Could not download CV (HTTP ${res.status})`, res.status);
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = fallbackFilename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export async function sendPublicContactEmail(payload: {
  name: string;
  email: string;
  telegram?: string;
  subject?: string;
  message: string;
}): Promise<{
  status: string;
  email_sent: boolean;
  smtp_configured: boolean;
  telegram_sent: boolean;
  recipient: string;
}> {
  return apiFetch("/api/v1/public/contact", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchCandidates(filters?: { q?: string; status?: string }): Promise<{ items: CandidateItem[] }> {
  const qs = new URLSearchParams();
  if (filters?.q) qs.set("q", filters.q);
  if (filters?.status) qs.set("status", filters.status);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<{ items: CandidateItem[] }>(`/api/v1/candidates${suffix}`);
}

export async function fetchDeletedCandidates(): Promise<{ items: DeletedCandidateItem[] }> {
  return apiFetch<{ items: DeletedCandidateItem[] }>("/api/v1/candidates/deleted");
}

export async function createCandidate(payload: CandidatePayload): Promise<CandidateItem> {
  return apiFetch<CandidateItem>("/api/v1/candidates", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateCandidate(candidateId: number, payload: Partial<CandidatePayload>): Promise<CandidateItem> {
  return apiFetch<CandidateItem>(`/api/v1/candidates/${candidateId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function softDeleteCandidate(candidateId: number): Promise<void> {
  await apiFetch(`/api/v1/candidates/${candidateId}`, { method: "DELETE" });
}

export async function restoreCandidate(candidateId: number): Promise<void> {
  await apiFetch(`/api/v1/candidates/${candidateId}/restore`, { method: "POST" });
}

export async function applyToCandidateJob(
  jobId: number,
  notes?: string
): Promise<CandidatePortalApplication> {
  return apiFetch<CandidatePortalApplication>("/api/v1/portal/candidate/applications", {
    method: "POST",
    body: JSON.stringify({
      job_id: jobId,
      ...(notes?.trim() ? { notes: notes.trim() } : {}),
    }),
  });
}

export async function submitPublicJobApplication(
  jobId: number,
  payload: {
    full_name?: string;
    email: string;
    password: string;
    phone?: string;
    location?: string;
    current_position?: string;
    experience_years?: number;
    skills?: string;
    notes?: string;
    cvFile?: File | null;
  }
): Promise<{
  access_token: string;
  refresh_token: string;
  user: AuthUser;
  candidate: CandidateItem;
  application: CandidatePortalApplication;
  cv_document?: CandidateDocumentItem | null;
}> {
  const form = new FormData();
  if (payload.full_name?.trim()) form.append("full_name", payload.full_name.trim());
  form.append("email", payload.email.trim());
  form.append("password", payload.password);
  if (payload.phone?.trim()) form.append("phone", payload.phone.trim());
  if (payload.location?.trim()) form.append("location", payload.location.trim());
  if (payload.current_position?.trim()) {
    form.append("current_position", payload.current_position.trim());
  }
  if (payload.experience_years !== undefined) {
    form.append("experience_years", String(payload.experience_years));
  }
  if (payload.skills?.trim()) form.append("skills", payload.skills.trim());
  if (payload.notes?.trim()) form.append("notes", payload.notes.trim());
  if (payload.cvFile) {
    form.append("file", payload.cvFile);
  }

  const res = await apiFetch<{
    access_token: string;
    refresh_token: string;
    user: AuthUser;
    candidate: CandidateItem;
    application: CandidatePortalApplication;
    cv_document?: CandidateDocumentItem | null;
  }>(`/api/v1/public/jobs/${jobId}/apply`, {
    method: "POST",
    body: form,
  });
  setAuthSession(res.access_token, res.user);
  return res;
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

export async function createTask(payload: {
  title: string;
  priority: string;
  due_at?: string | null;
}): Promise<TaskItem> {
  return apiFetch<TaskItem>("/api/v1/tasks", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateTaskStatus(taskId: number, status: string): Promise<TaskItem> {
  return apiFetch<TaskItem>(`/api/v1/tasks/${taskId}`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}

export async function fetchInterviews(): Promise<{ items: InterviewItem[] }> {
  return apiFetch<{ items: InterviewItem[] }>("/api/v1/interviews");
}

export async function fetchDeletedInterviews(): Promise<{ items: DeletedInterviewItem[] }> {
  return apiFetch<{ items: DeletedInterviewItem[] }>("/api/v1/interviews/deleted");
}

export async function createInterview(payload: InterviewCreatePayload): Promise<InterviewItem> {
  return apiFetch<InterviewItem>("/api/v1/interviews", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateInterview(
  interviewId: number,
  payload: InterviewUpdatePayload
): Promise<InterviewItem> {
  return apiFetch<InterviewItem>(`/api/v1/interviews/${interviewId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function addInterviewFeedback(
  interviewId: number,
  payload: InterviewFeedbackPayload
): Promise<InterviewItem> {
  return apiFetch<InterviewItem>(`/api/v1/interviews/${interviewId}/feedback`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function softDeleteInterview(interviewId: number): Promise<void> {
  await apiFetch(`/api/v1/interviews/${interviewId}`, { method: "DELETE" });
}

export async function restoreInterview(interviewId: number): Promise<InterviewItem> {
  return apiFetch<InterviewItem>(`/api/v1/interviews/${interviewId}/restore`, {
    method: "POST",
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

export async function createApplication(payload: {
  job_id: number;
  candidate_id: number;
  assigned_recruiter_id?: number | null;
  evaluation_notes?: string;
  internal_notes?: string;
}): Promise<KanbanApplication> {
  return apiFetch<KanbanApplication>("/api/v1/applications", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function transitionApplication(
  applicationId: number,
  stage: string,
  notes?: string,
  reason?: string
): Promise<KanbanApplication> {
  return apiFetch<KanbanApplication>(`/api/v1/applications/${applicationId}/transition`, {
    method: "POST",
    body: JSON.stringify({ stage, notes, reason }),
  });
}

export async function fetchApplication(applicationId: number): Promise<ApplicationDetail> {
  return apiFetch<ApplicationDetail>(`/api/v1/applications/${applicationId}`);
}

export async function fetchApplications(): Promise<{ items: KanbanApplication[] }> {
  return apiFetch<{ items: KanbanApplication[] }>("/api/v1/applications");
}

/* --- Jobs, Clients, Agreements, Locations & AI Helpers --- */

export async function fetchJobs(filters?: {
  status?: string;
  province_city?: string;
  priority?: string;
}): Promise<{ items: JobItem[] }> {
  const qs = new URLSearchParams();
  if (filters?.status) qs.set("status", filters.status);
  if (filters?.province_city) qs.set("province_city", filters.province_city);
  if (filters?.priority) qs.set("priority", filters.priority);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<{ items: JobItem[] }>(`/api/v1/jobs${suffix}`);
}

export async function fetchDeletedJobs(): Promise<{ items: DeletedJobItem[] }> {
  return apiFetch<{ items: DeletedJobItem[] }>("/api/v1/jobs/deleted");
}

export async function createJob(payload: JobCreatePayload): Promise<JobItem> {
  return apiFetch<JobItem>("/api/v1/jobs", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateJob(
  jobId: number,
  payload: Partial<JobCreatePayload> & { status?: string }
): Promise<JobItem> {
  return apiFetch<JobItem>(`/api/v1/jobs/${jobId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function submitJobForApproval(jobId: number): Promise<JobItem> {
  return apiFetch<JobItem>(`/api/v1/jobs/${jobId}/submit`, {
    method: "POST",
  });
}

export async function approveJob(jobId: number): Promise<JobItem> {
  return apiFetch<JobItem>(`/api/v1/jobs/${jobId}/approve`, {
    method: "POST",
  });
}

export async function takeJobOffline(jobId: number): Promise<JobItem> {
  return apiFetch<JobItem>(`/api/v1/jobs/${jobId}/offline`, {
    method: "POST",
  });
}

export async function reopenJob(jobId: number): Promise<JobItem> {
  return apiFetch<JobItem>(`/api/v1/jobs/${jobId}/reopen`, {
    method: "POST",
  });
}

export async function softDeleteJob(jobId: number) {
  return apiFetch(`/api/v1/jobs/${jobId}`, {
    method: "DELETE",
  });
}

export async function restoreJob(jobId: number) {
  return apiFetch(`/api/v1/jobs/${jobId}/restore`, {
    method: "POST",
  });
}

export async function fetchClients(): Promise<{ items: ClientItem[] }> {
  return apiFetch<{ items: ClientItem[] }>("/api/v1/clients");
}

export async function uploadClientAsset(file: File, kind: "logo" | "agreement"): Promise<string> {
  const auth = await apiFetch<{ token: string; expire: number; signature: string; publicKey: string }>(
    "/api/v1/clients/imagekit-auth"
  );
  const form = new FormData();
  form.append("file", file);
  form.append("fileName", file.name);
  form.append("folder", `/clients/${kind === "logo" ? "logos" : "agreements"}`);
  form.append("publicKey", auth.publicKey);
  form.append("token", auth.token);
  form.append("expire", String(auth.expire));
  form.append("signature", auth.signature);
  const response = await fetch("https://upload.imagekit.io/api/v1/files/upload", {
    method: "POST",
    body: form,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result?.message || "ImageKit upload failed");
  if (!result.url) throw new Error("ImageKit did not return a file URL");
  return result.url as string;
}

export async function createClient(payload: ClientCreatePayload): Promise<ClientItem> {
  return apiFetch<ClientItem>("/api/v1/clients", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateClient(
  clientId: number,
  payload: Partial<ClientCreatePayload>
): Promise<ClientItem> {
  return apiFetch<ClientItem>(`/api/v1/clients/${clientId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function fetchAgreements(): Promise<{ items: AgreementItem[] }> {
  return apiFetch<{ items: AgreementItem[] }>("/api/v1/agreements");
}

export async function fetchLocations(): Promise<{ items: LocationItem[] }> {
  return apiFetch<{ items: LocationItem[] }>("/api/v1/locations");
}

export async function fetchDepartments(): Promise<{
  items: Array<{ id: number; name: string; code?: string; is_active?: boolean }>;
}> {
  return apiFetch("/api/v1/departments");
}

export async function fetchMasterData(category: string): Promise<{ items: MasterDataItem[] }> {
  return apiFetch<{ items: MasterDataItem[] }>(
    `/api/v1/master-data?category=${encodeURIComponent(category)}`
  );
}

export async function createMasterData(payload: {
  category: string;
  code: string;
  label: string;
  is_active?: boolean;
  auto_create_telegram_topic?: boolean;
}): Promise<MasterDataItem> {
  return apiFetch<MasterDataItem>("/api/v1/master-data", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateMasterData(
  itemId: number,
  payload: { label?: string; is_active?: boolean; auto_create_telegram_topic?: boolean }
): Promise<MasterDataItem> {
  return apiFetch<MasterDataItem>(`/api/v1/master-data/${itemId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function fetchDeletedMasterData(
  category?: string
): Promise<{ items: DeletedMasterDataItem[] }> {
  const result = await apiFetch<{ items: DeletedMasterDataItem[] }>("/api/v1/master-data/deleted");
  if (!category) return result;
  return {
    items: (result.items || []).filter((item) => item.category === category),
  };
}

export async function softDeleteMasterData(itemId: number): Promise<void> {
  await apiFetch(`/api/v1/master-data/${itemId}`, { method: "DELETE" });
}

export async function restoreMasterData(itemId: number): Promise<DeletedMasterDataItem> {
  return apiFetch<DeletedMasterDataItem>(`/api/v1/master-data/${itemId}/restore`, {
    method: "POST",
  });
}

export async function fetchTelegramChannels(): Promise<{
  items: TelegramChannelItem[];
  default_chat_id?: string;
  bot_configured?: boolean;
}> {
  return apiFetch("/api/v1/telegram/channels");
}

export async function createTelegramChannel(payload: {
  job_category: string;
  chat_id: string;
  topic_thread_id?: number | null;
  description?: string;
  is_active?: boolean;
}): Promise<TelegramChannelItem> {
  return apiFetch<TelegramChannelItem>("/api/v1/telegram/channels", {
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
  return apiFetch<TelegramChannelItem>(`/api/v1/telegram/channels/${channelId}`, {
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
  return apiFetch<TelegramChannelItem>("/api/v1/telegram/channels/create-topic", {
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
  return apiFetch("/api/v1/telegram/channels/sync-categories", {
    method: "POST",
  });
}

export async function softDeleteTelegramChannel(channelId: number): Promise<void> {
  await apiFetch(`/api/v1/telegram/channels/${channelId}`, { method: "DELETE" });
}

export async function fetchTelegramDeliveries(filters?: {
  status?: string;
  job_category?: string;
}): Promise<{ items: TelegramDeliveryItem[] }> {
  const qs = new URLSearchParams();
  if (filters?.status) qs.set("status", filters.status);
  if (filters?.job_category) qs.set("job_category", filters.job_category);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch(`/api/v1/telegram/deliveries${suffix}`);
}

export async function retryTelegramDelivery(deliveryId: number): Promise<TelegramDeliveryItem> {
  return apiFetch<TelegramDeliveryItem>(`/api/v1/telegram/deliveries/${deliveryId}/retry`, {
    method: "POST",
  });
}

export async function aiGenerateJobContent(payload: {
  title: string;
  department?: string;
  experience_years?: number;
  employment_type?: string;
  province_city?: string;
  key_skills?: string[];
  notes?: string;
  mode?: "both" | "description" | "requirements";
}): Promise<AiJobFormResult> {
  return apiFetch<AiJobFormResult>("/api/v1/ai/jobs/generate", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function aiParseJobFiles(formData: FormData): Promise<AiJobFormResult> {
  return apiFetch<AiJobFormResult>("/api/v1/ai/jobs/parse-files", {
    method: "POST",
    body: formData,
  });
}

export const DEMO_CLIENTS: ClientItem[] = [
  {
    id: 1,
    code: "CLI-001",
    name: "Wing Digital",
    industry: "FinTech",
    status: "active",
    address: "Preah Monivong Blvd, Phnom Penh",
    contact_person: "Sophea Chea",
    contact_phone: "+855 12 456 789",
    contact_position: "Head of Talent Acquisition",
    contacts: [
      {
        id: 101,
        client_id: 1,
        name: "Sophea Chea",
        phone: "+855 12 456 789",
        title: "Head of Talent Acquisition",
        is_primary: true,
      },
      {
        id: 102,
        client_id: 1,
        name: "Vannak Sok",
        phone: "+855 16 778 900",
        title: "Engineering Manager",
        is_primary: false,
      },
    ],
  },
  {
    id: 2,
    code: "CLI-002",
    name: "Mekong Cloud",
    industry: "Cloud & SaaS",
    status: "active",
    address: "Sisowath Quay, Tech Hub Floor 8, Phnom Penh",
    contact_person: "Virak Noun",
    contact_phone: "+855 17 902 340",
    contact_position: "VP of Engineering",
    contacts: [
      {
        id: 201,
        client_id: 2,
        name: "Virak Noun",
        phone: "+855 17 902 340",
        title: "VP of Engineering",
        is_primary: true,
      },
      {
        id: 202,
        client_id: 2,
        name: "Channy Keo",
        phone: "+855 15 224 190",
        title: "Finance Controller",
        is_primary: false,
      },
    ],
  },
  {
    id: 3,
    code: "CLI-003",
    name: "Bayon Retail",
    industry: "E-Commerce",
    status: "active",
    address: "Russian Federation Blvd, Sen Sok, Phnom Penh",
    contact_person: "Kalyan Meas",
    contact_phone: "+855 98 331 210",
    contact_position: "HR Business Partner",
    contacts: [
      {
        id: 301,
        client_id: 3,
        name: "Kalyan Meas",
        phone: "+855 98 331 210",
        title: "HR Business Partner",
        is_primary: true,
      },
      {
        id: 302,
        client_id: 3,
        name: "Visal Lim",
        phone: "+855 11 540 882",
        title: "Product Design Lead",
        is_primary: false,
      },
    ],
  },
];

export const DEMO_AGREEMENTS: AgreementItem[] = [
  {
    id: 1,
    agreement_code: "AGR-001",
    client_id: 1,
    status: "active",
    fee_type: "percentage",
    fee_value: 20,
    currency: "USD",
  },
  {
    id: 2,
    agreement_code: "AGR-002",
    client_id: 2,
    status: "active",
    fee_type: "percentage",
    fee_value: 18,
    currency: "USD",
  },
  {
    id: 3,
    agreement_code: "AGR-003",
    client_id: 3,
    status: "active",
    fee_type: "fixed",
    fee_value: 3500,
    currency: "USD",
  },
];

export const DEMO_LOCATIONS: LocationItem[] = [
  {
    id: 1,
    province_city: "Phnom Penh",
    district: "Chamkar Mon",
    address_detail: "Preah Norodom Blvd, Tonle Bassac",
    is_active: true,
  },
  {
    id: 2,
    province_city: "Phnom Penh",
    district: "Daun Penh",
    address_detail: "Sisowath Quay, Tech Hub Floor 8",
    is_active: true,
  },
  {
    id: 3,
    province_city: "Siem Reap",
    district: "Krong Siem Reap",
    address_detail: "Charles De Gaulle Ave, Operations Hub",
    is_active: true,
  },
];

export const DEMO_JOBS: JobItem[] = [
  {
    id: 101,
    job_code: "JOB-001",
    client_id: 1,
    agreement_id: 1,
    title: "Senior Backend Engineer (Python / Flask)",
    department: "Tech & Engineering",
    employment_type: "full_time",
    headcount: 2,
    filled_count: 1,
    allow_overfill: false,
    salary_min: 1800,
    salary_max: 2600,
    currency: "USD",
    location_id: 1,
    province_city: "Phnom Penh",
    district: "Chamkar Mon",
    address_detail: "Preah Norodom Blvd, Tonle Bassac",
    location: "Phnom Penh · Chamkar Mon",
    experience_years: 4,
    gender: "both",
    education_level: "bachelor",
    language_skills: [
      { language: "Khmer", level: "Native" },
      { language: "English", level: "Fluent" },
    ],
    required_skills: ["Python", "Flask", "PostgreSQL", "Docker"],
    priority: "high",
    expected_joining_date: null,
    deadline: null,
    description:
      "Design scalable REST APIs, maintain SQLAlchemy data pipelines, and collaborate across product squads.",
    status: "open",
    is_public: true,
    created_at: "2026-11-28T09:00:00Z",
    updated_at: "2026-12-01T10:00:00Z",
  },
  {
    id: 102,
    job_code: "JOB-002",
    client_id: 2,
    agreement_id: 2,
    title: "Product Designer (UI Systems)",
    department: "Product & Design",
    employment_type: "full_time",
    headcount: 1,
    filled_count: 0,
    allow_overfill: false,
    salary_min: 1400,
    salary_max: 2100,
    currency: "USD",
    location_id: 2,
    province_city: "Phnom Penh",
    district: "Daun Penh",
    address_detail: "Sisowath Quay, Tech Hub Floor 8",
    location: "Phnom Penh · Daun Penh",
    experience_years: 3,
    gender: "both",
    education_level: "bachelor",
    language_skills: [{ language: "English", level: "Fluent" }],
    required_skills: ["Figma", "Design Systems", "TypeScript"],
    priority: "medium",
    expected_joining_date: null,
    deadline: null,
    description:
      "Lead interactive design tokens, prototypes, and accessibility standards across web dashboards.",
    status: "pending_approval",
    is_public: false,
    created_at: "2026-11-30T11:30:00Z",
    updated_at: "2026-12-02T14:20:00Z",
  },
  {
    id: 103,
    job_code: "JOB-003",
    client_id: 3,
    agreement_id: 3,
    title: "Supply Chain Operations Lead",
    department: "Operations",
    employment_type: "full_time",
    headcount: 1,
    filled_count: 0,
    allow_overfill: false,
    salary_min: 1500,
    salary_max: 2200,
    currency: "USD",
    location_id: 3,
    province_city: "Siem Reap",
    district: "Krong Siem Reap",
    address_detail: "Charles De Gaulle Ave, Operations Hub",
    location: "Siem Reap · Krong Siem Reap",
    experience_years: 5,
    gender: "both",
    education_level: "master",
    language_skills: [
      { language: "Khmer", level: "Native" },
      { language: "English", level: "Business" },
      { language: "Chinese (Mandarin)", level: "Conversational" },
    ],
    required_skills: ["Logistics", "ERP", "Team Leadership"],
    priority: "urgent",
    expected_joining_date: null,
    deadline: null,
    description:
      "Oversee regional fulfillment operations, vendor SLAs, and warehouse automation rollout.",
    status: "draft",
    is_public: false,
    created_at: "2026-12-01T08:15:00Z",
    updated_at: "2026-12-02T16:45:00Z",
  },
];

export const DEMO_PUBLIC_JOBS: PublicJobItem[] = [
  {
    id: 101,
    job_code: "JOB-2026-0101",
    title: "Senior Backend Engineer (Python / Flask)",
    department: "Tech & Engineering",
    employment_type: "full_time",
    location_id: 1,
    province_city: "Phnom Penh",
    district: "Chamkar Mon",
    address_detail: "Preah Norodom Blvd, Tonle Bassac",
    location: "Phnom Penh · Chamkar Mon",
    experience_years: 4,
    required_skills: ["Python", "Flask", "PostgreSQL", "Docker", "REST APIs"],
    salary_min: 1800,
    salary_max: 2600,
    currency: "USD",
    description:
      "Design scalable REST APIs, maintain SQLAlchemy data pipelines, and collaborate across FinTech product squads.\n\nJob Requirements:\n- 4+ years building production Python services with Flask or FastAPI\n- Strong PostgreSQL query optimization & schema migration experience\n- Experience with Docker, CI/CD, and automated unit testing",
    deadline: "2026-12-31",
    status: "open",
  },
  {
    id: 104,
    job_code: "JOB-2026-0104",
    title: "Full-Stack Product Engineer (Next.js / TypeScript)",
    department: "Tech & Engineering",
    employment_type: "full_time",
    location_id: 2,
    province_city: "Phnom Penh",
    district: "Daun Penh",
    address_detail: "Sisowath Quay, Tech Hub Floor 8",
    location: "Phnom Penh · Daun Penh",
    experience_years: 3,
    required_skills: ["TypeScript", "React", "Next.js", "Tailwind CSS", "Node.js"],
    salary_min: 1500,
    salary_max: 2300,
    currency: "USD",
    description:
      "Build high-craft web applications, reusable design-system components, and responsive client portals.\n\nJob Requirements:\n- 3+ years with React and TypeScript in production\n- Familiarity with Next.js App Router, REST APIs, and accessibility\n- Strong product sensibility and clean component architecture",
    deadline: "2027-01-15",
    status: "open",
  },
  {
    id: 105,
    job_code: "JOB-2026-0105",
    title: "Senior Financial Controller",
    department: "Finance & Accounting",
    employment_type: "full_time",
    location_id: 1,
    province_city: "Phnom Penh",
    district: "Toul Kork",
    address_detail: "Street 315, Corporate Tower",
    location: "Phnom Penh · Toul Kork",
    experience_years: 5,
    required_skills: ["IFRS", "Tax Compliance", "Budgeting", "ERP", "Audit"],
    salary_min: 2000,
    salary_max: 2900,
    currency: "USD",
    description:
      "Lead monthly close, Cambodia tax filings, cash-flow forecasting, and board financial reporting for a fast-growing SaaS group.\n\nJob Requirements:\n- Bachelor's or Master's in Accounting/Finance; ACCA/CPA preferred\n- 5+ years managing full-cycle accounting and external audits\n- Fluent English and Khmer for regulatory & executive communication",
    deadline: "2027-01-20",
    status: "in_progress",
  },
  {
    id: 106,
    job_code: "JOB-2026-0106",
    title: "Product Designer (Design Systems & UX)",
    department: "Product & Design",
    employment_type: "full_time",
    location_id: 2,
    province_city: "Phnom Penh",
    district: "Doun Penh",
    address_detail: "Riverside Innovation Loft",
    location: "Phnom Penh · Doun Penh",
    experience_years: 3,
    required_skills: ["Figma", "Design Systems", "User Research", "Prototyping"],
    salary_min: 1300,
    salary_max: 1950,
    currency: "USD",
    description:
      "Own end-to-end UX discovery, high-fidelity Figma component libraries, and usability testing across B2B workflows.\n\nJob Requirements:\n- Portfolio demonstrating B2B or SaaS product design impact\n- Mastery of Figma variables, auto-layout, and design tokens\n- Collaborative mindset working closely with engineers",
    deadline: "2026-12-28",
    status: "open",
  },
  {
    id: 107,
    job_code: "JOB-2026-0107",
    title: "Regional Operations & Logistics Coordinator",
    department: "Operations & Supply Chain",
    employment_type: "full_time",
    location_id: 3,
    province_city: "Siem Reap",
    district: "Krong Siem Reap",
    address_detail: "Charles De Gaulle Ave, Operations Hub",
    location: "Siem Reap · Krong Siem Reap",
    experience_years: 2,
    required_skills: ["Supply Chain", "Vendor SLA", "Inventory", "Excel"],
    salary_min: 950,
    salary_max: 1400,
    currency: "USD",
    description:
      "Coordinate regional warehouse dispatch, carrier SLAs, and inventory accuracy across northern Cambodia hubs.\n\nJob Requirements:\n- 2+ years in logistics, fulfillment, or retail operations\n- Strong analytical tracking in Excel or ERP systems\n- Comfortable coordinating cross-provincial teams",
    deadline: "2027-01-10",
    status: "open",
  },
  {
    id: 108,
    job_code: "JOB-2026-0108",
    title: "Enterprise B2B Sales Executive",
    department: "Sales & Business Development",
    employment_type: "contract",
    location_id: 4,
    province_city: "Preah Sihanouk",
    district: "Krong Preah Sihanouk",
    address_detail: "Ekareach St, Commercial Plaza",
    location: "Preah Sihanouk · Krong Preah Sihanouk",
    experience_years: 3,
    required_skills: ["B2B Sales", "Account Management", "Proposal Writing", "CRM"],
    salary_min: 1100,
    salary_max: 1700,
    currency: "USD",
    description:
      "Grow commercial partnerships along the coastal corridor, manage client onboarding, and deliver quarterly revenue targets.\n\nJob Requirements:\n- 3+ years in B2B account management or enterprise sales\n- Track record of closing service agreements and retaining key accounts\n- English & Khmer fluency; Mandarin is a strong plus",
    deadline: "2027-01-30",
    status: "open",
  },
];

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

export const BLOG_CATEGORIES = {
  company_activity: "Company Activity",
  csr: "CSR",
} as const;

export type BlogCategory = keyof typeof BLOG_CATEGORIES;
export type BlogPostInput = {
  title: string;
  category: BlogCategory;
  summary: string;
  body: string;
  cover_url: string | null;
  author_name: string | null;
  status: "draft" | "published";
};
export type BlogPostSummary = Omit<BlogPostInput, "body"> & {
  id: number;
  published_at: string | null;
};
export type BlogPost = BlogPostSummary & Pick<BlogPostInput, "body">;

const ADMIN_BLOG = "/api/v1/admin/blog/posts";
const PUBLIC_BLOG = "/api/v1/public/blog/posts";
export const BLOG_PAGE_SIZE = 10;

export function fetchBlogPosts(page: number, category: BlogCategory | "", admin = false, signal?: AbortSignal, options?: {
  pageSize?: number;
  search?: string;
  status?: BlogPostInput["status"] | "";
}) {
  const params = new URLSearchParams({ page: String(page) });
  if (category) params.set("category", category);
  if (admin && options) {
    if (options.pageSize !== undefined) params.set("per_page", String(options.pageSize));
    if (options.search?.trim()) params.set("q", options.search.trim());
    if (options.status) params.set("status", options.status);
  }
  return apiFetch<{ items: BlogPostSummary[]; total: number; status_counts?: Record<BlogPostInput["status"], number> }>(
    `${admin ? ADMIN_BLOG : PUBLIC_BLOG}?${params}`, { signal, cache: "no-store" }
  );
}

export function fetchBlogPost(id: number | string, admin = false, signal?: AbortSignal) {
  return apiFetch<BlogPost>(`${admin ? ADMIN_BLOG : PUBLIC_BLOG}/${encodeURIComponent(id)}`, {
    signal, cache: "no-store",
  });
}

export function saveBlogPost(payload: BlogPostInput, id?: number) {
  return apiFetch<BlogPost>(id === undefined ? ADMIN_BLOG : `${ADMIN_BLOG}/${id}`, {
    method: id === undefined ? "POST" : "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deleteBlogPost(id: number) {
  return apiFetch<void>(`${ADMIN_BLOG}/${id}`, { method: "DELETE" });
}
