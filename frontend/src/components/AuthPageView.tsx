"use client";

import React, { Suspense, useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AuthFormCard } from "./AuthModal";
import { PublicShell } from "./PublicShell";
import { useSession } from "./SessionContext";
import { getStoredToken } from "@/lib/api";
import { resolvePostAuthRedirect } from "@/lib/authRouting";

function AuthPageInner({ initialMode }: { initialMode: "login" | "register" }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const nextParam = searchParams.get("next");
  const { user, setUser, syncSessionFromStorage, showToast } = useSession();

  useEffect(() => {
    if (!user) return;
    const target = resolvePostAuthRedirect(user, pathname, nextParam);
    if (target) {
      router.replace(target);
    }
  }, [user, pathname, nextParam, router]);

  return (
    <PublicShell>
      <div className="pub-wrap" style={{ paddingTop: 32, paddingBottom: 56 }}>
        <AuthFormCard
          key={initialMode}
          initialMode={initialMode}
          variant="page"
          onSuccess={(loggedInUser) => {
            setUser(loggedInUser);
            syncSessionFromStorage(Boolean(getStoredToken()));
            showToast(`Signed in as ${loggedInUser.full_name}`);
            const target = resolvePostAuthRedirect(loggedInUser, pathname, nextParam) ?? "/";
            router.replace(target);
          }}
        />
      </div>
    </PublicShell>
  );
}

export function AuthPageView({ initialMode }: { initialMode: "login" | "register" }) {
  return (
    <Suspense
      fallback={
        <PublicShell>
          <div className="pub-wrap" style={{ paddingTop: 32 }}>
            <div className="card" style={{ maxWidth: 480, margin: "0 auto" }}>
              Loading sign-in...
            </div>
          </div>
        </PublicShell>
      }
    >
      <AuthPageInner initialMode={initialMode} />
    </Suspense>
  );
}
