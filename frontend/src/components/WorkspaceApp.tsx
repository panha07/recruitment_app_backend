"use client";

import { JobIcon } from "./JobIcon";
import React, { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, Kanban, LogIn, Sparkles, UserPlus, Users, Wallet } from "lucide-react";
import { ClientsView } from "@/components/ClientsView";
import { CandidatesView } from "@/components/CandidatesView";
import { PipelineView } from "@/components/PipelineView";
import { CandidatePortalView } from "@/components/CandidatePortalView";
import { AppearanceDrawer } from "@/components/AppearanceDrawer";
import { AuthModal } from "@/components/AuthModal";
import { CommandFinder } from "@/components/CommandFinder";
import { ConfirmModal } from "@/components/ConfirmModal";
import { DashboardView } from "@/components/DashboardView";
import { JobsView } from "@/components/JobsView";
import { SidebarShell } from "@/components/SidebarShell";
import { BlogManagementView } from "@/components/BlogManagementView";
import { InterviewsView } from "@/components/InterviewsView";
import { SettingsView } from "@/components/SettingsView";
import { PublicShell } from "@/components/PublicShell";
import { readLocalJson, writeLocalJson } from "@/lib/localStore";
import {
  AuthUser,
  DEMO_DASHBOARD,
  DEMO_NOTIFICATIONS,
  DEMO_SCHEDULE_ITEMS,
  DEMO_TASKS,
  InterviewItem,
  KanbanApplication,
  ScheduleEvent,
  DashboardResponse,
  NotificationItem,
  TaskItem,
  clearAuthSession,
  createTask,
  fetchCurrentUser,
  fetchDashboardKpis,
  fetchApplications,
  fetchInterviews,
  fetchNotifications,
  fetchTasks,
  getStoredToken,
  markNotificationRead,
  updateTaskStatus,
} from "@/lib/api";

