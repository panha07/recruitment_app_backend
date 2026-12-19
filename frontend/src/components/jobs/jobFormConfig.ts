import type {
  AgreementItem,
  ClientItem,
  JobItem,
  LanguageSkill,
  LocationItem,
} from "@/lib/api";
import { splitJdAndJr } from "@/lib/jobHelpers";
import type { ConfirmTone } from "../ConfirmModal";

export type JobTab = "all" | "open" | "pending_approval" | "draft" | "offline" | "deleted";

export interface PendingConfirmAction {
  title: string;
  description: string;
  confirmLabel: string;
  tone: ConfirmTone;
  icon: "alert" | "restore" | "offline" | "check";
  run: () => Promise<void>;
}

export const EDUCATION_LEVELS = [
  { value: "", label: "Any / Not specified", sub: "Open to all academic levels" },
  { value: "high_school", label: "High School / Diploma", sub: "Secondary completion or vocational" },
  { value: "associate", label: "Associate Degree", sub: "2-year college qualification" },
  { value: "bachelor", label: "Bachelor's Degree", sub: "Undergraduate university degree" },
  { value: "master", label: "Master's Degree", sub: "Graduate / MBA qualification" },
  { value: "doctorate", label: "Doctorate (PhD)", sub: "Doctoral research qualification" },
] as const;

export const LANGUAGE_OPTIONS = [
  "Khmer",
  "English",
  "Chinese (Mandarin)",
  "Japanese",
  "Korean",
  "French",
  "Thai",
  "Vietnamese",
];

export const LANGUAGE_LEVELS = [
  { value: "Basic", label: "Basic", sub: "Elementary reading & greeting" },
  { value: "Conversational", label: "Conversational", sub: "Daily spoken communication" },
  { value: "Business", label: "Business", sub: "Meetings, email & reporting" },
  { value: "Fluent", label: "Fluent", sub: "Full professional working proficiency" },
  { value: "Native", label: "Native / Bilingual", sub: "Mother tongue fluency" },
];

export const DEFAULT_JOB_CATEGORIES = [
  "Tech & Engineering",
  "Product & Design",
  "Sales & Business Development",
  "Marketing & Growth",
  "Finance & Accounting",
  "Human Resources",
  "Operations & Supply Chain",
  "Customer Support",
  "Healthcare & Medical",
  "Hospitality & F&B",
  "Legal & Compliance",
  "Construction & Real Estate",
];

export interface JobFormState {
  client_id: number;
  agreement_id: number;
  title: string;
  department: string;
  employment_type: string;
  priority: string;
  headcount: number;
  experience_years: number;
  gender: string;
  show_gender_public: boolean;
  education_level: string;
  language_skills: LanguageSkill[];
  salary_min: string;
  salary_max: string;
  currency: string;
  location_id: string;
  province_city: string;
  district: string;
  address_detail: string;
  skillsText: string;
  description: string;
  requirements: string;
  is_public: boolean;
}

export interface StoredJobDraft {
  form: JobFormState;
  savedAt: string;
}

export function hasJobDraftContent(draft: StoredJobDraft | null | undefined): boolean {
  if (!draft?.form) return false;
  const f = draft.form;
  return Boolean(
    f.title?.trim() ||
      f.description?.trim() ||
      f.requirements?.trim() ||
      f.salary_min?.trim() ||
      f.salary_max?.trim() ||
      f.district?.trim() ||
      f.address_detail?.trim()
  );
}

export function jobToFormState(job: JobItem): JobFormState {
  const parsedText = splitJdAndJr(job.description || "");
  return {
    client_id: job.client_id,
    agreement_id: job.agreement_id,
    title: job.title,
    department: job.department,
    employment_type: job.employment_type,
    priority: job.priority,
    headcount: job.headcount,
    experience_years: job.experience_years,
    gender: job.gender || "both",
    show_gender_public: job.show_gender_public ?? true,
    education_level: job.education_level || "",
    language_skills: job.language_skills?.length
      ? job.language_skills.map((ls) => ({ ...ls }))
      : [],
    salary_min: job.salary_min != null ? String(job.salary_min) : "",
    salary_max: job.salary_max != null ? String(job.salary_max) : "",
    currency: job.currency || "USD",
    location_id: job.location_id != null ? String(job.location_id) : "",
    province_city: job.province_city || "",
    district: job.district || "",
    address_detail: job.address_detail || "",
    skillsText: job.required_skills.join(", "),
    description: parsedText.description,
    requirements: parsedText.requirements,
    is_public: job.is_public,
  };
}

export function defaultJobForm(
  clients: ClientItem[],
  agreements: AgreementItem[],
  locations: LocationItem[]
): JobFormState {
  const firstClient = clients[0]?.id ?? 0;
  const firstAgreement =
    agreements.find((a) => a.client_id === firstClient && a.status === "active")?.id ??
    agreements[0]?.id ??
    0;
  const firstLoc = locations[0];
  return {
    client_id: firstClient,
    agreement_id: firstAgreement,
    title: "",
    department: "Tech & Engineering",
    employment_type: "full_time",
    priority: "medium",
    headcount: 1,
    experience_years: 2,
    gender: "both",
    show_gender_public: true,
    education_level: "bachelor",
    language_skills: [
      { language: "Khmer", level: "Native" },
      { language: "English", level: "Fluent" },
    ],
    salary_min: "1200",
    salary_max: "2000",
    currency: "USD",
    location_id: firstLoc ? String(firstLoc.id) : "",
    province_city: firstLoc?.province_city ?? "Phnom Penh",
    district: firstLoc?.district ?? "",
    address_detail: firstLoc?.address_detail ?? "",
    skillsText: "Python, TypeScript, SQL",
    description: "",
    requirements: "",
    is_public: true,
  };
}
