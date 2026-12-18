"use client";

import { JobIcon } from "./JobIcon";
import React, { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, Kanban, Sparkles, Users, Wallet } from "lucide-react";
import { ClientsView } from "@/components/ClientsView";
import { CandidatesView } from "@/components/CandidatesView";
import { PipelineView } from "@/components/PipelineView";
import { AppearanceDrawer } from "@/components/AppearanceDrawer";
import { AuthModal } from "@/components/AuthModal";
import { CommandFinder } from "@/components/CommandFinder";
import { ConfirmModal } from "@/components/ConfirmModal";
import { DashboardPeriod, DashboardView } from "@/components/DashboardView";
import { FinanceView } from "@/components/FinanceView";
import { JobsView } from "@/components/JobsView";
import { getDatePeriodIsoRange } from "@/lib/dateFilter";
import { SidebarShell } from "@/components/SidebarShell";
import { BlogManagementView } from "@/components/BlogManagementView";
import { InterviewsView } from "@/components/InterviewsView";
import { SettingsView } from "@/components/SettingsView";
import { PublicShell } from "@/components/PublicShell";
import { DashboardSkeleton } from "@/components/Skeleton";
import { resolvePostAuthRedirect } from "@/lib/authRouting";
import {
  AuthUser,
  InterviewItem,
  KanbanApplication,
  ScheduleEvent,
  DashboardResponse,
  NotificationItem,
  TaskItem,
  AUTH_SESSION_CLEARED_EVENT,
  clearAuthSession,
  createTask,
  fetchCurrentUser,
  fetchDashboardKpis,
  fetchApplications,
  fetchInterviews,
  fetchNotifications,
  fetchTasks,
  getStoredRefreshToken,
  getStoredToken,
  markNotificationRead,
  updateTaskStatus,
} from "@/lib/api";

const EMPTY_DASHBOARD: DashboardResponse = {
  scope: { client_id: null, recruiter_id: null, date_from: null, date_to: null },
  kpis: {
    active_clients: 0,
    open_vacancies: 0,
    total_candidates: 0,
    active_applications: 0,
    successful_placements: 0,
    active_guarantees: 0,
    billed_revenue: 0,
    collected_revenue: 0,
    outstanding_payments: 0,
    total_commissions: 0,
    total_expenses: 0,
  },
  funnel: {},
  conversion_rates: {
    submission_to_interview_pct: 0,
    offer_acceptance_pct: 0,
  },
  monthly_revenue: [],
};

function SectionPlaceholder({
  section,
  onBack,
}: {
  section: string;
  onBack: () => void;
}) {
  const meta: Record<
    string,
    { title: string; subtitle: string; icon: React.ReactNode; endpoints: string[] }
  > = {
    candidates: {
      title: "Candidates & Talent Pool",
      subtitle:
        "Manage candidate profiles, Telegram CV dispatches, soft-delete archives, and restore actions.",
      icon: <Users size={22} strokeWidth={1.7} />,
      endpoints: [
        "GET /api/v1/candidates",
        "POST /api/v1/candidates/<id>/restore",
        "POST /api/v1/auth/telegram",
      ],
    },
    jobs: {
      title: "Clients, Jobs & AI JD Generator",
      subtitle:
        "Create vacancies with structured Province/City + District addresses and AI JD/JR extraction.",
      icon: <JobIcon size={22} />,
      endpoints: [
        "GET /api/v1/jobs",
        "POST /api/v1/jobs/ai-generate",
        "POST /api/v1/jobs/ai-parse-file",
      ],
    },
    pipeline: {
      title: "ATS Pipeline Kanban & Offers",
      subtitle:
        "Move candidates smoothly from Applied through Interviews, Versioned Offers, and Placement.",
      icon: <Kanban size={22} strokeWidth={1.7} />,
      endpoints: [
        "GET /api/v1/applications/kanban",
        "PATCH /api/v1/applications/<id>/stage",
        "POST /api/v1/offers",
      ],
    },
    finance: {
      title: "Finance, Guarantees & Commissions",
      subtitle:
        "Track invoices, partial payments, replacement guarantees, claims, and recruiter payouts.",
      icon: <Wallet size={22} strokeWidth={1.7} />,
      endpoints: [
        "GET /api/v1/invoices",
        "GET /api/v1/guarantees",
        "GET /api/v1/commissions",
      ],
    },
    settings: {
      title: "Agency Configuration & RBAC",
      subtitle:
        "Configure roles, permissions, Telegram job category bots, and First Solutions appearance defaults.",
      icon: <Sparkles size={22} strokeWidth={1.7} />,
      endpoints: [
        "GET /api/v1/auth/me",
        "GET /api/v1/tasks",
        "GET /api/docs/",
      ],
    },
  };

  const info = meta[section] ?? meta.candidates;

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div className="phead">
        <div className="phead__text">
          <h1>{info.title}</h1>
          <p>{info.subtitle}</p>
        </div>
        <button type="button" className="btn" onClick={onBack}>
          <ArrowLeft size={16} strokeWidth={1.8} /> Back to Overview
        </button>
      </div>

      <section className="card" style={{ display: "grid", gap: 14 }}>
        <div className="cell" style={{ gap: 12 }}>
          <span
            className="ibtn"
            style={{
              width: 44,
              height: 44,
              background: "var(--accent-2)",
              color: "var(--on-accent-2)",
            }}
          >
            {info.icon}
          </span>
          <span className="cell__text">
            <b style={{ fontSize: "var(--fs-lg)" }}>Module endpoint overview</b>
            <small>
              Ready to expand this module next against your Flask REST API endpoints:
            </small>
          </span>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {info.endpoints.map((ep) => (
            <span key={ep} className="pill pill--plain">
              <code>{ep}</code>
            </span>
          ))}
        </div>
      </section>
    </div>
  );
}

