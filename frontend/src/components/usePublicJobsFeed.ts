"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  PublicJobItem,
  fetchCandidateApplications,
  fetchPublicJobs,
} from "@/lib/api";
import { useSession } from "./SessionContext";

export function usePublicJobsFeed(filters?: {
  province_city?: string;
  district?: string;
}) {
  const { user, showToast } = useSession();
  const [jobs, setJobs] = useState<PublicJobItem[]>([]);
  const [appliedForUser, setAppliedForUser] = useState<{
    userId: number;
    ids: Set<number>;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isLiveApi, setIsLiveApi] = useState(false);
  const [applyTarget, setApplyTarget] = useState<PublicJobItem | null>(null);

  const provinceFilter = filters?.province_city;
  const districtFilter = filters?.district;

  const loadJobs = useCallback(async () => {
    await Promise.resolve();
    setLoading(true);
    setError(null);
    try {
      const res = await fetchPublicJobs({
        province_city: provinceFilter && provinceFilter !== "all" ? provinceFilter : undefined,
        district: districtFilter && districtFilter !== "all" ? districtFilter : undefined,
      });
      setJobs(res.items || []);
      setIsLiveApi(true);
    } catch (err) {
      setJobs([]);
      setIsLiveApi(false);
      setError(err instanceof Error ? err.message : "Could not load open positions.");
    } finally {
      setLoading(false);
    }
  }, [provinceFilter, districtFilter]);

  useEffect(() => {
    let active = true;
    fetchPublicJobs({
      province_city: provinceFilter && provinceFilter !== "all" ? provinceFilter : undefined,
      district: districtFilter && districtFilter !== "all" ? districtFilter : undefined,
    })
      .then((res) => {
        if (!active) return;
        setJobs(res.items || []);
        setError(null);
        setIsLiveApi(true);
      })
      .catch((err) => {
        if (!active) return;
        setJobs([]);
        setIsLiveApi(false);
        setError(err instanceof Error ? err.message : "Could not load open positions.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [provinceFilter, districtFilter]);

  useEffect(() => {
    let active = true;
    if (user?.portal_type !== "candidate") return;
    const currentUserId = user.id;
    fetchCandidateApplications()
      .then((res) => {
        if (!active) return;
        setAppliedForUser({
          userId: currentUserId,
          ids: new Set((res.items || []).map((app) => app.job_id)),
        });
      })
      .catch(() => {
        // Application state is optional on public job listings.
      });
    return () => {
      active = false;
    };
  }, [user]);

  const appliedJobIds = useMemo(() => {
    if (user?.portal_type !== "candidate") return new Set<number>();
    if (appliedForUser?.userId !== user.id) return new Set<number>();
    return appliedForUser.ids;
  }, [appliedForUser, user]);

  const markJobApplied = useCallback(
    (jobId: number, appliedUserId?: number) => {
      const targetUserId = appliedUserId ?? user?.id;
      if (!targetUserId) return;
      setAppliedForUser((prev) => {
        const next = new Set(prev?.userId === targetUserId ? prev.ids : []);
        next.add(jobId);
        return { userId: targetUserId, ids: next };
      });
    },
    [user]
  );

  const handleApply = useCallback(
    (job: PublicJobItem) => {
      if (user && user.portal_type !== "candidate") {
        showToast("Signed in as agency staff · Switch to a candidate account to apply");
        return;
      }
      if (appliedJobIds.has(job.id)) {
        showToast("You have already applied to this position");
        return;
      }
      setApplyTarget(job);
    },
    [appliedJobIds, showToast, user]
  );

  return {
    jobs,
    appliedJobIds,
    loading,
    error,
    isLiveApi,
    applyingId: null as number | null,
    applyTarget,
    closeApplyModal: () => setApplyTarget(null),
    markJobApplied,
    reload: loadJobs,
    handleApply,
  };
}
