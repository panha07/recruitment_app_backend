"use client";

import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  Camera,
  Check,
  Circle,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  MailCheck,
  RefreshCw,
  ShieldAlert,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import {
  AUTH_SESSION_CLEARED_EVENT,
  AUTH_SESSION_UPDATED_EVENT,
  ApiError,
  AuthUser,
  TelegramAuthPayload,
  getStoredUser,
  loginAccount,
  loginWithTelegram,
  registerCandidate,
  registerWithTelegram,
  removeUserAvatar,
  requestPasswordResetOtp,
  requestRegisterOtp,
  resetPasswordWithOtp,
  uploadUserAvatar,
} from "@/lib/api";
import { useModalA11y } from "@/lib/useModalA11y";
import { TelegramAuthButton } from "./TelegramAuthButton";

export function AuthFormCard({
  onClose,
  onSuccess,
  initialMode = "login",
  variant = "modal",
}: {
  onClose?: () => void;
  onSuccess: (user: AuthUser) => void;
  initialMode?: "login" | "register";
  variant?: "modal" | "page";
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [mode, setMode] = useState<"login" | "register" | "forgot">(initialMode);
  const [forgotStep, setForgotStep] = useState<"request" | "reset">("request");
  const [registerStep, setRegisterStep] = useState<"details" | "verify">("details");
  const [otp, setOtp] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(() => getStoredUser());
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lockoutSeconds, setLockoutSeconds] = useState(0);
  const [validationAttempted, setValidationAttempted] = useState(false);

  useEffect(() => {
    const syncCurrentUser = () => setCurrentUser(getStoredUser());
    window.addEventListener(AUTH_SESSION_UPDATED_EVENT, syncCurrentUser);
    window.addEventListener(AUTH_SESSION_CLEARED_EVENT, syncCurrentUser);
    return () => {
      window.removeEventListener(AUTH_SESSION_UPDATED_EVENT, syncCurrentUser);
      window.removeEventListener(AUTH_SESSION_CLEARED_EVENT, syncCurrentUser);
    };
  }, []);

  useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setLockoutSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockoutSeconds]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const formatCountdown = (totalSeconds: number) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  const passwordRules = [
    { label: "At least 8 characters", valid: password.length >= 8 },
    { label: "One uppercase letter", valid: /[A-Z]/.test(password) },
    { label: "One lowercase letter", valid: /[a-z]/.test(password) },
    { label: "One number", valid: /\d/.test(password) },
  ];
  const passwordStrength = passwordRules.filter((rule) => rule.valid).length;
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const validOtp = /^\d{6}$/.test(otp.trim());

  const sendOtpCode = async () => {
    setError(null);
    setNotice(null);
    if (!validEmail) {
      setError("Enter a valid email address.");
      return;
    }
    setLoading(true);
    try {
      const res = await requestPasswordResetOtp(email.trim());
      setForgotStep("reset");
      setResendCooldown(res.resend_cooldown_seconds || 60);
      setNotice(res.message);
    } catch (err) {
      if (err instanceof ApiError && err.retryAfterSeconds && err.retryAfterSeconds > 0) {
        setResendCooldown(err.retryAfterSeconds);
      }
      setError(err instanceof Error ? err.message : "Could not send verification code.");
    } finally {
      setLoading(false);
    }
  };

  const sendRegisterOtpCode = async () => {
    setError(null);
    setNotice(null);
    if (!validEmail) {
      setError("Enter a valid email address.");
      return;
    }
    setLoading(true);
    try {
      const res = await requestRegisterOtp(email.trim(), fullName.trim());
      setRegisterStep("verify");
      setResendCooldown(res.resend_cooldown_seconds || 60);
      setNotice(res.message);
    } catch (err) {
      if (err instanceof ApiError && err.retryAfterSeconds && err.retryAfterSeconds > 0) {
        setResendCooldown(err.retryAfterSeconds);
      }
      setError(err instanceof Error ? err.message : "Could not send verification code.");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationAttempted(true);
    setError(null);
    setNotice(null);
    if (!validEmail) {
      setError("Enter a valid email address.");
      return;
    }

    if (mode === "forgot") {
      if (forgotStep === "request") {
        await sendOtpCode();
        return;
      }
      if (!validOtp) {
        setError("Enter the 6-digit verification code sent to your email.");
        return;
      }
      if (passwordStrength !== passwordRules.length) {
        setError("Choose a stronger password using all the checks below.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Your passwords do not match yet.");
        return;
      }
      setLoading(true);
      try {
        const res = await resetPasswordWithOtp(email.trim(), otp.trim(), password);
        setMode("login");
        setForgotStep("request");
        setOtp("");
        setPassword("");
        setConfirmPassword("");
        setLockoutSeconds(0);
        setValidationAttempted(false);
        setNotice(res.message || "Your password has been reset. You can now sign in.");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not reset password.");
      } finally {
        setLoading(false);
      }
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
    if (mode === "register" && registerStep === "details") {
      await sendRegisterOtpCode();
      return;
    }
    if (mode === "register" && !validOtp) {
      setError("Enter the 6-digit verification code sent to your email.");
      return;
    }

    setLoading(true);
    try {
      const { user } = mode === "register"
        ? await registerCandidate({
            full_name: fullName.trim(),
            email: email.trim(),
            password,
            otp: otp.trim(),
            phone: phone.trim(),
          })
        : await loginAccount(email.trim(), password);
      setLockoutSeconds(0);
      onSuccess(user);
      onClose?.();
    } catch (err) {
      if (err instanceof ApiError && err.retryAfterSeconds && err.retryAfterSeconds > 0) {
        setLockoutSeconds(err.retryAfterSeconds);
      }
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
      setLockoutSeconds(0);
      onSuccess(user);
      onClose?.();
    } catch (err) {
      if (err instanceof ApiError && err.retryAfterSeconds && err.retryAfterSeconds > 0) {
        setLockoutSeconds(err.retryAfterSeconds);
      }
      setError(err instanceof Error ? err.message : "Telegram authentication failed.");
    } finally {
      setLoading(false);
    }
  };

  const changeMode = (nextMode?: "login" | "register" | "forgot") => {
    const resolved = nextMode ?? (mode === "login" ? "register" : "login");
    setMode(resolved);
    setForgotStep("request");
    setRegisterStep("details");
    setOtp("");
    setError(null);
    setNotice(null);
    setLockoutSeconds(0);
    setValidationAttempted(false);
    setPassword("");
    setConfirmPassword("");
    if (resolved === "register" && mode === "login") setEmail("");
  };

  return (
    <div
      className={variant === "modal" ? "modal" : "card"}
      style={variant === "page" ? { maxWidth: 480, width: "100%", margin: "0 auto", padding: 0, overflow: "hidden" } : undefined}
    >
      <div className="modal__head">
        <div>
          <h2>
            {mode === "login"
              ? "Sign in"
              : mode === "register"
                ? registerStep === "verify"
                  ? "Verify your email"
                  : "Create candidate account"
                : forgotStep === "request"
                  ? "Forgot password"
                  : "Reset password with OTP"}
          </h2>
          <p>
            {mode === "login"
              ? "Sign in to your agency or candidate account."
              : mode === "register"
                ? registerStep === "verify"
                  ? "Enter the 6-digit OTP sent to your email to confirm registration."
                  : "Register to browse and apply for public jobs."
                : forgotStep === "request"
                  ? "Enter your account email and we will send a 6-digit verification code."
                  : "Enter the 6-digit code sent to your email and choose a new password."}
          </p>
        </div>
        {variant === "modal" && onClose && (
          <button type="button" className="ibtn ibtn--line" onClick={onClose} aria-label="Close sign in dialog">
            <X size={16} strokeWidth={1.8} />
          </button>
        )}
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
        {mode === "register" && registerStep === "details" && (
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

        {(mode !== "register" || registerStep === "details") && (
          <label className="field">
            <span>{mode === "login" ? "Email" : "Email address"}</span>
            <input
              type="email"
              aria-invalid={validationAttempted && !validEmail}
              className="input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              readOnly={mode === "forgot" && forgotStep === "reset"}
              placeholder="you@example.com"
              autoComplete="email"
            />
            {validationAttempted && !validEmail && <small style={{ color: "var(--bad)" }}>Use an email address like name@example.com.</small>}
          </label>
        )}

        {((mode === "forgot" && forgotStep === "reset") || (mode === "register" && registerStep === "verify")) && (
          <label className="field">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span>6-digit OTP code</span>
              <button
                type="button"
                className="btn btn--sm"
                disabled={loading || resendCooldown > 0}
                onClick={() => void (mode === "register" ? sendRegisterOtpCode() : sendOtpCode())}
              >
                <RefreshCw size={12} />
                {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : "Resend code"}
              </button>
            </div>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              aria-invalid={validationAttempted && !validOtp}
              className="input"
              style={{ letterSpacing: "0.28em", fontWeight: 700 }}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="000000"
              autoComplete="one-time-code"
            />
            {validationAttempted && !validOtp && <small style={{ color: "var(--bad)" }}>Enter the 6-digit verification code.</small>}
          </label>
        )}

        {((mode === "login") || (mode === "register" && registerStep === "details") || (mode === "forgot" && forgotStep === "reset")) && (
          <label className="field">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span>{mode === "forgot" ? "New password" : "Password"}</span>
              {mode === "login" && (
                <button
                  type="button"
                  onClick={() => changeMode("forgot")}
                  style={{
                    background: "none",
                    border: "none",
                    padding: 0,
                    fontSize: "var(--fs-xs)",
                    fontWeight: 600,
                    color: "var(--ink-2)",
                    cursor: "pointer",
                    textDecoration: "underline",
                  }}
                >
                  Forgot password?
                </button>
              )}
            </div>
            <span style={{ position: "relative", display: "block" }}>
              <input type={showPassword ? "text" : "password"} aria-invalid={validationAttempted && (!password || ((mode === "register" || mode === "forgot") && passwordStrength !== passwordRules.length))} className="input" style={{ paddingRight: 44 }} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" autoComplete={mode === "login" ? "current-password" : "new-password"} />
              <button type="button" className="ibtn" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} style={{ position: "absolute", right: 6, top: "50%", transform: "translateY(-50%)", width: 32, height: 32 }}>
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </span>
            {((mode === "register" && registerStep === "details") || (mode === "forgot" && forgotStep === "reset")) && (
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
        )}

        {((mode === "register" && registerStep === "details") || (mode === "forgot" && forgotStep === "reset")) && (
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
        )}

        {notice && (
          <div
            role="status"
            style={{
              background: "var(--good-soft, #e6f6ee)",
              color: "var(--good, #1f6d48)",
              borderRadius: 12,
              padding: "10px 12px",
              fontSize: "var(--fs-sm)",
              fontWeight: 600,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <MailCheck size={16} />
            <span>{notice}</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            style={{
              background: "var(--bad-soft)",
              color: "var(--bad)",
              borderRadius: 12,
              padding: "10px 12px",
              fontSize: "var(--fs-sm)",
              fontWeight: 600,
              display: "grid",
              gap: 4,
            }}
          >
            <span>{error}</span>
            {mode === "login" && lockoutSeconds > 0 && (
              <small style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 700 }}>
                <ShieldAlert size={14} /> Try again in {formatCountdown(lockoutSeconds)}
              </small>
            )}
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
          <button type="button" className="btn" onClick={() => changeMode()}>
            {mode === "login" ? (
              <><UserPlus size={15} /> Register</>
            ) : (
              <><ArrowLeft size={15} /> Back to sign in</>
            )}
          </button>
          {mode === "register" && registerStep === "verify" && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                setRegisterStep("details");
                setOtp("");
                setError(null);
                setNotice(null);
              }}
            >
              Edit details
            </button>
          )}
          {mode === "forgot" && forgotStep === "reset" && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                setForgotStep("request");
                setOtp("");
                setError(null);
                setNotice(null);
              }}
            >
              Change email
            </button>
          )}
          {variant === "modal" && onClose && (
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
          )}
          <button type="submit" className="btn btn--primary" disabled={loading || (mode === "login" && lockoutSeconds > 0)}>
            {mode === "login" ? <LogIn size={16} strokeWidth={1.8} /> : mode === "register" ? <UserPlus size={16} strokeWidth={1.8} /> : <KeyRound size={16} strokeWidth={1.8} />}
            {loading
              ? mode === "login"
                ? "Signing in..."
                : mode === "register"
                  ? registerStep === "details"
                    ? "Sending code..."
                    : "Verifying & creating..."
                  : forgotStep === "request"
                    ? "Sending code..."
                    : "Resetting..."
              : mode === "login"
                ? (lockoutSeconds > 0 ? `Locked (${formatCountdown(lockoutSeconds)})` : "Sign in")
                : mode === "register"
                  ? registerStep === "details"
                    ? "Send verification code"
                    : "Confirm OTP & create account"
                  : forgotStep === "request"
                    ? "Send 6-digit code"
                    : "Reset password"}
          </button>
        </div>
      </form>
      {mode !== "forgot" && (
        <div style={{ display: "grid", justifyItems: "center", gap: 10, padding: "0 22px 22px" }}>
          <span className="muted" style={{ fontSize: "var(--fs-xs)" }}>or continue with Telegram</span>
          {loading ? <span className="muted" role="status">Verifying Telegram account...</span> : (
            <TelegramAuthButton
              onAuth={(payload) => void handleTelegramAuth(payload)}
              onError={setError}
            />
          )}
        </div>
      )}
    </div>
  );
}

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
  const modalRef = useModalA11y(open, onClose);
  if (!open) return null;

  return (
    <div
      className="layer"
      role="dialog"
      aria-modal="true"
      aria-label={initialMode === "register" ? "Candidate registration" : "Sign in"}
    >
      <div className="scrim" onClick={onClose} />
      <div ref={modalRef} tabIndex={-1} className="modal-wrap">
        <AuthFormCard onClose={onClose} onSuccess={onSuccess} initialMode={initialMode} variant="modal" />
      </div>
    </div>
  );
}