function makeScheduleEvents(
  interviews: InterviewItem[],
  applications: KanbanApplication[]
): ScheduleEvent[] {
  const today = new Date();
  const tomorrow = new Date();
  tomorrow.setDate(today.getDate() + 1);
  return interviews.flatMap((interview, index) => {
    const scheduled = new Date(interview.scheduled_at);
    const dayOffset = scheduled.toDateString() === today.toDateString()
      ? 0
      : scheduled.toDateString() === tomorrow.toDateString() ? 1 : -1;
    if (dayOffset < 0) return [];
    const application = applications.find((item) => item.id === interview.application_id);
    const candidate = application?.candidate_name || `Application #${interview.application_id}`;
    const initials = candidate.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
    const end = new Date(scheduled.getTime() + 45 * 60 * 1000);
    const formatTime = (value: Date) => value.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
    const title = application?.job_title || `Application #${interview.application_id}`;
    const round = interview.round_name.replaceAll("_", " ");
    return [{
      id: interview.id,
      dayOffset,
      time: formatTime(scheduled),
      end: formatTime(end),
      kind: interview.interview_type,
      title: `${round} · ${title}`,
      candidate,
      initials: initials || "C",
      client: application?.job_title || `Application #${interview.application_id}`,
      stage: round,
      participants: Math.max(1, interview.interviewer_names?.length || 0),
      note: interview.location_or_link || `Interview ${interview.status} · ${interview.result}`,
      avatarTone: index % 5,
    }];
  }).sort((a, b) => a.time.localeCompare(b.time));
}

const VALID_SECTIONS = new Set(["dashboard", "clients", "candidates", "jobs", "pipeline", "interviews", "finance", "blog", "settings"]);

