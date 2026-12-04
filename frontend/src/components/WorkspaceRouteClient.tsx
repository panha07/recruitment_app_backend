"use client";

import React from "react";
import { useSearchParams } from "next/navigation";
import { WorkspaceApp } from "@/components/WorkspaceApp";

export function WorkspaceRouteClient() {
  const searchParams = useSearchParams();
  const section = searchParams.get("section") ?? "dashboard";
  return <WorkspaceApp initialSection={section} />;
}
