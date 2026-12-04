import React, { Suspense } from "react";
import { WorkspaceRouteClient } from "@/components/WorkspaceRouteClient";

export default function WorkspacePage() {
  return (
    <Suspense fallback={<div className="pub-loading">Loading agency workspace...</div>}>
      <WorkspaceRouteClient />
    </Suspense>
  );
}
