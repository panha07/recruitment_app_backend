"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Ban,
  Building2,
  Calendar,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  MapPin,
  MessageSquarePlus,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Trash2,
  Users,
  Video,
  X,
} from "lucide-react";
import {
  addInterviewFeedback,
  ClientItem,
  createInterview,
  DeletedInterviewItem,
  DEMO_CLIENTS,
  fetchApplications,
  fetchClients,
  fetchDeletedInterviews,
  fetchInterviews,
  InterviewCreatePayload,
  InterviewItem,
  KanbanApplication,
  restoreInterview,
  softDeleteInterview,
  updateInterview,
} from "@/lib/api";
import {
  BulkActionBar,
  CompanyContactPreview,
  EmptyState,
  FilterTabs,
  FilterToolbar,
  getClientContactKey,
  getClientContacts,
  PageHeader,
  SelectCheckbox,
  useSelection,
} from "./AdminListControls";
import { AdminPagination, usePagination } from "./AdminPagination";
import { ConfirmModal, ConfirmTone } from "./ConfirmModal";
import { DataTable, DataTableColumn } from "./DataTable";
import { DateTimePicker } from "./DateTimePicker";
import { SearchableSelect } from "./SearchableSelect";

type InterviewTab = "calendar" | "all" | "scheduled" | "completed" | "cancelled" | "deleted";

interface PendingConfirmAction {
  title: string;
  description: string;
  confirmLabel: string;
  tone: ConfirmTone;
  icon: "alert" | "restore" | "check";
  run: () => Promise<void>;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

const ROUND_LABELS: Record<string, string> = {
  hr: "HR Screen",
  technical: "Technical",
  management: "Management",
  final: "Final Panel",
};

const TYPE_LABELS: Record<string, string> = {
  online: "Online",
  phone: "Phone",
  onsite: "Onsite",
};

const DEMO_APPLICATIONS: KanbanApplication[] = [
  {
    id: 201,
    candidate_id: 1,
    candidate_name: "Sokha Meas",
    job_id: 101,
    client_id: 1,
    client_name: "Wing Digital",
    job_title: "Senior Full-Stack Engineer",
    stage: "interviewing",
  },
  {
    id: 202,
    candidate_id: 2,
    candidate_name: "Dara Chan",
    job_id: 102,
    client_id: 2,
    client_name: "Mekong Cloud",
    job_title: "Finance & FP&A Manager",
    stage: "submitted",
  },
  {
    id: 203,
    candidate_id: 3,
    candidate_name: "Bopha Keo",
    job_id: 103,
    client_id: 3,
    client_name: "Bayon Retail",
    job_title: "Product Designer",
    stage: "interviewing",
  },
];

function createSeedInterviews(): InterviewItem[] {
  const base = new Date();
  const atOffset = (days: number, hour: number, minute: number) => {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days, hour, minute, 0, 0);
    return d.toISOString();
  };
  return [
    {
      id: 901,
      application_id: 201,
      round_name: "technical",
      interview_type: "online",
      scheduled_at: atOffset(0, 9, 30),
      timezone: "Asia/Phnom_Penh",
      location_or_link: "https://meet.google.com/kindro-tech-901",
      interviewer_names: ["Rithy Phan", "Vannak Sok"],
      status: "scheduled",
      result: "pending",
      feedbacks: [],
    },
    {
      id: 902,
      application_id: 202,
      round_name: "hr",
      interview_type: "phone",
      scheduled_at: atOffset(0, 14, 0),
      timezone: "Asia/Phnom_Penh",
      location_or_link: "+855 12 889 410",
      interviewer_names: ["Sreyneang Ly"],
      status: "scheduled",
      result: "pending",
      feedbacks: [],
    },
    {
      id: 903,
      application_id: 203,
      round_name: "management",
      interview_type: "onsite",
      scheduled_at: atOffset(1, 10, 30),
      timezone: "Asia/Phnom_Penh",
      location_or_link: "Kindro HQ · Meeting Room B",
      interviewer_names: ["Narith Kem", "Sreyneang Ly"],
      status: "rescheduled",
      result: "pending",
      feedbacks: [],
    },
    {
      id: 904,
      application_id: 201,
      round_name: "hr",
      interview_type: "online",
      scheduled_at: atOffset(-2, 11, 0),
      timezone: "Asia/Phnom_Penh",
      location_or_link: "https://meet.google.com/kindro-hr-904",
      interviewer_names: ["Sreyneang Ly"],
      status: "completed",
      result: "passed",
      feedbacks: [
        {
          id: 1,
          interview_id: 904,
          reviewer_user_id: 1,
          score: 4.5,
          recommendation: "pass",
          comments: "Strong architecture depth and clear product ownership.",
          is_internal: true,
          created_at: atOffset(-2, 12, 15),
        },
      ],
    },
  ];
}

function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function toLocalDateTimeInput(date: Date): string {
  const tzOffsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - tzOffsetMs).toISOString().slice(0, 16);
}

function formatTimeShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatDateTimeFull(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString([], {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function statusPillClass(status: string): string {
  if (status === "completed") return "pill pill--good";
  if (status === "scheduled") return "pill pill--info";
  if (status === "rescheduled") return "pill pill--warn";
  if (status === "cancelled" || status === "no_show") return "pill pill--bad";
  return "pill pill--plain";
}

function resultPillClass(result: string): string {
  if (result === "passed") return "pill pill--good";
  if (result === "failed" || result === "no_show") return "pill pill--bad";
  return "pill pill--plain";
}

function isUrl(value: string): boolean {
  return /^https?:\/\//i.test(value.trim());
}

export function InterviewsView({
  isLiveConnected,
  onOpenAuth,
  onShowToast,
  onInterviewsChanged,
}: {
  isLiveConnected: boolean;
  onOpenAuth: () => void;
  onShowToast: (message: string) => void;
  onInterviewsChanged?: () => void;
}) {
  const [interviews, setInterviews] = useState<InterviewItem[]>(() =>
    isLiveConnected ? [] : createSeedInterviews()
  );
  const [deletedInterviews, setDeletedInterviews] = useState<DeletedInterviewItem[]>([]);
  const [applications, setApplications] = useState<KanbanApplication[]>(() =>
    isLiveConnected ? [] : DEMO_APPLICATIONS
  );
  const [clients, setClients] = useState<ClientItem[]>(() =>
    isLiveConnected ? [] : DEMO_CLIENTS
  );

  const [tab, setTab] = useState<InterviewTab>("calendar");
  const [search, setSearch] = useState("");
  const [roundFilter, setRoundFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [currentMonth, setCurrentMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDayKey, setSelectedDayKey] = useState(() => toDateKey(new Date()));

  // Schedule / Reschedule drawer state
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingInterview, setEditingInterview] = useState<InterviewItem | null>(null);
  const [formCompanyId, setFormCompanyId] = useState("");
  const [formAppId, setFormAppId] = useState("");
  const [formContactKey, setFormContactKey] = useState("");
  const [formAt, setFormAt] = useState("");
  const [formRound, setFormRound] = useState<NonNullable<InterviewCreatePayload["round_name"]>>("hr");
  const [formType, setFormType] = useState<NonNullable<InterviewCreatePayload["interview_type"]>>("online");
  const [formLocation, setFormLocation] = useState("");
  const [formInterviewers, setFormInterviewers] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Feedback / Outcome drawer state
  const [feedbackTarget, setFeedbackTarget] = useState<InterviewItem | null>(null);
  const [fbRecommendation, setFbRecommendation] = useState<"pass" | "hold" | "fail">("pass");
  const [fbResult, setFbResult] = useState<"passed" | "failed" | "no_show" | "pending">("passed");
  const [fbScore, setFbScore] = useState("4");
  const [fbComments, setFbComments] = useState("");
  const [fbInternal, setFbInternal] = useState(true);
  const [fbSaving, setFbSaving] = useState(false);
  const [fbError, setFbError] = useState<string | null>(null);

  const [confirmAction, setConfirmAction] = useState<PendingConfirmAction | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const loadData = useCallback(async () => {
    if (!isLiveConnected) return;
    setLoading(true);
    setError(null);
    try {
      const [intRes, appRes, clientRes, delRes] = await Promise.all([
        fetchInterviews(),
        fetchApplications().catch(() => ({ items: [] })),
        fetchClients().catch(() => ({ items: [] })),
        fetchDeletedInterviews().catch(() => ({ items: [] })),
      ]);
      setInterviews(intRes.items || []);
      setApplications(appRes.items || []);
      setClients(clientRes.items || []);
      setDeletedInterviews(delRes.items || []);
      setDeletedInterviews(delRes.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load interview schedule");
    } finally {
      setLoading(false);
    }
  }, [isLiveConnected]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active && isLiveConnected) void loadData();
    });
    return () => {
      active = false;
    };
  }, [isLiveConnected, loadData]);

  const appMap = useMemo(() => {
    const map = new Map<number, KanbanApplication>();
    applications.forEach((app) => map.set(app.id, app));
    return map;
  }, [applications]);

  const clientMap = useMemo(() => {
    const map = new Map<number, ClientItem>();
    clients.forEach((client) => map.set(client.id, client));
    return map;
  }, [clients]);

  const eligibleApplications = useMemo(
    () => applications.filter((app) => ["submitted", "interviewing"].includes(app.stage)),
    [applications]
  );

  const companyFilteredApplications = useMemo(() => {
    if (!formCompanyId) return eligibleApplications;
    return eligibleApplications.filter((app) => String(app.client_id ?? "") === formCompanyId);
  }, [eligibleApplications, formCompanyId]);

  const selectedCompany = useMemo(() => {
    if (formCompanyId) return clientMap.get(Number(formCompanyId)) ?? null;
    if (formAppId) {
      const app = appMap.get(Number(formAppId));
      if (app?.client_id) return clientMap.get(app.client_id) ?? null;
    }
    return null;
  }, [appMap, clientMap, formAppId, formCompanyId]);

  const todayKey = toDateKey(new Date());

  const counts = useMemo(() => {
    let todayCount = 0;
    let scheduledCount = 0;
    let completedCount = 0;
    let cancelledCount = 0;
    for (const item of interviews) {
      const itemKey = toDateKey(new Date(item.scheduled_at));
      if (itemKey === todayKey && item.status !== "cancelled") todayCount += 1;
      if (item.status === "scheduled" || item.status === "rescheduled") scheduledCount += 1;
      else if (item.status === "completed") completedCount += 1;
      else if (item.status === "cancelled" || item.status === "no_show") cancelledCount += 1;
    }
    return {
      all: interviews.length,
      today: todayCount,
      scheduled: scheduledCount,
      completed: completedCount,
      cancelled: cancelledCount,
      deleted: deletedInterviews.length,
    };
  }, [deletedInterviews.length, interviews, todayKey]);

  const searchFilteredInterviews = useMemo(() => {
    const q = search.trim().toLowerCase();
    return interviews.filter((item) => {
      if (roundFilter !== "all" && item.round_name !== roundFilter) return false;
      if (typeFilter !== "all" && item.interview_type !== typeFilter) return false;
      if (!q) return true;
      const app = appMap.get(item.application_id);
      const haystack = [
        app?.candidate_name,
        app?.job_title,
        ROUND_LABELS[item.round_name] || item.round_name,
        item.location_or_link,
        ...(item.interviewer_names || []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [appMap, interviews, roundFilter, search, typeFilter]);

  const listFilteredInterviews = useMemo(() => {
    return searchFilteredInterviews.filter((item) => {
      if (tab === "scheduled") return item.status === "scheduled" || item.status === "rescheduled";
      if (tab === "completed") return item.status === "completed";
      if (tab === "cancelled") return item.status === "cancelled" || item.status === "no_show";
      return true;
    });
  }, [searchFilteredInterviews, tab]);

  const filteredDeleted = useMemo(() => {
    const q = search.trim().toLowerCase();
    return deletedInterviews.filter((item) => {
      if (!q) return true;
      const app = appMap.get(item.application_id);
      return [app?.candidate_name, app?.job_title, item.round_name, item.location_or_link]
        .filter(Boolean)
        .some((v) => v!.toLowerCase().includes(q));
    });
  }, [appMap, deletedInterviews, search]);

  const resetKey = `${tab}|${search}|${roundFilter}|${typeFilter}`;
  const listSelection = useSelection(listFilteredInterviews, (i) => i.id, resetKey);
  const deletedSelection = useSelection(filteredDeleted, (i) => i.id, resetKey);
  const listPagination = usePagination(listFilteredInterviews, { resetKey });
  const deletedPagination = usePagination(filteredDeleted, { resetKey });
  const activePagination = tab === "deleted" ? deletedPagination : listPagination;

  // Group filtered interviews by YYYY-MM-DD for calendar cells & selected agenda
  const eventsByDay = useMemo(() => {
    const map = new Map<string, InterviewItem[]>();
    const sorted = [...searchFilteredInterviews].sort(
      (a, b) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime()
    );
    for (const item of sorted) {
      const key = toDateKey(new Date(item.scheduled_at));
      const existing = map.get(key) ?? [];
      existing.push(item);
      map.set(key, existing);
    }
    return map;
  }, [searchFilteredInterviews]);

  const calendarDays = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const firstOfMonth = new Date(year, month, 1);
    const startOffset = firstOfMonth.getDay(); // 0=Sun..6=Sat
    const startDate = new Date(year, month, 1 - startOffset);
    return Array.from({ length: 42 }, (_, idx) => {
      const d = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + idx);
      return {
        date: d,
        key: toDateKey(d),
        inMonth: d.getMonth() === month,
        isToday: toDateKey(d) === todayKey,
      };
    });
  }, [currentMonth, todayKey]);

  const selectedDayEvents = eventsByDay.get(selectedDayKey) ?? [];

  const selectedDayLabel = useMemo(() => {
    const [y, m, d] = selectedDayKey.split("-").map(Number);
    if (!y || !m || !d) return selectedDayKey;
    return new Date(y, m - 1, d).toLocaleDateString([], {
      weekday: "long",
      month: "long",
      day: "numeric",
    });
  }, [selectedDayKey]);

  const selectedCompanyContacts = useMemo(
    () => getClientContacts(selectedCompany),
    [selectedCompany]
  );

  const selectedContact = useMemo(() => {
    if (!selectedCompanyContacts.length) return null;
    const matched = selectedCompanyContacts.find(
      (c, idx) => getClientContactKey(c, idx) === formContactKey
    );
    return matched ?? selectedCompanyContacts[0];
  }, [formContactKey, selectedCompanyContacts]);

  const openScheduleDrawer = (dateKey?: string) => {
    setEditingInterview(null);
    const defaultApp = eligibleApplications[0] ?? applications[0];
    const defaultCompany = defaultApp?.client_id ? clientMap.get(defaultApp.client_id) : undefined;
    const defaultContacts = getClientContacts(defaultCompany);
    setFormCompanyId(defaultApp?.client_id ? String(defaultApp.client_id) : "");
    setFormAppId(defaultApp ? String(defaultApp.id) : "");
    setFormContactKey(defaultContacts[0] ? getClientContactKey(defaultContacts[0], 0) : "");

    const targetDate = dateKey
      ? new Date(`${dateKey}T09:30:00`)
      : new Date(Date.now() + 24 * 60 * 60 * 1000);
    setFormAt(toLocalDateTimeInput(targetDate));
    setFormRound("hr");
    setFormType("online");
    setFormLocation("");
    setFormInterviewers("");
    setFormError(null);
    setDrawerOpen(true);
  };

  const openEditDrawer = (item: InterviewItem) => {
    setEditingInterview(item);
    const matchedApp = appMap.get(item.application_id);
    const company = matchedApp?.client_id ? clientMap.get(matchedApp.client_id) : undefined;
    const companyContacts = getClientContacts(company);
    const matchedIdx = item.client_contact_id
      ? companyContacts.findIndex((c) => c.id === item.client_contact_id)
      : item.contact_name
        ? companyContacts.findIndex((c) => c.name === item.contact_name)
        : 0;
    const resolvedIdx = matchedIdx >= 0 ? matchedIdx : 0;
    setFormCompanyId(matchedApp?.client_id ? String(matchedApp.client_id) : "");
    setFormAppId(String(item.application_id));
    setFormContactKey(
      companyContacts[resolvedIdx] ? getClientContactKey(companyContacts[resolvedIdx], resolvedIdx) : ""
    );
    setFormAt(toLocalDateTimeInput(new Date(item.scheduled_at)));
    setFormRound((item.round_name as NonNullable<InterviewCreatePayload["round_name"]>) || "hr");
    setFormType((item.interview_type as NonNullable<InterviewCreatePayload["interview_type"]>) || "online");
    setFormLocation(item.location_or_link || "");
    setFormInterviewers((item.interviewer_names || []).join(", "));
    setFormError(null);
    setDrawerOpen(true);
  };

  const handleSaveInterview = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!formAt) {
      setFormError("Select an interview date and time.");
      return;
    }
    if (!editingInterview && !formAppId) {
      setFormError("Select a candidate application.");
      return;
    }

    setSaving(true);
    setFormError(null);
    const parsedNames = formInterviewers
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const isoDate = new Date(formAt).toISOString();
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

    try {
      const contactPayload = selectedContact
        ? {
            client_contact_id: selectedContact.id ?? null,
            contact_name: selectedContact.name,
            contact_phone: selectedContact.phone || "",
            contact_position: selectedContact.title || "",
          }
        : {};

      if (editingInterview) {
        if (isLiveConnected) {
          const updated = await updateInterview(editingInterview.id, {
            scheduled_at: isoDate,
            round_name: formRound,
            interview_type: formType,
            timezone: tz,
            location_or_link: formLocation.trim(),
            interviewer_names: parsedNames,
            ...contactPayload,
          });
          setInterviews((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
          onInterviewsChanged?.();
        } else {
          setInterviews((prev) =>
            prev.map((i) =>
              i.id === editingInterview.id
                ? {
                    ...i,
                    scheduled_at: isoDate,
                    round_name: formRound,
                    interview_type: formType,
                    timezone: tz,
                    location_or_link: formLocation.trim(),
                    interviewer_names: parsedNames,
                    ...contactPayload,
                    status: i.status === "scheduled" ? "rescheduled" : i.status,
                  }
                : i
            )
          );
        }
        onShowToast("Interview schedule updated");
      } else {
        let toastMsg = "Interview scheduled";
        if (isLiveConnected) {
          const created = await createInterview({
            application_id: Number(formAppId),
            scheduled_at: isoDate,
            round_name: formRound,
            interview_type: formType,
            timezone: tz,
            location_or_link: formLocation.trim(),
            interviewer_names: parsedNames,
            ...contactPayload,
          });
          setInterviews((prev) => [...prev, created]);
          onInterviewsChanged?.();
          const notif = created.notifications;
          if (notif) {
            const sentTargets: string[] = [];
            if (notif.telegram_group_sent || notif.telegram_candidate_sent) {
              sentTargets.push("Telegram");
            }
            if (notif.candidate_email_sent) sentTargets.push("Candidate email");
            if ((notif.client_emails_sent?.length ?? 0) > 0) sentTargets.push("Client email");
            if (sentTargets.length > 0) {
              toastMsg = `Interview scheduled · Sent to ${sentTargets.join(", ")}`;
            }
          }
        } else {
          const created: InterviewItem = {
            id: Date.now(),
            application_id: Number(formAppId),
            round_name: formRound,
            interview_type: formType,
            scheduled_at: isoDate,
            timezone: tz,
            location_or_link: formLocation.trim(),
            interviewer_names: parsedNames,
            ...contactPayload,
            status: "scheduled",
            result: "pending",
            feedbacks: [],
          };
          setInterviews((prev) => [...prev, created]);
        }
        const scheduledDay = toDateKey(new Date(isoDate));
        setSelectedDayKey(scheduledDay);
        setCurrentMonth(new Date(new Date(isoDate).getFullYear(), new Date(isoDate).getMonth(), 1));
        onShowToast(toastMsg);
      }
      setDrawerOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save interview");
    } finally {
      setSaving(false);
    }
  };

  const openFeedbackDrawer = (item: InterviewItem) => {
    setFeedbackTarget(item);
    setFbRecommendation("pass");
    setFbResult(
      item.result === "passed" || item.result === "failed" || item.result === "no_show"
        ? item.result
        : "passed"
    );
    setFbScore("4");
    setFbComments("");
    setFbInternal(true);
    setFbError(null);
  };

  const handleSaveFeedback = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!feedbackTarget) return;
    setFbSaving(true);
    setFbError(null);
    const numericScore = fbScore ? Number(fbScore) : null;
    try {
      if (isLiveConnected) {
        const updated = await addInterviewFeedback(feedbackTarget.id, {
          recommendation: fbRecommendation,
          score: numericScore,
          comments: fbComments.trim(),
          is_internal: fbInternal,
          result: fbResult,
        });
        setInterviews((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
        onInterviewsChanged?.();
      } else {
        setInterviews((prev) =>
          prev.map((i) =>
            i.id === feedbackTarget.id
              ? {
                  ...i,
                  status: ["scheduled", "rescheduled"].includes(i.status) ? "completed" : i.status,
                  result: fbResult,
                  feedbacks: [
                    ...(i.feedbacks ?? []),
                    {
                      id: Date.now(),
                      interview_id: i.id,
                      reviewer_user_id: 1,
                      score: numericScore,
                      recommendation: fbRecommendation,
                      comments: fbComments.trim(),
                      is_internal: fbInternal,
                      created_at: new Date().toISOString(),
                    },
                  ],
                }
              : i
          )
        );
      }
      setFeedbackTarget(null);
      onShowToast("Interview feedback recorded");
    } catch (err) {
      setFbError(err instanceof Error ? err.message : "Could not save interview feedback");
    } finally {
      setFbSaving(false);
    }
  };

  const runStatusUpdate = async (
    targets: InterviewItem[],
    status: "completed" | "cancelled" | "no_show"
  ) => {
    if (!targets.length) return;
    try {
      if (isLiveConnected) {
        const updatedList = await Promise.all(
          targets.map((item) =>
            updateInterview(item.id, {
              status,
              ...(status === "no_show" ? { result: "no_show" } : {}),
            })
          )
        );
        const byId = new Map(updatedList.map((u) => [u.id, u]));
        setInterviews((prev) => prev.map((i) => byId.get(i.id) ?? i));
        onInterviewsChanged?.();
      } else {
        const ids = new Set(targets.map((t) => t.id));
        setInterviews((prev) =>
          prev.map((i) =>
            ids.has(i.id)
              ? { ...i, status, ...(status === "no_show" ? { result: "no_show" } : {}) }
              : i
          )
        );
      }
      listSelection.clear();
      onShowToast(`${targets.length} ${targets.length === 1 ? "interview" : "interviews"} marked ${status.replace("_", " ")}`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : "Status update failed");
    }
  };

  const runSoftDelete = async (targets: InterviewItem[]) => {
    if (!targets.length) return;
    try {
      if (isLiveConnected) {
        await Promise.all(targets.map((item) => softDeleteInterview(item.id)));
        await loadData();
        onInterviewsChanged?.();
      } else {
        const ids = new Set(targets.map((t) => t.id));
        const now = new Date().toISOString();
        setInterviews((prev) => prev.filter((i) => !ids.has(i.id)));
        setDeletedInterviews((prev) => [
          ...targets.map((t) => ({ ...t, deleted_at: now })),
          ...prev,
        ]);
      }
      listSelection.clear();
      onShowToast(`Moved ${targets.length} ${targets.length === 1 ? "interview" : "interviews"} to deleted`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : "Could not delete interview");
    }
  };

  const runRestore = async (targets: DeletedInterviewItem[]) => {
    if (!targets.length) return;
    try {
      if (isLiveConnected) {
        await Promise.all(targets.map((item) => restoreInterview(item.id)));
        await loadData();
        onInterviewsChanged?.();
      } else {
        const ids = new Set(targets.map((t) => t.id));
        setDeletedInterviews((prev) => prev.filter((d) => !ids.has(d.id)));
        setInterviews((prev) => [...prev, ...targets]);
      }
      deletedSelection.clear();
      onShowToast(`Restored ${targets.length} ${targets.length === 1 ? "interview" : "interviews"}`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : "Restore failed");
    }
  };

  const selectedOpenForCancel = listSelection.selectedItems.filter(
    (item) => item.status === "scheduled" || item.status === "rescheduled"
  );

  const interviewColumns: DataTableColumn<InterviewItem>[] = [
    {
      key: "candidate",
      header: listFilteredInterviews.length > 0 ? (
        <span className="dt-select-head">
          <SelectCheckbox
            checked={listSelection.allSelected}
            indeterminate={listSelection.isPartial}
            onChange={listSelection.toggleAll}
            ariaLabel="Select all filtered interviews"
          />
          <span>Candidate &amp; Role</span>
        </span>
      ) : "Candidate & Role",
      className: "td-main",
      render: (item) => {
        const app = appMap.get(item.application_id);
        return (
          <div className="cell" style={{ gap: 10 }}>
            <SelectCheckbox
              checked={listSelection.isSelected(item.id)}
              onChange={() => listSelection.toggleItem(item.id)}
              ariaLabel={`Select interview ${item.id}`}
            />
            <div className="cell__text" style={{ gap: 2 }}>
              <b>{app?.candidate_name || `Application #${item.application_id}`}</b>
              <small>
                {app?.client_name ? `${app.client_name} · ` : ""}
                {app?.job_title || `Round: ${ROUND_LABELS[item.round_name] || item.round_name}`}
              </small>
            </div>
          </div>
        );
      },
    },
    {
      key: "when",
      header: "Date & Time",
      render: (item) => (
        <div className="cell__text" style={{ gap: 2 }}>
          <b>{formatDateTimeFull(item.scheduled_at)}</b>
          <small>{item.timezone || "UTC"}</small>
        </div>
      ),
    },
    {
      key: "round",
      header: "Round & Format",
      render: (item) => (
        <div style={{ display: "inline-flex", flexWrap: "wrap", gap: 6 }}>
          <span className="pill pill--plain">{ROUND_LABELS[item.round_name] || item.round_name}</span>
          <span className="tag">{TYPE_LABELS[item.interview_type] || item.interview_type}</span>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (item) => (
        <div style={{ display: "inline-flex", flexWrap: "wrap", gap: 6 }}>
          <span className={statusPillClass(item.status)}>{item.status.replace("_", " ")}</span>
          {item.result && item.result !== "pending" && (
            <span className={resultPillClass(item.result)}>{item.result.replace("_", " ")}</span>
          )}
        </div>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      className: "td-actions",
      render: (item) => {
        const isActiveSlot = item.status === "scheduled" || item.status === "rescheduled";
        return (
          <div style={{ display: "inline-flex", gap: 6, alignItems: "center", justifyContent: "flex-end", flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn--sm"
              onClick={() => openFeedbackDrawer(item)}
              title="Record scorecard feedback"
            >
              <MessageSquarePlus size={13} /> Feedback
            </button>
            {isActiveSlot && (
              <button
                type="button"
                className="btn btn--sm"
                onClick={() => openEditDrawer(item)}
                title="Reschedule or edit"
              >
                <Pencil size={13} /> Edit
              </button>
            )}
            <button
              type="button"
              className="ibtn"
              onClick={() =>
                setConfirmAction({
                  title: "Move interview to deleted archive?",
                  description: "You can restore this interview later from the Deleted tab.",
                  confirmLabel: "Yes, Delete",
                  tone: "danger",
                  icon: "alert",
                  run: () => runSoftDelete([item]),
                })
              }
              aria-label={`Delete interview ${item.id}`}
              title="Delete interview"
              style={{ color: "var(--bad)" }}
            >
              <Trash2 size={14} />
            </button>
          </div>
        );
      },
    },
  ];

  const deletedColumns: DataTableColumn<DeletedInterviewItem>[] = [
    {
      key: "candidate",
      header: filteredDeleted.length > 0 ? (
        <span className="dt-select-head">
          <SelectCheckbox
            checked={deletedSelection.allSelected}
            indeterminate={deletedSelection.isPartial}
            onChange={deletedSelection.toggleAll}
            ariaLabel="Select all deleted interviews"
          />
          <span>Candidate &amp; Role</span>
        </span>
      ) : "Candidate & Role",
      className: "td-main",
      render: (item) => {
        const app = appMap.get(item.application_id);
        return (
          <div className="cell" style={{ gap: 10 }}>
            <SelectCheckbox
              checked={deletedSelection.isSelected(item.id)}
              onChange={() => deletedSelection.toggleItem(item.id)}
              ariaLabel={`Select deleted interview ${item.id}`}
            />
            <div className="cell__text" style={{ gap: 2 }}>
              <b>{app?.candidate_name || `Application #${item.application_id}`}</b>
              <small>{ROUND_LABELS[item.round_name] || item.round_name} · {formatDateTimeFull(item.scheduled_at)}</small>
            </div>
          </div>
        );
      },
    },
    {
      key: "deleted_at",
      header: "Deleted At",
      className: "muted",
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
              title: "Restore this interview?",
              description: "Returns the interview record back to your schedule calendar.",
              confirmLabel: "Yes, Restore",
              tone: "lime",
              icon: "restore",
              run: () => runRestore([item]),
            })
          }
        >
          <RotateCcw size={13} /> Restore
        </button>
      ),
    },
  ];

  const jumpToday = () => {
    const now = new Date();
    setCurrentMonth(new Date(now.getFullYear(), now.getMonth(), 1));
    setSelectedDayKey(toDateKey(now));
  };

  return (
    <div className="admin-list-page">
      <PageHeader
        title="Interview Calendar"
        subtitle="Coordinate candidate interviews across rounds, rooms, and recruiters."
        meta={[
          `${counts.today} today`,
          `${counts.scheduled} upcoming`,
          `${counts.completed} completed`,
          !isLiveConnected ? (
            <button
              key="demo-auth"
              type="button"
              onClick={onOpenAuth}
              style={{ color: "var(--accent-text)" }}
            >
              Demo data · Connect Flask API
            </button>
          ) : undefined,
        ]}
        onRefresh={isLiveConnected ? () => void loadData() : undefined}
        refreshing={loading}
        refreshDisabled={loading}
        refreshLabel="Reload interviews"
        actions={
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => openScheduleDrawer(selectedDayKey)}
          >
            <CalendarPlus size={15} /> Schedule interview
          </button>
        }
      />

      <FilterTabs<InterviewTab>
        tone="dark"
        ariaLabel="Interview schedule views"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "calendar", label: "Calendar" },
          { value: "all", label: "All", count: counts.all },
          { value: "scheduled", label: "Scheduled", count: counts.scheduled },
          { value: "completed", label: "Completed", count: counts.completed },
          { value: "cancelled", label: "Cancelled", count: counts.cancelled },
          { value: "deleted", label: "Deleted", count: counts.deleted },
        ]}
      />

      <FilterToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search candidate, job title, interviewer, or link..."
        searchLabel="Search interviews"
        filters={
          tab !== "deleted" ? (
            <>
              <SearchableSelect
                autoWidth
                pill
                ariaLabel="Filter by interview round"
                placeholder="All rounds"
                searchPlaceholder="Search round..."
                value={roundFilter}
                onChange={setRoundFilter}
                options={[
                  { value: "all", label: "All rounds" },
                  { value: "hr", label: "HR Screen" },
                  { value: "technical", label: "Technical" },
                  { value: "management", label: "Management" },
                  { value: "final", label: "Final Panel" },
                ]}
              />
              <SearchableSelect
                autoWidth
                pill
                ariaLabel="Filter by format"
                placeholder="All formats"
                searchPlaceholder="Search format..."
                value={typeFilter}
                onChange={setTypeFilter}
                options={[
                  { value: "all", label: "All formats" },
                  { value: "online", label: "Online" },
                  { value: "phone", label: "Phone" },
                  { value: "onsite", label: "Onsite" },
                ]}
              />
            </>
          ) : undefined
        }
        pagination={tab !== "calendar" ? activePagination : undefined}
      />

      {error && (
        <div
          role="alert"
          style={{
            color: "var(--bad)",
            background: "var(--bad-soft)",
            borderRadius: 12,
            padding: "10px 14px",
            marginBottom: 12,
          }}
        >
          {error}
        </div>
      )}

      {tab === "calendar" ? (
        <div className="ical-layout">
          {/* Month Grid */}
          <section className="card ical-board" aria-label="Monthly interview calendar">
            <header className="ical-board__head">
              <div className="ical-board__title">
                <Calendar size={18} strokeWidth={1.9} aria-hidden="true" />
                <h2>
                  {currentMonth.toLocaleDateString([], { month: "long", year: "numeric" })}
                </h2>
              </div>
              <div className="ical-board__nav">
                <button type="button" className="btn btn--sm" onClick={jumpToday}>
                  Today
                </button>
                <button
                  type="button"
                  className="ibtn ibtn--line"
                  aria-label="Previous month"
                  onClick={() =>
                    setCurrentMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))
                  }
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  className="ibtn ibtn--line"
                  aria-label="Next month"
                  onClick={() =>
                    setCurrentMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))
                  }
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </header>

            <div className="ical-weekdays" aria-hidden="true">
              {WEEKDAYS.map((day) => (
                <span key={day}>{day}</span>
              ))}
            </div>

            <div className="ical-grid" role="grid" aria-label="Calendar days">
              {calendarDays.map((cell) => {
                const dayEvents = eventsByDay.get(cell.key) ?? [];
                const isSelected = cell.key === selectedDayKey;
                return (
                  <div
                    key={cell.key}
                    role="gridcell"
                    aria-selected={isSelected}
                    tabIndex={0}
                    className={`ical-cell${cell.inMonth ? "" : " is-outside"}${cell.isToday ? " is-today" : ""}${isSelected ? " is-selected" : ""}`}
                    onClick={() => {
                      setSelectedDayKey(cell.key);
                      if (!cell.inMonth) {
                        setCurrentMonth(new Date(cell.date.getFullYear(), cell.date.getMonth(), 1));
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedDayKey(cell.key);
                      }
                    }}
                  >
                    <div className="ical-cell__top">
                      <span className="ical-cell__num">{cell.date.getDate()}</span>
                      {dayEvents.length > 0 && (
                        <span className="ical-cell__count">{dayEvents.length}</span>
                      )}
                    </div>
                    <div className="ical-cell__events">
                      {dayEvents.slice(0, 3).map((ev) => {
                        const app = appMap.get(ev.application_id);
                        return (
                          <button
                            key={ev.id}
                            type="button"
                            className={`ical-chip ical-chip--${ev.status}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedDayKey(cell.key);
                              openEditDrawer(ev);
                            }}
                            title={`${formatTimeShort(ev.scheduled_at)} · ${app?.candidate_name || "Candidate"}`}
                          >
                            <span className="ical-chip__time">{formatTimeShort(ev.scheduled_at)}</span>
                            <span className="ical-chip__name">
                              {app?.candidate_name || `#${ev.application_id}`}
                            </span>
                          </button>
                        );
                      })}
                      {dayEvents.length > 3 && (
                        <span className="ical-cell__more">+{dayEvents.length - 3} more</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Day Agenda Sidebar */}
          <aside className="card ical-agenda" aria-label="Selected day agenda">
            <header className="ical-agenda__head">
              <div>
                <span className="ical-agenda__eyebrow">Selected day</span>
                <h3>{selectedDayLabel}</h3>
              </div>
              <button
                type="button"
                className="btn btn--sm btn--lime"
                onClick={() => openScheduleDrawer(selectedDayKey)}
              >
                <Plus size={13} /> Add
              </button>
            </header>

            {loading && interviews.length === 0 ? (
              <EmptyState
                variant="compact"
                loading
                icon={<Calendar size={18} strokeWidth={1.8} />}
                title="Loading schedule…"
                description="Syncing interviews."
              />
            ) : selectedDayEvents.length === 0 ? (
              <EmptyState
                variant="compact"
                icon={<CalendarPlus size={18} strokeWidth={1.8} />}
                title="No interviews scheduled"
                description="Pick another date on the calendar or schedule a round for this day."
                actions={
                  <button
                    type="button"
                    className="btn btn--primary btn--sm"
                    onClick={() => openScheduleDrawer(selectedDayKey)}
                  >
                    <Plus size={13} /> Schedule on this day
                  </button>
                }
              />
            ) : (
              <div className="ical-agenda__list">
                {selectedDayEvents.map((ev) => {
                  const app = appMap.get(ev.application_id);
                  const company = app?.client_id ? clientMap.get(app.client_id) : undefined;
                  const canModify = ev.status === "scheduled" || ev.status === "rescheduled";
                  return (
                    <article key={ev.id} className="ical-event-card">
                      <div className="ical-event-card__top">
                        <span className="ical-event-card__time">
                          <Clock size={13} aria-hidden="true" />
                          {formatTimeShort(ev.scheduled_at)}
                        </span>
                        <div style={{ display: "inline-flex", gap: 4 }}>
                          <span className={statusPillClass(ev.status)}>
                            {ev.status.replace("_", " ")}
                          </span>
                          {ev.result && ev.result !== "pending" && (
                            <span className={resultPillClass(ev.result)}>
                              {ev.result.replace("_", " ")}
                            </span>
                          )}
                        </div>
                      </div>

                      <div>
                        <h4>{app?.candidate_name || `Application #${ev.application_id}`}</h4>
                        <p className="muted">
                          {app?.job_title || "Recruitment application"} ·{" "}
                          {ROUND_LABELS[ev.round_name] || ev.round_name}
                        </p>
                      </div>

                      <div className="ical-event-card__meta">
                        {(company || app?.client_name) && (() => {
                          const assignedName = ev.contact_name || company?.contact_person;
                          const assignedPos = ev.contact_name ? ev.contact_position : company?.contact_position;
                          const assignedPhone = ev.contact_name ? ev.contact_phone : company?.contact_phone;
                          return (
                            <span>
                              <Building2 size={13} aria-hidden="true" />
                              <span>
                                <b>{company?.name || app?.client_name}</b>
                                {assignedName && (
                                  <>
                                    {" · "}
                                    {assignedName}
                                    {assignedPos ? ` (${assignedPos})` : ""}
                                    {assignedPhone ? ` · ${assignedPhone}` : ""}
                                  </>
                                )}
                              </span>
                            </span>
                          );
                        })()}
                        <span>
                          {ev.interview_type === "online" ? (
                            <Video size={13} aria-hidden="true" />
                          ) : ev.interview_type === "phone" ? (
                            <Phone size={13} aria-hidden="true" />
                          ) : (
                            <MapPin size={13} aria-hidden="true" />
                          )}
                          {ev.location_or_link ? (
                            isUrl(ev.location_or_link) ? (
                              <a
                                href={ev.location_or_link}
                                target="_blank"
                                rel="noreferrer"
                                className="ical-link"
                              >
                                Join meeting <ExternalLink size={11} />
                              </a>
                            ) : (
                              ev.location_or_link
                            )
                          ) : (
                            TYPE_LABELS[ev.interview_type] || ev.interview_type
                          )}
                        </span>
                        {ev.interviewer_names?.length > 0 && (
                          <span>
                            <Users size={13} aria-hidden="true" />
                            {ev.interviewer_names.join(", ")}
                          </span>
                        )}
                      </div>

                      <div className="ical-event-card__actions">
                        <button
                          type="button"
                          className="btn btn--sm"
                          onClick={() => openFeedbackDrawer(ev)}
                        >
                          <MessageSquarePlus size={13} /> Feedback
                        </button>
                        {canModify && (
                          <button
                            type="button"
                            className="btn btn--sm"
                            onClick={() => openEditDrawer(ev)}
                          >
                            <Pencil size={13} /> Reschedule
                          </button>
                        )}
                        {canModify && (
                          <button
                            type="button"
                            className="ibtn"
                            title="Cancel interview"
                            aria-label="Cancel interview"
                            style={{ color: "var(--bad)" }}
                            onClick={() =>
                              setConfirmAction({
                                title: "Cancel this interview?",
                                description: "Marks this slot as cancelled.",
                                confirmLabel: "Cancel Interview",
                                tone: "danger",
                                icon: "alert",
                                run: () => runStatusUpdate([ev], "cancelled"),
                              })
                            }
                          >
                            <Ban size={14} />
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </aside>
        </div>
      ) : (
        <>
          <BulkActionBar
            selectedCount={tab === "deleted" ? deletedSelection.selectedCount : listSelection.selectedCount}
            itemLabel={
              tab === "deleted"
                ? deletedSelection.selectedCount === 1
                  ? "deleted interview"
                  : "deleted interviews"
                : listSelection.selectedCount === 1
                  ? "interview"
                  : "interviews"
            }
            onClear={tab === "deleted" ? deletedSelection.clear : listSelection.clear}
            actions={
              tab === "deleted" ? (
                <button
                  type="button"
                  className="btn btn--lime btn--sm"
                  onClick={() =>
                    setConfirmAction({
                      title: `Restore ${deletedSelection.selectedCount} selected?`,
                      description: "Selected interviews will return to your calendar.",
                      confirmLabel: `Restore (${deletedSelection.selectedCount})`,
                      tone: "lime",
                      icon: "restore",
                      run: () => runRestore(deletedSelection.selectedItems),
                    })
                  }
                >
                  <RotateCcw size={13} /> Restore ({deletedSelection.selectedCount})
                </button>
              ) : (
                <>
                  {selectedOpenForCancel.length > 0 && (
                    <>
                      <button
                        type="button"
                        className="btn btn--lime btn--sm"
                        onClick={() => void runStatusUpdate(selectedOpenForCancel, "completed")}
                      >
                        <Check size={13} /> Complete ({selectedOpenForCancel.length})
                      </button>
                      <button
                        type="button"
                        className="btn btn--sm"
                        onClick={() =>
                          setConfirmAction({
                            title: `Cancel ${selectedOpenForCancel.length} selected?`,
                            description: "Selected interview slots will be marked as cancelled.",
                            confirmLabel: `Cancel (${selectedOpenForCancel.length})`,
                            tone: "warn",
                            icon: "alert",
                            run: () => runStatusUpdate(selectedOpenForCancel, "cancelled"),
                          })
                        }
                      >
                        <Ban size={13} /> Cancel ({selectedOpenForCancel.length})
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="btn btn--danger btn--sm"
                    onClick={() =>
                      setConfirmAction({
                        title: `Delete ${listSelection.selectedCount} selected?`,
                        description: "Selected interviews will move to the Deleted archive tab.",
                        confirmLabel: `Delete (${listSelection.selectedCount})`,
                        tone: "danger",
                        icon: "alert",
                        run: () => runSoftDelete(listSelection.selectedItems),
                      })
                    }
                  >
                    <Trash2 size={13} /> Delete ({listSelection.selectedCount})
                  </button>
                </>
              )
            }
          />

          <div className="table-wrap">
            {loading && interviews.length === 0 && tab !== "deleted" ? (
              <EmptyState
                variant="table"
                loading
                icon={<Calendar size={20} strokeWidth={1.8} />}
                title="Loading interviews…"
                description="Fetching schedule and candidate applications."
              />
            ) : tab === "deleted" ? (
              <DataTable
                columns={deletedColumns}
                rows={deletedPagination.pagedItems}
                rowKey={(item) => item.id}
                rowClassName={(item) => (deletedSelection.isSelected(item.id) ? "is-selected" : undefined)}
                emptyMessage={
                  <EmptyState
                    variant="table"
                    icon={<Trash2 size={20} strokeWidth={1.8} />}
                    title="No deleted interviews"
                    description="Soft-deleted interview schedules appear here for restore."
                    actions={
                      <button type="button" className="btn" onClick={() => setTab("calendar")}>
                        Back to calendar
                      </button>
                    }
                  />
                }
              />
            ) : (
              <DataTable
                columns={interviewColumns}
                rows={listPagination.pagedItems}
                rowKey={(item) => item.id}
                rowClassName={(item) => (listSelection.isSelected(item.id) ? "is-selected" : undefined)}
                emptyMessage={
                  <EmptyState
                    variant="table"
                    icon={<Calendar size={20} strokeWidth={1.8} />}
                    title="No interviews match these filters"
                    description="Reset filters or schedule a new interview slot."
                    actions={
                      <>
                        {(search || roundFilter !== "all" || typeFilter !== "all" || tab !== "all") && (
                          <button
                            type="button"
                            className="btn"
                            onClick={() => {
                              setSearch("");
                              setRoundFilter("all");
                              setTypeFilter("all");
                              setTab("all");
                            }}
                          >
                            Reset filters
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn--primary"
                          onClick={() => openScheduleDrawer(selectedDayKey)}
                        >
                          <CalendarPlus size={14} /> Schedule interview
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
            itemLabel={tab === "deleted" ? "deleted interviews" : "interviews"}
          />
        </>
      )}

      {/* Schedule / Reschedule Drawer */}
      {drawerOpen && (
        <div
          className="layer"
          role="dialog"
          aria-modal="true"
          aria-label={editingInterview ? "Reschedule interview" : "Schedule interview"}
        >
          <div className="scrim" onClick={() => !saving && setDrawerOpen(false)} />
          <aside className="drawer">
            <div className="drawer__head">
              <div>
                <h2>{editingInterview ? "Reschedule & Edit Interview" : "Schedule Interview"}</h2>
                <p>
                  {editingInterview
                    ? "Updating date/time on a scheduled interview automatically marks it rescheduled."
                    : "Choose an application in Submitted or Interviewing stage."}
                </p>
              </div>
              <button
                type="button"
                className="ibtn ibtn--line"
                onClick={() => !saving && setDrawerOpen(false)}
                aria-label="Close interview drawer"
              >
                <X size={16} />
              </button>
            </div>

            <form className="drawer__body" onSubmit={handleSaveInterview}>
              <section className="card" style={{ padding: 16, display: "grid", gap: 14 }}>
                {!editingInterview ? (
                  <>
                    <div className="field">
                      <span>Company</span>
                      <SearchableSelect
                        ariaLabel="Select company"
                        placeholder="All companies"
                        searchPlaceholder="Search company or contact..."
                        value={formCompanyId || "all"}
                        onChange={(val) => {
                          const nextCompanyId = val === "all" ? "" : val;
                          setFormCompanyId(nextCompanyId);
                          const nextCompany = nextCompanyId ? clientMap.get(Number(nextCompanyId)) : undefined;
                          const nextContacts = getClientContacts(nextCompany);
                          setFormContactKey(nextContacts[0] ? getClientContactKey(nextContacts[0], 0) : "");
                          const currentApp = appMap.get(Number(formAppId));
                          if (nextCompanyId && String(currentApp?.client_id ?? "") !== nextCompanyId) {
                            const nextMatch = eligibleApplications.find(
                              (a) => String(a.client_id ?? "") === nextCompanyId
                            );
                            setFormAppId(nextMatch ? String(nextMatch.id) : "");
                          }
                        }}
                        options={[
                          { value: "all", label: "All companies" },
                          ...clients.map((client) => ({
                            value: String(client.id),
                            label: client.name,
                            sub: [client.industry, `${getClientContacts(client).length} contact${getClientContacts(client).length === 1 ? "" : "s"}`].filter(Boolean).join(" · "),
                          })),
                        ]}
                      />
                    </div>

                    <div className="field">
                      <span>Candidate Application *</span>
                      <SearchableSelect
                        ariaLabel="Select application"
                        placeholder={
                          companyFilteredApplications.length > 0
                            ? "Choose application..."
                            : "No submitted/interviewing applications for this company"
                        }
                        searchPlaceholder="Search candidate or job..."
                        value={formAppId}
                        onChange={(nextAppId) => {
                          setFormAppId(nextAppId);
                          const app = appMap.get(Number(nextAppId));
                          if (app?.client_id) {
                            const nextCid = String(app.client_id);
                            setFormCompanyId(nextCid);
                            const nextContacts = getClientContacts(clientMap.get(app.client_id));
                            setFormContactKey(nextContacts[0] ? getClientContactKey(nextContacts[0], 0) : "");
                          }
                        }}
                        options={companyFilteredApplications.map((app) => ({
                          value: String(app.id),
                          label: app.candidate_name || `Candidate #${app.candidate_id}`,
                          sub: `${app.job_title || `Job #${app.job_id}`}${app.client_name ? ` · ${app.client_name}` : ""} · ${app.stage}`,
                        }))}
                      />
                    </div>
                  </>
                ) : (
                  <div className="field">
                    <span>Candidate &amp; Role</span>
                    <div className="card" style={{ padding: "10px 12px", background: "var(--well)" }}>
                      <b>
                        {appMap.get(editingInterview.application_id)?.candidate_name ||
                          `Application #${editingInterview.application_id}`}
                      </b>
                      <small className="muted" style={{ display: "block" }}>
                        {appMap.get(editingInterview.application_id)?.job_title || "Active interview round"}
                      </small>
                    </div>
                  </div>
                )}

                {selectedCompanyContacts.length > 1 && (
                  <div className="field">
                    <span>Contact Person for Candidate *</span>
                    <SearchableSelect
                      ariaLabel="Select one company contact for candidate"
                      placeholder="Select contact person..."
                      searchPlaceholder="Search name or position..."
                      value={selectedContact ? getClientContactKey(selectedContact, selectedCompanyContacts.indexOf(selectedContact)) : ""}
                      onChange={setFormContactKey}
                      options={selectedCompanyContacts.map((contact, idx) => ({
                        value: getClientContactKey(contact, idx),
                        label: contact.name,
                        sub: [contact.title, contact.phone].filter(Boolean).join(" · ") || undefined,
                        badge: contact.is_primary ? "Primary" : undefined,
                      }))}
                    />
                  </div>
                )}

                <CompanyContactPreview
                  client={selectedCompany}
                  contact={selectedContact}
                  onUseAddress={(address) => {
                    setFormType("onsite");
                    setFormLocation(address);
                  }}
                />

                <div className="field">
                  <span>Date &amp; Time *</span>
                  <DateTimePicker
                    required
                    ariaLabel="Select interview date and time"
                    value={formAt}
                    onChange={setFormAt}
                  />
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
                  <div className="field">
                    <span>Round</span>
                    <SearchableSelect
                      ariaLabel="Select interview round"
                      searchPlaceholder="Filter round..."
                      value={formRound}
                      onChange={(v) =>
                        setFormRound(v as NonNullable<InterviewCreatePayload["round_name"]>)
                      }
                      options={[
                        { value: "hr", label: "HR Screen" },
                        { value: "technical", label: "Technical" },
                        { value: "management", label: "Management" },
                        { value: "final", label: "Final Panel" },
                      ]}
                    />
                  </div>

                  <div className="field">
                    <span>Format</span>
                    <SearchableSelect
                      ariaLabel="Select interview format"
                      searchPlaceholder="Filter format..."
                      value={formType}
                      onChange={(v) =>
                        setFormType(v as NonNullable<InterviewCreatePayload["interview_type"]>)
                      }
                      options={[
                        { value: "online", label: "Online Video" },
                        { value: "phone", label: "Phone Call" },
                        { value: "onsite", label: "Onsite Meeting" },
                      ]}
                    />
                  </div>
                </div>

                <label className="field">
                  <span>Meeting Link / Location</span>
                  <input
                    className="input"
                    value={formLocation}
                    onChange={(e) => setFormLocation(e.target.value)}
                    placeholder="https://meet.google.com/... or Room B"
                  />
                </label>

                <label className="field">
                  <span>Interviewers (comma separated)</span>
                  <input
                    className="input"
                    value={formInterviewers}
                    onChange={(e) => setFormInterviewers(e.target.value)}
                    placeholder="e.g. Rithy Phan, Sreyneang Ly"
                  />
                </label>
                {!editingInterview && (
                  <small className="muted">
                    Scheduling automatically sends a Telegram alert and emails both the candidate and client contact.
                  </small>
                )}
              </section>

              {formError && (
                <div
                  role="alert"
                  style={{
                    color: "var(--bad)",
                    background: "var(--bad-soft)",
                    borderRadius: 12,
                    padding: "10px 14px",
                  }}
                >
                  {formError}
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setDrawerOpen(false)}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn--primary" disabled={saving}>
                  {saving ? "Saving…" : editingInterview ? "Save Schedule" : "Schedule Interview"}
                </button>
              </div>
            </form>
          </aside>
        </div>
      )}

      {/* Feedback & Result Drawer */}
      {feedbackTarget && (
        <div
          className="layer"
          role="dialog"
          aria-modal="true"
          aria-label="Interview feedback and outcome"
        >
          <div className="scrim" onClick={() => !fbSaving && setFeedbackTarget(null)} />
          <aside className="drawer">
            <div className="drawer__head">
              <div>
                <h2>Interview Feedback</h2>
                <p>
                  {appMap.get(feedbackTarget.application_id)?.candidate_name ||
                    `Application #${feedbackTarget.application_id}`}{" "}
                  · {ROUND_LABELS[feedbackTarget.round_name] || feedbackTarget.round_name}
                </p>
              </div>
              <button
                type="button"
                className="ibtn ibtn--line"
                onClick={() => !fbSaving && setFeedbackTarget(null)}
                aria-label="Close feedback drawer"
              >
                <X size={16} />
              </button>
            </div>

            <form className="drawer__body" onSubmit={handleSaveFeedback}>
              {feedbackTarget.feedbacks && feedbackTarget.feedbacks.length > 0 && (
                <section className="card" style={{ padding: 14, display: "grid", gap: 10 }}>
                  <b>Previous notes ({feedbackTarget.feedbacks.length})</b>
                  {feedbackTarget.feedbacks.map((fb) => (
                    <div
                      key={fb.id}
                      style={{
                        padding: "8px 10px",
                        borderRadius: 10,
                        background: "var(--well)",
                        display: "grid",
                        gap: 4,
                      }}
                    >
                      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                        <span className="pill pill--plain">{fb.recommendation}</span>
                        {fb.score !== null && fb.score !== undefined && (
                          <span className="tag">Score {fb.score}/5</span>
                        )}
                        {fb.is_internal && <span className="tag">Internal</span>}
                      </div>
                      {fb.comments && <p style={{ margin: 0, fontSize: "var(--fs-sm)" }}>{fb.comments}</p>}
                    </div>
                  ))}
                </section>
              )}

              <section className="card" style={{ padding: 16, display: "grid", gap: 14 }}>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
                  <div className="field">
                    <span>Recommendation</span>
                    <SearchableSelect
                      ariaLabel="Select recommendation"
                      searchPlaceholder="Filter..."
                      value={fbRecommendation}
                      onChange={(v) => setFbRecommendation(v as "pass" | "hold" | "fail")}
                      options={[
                        { value: "pass", label: "Pass", badge: "Advance" },
                        { value: "hold", label: "Hold", sub: "Discuss internally" },
                        { value: "fail", label: "Fail", sub: "Do not proceed" },
                      ]}
                    />
                  </div>
                  <div className="field">
                    <span>Final Outcome</span>
                    <SearchableSelect
                      ariaLabel="Select interview result"
                      searchPlaceholder="Filter..."
                      value={fbResult}
                      onChange={(v) =>
                        setFbResult(v as "passed" | "failed" | "no_show" | "pending")
                      }
                      options={[
                        { value: "passed", label: "Passed" },
                        { value: "failed", label: "Failed" },
                        { value: "no_show", label: "No show" },
                        { value: "pending", label: "Keep pending" },
                      ]}
                    />
                  </div>
                </div>

                <label className="field">
                  <span>Score (1 to 5)</span>
                  <div style={{ display: "flex", gap: 6 }}>
                    {["1", "2", "3", "4", "5"].map((val) => (
                      <button
                        key={val}
                        type="button"
                        className={fbScore === val ? "btn btn--primary btn--sm" : "btn btn--sm"}
                        onClick={() => setFbScore(val)}
                      >
                        {val}
                      </button>
                    ))}
                  </div>
                </label>

                <label className="field">
                  <span>Comments</span>
                  <textarea
                    className="input"
                    rows={4}
                    value={fbComments}
                    onChange={(e) => setFbComments(e.target.value)}
                    placeholder="Key strengths, technical signal, culture fit, or next steps..."
                    style={{ resize: "vertical" }}
                  />
                </label>

                <label
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 10,
                    fontSize: "var(--fs-sm)",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  <SelectCheckbox
                    checked={fbInternal}
                    onChange={() => setFbInternal((c) => !c)}
                    ariaLabel="Internal note only"
                  />
                  <span>Internal agency note only (hidden from candidate portal)</span>
                </label>
              </section>

              {fbError && (
                <div
                  role="alert"
                  style={{
                    color: "var(--bad)",
                    background: "var(--bad-soft)",
                    borderRadius: 12,
                    padding: "10px 14px",
                  }}
                >
                  {fbError}
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setFeedbackTarget(null)}
                  disabled={fbSaving}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn--primary" disabled={fbSaving}>
                  {fbSaving ? "Saving…" : "Save Feedback"}
                </button>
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
