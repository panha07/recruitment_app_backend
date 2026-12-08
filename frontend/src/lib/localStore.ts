import { useSyncExternalStore } from "react";

const LOCAL_STORE_EVENT = "kindro:local-store";

function notifyLocalStore(key: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(LOCAL_STORE_EVENT, { detail: { key } }));
}

export function readLocalJson<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(key);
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
