import { apiFetch } from "./client";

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

export async function fetchInterviews(): Promise<{ items: InterviewItem[] }> {
  return apiFetch<{ items: InterviewItem[] }>("/interviews");
}

export async function fetchDeletedInterviews(): Promise<{ items: DeletedInterviewItem[] }> {
  return apiFetch<{ items: DeletedInterviewItem[] }>("/interviews/deleted");
}

export async function createInterview(payload: InterviewCreatePayload): Promise<InterviewItem> {
  return apiFetch<InterviewItem>("/interviews", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateInterview(
  interviewId: number,
  payload: InterviewUpdatePayload
): Promise<InterviewItem> {
  return apiFetch<InterviewItem>(`/interviews/${interviewId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function addInterviewFeedback(
  interviewId: number,
  payload: InterviewFeedbackPayload
): Promise<InterviewItem> {
  return apiFetch<InterviewItem>(`/interviews/${interviewId}/feedback`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function softDeleteInterview(interviewId: number): Promise<void> {
  await apiFetch(`/interviews/${interviewId}`, { method: "DELETE" });
}

export async function restoreInterview(interviewId: number): Promise<InterviewItem> {
  return apiFetch<InterviewItem>(`/interviews/${interviewId}/restore`, {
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
  }>("/applications/kanban");
}

export async function createApplication(payload: {
  job_id: number;
  candidate_id: number;
  assigned_recruiter_id?: number | null;
  evaluation_notes?: string;
  internal_notes?: string;
}): Promise<KanbanApplication> {
  return apiFetch<KanbanApplication>("/applications", {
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
  return apiFetch<KanbanApplication>(`/applications/${applicationId}/transition`, {
    method: "POST",
    body: JSON.stringify({ stage, notes, reason }),
  });
}

export async function fetchApplication(applicationId: number): Promise<ApplicationDetail> {
  return apiFetch<ApplicationDetail>(`/applications/${applicationId}`);
}

export async function fetchApplications(): Promise<{ items: KanbanApplication[] }> {
  return apiFetch<{ items: KanbanApplication[] }>("/applications");
}
