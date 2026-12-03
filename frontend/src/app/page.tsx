"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Briefcase, CheckCircle2, Kanban, Sparkles, Users, Wallet } from "lucide-react";
import { ClientsView } from "@/components/ClientsView";
import { CandidatesView } from "@/components/CandidatesView";
import { CandidatePortalView } from "@/components/CandidatePortalView";
import { AppearanceProvider } from "@/components/AppearanceContext";
import { AppearanceDrawer } from "@/components/AppearanceDrawer";
import { AuthModal } from "@/components/AuthModal";
import { CommandFinder } from "@/components/CommandFinder";
import { ConfirmModal } from "@/components/ConfirmModal";
import { DashboardView } from "@/components/DashboardView";
import { JobsView } from "@/components/JobsView";
import { SidebarShell } from "@/components/SidebarShell";
import {
  AuthUser,
  DEMO_DASHBOARD,
  DEMO_NOTIFICATIONS,
  DEMO_TASKS,
  DashboardResponse,
  NotificationItem,
  TaskItem,
  clearAuthSession,
  fetchDashboardKpis,
  fetchNotifications,
  fetchTasks,
  getStoredToken,
  getStoredUser,
  markNotificationRead,
  updateTaskStatus,
} from "@/lib/api";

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
      icon: <Briefcase size={22} strokeWidth={1.7} />,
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
            <b style={{ fontSize: "var(--fs-lg)" }}>Dashboard built first</b>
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

function WorkspaceApp() {
  const [activeSection, setActiveSection] = useState("dashboard");
  const [recruiterFilter, setRecruiterFilter] = useState("all");
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [finderOpen, setFinderOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);

  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLiveConnected, setIsLiveConnected] = useState(false);
  const [dashboardData, setDashboardData] =
    useState<DashboardResponse>(DEMO_DASHBOARD);
  const [tasks, setTasks] = useState<TaskItem[]>(DEMO_TASKS);
  const [notifications, setNotifications] =
    useState<NotificationItem[]>(DEMO_NOTIFICATIONS);
  const [toast, setToast] = useState<string | null>(null);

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
      const [kpisRes, tasksRes, notifRes] = await Promise.all([
        fetchDashboardKpis({ recruiter_id: recruiterId }),
        fetchTasks().catch(() => ({ items: DEMO_TASKS })),
        fetchNotifications().catch(() => ({ items: DEMO_NOTIFICATIONS })),
      ]);
      setDashboardData(kpisRes);
      if (tasksRes.items?.length) setTasks(tasksRes.items);
      if (notifRes.items?.length) setNotifications(notifRes.items);
      setIsLiveConnected(true);
    } catch {
      setIsLiveConnected(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const token = getStoredToken();
    Promise.resolve().then(() => {
      if (!active) return;
      setUser(getStoredUser());
      if (token) {
        void loadLiveDashboard(recruiterFilter);
      }
    });
    return () => {
      active = false;
    };
  }, [loadLiveDashboard, recruiterFilter]);

  const handleToggleTask = async (task: TaskItem) => {
    const nextStatus =
      task.status === "completed" || task.status === "done"
        ? "pending"
        : "completed";
    setTasks((prev) =>
      prev.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t))
    );
    showToast(nextStatus === "completed" ? "Task marked done" : "Task reopened");
    if (isLiveConnected) {
      try {
        await updateTaskStatus(task.id, nextStatus);
      } catch {
        // keep optimistic state cleanly in demo/offline fallback
      }
    }
  };

  const handleAddTask = (title: string, priority: string, due: string) => {
    const created: TaskItem = {
      id: Date.now(),
      title,
      priority,
      status: "pending",
      due_date: due,
    };
    setTasks((prev) => [created, ...prev]);
    showToast(`Added "${title}"`);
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
    setTasks(DEMO_TASKS);
    setNotifications(DEMO_NOTIFICATIONS);
    showToast("Signed out · Switched to demo showcase");
  };

  return (
    <>
      {user?.portal_type === "candidate" ? (
        <CandidatePortalView user={user} onSignOut={handleSignOut} />
      ) : <SidebarShell
        activeSection={activeSection}
        onNavigate={setActiveSection}
        onOpenFinder={() => setFinderOpen(true)}
        onOpenAppearance={() => setAppearanceOpen(true)}
        onOpenAuth={() => setAuthOpen(true)}
        onSignOut={() => setSignOutConfirmOpen(true)}
        onMarkNotificationRead={handleMarkNotificationRead}
        user={user}
        isLiveConnected={isLiveConnected}
        notifications={notifications}
      >
        {activeSection === "candidates" ? (
          <CandidatesView
            isLiveConnected={isLiveConnected}
            onOpenAuth={() => setAuthOpen(true)}
            onShowToast={showToast}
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
            isLiveConnected={isLiveConnected}
            recruiterFilter={recruiterFilter}
            onRecruiterFilterChange={setRecruiterFilter}
            onToggleTask={handleToggleTask}
            onAddTask={handleAddTask}
            onRefresh={() => {
              if (isLiveConnected) {
                void loadLiveDashboard(recruiterFilter);
                showToast("Metrics synced with Flask API");
              } else {
                showToast("Showcase metrics refreshed");
              }
            }}
            onNavigate={setActiveSection}
            onOpenAuth={() => setAuthOpen(true)}
          />
        ) : activeSection === "jobs" ? (
          <JobsView
            isLiveConnected={isLiveConnected}
            onShowToast={showToast}
            onOpenAuth={() => setAuthOpen(true)}
            onJobsChanged={() => {
              if (isLiveConnected) void loadLiveDashboard(recruiterFilter);
            }}
          />
        ) : (
          <SectionPlaceholder
            section={activeSection}
            onBack={() => setActiveSection("dashboard")}
          />
        )}
      </SidebarShell>}

      <AppearanceDrawer
        open={appearanceOpen}
        onClose={() => setAppearanceOpen(false)}
      />

      <CommandFinder
        open={finderOpen}
        onClose={() => setFinderOpen(false)}
        onNavigate={setActiveSection}
        onOpenAppearance={() => setAppearanceOpen(true)}
      />

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onSuccess={(loggedInUser) => {
          setUser(loggedInUser);
          void loadLiveDashboard(recruiterFilter);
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

export default function HomePage() {
  return (
    <AppearanceProvider>
      <WorkspaceApp />
    </AppearanceProvider>
  );
}
