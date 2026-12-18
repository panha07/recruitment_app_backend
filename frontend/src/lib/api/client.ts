import {
  LEGACY_STORAGE_KEYS,
  STORAGE_KEYS,
  readMigratedStorageItem,
  removeLegacyStorageKeys,
} from "../localStore";

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  portal_type?: "staff" | "client" | "candidate";
  role?: string | null;
  role_name?: string;
  avatar_url?: string;
}

export function getStoredToken(): string | null {
  return readMigratedStorageItem(STORAGE_KEYS.authToken, LEGACY_STORAGE_KEYS.authToken);
}

export function getStoredUser(): AuthUser | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = readMigratedStorageItem(STORAGE_KEYS.authUser, LEGACY_STORAGE_KEYS.authUser);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

export function setAuthSession(token: string, user: AuthUser) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEYS.authToken, token);
    localStorage.setItem(STORAGE_KEYS.authUser, JSON.stringify(user));
    removeLegacyStorageKeys(LEGACY_STORAGE_KEYS.authToken);
    removeLegacyStorageKeys(LEGACY_STORAGE_KEYS.authUser);
  } catch {
    // ignore storage errors
  }
}

export function clearAuthSession() {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(STORAGE_KEYS.authToken);
    localStorage.removeItem(STORAGE_KEYS.authUser);
    removeLegacyStorageKeys(LEGACY_STORAGE_KEYS.authToken);
    removeLegacyStorageKeys(LEGACY_STORAGE_KEYS.authUser);
  } catch {
    // ignore
  }
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryAfterSeconds?: number,
    readonly rateLimitRemaining?: number
  ) {
    super(message);
  }
}

export const API_PREFIX = "/api";
export const DEFAULT_API_VERSION = "v1";

export function apiPath(path: string, version: string = DEFAULT_API_VERSION): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith("/") ? path : `/${path}`;
  if (normalized === API_PREFIX || normalized.startsWith(`${API_PREFIX}/`)) {
    return normalized;
  }
  return version ? `${API_PREFIX}/${version}${normalized}` : `${API_PREFIX}${normalized}`;
}

export interface ApiRequestInit extends RequestInit {
  apiVersion?: string;
}

export async function apiFetch<T>(path: string, init?: ApiRequestInit): Promise<T> {
  const { apiVersion = DEFAULT_API_VERSION, ...requestInit } = init ?? {};
  const token = getStoredToken();
  const isFormData =
    typeof FormData !== "undefined" && requestInit.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(requestInit.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  const res = await fetch(apiPath(path, apiVersion), { ...requestInit, headers });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    let message = text;
    let retryAfterSeconds: number | undefined;
    const retryHeader = res.headers.get("Retry-After");
    if (retryHeader && /^\d+$/.test(retryHeader.trim())) {
      retryAfterSeconds = Number(retryHeader.trim());
    }
    const remainingHeader = res.headers.get("X-RateLimit-Remaining");
    const rateLimitRemaining =
      remainingHeader !== null && /^\d+$/.test(remainingHeader.trim())
        ? Number(remainingHeader.trim())
        : undefined;
    try {
      const parsed = JSON.parse(text) as {
        message?: string;
        description?: string;
        error?: string;
        retry_after_seconds?: number;
      };
      message = parsed.description || parsed.message || parsed.error || message;
      if (typeof parsed.retry_after_seconds === "number") {
        retryAfterSeconds = parsed.retry_after_seconds;
      }
    } catch {
      // Keep the response body when the API doesn't return JSON.
    }
    throw new ApiError(
      message || `HTTP ${res.status}`,
      res.status,
      retryAfterSeconds,
      rateLimitRemaining
    );
  }
  if (res.status === 204) return {} as T;
  return (await res.json()) as T;
}
