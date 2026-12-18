"use client";

import { useSyncExternalStore } from "react";
import { LEGACY_STORAGE_KEYS, STORAGE_KEYS, readMigratedStorageItem, removeLegacyStorageKeys } from "@/lib/localStore";
import { publicKhmer } from "@/lib/publicKhmer";

type PublicLanguage = "en" | "km";
type MessageValues = Record<string, string | number>;

const listeners = new Set<() => void>();
let fallbackLanguage: PublicLanguage = "en";

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEYS.locale || event.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function getLanguage(): PublicLanguage {
  const val = readMigratedStorageItem(STORAGE_KEYS.locale, LEGACY_STORAGE_KEYS.locale);
  return val === "km" ? "km" : fallbackLanguage === "km" ? "km" : "en";
}

function setLanguage(language: PublicLanguage) {
  fallbackLanguage = language;
  try {
    window.localStorage.setItem(STORAGE_KEYS.locale, language);
    removeLegacyStorageKeys(LEGACY_STORAGE_KEYS.locale);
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
