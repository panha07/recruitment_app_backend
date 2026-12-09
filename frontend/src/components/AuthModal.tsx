"use client";

import React, { useState } from "react";
import { Camera, Check, Circle, Eye, EyeOff, KeyRound, LogIn, Sparkles, Trash2, UserPlus, X } from "lucide-react";
import {
  AuthUser,
  TelegramAuthPayload,
  getStoredUser,
  loginAccount,
  loginWithTelegram,
  registerCandidate,
  registerWithTelegram,
  removeUserAvatar,
  uploadUserAvatar,
} from "@/lib/api";
import { TelegramAuthButton } from "./TelegramAuthButton";

export function AuthModal({
  open,
  onClose,
  onSuccess,
  initialMode = "login",
}: {
  open: boolean;
  onClose: () => void;
  onSuccess: (user: AuthUser) => void;
  initialMode?: "login" | "register";
}) {
  const [email, setEmail] = useState(initialMode === "register" ? "" : "admin@agency.local");
  const [password, setPassword] = useState(initialMode === "register" ? "" : "Admin123!");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(() => getStoredUser());
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [validationAttempted, setValidationAttempted] = useState(false);

  const passwordRules = [
    { label: "At least 8 characters", valid: password.length >= 8 },
    { label: "One uppercase letter", valid: /[A-Z]/.test(password) },
    { label: "One lowercase letter", valid: /[a-z]/.test(password) },
    { label: "One number", valid: /\d/.test(password) },
  ];
  const passwordStrength = passwordRules.filter((rule) => rule.valid).length;
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationAttempted(true);
    setError(null);
    if (!validEmail) {
      setError("Enter a valid email address.");
      return;
    }
    if (mode === "register" && fullName.trim().length < 2) {
      setError("Enter your full name to create an account.");
      return;
    }
    if (mode === "register" && passwordStrength !== passwordRules.length) {
      setError("Choose a stronger password using all the checks below.");
      return;
    }
    if (!password) {
      setError("Enter your password to continue.");
      return;
    }
    if (mode === "register" && password !== confirmPassword) {
      setError("Your passwords do not match yet.");
      return;
    }

    setLoading(true);
    try {
      const { user } = mode === "register"
        ? await registerCandidate({
            full_name: fullName.trim(),
            email: email.trim(),
            password,
            phone: phone.trim(),
          })
        : await loginAccount(email.trim(), password);
      onSuccess(user);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not connect to the Flask API. Check that the backend is running."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleTelegramAuth = async (telegramPayload: TelegramAuthPayload) => {
    if (mode === "register" && email.trim() && !validEmail) {
      setValidationAttempted(true);
      setError("Enter a valid email address, or leave it blank to use your Telegram account.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { user } = mode === "register"
        ? await registerWithTelegram({
            ...telegramPayload,
            ...(email.trim() ? { email: email.trim() } : {}),
            phone: phone.trim(),
            consent_given: true,
          })
        : await loginWithTelegram(telegramPayload);
      onSuccess(user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Telegram authentication failed.");
    } finally {
      setLoading(false);
    }
  };

  const changeMode = () => {
    setMode((current) => current === "login" ? "register" : "login");
    setError(null);
    setValidationAttempted(false);
    setPassword("");
    setConfirmPassword("");
    if (mode === "login") setEmail("");
  };

  return (
    <div className="layer" role="dialog" aria-modal="true" aria-label={mode === "login" ? "Sign in" : "Candidate registration"}>
      <div className="scrim" onClick={onClose} />
      <div className="modal-wrap">
        <div className="modal">
          <div className="modal__head">
            <div>
              <h2>{mode === "login" ? "Sign in" : "Create candidate account"}</h2>
              <p>{mode === "login" ? "Sign in to your agency or candidate account." : "Register to browse and apply for public jobs."}</p>
            </div>
            <button type="button" className="ibtn ibtn--line" onClick={onClose} aria-label="Close sign in dialog">
              <X size={16} strokeWidth={1.8} />
            </button>
          </div>

          <form className="modal__body" noValidate onSubmit={handleSubmit}>
            {currentUser && (
              <div
                style={{
                  background: "var(--well)",
                  borderRadius: 16,
                  padding: "12px 14px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  flexWrap: "wrap",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span
                    className="av"
                    style={{
                      width: 44,
                      height: 44,
                      background: "var(--accent)",
                      color: "var(--on-accent)",
                    }}
                  >
                    {currentUser.avatar_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={currentUser.avatar_url} alt={currentUser.full_name} />
                    ) : (
                      currentUser.full_name.slice(0, 2).toUpperCase()
                    )}
                  </span>
                  <div style={{ display: "grid", gap: 1 }}>
                    <b style={{ fontSize: "var(--fs-sm)" }}>{currentUser.full_name}</b>
                    <small className="muted">{currentUser.email}</small>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <label className="btn btn--sm" style={{ cursor: avatarBusy ? "wait" : "pointer" }}>
                    <Camera size={13} /> {avatarBusy ? "Uploading..." : "Change photo"}
                    <input
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp,.gif,image/*"
                      hidden
                      disabled={avatarBusy}
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (!file) return;
                        setAvatarBusy(true);
                        setError(null);
                        try {
                          const res = await uploadUserAvatar(file);
                          setCurrentUser(res.user);
                          onSuccess(res.user);
                        } catch (err) {
                          setError(err instanceof Error ? err.message : "Could not upload profile photo");
                        } finally {
                          setAvatarBusy(false);
                        }
                      }}
                    />
                  </label>
                  {currentUser.avatar_url && (
                    <button
                      type="button"
                      className="btn btn--sm"
                      disabled={avatarBusy}
                      onClick={async () => {
                        setAvatarBusy(true);
                        setError(null);
                        try {
                          const res = await removeUserAvatar();
                          setCurrentUser(res.user);
                          onSuccess(res.user);
                        } catch (err) {
                          setError(err instanceof Error ? err.message : "Could not remove photo");
                        } finally {
                          setAvatarBusy(false);
                        }
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>
            )}
            {mode === "register" && (
              <>
                <label className="field">
                  <span>Full name</span>
                  <input type="text" aria-invalid={validationAttempted && fullName.trim().length < 2} className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="name" />
                  {validationAttempted && fullName.trim().length < 2 && <small style={{ color: "var(--bad)" }}>Please enter at least 2 characters.</small>}
                </label>
                <label className="field">
                  <span>Phone (optional)</span>
                  <input type="tel" className="input" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" />
                </label>
              </>
            )}

            <label className="field">
              <span>{mode === "login" ? "Email" : "Email address"}</span>
              <input type="email" aria-invalid={validationAttempted && !validEmail} className="input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" />
              {validationAttempted && !validEmail && <small style={{ color: "var(--bad)" }}>Use an email address like name@example.com.</small>}
            </label>

            <label className="field">
              <span>Password</span>
              <span style={{ position: "relative", display: "block" }}>
                <input type={showPassword ? "text" : "password"} aria-invalid={validationAttempted && (!password || (mode === "register" && passwordStrength !== passwordRules.length))} className="input" style={{ paddingRight: 44 }} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" autoComplete={mode === "register" ? "new-password" : "current-password"} />
                <button type="button" className="ibtn" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} style={{ position: "absolute", right: 6, top: "50%", transform: "translateY(-50%)", width: 32, height: 32 }}>
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </span>
              {mode === "register" && (
                <div aria-live="polite" style={{ display: "grid", gap: 8, marginTop: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 4 }} aria-label={`Password strength: ${passwordStrength < 2 ? "weak" : passwordStrength < 4 ? "getting stronger" : "strong"}`}>
                    {passwordRules.map((rule, index) => <span key={rule.label} style={{ height: 4, flex: 1, borderRadius: 5, background: index < passwordStrength ? (passwordStrength === 4 ? "var(--good, #27835b)" : "var(--accent-2)") : "var(--line, #d9dedb)" }} />)}
                    <small style={{ marginLeft: 6, color: passwordStrength === 4 ? "var(--good, #27835b)" : "var(--ink-2)" }}>{passwordStrength < 2 ? "Weak" : passwordStrength < 4 ? "Getting stronger" : "Strong"}</small>
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 12px" }}>
                    {passwordRules.map((rule) => <small key={rule.label} style={{ display: "inline-flex", alignItems: "center", gap: 4, color: rule.valid ? "var(--good, #27835b)" : "var(--ink-2)" }}>{rule.valid ? <Check size={12} /> : <Circle size={10} />} {rule.label}</small>)}
                  </div>
                </div>
              )}
            </label>

            {mode === "register" ? (
              <label className="field">
                <span>Confirm password</span>
                <span style={{ position: "relative", display: "block" }}>
                  <input type={showConfirmPassword ? "text" : "password"} aria-invalid={validationAttempted && password !== confirmPassword} className="input" style={{ paddingRight: 44 }} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password" />
                  <button type="button" className="ibtn" onClick={() => setShowConfirmPassword((visible) => !visible)} aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"} aria-pressed={showConfirmPassword} style={{ position: "absolute", right: 6, top: "50%", transform: "translateY(-50%)", width: 32, height: 32 }}>
                    {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </span>
                {validationAttempted && password !== confirmPassword && <small style={{ color: "var(--bad)" }}>These passwords need to match.</small>}
              </label>
            ) : (
              <div style={{ background: "var(--well)", borderRadius: 14, padding: "10px 14px", fontSize: "var(--fs-xs)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <span className="muted" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <KeyRound size={14} strokeWidth={1.8} /> Seeded demo credentials (`admin@agency.local`)
                </span>
                <button type="button" className="btn btn--sm" onClick={() => { setEmail("admin@agency.local"); setPassword("Admin123!"); }}>
                  <Sparkles size={13} strokeWidth={1.8} /> Reset
                </button>
              </div>
            )}

            {error && <div role="alert" style={{ background: "var(--bad-soft)", color: "var(--bad)", borderRadius: 12, padding: "10px 12px", fontSize: "var(--fs-sm)", fontWeight: 600 }}>{error}</div>}

            <div style={{ display: "flex", justifyContent: "flex-end", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
              <button type="button" className="btn" onClick={changeMode}>
                {mode === "login" ? <><UserPlus size={15} /> Register</> : "Back to sign in"}
              </button>
              <button type="button" className="btn" onClick={onClose}>Cancel</button>
              <button type="submit" className="btn btn--primary" disabled={loading}>
                {mode === "login" ? <LogIn size={16} strokeWidth={1.8} /> : <UserPlus size={16} strokeWidth={1.8} />}
                {loading ? (mode === "login" ? "Signing in..." : "Creating account...") : mode === "login" ? "Sign in" : "Create account"}
              </button>
            </div>
          </form>
          <div style={{ display: "grid", justifyItems: "center", gap: 10, padding: "0 22px 22px" }}>
            <span className="muted" style={{ fontSize: "var(--fs-xs)" }}>or continue with Telegram</span>
            {loading ? <span className="muted" role="status">Verifying Telegram account...</span> : (
              <TelegramAuthButton
                onAuth={(payload) => void handleTelegramAuth(payload)}
                onError={setError}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
