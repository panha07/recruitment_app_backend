import { ApiError, apiFetch, apiPath, getStoredToken } from "./client";
import type { LanguageSkill } from "./jobs";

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

export async function uploadCandidateDocument(
  candidateId: number,
  file: File,
  docType = "cv"
): Promise<CandidateDocumentItem> {
  const form = new FormData();
  form.append("file", file);
  form.append("doc_type", docType);
  return apiFetch<CandidateDocumentItem>(`/candidates/${candidateId}/documents`, {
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
  const res = await fetch(apiPath(downloadPath), { headers });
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

export async function fetchCandidates(filters?: {
  q?: string;
  status?: string;
}): Promise<{ items: CandidateItem[] }> {
  const qs = new URLSearchParams();
  if (filters?.q) qs.set("q", filters.q);
  if (filters?.status) qs.set("status", filters.status);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<{ items: CandidateItem[] }>(`/candidates${suffix}`);
}

export async function fetchDeletedCandidates(): Promise<{ items: DeletedCandidateItem[] }> {
  return apiFetch<{ items: DeletedCandidateItem[] }>("/candidates/deleted");
}

export async function createCandidate(payload: CandidatePayload): Promise<CandidateItem> {
  return apiFetch<CandidateItem>("/candidates", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateCandidate(
  candidateId: number,
  payload: Partial<CandidatePayload>
): Promise<CandidateItem> {
  return apiFetch<CandidateItem>(`/candidates/${candidateId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function softDeleteCandidate(candidateId: number): Promise<void> {
  await apiFetch(`/candidates/${candidateId}`, { method: "DELETE" });
}

export async function restoreCandidate(candidateId: number): Promise<void> {
  await apiFetch(`/candidates/${candidateId}/restore`, { method: "POST" });
}
