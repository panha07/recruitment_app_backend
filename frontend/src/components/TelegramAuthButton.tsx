"use client";

import React, { useEffect, useRef, useState } from "react";
import { fetchTelegramAuthConfig, TelegramAuthPayload } from "@/lib/api";

declare global {
  interface Window {
    onTelegramAuth?: (payload: TelegramAuthPayload) => void;
  }
}

export function TelegramAuthButton({
  onAuth,
  onError,
}: {
  onAuth: (payload: TelegramAuthPayload) => void;
  onError: (message: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onAuthRef = useRef(onAuth);
  const onErrorRef = useRef(onError);
  const [botUsername, setBotUsername] = useState(
    process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, "") || ""
  );
  const [configLoading, setConfigLoading] = useState(!botUsername);

  useEffect(() => {
    onAuthRef.current = onAuth;
    onErrorRef.current = onError;
  }, [onAuth, onError]);

  useEffect(() => {
    if (botUsername) return;
    let active = true;
    fetchTelegramAuthConfig()
      .then((config) => {
        if (active && config.bot_username) setBotUsername(config.bot_username.replace(/^@/, ""));
      })
      .catch(() => {
        if (active) onErrorRef.current("Telegram sign-in configuration could not be loaded.");
      })
      .finally(() => {
        if (active) setConfigLoading(false);
      });
    return () => {
      active = false;
    };
  }, [botUsername]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !botUsername) return;

    const callback = (payload: TelegramAuthPayload) => onAuthRef.current(payload);
    window.onTelegramAuth = callback;
    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.async = true;
    script.setAttribute("data-telegram-login", botUsername);
    script.setAttribute("data-size", "large");
    script.setAttribute("data-radius", "10");
    script.setAttribute("data-userpic", "false");
    script.setAttribute("data-request-access", "write");
    script.setAttribute("data-onauth", "onTelegramAuth(user)");
    script.onerror = () => onErrorRef.current("Telegram sign-in could not load. Check your connection and try again.");
    container.appendChild(script);

    return () => {
      script.onerror = null;
      script.remove();
      if (window.onTelegramAuth === callback) delete window.onTelegramAuth;
    };
  }, [botUsername]);

  if (!botUsername) {
    return (
      <p className="muted" style={{ margin: 0, textAlign: "center", fontSize: "var(--fs-xs)" }}>
        {configLoading ? "Loading Telegram sign-in..." : "Telegram sign-in is not configured."}
      </p>
    );
  }

  return <div ref={containerRef} style={{ minHeight: 44, display: "grid", placeItems: "center" }} />;
}
