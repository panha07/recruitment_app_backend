"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  PublicJobItem,
  PublicJobsFacets,
  fetchCandidateApplications,
  fetchPublicJobs,
} from "@/lib/api";
import { useSession } from "./SessionContext";

export interface PublicJobsFeedFilters {
  province_city?: string;
  district?: string;
  department?: string;
  employment_type?: string;
  exp_band?: string;
  min_salary?: number;
  q?: string;
  sort?: string;
  page?: number;
  page_size?: number;
  include_facets?: boolean;
}

export function usePublicJobsFeed(filters?: PublicJobsFeedFilters) {
  const { user, showToast } = useSession();
  const [jobs, setJobs] = useState<PublicJobItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [facets, setFacets] = useState<PublicJobsFacets | null>(null);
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
  const departmentFilter = filters?.department;
  const empTypeFilter = filters?.employment_type;
  const expBandFilter = filters?.exp_band;
  const minSalaryFilter = filters?.min_salary;
  const qFilter = filters?.q;
  const sortFilter = filters?.sort;
  const pageFilter = filters?.page;
  const pageSizeFilter = filters?.page_size;
  const includeFacets = filters?.include_facets;
  const manualControllerRef = useRef<AbortController | null>(null);

  const buildQuery = useCallback(
    (signal?: AbortSignal) => ({
      province_city: provinceFilter && provinceFilter !== "all" ? provinceFilter : undefined,
      district: districtFilter && districtFilter !== "all" ? districtFilter : undefined,
      department: departmentFilter && departmentFilter !== "all" ? departmentFilter : undefined,
      employment_type: empTypeFilter && empTypeFilter !== "all" ? empTypeFilter : undefined,
      exp_band: expBandFilter && expBandFilter !== "all" ? expBandFilter : undefined,
      min_salary: minSalaryFilter && minSalaryFilter > 0 ? minSalaryFilter : undefined,
      q: qFilter?.trim() || undefined,
      sort: sortFilter || undefined,
      page: pageFilter,
      page_size: pageSizeFilter,
      include_facets: includeFacets,
      signal,
    }),
    [
      departmentFilter,
      districtFilter,
      empTypeFilter,
      expBandFilter,
      includeFacets,
      minSalaryFilter,
      pageFilter,
      pageSizeFilter,
      provinceFilter,
      qFilter,
      sortFilter,
    ]
  );

  const loadJobs = useCallback(async () => {
    manualControllerRef.current?.abort();
    const controller = new AbortController();
    manualControllerRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchPublicJobs(buildQuery(controller.signal));
      if (controller.signal.aborted) return;
      const items = res.items || [];
      setJobs(items);
      setTotalCount(res.total ?? items.length);
      setTotalPages(res.pages ?? 1);
      if (res.facets) setFacets(res.facets);
      setIsLiveApi(true);
    } catch (err) {
      if (controller.signal.aborted) return;
      setJobs([]);
      setTotalCount(0);
      setTotalPages(1);
      setIsLiveApi(false);
      setError(err instanceof Error ? err.message : "Could not load open positions.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [buildQuery]);

  useEffect(() => {
    const controller = new AbortController();
    fetchPublicJobs(buildQuery(controller.signal))
      .then((res) => {
        if (controller.signal.aborted) return;
        const items = res.items || [];
        setJobs(items);
        setTotalCount(res.total ?? items.length);
        setTotalPages(res.pages ?? 1);
        if (res.facets) setFacets(res.facets);
        setError(null);
        setIsLiveApi(true);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setJobs([]);
        setTotalCount(0);
        setTotalPages(1);
        setIsLiveApi(false);
        setError(err instanceof Error ? err.message : "Could not load open positions.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      controller.abort();
      manualControllerRef.current?.abort();
    };
  }, [buildQuery]);

  useEffect(() => {
    if (user?.portal_type !== "candidate") return;
    const controller = new AbortController();
    const currentUserId = user.id;
    fetchCandidateApplications(controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setAppliedForUser({
          userId: currentUserId,
          ids: new Set((res.items || []).map((app) => app.job_id)),
        });
      })
      .catch(() => {
        // Application state is optional on public job listings.
      });
    return () => {
      controller.abort();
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
    totalCount,
    totalPages,
    facets,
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
