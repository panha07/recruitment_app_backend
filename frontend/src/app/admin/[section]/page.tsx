import { Suspense } from "react";
import { notFound } from "next/navigation";
import { WorkspaceRouteClient } from "@/components/WorkspaceRouteClient";

const ADMIN_SECTIONS = new Set([
  "dashboard",
  "clients",
  "candidates",
  "jobs",
  "pipeline",
  "interviews",
  "finance",
  "blog",
  "settings",
]);

export default function AdminSectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  return (
    <Suspense fallback={<div className="pub-loading">Loading agency workspace...</div>}>
      <AdminSectionContent params={params} />
    </Suspense>
  );
}

async function AdminSectionContent({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!ADMIN_SECTIONS.has(section)) notFound();
  return <WorkspaceRouteClient initialSection={section} />;
}
