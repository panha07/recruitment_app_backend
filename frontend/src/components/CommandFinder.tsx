"use client";

import { JobIcon } from "./JobIcon";
import React, { useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  ChevronRight,
  LayoutDashboard,
  Palette,
  Search,
  Sparkles,
  Users,
  Wallet,
} from "lucide-react";

interface QuickCommand {
  id: string;
  group: string;
  title: string;
  sub: string;
  icon: "dash" | "users" | "jobs" | "calendar" | "finance" | "palette" | "ai";
  action: () => void;
}

export function CommandFinder({
  open,
  onClose,
  onNavigate,
  onOpenAppearance,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate: (section: string) => void;
  onOpenAppearance: () => void;
}) {
  const [query, setQuery] = useState("");
  const [selectedIdx, setSelectedIdx] = useState(0);

  const items: QuickCommand[] = useMemo(
    () => [
      {
        id: "nav-dashboard",
        group: "Workspace",
        title: "Agency Overview",
        sub: "KPIs, revenue band chart, funnel & interview schedule",
        icon: "dash",
        action: () => {
          onNavigate("dashboard");
          onClose();
        },
      },
      {
        id: "nav-candidates",
        group: "Workspace",
        title: "Candidates & Talent Pool",
        sub: "Browse CVs, Telegram registrations & soft-deleted archive",
        icon: "users",
        action: () => {
          onNavigate("candidates");
          onClose();
        },
      },
      {
        id: "nav-jobs",
        group: "Workspace",
        title: "Clients, Jobs & AI JD Generator",
        sub: "Open vacancies, structured locations & AI JD/JR parser",
        icon: "jobs",
        action: () => {
          onNavigate("jobs");
          onClose();
        },
      },
      {
        id: "nav-pipeline",
        group: "Workspace",
        title: "ATS Kanban & Interviews",
        sub: "Applied → Screening → Shortlisted → Offered → Placed",
        icon: "ai",
        action: () => {
          onNavigate("pipeline");
          onClose();
        },
      },
      {
        id: "nav-interviews",
        group: "Workspace",
        title: "Interview Calendar & Schedule",
        sub: "Monthly interview calendar, rescheduling & scorecards",
        icon: "calendar",
        action: () => {
          onNavigate("interviews");
          onClose();
        },
      },
      {
        id: "nav-finance",
        group: "Workspace",
        title: "Invoices, Guarantees & Commissions",
        sub: "Replacement claims, partial payments & staff payout tracking",
        icon: "finance",
        action: () => {
          onNavigate("finance");
          onClose();
        },
      },
      {
        id: "act-appearance",
        group: "Customization",
        title: "Open Appearance Customizer",
        sub: "Switch sage/lime theme presets, dark mode, or glass surface",
        icon: "palette",
        action: () => {
          onClose();
          onOpenAppearance();
        },
      },
    ],
    [onClose, onNavigate, onOpenAppearance]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) =>
        it.title.toLowerCase().includes(q) ||
        it.sub.toLowerCase().includes(q) ||
        it.group.toLowerCase().includes(q)
    );
  }, [items, query]);

  const activeIdx = Math.min(selectedIdx, Math.max(0, filtered.length - 1));

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIdx((i) => Math.min(filtered.length - 1, i + 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIdx((i) => Math.max(0, i - 1));
      } else if (e.key === "Enter" && filtered[activeIdx]) {
        e.preventDefault();
        filtered[activeIdx].action();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeIdx, filtered, onClose, open]);

  if (!open) return null;

  const renderIcon = (kind: QuickCommand["icon"]) => {
    switch (kind) {
      case "dash":
        return <LayoutDashboard size={17} strokeWidth={1.7} />;
      case "users":
        return <Users size={17} strokeWidth={1.7} />;
      case "jobs":
        return <JobIcon size={17} />;
      case "calendar":
        return <CalendarDays size={17} strokeWidth={1.7} />;
      case "finance":
        return <Wallet size={17} strokeWidth={1.7} />;
      case "palette":
        return <Palette size={17} strokeWidth={1.7} />;
      case "ai":
        return <Sparkles size={17} strokeWidth={1.7} />;
    }
  };

  return (
    <div className="layer" role="dialog" aria-modal="true" aria-label="Quick command finder">
      <div className="scrim" onClick={onClose} />
      <div className="finder">
        <div className="finder__in">
          <Search size={19} strokeWidth={1.8} className="muted" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIdx(0);
            }}
            placeholder="Jump to view, candidate pipeline, or theme..."
          />
          <span className="kbd">ESC</span>
        </div>
        <div className="finder__list" role="listbox" aria-label="Search results">
          {!filtered.length && (
            <div style={{ padding: 24, textAlign: "center" }} className="muted">
              No matching views or actions.
            </div>
          )}
          {filtered.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              role="option"
              className="finder__item"
              aria-selected={idx === activeIdx}
              onMouseEnter={() => setSelectedIdx(idx)}
              onClick={item.action}
            >
              <span className="finder__ico">{renderIcon(item.icon)}</span>
              <span className="cell__text" style={{ flex: 1 }}>
                <b>{item.title}</b>
                <small>{item.sub}</small>
              </span>
              <ChevronRight size={16} strokeWidth={1.7} className="muted" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
