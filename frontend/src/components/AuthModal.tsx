"use client";

import React, { useState } from "react";
import { KeyRound, LogIn, Sparkles, X } from "lucide-react";
import { AuthUser, loginAccount } from "@/lib/api";

export function AuthModal({
  open,
  onClose,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  onSuccess: (user: AuthUser) => void;
}) {
  const [email, setEmail] = useState("admin@agency.local");
  const [password, setPassword] = useState("Admin123!");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const { user } = await loginAccount(email.trim(), password);
      onSuccess(user);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not sign in. Ensure the Flask API server is running on port 5000."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="layer" role="dialog" aria-modal="true" aria-label="Sign in to Flask API">
      <div className="scrim" onClick={onClose} />
      <div className="modal-wrap">
        <div className="modal">
          <div className="modal__head">
            <div>
              <h2>Connect to Agency API</h2>
              <p>Sign in with your Flask recruitment backend account to stream live KPIs.</p>
            </div>
            <button
              type="button"
              className="ibtn ibtn--line"
              onClick={onClose}
              aria-label="Close sign in dialog"
            >
              <X size={16} strokeWidth={1.8} />
            </button>
          </div>

          <form className="modal__body" onSubmit={handleSubmit}>
            <label style={{ display: "grid", gap: 6, fontSize: "var(--fs-sm)", fontWeight: 600 }}>
              <span>Work email</span>
              <input
                type="email"
                required
                className="input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@agency.local"
              />
            </label>

            <label style={{ display: "grid", gap: 6, fontSize: "var(--fs-sm)", fontWeight: 600 }}>
              <span>Password</span>
              <input
                type="password"
                required
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </label>

            <div
              style={{
                background: "var(--well)",
                borderRadius: 14,
                padding: "10px 14px",
                fontSize: "var(--fs-xs)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
              }}
            >
              <span className="muted" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <KeyRound size={14} strokeWidth={1.8} />
                Seeded demo credentials pre-filled (`admin@agency.local`)
              </span>
              <button
                type="button"
                className="btn btn--sm"
                onClick={() => {
                  setEmail("admin@agency.local");
                  setPassword("Admin123!");
                }}
              >
                <Sparkles size={13} strokeWidth={1.8} /> Reset
              </button>
            </div>

            {error && (
              <div
                style={{
                  background: "var(--bad-soft)",
                  color: "var(--bad)",
                  borderRadius: 12,
                  padding: "10px 12px",
                  fontSize: "var(--fs-sm)",
                  fontWeight: 600,
                }}
              >
                {error}
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
              <button type="button" className="btn" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn btn--primary" disabled={loading}>
                <LogIn size={16} strokeWidth={1.8} />
                {loading ? "Signing in..." : "Sign in"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