export function WorkspaceApp({ initialSection = "dashboard" }: { initialSection?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const routeSection = pathname.startsWith("/admin/")
    ? pathname.slice("/admin/".length)
    : "dashboard";
  const activeSection = VALID_SECTIONS.has(routeSection) ? routeSection : initialSection;

  function navigateToSection(section: string) {
    if (VALID_SECTIONS.has(section) && section !== activeSection) {
      router.push(`/admin/${section}`, { scroll: false });
    }
  }
  const [recruiterFilter, setRecruiterFilter] = useState("all");
  const [periodFilter, setPeriodFilter] = useState<DashboardPeriod>("all");
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [finderOpen, setFinderOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);

  const [user, setUser] = useState<AuthUser | null>(null);
  const [canManageBlog, setCanManageBlog] = useState(false);
  const [sessionRevision, setSessionRevision] = useState(0);
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [isLiveConnected, setIsLiveConnected] = useState(false);
  const [dashboardData, setDashboardData] =
    useState<DashboardResponse>(EMPTY_DASHBOARD);
  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [dashboardRefreshing, setDashboardRefreshing] = useState(false);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [scheduleEvents, setScheduleEvents] = useState<ScheduleEvent[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const loadLiveDashboard = useCallback(async (filterVal: string, periodVal: DashboardPeriod, background = false) => {
    await Promise.resolve();
    const token = getStoredToken() || getStoredRefreshToken();
    if (!token) {
      setIsLiveConnected(false);
      setDashboardLoading(false);
      setDashboardRefreshing(false);
      return;
    }

    if (background) {
      setDashboardRefreshing(true);
    } else {
      setDashboardLoading(true);
    }
    try {
      const recruiterId =
        filterVal !== "all" ? Number(filterVal) || undefined : undefined;
      const dateRange = getDatePeriodIsoRange(periodVal);
      const [kpisRes, tasksRes, notifRes, interviewsRes, applicationsRes] = await Promise.all([
        fetchDashboardKpis({ recruiter_id: recruiterId, ...dateRange }),
        fetchTasks().catch(() => ({ items: [] })),
        fetchNotifications().catch(() => ({ items: [] })),
        fetchInterviews().catch(() => ({ items: [] })),
        fetchApplications().catch(() => ({ items: [] })),
      ]);
      setDashboardData(kpisRes);
      setTasks(tasksRes.items || []);
      setNotifications(notifRes.items || []);
      setScheduleEvents(makeScheduleEvents(interviewsRes.items || [], applicationsRes.items || []));
      setIsLiveConnected(true);
    } catch {
      // Authentication is verified separately through /auth/me. A dashboard
      // metrics failure should not make every workspace view look signed out.
    } finally {
      setDashboardLoading(false);
      setDashboardRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const onAuthCleared = () => {
      if (!active) return;
      setUser(null);
      setIsLiveConnected(false);
      setDashboardData(EMPTY_DASHBOARD);
      setTasks([]);
      setScheduleEvents([]);
      setNotifications([]);
      setSessionLoaded(true);
    };
    window.addEventListener(AUTH_SESSION_CLEARED_EVENT, onAuthCleared);

    const token = getStoredToken() || getStoredRefreshToken();
    if (!token) {
      Promise.resolve().then(() => {
        if (!active) return;
        setUser(null);
        setSessionLoaded(true);
        setIsLiveConnected(false);
      });
      return () => {
        active = false;
        window.removeEventListener(AUTH_SESSION_CLEARED_EVENT, onAuthCleared);
      };
    }

    fetchCurrentUser()
      .then(({ user: currentUser, permissions }) => {
        if (!active) return;
        setUser(currentUser);
        setCanManageBlog(currentUser.portal_type === "staff" && permissions.some(
          ({ resource, action, scope }) => resource === "settings" && action === "full" && scope === "all",
        ));
        setIsLiveConnected(true);
        setSessionLoaded(true);
        if (currentUser.portal_type === "staff") void loadLiveDashboard(recruiterFilter, periodFilter);
      })
      .catch(() => {
        if (!active) return;
        setUser(null);
        setIsLiveConnected(false);
        setSessionLoaded(true);
      });

    return () => {
      active = false;
      window.removeEventListener(AUTH_SESSION_CLEARED_EVENT, onAuthCleared);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadLiveDashboard, sessionRevision]);

  const handleToggleTask = async (task: TaskItem) => {
    const done = task.status === "completed" || task.status === "done";
    if (isLiveConnected && done) return;
    const nextStatus = isLiveConnected ? "completed" : done ? "pending" : "completed";
    setTasks((prev) =>
      prev.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t))
    );
    showToast(nextStatus === "completed" ? "Task marked done" : "Task reopened");
    if (isLiveConnected) {
      try {
        const updated = await updateTaskStatus(task.id, nextStatus);
        setTasks((prev) => prev.map((item) => item.id === updated.id ? updated : item));
      } catch (err) {
        setTasks((prev) => prev.map((item) => item.id === task.id ? { ...item, status: task.status } : item));
        showToast(err instanceof Error ? err.message : "Could not update task");
      }
    }
  };

  const handleAddTask = async (title: string, priority: string, due: string) => {
    if (isLiveConnected) {
      const created = await createTask({
        title,
        priority,
        due_at: due ? new Date(due).toISOString() : null,
      });
      setTasks((prev) => [created, ...prev]);
      showToast(`Added "${title}"`);
      return;
    }
    const created: TaskItem = {
      id: Date.now(),
      title,
      priority,
      status: "pending",
      due_date: due ? new Date(due).toLocaleString() : "No due date",
    };
    setTasks((prev) => [created, ...prev]);
    showToast(`Added "${title}"`);
    return;
  };

  const handleMarkNotificationRead = async (id: number) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
    );
    if (isLiveConnected) {
      try {
        await markNotificationRead(id);
      } catch {
        // ignore if demo notification
      }
    }
  };

  const handleSignOut = () => {
    clearAuthSession();
    setUser(null);
    setIsLiveConnected(false);
    setDashboardData(EMPTY_DASHBOARD);
    setTasks([]);
    setScheduleEvents([]);
    setNotifications([]);
    showToast("Signed out");
    router.replace("/login");
  };

  useEffect(() => {
    if (!sessionLoaded) return;
    if (!user) {
      const nextTarget = pathname && pathname.startsWith("/admin") ? pathname : "/admin/dashboard";
      router.replace(`/login?next=${encodeURIComponent(nextTarget)}`);
      return;
    }
    if (user.portal_type === "candidate") {
      router.replace("/portal");
    }
  }, [pathname, router, sessionLoaded, user]);

  return (
    <>
      {!sessionLoaded || !user || user.portal_type === "candidate" ? (
        <PublicShell>
          <div className="pub-wrap" style={{ paddingTop: 28 }}>
            {!sessionLoaded ? (
              <DashboardSkeleton />
            ) : (
              <div className="card">
                {!user ? "Redirecting to sign in..." : "Redirecting to Candidate Portal..."}
              </div>
            )}
          </div>
        </PublicShell>
      ) : user.portal_type !== "staff" ? (
        <PublicShell>
          <div className="pub-wrap" style={{ paddingTop: 28, paddingBottom: 48 }}>
            <section className="card" style={{ maxWidth: 620, margin: "0 auto", display: "grid", gap: 12 }}>
              <h1 style={{ font: "600 var(--fs-2xl)/1.1 var(--font-head)" }}>Workspace access unavailable</h1>
              <p className="muted">This account does not have staff dashboard access.</p>
              <button type="button" className="btn" style={{ justifySelf: "start" }} onClick={handleSignOut}>Sign out</button>
            </section>
          </div>
        </PublicShell>
      ) : (
        <SidebarShell
          activeSection={activeSection}
          onNavigate={navigateToSection}
          onOpenFinder={() => setFinderOpen(true)}
          onOpenAppearance={() => setAppearanceOpen(true)}
          onOpenAuth={() => setAuthOpen(true)}
          onSignOut={() => setSignOutConfirmOpen(true)}
          onMarkNotificationRead={handleMarkNotificationRead}
          user={user}
          canManageBlog={canManageBlog}
          isLiveConnected={isLiveConnected}
          notifications={notifications}
        >
          {activeSection === "candidates" ? (
            <CandidatesView
              isLiveConnected={isLiveConnected}
              onOpenAuth={() => setAuthOpen(true)}
              onShowToast={showToast}
            />
          ) : activeSection === "pipeline" ? (
            <PipelineView
              isLiveConnected={isLiveConnected}
              onOpenAuth={() => setAuthOpen(true)}
              onShowToast={showToast}
            />
          ) : activeSection === "interviews" ? (
            <InterviewsView
              isLiveConnected={isLiveConnected}
              onOpenAuth={() => setAuthOpen(true)}
              onShowToast={showToast}
              onInterviewsChanged={() => {
                if (isLiveConnected) void loadLiveDashboard(recruiterFilter, periodFilter, true);
              }}
            />
          ) : activeSection === "clients" ? (
            <ClientsView
              isLiveConnected={isLiveConnected}
              onOpenAuth={() => setAuthOpen(true)}
              onShowToast={showToast}
            />
          ) : activeSection === "dashboard" ? (
            <DashboardView
              data={dashboardData}
              loading={dashboardLoading}
              refreshing={dashboardRefreshing}
              tasks={tasks}
              scheduleEvents={scheduleEvents}
              isLiveConnected={isLiveConnected}
              periodFilter={periodFilter}
              onPeriodFilterChange={(nextPeriod) => {
                setPeriodFilter(nextPeriod);
                if (isLiveConnected) void loadLiveDashboard(recruiterFilter, nextPeriod, true);
              }}
              recruiterFilter={recruiterFilter}
              onRecruiterFilterChange={(nextRecruiter) => {
                setRecruiterFilter(nextRecruiter);
                if (isLiveConnected) void loadLiveDashboard(nextRecruiter, periodFilter, true);
              }}
              onToggleTask={handleToggleTask}
              onAddTask={handleAddTask}
              onScheduleChanged={() => {
                if (isLiveConnected) void loadLiveDashboard(recruiterFilter, periodFilter, true);
              }}
              onRefresh={() => {
                if (isLiveConnected) {
                  void loadLiveDashboard(recruiterFilter, periodFilter, true);
                  showToast("Metrics synced with Flask API");
                }
              }}
              onNavigate={navigateToSection}
              onOpenAuth={() => setAuthOpen(true)}
            />
          ) : activeSection === "jobs" ? (
            <JobsView
              isLiveConnected={isLiveConnected}
              onShowToast={showToast}
              onOpenAuth={() => setAuthOpen(true)}
              onJobsChanged={() => {
                if (isLiveConnected) void loadLiveDashboard(recruiterFilter, periodFilter, true);
              }}
              onManageCategories={() => navigateToSection("settings")}
            />
          ) : activeSection === "finance" ? (
            <FinanceView
              isLiveConnected={isLiveConnected}
              onOpenAuth={() => setAuthOpen(true)}
              onShowToast={showToast}
            />
          ) : activeSection === "blog" ? (
            canManageBlog ? <BlogManagementView onShowToast={showToast} /> :
              <p className="card" role="alert">Organization-wide settings access is required to manage the blog.</p>
          ) : activeSection === "settings" ? (
            <SettingsView
              isLiveConnected={isLiveConnected}
              onOpenAuth={() => setAuthOpen(true)}
              onShowToast={showToast}
            />
          ) : (
            <SectionPlaceholder
              section={activeSection}
              onBack={() => navigateToSection("dashboard")}
            />
          )}
        </SidebarShell>
      )}

      <AppearanceDrawer
        open={appearanceOpen}
        onClose={() => setAppearanceOpen(false)}
      />

      <CommandFinder
        open={finderOpen}
        onClose={() => setFinderOpen(false)}
        onNavigate={navigateToSection}
        onOpenAppearance={() => setAppearanceOpen(true)}
      />

      <AuthModal
        open={authOpen}
        initialMode="login"
        onClose={() => setAuthOpen(false)}
        onSuccess={(loggedInUser) => {
          setCanManageBlog(false);
          setSessionLoaded(false);
          setSessionRevision((revision) => revision + 1);
          showToast(`Connected as ${loggedInUser.full_name}`);
          const target = resolvePostAuthRedirect(loggedInUser, pathname);
          if (target) {
            router.replace(target);
          }
        }}
      />

      <ConfirmModal
        open={signOutConfirmOpen}
        title="Sign out of First Solutions?"
        description="Your current session token will be cleared on this browser."
        confirmLabel="Sign out"
        tone="warn"
        icon="alert"
        onCancel={() => setSignOutConfirmOpen(false)}
        onConfirm={() => {
          setSignOutConfirmOpen(false);
          handleSignOut();
        }}
      />

      {toast && (
        <div className="toasts" role="status" aria-live="polite">
          <div className="toast">
            <CheckCircle2 size={17} strokeWidth={2} />
            <span>{toast}</span>
          </div>
        </div>
      )}
    </>
  );
}
