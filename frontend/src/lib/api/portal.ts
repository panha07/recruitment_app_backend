import {
  AuthUser,
  apiFetch,
  getStoredToken,
  getStoredUser,
  setAuthSession,
} from "./client";
import type {
  CandidateDocumentItem,
  CandidateItem,
  CandidatePayload,
} from "./candidates";
import type { LanguageSkill } from "./jobs";
import type { InterviewItem } from "./pipeline";

export interface CandidatePortalJob {
  id: number;
  uuid?: string;
  job_code: string;
  title: string;
  department: string;
  employment_type: string;
  headcount?: number;
  gender?: string | null;
  show_gender_public?: boolean;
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
  job_uuid?: string | null;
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

export interface PublicJobsFacets {
  total_open: number;
  departments: Record<string, number>;
  employment_types: Record<string, number>;
}

export interface PublicJobsResponse {
  items: PublicJobItem[];
  total?: number;
  page?: number;
  page_size?: number;
  pages?: number;
  facets?: PublicJobsFacets;
}

export async function fetchPublicJobs(filters?: {
  location?: string;
  province_city?: string;
  district?: string;
  department?: string;
  employment_type?: string;
  exp_band?: string;
  min_salary?: number;
  q?: string;
  sort?: string;
  page?: number;
  page_size?: number;
  include_facets?: boolean;
  signal?: AbortSignal;
}): Promise<PublicJobsResponse> {
  const qs = new URLSearchParams();
  if (filters?.location) qs.set("location", filters.location);
  if (filters?.province_city && filters.province_city !== "all") {
    qs.set("province_city", filters.province_city);
  }
  if (filters?.district && filters.district !== "all") qs.set("district", filters.district);
  if (filters?.department && filters.department !== "all") {
    qs.set("department", filters.department);
  }
  if (filters?.employment_type && filters.employment_type !== "all") {
    qs.set("employment_type", filters.employment_type);
  }
  if (filters?.exp_band && filters.exp_band !== "all") qs.set("exp_band", filters.exp_band);
  if (filters?.min_salary && filters.min_salary > 0) {
    qs.set("min_salary", String(filters.min_salary));
  }
  if (filters?.q?.trim()) qs.set("q", filters.q.trim());
  if (filters?.sort) qs.set("sort", filters.sort);
  if (filters?.page !== undefined) qs.set("page", String(filters.page));
  if (filters?.page_size !== undefined) qs.set("page_size", String(filters.page_size));
  if (filters?.include_facets) qs.set("include_facets", "1");
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<PublicJobsResponse>(`/public/jobs${suffix}`, { signal: filters?.signal });
}

export async function fetchPublicJob(
  jobId: number | string,
  signal?: AbortSignal
): Promise<PublicJobItem> {
  return apiFetch<PublicJobItem>(`/public/jobs/${jobId}`, { signal });
}

export async function fetchCandidatePortalProfile(): Promise<CandidateItem> {
  return apiFetch<CandidateItem>("/portal/candidate/profile");
}

export async function updateCandidatePortalProfile(
  payload: Partial<CandidatePayload>
): Promise<CandidateItem> {
  const updated = await apiFetch<CandidateItem>("/portal/candidate/profile", {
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
  return apiFetch<{ items: CandidatePortalJob[] }>("/portal/candidate/jobs");
}

export async function fetchCandidateApplications(signal?: AbortSignal): Promise<{
  items: CandidatePortalApplication[];
}> {
  return apiFetch<{ items: CandidatePortalApplication[] }>(
    "/portal/candidate/applications",
    { signal }
  );
}

export async function fetchCandidateInterviews(): Promise<{ items: InterviewItem[] }> {
  return apiFetch<{ items: InterviewItem[] }>("/portal/candidate/interviews");
}

export async function fetchCandidatePortalDocuments(): Promise<{
  items: CandidateDocumentItem[];
}> {
  return apiFetch<{ items: CandidateDocumentItem[] }>("/portal/candidate/documents");
}

export async function uploadCandidatePortalDocument(
  file: File,
  docType = "cv"
): Promise<CandidateDocumentItem> {
  const form = new FormData();
  form.append("file", file);
  form.append("doc_type", docType);
  return apiFetch<CandidateDocumentItem>("/portal/candidate/documents", {
    method: "POST",
    body: form,
  });
}

export async function applyToCandidateJob(
  jobRef: number | string,
  notes?: string
): Promise<CandidatePortalApplication> {
  const payload =
    typeof jobRef === "number" || /^\d+$/.test(String(jobRef).trim())
      ? { job_id: Number(jobRef) }
      : { job_uuid: String(jobRef).trim() };
  return apiFetch<CandidatePortalApplication>("/portal/candidate/applications", {
    method: "POST",
    body: JSON.stringify({
      ...payload,
      ...(notes?.trim() ? { notes: notes.trim() } : {}),
    }),
  });
}

export async function submitPublicJobApplication(
  jobId: number | string,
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
  }>(`/public/jobs/${jobId}/apply`, {
    method: "POST",
    body: form,
  });
  setAuthSession(res.access_token, res.user, res.refresh_token);
  return res;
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
  return apiFetch("/public/contact", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
