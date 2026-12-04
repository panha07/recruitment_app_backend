"use client";

import { JobIcon } from "@/components/JobIcon";
import React from "react";
import Link from "next/link";
import { LogIn, UserCheck } from "lucide-react";
import { CandidatePortalView } from "@/components/CandidatePortalView";
import { PublicShell } from "@/components/PublicShell";
import { useSession } from "@/components/SessionContext";

export default function PortalPage() {
  const { user, openAuth, requestSignOut } = useSession();

  if (user?.portal_type === "candidate") {
    return (
      <PublicShell>
        <CandidatePortalView user={user} onSignOut={requestSignOut} />
      </PublicShell>
    );
  }

  return (
    <PublicShell>
      <div className="pub-wrap" style={{ paddingTop: 28, paddingBottom: 48 }}>
        <section className="card" style={{ maxWidth: 640, margin: "0 auto", display: "grid", gap: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span
              className="ibtn"
              style={{
                width: 44,
                height: 44,
                background: "var(--accent-2)",
                color: "var(--on-accent-2)",
              }}
            >
              <UserCheck size={20} strokeWidth={1.8} />
            </span>
            <div>
              <h1 style={{ font: "600 var(--fs-2xl)/1.15 var(--font-head)" }}>
                Candidate Portal
              </h1>
              <p className="muted" style={{ fontSize: "var(--fs-sm)" }}>
                Sign in or create a candidate account to track applications, interviews, and offers.
              </p>
            </div>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            <button type="button" className="btn btn--primary" onClick={() => openAuth("login")}>
              <LogIn size={15} strokeWidth={1.8} /> Sign in as Candidate
            </button>
            <button type="button" className="btn" onClick={() => openAuth("register")}>
              Create Candidate Account
            </button>
            <Link href="/jobs" className="btn">
              <JobIcon size={15} /> Browse Open Jobs
            </Link>
          </div>
        </section>
      </div>
    </PublicShell>
  );
}
