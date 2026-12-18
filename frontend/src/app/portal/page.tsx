"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogIn, UserCheck } from "lucide-react";
import { JobIcon } from "@/components/JobIcon";
import { CandidatePortalView } from "@/components/CandidatePortalView";
import { PublicShell } from "@/components/PublicShell";
import { useSession } from "@/components/SessionContext";

export default function PortalPage() {
  const router = useRouter();
  const { user } = useSession();

  useEffect(() => {
    if (user?.portal_type === "staff") {
      router.replace("/admin/dashboard");
    }
  }, [router, user]);

  if (user?.portal_type === "candidate") {
    return (
      <PublicShell>
        <CandidatePortalView user={user} />
      </PublicShell>
    );
  }

  if (user?.portal_type === "staff") {
    return (
      <PublicShell>
        <div className="pub-wrap" style={{ paddingTop: 28 }}>
          <div className="card">Redirecting to staff workspace...</div>
        </div>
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
            <Link href="/login?next=%2Fportal" className="btn btn--primary">
              <LogIn size={15} strokeWidth={1.8} /> Sign in as Candidate
            </Link>
            <Link href="/register?next=%2Fportal" className="btn">
              Create Candidate Account
            </Link>
            <Link href="/jobs" className="btn">
              <JobIcon size={15} /> Browse Open Jobs
            </Link>
          </div>
        </section>
      </div>
    </PublicShell>
  );
}
