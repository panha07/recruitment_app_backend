"use client";

import { JobIcon } from "./JobIcon";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Building2,
  Check,
  Clock,
  Copy,
  Edit3,
  FileText,
  FileUp,
  GraduationCap,
  Languages,
  MapPin,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import {
  AgreementItem,
  ClientItem,
  DeletedJobItem,
  JobCreatePayload,
  JobItem,
  LanguageSkill,
  LocationItem,
  aiGenerateJobContent,
  aiParseJobFiles,
  approveJob,
  createJob,
  fetchAgreements,
  fetchClients,
  fetchDeletedJobs,
  fetchDepartments,
  fetchJobs,
  fetchLocations,
  fetchMasterData,
  fetchTelegramChannels,
  getStoredUser,
  reopenJob,
  restoreJob,
  softDeleteJob,
  submitJobForApproval,
  takeJobOffline,
  updateJob,
} from "@/lib/api";
import {
  STORAGE_KEYS,
  copyRecord,
  readLocalJson,
  removeLocalValue,
  useCopiedRecord,
  useLocalDraftPresence,
  writeLocalJson,
} from "@/lib/localStore";
import { TableSkeleton } from "./Skeleton";
import {
  BulkActionBar,
  DraftNotice,
  EmptyState,
  FilterTabs,
  FilterToolbar,
  PageHeader,
  PasteCopiedButton,
  PasteCopiedNotice,
  ResumeDraftButton,
  SelectCheckbox,
  useSelection,
} from "./AdminListControls";
import { ConfirmModal, ConfirmTone } from "./ConfirmModal";
import { DataTable, DataTableColumn } from "./DataTable";
import { SearchableSelect } from "./SearchableSelect";
import { AdminPagination, usePagination } from "./AdminPagination";
import {
  CAMBODIA_PROVINCES,
  getDistrictsForProvince,
} from "@/lib/cambodiaLocations";
import { combineJdAndJr, splitJdAndJr } from "@/lib/jobHelpers";
import { DatePeriod, matchesAnyDatePeriod } from "@/lib/dateFilter";

type JobTab = "all" | "open" | "pending_approval" | "draft" | "offline" | "deleted";

interface PendingConfirmAction {
  title: string;
  description: string;
  confirmLabel: string;
  tone: ConfirmTone;
  icon: "alert" | "restore" | "offline" | "check";
  run: () => Promise<void>;
}

const EDUCATION_LEVELS = [
  { value: "", label: "Any / Not specified", sub: "Open to all academic levels" },
  { value: "high_school", label: "High School / Diploma", sub: "Secondary completion or vocational" },
  { value: "associate", label: "Associate Degree", sub: "2-year college qualification" },
  { value: "bachelor", label: "Bachelor's Degree", sub: "Undergraduate university degree" },
  { value: "master", label: "Master's Degree", sub: "Graduate / MBA qualification" },
  { value: "doctorate", label: "Doctorate (PhD)", sub: "Doctoral research qualification" },
] as const;

const LANGUAGE_OPTIONS = [
  "Khmer",
  "English",
  "Chinese (Mandarin)",
  "Japanese",
  "Korean",
  "French",
  "Thai",
  "Vietnamese",
];

const LANGUAGE_LEVELS = [
  { value: "Basic", label: "Basic", sub: "Elementary reading & greeting" },
  { value: "Conversational", label: "Conversational", sub: "Daily spoken communication" },
  { value: "Business", label: "Business", sub: "Meetings, email & reporting" },
  { value: "Fluent", label: "Fluent", sub: "Full professional working proficiency" },
  { value: "Native", label: "Native / Bilingual", sub: "Mother tongue fluency" },
];

