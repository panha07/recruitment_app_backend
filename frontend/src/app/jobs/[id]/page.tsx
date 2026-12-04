import React, { Suspense } from "react";
import { PublicJobDetailView } from "@/components/PublicJobDetailView";

export default function JobDetailPage() {
  return (
    <Suspense fallback={<div className="pub-loading">Loading job details...</div>}>
      <PublicJobDetailView />
    </Suspense>
  );
}
