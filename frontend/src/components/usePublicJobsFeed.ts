"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  DEMO_PUBLIC_JOBS,
  PublicJobItem,
  applyToCandidateJob,
  fetchCandidateApplications,
  fetchPublicJobs,
} from "@/lib/api";
import { useSession } from "./SessionContext";

export function usePublicJobsFeed(filters?: {
  province_city?: string;
  district?: string;
}) {
  const { user, openAuth, showToast } = useSession();
  const [jobs, setJobs] = useState<PublicJobItem[]>(DEMO_PUBLIC_JOBS);
  const [appliedForUser, setAppliedForUser] = useState<{
    userId: number;
    ids: Set<number>;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [isLiveApi, setIsLiveApi] = useState(false);
  const [applyingId, setApplyingId] = useState<number | null>(null);

  const provinceFilter = filters?.province_city;
  const districtFilter = filters?.district;

  const loadJobs = useCallback(async () => {
    await Promise.resolve();
    setLoading(true);
    try {
      const res = await fetchPublicJobs({
        province_city: provinceFilter && provinceFilter !== "all" ? provinceFilter : undefined,
        district: districtFilter && districtFilter !== "all" ? districtFilter : undefined,
      });
      setJobs(res.items || []);
      setIsLiveApi(true);
    } catch {
      setJobs(DEMO_PUBLIC_JOBS);
      setIsLiveApi(false);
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
        setIsLiveApi(true);
      })
      .catch(() => {
        if (!active) return;
        setJobs(DEMO_PUBLIC_JOBS);
        setIsLiveApi(false);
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
        // Ignore if backend is offline or demo mode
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

  const handleApply = useCallback(
    async (job: PublicJobItem) => {
      if (!user) {
        showToast("Create a candidate account or sign in to apply");
        openAuth("register");
        return;
      }
      if (user.portal_type !== "candidate") {
        showToast("Signed in as agency staff · Switch to a candidate account to apply");
        return;
      }
      if (appliedJobIds.has(job.id)) {
        showToast("You have already applied to this position");
        return;
      }
      setApplyingId(job.id);
      try {
        await applyToCandidateJob(job.id);
        setAppliedForUser((prev) => {
          const next = new Set(prev?.userId === user.id ? prev.ids : []);
          next.add(job.id);
          return { userId: user.id, ids: next };
        });
        showToast(`Application submitted for ${job.title}`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Could not submit application");
      } finally {
        setApplyingId(null);
      }
    },
    [appliedJobIds, openAuth, showToast, user]
  );

  return {
    jobs,
    appliedJobIds,
    loading,
    isLiveApi,
    applyingId,
    reload: loadJobs,
    handleApply,
  };
}
