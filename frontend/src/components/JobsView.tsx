"use client";

import { JobIcon } from "./JobIcon";
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Building2,
  Check,
  Clock,
  Edit3,
  FileText,
  FileUp,
  GraduationCap,
  Languages,
  MapPin,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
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
  DEMO_AGREEMENTS,
  DEMO_CLIENTS,
  DEMO_JOBS,
  DEMO_LOCATIONS,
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
import { readLocalJson, removeLocalValue, writeLocalJson } from "@/lib/localStore";
import { ConfirmModal, ConfirmTone } from "./ConfirmModal";
import { SearchableSelect } from "./SearchableSelect";
import { AdminPageSizeSelect, AdminPagination, ADMIN_PAGE_SIZE } from "./AdminPagination";
import {
  CAMBODIA_PROVINCES,
  getDistrictsForProvince,
} from "@/lib/cambodiaLocations";
import { combineJdAndJr, splitJdAndJr } from "@/lib/jobHelpers";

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

const DEMO_JOBS_STORAGE_KEY = "kindro:demo-jobs:v1";

interface StoredJobDraft {
  form: FormState;
  savedAt: string;
}

function defaultForm(
  clients: ClientItem[],
  agreements: AgreementItem[],
  locations: LocationItem[]
): FormState {
  const firstClient = clients[0]?.id ?? 1;
  const firstAgreement =
    agreements.find((a) => a.client_id === firstClient && a.status === "active")?.id ??
    agreements[0]?.id ??
    1;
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
}: {
  isLiveConnected: boolean;
  onShowToast: (msg: string) => void;
  onOpenAuth: () => void;
  onJobsChanged?: () => void;
}) {
  const [tab, setTab] = useState<JobTab>("all");
  const [search, setSearch] = useState("");
  const [provinceFilter, setProvinceFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [jobPage, setJobPage] = useState(1);
  const [deletedJobPage, setDeletedJobPage] = useState(1);
  const [jobPageSize, setJobPageSize] = useState(ADMIN_PAGE_SIZE);
  const [deletedJobPageSize, setDeletedJobPageSize] = useState(ADMIN_PAGE_SIZE);

  const [jobs, setJobs] = useState<JobItem[]>(DEMO_JOBS);
  const [deletedJobs, setDeletedJobs] = useState<DeletedJobItem[]>([]);
  const [clients, setClients] = useState<ClientItem[]>(DEMO_CLIENTS);
  const [agreements, setAgreements] = useState<AgreementItem[]>(DEMO_AGREEMENTS);
  const [locations, setLocations] = useState<LocationItem[]>(DEMO_LOCATIONS);
  const [apiCategories, setApiCategories] = useState<Array<{ label: string; badge?: string }>>([]);
  const [categoryDataReady, setCategoryDataReady] = useState(false);
  const [loading, setLoading] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingJob, setEditingJob] = useState<JobItem | null>(null);
  const [form, setForm] = useState<FormState>(() =>
    defaultForm(DEMO_CLIENTS, DEMO_AGREEMENTS, DEMO_LOCATIONS)
  );
  const [submitting, setSubmitting] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<PendingConfirmAction | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const tabsRef = useRef<HTMLDivElement | null>(null);
  const [tabIndicator, setTabIndicator] = useState({ left: 4, width: 88, ready: false });
  const [demoStorageReady, setDemoStorageReady] = useState(false);
  const [draftStorageReady, setDraftStorageReady] = useState(false);
  const jobDraftStorageKey = `kindro:create-job-draft:${getStoredUser()?.id ?? "guest"}`;

  useEffect(() => {
    const stored = readLocalJson<{ jobs?: JobItem[]; deletedJobs?: DeletedJobItem[] }>(
      DEMO_JOBS_STORAGE_KEY
    );
    if (Array.isArray(stored?.jobs)) setJobs(stored.jobs);
    if (Array.isArray(stored?.deletedJobs)) setDeletedJobs(stored.deletedJobs);
    setDemoStorageReady(true);
  }, []);

  useEffect(() => {
    if (!demoStorageReady || isLiveConnected) return;
    writeLocalJson(DEMO_JOBS_STORAGE_KEY, { jobs, deletedJobs });
  }, [demoStorageReady, deletedJobs, isLiveConnected, jobs]);

  useEffect(() => {
    const stored = readLocalJson<StoredJobDraft>(jobDraftStorageKey);
    if (stored?.form && typeof stored.form.title === "string") {
      setForm(stored.form);
      setDrawerOpen(true);
    }
    setDraftStorageReady(true);
  }, [jobDraftStorageKey]);

  useEffect(() => {
    if (!draftStorageReady || !drawerOpen || editingJob) return;
    writeLocalJson<StoredJobDraft>(jobDraftStorageKey, {
      form,
      savedAt: new Date().toISOString(),
    });
  }, [draftStorageReady, drawerOpen, editingJob, form, jobDraftStorageKey]);

  useLayoutEffect(() => {
    const sync = () => {
      const el = tabsRef.current;
      if (!el) return;
      const active = el.querySelector<HTMLElement>('[aria-current="page"]');
      if (active) {
        setTabIndicator({ left: active.offsetLeft, width: active.offsetWidth, ready: true });
      }
    };
    sync();
    const el = tabsRef.current;
    if (!el) return;
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    document.fonts?.ready.then(sync).catch(() => { });
    return () => ro.disconnect();
  }, [tab, jobs.length, deletedJobs.length]);

  const loadAll = useCallback(async () => {
    if (!isLiveConnected) return;
    await Promise.resolve();
    setLoading(true);
    try {
      const [jobsRes, delRes, cliRes, agrRes, locRes, deptRes, tgRes, categoryRes] = await Promise.all([
        fetchJobs(),
        fetchDeletedJobs().catch(() => ({ items: [] })),
        fetchClients().catch(() => ({ items: DEMO_CLIENTS })),
        fetchAgreements().catch(() => ({ items: DEMO_AGREEMENTS })),
        fetchLocations().catch(() => ({ items: DEMO_LOCATIONS })),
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

  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobs.filter((job) => {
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
  }, [clientMap, jobs, priorityFilter, provinceFilter, search, tab]);

  const filteredDeleted = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return deletedJobs;
    return deletedJobs.filter(
      (j) =>
        (j.title || "").toLowerCase().includes(q) ||
        (j.job_code || "").toLowerCase().includes(q)
    );
  }, [deletedJobs, search]);

  const paginatedJobs = useMemo(
    () => filteredJobs.slice((jobPage - 1) * jobPageSize, jobPage * jobPageSize),
    [filteredJobs, jobPage, jobPageSize]
  );
  const paginatedDeletedJobs = useMemo(
    () => filteredDeleted.slice((deletedJobPage - 1) * deletedJobPageSize, deletedJobPage * deletedJobPageSize),
    [filteredDeleted, deletedJobPage, deletedJobPageSize]
  );

  useEffect(() => {
    setJobPage(1);
    setDeletedJobPage(1);
  }, [tab, search, provinceFilter, priorityFilter, jobs, deletedJobs]);

  const openCreateDrawer = () => {
    setEditingJob(null);
    const savedDraft = readLocalJson<StoredJobDraft>(jobDraftStorageKey);
    setForm(
      savedDraft?.form && typeof savedDraft.form.title === "string"
        ? savedDraft.form
        : defaultForm(clients, agreements, locations)
    );
    setFormError(null);
    setDrawerOpen(true);
  };

  const openEditDrawer = (job: JobItem) => {
    setEditingJob(job);
    const parsedText = splitJdAndJr(job.description || "");
    setForm({
      client_id: job.client_id,
      agreement_id: job.agreement_id,
      title: job.title,
      department: job.department,
      employment_type: job.employment_type,
      priority: job.priority,
      headcount: job.headcount,
      experience_years: job.experience_years,
      gender: job.gender || "both",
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
    });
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
      all: jobs.length,
      open: jobs.filter((j) => j.status === "open").length,
      pending_approval: jobs.filter((j) => j.status === "pending_approval").length,
      draft: jobs.filter((j) => j.status === "draft").length,
      offline: jobs.filter((j) => j.status === "offline").length,
      deleted: deletedJobs.length,
    }),
    [deletedJobs.length, jobs]
  );

  const clientAgreements = useMemo(
    () => agreements.filter((a) => a.client_id === Number(form.client_id)),
    [agreements, form.client_id]
  );

  return (
    <div className="admin-list-page">
      {/* Header */}
      <div className="phead">
        <div className="phead__text">
          <h1>Clients & Jobs</h1>
          <p>
            <span className="daysum">
              <span>{counts.open} open roles</span>
              <i aria-hidden="true" />
              <span>{clients.length} active clients</span>
              <i aria-hidden="true" />
              <button
                type="button"
                onClick={isLiveConnected ? () => void loadAll() : onOpenAuth}
                style={{ color: isLiveConnected ? "var(--good)" : "var(--accent-text)" }}
              >
                {isLiveConnected ? "Synced with Flask /api/v1/jobs" : "Demo data · Connect Flask API"}
              </button>
            </span>
          </p>
        </div>

        <div className="phead__actions">
          <button
            type="button"
            className="ibtn"
            style={{ background: "var(--card)", boxShadow: "var(--shadow)" }}
            onClick={() => void loadAll()}
            title="Reload jobs"
            aria-label="Reload jobs"
          >
            <RefreshCw size={16} strokeWidth={1.8} className={loading ? "animate-spin" : ""} />
          </button>
          <button type="button" className="btn btn--primary" onClick={openCreateDrawer}>
            <Plus size={16} strokeWidth={2} /> Create Job
          </button>
        </div>
      </div>

      {/* Sliding Pill Status Tabs */}
      <div className="tabs" ref={tabsRef} role="tablist" aria-label="Job status filter">
        <span
          className="tabs__line"
          style={{
            width: tabIndicator.width,
            transform: `translateX(${tabIndicator.left}px)`,
            opacity: tabIndicator.ready ? 1 : 0,
          }}
        />
        {(
          [
            { id: "all", label: "All jobs", count: counts.all },
            { id: "open", label: "Open", count: counts.open },
            { id: "pending_approval", label: "Pending", count: counts.pending_approval },
            { id: "draft", label: "Drafts", count: counts.draft },
            { id: "offline", label: "Offline", count: counts.offline },
            { id: "deleted", label: "Deleted", count: counts.deleted },
          ] as Array<{ id: JobTab; label: string; count: number }>
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            aria-current={tab === item.id ? "page" : undefined}
            onClick={() => setTab(item.id)}
          >
            <span>{item.label}</span>
            <span className="badge">{item.count}</span>
          </button>
        ))}
      </div>

      {/* Search & Location Filter Toolbar */}
      <div className="toolbar">
        <div className="toolbar__search inwrap">
          <Search size={16} strokeWidth={1.8} />
          <input
            className="input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search job title, code, skill, or district..."
          />
        </div>

        {tab !== "deleted" && (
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
        )}
        <div className="admin-list-page-size">
          <AdminPageSizeSelect
            pageSize={tab === "deleted" ? deletedJobPageSize : jobPageSize}
            onPageSizeChange={(size) => {
              if (tab === "deleted") {
                setDeletedJobPageSize(size);
                setDeletedJobPage(1);
              } else {
                setJobPageSize(size);
                setJobPage(1);
              }
            }}
          />
        </div>
      </div>

      {/* Jobs Table or Soft-Deleted Archive */}
      <div className="table-wrap">
        {tab === "deleted" ? (
          <table className="table table--cards">
            <thead>
              <tr>
                <th>Job</th>
                <th>Department</th>
                <th>Previous Status</th>
                <th>Deleted At</th>
                <th style={{ textAlign: "right" }}>Restore</th>
              </tr>
            </thead>
            <tbody>
              {!filteredDeleted.length ? (
                <tr className="tr-empty">
                  <td colSpan={5} style={{ textAlign: "center", padding: 36 }} className="muted">
                    No soft-deleted jobs found.
                  </td>
                </tr>
              ) : (
                paginatedDeletedJobs.map((item) => (
                  <tr key={item.id}>
                    <td className="td-main">
                      <div className="cell__text">
                        <b>{item.title || `Job #${item.id}`}</b>
                        <small>{item.job_code || `ID ${item.id}`}</small>
                      </div>
                    </td>
                    <td data-hide-phone="true">{item.department || "—"}</td>
                    <td>
                      <span className="pill">{item.status || "archived"}</span>
                    </td>
                    <td className="muted" data-label="Deleted">
                      {item.deleted_at ? new Date(item.deleted_at).toLocaleString() : "—"}
                    </td>
                    <td className="td-actions" style={{ textAlign: "right" }}>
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
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        ) : (
          <table className="table table--cards">
            <thead>
              <tr>

                <th>Role & Client</th>
                <th>Location</th>
                <th>Compensation</th>
                <th>Quota</th>
                <th>Priority</th>
                <th>Status</th>
                <th style={{ textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {!filteredJobs.length ? (
                <tr className="tr-empty">
                  <td colSpan={7} style={{ textAlign: "center", padding: 36 }} className="muted">
                    No jobs match the current filters.
                  </td>
                </tr>
              ) : (
                paginatedJobs.map((job) => (
                  <tr key={job.id}>
                    <td className="td-main">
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
                                  {EDUCATION_LEVELS.find((e) => e.value === job.education_level)
                                    ?.label ?? job.education_level}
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
                                <span key={skill} className="tag">
                                  {skill}
                                </span>
                              ))}
                            </div>
                          )}
                      </div>
                    </td>
                    <td>
                      <div className="cell" style={{ gap: 6 }}>
                        <MapPin size={14} strokeWidth={1.8} className="muted" />
                        <div className="cell__text">
                          <b>{job.province_city || job.location || "Remote / Flexible"}</b>
                          {job.district && <small>{job.district}</small>}
                        </div>
                      </div>
                    </td>
                    <td>
                      {job.salary_min || job.salary_max ? (
                        <b>
                          ${job.salary_min ?? "—"} – ${job.salary_max ?? "—"}{" "}
                          <small className="muted">{job.currency}</small>
                        </b>
                      ) : (
                        <span className="muted">Negotiable</span>
                      )}
                    </td>
                    <td data-hide-phone="true">
                      <b>
                        {job.filled_count}/{job.headcount}
                      </b>
                    </td>
                    <td>
                      <span className={priorityPillClass(job.priority)}>{job.priority}</span>
                    </td>
                    <td>
                      <span className={statusPillClass(job.status)}>
                        {job.status.replace("_", " ")}
                      </span>
                    </td>
                    <td className="td-actions" style={{ textAlign: "right" }}>
                      <div style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
                        {job.status === "draft" && (
                          <button
                            type="button"
                            className="btn btn--sm"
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
                            <Send size={13} strokeWidth={1.8} /> Submit
                          </button>
                        )}
                        {job.status === "pending_approval" && (
                          <button
                            type="button"
                            className="btn btn--lime btn--sm"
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
                            <Check size={13} strokeWidth={2} /> Approve
                          </button>
                        )}
                        {job.status === "offline" && (
                          <button
                            type="button"
                            className="btn btn--lime btn--sm"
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
                        {["open", "in_progress", "partially_filled", "on_hold", "pending_approval", "draft"].includes(
                          job.status
                        ) && (
                            <button
                              type="button"
                              className="ibtn ibtn--line ibtn--sm"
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
                              <WifiOff size={14} strokeWidth={1.8} />
                            </button>
                          )}
                        <button
                          type="button"
                          className="ibtn ibtn--line ibtn--sm"
                          onClick={() => openEditDrawer(job)}
                          title="Edit job"
                          aria-label={`Edit ${job.title}`}
                        >
                          <Edit3 size={14} strokeWidth={1.8} />
                        </button>
                        <button
                          type="button"
                          className="ibtn ibtn--line ibtn--sm"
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
                          style={{ color: "var(--bad)" }}
                        >
                          <Trash2 size={14} strokeWidth={1.8} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>
      <div className="admin-list-pagination">
        {tab === "deleted" ? (
          <AdminPagination
            currentPage={deletedJobPage}
            totalItems={filteredDeleted.length}
            pageSize={deletedJobPageSize}
            onPageChange={setDeletedJobPage}
            itemLabel="deleted jobs"
          />
        ) : (
          <AdminPagination
            currentPage={jobPage}
            totalItems={filteredJobs.length}
            pageSize={jobPageSize}
            onPageChange={setJobPage}
            itemLabel="jobs"
          />
        )}
      </div>

      {/* Create / Edit Job Drawer */}
      {drawerOpen && (
        <div
          className="layer"
          role="dialog"
          aria-modal="true"
          aria-label={editingJob ? "Edit job" : "Create job"}
        >
          <div className="scrim" onClick={() => setDrawerOpen(false)} />
          <aside className="drawer drawer--wide">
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
                  <span>Department / Category</span>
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
                  <span>Gender</span>
                  <SearchableSelect
                    ariaLabel="Select preferred gender"
                    value={form.gender}
                    onChange={(val) => setForm((f) => ({ ...f, gender: val }))}
                    options={[
                      { value: "both", label: "Both" },
                      { value: "male", label: "Male" },
                      { value: "female", label: "Female" },
                    ]}
                  />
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
                  <span>Job Description (JD)</span>
                  <textarea
                    className="textarea"
                    rows={4}
                    value={form.description}
                    onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                    placeholder="Role overview, mission, and day-to-day responsibilities..."
                  />
                </label>

                <label className="field span2">
                  <span>Job Requirements (JR)</span>
                  <textarea
                    className="textarea"
                    rows={4}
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
