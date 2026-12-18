import { apiFetch } from "./client";
import type { TelegramTopicSyncResult } from "./operations";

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
  show_gender_public?: boolean;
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

export interface LocationItem {
  id: number;
  province_city: string;
  district: string;
  address_detail: string;
  full_address?: string;
  is_active: boolean;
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
  show_gender_public?: boolean;
  education_level?: string;
  language_skills?: LanguageSkill[];
  required_skills?: string[];
  priority?: string;
  description?: string;
  is_public?: boolean;
}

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
  return apiFetch<{ items: JobItem[] }>(`/jobs${suffix}`);
}

export async function fetchDeletedJobs(): Promise<{ items: DeletedJobItem[] }> {
  return apiFetch<{ items: DeletedJobItem[] }>("/jobs/deleted");
}

export async function createJob(payload: JobCreatePayload): Promise<JobItem> {
  return apiFetch<JobItem>("/jobs", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateJob(
  jobId: number,
  payload: Partial<JobCreatePayload> & { status?: string }
): Promise<JobItem> {
  return apiFetch<JobItem>(`/jobs/${jobId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function submitJobForApproval(jobId: number): Promise<JobItem> {
  return apiFetch<JobItem>(`/jobs/${jobId}/submit`, {
    method: "POST",
  });
}

export async function approveJob(jobId: number): Promise<JobItem> {
  return apiFetch<JobItem>(`/jobs/${jobId}/approve`, {
    method: "POST",
  });
}

export async function takeJobOffline(jobId: number): Promise<JobItem> {
  return apiFetch<JobItem>(`/jobs/${jobId}/offline`, {
    method: "POST",
  });
}

export async function reopenJob(jobId: number): Promise<JobItem> {
  return apiFetch<JobItem>(`/jobs/${jobId}/reopen`, {
    method: "POST",
  });
}

export async function softDeleteJob(jobId: number) {
  return apiFetch(`/jobs/${jobId}`, {
    method: "DELETE",
  });
}

export async function restoreJob(jobId: number) {
  return apiFetch(`/jobs/${jobId}/restore`, {
    method: "POST",
  });
}

export async function fetchLocations(): Promise<{ items: LocationItem[] }> {
  return apiFetch<{ items: LocationItem[] }>("/locations");
}

export async function fetchDepartments(): Promise<{
  items: Array<{ id: number; name: string; code?: string; is_active?: boolean }>;
}> {
  return apiFetch("/departments");
}

export async function fetchMasterData(category: string): Promise<{ items: MasterDataItem[] }> {
  return apiFetch<{ items: MasterDataItem[] }>(
    `/master-data?category=${encodeURIComponent(category)}`
  );
}

export async function createMasterData(payload: {
  category: string;
  code: string;
  label: string;
  is_active?: boolean;
  auto_create_telegram_topic?: boolean;
}): Promise<MasterDataItem> {
  return apiFetch<MasterDataItem>("/master-data", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateMasterData(
  itemId: number,
  payload: { label?: string; is_active?: boolean; auto_create_telegram_topic?: boolean }
): Promise<MasterDataItem> {
  return apiFetch<MasterDataItem>(`/master-data/${itemId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function fetchDeletedMasterData(
  category?: string
): Promise<{ items: DeletedMasterDataItem[] }> {
  const result = await apiFetch<{ items: DeletedMasterDataItem[] }>("/master-data/deleted");
  if (!category) return result;
  return {
    items: (result.items || []).filter((item) => item.category === category),
  };
}

export async function softDeleteMasterData(itemId: number): Promise<void> {
  await apiFetch(`/master-data/${itemId}`, { method: "DELETE" });
}

export async function restoreMasterData(itemId: number): Promise<DeletedMasterDataItem> {
  return apiFetch<DeletedMasterDataItem>(`/master-data/${itemId}/restore`, {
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
  return apiFetch<AiJobFormResult>("/ai/jobs/generate", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function aiParseJobFiles(formData: FormData): Promise<AiJobFormResult> {
  return apiFetch<AiJobFormResult>("/ai/jobs/parse-files", {
    method: "POST",
    body: formData,
  });
}
