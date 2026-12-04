import React, { Suspense } from "react";
import { PublicJobsView } from "@/components/PublicJobsView";

export default function JobsPage() {
  return (
    <Suspense fallback={<div className="pub-loading">Loading open jobs...</div>}>
      <PublicJobsView />
    </Suspense>
  );
}
