"use client";

import React from "react";
import { WorkspaceApp } from "@/components/WorkspaceApp";

export function WorkspaceRouteClient({ initialSection = "dashboard" }: { initialSection?: string }) {
  return <WorkspaceApp initialSection={initialSection} />;
}
