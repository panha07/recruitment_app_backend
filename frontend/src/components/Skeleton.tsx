"use client";

import React from "react";

export function Skeleton({
  className = "",
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-xl ${className}`}
      style={{ background: "var(--well)", ...style }}
    />
  );
}

export function PublicJobCardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="card pub-job"
      style={{ display: "grid", gap: 14, pointerEvents: "none" }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Skeleton style={{ width: 40, height: 40, borderRadius: 12 }} />
          <Skeleton style={{ width: 92, height: 22, borderRadius: 999 }} />
        </div>
        <Skeleton style={{ width: 78, height: 22, borderRadius: 999 }} />
      </div>
      <div style={{ display: "grid", gap: 8 }}>
        <Skeleton style={{ width: "74%", height: 22 }} />
        <Skeleton style={{ width: "48%", height: 15 }} />
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <Skeleton style={{ width: 72, height: 24, borderRadius: 999 }} />
        <Skeleton style={{ width: 88, height: 24, borderRadius: 999 }} />
        <Skeleton style={{ width: 64, height: 24, borderRadius: 999 }} />
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, paddingTop: 4 }}>
        <Skeleton style={{ width: 130, height: 16 }} />
        <Skeleton style={{ width: 96, height: 34, borderRadius: 999 }} />
      </div>
    </div>
  );
}

export function PublicJobListSkeleton({
  count = 4,
  layoutMode = "list",
}: {
  count?: number;
  layoutMode?: "list" | "grid";
}) {
  return (
    <div
      className={layoutMode === "grid" ? "career-featured" : "pub-board__list"}
      role="status"
      aria-label="Loading open positions"
    >
      {Array.from({ length: count }, (_, idx) => (
        <PublicJobCardSkeleton key={idx} />
      ))}
    </div>
  );
}

export function JobDetailSkeleton() {
  return (
    <div className="pub-wrap" role="status" aria-label="Loading role details">
      <Skeleton style={{ width: 220, height: 20, borderRadius: 999 }} />
      <section className="card" style={{ display: "grid", gap: 18, padding: 24 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <Skeleton style={{ width: 48, height: 48, borderRadius: 14 }} />
          <div style={{ display: "grid", gap: 8, flex: 1 }}>
            <Skeleton style={{ width: "55%", height: 28 }} />
            <Skeleton style={{ width: "35%", height: 16 }} />
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Skeleton style={{ width: 110, height: 26, borderRadius: 999 }} />
          <Skeleton style={{ width: 130, height: 26, borderRadius: 999 }} />
          <Skeleton style={{ width: 95, height: 26, borderRadius: 999 }} />
        </div>
        <div style={{ display: "grid", gap: 10, paddingTop: 8 }}>
          <Skeleton style={{ width: "100%", height: 16 }} />
          <Skeleton style={{ width: "92%", height: 16 }} />
          <Skeleton style={{ width: "84%", height: 16 }} />
          <Skeleton style={{ width: "68%", height: 16 }} />
        </div>
      </section>
    </div>
  );
}

export function TableSkeleton({
  rows = 5,
  columns = 5,
  label = "Loading records",
}: {
  rows?: number;
  columns?: number;
  label?: string;
}) {
  return (
    <div
      className="card"
      role="status"
      aria-label={label}
      style={{ padding: 18, display: "grid", gap: 12 }}
    >
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: 12, paddingBottom: 8, borderBottom: "1px solid var(--line)" }}>
        {Array.from({ length: columns }, (_, c) => (
          <Skeleton key={c} style={{ width: c === 0 ? "70%" : "55%", height: 14 }} />
        ))}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div
          key={r}
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
            gap: 12,
            alignItems: "center",
            padding: "6px 0",
          }}
        >
          {Array.from({ length: columns }, (_, c) => (
            <Skeleton
              key={c}
              style={{
                width: c === 0 ? "85%" : c === columns - 1 ? "60%" : "72%",
                height: 18,
              }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

export function CardGridSkeleton({
  count = 6,
  label = "Loading items",
}: {
  count?: number;
  label?: string;
}) {
  return (
    <div className="admin-card-grid" role="status" aria-label={label}>
      {Array.from({ length: count }, (_, idx) => (
        <div key={idx} className="card" style={{ padding: 18, display: "grid", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1 }}>
              <Skeleton style={{ width: 40, height: 40, borderRadius: 12 }} />
              <div style={{ display: "grid", gap: 6, flex: 1 }}>
                <Skeleton style={{ width: "65%", height: 18 }} />
                <Skeleton style={{ width: "42%", height: 13 }} />
              </div>
            </div>
            <Skeleton style={{ width: 64, height: 22, borderRadius: 999 }} />
          </div>
          <Skeleton style={{ width: "90%", height: 14 }} />
          <Skeleton style={{ width: "60%", height: 14 }} />
        </div>
      ))}
    </div>
  );
}

export function PipelineSkeleton({ columns = 5 }: { columns?: number }) {
  return (
    <div
      className="pipeline-board"
      role="status"
      aria-label="Loading pipeline"
      style={{ display: "flex", gap: 12, overflowX: "auto", paddingBottom: 12 }}
    >
      {Array.from({ length: columns }, (_, col) => (
        <div
          key={col}
          className="card"
          style={{ minWidth: 260, flex: "1 0 260px", padding: 14, display: "grid", gap: 10 }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <Skeleton style={{ width: 110, height: 18 }} />
            <Skeleton style={{ width: 28, height: 22, borderRadius: 999 }} />
          </div>
          {Array.from({ length: 3 }, (_, cardIdx) => (
            <div
              key={cardIdx}
              style={{
                border: "1px solid var(--line)",
                borderRadius: 14,
                padding: 12,
                display: "grid",
                gap: 8,
              }}
            >
              <Skeleton style={{ width: "78%", height: 16 }} />
              <Skeleton style={{ width: "54%", height: 13 }} />
              <Skeleton style={{ width: "42%", height: 20, borderRadius: 999 }} />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="dash" role="status" aria-label="Loading dashboard">
      <div className="phead">
        <div className="phead__text" style={{ display: "grid", gap: 8 }}>
          <Skeleton style={{ width: 220, height: 30 }} />
          <Skeleton style={{ width: 320, height: 16 }} />
        </div>
        <div className="phead__actions">
          <Skeleton style={{ width: 38, height: 38, borderRadius: 999 }} />
          <Skeleton style={{ width: 180, height: 38, borderRadius: 999 }} />
        </div>
      </div>

      <div className="dash__grid">
        <div className="dash__tiles">
          {Array.from({ length: 3 }, (_, idx) => (
            <div key={idx} className="card" style={{ padding: 18, display: "grid", gap: 12 }}>
              <Skeleton style={{ width: "48%", height: 15 }} />
              <Skeleton style={{ width: "36%", height: 32 }} />
              <Skeleton style={{ width: "72%", height: 14 }} />
            </div>
          ))}
        </div>
        <div className="card" style={{ padding: 20, display: "grid", gap: 14 }}>
          <Skeleton style={{ width: "40%", height: 22 }} />
          <Skeleton style={{ width: "100%", height: 210, borderRadius: 16 }} />
        </div>
        <div className="card" style={{ padding: 20, display: "grid", gap: 12 }}>
          <Skeleton style={{ width: "55%", height: 20 }} />
          {Array.from({ length: 4 }, (_, idx) => (
            <Skeleton key={idx} style={{ width: "100%", height: 48, borderRadius: 12 }} />
          ))}
        </div>
      </div>
    </div>
  );
}
