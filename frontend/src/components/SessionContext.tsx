"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import {
  AUTH_SESSION_CLEARED_EVENT,
  AUTH_SESSION_UPDATED_EVENT,
  AuthUser,
  clearAuthSession,
  fetchCurrentUser,
  getStoredToken,
  getStoredUser,
  hasStoredSessionHint,
  setAuthSession,
} from "@/lib/api";
import { STORAGE_KEYS } from "@/lib/localStore";
import { resolvePostAuthRedirect } from "@/lib/authRouting";
import { AuthModal } from "./AuthModal";
import { AppearanceDrawer } from "./AppearanceDrawer";
import { ConfirmModal } from "./ConfirmModal";

export interface SessionPermission {
  resource: string;
  action: string;
  scope: string;
}

interface SessionContextValue {
  user: AuthUser | null;
  permissions: SessionPermission[];
  sessionLoaded: boolean;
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
  const [permissions, setPermissions] = useState<SessionPermission[]>([]);
  const [sessionLoaded, setSessionLoaded] = useState(false);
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
    let activeController: AbortController | null = null;

    const redirectIfProtectedRoute = () => {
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

    const hydrateStoredSession = () => {
      if (!active) return;
      const hasSession = hasStoredSessionHint();
      const nextUser = getStoredUser();
      setUser(nextUser);
      setHasToken(hasSession);

      activeController?.abort();

      if (!hasSession) {
        setPermissions([]);
        setSessionLoaded(true);
        return;
      }

      const controller = new AbortController();
      activeController = controller;
      fetchCurrentUser(controller.signal)
        .then((data) => {
          if (!active || controller.signal.aborted) return;
          setUser(data.user);
          setPermissions(data.permissions || []);
          setHasToken(true);
          setSessionLoaded(true);
          const latestToken = getStoredToken();
          const stored = getStoredUser();
          if (
            latestToken &&
            (!stored ||
              stored.id !== data.user.id ||
              stored.full_name !== data.user.full_name ||
              stored.avatar_url !== data.user.avatar_url ||
              stored.portal_type !== data.user.portal_type)
          ) {
            setAuthSession(latestToken, data.user);
          }
        })
        .catch(() => {
          if (!active || controller.signal.aborted) return;
          if (!hasStoredSessionHint()) {
            setUser(null);
            setPermissions([]);
            setHasToken(false);
          }
          setSessionLoaded(true);
        });
    };

    Promise.resolve().then(hydrateStoredSession);

    const onAuthCleared = () => {
      if (!active) return;
      activeController?.abort();
      setUser(null);
      setPermissions([]);
      setHasToken(false);
      setSessionLoaded(true);
      redirectIfProtectedRoute();
    };

    const onAuthUpdated = () => {
      hydrateStoredSession();
    };

    const onStorageChange = (event: StorageEvent) => {
      if (
        event.key === null ||
        event.key === STORAGE_KEYS.authToken ||
        event.key === STORAGE_KEYS.authSession ||
        event.key === STORAGE_KEYS.authRefreshToken ||
        event.key === STORAGE_KEYS.authUser
      ) {
        if (!hasStoredSessionHint()) {
          onAuthCleared();
        } else {
          hydrateStoredSession();
        }
      }
    };

    window.addEventListener(AUTH_SESSION_CLEARED_EVENT, onAuthCleared);
    window.addEventListener(AUTH_SESSION_UPDATED_EVENT, onAuthUpdated);
    window.addEventListener("storage", onStorageChange);
    return () => {
      active = false;
      activeController?.abort();
      window.removeEventListener(AUTH_SESSION_CLEARED_EVENT, onAuthCleared);
      window.removeEventListener(AUTH_SESSION_UPDATED_EVENT, onAuthUpdated);
      window.removeEventListener("storage", onStorageChange);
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
    setPermissions([]);
    setHasToken(false);
    setSessionLoaded(true);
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
        permissions,
        sessionLoaded,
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