const DEMO_TASKS_STORAGE_KEY = "kindro:demo-tasks:v1";
const DEMO_NOTIFICATIONS_STORAGE_KEY = "kindro:demo-notifications:v1";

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
        "Configure roles, permissions, Telegram job category bots, and Kindro appearance defaults.",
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
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [finderOpen, setFinderOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<"login" | "register">("login");
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);

  const [user, setUser] = useState<AuthUser | null>(null);
  const [canManageBlog, setCanManageBlog] = useState(false);
  const [sessionRevision, setSessionRevision] = useState(0);
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [isLiveConnected, setIsLiveConnected] = useState(false);
  const [dashboardData, setDashboardData] =
    useState<DashboardResponse>(DEMO_DASHBOARD);
  const [tasks, setTasks] = useState<TaskItem[]>(DEMO_TASKS);
  const [scheduleEvents, setScheduleEvents] = useState<ScheduleEvent[]>(DEMO_SCHEDULE_ITEMS);
  const [notifications, setNotifications] =
    useState<NotificationItem[]>(DEMO_NOTIFICATIONS);
  const [demoStorageReady, setDemoStorageReady] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const savedTasks = readLocalJson<TaskItem[]>(DEMO_TASKS_STORAGE_KEY);
    const savedNotifications = readLocalJson<NotificationItem[]>(DEMO_NOTIFICATIONS_STORAGE_KEY);
    if (Array.isArray(savedTasks)) setTasks(savedTasks);
    if (Array.isArray(savedNotifications)) setNotifications(savedNotifications);
    setDemoStorageReady(true);
  }, []);

  useEffect(() => {
    if (!demoStorageReady || isLiveConnected) return;
    writeLocalJson(DEMO_TASKS_STORAGE_KEY, tasks);
    writeLocalJson(DEMO_NOTIFICATIONS_STORAGE_KEY, notifications);
  }, [demoStorageReady, isLiveConnected, notifications, tasks]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const loadLiveDashboard = useCallback(async (filterVal: string) => {
    await Promise.resolve();
    const token = getStoredToken();
    if (!token) {
      setIsLiveConnected(false);
      return;
    }

    try {
      const recruiterId =
        filterVal !== "all" ? Number(filterVal) || undefined : undefined;
      const [kpisRes, tasksRes, notifRes, interviewsRes, applicationsRes] = await Promise.all([
        fetchDashboardKpis({ recruiter_id: recruiterId }),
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
    }
  }, []);

  useEffect(() => {
    let active = true;
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setSessionLoaded(true);
      setIsLiveConnected(false);
      return () => {
        active = false;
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
        if (currentUser.portal_type === "staff") void loadLiveDashboard(recruiterFilter);
      })
      .catch(() => {
        if (!active) return;
        setUser(null);
        setIsLiveConnected(false);
        setSessionLoaded(true);
      });

    return () => {
      active = false;
    };
  }, [loadLiveDashboard, recruiterFilter, sessionRevision]);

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
    setDashboardData(DEMO_DASHBOARD);
    setTasks(readLocalJson<TaskItem[]>(DEMO_TASKS_STORAGE_KEY) ?? DEMO_TASKS);
    setScheduleEvents(DEMO_SCHEDULE_ITEMS);
    setNotifications(
      readLocalJson<NotificationItem[]>(DEMO_NOTIFICATIONS_STORAGE_KEY) ?? DEMO_NOTIFICATIONS
    );
    showToast("Signed out · Switched to demo showcase");
  };

  return (
    <>
      {!sessionLoaded ? (
        <PublicShell>
          <div className="pub-wrap" style={{ paddingTop: 28 }}>
            <div className="card">Loading your workspace...</div>
          </div>
        </PublicShell>
      ) : user?.portal_type === "candidate" ? (
        <PublicShell>
          <CandidatePortalView user={user} />
        </PublicShell>
      ) : !user ? (
        <PublicShell>
          <div className="pub-wrap" style={{ paddingTop: 28, paddingBottom: 48 }}>
            <section className="card" style={{ maxWidth: 620, margin: "0 auto", display: "grid", gap: 16 }}>
              <div>
                <span className="pill pill--plain">Kindro Talent Workspace</span>
                <h1 style={{ font: "600 var(--fs-3xl)/1.1 var(--font-head)", marginTop: 12 }}>Sign in to manage your workspace</h1>
                <p className="muted">The dashboard is available to authenticated team members. You can still browse public jobs and learn about our services.</p>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                <button type="button" className="btn btn--primary" onClick={() => { setAuthInitialMode("login"); setAuthOpen(true); }}>
                  <LogIn size={15} /> Sign in
                </button>
                <button type="button" className="btn" onClick={() => { setAuthInitialMode("register"); setAuthOpen(true); }}>
                  <UserPlus size={15} /> Register
                </button>
              </div>
            </section>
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
                if (isLiveConnected) void loadLiveDashboard(recruiterFilter);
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
              tasks={tasks}
              scheduleEvents={scheduleEvents}
              isLiveConnected={isLiveConnected}
              recruiterFilter={recruiterFilter}
              onRecruiterFilterChange={setRecruiterFilter}
              onToggleTask={handleToggleTask}
              onAddTask={handleAddTask}
              onScheduleChanged={() => {
                if (isLiveConnected) void loadLiveDashboard(recruiterFilter);
              }}
              onRefresh={() => {
                if (isLiveConnected) {
                  void loadLiveDashboard(recruiterFilter);
                  showToast("Metrics synced with Flask API");
                } else {
                  showToast("Showcase metrics refreshed");
                }
              }}
              onNavigate={navigateToSection}
              onOpenAuth={() => setAuthOpen(true)}
            />
          ) : activeSection === "jobs" ? (
            <JobsView
              key={isLiveConnected ? "live-jobs" : "demo-jobs"}
              isLiveConnected={isLiveConnected}
              onShowToast={showToast}
              onOpenAuth={() => setAuthOpen(true)}
              onJobsChanged={() => {
                if (isLiveConnected) void loadLiveDashboard(recruiterFilter);
              }}
              onManageCategories={() => navigateToSection("settings")}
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
        key={authInitialMode}
        open={authOpen}
        initialMode={authInitialMode}
        onClose={() => setAuthOpen(false)}
        onSuccess={(loggedInUser) => {
          setCanManageBlog(false);
          setSessionLoaded(false);
          setSessionRevision((revision) => revision + 1);
          showToast(`Connected as ${loggedInUser.full_name}`);
        }}
      />

      <ConfirmModal
        open={signOutConfirmOpen}
        title="Sign out of Kindro Talent?"
        description="Your live Flask API session token will be cleared and the dashboard will switch back to demo preview data."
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
