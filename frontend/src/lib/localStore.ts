import { useSyncExternalStore } from "react";

const LOCAL_STORE_EVENT = "app:local-store";

export const STORAGE_KEYS = {
  authToken: "auth.access_token",
  authRefreshToken: "auth.refresh_token",
  authSession: "auth.session",
  authUser: "auth.user",
  appearance: "ui.appearance",
  locale: "ui.locale",
  workspaceTasks: "workspace.tasks",
  workspaceNotifications: "workspace.notifications",
  workspaceJobs: "workspace.jobs",
  jobDraft: (userId?: number | string | null) => `draft.job.${userId ?? "guest"}`,
  clientDraft: (userId?: number | string | null) => `draft.client.${userId ?? "guest"}`,
  candidateDraft: (userId?: number | string | null) => `draft.candidate.${userId ?? "guest"}`,
  copiedJob: "clipboard.job",
  copiedClient: "clipboard.client",
  copiedCandidate: "clipboard.candidate",
} as const;

export const LEGACY_STORAGE_KEYS = {
  authToken: ["kindro.auth.access_token", "kindro:token"],
  authRefreshToken: ["kindro.auth.refresh_token", "kindro:refresh_token"],
  authUser: ["kindro.auth.user", "kindro:user"],
  appearance: ["kindro.ui.appearance", "kindro:appearance"],
  locale: ["kindro.ui.locale", "kindro:public-language"],
  workspaceTasks: ["kindro.workspace.tasks", "kindro:demo-tasks:v1"],
  workspaceNotifications: ["kindro.workspace.notifications", "kindro:demo-notifications:v1"],
  workspaceJobs: ["kindro.workspace.jobs", "kindro:demo-jobs:v1"],
} as const;

function notifyLocalStore(key: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(LOCAL_STORE_EVENT, { detail: { key } }));
}

function normalizeLegacyKeys(legacyKeys?: string | readonly string[]): readonly string[] {
  if (!legacyKeys) return [];
  return typeof legacyKeys === "string" ? [legacyKeys] : legacyKeys;
}

export function removeLegacyStorageKeys(legacyKeys?: string | readonly string[]): void {
  if (typeof window === "undefined") return;
  try {
    for (const legacyKey of normalizeLegacyKeys(legacyKeys)) {
      window.localStorage.removeItem(legacyKey);
    }
  } catch {
    // Ignore storage cleanup errors.
  }
}

export function readMigratedStorageItem(
  key: string,
  legacyKeys?: string | readonly string[]
): string | null {
  if (typeof window === "undefined") return null;
  try {
    const current = window.localStorage.getItem(key);
    if (current !== null) {
      removeLegacyStorageKeys(legacyKeys);
      return current;
    }
    for (const legacyKey of normalizeLegacyKeys(legacyKeys)) {
      const legacy = window.localStorage.getItem(legacyKey);
      if (legacy !== null) {
        window.localStorage.setItem(key, legacy);
        removeLegacyStorageKeys(legacyKeys);
        return legacy;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function readLocalJson<T>(
  key: string,
  legacyKeys?: string | readonly string[]
): T | null {
  if (typeof window === "undefined") return null;
  try {
    const value = readMigratedStorageItem(key, legacyKeys);
    return value ? (JSON.parse(value) as T) : null;
  } catch {
    return null;
  }
}

export function writeLocalJson<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    notifyLocalStore(key);
  } catch {
    // Storage can be unavailable or full; keep the in-memory workspace usable.
  }
}

export function removeLocalValue(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(key);
    notifyLocalStore(key);
  } catch {
    // Ignore storage errors so a successful save is not interrupted.
  }
}

/**
 * SSR-safe hook that tracks whether a non-empty draft exists in localStorage
 * without auto-opening modals or calling setState inside an effect.
 */
export function useLocalDraftPresence<T>(
  key: string,
  hasContent: (value: T) => boolean
): boolean {
  return useSyncExternalStore(
    (onStoreChange) => {
      const handler = (event: Event) => {
        const custom = event as CustomEvent<{ key?: string }>;
        if (!custom.detail?.key || custom.detail.key === key) {
          onStoreChange();
        }
      };
      window.addEventListener(LOCAL_STORE_EVENT, handler);
      window.addEventListener("storage", handler);
      return () => {
        window.removeEventListener(LOCAL_STORE_EVENT, handler);
        window.removeEventListener("storage", handler);
      };
    },
    () => {
      const saved = readLocalJson<T>(key);
      return saved !== null && hasContent(saved);
    },
    () => false
  );
}

export interface CopiedRecord<T> {
  label: string;
  data: T;
  copiedAt: string;
}

const copiedRecordSnapshotCache = new Map<string, { raw: string | null; value: CopiedRecord<unknown> | null }>();

export function copyRecord<T>(key: string, label: string, data: T): void {
  const payload: CopiedRecord<T> = {
    label,
    data,
    copiedAt: new Date().toISOString(),
  };
  writeLocalJson<CopiedRecord<T>>(key, payload);
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(JSON.stringify(payload, null, 2)).catch(() => {
      // Ignore browser clipboard permission errors; local store clipboard remains active.
    });
  }
}

/**
 * SSR-safe reactive hook returning the currently copied record for a given clipboard key.
 */
export function useCopiedRecord<T>(key: string): CopiedRecord<T> | null {
  return useSyncExternalStore(
    (onStoreChange) => {
      const handler = (event: Event) => {
        if (event.type === "storage") {
          onStoreChange();
          return;
        }
        const custom = event as CustomEvent<{ key?: string }>;
        if (!custom.detail?.key || custom.detail.key === key) {
          onStoreChange();
        }
      };
      window.addEventListener(LOCAL_STORE_EVENT, handler);
      window.addEventListener("storage", handler);
      return () => {
        window.removeEventListener(LOCAL_STORE_EVENT, handler);
        window.removeEventListener("storage", handler);
      };
    },
    () => {
      if (typeof window === "undefined") return null;
      try {
        const raw = window.localStorage.getItem(key);
        const cached = copiedRecordSnapshotCache.get(key);
        if (cached && cached.raw === raw) {
          return cached.value as CopiedRecord<T> | null;
        }
        const parsed = raw ? (JSON.parse(raw) as CopiedRecord<T>) : null;
        const valid =
          parsed && typeof parsed.label === "string" && parsed.data !== undefined
            ? parsed
            : null;
        copiedRecordSnapshotCache.set(key, { raw, value: valid });
        return valid;
      } catch {
        return null;
      }
    },
    () => null
  );
}
