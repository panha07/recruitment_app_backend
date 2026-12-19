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

export const AUTH_SESSION_CLEARED_EVENT = "app:auth-cleared";
export const AUTH_SESSION_UPDATED_EVENT = "app:auth-updated";

export interface JwtClaims {
  sub?: string;
  exp?: number;
  type?: string;
  portal_type?: string;
  role?: string | null;
}

export function decodeJwtClaims(token: string | null): JwtClaims | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3 || typeof atob !== "function") return null;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    return JSON.parse(atob(padded)) as JwtClaims;
  } catch {
    return null;
  }
}

export function getStoredToken(): string | null {
  return readMigratedStorageItem(STORAGE_KEYS.authToken, LEGACY_STORAGE_KEYS.authToken);
}

export function getStoredRefreshToken(): string | null {
  return readMigratedStorageItem(
    STORAGE_KEYS.authRefreshToken,
    LEGACY_STORAGE_KEYS.authRefreshToken
  );
}

export function hasStoredSessionHint(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return Boolean(
      getStoredToken() ||
        localStorage.getItem(STORAGE_KEYS.authSession) ||
        localStorage.getItem(STORAGE_KEYS.authUser) ||
        getStoredRefreshToken()
    );
  } catch {
    return Boolean(getStoredToken());
  }
}

export function setStoredAccessToken(token: string) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEYS.authToken, token);
    localStorage.setItem(STORAGE_KEYS.authSession, "1");
    removeLegacyStorageKeys(LEGACY_STORAGE_KEYS.authToken);
    window.dispatchEvent(new CustomEvent(AUTH_SESSION_UPDATED_EVENT));
  } catch {
    // ignore storage errors
  }
}

