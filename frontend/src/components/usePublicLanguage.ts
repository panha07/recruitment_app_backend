"use client";

import { useSyncExternalStore } from "react";
import { publicKhmer } from "@/lib/publicKhmer";

type PublicLanguage = "en" | "km";
type MessageValues = Record<string, string | number>;

const storageKey = "kindro:public-language";
const listeners = new Set<() => void>();
let fallbackLanguage: PublicLanguage = "en";

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === storageKey || event.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function getLanguage(): PublicLanguage {
  try {
    return window.localStorage.getItem(storageKey) === "km" ? "km" : "en";
  } catch {
    return fallbackLanguage;
  }
}

function setLanguage(language: PublicLanguage) {
  fallbackLanguage = language;
  try {
    window.localStorage.setItem(storageKey, language);
  } catch {
    // Keep the preference in memory when storage is unavailable.
  }
  listeners.forEach((listener) => listener());
}

function interpolate(message: string, values?: MessageValues) {
  return values ? message.replace(/\{(\w+)\}/g, (token, key) => String(values[key] ?? token)) : message;
}

function english(message: string, values?: MessageValues) {
  return interpolate(message, values);
}

function khmer(message: string, values?: MessageValues) {
  return interpolate(Object.hasOwn(publicKhmer, message) ? publicKhmer[message] : message, values);
}

const getServerLanguage = (): PublicLanguage => "en";

export function usePublicLanguage() {
  const language = useSyncExternalStore(subscribe, getLanguage, getServerLanguage);
  return { language, setLanguage, t: language === "km" ? khmer : english };
}
