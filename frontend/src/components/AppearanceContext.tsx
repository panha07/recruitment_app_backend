"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { LEGACY_STORAGE_KEYS, STORAGE_KEYS, readMigratedStorageItem, removeLegacyStorageKeys } from "@/lib/localStore";

export interface AppearancePreset {
  id: string;
  name: string;
  primary: string;
  secondary: string;
  tint: string;
}

export const APPEARANCE_PRESETS: AppearancePreset[] = [
  { id: "kindro", name: "Sage & lime", primary: "#1c1f1d", secondary: "#dbee7e", tint: "#e7ebe6" },
  { id: "harbour", name: "Harbour", primary: "#1d3a5c", secondary: "#8fd3e8", tint: "#e5eaef" },
  { id: "terrace", name: "Terrace", primary: "#7a3b22", secondary: "#f2c46b", tint: "#eeeae4" },
  { id: "pine", name: "Pine", primary: "#1f4d3a", secondary: "#a9e3b4", tint: "#e5ece8" },
  { id: "slate", name: "Slate", primary: "#2f3440", secondary: "#f3a77d", tint: "#e8e9ec" },
];

export interface AppearanceState {
  v: number;
  theme: "light" | "dark";
  preset: string;
  primary: string;
  secondary: string;
  tint: string;
  text: number;
  glow: number;
  head: "urbanist" | "oswald";
  surface: "solid" | "glass";
  radius: number;
  density: "comfortable" | "compact";
  ring: number;
  motion: "full" | "reduced";
}

export const DEFAULT_APPEARANCE: AppearanceState = {
  v: 1,
  theme: "light",
  preset: "kindro",
  primary: "#1c1f1d",
  secondary: "#dbee7e",
  tint: "#e7ebe6",
  text: 1,
  glow: 0,
  head: "urbanist",
  surface: "solid",
  radius: 22,
  density: "comfortable",
  ring: 2,
  motion: "full",
};

interface AppearanceContextValue {
  appearance: AppearanceState;
  setAppearance: React.Dispatch<React.SetStateAction<AppearanceState>>;
  applyPreset: (presetId: string) => void;
  toggleTheme: () => void;
  resetAppearance: () => void;
}

const AppearanceContext = createContext<AppearanceContextValue | null>(null);

function syncDocumentAppearance(a: AppearanceState) {
  if (typeof document === "undefined") return;
  const d = document.documentElement;
  d.dataset.theme = a.theme;
  d.dataset.density = a.density;
  d.dataset.head = a.head;
  d.dataset.surface = a.surface;
  d.dataset.motion = a.motion;
  d.style.colorScheme = a.theme;

  d.style.setProperty("--text-scale", String(a.text));
  d.style.setProperty("--radius", `${a.radius}px`);
  d.style.setProperty("--radius-sm", `${Math.round(a.radius * 0.5)}px`);
  d.style.setProperty("--ring-w", `${a.ring}px`);
  d.style.setProperty("--glow", String(a.glow));
  d.style.setProperty("--accent", a.primary);
  d.style.setProperty("--accent-2", a.secondary);

  if (a.theme === "dark") {
    d.style.setProperty("--act", a.secondary);
    d.style.setProperty("--act-hi", a.secondary);
    d.style.setProperty("--on-act", "#15181a");
    d.style.setProperty("--bg", "#0f1210");
  } else {
    d.style.setProperty("--act", a.primary);
    d.style.setProperty("--act-hi", "#343836");
    d.style.setProperty("--on-act", "#ffffff");
    d.style.setProperty("--bg", a.tint);
  }
}

export function AppearanceProvider({ children }: { children: React.ReactNode }) {
  const [appearance, setAppearance] = useState<AppearanceState>(DEFAULT_APPEARANCE);
  const [appearanceLoaded, setAppearanceLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      try {
        const raw = readMigratedStorageItem(
          STORAGE_KEYS.appearance,
          LEGACY_STORAGE_KEYS.appearance
        );
        if (raw && active) {
          setAppearance({ ...DEFAULT_APPEARANCE, ...JSON.parse(raw) });
        }
      } catch {
        // Ignore unavailable or invalid saved appearance data.
      }
      if (active) setAppearanceLoaded(true);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!appearanceLoaded) return;
    syncDocumentAppearance(appearance);
    try {
      localStorage.setItem(STORAGE_KEYS.appearance, JSON.stringify(appearance));
      removeLegacyStorageKeys(LEGACY_STORAGE_KEYS.appearance);
    } catch {
      // ignore storage errors
    }
  }, [appearance, appearanceLoaded]);

  const applyPreset = (presetId: string) => {
    const found = APPEARANCE_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setAppearance((prev) => ({
      ...prev,
      preset: found.id,
      primary: found.primary,
      secondary: found.secondary,
      tint: found.tint,
    }));
  };

  const toggleTheme = () => {
    setAppearance((prev) => ({
      ...prev,
      theme: prev.theme === "light" ? "dark" : "light",
    }));
  };

  const resetAppearance = () => {
    setAppearance(DEFAULT_APPEARANCE);
  };

  return (
    <AppearanceContext.Provider
      value={{
        appearance,
        setAppearance,
        applyPreset,
        toggleTheme,
        resetAppearance,
      }}
    >
      {children}
    </AppearanceContext.Provider>
  );
}

export function useAppearance() {
  const ctx = useContext(AppearanceContext);
  if (!ctx) {
    throw new Error("useAppearance must be used within AppearanceProvider");
  }
  return ctx;
}
