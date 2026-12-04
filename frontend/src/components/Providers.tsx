"use client";

import React from "react";
import { AppearanceProvider } from "@/components/AppearanceContext";
import { SessionProvider } from "@/components/SessionContext";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <AppearanceProvider>
      <SessionProvider>{children}</SessionProvider>
    </AppearanceProvider>
  );
}
