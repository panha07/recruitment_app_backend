"use client";

import { JobIcon } from "./JobIcon";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  Edit3,
  MapPin,
  Plus,
  RotateCcw,
  Send,
  Trash2,
  Wifi,
  WifiOff,
} from "lucide-react";
import {
  AgreementItem,
  ClientItem,
  DeletedJobItem,
  JobCreatePayload,
  JobItem,
  LocationItem,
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
  EmptyState,
  FilterTabs,
  FilterToolbar,
  PageHeader,
  PasteCopiedButton,
  ResumeDraftButton,
  SelectCheckbox,
  useSelection,
} from "./AdminListControls";
import { ConfirmModal } from "./ConfirmModal";
import { DataTable, DataTableColumn } from "./DataTable";
import { SearchableSelect } from "./SearchableSelect";
import { AdminPagination, usePagination } from "./AdminPagination";
import {
  CAMBODIA_PROVINCES,
  getDistrictsForProvince,
} from "@/lib/cambodiaLocations";
import { combineJdAndJr } from "@/lib/jobHelpers";
import { DatePeriod, matchesAnyDatePeriod } from "@/lib/dateFilter";
import {
  DEFAULT_JOB_CATEGORIES,
  EDUCATION_LEVELS,
  JobFormState,
  JobTab,
  PendingConfirmAction,
  StoredJobDraft,
  defaultJobForm,
  hasJobDraftContent,
  jobToFormState,
} from "./jobs/jobFormConfig";
import { JobFormDrawer } from "./jobs/JobFormDrawer";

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
  const [form, setForm] = useState<JobFormState>(() => defaultJobForm([], [], []));
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<PendingConfirmAction | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const [draftRestored, setDraftRestored] = useState(false);
  const jobDraftStorageKey = STORAGE_KEYS.jobDraft(getStoredUser()?.id);
  const hasSavedDraft = useLocalDraftPresence<StoredJobDraft>(
    jobDraftStorageKey,
    hasJobDraftContent
  );
  const copiedJob = useCopiedRecord<JobFormState>(STORAGE_KEYS.copiedJob);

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
    setForm(defaultJobForm(clients, agreements, locations));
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
        : defaultJobForm(clients, agreements, locations)
    );
    setFormError(null);
    setDrawerOpen(true);
  };

  const discardJobDraft = () => {
    removeLocalValue(jobDraftStorageKey);
    setDraftRestored(false);
    setForm(defaultJobForm(clients, agreements, locations));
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

      <JobFormDrawer
        open={drawerOpen}
        editingJob={editingJob}
        form={form}
        setForm={setForm}
        submitting={submitting}
        formError={formError}
        clients={clients}
        agreements={agreements}
        clientAgreements={clientAgreements}
        locations={locations}
        categoryOptions={categoryOptions}
        provinceOptions={provinceOptions}
        districtOptions={districtOptions}
        copiedLabel={copiedJob?.label}
        draftRestored={draftRestored}
        onClose={() => setDrawerOpen(false)}
        onSave={handleSaveJob}
        onPasteCopied={pasteCopiedJobIntoForm}
        onClearCopied={() => removeLocalValue(STORAGE_KEYS.copiedJob)}
        onDiscardDraft={discardJobDraft}
        onClientChange={handleClientChange}
        onLocationPresetChange={handleLocationPresetChange}
        onManageCategories={onManageCategories}
      />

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
