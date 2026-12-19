"use client";

import { RotateCcw, Sun, Moon, X } from "lucide-react";
import { APPEARANCE_PRESETS, useAppearance } from "./AppearanceContext";
import { useModalA11y } from "@/lib/useModalA11y";

export function AppearanceDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { appearance, setAppearance, applyPreset, resetAppearance } = useAppearance();
  const drawerRef = useModalA11y(open, onClose);

  if (!open) return null;

  return (
    <div className="layer" role="dialog" aria-modal="true" aria-label="Appearance settings">
      <div className="scrim" onClick={onClose} />
      <aside ref={drawerRef} tabIndex={-1} className="drawer">
        <div className="drawer__head">
          <div>
            <h2>Appearance</h2>
            <p>Tailor surface finish, palette, density, and motion.</p>
          </div>
          <button
            type="button"
            className="ibtn ibtn--line"
            onClick={onClose}
            aria-label="Close appearance drawer"
          >
            <X size={16} strokeWidth={1.8} />
          </button>
        </div>

        <div className="drawer__body">
          {/* Theme */}
          <div className="row-set">
            <div>
              <b style={{ display: "block", fontSize: "var(--fs-md)" }}>Color mode</b>
              <small className="muted">Switch between soft blossom daylight and plum night.</small>
            </div>
            <div style={{ display: "inline-flex", gap: 6 }}>
              <button
                type="button"
                className="chip"
                aria-pressed={appearance.theme === "light"}
                onClick={() => setAppearance((a) => ({ ...a, theme: "light" }))}
              >
                <Sun size={14} strokeWidth={1.8} /> Light
              </button>
              <button
                type="button"
                className="chip"
                aria-pressed={appearance.theme === "dark"}
                onClick={() => setAppearance((a) => ({ ...a, theme: "dark" }))}
              >
                <Moon size={14} strokeWidth={1.8} /> Dark
              </button>
            </div>
          </div>

          {/* Palette Presets */}
          <div>
            <b style={{ display: "block", fontSize: "var(--fs-md)", marginBottom: 10 }}>
              Accent preset
            </b>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {APPEARANCE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="chip"
                  aria-pressed={appearance.preset === preset.id}
                  onClick={() => applyPreset(preset.id)}
                >
                  <span className="chip__dot" style={{ background: preset.secondary }} />
                  {preset.name}
                </button>
              ))}
            </div>
          </div>

          {/* Surface */}
          <div className="row-set">
            <div>
              <b style={{ display: "block", fontSize: "var(--fs-md)" }}>Card surface</b>
              <small className="muted">Matte paper cards or frosted translucent glass.</small>
            </div>
            <div style={{ display: "inline-flex", gap: 6 }}>
              <button
                type="button"
                className="chip"
                aria-pressed={appearance.surface === "solid"}
                onClick={() => setAppearance((a) => ({ ...a, surface: "solid" }))}
              >
                Solid
              </button>
              <button
                type="button"
                className="chip"
                aria-pressed={appearance.surface === "glass"}
                onClick={() => setAppearance((a) => ({ ...a, surface: "glass" }))}
              >
                Glass
              </button>
            </div>
          </div>

          {/* Density */}
          <div className="row-set">
            <div>
              <b style={{ display: "block", fontSize: "var(--fs-md)" }}>Layout density</b>
              <small className="muted">Adjust spacing and vertical rhythm.</small>
            </div>
            <div style={{ display: "inline-flex", gap: 6 }}>
              <button
                type="button"
                className="chip"
                aria-pressed={appearance.density === "comfortable"}
                onClick={() => setAppearance((a) => ({ ...a, density: "comfortable" }))}
              >
                Comfortable
              </button>
              <button
                type="button"
                className="chip"
                aria-pressed={appearance.density === "compact"}
                onClick={() => setAppearance((a) => ({ ...a, density: "compact" }))}
              >
                Compact
              </button>
            </div>
          </div>

          {/* Display Font */}
          <div className="row-set">
            <div>
              <b style={{ display: "block", fontSize: "var(--fs-md)" }}>Display headings</b>
              <small className="muted">Urbanist geometric sans or Oswald condensed.</small>
            </div>
            <div style={{ display: "inline-flex", gap: 6 }}>
              <button
                type="button"
                className="chip"
                aria-pressed={appearance.head === "urbanist"}
                onClick={() => setAppearance((a) => ({ ...a, head: "urbanist" }))}
              >
                Urbanist
              </button>
              <button
                type="button"
                className="chip"
                aria-pressed={appearance.head === "oswald"}
                onClick={() => setAppearance((a) => ({ ...a, head: "oswald" }))}
              >
                Oswald
              </button>
            </div>
          </div>

          {/* Corner Radius */}
          <div className="row-set">
            <div>
              <b style={{ display: "block", fontSize: "var(--fs-md)" }}>
                Card corner radius · {appearance.radius}px
              </b>
              <small className="muted">First Solutions uses soft 22px floating bento corners.</small>
            </div>
            <input
              type="range"
              min={8}
              max={28}
              value={appearance.radius}
              onChange={(e) =>
                setAppearance((a) => ({ ...a, radius: Number(e.target.value) }))
              }
              style={{ width: 128, accentColor: "var(--act)" }}
            />
          </div>

          {/* Text Scale */}
          <div className="row-set">
            <div>
              <b style={{ display: "block", fontSize: "var(--fs-md)" }}>Text scale</b>
              <small className="muted">Scales tabular figures and card headers cleanly.</small>
            </div>
            <div style={{ display: "inline-flex", gap: 6 }}>
              {[0.9, 1, 1.12].map((scale) => (
                <button
                  key={scale}
                  type="button"
                  className="chip"
                  aria-pressed={appearance.text === scale}
                  onClick={() => setAppearance((a) => ({ ...a, text: scale }))}
                >
                  {Math.round(scale * 100)}%
                </button>
              ))}
            </div>
          </div>

          {/* Reset */}
          <div style={{ display: "flex", justifyContent: "flex-end", paddingTop: 8 }}>
            <button type="button" className="btn btn--sm" onClick={resetAppearance}>
              <RotateCcw size={14} strokeWidth={1.8} /> Reset defaults
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
