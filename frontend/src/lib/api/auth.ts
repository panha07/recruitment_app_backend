import {
  AuthUser,
  apiFetch,
  getStoredToken,
  setAuthSession,
} from "./client";

export interface TelegramAuthPayload {
  id: number;
  auth_date: number;
  hash: string;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
}

export async function fetchTelegramAuthConfig(): Promise<{
  configured: boolean;
  bot_username: string | null;
}> {
  return apiFetch<{ configured: boolean; bot_username: string | null }>(
    "/auth/telegram/config"
  );
}

export async function loginAccount(
  email: string,
  password: string
): Promise<{ access_token: string; user: AuthUser }> {
  const data = await apiFetch<{
    access_token: string;
    refresh_token: string;
    user: AuthUser;
  }>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  setAuthSession(data.access_token, data.user, data.refresh_token);
  return { access_token: data.access_token, user: data.user };
}

export function requestPasswordResetOtp(email: string): Promise<{
  message: string;
  expires_in_seconds: number;
  resend_cooldown_seconds: number;
}> {
  return apiFetch("/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export function verifyPasswordResetOtp(
  email: string,
  otp: string
): Promise<{ valid: boolean; message: string }> {
  return apiFetch("/auth/verify-reset-otp", {
    method: "POST",
    body: JSON.stringify({ email, otp }),
  });
}

export function resetPasswordWithOtp(
  email: string,
  otp: string,
  new_password: string
): Promise<{ message: string }> {
  return apiFetch("/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ email, otp, new_password }),
  });
}

export async function fetchCurrentUser(signal?: AbortSignal): Promise<{
  user: AuthUser;
  permissions: { resource: string; action: string; scope: string }[];
}> {
  return apiFetch<{
    user: AuthUser;
    permissions: { resource: string; action: string; scope: string }[];
  }>("/auth/me", { signal });
}

export async function uploadUserAvatar(
  file: File
): Promise<{ avatar_url: string; user: AuthUser }> {
  const form = new FormData();
  form.append("file", file);
  const res = await apiFetch<{ avatar_url: string; user: AuthUser }>("/auth/me/avatar", {
    method: "POST",
    body: form,
  });
  const token = getStoredToken();
  if (token && res.user) {
    setAuthSession(token, res.user);
  }
  return res;
}

export async function removeUserAvatar(): Promise<{ avatar_url: string; user: AuthUser }> {
  const res = await apiFetch<{ avatar_url: string; user: AuthUser }>("/auth/me/avatar", {
    method: "DELETE",
  });
  const token = getStoredToken();
  if (token && res.user) {
    setAuthSession(token, res.user);
  }
  return res;
}

export function requestRegisterOtp(
  email: string,
  full_name = ""
): Promise<{
  message: string;
  expires_in_seconds: number;
  resend_cooldown_seconds: number;
}> {
  return apiFetch("/auth/request-register-otp", {
    method: "POST",
    body: JSON.stringify({ email, full_name }),
  });
}

export async function registerCandidate(payload: {
  full_name: string;
  email: string;
  password: string;
  otp: string;
  phone?: string;
}): Promise<{ user: AuthUser }> {
  const data = await apiFetch<{
    access_token: string;
    refresh_token: string;
    user: AuthUser;
  }>("/portal/candidate/register", {
    method: "POST",
    body: JSON.stringify({ ...payload, consent_given: true }),
  });
  setAuthSession(data.access_token, data.user, data.refresh_token);
  return { user: data.user };
}

async function storeTelegramAuthResponse(
  path: string,
  payload: object
): Promise<{ user: AuthUser }> {
  const data = await apiFetch<{
    access_token: string;
    refresh_token: string;
    user: AuthUser;
  }>(path, { method: "POST", body: JSON.stringify(payload) });
  setAuthSession(data.access_token, data.user, data.refresh_token);
  return { user: data.user };
}

export function loginWithTelegram(payload: TelegramAuthPayload): Promise<{ user: AuthUser }> {
  return storeTelegramAuthResponse("/auth/telegram/login", payload);
}

export function registerWithTelegram(
  payload: TelegramAuthPayload & {
    email?: string;
    phone?: string;
    consent_given: boolean;
  }
): Promise<{ user: AuthUser }> {
  return storeTelegramAuthResponse("/auth/telegram/register", payload);
}