const DEFAULT_JOB_CATEGORIES = [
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

interface FormState {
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

interface StoredJobDraft {
  form: FormState;
  savedAt: string;
}

function hasJobDraftContent(draft: StoredJobDraft | null | undefined): boolean {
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

function jobToFormState(job: JobItem): FormState {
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

function defaultForm(
  clients: ClientItem[],
  agreements: AgreementItem[],
  locations: LocationItem[]
): FormState {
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

export function JobsView({
  isLiveConnected,
  onShowToast,
  onOpenAuth,
  onJobsChanged,
  onManageCategories,
}: {
  isLiveConnected: boolean;
  onShowToast: (msg: string) => void;
  onOpenAuth: () => void;
  onJobsChanged?: () => void;
  onManageCategories?: () => void;
}) {
  const [tab, setTab] = useState<JobTab>("all");
  const [search, setSearch] = useState("");
  const [provinceFilter, setProvinceFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [periodFilter, setPeriodFilter] = useState<DatePeriod>("all");

  const [jobs, setJobs] = useState<JobItem[]>([]);
  const [deletedJobs, setDeletedJobs] = useState<DeletedJobItem[]>([]);
  const [clients, setClients] = useState<ClientItem[]>([]);
  const [agreements, setAgreements] = useState<AgreementItem[]>([]);
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [apiCategories, setApiCategories] = useState<Array<{ label: string; badge?: string }>>([]);
  const [categoryDataReady, setCategoryDataReady] = useState(false);
  const [loading, setLoading] = useState(true);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingJob, setEditingJob] = useState<JobItem | null>(null);
  const [form, setForm] = useState<FormState>(() => defaultForm([], [], []));
  const [submitting, setSubmitting] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<PendingConfirmAction | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [draftRestored, setDraftRestored] = useState(false);
  const jobDraftStorageKey = STORAGE_KEYS.jobDraft(getStoredUser()?.id);
  const hasSavedDraft = useLocalDraftPresence<StoredJobDraft>(
    jobDraftStorageKey,
    hasJobDraftContent
  );
  const copiedJob = useCopiedRecord<FormState>(STORAGE_KEYS.copiedJob);

  useEffect(() => {
    if (!drawerOpen || editingJob) return;
    if (hasJobDraftContent({ form, savedAt: "" })) {
      writeLocalJson<StoredJobDraft>(jobDraftStorageKey, {
        form,
        savedAt: new Date().toISOString(),
      });
    }
  }, [drawerOpen, editingJob, form, jobDraftStorageKey]);

  const loadAll = useCallback(async () => {
    if (!isLiveConnected) return;
    await Promise.resolve();
    setLoading(true);
    try {
      const [jobsRes, delRes, cliRes, agrRes, locRes, deptRes, tgRes, categoryRes] = await Promise.all([
        fetchJobs(),
        fetchDeletedJobs().catch(() => ({ items: [] })),
        fetchClients().catch(() => ({ items: [] })),
        fetchAgreements().catch(() => ({ items: [] })),
        fetchLocations().catch(() => ({ items: [] })),
        fetchDepartments().catch(() => ({ items: [] })),
        fetchTelegramChannels().catch(() => ({ items: [] })),
        fetchMasterData("job_department").catch(() => null),
      ]);
      setJobs(jobsRes.items);
      setDeletedJobs(delRes.items);
      if (cliRes.items?.length) setClients(cliRes.items);
      if (agrRes.items?.length) setAgreements(agrRes.items);
      if (locRes.items?.length) setLocations(locRes.items);
      const cats: Array<{ label: string; badge?: string }> = [
        ...(categoryRes?.items || [])
          .filter((item) => item.is_active && item.label)
          .map((item) => ({ label: item.label, badge: "Category" })),
        ...(tgRes.items || [])
          .filter((c) => c.job_category)
          .map((c) => ({ label: c.job_category, badge: "Telegram" })),
        ...(deptRes.items || [])
          .filter((d) => d.name)
          .map((d) => ({ label: d.name, badge: "Dept" })),
      ];
      setApiCategories(cats);
      setCategoryDataReady(categoryRes !== null);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : "Failed to load jobs from API");
    } finally {
      setLoading(false);
    }
  }, [isLiveConnected, onShowToast]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadAll();
    });
    return () => {
      active = false;
    };
  }, [loadAll]);

  const clientMap = useMemo(
    () => new Map(clients.map((c) => [c.id, c.name])),
    [clients]
  );

  const provinceOptions = useMemo(() => {
    const set = new Set<string>(CAMBODIA_PROVINCES.map((p) => p.name));
    jobs.forEach((j) => {
      if (j.province_city) set.add(j.province_city);
    });
    locations.forEach((l) => {
      if (l.province_city) set.add(l.province_city);
    });
    return Array.from(set);
  }, [jobs, locations]);

  const districtOptions = useMemo(() => {
    const set = new Set<string>(getDistrictsForProvince(form.province_city));
    locations.forEach((l) => {
      if (
        l.province_city.toLowerCase() === form.province_city.trim().toLowerCase() &&
        l.district
      ) {
        set.add(l.district);
      }
    });
    if (form.district && !set.has(form.district)) {
      set.add(form.district);
    }
    return Array.from(set);
  }, [form.district, form.province_city, locations]);

  const categoryOptions = useMemo(() => {
    const map = new Map<string, { value: string; label: string; badge?: string }>();
    apiCategories.forEach((c) => {
      if (!map.has(c.label)) {
        map.set(c.label, { value: c.label, label: c.label, badge: c.badge });
      }
    });
    if (!isLiveConnected || !categoryDataReady) {
      DEFAULT_JOB_CATEGORIES.forEach((name) => {
        if (!map.has(name)) map.set(name, { value: name, label: name });
      });
    }
    jobs.forEach((j) => {
      if (j.department && !map.has(j.department)) {
        map.set(j.department, { value: j.department, label: j.department });
      }
    });
    if (form.department && !map.has(form.department)) {
      map.set(form.department, { value: form.department, label: form.department, badge: "Parsed" });
    }
    return Array.from(map.values());
  }, [apiCategories, categoryDataReady, form.department, isLiveConnected, jobs]);

  const periodJobs = useMemo(
    () =>
      jobs.filter((job) =>
        matchesAnyDatePeriod([job.created_at, job.updated_at], periodFilter)
      ),
    [jobs, periodFilter]
  );

  const periodDeletedJobs = useMemo(
    () => deletedJobs.filter((j) => matchesAnyDatePeriod([j.deleted_at], periodFilter)),
    [deletedJobs, periodFilter]
  );

  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return periodJobs.filter((job) => {
      if (tab !== "all" && tab !== "deleted" && job.status !== tab) return false;
      if (provinceFilter !== "all" && job.province_city !== provinceFilter) return false;
      if (priorityFilter !== "all" && job.priority !== priorityFilter) return false;
      if (!q) return true;
      const clientName = clientMap.get(job.client_id) || "";
      return (
        job.title.toLowerCase().includes(q) ||
        job.job_code.toLowerCase().includes(q) ||
        job.department.toLowerCase().includes(q) ||
        clientName.toLowerCase().includes(q) ||
        job.province_city.toLowerCase().includes(q) ||
        job.district.toLowerCase().includes(q) ||
        job.required_skills.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [clientMap, periodJobs, priorityFilter, provinceFilter, search, tab]);

  const filteredDeleted = useMemo(() => {
    const q = search.trim().toLowerCase();
    return periodDeletedJobs.filter((j) => {
      if (!q) return true;
      return (
        (j.title || "").toLowerCase().includes(q) ||
        (j.job_code || "").toLowerCase().includes(q)
      );
    });
  }, [periodDeletedJobs, search]);

  const paginationResetKey = `${tab}|${search}|${provinceFilter}|${priorityFilter}|${periodFilter}`;
  const jobSelection = useSelection(filteredJobs, (job) => job.id, paginationResetKey);
  const deletedJobSelection = useSelection(filteredDeleted, (item) => item.id, paginationResetKey);
  const activeSelection = tab === "deleted" ? deletedJobSelection : jobSelection;
  const jobPagination = usePagination(filteredJobs, { resetKey: paginationResetKey });
  const deletedJobPagination = usePagination(filteredDeleted, { resetKey: paginationResetKey });
  const activePagination = tab === "deleted" ? deletedJobPagination : jobPagination;

  const selectedDraftJobs = jobSelection.selectedItems.filter((j) => j.status === "draft");
  const selectedPendingJobs = jobSelection.selectedItems.filter((j) => j.status === "pending_approval");
  const selectedLiveJobs = jobSelection.selectedItems.filter((j) => j.status === "open" || j.status === "paused");
  const selectedOfflineJobs = jobSelection.selectedItems.filter((j) => j.status === "offline" || j.status === "closed");

  const runBulkJobAction = async (
    targets: JobItem[],
    apiFn: (id: number) => Promise<JobItem>,
    demoStatus: JobItem["status"],
    toastLabel: string
  ) => {
    if (!targets.length) return;
    try {
      if (isLiveConnected) {
        const updatedList = await Promise.all(targets.map((job) => apiFn(job.id)));
        const byId = new Map(updatedList.map((u) => [u.id, u]));
        setJobs((prev) => prev.map((j) => byId.get(j.id) ?? j));
        onJobsChanged?.();
      } else {
        const targetIds = new Set(targets.map((j) => j.id));
        setJobs((prev) =>
          prev.map((j) =>
            targetIds.has(j.id)
              ? { ...j, status: demoStatus, ...(demoStatus === "offline" ? { is_public: false } : {}) }
              : j
          )
        );
      }
      jobSelection.clear();
      onShowToast(`${targets.length} ${targets.length === 1 ? "job" : "jobs"} ${toastLabel}`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : "Bulk update failed");
    }
  };

  const runBulkDeleteJobs = async (targets: JobItem[]) => {
    if (!targets.length) return;
    try {
      if (isLiveConnected) {
        await Promise.all(targets.map((job) => softDeleteJob(job.id)));
        await loadAll();
        onJobsChanged?.();
      } else {
        const targetIds = new Set(targets.map((j) => j.id));
        const now = new Date().toISOString();
        setJobs((prev) => prev.filter((j) => !targetIds.has(j.id)));
        setDeletedJobs((prev) => [
          ...targets.map((job) => ({
            id: job.id,
            job_code: job.job_code,
            title: job.title,
            department: job.department,
            status: job.status,
            deleted_at: now,
          })),
          ...prev,
        ]);
      }
      jobSelection.clear();
      onShowToast(`Moved ${targets.length} ${targets.length === 1 ? "job" : "jobs"} to deleted archive`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : "Bulk delete failed");
    }
  };

  const runBulkRestoreJobs = async (targets: DeletedJobItem[]) => {
    if (!targets.length) return;
    try {
      if (isLiveConnected) {
        await Promise.all(targets.map((item) => restoreJob(item.id)));
        await loadAll();
        onJobsChanged?.();
      } else {
        const targetIds = new Set(targets.map((item) => item.id));
        setDeletedJobs((prev) => prev.filter((d) => !targetIds.has(d.id)));
        await Promise.all(targets.map((item) => handleRestore(item)));
      }
      deletedJobSelection.clear();
      onShowToast(`Restored ${targets.length} ${targets.length === 1 ? "job" : "jobs"}`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : "Bulk restore failed");
    }
  };

  const openCreateDrawer = () => {
    setEditingJob(null);
    setDraftRestored(false);
    setForm(defaultForm(clients, agreements, locations));
    setFormError(null);
    setDrawerOpen(true);
  };

  const copyJobRecord = (job: JobItem) => {
    copyRecord(STORAGE_KEYS.copiedJob, `${job.job_code} · ${job.title}`, jobToFormState(job));
    onShowToast(`Copied "${job.title}" — paste into Create Job to customize`);
  };

  const pasteCopiedJobIntoForm = () => {
    if (!copiedJob?.data) return;
    setDraftRestored(false);
    setForm({
      ...copiedJob.data,
      language_skills: copiedJob.data.language_skills?.map((ls) => ({ ...ls })) ?? [],
    });
    setFormError(null);
    onShowToast(`Pasted "${copiedJob.data.title}" into form`);
  };

  const openCreateWithCopiedJob = () => {
    if (!copiedJob?.data) return;
    setEditingJob(null);
    setDraftRestored(false);
    setForm({
      ...copiedJob.data,
      language_skills: copiedJob.data.language_skills?.map((ls) => ({ ...ls })) ?? [],
    });
    setFormError(null);
    setDrawerOpen(true);
    onShowToast(`Pasted "${copiedJob.data.title}" — customize and save`);
  };

  const resumeDraftDrawer = () => {
    const savedDraft = readLocalJson<StoredJobDraft>(jobDraftStorageKey);
    setEditingJob(null);
    setDraftRestored(true);
    setForm(
      savedDraft?.form && typeof savedDraft.form.title === "string"
        ? savedDraft.form
        : defaultForm(clients, agreements, locations)
    );
    setFormError(null);
    setDrawerOpen(true);
  };

  const discardJobDraft = () => {
    removeLocalValue(jobDraftStorageKey);
    setDraftRestored(false);
    setForm(defaultForm(clients, agreements, locations));
    onShowToast("Job draft discarded");
  };

  const openEditDrawer = (job: JobItem) => {
    setEditingJob(job);
    setForm(jobToFormState(job));
    setFormError(null);
    setDrawerOpen(true);
  };

  const handleLocationPresetChange = (locIdStr: string) => {
    const preset = locations.find((l) => String(l.id) === locIdStr);
    if (!preset) {
      setForm((f) => ({ ...f, location_id: "" }));
      return;
    }
    setForm((f) => ({
      ...f,
      location_id: locIdStr,
      province_city: preset.province_city,
      district: preset.district,
      address_detail: preset.address_detail,
    }));
  };

  const handleClientChange = (clientId: number) => {
    const matchingAgreement =
      agreements.find((a) => a.client_id === clientId && a.status === "active")?.id ??
      agreements[0]?.id ??
      1;
    setForm((f) => ({
      ...f,
      client_id: clientId,
      agreement_id: matchingAgreement,
    }));
  };

  const handleAiGenerate = async () => {
    if (!form.title.trim()) {
      setFormError("Enter a Job Title first before generating JD/JR with AI.");
      return;
    }
    if (!isLiveConnected) {
      setFormError("Connect to the live workspace API to generate JD/JR with AI.");
      return;
    }
    setAiBusy(true);
    setFormError(null);
    const keySkills = form.skillsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      const res = await aiGenerateJobContent({
        title: form.title.trim(),
        department: form.department,
        experience_years: Number(form.experience_years) || 0,
        employment_type: form.employment_type,
        province_city: form.province_city,
        key_skills: keySkills,
        mode: "both",
      });
      const jf = res.job_form;
      setForm((f) => ({
        ...f,
        title: jf.title || f.title,
        department: jf.department || f.department,
        skillsText: jf.required_skills?.length ? jf.required_skills.join(", ") : f.skillsText,
        description: jf.description || f.description,
        requirements: jf.requirements || f.requirements,
      }));
      onShowToast(`Generated JD & JR via ${res.provider || "AI"}`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "AI generation failed");
    } finally {
      setAiBusy(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setAiBusy(true);
    setFormError(null);
    try {
      if (isLiveConnected) {
        const fd = new FormData();
        fd.append("jd_file", file);
        const res = await aiParseJobFiles(fd);
        const jf = res.job_form;
        setForm((f) => ({
          ...f,
          title: jf.title || f.title,
          department: jf.department || f.department,
          employment_type: jf.employment_type || f.employment_type,
          headcount: jf.headcount || f.headcount,
          salary_min: jf.salary_min != null ? String(jf.salary_min) : f.salary_min,
          salary_max: jf.salary_max != null ? String(jf.salary_max) : f.salary_max,
          province_city: jf.province_city || f.province_city,
          district: jf.district || f.district,
          address_detail: jf.address_detail || f.address_detail,
          experience_years: jf.experience_years ?? f.experience_years,
          skillsText: jf.required_skills?.length ? jf.required_skills.join(", ") : f.skillsText,
          priority: jf.priority || f.priority,
          description: jf.description || f.description,
          requirements: jf.requirements || f.requirements,
        }));
        onShowToast(`Parsed "${file.name}" into job form`);
      } else {
        const text = await file.text().catch(() => "");
        const firstLine =
          text
            .split(/\r?\n/)
            .map((l) => l.trim())
            .find(Boolean) || file.name.replace(/\.[^.]+$/, "");
        const splitText = splitJdAndJr(text);
        setForm((f) => ({
          ...f,
          title: f.title || firstLine.slice(0, 80),
          description: splitText.description || `Imported specification from ${file.name}`,
          requirements: splitText.requirements || f.requirements,
        }));
        onShowToast(`Imported "${file.name}" text (sign in for PDF/DOCX AI parsing)`);
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to parse file");
    } finally {
      setAiBusy(false);
    }
  };

  const handleSaveJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      setFormError("Job title is required.");
      return;
    }

    setSubmitting(true);
    setFormError(null);
    const skills = form.skillsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const payload: JobCreatePayload = {
      client_id: Number(form.client_id),
      agreement_id: Number(form.agreement_id),
      title: form.title.trim(),
      department: form.department.trim(),
      employment_type: form.employment_type,
      headcount: Math.max(1, Number(form.headcount) || 1),
      salary_min: form.salary_min ? Number(form.salary_min) : null,
      salary_max: form.salary_max ? Number(form.salary_max) : null,
      currency: form.currency || "USD",
      location_id: form.location_id ? Number(form.location_id) : null,
      province_city: form.province_city.trim(),
      district: form.district.trim(),
      address_detail: form.address_detail.trim(),
      experience_years: Math.max(0, Number(form.experience_years) || 0),
      gender: form.gender || "both",
      show_gender_public: form.show_gender_public,
      education_level: form.education_level,
      language_skills: form.language_skills.filter((ls) => ls.language.trim()),
      required_skills: skills,
      priority: form.priority,
      description: combineJdAndJr(form.description, form.requirements),
      is_public: form.is_public,
    };

    try {
      if (isLiveConnected) {
        if (editingJob) {
          const updated = await updateJob(editingJob.id, payload);
          setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
          onShowToast(`Updated ${updated.job_code}`);
        } else {
          const created = await createJob(payload);
          setJobs((prev) => [created, ...prev]);
          onShowToast(`Created ${created.job_code} (Draft)`);
        }
        onJobsChanged?.();
      } else {
        const now = new Date().toISOString();
        if (editingJob) {
          setJobs((prev) =>
            prev.map((j) =>
              j.id === editingJob.id
                ? {
                  ...j,
                  ...payload,
                  required_skills: skills,
                  salary_min: payload.salary_min ?? null,
                  salary_max: payload.salary_max ?? null,
                  location: [payload.province_city, payload.district].filter(Boolean).join(" · "),
                  updated_at: now,
                }
                : j
            )
          );
          onShowToast(`Updated ${editingJob.job_code}`);
        } else {
          const nextNum = jobs.length + 1;
          const created: JobItem = {
            id: Date.now(),
            job_code: `JOB-00${nextNum}`,
            client_id: payload.client_id,
            agreement_id: payload.agreement_id,
            title: payload.title,
            department: payload.department || "",
            employment_type: payload.employment_type || "full_time",
            headcount: payload.headcount || 1,
            filled_count: 0,
            allow_overfill: false,
            salary_min: payload.salary_min ?? null,
            salary_max: payload.salary_max ?? null,
            currency: payload.currency || "USD",
            location_id: payload.location_id ?? null,
            province_city: payload.province_city || "",
            district: payload.district || "",
            address_detail: payload.address_detail || "",
            location: [payload.province_city, payload.district].filter(Boolean).join(" · "),
            experience_years: payload.experience_years || 0,
            gender: payload.gender || "both",
            show_gender_public: payload.show_gender_public ?? true,
            education_level: payload.education_level || "",
            language_skills: payload.language_skills || [],
            required_skills: skills,
            priority: payload.priority || "medium",
            expected_joining_date: null,
            deadline: null,
            description: payload.description || "",
            status: "draft",
            is_public: Boolean(payload.is_public),
            created_at: now,
            updated_at: now,
          };
          setJobs((prev) => [created, ...prev]);
          onShowToast(`Created ${created.job_code} (demo mode)`);
        }
      }
      if (!editingJob) removeLocalValue(jobDraftStorageKey);
      setDrawerOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to save job");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitApproval = async (job: JobItem) => {
    try {
      if (isLiveConnected) {
        const updated = await submitJobForApproval(job.id);
        setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
        onJobsChanged?.();
      } else {
        setJobs((prev) =>
          prev.map((j) => (j.id === job.id ? { ...j, status: "pending_approval" } : j))
        );
      }
      onShowToast(`${job.job_code} submitted for approval`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : "Submit failed");
    }
  };

  const handleApprove = async (job: JobItem) => {
    try {
      if (isLiveConnected) {
        const updated = await approveJob(job.id);
        setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
        onJobsChanged?.();
      } else {
        setJobs((prev) => prev.map((j) => (j.id === job.id ? { ...j, status: "open" } : j)));
      }
      onShowToast(`${job.job_code} approved & opened`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : "Approval failed");
    }
  };

  const handleSoftDelete = async (job: JobItem) => {
    try {
      if (isLiveConnected) {
        await softDeleteJob(job.id);
        await loadAll();
        onJobsChanged?.();
      } else {
        setJobs((prev) => prev.filter((j) => j.id !== job.id));
        setDeletedJobs((prev) => [
          {
            id: job.id,
            job_code: job.job_code,
            title: job.title,
            department: job.department,
            status: job.status,
            deleted_at: new Date().toISOString(),
          },
          ...prev,
        ]);
      }
      onShowToast(`Moved ${job.job_code} to deleted archive`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : "Soft delete failed");
    }
  };

  const handleRestore = async (item: DeletedJobItem) => {
    try {
      if (isLiveConnected) {
        await restoreJob(item.id);
        await loadAll();
        onJobsChanged?.();
      } else {
        setDeletedJobs((prev) => prev.filter((d) => d.id !== item.id));
        setJobs((prev) => [
          {
            id: item.id,
            job_code: item.job_code || `JOB-${item.id}`,
            client_id: clients[0]?.id ?? 1,
            agreement_id: agreements[0]?.id ?? 1,
            title: item.title || "Restored Position",
            department: item.department || "",
            employment_type: "full_time",
            headcount: 1,
            filled_count: 0,
            allow_overfill: false,
            salary_min: null,
            salary_max: null,
            currency: "USD",
            location_id: null,
            province_city: "Phnom Penh",
            district: "",
            address_detail: "",
            location: "Phnom Penh",
            experience_years: 0,
            gender: "both",
            show_gender_public: true,
            education_level: "",
            language_skills: [],
            required_skills: [],
            priority: "medium",
            expected_joining_date: null,
            deadline: null,
            description: "",
            status: item.status || "draft",
            is_public: false,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
          ...prev,
        ]);
      }
      onShowToast(`Restored ${item.job_code || item.title}`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : "Restore failed");
    }
  };

  const handleTakeOffline = async (job: JobItem) => {
    try {
      if (isLiveConnected) {
        const updated = await takeJobOffline(job.id);
        setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
        onJobsChanged?.();
      } else {
        setJobs((prev) =>
          prev.map((j) =>
            j.id === job.id ? { ...j, status: "offline", is_public: false } : j
          )
        );
      }
      onShowToast(`${job.job_code} taken offline`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : "Failed to set job offline");
    }
  };

  const handleGoOnline = async (job: JobItem) => {
    try {
      if (isLiveConnected) {
        const updated = await reopenJob(job.id);
        setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
        onJobsChanged?.();
      } else {
        setJobs((prev) =>
          prev.map((j) => (j.id === job.id ? { ...j, status: "open" } : j))
        );
      }
      onShowToast(`${job.job_code} is back online (Open)`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : "Failed to reopen job");
    }
  };

  const statusPillClass = (status: string) => {
    if (status === "open") return "pill pill--good";
    if (status === "pending_approval") return "pill pill--warn";
    if (status === "offline") return "pill pill--info";
    if (status === "closed" || status === "cancelled") return "pill pill--bad";
    return "pill";
  };

  const priorityPillClass = (priority: string) => {
    if (priority === "urgent") return "pill pill--bad pill--plain";
    if (priority === "high") return "pill pill--warn pill--plain";
    return "pill pill--plain";
  };

  const counts = useMemo(
    () => ({
      all: periodJobs.length,
      open: periodJobs.filter((j) => j.status === "open").length,
      pending_approval: periodJobs.filter((j) => j.status === "pending_approval").length,
      draft: periodJobs.filter((j) => j.status === "draft").length,
      offline: periodJobs.filter((j) => j.status === "offline").length,
      deleted: periodDeletedJobs.length,
    }),
    [periodDeletedJobs.length, periodJobs]
  );

  const clientAgreements = useMemo(
    () => agreements.filter((a) => a.client_id === Number(form.client_id)),
    [agreements, form.client_id]
  );

  const deletedColumns: DataTableColumn<DeletedJobItem>[] = [
    {
      key: "job",
      header: filteredDeleted.length > 0 ? (
        <span className="dt-select-head">
          <SelectCheckbox
            checked={deletedJobSelection.allSelected}
            indeterminate={deletedJobSelection.isPartial}
            onChange={deletedJobSelection.toggleAll}
            ariaLabel="Select all deleted jobs"
          />
          <span>Job</span>
        </span>
      ) : "Job",
      className: "td-main",
      render: (item) => (
        <div className="cell" style={{ gap: 10 }}>
          <SelectCheckbox
            checked={deletedJobSelection.isSelected(item.id)}
            onChange={() => deletedJobSelection.toggleItem(item.id)}
            ariaLabel={`Select ${item.job_code || item.title}`}
          />
          <div className="cell__text">
            <b>{item.title || `Job #${item.id}`}</b>
            <small>{item.job_code || `ID ${item.id}`}</small>
          </div>
        </div>
      ),
    },
    {
      key: "department",
      header: "Department",
      hidePhone: true,
      render: (item) => item.department || "—",
    },
    {
      key: "status",
      header: "Previous Status",
      render: (item) => <span className="pill">{item.status || "archived"}</span>,
    },
    {
      key: "deleted_at",
      header: "Deleted At",
      className: "muted",
      dataLabel: "Deleted",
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
          className="btn btn--lime btn--sm"
          onClick={() =>
            setConfirmAction({
              title: `Restore ${item.job_code || item.title}?`,
              description:
                "This returns the job record from the deleted archive back to your active jobs workspace.",
              confirmLabel: "Yes, Restore",
              tone: "lime",
              icon: "restore",
              run: () => handleRestore(item),
            })
          }
        >
          <RotateCcw size={14} strokeWidth={1.8} /> Restore
        </button>
      ),
    },
  ];

  const jobColumns: DataTableColumn<JobItem>[] = [
    {
      key: "role",
      header: filteredJobs.length > 0 ? (
        <span className="dt-select-head">
          <SelectCheckbox
            checked={jobSelection.allSelected}
            indeterminate={jobSelection.isPartial}
            onChange={jobSelection.toggleAll}
            ariaLabel="Select all filtered jobs"
          />
          <span>Role &amp; Client</span>
        </span>
      ) : "Role & Client",
      className: "td-main",
      render: (job) => (
        <div className="cell" style={{ gap: 10, alignItems: "flex-start" }}>
          <SelectCheckbox
            checked={jobSelection.isSelected(job.id)}
            onChange={() => jobSelection.toggleItem(job.id)}
            ariaLabel={`Select ${job.title}`}
          />
          <div className="cell__text" style={{ gap: 4 }}>
            <b>{job.title}</b>
          <small>
            {job.job_code} · {clientMap.get(job.client_id) || `Client #${job.client_id}`}
            {job.department ? ` · ${job.department}` : ""}
          </small>
          {(job.required_skills?.length > 0 ||
            job.education_level ||
            job.language_skills?.length > 0) && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 2 }}>
              {job.education_level && (
                <span
                  className="tag"
                  style={{ background: "var(--sky)", color: "var(--av-ink)" }}
                >
                  {EDUCATION_LEVELS.find((e) => e.value === job.education_level)?.label ??
                    job.education_level}
                </span>
              )}
              {job.language_skills?.slice(0, 3).map((ls, i) => (
                <span
                  key={`${ls.language}-${i}`}
                  className="tag"
                  style={{ background: "var(--leaf)", color: "var(--av-ink)" }}
                >
                  {ls.language} · {ls.level}
                </span>
              ))}
              {job.required_skills.slice(0, 4).map((skill) => (
                <span className="tag" key={skill}>
                  {skill}
                </span>
              ))}
            </div>
          )}
          </div>
        </div>
      ),
    },
    {
      key: "location",
      header: "Location",
      render: (job) => (
        <div className="cell" style={{ gap: 6 }}>
          <MapPin size={14} strokeWidth={1.8} className="muted" />
          <div className="cell__text">
            <b>{job.province_city || job.location || "Remote / Flexible"}</b>
            {job.district && <small>{job.district}</small>}
          </div>
        </div>
      ),
    },
    {
      key: "compensation",
      header: "Compensation",
      render: (job) =>
        job.salary_min || job.salary_max ? (
          <b>
            ${job.salary_min ?? "—"} – ${job.salary_max ?? "—"}{" "}
            <small className="muted">{job.currency}</small>
          </b>
        ) : (
          <span className="muted">Negotiable</span>
        ),
    },
    {
      key: "quota",
      header: "Quota",
      hidePhone: true,
      render: (job) => (
        <b>
          {job.filled_count}/{job.headcount}
        </b>
      ),
    },
    {
      key: "priority",
      header: "Priority",
      render: (job) => <span className={priorityPillClass(job.priority)}>{job.priority}</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (job) => (
        <span className={statusPillClass(job.status)}>{job.status.replace("_", " ")}</span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      className: "td-actions",
      render: (job) => (
        <div className="row-actions">
          {job.status === "draft" && (
            <button
              type="button"
              className="row-act-primary row-act-primary--submit"
              onClick={() =>
                setConfirmAction({
                  title: `Submit ${job.job_code} for approval?`,
                  description: `"${job.title}" will move to Pending Approval so a manager can review and open it.`,
                  confirmLabel: "Submit Job",
                  tone: "primary",
                  icon: "check",
                  run: () => handleSubmitApproval(job),
                })
              }
              title="Submit for approval"
            >
              <Send size={13} strokeWidth={1.9} /> Submit
            </button>
          )}
          {job.status === "pending_approval" && (
            <button
              type="button"
              className="row-act-primary row-act-primary--approve"
              onClick={() =>
                setConfirmAction({
                  title: `Approve & Open ${job.job_code}?`,
                  description: `"${job.title}" will transition to Open and become active for candidate sourcing.`,
                  confirmLabel: "Approve & Open",
                  tone: "lime",
                  icon: "check",
                  run: () => handleApprove(job),
                })
              }
              title="Approve and open vacancy"
            >
              <Check size={13} strokeWidth={2.2} /> Approve
            </button>
          )}
          {job.status === "offline" && (
            <button
              type="button"
              className="row-act-primary row-act-primary--approve"
              onClick={() =>
                setConfirmAction({
                  title: `Bring ${job.job_code} back online?`,
                  description: `"${job.title}" will switch back to Open status for active recruiting.`,
                  confirmLabel: "Go Online",
                  tone: "lime",
                  icon: "check",
                  run: () => handleGoOnline(job),
                })
              }
              title="Reopen job online"
            >
              <Wifi size={13} strokeWidth={2} /> Go Online
            </button>
          )}
          <div className="row-actions__dock" role="group" aria-label={`Actions for ${job.title}`}>
            {["open", "in_progress", "partially_filled", "on_hold", "pending_approval", "draft"].includes(
              job.status
            ) && (
              <button
                type="button"
                className="row-act-btn row-act-btn--warn"
                onClick={() =>
                  setConfirmAction({
                    title: `Take ${job.job_code} offline?`,
                    description: `"${job.title}" will be paused as Offline and hidden from public listings and new portal applications.`,
                    confirmLabel: "Set Offline",
                    tone: "warn",
                    icon: "offline",
                    run: () => handleTakeOffline(job),
                  })
                }
                title="Take job offline"
                aria-label={`Take ${job.title} offline`}
              >
                <WifiOff size={14} strokeWidth={1.85} />
              </button>
            )}
            <button
              type="button"
              className="row-act-btn"
              onClick={() => copyJobRecord(job)}
              title="Copy job to paste into Create Job"
              aria-label={`Copy ${job.title}`}
            >
              <Copy size={14} strokeWidth={1.85} />
            </button>
            <button
              type="button"
              className="row-act-btn"
              onClick={() => openEditDrawer(job)}
              title="Edit job"
              aria-label={`Edit ${job.title}`}
            >
              <Edit3 size={14} strokeWidth={1.85} />
            </button>
            <span className="row-actions__sep" aria-hidden="true" />
            <button
              type="button"
              className="row-act-btn row-act-btn--danger"
              onClick={() =>
                setConfirmAction({
                  title: `Delete ${job.job_code}?`,
                  description: `Move "${job.title}" to the Deleted archive? You can restore it anytime from the Deleted tab.`,
                  confirmLabel: "Yes, Delete",
                  tone: "danger",
                  icon: "alert",
                  run: () => handleSoftDelete(job),
                })
              }
              title="Move to deleted archive"
              aria-label={`Delete ${job.title}`}
            >
              <Trash2 size={14} strokeWidth={1.85} />
            </button>
          </div>
        </div>
      ),
    },
  ];

  return (
    <div className="admin-list-page">
      <PageHeader
        title="Clients & Jobs"
        meta={[
          `${counts.open} open roles`,
          `${clients.length} active clients`,
          <button
            key="api-state"
            type="button"
            onClick={isLiveConnected ? () => void loadAll() : onOpenAuth}
            style={{ color: isLiveConnected ? "var(--good)" : "var(--accent-text)" }}
          >
            {isLiveConnected ? "Synced with /api/v1/jobs" : "Sign in to sync jobs"}
          </button>,
        ]}
        onRefresh={() => void loadAll()}
        refreshing={loading}
        refreshLabel="Reload jobs"
        actions={
          <>
            <PasteCopiedButton
              visible={Boolean(copiedJob)}
              label="Paste copied job"
              onClick={openCreateWithCopiedJob}
            />
            <ResumeDraftButton visible={hasSavedDraft} onClick={resumeDraftDrawer} />
            <button type="button" className="btn btn--primary" onClick={openCreateDrawer}>
              <Plus size={16} strokeWidth={2} /> Create Job
            </button>
          </>
        }
      />

      <FilterTabs
        ariaLabel="Job status filter"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "all", label: "All jobs", count: counts.all },
          { value: "open", label: "Open", count: counts.open },
          { value: "pending_approval", label: "Pending", count: counts.pending_approval },
          { value: "draft", label: "Drafts", count: counts.draft },
          { value: "offline", label: "Offline", count: counts.offline },
          { value: "deleted", label: "Deleted", count: counts.deleted },
        ]}
      />

      <FilterToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search job title, code, skill, or district..."
        filters={
          tab !== "deleted" ? (
            <>
              <SearchableSelect
                autoWidth
                pill
                ariaLabel="Filter by province or city"
                placeholder="All provinces / cities"
                searchPlaceholder="Search province/city..."
                icon={<MapPin size={15} strokeWidth={1.8} />}
                value={provinceFilter}
                onChange={setProvinceFilter}
                options={[
                  { value: "all", label: "All provinces / cities" },
                  ...provinceOptions.map((prov) => ({
                    value: prov,
                    label: prov,
                  })),
                ]}
              />

              <SearchableSelect
                autoWidth
                pill
                ariaLabel="Filter by priority"
                placeholder="All priorities"
                searchPlaceholder="Search priority..."
                value={priorityFilter}
                onChange={setPriorityFilter}
                options={[
                  { value: "all", label: "All priorities" },
                  { value: "urgent", label: "Urgent", badge: "SLA" },
                  { value: "high", label: "High" },
                  { value: "medium", label: "Medium" },
                  { value: "low", label: "Low" },
                ]}
              />
            </>
          ) : undefined
        }
        periodFilter={periodFilter}
        onPeriodFilterChange={setPeriodFilter}
        pagination={activePagination}
      />

      <BulkActionBar
        selectedCount={activeSelection.selectedCount}
        itemLabel={tab === "deleted" ? (activeSelection.selectedCount === 1 ? "deleted job" : "deleted jobs") : (activeSelection.selectedCount === 1 ? "job" : "jobs")}
        onClear={activeSelection.clear}
        actions={
          tab === "deleted" ? (
            <button
              type="button"
              className="btn btn--lime btn--sm"
              onClick={() =>
                setConfirmAction({
                  title: `Restore ${deletedJobSelection.selectedCount} ${deletedJobSelection.selectedCount === 1 ? "job" : "jobs"}?`,
                  description: "Selected jobs will return from the deleted archive to your active jobs list.",
                  confirmLabel: `Restore (${deletedJobSelection.selectedCount})`,
                  tone: "lime",
                  icon: "restore",
                  run: () => runBulkRestoreJobs(deletedJobSelection.selectedItems),
                })
              }
            >
              <RotateCcw size={13} strokeWidth={1.8} /> Restore ({deletedJobSelection.selectedCount})
            </button>
          ) : (
            <>
              {selectedDraftJobs.length > 0 && (
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() =>
                    setConfirmAction({
                      title: `Submit ${selectedDraftJobs.length} draft ${selectedDraftJobs.length === 1 ? "job" : "jobs"} for approval?`,
                      description: "Selected draft jobs will move to Pending Approval.",
                      confirmLabel: `Submit (${selectedDraftJobs.length})`,
                      tone: "primary",
                      icon: "check",
                      run: () => runBulkJobAction(selectedDraftJobs, submitJobForApproval, "pending_approval", "submitted for approval"),
                    })
                  }
                >
                  <Send size={13} strokeWidth={1.8} /> Submit ({selectedDraftJobs.length})
                </button>
              )}
              {selectedPendingJobs.length > 0 && (
                <button
                  type="button"
                  className="btn btn--lime btn--sm"
                  onClick={() =>
                    setConfirmAction({
                      title: `Approve & Open ${selectedPendingJobs.length} ${selectedPendingJobs.length === 1 ? "job" : "jobs"}?`,
                      description: "Selected pending jobs will transition to Open.",
                      confirmLabel: `Approve (${selectedPendingJobs.length})`,
                      tone: "lime",
                      icon: "check",
                      run: () => runBulkJobAction(selectedPendingJobs, approveJob, "open", "approved & opened"),
                    })
                  }
                >
                  <Check size={13} strokeWidth={1.8} /> Approve ({selectedPendingJobs.length})
                </button>
              )}
              {selectedLiveJobs.length > 0 && (
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() =>
                    setConfirmAction({
                      title: `Take ${selectedLiveJobs.length} ${selectedLiveJobs.length === 1 ? "job" : "jobs"} offline?`,
                      description: "Selected jobs will become Offline and hidden from candidates.",
                      confirmLabel: `Take Offline (${selectedLiveJobs.length})`,
                      tone: "warn",
                      icon: "offline",
                      run: () => runBulkJobAction(selectedLiveJobs, takeJobOffline, "offline", "taken offline"),
                    })
                  }
                >
                  <WifiOff size={13} strokeWidth={1.8} /> Offline ({selectedLiveJobs.length})
                </button>
              )}
              {selectedOfflineJobs.length > 0 && (
                <button
                  type="button"
                  className="btn btn--lime btn--sm"
                  onClick={() =>
                    setConfirmAction({
                      title: `Reopen ${selectedOfflineJobs.length} ${selectedOfflineJobs.length === 1 ? "job" : "jobs"}?`,
                      description: "Selected jobs will reopen as Open.",
                      confirmLabel: `Reopen (${selectedOfflineJobs.length})`,
                      tone: "lime",
                      icon: "restore",
                      run: () => runBulkJobAction(selectedOfflineJobs, reopenJob, "open", "reopened"),
                    })
                  }
                >
                  <Wifi size={13} strokeWidth={1.8} /> Reopen ({selectedOfflineJobs.length})
                </button>
              )}
              <button
                type="button"
                className="btn btn--danger btn--sm"
                onClick={() =>
                  setConfirmAction({
                    title: `Move ${jobSelection.selectedCount} ${jobSelection.selectedCount === 1 ? "job" : "jobs"} to deleted?`,
                    description: "Selected jobs will move to the Deleted archive tab.",
                    confirmLabel: `Delete (${jobSelection.selectedCount})`,
                    tone: "danger",
                    icon: "alert",
                    run: () => runBulkDeleteJobs(jobSelection.selectedItems),
                  })
                }
              >
                <Trash2 size={13} strokeWidth={1.8} /> Delete ({jobSelection.selectedCount})
              </button>
            </>
          )
        }
      />

      {/* Jobs Table or Soft-Deleted Archive */}
      <div className="table-wrap">
        {loading && jobs.length === 0 ? (
          <TableSkeleton rows={5} columns={6} label="Loading jobs…" />
        ) : tab === "deleted" ? (
          <DataTable
            columns={deletedColumns}
            rows={deletedJobPagination.pagedItems}
            rowKey={(item) => item.id}
            rowClassName={(item) => (deletedJobSelection.isSelected(item.id) ? "is-selected" : undefined)}
            emptyMessage={
              <EmptyState
                variant="table"
                icon={<Trash2 size={20} strokeWidth={1.8} />}
                title={search ? "No deleted jobs match this search" : "Deleted archive is empty"}
                description={
                  search
                    ? "Try clearing the search box or switch back to active jobs."
                    : "Soft-deleted job requisitions appear here so you can restore them anytime."
                }
                actions={
                  search ? (
                    <button type="button" className="btn" onClick={() => setSearch("")}>
                      Clear search
                    </button>
                  ) : (
                    <button type="button" className="btn" onClick={() => setTab("all")}>
                      View all jobs
                    </button>
                  )
                }
              />
            }
          />
        ) : (
          <DataTable
            columns={jobColumns}
            rows={jobPagination.pagedItems}
            rowKey={(job) => job.id}
            rowClassName={(job) => (jobSelection.isSelected(job.id) ? "is-selected" : undefined)}
            emptyMessage={
              <EmptyState
                variant="table"
                icon={<JobIcon size={20} />}
                title={
                  search || tab !== "all" || provinceFilter !== "all" || priorityFilter !== "all"
                    ? "No jobs match these filters"
                    : "No jobs created yet"
                }
                description="Reset active filters or create a new draft job requisition."
                actions={
                  <>
                    {(search || tab !== "all" || provinceFilter !== "all" || priorityFilter !== "all") && (
                      <button
                        type="button"
                        className="btn"
                        onClick={() => {
                          setTab("all");
                          setSearch("");
                          setProvinceFilter("all");
                          setPriorityFilter("all");
                        }}
                      >
                        Reset filters
                      </button>
                    )}
                    <button type="button" className="btn btn--primary" onClick={openCreateDrawer}>
                      <Plus size={15} /> New Job
                    </button>
                  </>
                }
              />
            }
          />
        )}
      </div>
      <AdminPagination
        footer
        pagination={activePagination}
        itemLabel={tab === "deleted" ? "deleted jobs" : "jobs"}
      />

      {/* Create / Edit Job Drawer */}
      {drawerOpen && (
        <div
          className="layer"
          role="dialog"
          aria-modal="true"
          aria-label={editingJob ? "Edit job" : "Create job"}
        >
          <div className="scrim" onClick={() => setDrawerOpen(false)} />
          <aside className="drawer drawer--wide drawer--xl">
            <div className="drawer__head">
              <div>
                <h2>{editingJob ? `Edit ${editingJob.job_code}` : "Create New Job"}</h2>
                <p>
                  Configure client agreement, structured location, or import JD/JR via AI.
                </p>
              </div>
              <button
                type="button"
                className="ibtn ibtn--line"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close job drawer"
              >
                <X size={16} strokeWidth={1.8} />
              </button>
            </div>

            <form className="drawer__body" onSubmit={handleSaveJob}>
              {!editingJob && (
                <PasteCopiedNotice
                  copiedLabel={copiedJob?.label}
                  entityName="job"
                  onPaste={pasteCopiedJobIntoForm}
                  onClear={() => removeLocalValue(STORAGE_KEYS.copiedJob)}
                />
              )}
              {!editingJob && <DraftNotice visible={draftRestored} onDiscard={discardJobDraft} />}
              {/* AI Assistant Box */}
              <div className="ai-panel">
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <div>
                    <b style={{ fontSize: "var(--fs-md)", display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <Sparkles size={15} strokeWidth={2} /> AI JD/JR Copilot
                    </b>
                    <small className="muted" style={{ display: "block" }}>
                      Auto-fill from a `.pdf`, `.docx`, or `.txt` file, or generate from title & skills.
                    </small>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.docx,.txt,.md,.csv,.json"
                      style={{ display: "none" }}
                      onChange={handleFileUpload}
                    />
                    <button
                      type="button"
                      className="btn btn--sm"
                      disabled={aiBusy}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <FileUp size={14} strokeWidth={1.8} /> Read JD/JR File
                    </button>
                    <button
                      type="button"
                      className="btn btn--lime btn--sm"
                      disabled={aiBusy}
                      onClick={() => void handleAiGenerate()}
                    >
                      <Sparkles size={14} strokeWidth={1.8} />
                      {aiBusy ? "Working..." : "Generate with AI"}
                    </button>
                  </div>
                </div>
              </div>

              <div className="formgrid">
                <div className="field">
                  <span>
                    <Building2 size={13} style={{ display: "inline", marginRight: 4 }} />
                    Client
                  </span>
                  <SearchableSelect
                    disabled={Boolean(editingJob)}
                    ariaLabel="Select Client"
                    searchPlaceholder="Search client name or code..."
                    value={String(form.client_id)}
                    onChange={(val) => handleClientChange(Number(val))}
                    options={clients.map((c) => ({
                      value: String(c.id),
                      label: c.name,
                      sub: c.industry,
                      badge: c.code,
                    }))}
                  />
                </div>

                <div className="field">
                  <span>Active Agreement</span>
                  <SearchableSelect
                    disabled={Boolean(editingJob)}
                    ariaLabel="Select Agreement"
                    searchPlaceholder="Search agreement code..."
                    value={String(form.agreement_id)}
                    onChange={(val) =>
                      setForm((f) => ({ ...f, agreement_id: Number(val) }))
                    }
                    options={(clientAgreements.length ? clientAgreements : agreements).map(
                      (a) => ({
                        value: String(a.id),
                        label: a.agreement_code,
                        sub: `${a.fee_type} · ${a.fee_value}${a.fee_type === "percentage" ? "%" : ` ${a.currency}`}`,
                        badge: a.status,
                      })
                    )}
                  />
                </div>

                <label className="field span2">
                  <span>Job Title *</span>
                  <input
                    required
                    className="input"
                    value={form.title}
                    onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                    placeholder="e.g. Senior Full-Stack Engineer"
                  />
                </label>

                <div className="field">
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <span>Department / Category</span>
                    {onManageCategories && (
                      <button
                        type="button"
                        className="btn btn--sm"
                        style={{ height: 22, padding: "0 8px", fontSize: "var(--fs-2xs)" }}
                        onClick={() => {
                          setDrawerOpen(false);
                          onManageCategories();
                        }}
                      >
                        Manage
                      </button>
                    )}
                  </div>
                  <SearchableSelect
                    ariaLabel="Select Department or Category"
                    placeholder="Select category..."
                    searchPlaceholder="Search department or Telegram category..."
                    value={form.department}
                    onChange={(val) => setForm((f) => ({ ...f, department: val }))}
                    options={categoryOptions}
                  />
                </div>

                <div className="field">
                  <span>Priority</span>
                  <SearchableSelect
                    ariaLabel="Select Priority"
                    searchPlaceholder="Filter priority..."
                    value={form.priority}
                    onChange={(val) => setForm((f) => ({ ...f, priority: val }))}
                    options={[
                      { value: "low", label: "Low", sub: "Standard queue" },
                      { value: "medium", label: "Medium", sub: "Normal SLA" },
                      { value: "high", label: "High", sub: "Priority sourcing" },
                      { value: "urgent", label: "Urgent", sub: "Immediate shortlist", badge: "Hot" },
                    ]}
                  />
                </div>

                <div className="field span2" role="radiogroup" aria-label="Employment Type">
                  <span>Employment Type</span>
                  <div className="emp-radios">
                    {(
                      [
                        {
                          value: "full_time",
                          title: "Full-time",
                          sub: "40h/wk · Core team",
                          icon: <JobIcon size={15} />,
                        },
                        {
                          value: "part_time",
                          title: "Part-time",
                          sub: "Flexible shift hours",
                          icon: <Clock size={15} strokeWidth={1.9} />,
                        },
                        {
                          value: "contract",
                          title: "Contract",
                          sub: "Fixed project term",
                          icon: <FileText size={15} strokeWidth={1.9} />,
                        },
                      ] as const
                    ).map((opt) => {
                      const active = form.employment_type === opt.value;
                      return (
                        <label
                          key={opt.value}
                          className={`emp-radio${active ? " is-active" : ""}`}
                        >
                          <input
                            type="radio"
                            name="employment_type"
                            value={opt.value}
                            checked={active}
                            onChange={(e) =>
                              setForm((f) => ({ ...f, employment_type: e.target.value }))
                            }
                            className="sr"
                          />
                          <span className="emp-radio__top">
                            <span className="emp-radio__ico">{opt.icon}</span>
                            <span className="emp-radio__dot" aria-hidden="true" />
                          </span>
                          <span className="emp-radio__label">
                            <b>{opt.title}</b>
                            <small>{opt.sub}</small>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="span2 formgrid__3">
                  <label className="field">
                    <span>Headcount</span>
                    <input
                      type="number"
                      min={1}
                      className="input"
                      value={form.headcount}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, headcount: Number(e.target.value) || 1 }))
                      }
                    />
                  </label>

                  <label className="field">
                    <span>Experience (Years)</span>
                    <input
                      type="number"
                      min={0}
                      className="input"
                      value={form.experience_years}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          experience_years: Number(e.target.value) || 0,
                        }))
                      }
                    />
                  </label>

                  <div className="field">
                    <div className="field__head">
                      <span>Gender</span>
                      <label
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                          fontSize: "var(--fs-2xs)",
                          fontWeight: 600,
                          color: form.show_gender_public ? "var(--muted)" : "var(--act)",
                          cursor: "pointer",
                          userSelect: "none",
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={!form.show_gender_public}
                          onChange={(e) =>
                            setForm((f) => ({
                              ...f,
                              show_gender_public: !e.target.checked,
                            }))
                          }
                          style={{ width: 14, height: 14, accentColor: "var(--act)" }}
                        />
                        Hide in public
                      </label>
                    </div>
                    <SearchableSelect
                      ariaLabel="Select preferred gender"
                      searchable={false}
                      value={form.gender}
                      onChange={(val) => setForm((f) => ({ ...f, gender: val }))}
                      options={[
                        { value: "both", label: "Both" },
                        { value: "male", label: "Male" },
                        { value: "female", label: "Female" },
                      ]}
                    />
                  </div>
                </div>

                <label className="field">
                  <span>Min Salary ({form.currency})</span>
                  <input
                    type="number"
                    min={0}
                    className="input"
                    value={form.salary_min}
                    onChange={(e) => setForm((f) => ({ ...f, salary_min: e.target.value }))}
                  />
                </label>

                <label className="field">
                  <span>Max Salary ({form.currency})</span>
                  <input
                    type="number"
                    min={0}
                    className="input"
                    value={form.salary_max}
                    onChange={(e) => setForm((f) => ({ ...f, salary_max: e.target.value }))}
                  />
                </label>

                {/* Structured Location */}
                <div className="field span2">
                  <span>Saved Location Preset (Optional)</span>
                  <SearchableSelect
                    ariaLabel="Saved Location Preset"
                    searchPlaceholder="Search province, district, or street..."
                    icon={<MapPin size={15} strokeWidth={1.8} />}
                    value={form.location_id}
                    onChange={handleLocationPresetChange}
                    options={[
                      {
                        value: "",
                        label: "Custom location below",
                        sub: "Enter province/city, district & address manually",
                      },
                      ...locations.map((loc) => ({
                        value: String(loc.id),
                        label: `${loc.province_city} — ${loc.district}`,
                        sub: loc.address_detail,
                      })),
                    ]}
                  />
                </div>

                <div className="field">
                  <span>Province / City (Cambodia)</span>
                  <SearchableSelect
                    ariaLabel="Select Province or City"
                    placeholder="Select province / city..."
                    searchPlaceholder="Search Cambodia province or city..."
                    icon={<MapPin size={15} strokeWidth={1.8} />}
                    value={form.province_city}
                    onChange={(nextProvince) => {
                      const nextDistricts = getDistrictsForProvince(nextProvince);
                      setForm((f) => ({
                        ...f,
                        location_id: "",
                        province_city: nextProvince,
                        district: nextDistricts.includes(f.district) ? f.district : "",
                      }));
                    }}
                    options={provinceOptions.map((prov) => {
                      const dCount = getDistrictsForProvince(prov).length;
                      return {
                        value: prov,
                        label: prov,
                        sub: dCount ? `${dCount} districts / khans` : "Custom location",
                      };
                    })}
                  />
                </div>

                <div className="field">
                  <span>District / Khan</span>
                  <SearchableSelect
                    ariaLabel="Select District or Khan"
                    disabled={!form.province_city}
                    placeholder={
                      form.province_city
                        ? "Select district / khan..."
                        : "Select province first"
                    }
                    searchPlaceholder="Search district or khan..."
                    value={form.district}
                    onChange={(nextDistrict) =>
                      setForm((f) => ({ ...f, location_id: "", district: nextDistrict }))
                    }
                    options={[
                      { value: "", label: "Any district / citywide" },
                      ...districtOptions.map((d) => ({
                        value: d,
                        label: d,
                        sub: form.province_city,
                      })),
                    ]}
                  />
                </div>

                <label className="field span2">
                  <span>Address Detail</span>
                  <input
                    className="input"
                    value={form.address_detail}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, address_detail: e.target.value }))
                    }
                    placeholder="Street, building, or floor details"
                  />
                </label>

                <div className="field span2">
                  <span>Education Level</span>
                  <SearchableSelect
                    ariaLabel="Select Education Level"
                    placeholder="Select minimum education..."
                    searchPlaceholder="Search education level..."
                    icon={<GraduationCap size={15} strokeWidth={1.8} />}
                    value={form.education_level}
                    onChange={(val) => setForm((f) => ({ ...f, education_level: val }))}
                    options={EDUCATION_LEVELS.map((ed) => ({
                      value: ed.value,
                      label: ed.label,
                      sub: ed.sub,
                    }))}
                  />
                </div>

                <div className="field span2">
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                    }}
                  >
                    <span style={{ color: "var(--ink-2)", display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <Languages size={14} strokeWidth={1.9} />
                      Language Skills & Levels
                    </span>
                    <button
                      type="button"
                      className="btn btn--sm"
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          language_skills: [
                            ...f.language_skills,
                            { language: "English", level: "Conversational" },
                          ],
                        }))
                      }
                    >
                      <Plus size={13} strokeWidth={2} /> Add Language
                    </button>
                  </div>

                  {!form.language_skills.length ? (
                    <div
                      style={{
                        background: "var(--well)",
                        borderRadius: 12,
                        padding: "10px 12px",
                        fontSize: "var(--fs-xs)",
                      }}
                      className="muted"
                    >
                      No language requirement added yet. Click &ldquo;Add Language&rdquo; to specify language &amp; fluency.
                    </div>
                  ) : (
                    <div style={{ display: "grid", gap: 8 }}>
                      {form.language_skills.map((item, idx) => (
                        <div
                          key={idx}
                          style={{
                            display: "grid",
                            gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr) auto",
                            gap: 8,
                            alignItems: "center",
                          }}
                        >
                          <SearchableSelect
                            ariaLabel={`Language ${idx + 1}`}
                            searchPlaceholder="Search language..."
                            value={item.language}
                            onChange={(val) =>
                              setForm((f) => ({
                                ...f,
                                language_skills: f.language_skills.map((ls, i) =>
                                  i === idx ? { ...ls, language: val } : ls
                                ),
                              }))
                            }
                            options={Array.from(
                              new Set([...LANGUAGE_OPTIONS, ...(item.language ? [item.language] : [])])
                            ).map((lang) => ({ value: lang, label: lang }))}
                          />

                          <SearchableSelect
                            ariaLabel={`Proficiency level ${idx + 1}`}
                            searchPlaceholder="Search level..."
                            value={item.level}
                            onChange={(val) =>
                              setForm((f) => ({
                                ...f,
                                language_skills: f.language_skills.map((ls, i) =>
                                  i === idx ? { ...ls, level: val } : ls
                                ),
                              }))
                            }
                            options={LANGUAGE_LEVELS.map((lvl) => ({
                              value: lvl.value,
                              label: lvl.label,
                              sub: lvl.sub,
                            }))}
                          />

                          <button
                            type="button"
                            className="ibtn ibtn--line ibtn--sm"
                            aria-label={`Remove language ${idx + 1}`}
                            style={{ color: "var(--bad)" }}
                            onClick={() =>
                              setForm((f) => ({
                                ...f,
                                language_skills: f.language_skills.filter((_, i) => i !== idx),
                              }))
                            }
                          >
                            <Trash2 size={14} strokeWidth={1.8} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <label className="field span2">
                  <span>Required Skills (comma-separated)</span>
                  <input
                    className="input"
                    value={form.skillsText}
                    onChange={(e) => setForm((f) => ({ ...f, skillsText: e.target.value }))}
                    placeholder="Python, Flask, React, PostgreSQL"
                  />
                </label>

                <label className="field span2">
                  <span className="field__head">
                    <span>Job Description (JD)</span>
                    <span className="field__meta">
                      {form.description.trim()
                        ? `${form.description.split(/\r?\n/).filter((l) => l.trim()).length} lines · ${form.description.length} chars`
                        : "Supports multi-line bullets"}
                    </span>
                  </span>
                  <textarea
                    className="textarea textarea--lg"
                    rows={9}
                    value={form.description}
                    onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                    placeholder="Role overview, mission, and day-to-day responsibilities..."
                  />
                </label>

                <label className="field span2">
                  <span className="field__head">
                    <span>Job Requirements (JR)</span>
                    <span className="field__meta">
                      {form.requirements.trim()
                        ? `${form.requirements.split(/\r?\n/).filter((l) => l.trim()).length} lines · ${form.requirements.length} chars`
                        : "Supports multi-line bullets"}
                    </span>
                  </span>
                  <textarea
                    className="textarea textarea--lg"
                    rows={9}
                    value={form.requirements}
                    onChange={(e) => setForm((f) => ({ ...f, requirements: e.target.value }))}
                    placeholder="Minimum years of experience, qualifications, must-have skills..."
                  />
                </label>
              </div>

              {formError && (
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
                  {formError}
                </div>
              )}

              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                  paddingTop: 6,
                }}
              >
                <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: "var(--fs-sm)", fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={form.is_public}
                    onChange={(e) => setForm((f) => ({ ...f, is_public: e.target.checked }))}
                    style={{ width: 16, height: 16, accentColor: "var(--act)" }}
                  />
                  Publish to external career portal
                </label>

                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => setDrawerOpen(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btn--primary"
                    disabled={submitting}
                  >
                    {submitting
                      ? "Saving..."
                      : editingJob
                        ? "Save Changes"
                        : "Create Draft Job"}
                  </button>
                </div>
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
        tone={confirmAction?.tone || "primary"}
        icon={confirmAction?.icon || "alert"}
        loading={confirmBusy}
        onCancel={() => {
          if (!confirmBusy) setConfirmAction(null);
        }}
        onConfirm={async () => {
          if (!confirmAction) return;
          setConfirmBusy(true);
          try {
            await confirmAction.run();
          } finally {
            setConfirmBusy(false);
            setConfirmAction(null);
          }
        }}
      />
    </div>
  );
}
