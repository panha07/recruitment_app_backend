import { Suspense } from "react";
import { notFound } from "next/navigation";
import { WorkspaceRouteClient } from "@/components/WorkspaceRouteClient";

const ADMIN_SECTIONS = new Set([
  "dashboard",
  "clients",
  "candidates",
  "jobs",
  "pipeline",
  "finance",
  "settings",
]);

export default async function AdminSectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (!ADMIN_SECTIONS.has(section)) notFound();
  return (
    <Suspense fallback={<div className="pub-loading">Loading agency workspace...</div>}>
      <WorkspaceRouteClient initialSection={section} />
    </Suspense>
  );
}
