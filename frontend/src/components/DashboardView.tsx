"use client";

import { JobIcon } from "./JobIcon";
import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Building2,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  Circle,
  Clock,
  Plus,
  RefreshCw,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import {
  ClientItem,
  createInterview,
  fetchApplications,
  fetchClients,
  DashboardResponse,
  InterviewCreatePayload,
  KanbanApplication,
  ScheduleEvent,
  TaskItem,
} from "@/lib/api";
import { CompanyContactPreview, DatePeriodFilter, getClientContactKey, getClientContacts } from "./AdminListControls";
import type { DatePeriod } from "@/lib/dateFilter";
import {
  AnimatedNumber,
  AreaSparkChart,
  BandLineChart,
  GaugeChart,
  HBarsChart,
  StackBar,
} from "./Charts";
import { DateTimePicker } from "./DateTimePicker";
import { SearchableSelect } from "./SearchableSelect";
import { DashboardSkeleton } from "./Skeleton";

function toLocalDateTimeValue(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

type MetricTab = "revenue" | "placements" | "guarantees";
type ScheduleTab = "today" | "tomorrow" | "tasks";
export type DashboardPeriod = DatePeriod;

export function DashboardView({
  data,
  loading = false,
  refreshing = false,
  tasks,
  scheduleEvents,
  isLiveConnected,
  periodFilter,
  onPeriodFilterChange,
  recruiterFilter,
  onRecruiterFilterChange,
  onToggleTask,
  onAddTask,
  onScheduleChanged,
  onRefresh,
  onNavigate,
  onOpenAuth,
}: {
  data: DashboardResponse;
  loading?: boolean;
  refreshing?: boolean;
  tasks: TaskItem[];
  scheduleEvents: ScheduleEvent[];
  isLiveConnected: boolean;
  periodFilter: DashboardPeriod;
  onPeriodFilterChange: (val: DashboardPeriod) => void;
  recruiterFilter: string;
  onRecruiterFilterChange: (val: string) => void;
  onToggleTask: (task: TaskItem) => void;
  onAddTask: (title: string, priority: string, due: string) => Promise<void>;
  onScheduleChanged: () => void;
  onRefresh: () => void;
  onNavigate: (section: string) => void;
  onOpenAuth: () => void;
}) {
  const [metricTab, setMetricTab] = useState<MetricTab>("revenue");
  const [rangeMonths, setRangeMonths] = useState<"6" | "7">("7");
  const [schedTab, setSchedTab] = useState<ScheduleTab>("today");
  const [selectedStage, setSelectedStage] = useState<string>("Submitted");
  const [selectedEvent, setSelectedEvent] = useState<ScheduleEvent | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newPriority, setNewPriority] = useState("medium");
  const [newDue, setNewDue] = useState("");
  const [taskError, setTaskError] = useState<string | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [eligibleApplications, setEligibleApplications] = useState<KanbanApplication[]>([]);
  const [clients, setClients] = useState<ClientItem[]>([]);
  const [interviewCompanyId, setInterviewCompanyId] = useState("");
  const [interviewApplicationId, setInterviewApplicationId] = useState("");
  const [interviewContactKey, setInterviewContactKey] = useState("");
  const [interviewAt, setInterviewAt] = useState("");
  const [interviewRound, setInterviewRound] = useState<NonNullable<InterviewCreatePayload["round_name"]>>("hr");
  const [interviewType, setInterviewType] = useState<NonNullable<InterviewCreatePayload["interview_type"]>>("online");
  const [interviewLocation, setInterviewLocation] = useState("");
  const [interviewers, setInterviewers] = useState("");
  const [savingInterview, setSavingInterview] = useState(false);

  const legendRef = useRef<HTMLDivElement | null>(null);
  const [legendPill, setLegendPill] = useState({ left: 0, width: 110, ready: false });

  const schedTabsRef = useRef<HTMLDivElement | null>(null);
  const [schedLine, setSchedLine] = useState({ left: 20, width: 72 });

  useLayoutEffect(() => {
    const syncLegend = () => {
      const el = legendRef.current;
      if (!el) return;
      const active = el.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (active) {
        setLegendPill({ left: active.offsetLeft, width: active.offsetWidth, ready: true });
      }
    };
    syncLegend();
    const el = legendRef.current;
    if (!el) return;
    const ro = new ResizeObserver(syncLegend);
    ro.observe(el);
    document.fonts?.ready.then(syncLegend).catch(() => {});
    return () => ro.disconnect();
  }, [metricTab]);

  useLayoutEffect(() => {
    const syncSched = () => {
      const el = schedTabsRef.current;
      if (!el) return;
      const active = el.querySelector<HTMLElement>('[aria-selected="true"]');
      if (active) {
        setSchedLine({ left: active.offsetLeft, width: active.offsetWidth });
      }
    };
    syncSched();
    const el = schedTabsRef.current;
    if (!el) return;
    const ro = new ResizeObserver(syncSched);
    ro.observe(el);
    document.fonts?.ready.then(syncSched).catch(() => {});
    return () => ro.disconnect();
  }, [schedTab, tasks.length, scheduleEvents.length]);

  const { kpis, funnel, conversion_rates, monthly_revenue } = data;

  const hbarValues = useMemo(
    () => [
      funnel.screening ?? 0,
      funnel.shortlisted ?? 0,
      funnel.submitted ?? 0,
      funnel.interviewing ?? 0,
      funnel.offered ?? 0,
    ],
    [funnel]
  );

  const hbarNames = ["Screening", "Shortlisted", "Submitted", "Interviewing", "Offered"];
  const maxBarIdx = hbarValues.indexOf(Math.max(...hbarValues, 0));

  const pipelineTrend = useMemo(
    () => [
      18,
      24,
      21,
      29,
      34,
      31,
      42,
      Math.max(14, Math.round(kpis.active_applications / 3)),
    ],
    [kpis.active_applications]
  );
  const pipelineWeeks = ["W1", "W2", "W3", "W4", "W5", "W6", "W7", "W8"];

  const bandPoints = useMemo(() => {
    const count = Number(rangeMonths);
    const slice = monthly_revenue.slice(-count);
    return slice.map((item) => {
      const monthLabel = item.month.slice(5);
      const monthMap: Record<string, string> = {
        "01": "Jan",
        "02": "Feb",
        "03": "Mar",
        "04": "Apr",
        "05": "May",
        "06": "Jun",
        "07": "Jul",
        "08": "Aug",
        "09": "Sep",
        "10": "Oct",
        "11": "Nov",
        "12": "Dec",
      };
      const label = monthMap[monthLabel] ?? item.month;
      if (metricTab === "revenue") {
        return { label, a: item.billed, b: item.collected };
      }
      if (metricTab === "placements") {
        return {
          label,
          a: Math.max(3, Math.round(item.billed / 3100)),
          b: Math.max(2, Math.round(item.collected / 3600)),
        };
      }
      return {
        label,
        a: Math.max(2, Math.round((item.billed - item.collected) / 450) + 6),
        b: Math.max(1, Math.round(item.collected / 4200)),
      };
    });
  }, [metricTab, monthly_revenue, rangeMonths]);

  const billedTotal = Math.max(1, kpis.billed_revenue);
  const collectionPct = Math.min(100, (kpis.collected_revenue / billedTotal) * 100);
  const collectionStatus =
    collectionPct >= 82
      ? { word: "Strong", cls: "att__word--good" }
      : collectionPct >= 65
      ? { word: "Healthy", cls: "att__word--warn" }
      : { word: "Watch", cls: "att__word--bad" };

  const funnelStages = [
    {
      label: "Screening",
      count: funnel.screening ?? 0,
      color: "var(--sky)",
      hint: "Avg 2.4 days in screening · Telegram + web intake",
    },
    {
      label: "Shortlisted",
      count: funnel.shortlisted ?? 0,
      color: "var(--leaf)",
      hint: "Ready for client portal shortlists",
    },
    {
      label: "Submitted",
      count: funnel.submitted ?? 0,
      color: "var(--sage)",
      hint: `${conversion_rates.submission_to_interview_pct.toFixed(1)}% advance to interviews`,
    },
    {
      label: "Interview",
      count: funnel.interviewing ?? 0,
      color: "var(--clay)",
      hint: `${conversion_rates.offer_acceptance_pct.toFixed(0)}% offer acceptance once extended`,
    },
  ];
  const maxFunnel = Math.max(1, ...funnelStages.map((s) => s.count));
  const activeStageMeta =
    funnelStages.find((s) => s.label === selectedStage) ?? funnelStages[2];

  const todayEvents = scheduleEvents.filter((e) => e.dayOffset === 0);
  const tomorrowEvents = scheduleEvents.filter((e) => e.dayOffset === 1);
  const activeEvents = schedTab === "today" ? todayEvents : tomorrowEvents;

  const formatMoney = (val: number) =>
    "$" + Math.round(val).toLocaleString("en-US");

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setTaskError(null);
    try {
      await onAddTask(newTitle.trim(), newPriority, newDue);
      setNewTitle("");
      setNewDue("");
      setAddOpen(false);
      setSchedTab("tasks");
    } catch (err) {
      setTaskError(err instanceof Error ? err.message : "Could not add task");
    }
  };

  const openAddTask = () => {
    setTaskError(null);
    setNewDue(toLocalDateTimeValue(new Date(Date.now() + 60 * 60 * 1000)));
    setAddOpen(true);
  };

  const openScheduleInterview = async () => {
    if (!isLiveConnected) {
      onOpenAuth();
      return;
    }
    setScheduleError(null);
    setEligibleApplications([]);
    setClients([]);
    setInterviewCompanyId("");
    setInterviewApplicationId("");
    setInterviewContactKey("");
    setInterviewAt(toLocalDateTimeValue(new Date(Date.now() + 24 * 60 * 60 * 1000)));
    setScheduleOpen(true);
    try {
      const [appRes, clientRes] = await Promise.all([
        fetchApplications(),
        fetchClients().catch(() => ({ items: [] })),
      ]);
      setEligibleApplications(appRes.items.filter((application) => ["submitted", "interviewing"].includes(application.stage)));
      setClients(clientRes.items || []);
    } catch (err) {
      setScheduleError(err instanceof Error ? err.message : "Could not load eligible applications");
    }
  };

  const handleCreateInterview = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!interviewApplicationId || !interviewAt) {
      setScheduleError("Choose an application and date/time.");
      return;
    }
    setSavingInterview(true);
    setScheduleError(null);
    const activeCompany =
      clients.find((c) => String(c.id) === interviewCompanyId) ??
      clients.find(
        (c) =>
          c.id === eligibleApplications.find((a) => String(a.id) === interviewApplicationId)?.client_id
      ) ??
      null;
    const companyContacts = getClientContacts(activeCompany);
    const chosenContact =
      companyContacts.find((c, idx) => getClientContactKey(c, idx) === interviewContactKey) ??
      companyContacts[0] ??
      null;
    try {
      await createInterview({
        application_id: Number(interviewApplicationId),
        scheduled_at: new Date(interviewAt).toISOString(),
        round_name: interviewRound,
        interview_type: interviewType,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        location_or_link: interviewLocation.trim(),
        interviewer_names: interviewers.split(",").map((name) => name.trim()).filter(Boolean),
        ...(chosenContact
          ? {
              client_contact_id: chosenContact.id ?? null,
              contact_name: chosenContact.name,
              contact_phone: chosenContact.phone || "",
              contact_position: chosenContact.title || "",
            }
          : {}),
      });
      setScheduleOpen(false);
      onScheduleChanged();
      setSchedTab("today");
    } catch (err) {
      setScheduleError(err instanceof Error ? err.message : "Could not schedule interview");
    } finally {
      setSavingInterview(false);
    }
  };

  if (loading) {
    return <DashboardSkeleton />;
  }

  return (
    <div className="dash">
      {/* Header Row */}
      <div className="phead">
        <div className="phead__text">
          <h1>Agency overview</h1>
          <p>
            <span className="daysum">
              <span>{kpis.open_vacancies} open vacancies</span>
              <i aria-hidden="true" />
              <button type="button" onClick={() => onNavigate("finance")}>
                {kpis.active_guarantees} active guarantees
              </button>
              <i aria-hidden="true" />
              <button type="button" onClick={() => onNavigate("interviews")}>
                {conversion_rates.submission_to_interview_pct.toFixed(1)}% interview conversion
              </button>
              <i aria-hidden="true" />
              <button
                type="button"
                onClick={isLiveConnected ? onRefresh : onOpenAuth}
                style={{
                  color: isLiveConnected ? "var(--good)" : "var(--accent-text)",
                }}
              >
                {isLiveConnected ? "Live API connected" : "Sign in to sync"}
              </button>
            </span>
          </p>
        </div>

        <div className="phead__actions">
          <DatePeriodFilter
            value={periodFilter}
            onChange={onPeriodFilterChange}
            ariaLabel="Dashboard time period"
          />

          <button
            type="button"
            className="ibtn"
            style={{ background: "var(--card)", boxShadow: "var(--shadow)" }}
            onClick={onRefresh}
            disabled={refreshing}
            title="Refresh dashboard metrics"
            aria-label="Refresh dashboard metrics"
          >
            <RefreshCw size={16} strokeWidth={1.8} className={refreshing ? "animate-spin" : undefined} />
          </button>

          <div className="dash__site">
            <SearchableSelect
              pill
              autoWidth
              ariaLabel="Scope filter"
              searchPlaceholder="Search recruiter or desk..."
              icon={<Building2 size={16} strokeWidth={1.8} />}
              value={recruiterFilter}
              onChange={onRecruiterFilterChange}
              options={[
                { value: "all", label: "All recruiters & clients" },
                { value: "1", label: "My desk · Lead Recruiter" },
                { value: "2", label: "Tech & Engineering Team" },
                { value: "3", label: "Finance & Ops Desk" },
              ]}
            />
          </div>
        </div>
      </div>

      {/* Kindro 3-Column Bento Grid */}
      <div className="dash__grid">
        {/* LEFT COLUMN: 3 Stacked KPI Tiles */}
        <div className="dash__tiles">
          {/* Tile 1: Talent Pool + Semi-circle Acceptance Gauge */}
          <button
            type="button"
            className="kpi kpi--tile"
            data-lift="true"
            style={{ textAlign: "left" }}
            onClick={() => onNavigate("candidates")}
          >
            <div className="kpi__top">
              <h2 className="card__title">Talent pool</h2>
              <span className="ibtn ibtn--line" aria-hidden="true">
                <Users size={16} strokeWidth={1.8} />
              </span>
            </div>
            <div className="kpi__body">
              <div>
                <span className="kpi__label">Active candidates</span>
                <AnimatedNumber
                  value={kpis.total_candidates}
                  className="kpi__value kpi__value--big"
                />
                <span className="delta-badge" style={{ marginTop: 4 }}>
                  {kpis.active_clients} hiring clients
                </span>
              </div>
              <GaugeChart
                value={conversion_rates.offer_acceptance_pct / 100}
                label={`${conversion_rates.offer_acceptance_pct}% offer acceptance rate`}
                color="var(--sky)"
              >
                <span className="gauge__delta">
                  {conversion_rates.offer_acceptance_pct.toFixed(0)}%
                  <TrendingUp
                    size={13}
                    strokeWidth={2.4}
                    style={{ color: "var(--good)" }}
                  />
                </span>
              </GaugeChart>
            </div>
          </button>

          {/* Tile 2: Open Vacancies + Stage Histogram HBars */}
          <button
            type="button"
            className="kpi kpi--tile"
            data-lift="true"
            style={{ textAlign: "left" }}
            onClick={() => onNavigate("jobs")}
          >
            <div className="kpi__top">
              <h2 className="card__title">Open roles</h2>
              <span className="ibtn ibtn--line" aria-hidden="true">
                <JobIcon size={16} />
              </span>
            </div>
            <div className="kpi__body">
              <div>
                <span className="kpi__label">Published vacancies</span>
                <AnimatedNumber
                  value={kpis.open_vacancies}
                  className="kpi__value kpi__value--big"
                />
                <small className="muted">
                  AI JD & structured locations
                </small>
              </div>
              <HBarsChart
                values={hbarValues}
                hi={maxBarIdx}
                names={hbarNames}
                label="Candidate counts across screening, shortlist, submitted, interview, and offer stages"
              />
            </div>
          </button>

          {/* Tile 3: Active Pipeline + Interactive Area Sparkline */}
          <div className="kpi kpi--tile" data-lift="true">
            <div className="kpi__top">
              <h2 className="card__title">In pipeline</h2>
              <button
                type="button"
                className="ibtn ibtn--line"
                aria-label="Open candidates"
                onClick={() => onNavigate("candidates")}
              >
                <ArrowUpRight size={16} strokeWidth={1.8} />
              </button>
            </div>
            <div className="kpi__body kpi__body--area">
              <div>
                <span className="kpi__label">Active applications</span>
                <AnimatedNumber
                  value={kpis.active_applications}
                  className="kpi__value kpi__value--big"
                />
                <small className="muted">
                  {kpis.successful_placements} placed total
                </small>
              </div>
              <AreaSparkChart
                values={pipelineTrend}
                labels={pipelineWeeks}
                label="Weekly candidate submissions across the last 8 weeks"
                unit={(v) => `${v} apps`}
                tagAt={pipelineTrend.length - 2}
              />
            </div>
          </div>
        </div>

        {/* CENTER COLUMN: Live Funnel Card + BandLine Interactive Revenue Chart */}
        <div className="dash__mid">
          {/* Center Top Card: Live Agency Pulse + Placement Floor */}
          <section className="card hero-panel" aria-label="Placement pipeline pulse">
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
              }}
            >
              <div className="live">
                <span className="live__dot" aria-hidden="true" />
                <span className="live__text">
                  <b>{kpis.active_applications} candidates moving</b>
                  <small>Next interview 09:30 · Technical Panel</small>
                </span>
              </div>

              <div className="faces" aria-hidden="true">
                {["SC", "DS", "VK", "NL"].map((init, i) => (
                  <span
                    key={init}
                    className="av av--sm"
                    style={{ background: `var(--av-${i})` }}
                  >
                    {init}
                  </span>
                ))}
              </div>
            </div>

            <div className="floor">
              <div className="floor__big">
                <span className="kpi__label">Successful placements</span>
                <AnimatedNumber
                  value={kpis.successful_placements}
                  className="kpi__value--big"
                />
                <small className="muted">
                  {kpis.active_guarantees} active guarantees tracked
                </small>
              </div>

              <div className="floor__rows">
                {funnelStages.map((stage) => (
                  <button
                    key={stage.label}
                    type="button"
                    className={`floor__row${selectedStage === stage.label ? " is-active" : ""}`}
                    onClick={() => setSelectedStage(stage.label)}
                  >
                    <span>{stage.label}</span>
                    <span className="meter">
                      <i
                        style={{
                          width: `${Math.max(10, (stage.count / maxFunnel) * 100)}%`,
                          background: stage.color,
                        }}
                      />
                    </span>
                    <b>{stage.count}</b>
                  </button>
                ))}
              </div>
            </div>

            <div className="hero-foot">
              <span>
                <b>{activeStageMeta.label}:</b> {activeStageMeta.hint}
              </span>
              <button
                type="button"
                className="btn btn--sm"
                onClick={() => onNavigate("candidates")}
              >
                View candidates <ArrowUpRight size={14} strokeWidth={1.8} />
              </button>
            </div>
          </section>

          {/* Center Bottom Card: Interactive Revenue & Velocity Band Chart */}
          <section className="card hc" aria-labelledby="hc-title">
            <div className="card__head">
              <div>
                <h2 className="card__title" id="hc-title">
                  Revenue & placement velocity
                </h2>
                <div
                  className="hc__legend"
                  ref={legendRef}
                  role="group"
                  aria-label="Metric toggle"
                >
                  <span
                    className="hc__pill"
                    style={{
                      width: legendPill.width,
                      transform: `translateX(${legendPill.left}px)`,
                      opacity: legendPill.ready ? 1 : 0,
                    }}
                  />
                  <button
                    type="button"
                    aria-pressed={metricTab === "revenue"}
                    onClick={() => setMetricTab("revenue")}
                  >
                    <i style={{ background: "var(--sky-ink)" }} />
                    Billed vs Collected
                  </button>
                  <button
                    type="button"
                    aria-pressed={metricTab === "placements"}
                    onClick={() => setMetricTab("placements")}
                  >
                    <i style={{ background: "var(--leaf-ink)" }} />
                    Placements
                  </button>
                  <button
                    type="button"
                    aria-pressed={metricTab === "guarantees"}
                    onClick={() => setMetricTab("guarantees")}
                  >
                    <i style={{ background: "var(--clay-ink)" }} />
                    Outstanding Gap
                  </button>
                </div>
              </div>

              <div className="hc__range">
                <SearchableSelect
                  pill
                  autoWidth
                  ariaLabel="Date range"
                  searchPlaceholder="Search range..."
                  value={rangeMonths}
                  onChange={(v) => setRangeMonths(v as "6" | "7")}
                  options={[
                    { value: "7", label: "Last 7 months" },
                    { value: "6", label: "Last 6 months" },
                  ]}
                />
              </div>
            </div>

            <BandLineChart
              points={bandPoints}
              label="Monthly recruitment revenue and placement velocity scrubber"
              unit={
                metricTab === "revenue"
                  ? (v) => formatMoney(v)
                  : (v) => `${Math.round(v)} roles`
              }
              seriesLabels={
                metricTab === "revenue"
                  ? ["Billed", "Paid"]
                  : metricTab === "placements"
                  ? ["Placed", "Target"]
                  : ["Open", "Cleared"]
              }
            />
          </section>
        </div>

        {/* RIGHT COLUMN: Collection Breakdown + Schedule & Tasks */}
        <div className="dash__right">
          {/* Right Top: Financial Collection Breakdown */}
          <section className="card att" aria-labelledby="att-title">
            <div className="card__head">
              <h2 className="card__title" id="att-title">
                Collection rate
              </h2>
              <button
                type="button"
                className="ibtn ibtn--line"
                aria-label="Open Finance & Invoices"
                onClick={() => onNavigate("finance")}
              >
                <ArrowUpRight size={16} strokeWidth={1.8} />
              </button>
            </div>

            <div className="att__rate">
              <span className="kpi__value--lg">
                <AnimatedNumber
                  value={collectionPct}
                  format={(v) => `${v.toFixed(1)}%`}
                />
              </span>
              <span className={`att__word ${collectionStatus.cls}`}>
                {collectionStatus.word}
              </span>
            </div>

            <div className="att__parts">
              <div
                className="att__part"
                style={{ flexGrow: Math.max(0.3, kpis.collected_revenue / billedTotal) }}
              >
                <small>Collected:</small>
                <b>{formatMoney(kpis.collected_revenue)}</b>
                <StackBar
                  label="Collected revenue"
                  parts={[{ label: "Collected", value: kpis.collected_revenue, hatch: true }]}
                />
              </div>

              <div
                className="att__part"
                style={{
                  flexGrow: Math.max(0.22, kpis.outstanding_payments / billedTotal),
                }}
              >
                <small>Outstanding:</small>
                <b>{formatMoney(kpis.outstanding_payments)}</b>
                <StackBar
                  label="Outstanding invoices"
                  parts={[
                    {
                      label: "Outstanding",
                      value: kpis.outstanding_payments,
                      color: "var(--sky)",
                    },
                  ]}
                />
              </div>

              <div
                className="att__part"
                style={{
                  flexGrow: Math.max(0.22, kpis.total_commissions / billedTotal),
                }}
              >
                <small>Commissions:</small>
                <b>{formatMoney(kpis.total_commissions)}</b>
                <StackBar
                  label="Staff commissions"
                  parts={[
                    {
                      label: "Commissions",
                      value: kpis.total_commissions,
                      color: "var(--leaf)",
                    },
                  ]}
                />
              </div>
            </div>
          </section>

          {/* Right Bottom: Interviews & Agency Tasks Timeline */}
          <section className="card sched" aria-labelledby="sch-title">
            <div className="card__head">
              <h2 className="card__title" id="sch-title">
                Schedule & tasks
              </h2>
              <div className="card__actions">
                <button
                  type="button"
                  className="ibtn ibtn--line"
                  title="Open interview calendar"
                  aria-label="Open interview calendar"
                  onClick={() => onNavigate("interviews")}
                >
                  <Calendar size={16} strokeWidth={1.8} />
                </button>
                <button
                  type="button"
                  className="ibtn ibtn--line"
                  title="Schedule an interview"
                  aria-label="Schedule an interview"
                  onClick={() => void openScheduleInterview()}
                >
                  <CalendarPlus size={16} strokeWidth={1.8} />
                </button>
                <button
                  type="button"
                  className="ibtn ibtn--line"
                  title="Add agency task"
                  aria-label="Add agency task"
                  onClick={openAddTask}
                >
                  <Plus size={16} strokeWidth={1.8} />
                </button>
              </div>
            </div>

            <div
              className="sched__days"
              ref={schedTabsRef}
              role="tablist"
              aria-label="Schedule view"
            >
              <button
                type="button"
                role="tab"
                aria-selected={schedTab === "today"}
                onClick={() => setSchedTab("today")}
              >
                Today <span className="sched__n">{todayEvents.length}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={schedTab === "tomorrow"}
                onClick={() => setSchedTab("tomorrow")}
              >
                Tomorrow <span className="sched__n">{tomorrowEvents.length}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={schedTab === "tasks"}
                onClick={() => setSchedTab("tasks")}
              >
                Tasks <span className="sched__n">{tasks.length}</span>
              </button>
              <span
                className="sched__line"
                style={{
                  width: schedLine.width,
                  transform: `translateX(${schedLine.left}px)`,
                }}
              />
            </div>

            <div className="sched__list">
              {schedTab === "tasks" ? (
                <div style={{ display: "grid", gap: 8 }}>
                  {tasks.length === 0 && <div className="muted" style={{ padding: 16, textAlign: "center" }}>No tasks yet. Add a task to get started.</div>}
                  {tasks.map((task) => {
                    const done = task.status === "completed" || task.status === "done";
                    const dueLabel = task.due_at
                      ? `Due ${new Date(task.due_at).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}`
                      : task.due_date || "No due date";
                    return (
                      <button
                        key={task.id}
                        type="button"
                        className="sched__card"
                        style={{ minHeight: "auto", gap: 6 }}
                        disabled={isLiveConnected && done}
                        onClick={() => onToggleTask(task)}
                      >
                        <div className="cell" style={{ justifyContent: "space-between", width: "100%" }}>
                          <span className="cell" style={{ minWidth: 0 }}>
                            {done ? (
                              <CheckCircle2
                                size={18}
                                strokeWidth={2}
                                style={{ color: "var(--good)", flex: "none" }}
                              />
                            ) : (
                              <Circle
                                size={18}
                                strokeWidth={1.8}
                                style={{ color: "var(--muted)", flex: "none" }}
                              />
                            )}
                            <span className="cell__text">
                              <b
                                style={{
                                  textDecoration: done ? "line-through" : "none",
                                  opacity: done ? 0.6 : 1,
                                }}
                              >
                                {task.title}
                              </b>
                              <small>{dueLabel}</small>
                            </span>
                          </span>
                          <span
                            className={`pill pill--plain ${
                              task.priority === "high"
                                ? "pill--warn"
                                : done
                                ? "pill--good"
                                : ""
                            }`}
                          >
                            {done ? "Done" : task.priority}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                activeEvents.length === 0 ? (
                  <div className="muted" style={{ padding: 20, textAlign: "center" }}>
                    No interviews scheduled {schedTab === "today" ? "today" : "tomorrow"}.
                  </div>
                ) : activeEvents.map((ev, idx) => (
                  <div
                    key={ev.id}
                    className={`sched__row${idx === 0 && schedTab === "today" ? " is-next" : ""}`}
                  >
                    <div className="sched__time">
                      <span className="sched__chip">{ev.time}</span>
                      {idx < activeEvents.length - 1 && (
                        <span className="sched__rail" aria-hidden="true">
                          <i>{ev.participants}</i>
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      className="sched__card"
                      onClick={() => setSelectedEvent(ev)}
                    >
                      <span className="cell">
                        <span
                          className="av av--sm"
                          style={{ background: `var(--av-${ev.avatarTone})` }}
                        >
                          {ev.initials}
                        </span>
                        <span className="cell__text">
                          <b>{ev.candidate}</b>
                          <small>{ev.title}</small>
                        </span>
                      </span>
                      <span className="sched__foot">
                        <small>{ev.client}</small>
                        <small>{ev.kind}</small>
                      </span>
                    </button>

                    <button
                      type="button"
                      className="sched__card"
                      onClick={() => setSelectedEvent(ev)}
                    >
                      <span className="cell__text">
                        <b>{ev.stage}</b>
                        <small>
                          {ev.time} – {ev.end}
                        </small>
                      </span>
                      <span className="sched__foot">
                        <Clock size={13} strokeWidth={1.8} />
                        <small>{ev.participants} participants</small>
                      </span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Interview / Briefing Detail Modal */}
      {selectedEvent && (
        <div className="layer" role="dialog" aria-modal="true" aria-label={selectedEvent.title}>
          <div className="scrim" onClick={() => setSelectedEvent(null)} />
          <div className="modal-wrap">
            <div className="modal">
              <div className="modal__head">
                <div>
                  <h2>{selectedEvent.title}</h2>
                  <p>
                    {selectedEvent.time} – {selectedEvent.end} · {selectedEvent.client}
                  </p>
                </div>
                <button
                  type="button"
                  className="ibtn ibtn--line"
                  onClick={() => setSelectedEvent(null)}
                  aria-label="Close event details"
                >
                  <X size={16} strokeWidth={1.8} />
                </button>
              </div>
              <div className="modal__body">
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <span className="pill pill--accent">{selectedEvent.kind}</span>
                  <span className="pill">{selectedEvent.stage}</span>
                </div>
                <p style={{ color: "var(--ink-2)" }}>{selectedEvent.note}</p>
                <div
                  className="cell"
                  style={{
                    background: "var(--well)",
                    padding: 12,
                    borderRadius: 14,
                  }}
                >
                  <span
                    className="av"
                    style={{ background: `var(--av-${selectedEvent.avatarTone})` }}
                  >
                    {selectedEvent.initials}
                  </span>
                  <span className="cell__text">
                    <b>{selectedEvent.candidate}</b>
                    <small>
                      Client: {selectedEvent.client} · {selectedEvent.participants} panel members
                    </small>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Add Task Modal */}
      {addOpen && (
        <div className="layer" role="dialog" aria-modal="true" aria-label="Add agency task">
          <div className="scrim" onClick={() => setAddOpen(false)} />
          <div className="modal-wrap">
            <div className="modal">
              <div className="modal__head">
                <div>
                  <h2>Add task to schedule</h2>
                  <p>Track recruiter follow-ups, CV reviews, or guarantee checks.</p>
                </div>
                <button
                  type="button"
                  className="ibtn ibtn--line"
                  onClick={() => { setAddOpen(false); setTaskError(null); }}
                  aria-label="Close add task dialog"
                >
                  <X size={16} strokeWidth={1.8} />
                </button>
              </div>
              <form className="modal__body" onSubmit={handleCreateTask}>
                <label style={{ display: "grid", gap: 6, fontSize: "var(--fs-sm)", fontWeight: 600 }}>
                  <span>Task title</span>
                  <input
                    autoFocus
                    required
                    className="input"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g. Send shortlisted CVs to Wing Digital"
                  />
                </label>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <div style={{ display: "grid", gap: 6, fontSize: "var(--fs-sm)", fontWeight: 600 }}>
                    <span>Priority</span>
                    <SearchableSelect
                      ariaLabel="Task priority"
                      searchPlaceholder="Search priority..."
                      value={newPriority}
                      onChange={setNewPriority}
                      options={[
                        { value: "high", label: "High", badge: "Urgent" },
                        { value: "medium", label: "Medium" },
                        { value: "low", label: "Low" },
                      ]}
                    />
                  </div>
                  <div className="field">
                    <span>Due date and time</span>
                    <DateTimePicker
                      ariaLabel="Select due date and time"
                      placeholder="Optional due date..."
                      value={newDue}
                      onChange={setNewDue}
                    />
                  </div>
                </div>

                {taskError && <div role="alert" style={{ color: "var(--bad)", background: "var(--bad-soft)", borderRadius: 12, padding: "10px 12px", fontSize: "var(--fs-sm)" }}>{taskError}</div>}

                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
                  <button type="button" className="btn" onClick={() => { setAddOpen(false); setTaskError(null); }}>
                    Cancel
                  </button>
                  <button type="submit" className="btn btn--primary">
                    <Plus size={16} strokeWidth={1.8} /> Add task
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {scheduleOpen && (
        <div className="layer" role="dialog" aria-modal="true" aria-label="Schedule an interview">
          <div className="scrim" onClick={() => setScheduleOpen(false)} />
          <div className="modal-wrap">
            <div className="modal">
              <div className="modal__head">
                <div><h2>Schedule interview</h2><p>Choose a submitted application and set an interview time.</p></div>
                <button type="button" className="ibtn ibtn--line" onClick={() => setScheduleOpen(false)} aria-label="Close schedule interview dialog"><X size={16} /></button>
              </div>
              <form className="modal__body" onSubmit={handleCreateInterview}>
                <div className="field">
                  <span>Company</span>
                  <SearchableSelect
                    ariaLabel="Select company for interview"
                    placeholder="All companies"
                    searchPlaceholder="Search company or contact..."
                    value={interviewCompanyId || "all"}
                    onChange={(val) => {
                      const nextCompanyId = val === "all" ? "" : val;
                      setInterviewCompanyId(nextCompanyId);
                      const nextContacts = getClientContacts(
                        nextCompanyId ? clients.find((c) => String(c.id) === nextCompanyId) : undefined
                      );
                      setInterviewContactKey(nextContacts[0] ? getClientContactKey(nextContacts[0], 0) : "");
                      const currentApp = eligibleApplications.find((a) => String(a.id) === interviewApplicationId);
                      if (nextCompanyId && String(currentApp?.client_id ?? "") !== nextCompanyId) {
                        const firstMatch = eligibleApplications.find((a) => String(a.client_id ?? "") === nextCompanyId);
                        setInterviewApplicationId(firstMatch ? String(firstMatch.id) : "");
                      }
                    }}
                    options={[
                      { value: "all", label: "All companies" },
                      ...clients.map((client) => ({
                        value: String(client.id),
                        label: client.name,
                        sub: [client.industry, `${getClientContacts(client).length} contact${getClientContacts(client).length === 1 ? "" : "s"}`].filter(Boolean).join(" · "),
                      })),
                    ]}
                  />
                </div>
                <div className="field">
                  <span>Application *</span>
                  <SearchableSelect
                    ariaLabel="Select an application for interview"
                    placeholder="Select an application..."
                    searchPlaceholder="Search candidates or jobs..."
                    value={interviewApplicationId}
                    onChange={(nextAppId) => {
                      setInterviewApplicationId(nextAppId);
                      const app = eligibleApplications.find((a) => String(a.id) === nextAppId);
                      if (app?.client_id) {
                        setInterviewCompanyId(String(app.client_id));
                        const nextContacts = getClientContacts(clients.find((c) => c.id === app.client_id));
                        setInterviewContactKey(nextContacts[0] ? getClientContactKey(nextContacts[0], 0) : "");
                      }
                    }}
                    options={(interviewCompanyId
                      ? eligibleApplications.filter((a) => String(a.client_id ?? "") === interviewCompanyId)
                      : eligibleApplications
                    ).map((application) => ({
                      value: String(application.id),
                      label: application.candidate_name || `Candidate #${application.candidate_id}`,
                      sub: `${application.job_title || `Job #${application.job_id}`}${application.client_name ? ` · ${application.client_name}` : ""} · ${application.stage}`,
                    }))}
                  />
                  {eligibleApplications.length === 0 && <small className="muted">Only applications in Submitted or Interviewing can be scheduled.</small>}
                </div>
                {(() => {
                  const activeCompany =
                    clients.find((c) => String(c.id) === interviewCompanyId) ??
                    clients.find(
                      (c) =>
                        c.id ===
                        eligibleApplications.find((a) => String(a.id) === interviewApplicationId)?.client_id
                    ) ??
                    null;
                  const companyContacts = getClientContacts(activeCompany);
                  const chosenContact =
                    companyContacts.find((c, idx) => getClientContactKey(c, idx) === interviewContactKey) ??
                    companyContacts[0] ??
                    null;
                  return (
                    <>
                      {companyContacts.length > 1 && (
                        <div className="field">
                          <span>Contact Person for Candidate *</span>
                          <SearchableSelect
                            ariaLabel="Select one company contact for candidate"
                            placeholder="Select contact person..."
                            searchPlaceholder="Search name or position..."
                            value={
                              chosenContact
                                ? getClientContactKey(chosenContact, companyContacts.indexOf(chosenContact))
                                : ""
                            }
                            onChange={setInterviewContactKey}
                            options={companyContacts.map((contact, idx) => ({
                              value: getClientContactKey(contact, idx),
                              label: contact.name,
                              sub: [contact.title, contact.phone].filter(Boolean).join(" · ") || undefined,
                              badge: contact.is_primary ? "Primary" : undefined,
                            }))}
                          />
                        </div>
                      )}
                      <CompanyContactPreview
                        client={activeCompany}
                        contact={chosenContact}
                        onUseAddress={(address) => {
                          setInterviewType("onsite");
                          setInterviewLocation(address);
                        }}
                      />
                    </>
                  );
                })()}
                <div className="field">
                  <span>Date and time *</span>
                  <DateTimePicker
                    required
                    ariaLabel="Select interview date and time"
                    value={interviewAt}
                    onChange={setInterviewAt}
                  />
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <div className="field"><span>Round</span><SearchableSelect ariaLabel="Interview round" value={interviewRound} onChange={(value) => setInterviewRound(value as NonNullable<InterviewCreatePayload["round_name"]>)} options={[{ value: "hr", label: "HR" }, { value: "technical", label: "Technical" }, { value: "management", label: "Management" }, { value: "final", label: "Final" }]} /></div>
                  <div className="field"><span>Interview type</span><SearchableSelect ariaLabel="Interview type" value={interviewType} onChange={(value) => setInterviewType(value as NonNullable<InterviewCreatePayload["interview_type"]>)} options={[{ value: "online", label: "Online" }, { value: "phone", label: "Phone" }, { value: "onsite", label: "On-site" }]} /></div>
                </div>
                <label className="field"><span>Meeting link or location</span><input className="input" value={interviewLocation} onChange={(event) => setInterviewLocation(event.target.value)} placeholder="Video link or office address" /></label>
                <label className="field"><span>Interviewers</span><input className="input" value={interviewers} onChange={(event) => setInterviewers(event.target.value)} placeholder="Comma-separated names" /></label>
                {scheduleError && <div role="alert" style={{ color: "var(--bad)", background: "var(--bad-soft)", borderRadius: 12, padding: "10px 12px", fontSize: "var(--fs-sm)" }}>{scheduleError}</div>}
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                  <button type="button" className="btn" onClick={() => setScheduleOpen(false)}>Cancel</button>
                  <button type="submit" className="btn btn--primary" disabled={savingInterview || eligibleApplications.length === 0}><CalendarPlus size={16} /> {savingInterview ? "Scheduling..." : "Schedule interview"}</button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
