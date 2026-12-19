import type { Metadata } from "next";
import { Suspense } from "react";
import { PublicJobDetailView } from "@/components/PublicJobDetailView";

const BACKEND_URL = process.env.BACKEND_URL || "http://127.0.0.1:5000";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  try {
    const res = await fetch(
      `${BACKEND_URL}/api/v1/public/jobs/${encodeURIComponent(id)}`,
      { signal: AbortSignal.timeout(1200), next: { revalidate: 60 } }
    );
    if (res.ok) {
      const job = (await res.json()) as {
        title?: string;
        department?: string;
        province_city?: string;
        location?: string;
      };
      if (job.title) {
        const place = job.province_city || job.location || "Cambodia";
        return {
          title: `${job.title} — First Solutions`,
          description: `Apply for ${job.title}${job.department ? ` (${job.department})` : ""} in ${place} at First Solutions.`,
        };
      }
    }
  } catch {
    // Fallback cleanly if backend is unreachable during static build or transient outages.
  }
  return {
    title: "Open Position — First Solutions",
    description: "Explore curated open roles and apply directly at First Solutions.",
  };
}

export default function JobDetailPage() {
  return (
    <Suspense fallback={<div className="pub-loading">Loading job details...</div>}>
      <PublicJobDetailView />
    </Suspense>
  );
}
