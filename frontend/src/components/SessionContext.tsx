"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import {
  AUTH_SESSION_CLEARED_EVENT,
  AuthUser,
  clearAuthSession,
  getStoredRefreshToken,
  getStoredToken,
  getStoredUser,
} from "@/lib/api";
import { resolvePostAuthRedirect } from "@/lib/authRouting";
import { AuthModal } from "./AuthModal";
import { AppearanceDrawer } from "./AppearanceDrawer";
import { ConfirmModal } from "./ConfirmModal";

interface SessionContextValue {
  user: AuthUser | null;
  hasToken: boolean;
  setUser: React.Dispatch<React.SetStateAction<AuthUser | null>>;
  syncSessionFromStorage: (hasTok: boolean) => void;
  openAuth: (mode?: "login" | "register") => void;
  openAppearance: () => void;
  requestSignOut: () => void;
  signOutNow: () => void;
  showToast: (msg: string) => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [hasToken, setHasToken] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      setUser(getStoredUser());
      setHasToken(Boolean(getStoredToken() || getStoredRefreshToken()));
    });
    const onAuthCleared = () => {
      if (!active) return;
      setUser(null);
      setHasToken(false);
      const currentPath = typeof window !== "undefined" ? window.location.pathname : "";
      if (
        currentPath === "/portal" ||
        currentPath.startsWith("/portal/") ||
        currentPath === "/admin" ||
        currentPath.startsWith("/admin/")
      ) {
        router.replace("/login");
      }
    };
    window.addEventListener(AUTH_SESSION_CLEARED_EVENT, onAuthCleared);
    return () => {
      active = false;
      window.removeEventListener(AUTH_SESSION_CLEARED_EVENT, onAuthCleared);
    };
  }, [router]);

  const syncSessionFromStorage = useCallback((hasTok: boolean) => {
    setHasToken(hasTok);
  }, []);

  const openAuth = useCallback((mode: "login" | "register" = "login") => {
    setAuthMode(mode);
    setAuthOpen(true);
  }, []);

  const openAppearance = useCallback(() => {
    setAppearanceOpen(true);
  }, []);

  const signOutNow = useCallback(() => {
    clearAuthSession();
    setUser(null);
    setHasToken(false);
    showToast("Signed out");
    const currentPath = typeof window !== "undefined" ? window.location.pathname : "";
    if (
      currentPath === "/portal" ||
      currentPath.startsWith("/portal/") ||
      currentPath === "/admin" ||
      currentPath.startsWith("/admin/")
    ) {
      router.replace("/login");
    }
  }, [router, showToast]);

  const requestSignOut = useCallback(() => {
    setSignOutConfirmOpen(true);
  }, []);

  return (
    <SessionContext.Provider
      value={{
        user,
        hasToken,
        setUser,
        syncSessionFromStorage,
        openAuth,
        openAppearance,
        requestSignOut,
        signOutNow,
        showToast,
      }}
    >
      {children}

      <AppearanceDrawer
        open={appearanceOpen}
        onClose={() => setAppearanceOpen(false)}
      />

      {authOpen && (
        <AuthModal
          key={authMode}
          open={authOpen}
          initialMode={authMode}
          onClose={() => setAuthOpen(false)}
          onSuccess={(loggedInUser) => {
            setUser(loggedInUser);
            setHasToken(Boolean(getStoredToken()));
            showToast(`Signed in as ${loggedInUser.full_name}`);
            const currentPath = typeof window !== "undefined" ? window.location.pathname : "/";
            const target = resolvePostAuthRedirect(loggedInUser, currentPath);
            if (target) {
              router.push(target);
            }
          }}
        />
      )}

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
          signOutNow();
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
    </SessionContext.Provider>
  );
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error("useSession must be used within SessionProvider");
  }
  return ctx;
}
