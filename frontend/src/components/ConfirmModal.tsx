"use client";

import React, { useEffect } from "react";
import { AlertTriangle, CheckCircle2, RotateCcw, WifiOff, X } from "lucide-react";

export type ConfirmTone = "danger" | "warn" | "lime" | "primary";

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "primary",
  icon = "alert",
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmTone;
  icon?: "alert" | "restore" | "offline" | "check";
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !loading) {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [loading, onCancel, open]);

  if (!open) return null;

  const badgeColors =
    tone === "danger"
      ? { bg: "var(--bad-soft)", fg: "var(--bad)" }
      : tone === "warn"
      ? { bg: "var(--warn-soft)", fg: "var(--warn)" }
      : tone === "lime"
      ? { bg: "var(--good-soft)", fg: "var(--good)" }
      : { bg: "var(--accent-2)", fg: "var(--on-accent-2)" };

  const renderIcon = () => {
    switch (icon) {
      case "restore":
        return <RotateCcw size={20} strokeWidth={2} />;
      case "offline":
        return <WifiOff size={20} strokeWidth={2} />;
      case "check":
        return <CheckCircle2 size={20} strokeWidth={2} />;
      default:
        return <AlertTriangle size={20} strokeWidth={2} />;
    }
  };

  return (
    <div className="layer" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
      <div className="scrim" onClick={loading ? undefined : onCancel} />
      <div className="modal-wrap">
        <div className="modal" style={{ width: "min(440px, 100%)" }}>
          <div className="modal__head">
            <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
              <span
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 14,
                  background: badgeColors.bg,
                  color: badgeColors.fg,
                  display: "grid",
                  placeItems: "center",
                  flex: "none",
                }}
              >
                {renderIcon()}
              </span>
              <div>
                <h2 id="confirm-title">{title}</h2>
                <p style={{ marginTop: 6, lineHeight: 1.45 }}>{description}</p>
              </div>
            </div>
            <button
              type="button"
              className="ibtn ibtn--line"
              onClick={onCancel}
              disabled={loading}
              aria-label="Close confirmation dialog"
            >
              <X size={16} strokeWidth={1.8} />
            </button>
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              gap: 8,
              padding: "12px 22px 20px",
              borderTop: "1px solid var(--line)",
            }}
          >
            <button type="button" className="btn" onClick={onCancel} disabled={loading}>
              {cancelLabel}
            </button>
            <button
              type="button"
              disabled={loading}
              className={`btn${tone === "lime" ? " btn--lime" : tone === "primary" ? " btn--primary" : ""}`}
              style={
                tone === "danger"
                  ? { background: "var(--bad)", color: "#ffffff", boxShadow: "none" }
                  : tone === "warn"
                  ? { background: "var(--warn)", color: "#ffffff", boxShadow: "none" }
                  : undefined
              }
              onClick={onConfirm}
            >
              {loading ? "Processing..." : confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
