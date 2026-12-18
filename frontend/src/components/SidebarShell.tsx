"use client";

import { JobIcon } from "./JobIcon";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Bell,
  Building2,
  CalendarDays,
  Globe,
  Kanban,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Moon,
  Newspaper,
  Palette,
  Search,
  Settings,
  Sun,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { AuthUser, NotificationItem } from "@/lib/api";
import { useAppearance } from "./AppearanceContext";

export interface NavItem {
  id: string;
  label: string;
  count?: number;
}

const NAV_ITEMS: NavItem[] = [
  { id: "dashboard", label: "Dashboard" },
  { id: "clients", label: "Clients" },
  { id: "candidates", label: "Candidates" },
  { id: "jobs", label: "Jobs" },
  { id: "pipeline", label: "Pipeline" },
  { id: "interviews", label: "Interviews" },
  { id: "finance", label: "Finance" },
  { id: "blog", label: "Blog" },
  { id: "settings", label: "Settings" },
];

export function SidebarShell({
  activeSection,
  onNavigate,
  onOpenFinder,
  onOpenAppearance,
  onOpenAuth,
  onSignOut,
  onMarkNotificationRead,
  user,
  canManageBlog,
  isLiveConnected,
  notifications,
  children,
}: {
  activeSection: string;
  onNavigate: (section: string) => void;
  onOpenFinder: () => void;
  onOpenAppearance: () => void;
  onOpenAuth: () => void;
  onSignOut: () => void;
  onMarkNotificationRead: (id: number) => void;
  user: AuthUser | null;
  canManageBlog: boolean;
  isLiveConnected: boolean;
  notifications: NotificationItem[];
  children: React.ReactNode;
}) {
  const { appearance, toggleTheme } = useAppearance();
  const [stuck, setStuck] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const navRef = useRef<HTMLElement | null>(null);
  const mobileBarRef = useRef<HTMLDivElement | null>(null);
  const [pillStyle, setPillStyle] = useState<{ left: number; width: number; ready: boolean }>({
    left: 5,
    width: 118,
    ready: false,
  });

  useEffect(() => {
    const onScroll = () => setStuck(window.scrollY > 8);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenFinder();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onOpenFinder]);

  const measurePill = () => {
    const navEl = navRef.current;
    if (!navEl) return;
    const activeBtn = navEl.querySelector<HTMLElement>('[data-current="true"]');
    if (!activeBtn) {
      setPillStyle((prev) => (prev.ready ? { left: 0, width: 0, ready: false } : prev));
      return;
    }
    setPillStyle({
      left: activeBtn.offsetLeft,
      width: activeBtn.offsetWidth,
      ready: true,
    });
  };

  useLayoutEffect(() => {
    measurePill();
  }, [activeSection]);

  useEffect(() => {
    const navEl = navRef.current;
    if (!navEl) return;
    const ro = new ResizeObserver(measurePill);
    ro.observe(navEl);
    document.fonts?.ready.then(measurePill).catch(() => {});
    return () => ro.disconnect();
  }, [activeSection]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (mobileBarRef.current && !mobileBarRef.current.contains(e.target as Node)) {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    return () => window.removeEventListener("mousedown", onPointerDown);
  }, [mobileMenuOpen]);

  const navItems = NAV_ITEMS.filter((item) => item.id !== "blog" || canManageBlog);
  const quickNavItems = navItems.filter((item) => item.id !== "settings" && item.id !== "finance");
  const mobilePrimarySet = new Set(["dashboard", "clients", "candidates", "jobs"]);
  const mobilePrimaryItems = navItems.filter((item) => mobilePrimarySet.has(item.id));
  const mobileMoreItems = navItems.filter((item) => !mobilePrimarySet.has(item.id));
  const isMoreSectionActive = mobileMoreItems.some((item) => item.id === activeSection);
  const activeMoreItem = mobileMoreItems.find((item) => item.id === activeSection);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const getIcon = (id: string, size = 17) => {
    switch (id) {
      case "dashboard":
        return <LayoutDashboard size={size} strokeWidth={1.7} />;
      case "candidates":
        return <Users size={size} strokeWidth={1.7} />;
      case "clients":
        return <Building2 size={size} strokeWidth={1.7} />;
      case "jobs":
        return <JobIcon size={size} />;
      case "pipeline":
        return <Kanban size={size} strokeWidth={1.7} />;
      case "interviews":
        return <CalendarDays size={size} strokeWidth={1.7} />;
      case "blog":
        return <Newspaper size={size} strokeWidth={1.7} />;
      case "finance":
        return <Wallet size={size} strokeWidth={1.7} />;
      default:
        return <Settings size={size} strokeWidth={1.7} />;
    }
  };

  const initials = user?.full_name
    ? user.full_name
        .split(" ")
        .slice(0, 2)
        .map((p) => p[0])
        .join("")
        .toUpperCase()
    : "AD";

  return (
    <div className="app">
      {/* Top Bar */}
      <header className={`top${stuck ? " is-stuck" : ""}`}>
        <div className="top__in">
          <button
            type="button"
            className="brand"
            aria-label="First Solutions"
            onClick={() => onNavigate("dashboard")}
          >
            <Image
              src="/fs_logo.png"
              alt="First Solutions"
              width={70}
              height={50}
              className="brand__logo"
              priority
            />
          </button>

          {/* Animated Sliding Pill Top Navigation */}
          <nav className="nav" ref={navRef} aria-label="Main navigation">
            <span
              className="nav__pill"
              style={{
                width: pillStyle.width,
                transform: `translateX(${pillStyle.left}px)`,
                opacity: pillStyle.ready ? 1 : 0,
              }}
            />
            {navItems.map((item) => {
              const current = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className="nav__item"
                  data-current={current ? "true" : undefined}
                  style={
                    current && !pillStyle.ready
                      ? { background: "var(--act)" }
                      : undefined
                  }
                  onClick={() => onNavigate(item.id)}
                >
                  {current && getIcon(item.id)}
                  <span>{item.label}</span>
                  {item.count ? (
                    <span className="nav__count">{item.count}</span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          {/* Right Tools & Account */}
          <div className="tools">
            <div className="toolgroup">
              <button
                type="button"
                className="ibtn"
                onClick={onOpenFinder}
                title="Quick search (Cmd+K)"
                aria-label="Open command search"
              >
                <Search size={18} strokeWidth={1.7} />
              </button>

              <button
                type="button"
                className="ibtn"
                onClick={toggleTheme}
                title="Toggle theme"
                aria-label="Toggle light and dark theme"
              >
                {appearance.theme === "dark" ? (
                  <Sun size={18} strokeWidth={1.7} />
                ) : (
                  <Moon size={18} strokeWidth={1.7} />
                )}
              </button>

              <button
                type="button"
                className="ibtn"
                onClick={onOpenAppearance}
                title="Customize appearance"
                aria-label="Open appearance drawer"
              >
                <Palette size={18} strokeWidth={1.7} />
              </button>

              <button
                type="button"
                className="ibtn"
                onClick={() => setNotifOpen((v) => !v)}
                title="Notifications"
                aria-label="Toggle notifications"
              >
                <Bell size={18} strokeWidth={1.7} />
                {unreadCount > 0 && <span className="ibtn__dot" />}
              </button>
            </div>

            {user ? (
              <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <button
                  type="button"
                  className="mebtn"
                  onClick={onOpenAuth}
                  title={`Signed in as ${user.email}`}
                >
                  <span
                    className="av"
                    style={{
                      background: "var(--accent-2)",
                      color: "var(--on-accent-2)",
                    }}
                  >
                    {user.avatar_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={user.avatar_url} alt={user.full_name} />
                    ) : (
                      initials
                    )}
                  </span>
                  <span className="mebtn__name">
                    {user.full_name.split(" ")[0]}
                  </span>
                </button>
                <button
                  type="button"
                  className="ibtn ibtn--line mebtn__out"
                  onClick={onSignOut}
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut size={15} strokeWidth={1.8} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn--lime btn--sm"
                onClick={onOpenAuth}
              >
                {isLiveConnected ? "Live" : "Sign in"}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Notifications Popover */}
      {notifOpen && (
        <div className="pop" role="region" aria-label="Notifications">
          <div className="notices__head">
            <b style={{ fontSize: "var(--fs-md)" }}>Notifications</b>
            <span className="pill pill--plain">
              {unreadCount} unread
            </span>
          </div>
          <div className="notices__list">
            {notifications.map((n) => (
              <button
                key={n.id}
                type="button"
                className="notice"
                onClick={() => onMarkNotificationRead(n.id)}
              >
                <span
                  className="notice__ico"
                  style={{
                    background:
                      n.kind === "good"
                        ? "var(--good-soft)"
                        : n.kind === "warn"
                        ? "var(--warn-soft)"
                        : "var(--info-soft)",
                    color:
                      n.kind === "good"
                        ? "var(--good)"
                        : n.kind === "warn"
                        ? "var(--warn)"
                        : "var(--info)",
                  }}
                >
                  <Bell size={15} strokeWidth={1.8} />
                </span>
                <span className="cell__text" style={{ whiteSpace: "normal" }}>
                  <b style={{ whiteSpace: "normal" }}>
                    {n.title}
                    {!n.is_read && (
                      <span
                        style={{
                          display: "inline-block",
                          width: 7,
                          height: 7,
                          borderRadius: 99,
                          background: "var(--dot-bad)",
                          marginLeft: 6,
                        }}
                      />
                    )}
                  </b>
                  <small style={{ whiteSpace: "normal" }}>{n.message}</small>
                  {n.created_at && <small>{n.created_at}</small>}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Main Frame: Floating Left Rail + Content */}
      <div className="frame">
        <aside className="rail" aria-label="Workspace quick rail">
          <div className="rail__group">
            {quickNavItems.map((item) => {
              const current = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className="rail__btn"
                  aria-pressed={current}
                  title={item.label}
                  onClick={() => onNavigate(item.id)}
                >
                  {getIcon(item.id)}
                  {item.id === "dashboard" && isLiveConnected && (
                    <span className="rail__live" />
                  )}
                </button>
              );
            })}
            <span className="rail__sep" />
            <button
              type="button"
              className="rail__btn"
              aria-pressed={activeSection === "settings"}
              title="Settings"
              onClick={() => onNavigate("settings")}
            >
              <Settings size={17} strokeWidth={1.7} />
            </button>
          </div>

          <div className="rail__group">
            <Link
              href="/"
              className="rail__btn"
              title="Public Home & Jobs"
              aria-label="Open public home page"
            >
              <Globe size={17} strokeWidth={1.7} />
            </Link>
            <button
              type="button"
              className="rail__btn"
              title="Appearance"
              onClick={onOpenAppearance}
            >
              <Palette size={17} strokeWidth={1.7} />
            </button>
            <button
              type="button"
              className="rail__btn"
              title="Command Finder"
              onClick={onOpenFinder}
            >
              <Search size={17} strokeWidth={1.7} />
            </button>
          </div>
        </aside>

        <main className="content">{children}</main>
      </div>

      {/* Mobile Bottom Floating Pill Bar */}
      <div className="tabbar-wrap" ref={mobileBarRef}>
        {mobileMenuOpen && (
          <div className="tabbar__sheet" role="menu" aria-label="More navigation sections">
            <div className="tabbar__sheet-head">
              <b>Workspace Sections</b>
              <button
                type="button"
                className="ibtn ibtn--sm"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
              >
                <X size={15} />
              </button>
            </div>
            <div className="tabbar__sheet-grid">
              {mobileMoreItems.map((item) => {
                const current = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    className={`tabbar__sheet-item${current ? " is-active" : ""}`}
                    onClick={() => {
                      onNavigate(item.id);
                      setMobileMenuOpen(false);
                    }}
                  >
                    {getIcon(item.id, 17)}
                    <span>{item.label}</span>
                  </button>
                );
              })}
              <Link
                href="/jobs"
                role="menuitem"
                className="tabbar__sheet-item"
                onClick={() => setMobileMenuOpen(false)}
              >
                <Globe size={17} strokeWidth={1.7} />
                <span>Careers</span>
              </Link>
            </div>
          </div>
        )}

        <nav className="tabbar" aria-label="Mobile navigation">
          {mobilePrimaryItems.map((item) => {
            const current = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={current ? "page" : undefined}
                onClick={() => {
                  onNavigate(item.id);
                  setMobileMenuOpen(false);
                }}
              >
                {getIcon(item.id, 18)}
                <span>{item.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            aria-expanded={mobileMenuOpen}
            aria-current={isMoreSectionActive ? "page" : undefined}
            onClick={() => setMobileMenuOpen((v) => !v)}
          >
            <LayoutGrid size={18} strokeWidth={1.8} />
            <span>{activeMoreItem ? activeMoreItem.label : "More"}</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