export function getStoredUser(): AuthUser | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = readMigratedStorageItem(STORAGE_KEYS.authUser, LEGACY_STORAGE_KEYS.authUser);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthUser;
    const activeToken = getStoredToken() || getStoredRefreshToken();
    const claims = decodeJwtClaims(activeToken);
    if (claims?.sub !== undefined && String(parsed.id) !== String(claims.sub)) {
      return null;
    }
    if (
      claims?.portal_type &&
      parsed.portal_type &&
      parsed.portal_type !== claims.portal_type
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function setAuthSession(token: string, user: AuthUser, _refreshToken?: string) {
  if (typeof window === "undefined") return;
  void _refreshToken;
  try {
    localStorage.setItem(STORAGE_KEYS.authToken, token);
    localStorage.setItem(STORAGE_KEYS.authSession, "1");
    localStorage.setItem(STORAGE_KEYS.authUser, JSON.stringify(user));
    // Refresh tokens live in Flask's HttpOnly cookie; clear any legacy localStorage copy.
    localStorage.removeItem(STORAGE_KEYS.authRefreshToken);
    removeLegacyStorageKeys(LEGACY_STORAGE_KEYS.authToken);
    removeLegacyStorageKeys(LEGACY_STORAGE_KEYS.authRefreshToken);
    removeLegacyStorageKeys(LEGACY_STORAGE_KEYS.authUser);
    window.dispatchEvent(new CustomEvent(AUTH_SESSION_UPDATED_EVENT, { detail: { user } }));
  } catch {
    // ignore storage errors
  }
}

export function clearAuthSession() {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(STORAGE_KEYS.authToken);
    localStorage.removeItem(STORAGE_KEYS.authRefreshToken);
    localStorage.removeItem(STORAGE_KEYS.authSession);
    localStorage.removeItem(STORAGE_KEYS.authUser);
    removeLegacyStorageKeys(LEGACY_STORAGE_KEYS.authToken);
    removeLegacyStorageKeys(LEGACY_STORAGE_KEYS.authRefreshToken);
    removeLegacyStorageKeys(LEGACY_STORAGE_KEYS.authUser);
    window.dispatchEvent(new CustomEvent(AUTH_SESSION_CLEARED_EVENT));
    void fetch(apiPath("/auth/logout"), {
      method: "POST",
      credentials: "include",
      headers: { "X-Requested-With": "XMLHttpRequest" },
    }).catch(() => {});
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
  skipAuthRefresh?: boolean;
}

const NON_REFRESHABLE_AUTH_PATHS = new Set([
  "/api/v1/auth/login",
  "/api/v1/auth/refresh",
  "/api/v1/auth/forgot-password",
  "/api/v1/auth/verify-reset-otp",
  "/api/v1/auth/reset-password",
  "/api/v1/auth/request-register-otp",
  "/api/v1/auth/verify-register-otp",
  "/api/v1/auth/telegram/login",
  "/api/v1/auth/telegram/register",
  "/api/v1/portal/candidate/register",
]);

function shouldAttemptRefresh(resolvedUrl: string): boolean {
  const pathOnly = resolvedUrl.split("?")[0].toLowerCase();
  return !NON_REFRESHABLE_AUTH_PATHS.has(pathOnly);
}

function isJwtExpiringSoon(token: string, leewaySeconds = 30): boolean {
  const payload = decodeJwtClaims(token);
  if (!payload || typeof payload.exp !== "number") return false;
  return payload.exp * 1000 <= Date.now() + leewaySeconds * 1000;
}

let refreshInFlight: Promise<string | null> | null = null;

/**
 * Exchange the stored refresh token for a fresh access token, deduplicating
 * concurrent callers into a single `/auth/refresh` request.
 */
export async function refreshAccessToken(): Promise<string | null> {
  if (typeof window === "undefined") return null;
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    const legacyRefreshToken = getStoredRefreshToken();
    if (!hasStoredSessionHint() && !legacyRefreshToken) return null;

    try {
      const headers: Record<string, string> = {
        "X-Requested-With": "XMLHttpRequest",
      };
      if (legacyRefreshToken) {
        headers["Authorization"] = `Bearer ${legacyRefreshToken}`;
      }
      const res = await fetch(apiPath("/auth/refresh"), {
        method: "POST",
        credentials: "include",
        headers,
      });

      if (res.status === 401 || res.status === 403 || res.status === 422) {
        clearAuthSession();
        return null;
      }
      if (!res.ok) {
        return null;
      }

      const data = (await res.json()) as {
        access_token?: string;
        refresh_token?: string;
        user?: AuthUser;
      };
      if (!data?.access_token) return null;

      try {
        localStorage.setItem(STORAGE_KEYS.authToken, data.access_token);
        localStorage.setItem(STORAGE_KEYS.authSession, "1");
        localStorage.removeItem(STORAGE_KEYS.authRefreshToken);
        removeLegacyStorageKeys(LEGACY_STORAGE_KEYS.authToken);
        removeLegacyStorageKeys(LEGACY_STORAGE_KEYS.authRefreshToken);
        if (data.user) {
          localStorage.setItem(STORAGE_KEYS.authUser, JSON.stringify(data.user));
          removeLegacyStorageKeys(LEGACY_STORAGE_KEYS.authUser);
        }
        window.dispatchEvent(
          new CustomEvent(AUTH_SESSION_UPDATED_EVENT, { detail: { user: data.user } })
        );
      } catch {
        // ignore storage errors
      }
      return data.access_token;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

function buildRequestHeaders(
  rawHeaders: HeadersInit | undefined,
  body: BodyInit | null | undefined,
  token: string | null
): Record<string, string> {
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  const hasBody = body !== undefined && body !== null;
  const headers: Record<string, string> = {
    ...(hasBody && !isFormData ? { "Content-Type": "application/json" } : {}),
  };

  if (rawHeaders instanceof Headers) {
    rawHeaders.forEach((value, key) => {
      headers[key] = value;
    });
  } else if (Array.isArray(rawHeaders)) {
    for (const [key, value] of rawHeaders) {
      headers[key] = value;
    }
  } else if (rawHeaders) {
    Object.assign(headers, rawHeaders);
  }

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  return headers;
}

/**
 * Perform an authenticated fetch with proactive expiry check and single-retry
 * on HTTP 401 using the stored refresh token.
 */
export async function authorizedFetch(
  path: string,
  init?: ApiRequestInit
): Promise<Response> {
  const {
    apiVersion = DEFAULT_API_VERSION,
    skipAuthRefresh = false,
    ...requestInit
  } = init ?? {};
  const url = apiPath(path, apiVersion);
  const canRefresh = !skipAuthRefresh && shouldAttemptRefresh(url);

  let token = getStoredToken();
  if (canRefresh && hasStoredSessionHint() && (!token || isJwtExpiringSoon(token))) {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      token = refreshed;
    }
  }

  let res = await fetch(url, {
    credentials: requestInit.credentials ?? "same-origin",
    ...requestInit,
    headers: buildRequestHeaders(requestInit.headers, requestInit.body, token),
  });

  if (res.status === 401 && canRefresh) {
    if (hasStoredSessionHint()) {
      const refreshed = await refreshAccessToken();
      if (refreshed) {
        res = await fetch(url, {
          credentials: requestInit.credentials ?? "same-origin",
          ...requestInit,
          headers: buildRequestHeaders(requestInit.headers, requestInit.body, refreshed),
        });
      }
    } else if (token) {
      clearAuthSession();
    }
  }

  return res;
}

export async function apiFetch<T>(path: string, init?: ApiRequestInit): Promise<T> {
  const res = await authorizedFetch(path, init);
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
