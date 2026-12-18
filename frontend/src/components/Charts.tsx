"use client";

import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";

function useContainerWidth(defaultWidth = 480): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(defaultWidth);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      if (el.clientWidth > 0) setWidth(el.clientWidth);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return [ref, width];
}

function HatchPattern({ id }: { id: string }) {
  return (
    <pattern
      id={id}
      width="7"
      height="7"
      patternUnits="userSpaceOnUse"
      patternTransform="rotate(-45)"
    >
      <rect width="7" height="7" fill="var(--well)" />
      <line x1="0" y1="0" x2="0" y2="7" stroke="var(--hatch-c)" strokeWidth="3" />
    </pattern>
  );
}

/* Smooth counting display number matching Kindro tabular counters */
export function AnimatedNumber({
  value,
  format = (v) => Math.round(v).toLocaleString(),
  className,
}: {
  value: number;
  format?: (v: number) => string;
  className?: string;
}) {
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(0);

  useEffect(() => {
    const from = prevRef.current;
    const to = value;
    prevRef.current = value;
    const duration = 680;
    const start = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(from + (to - from) * eased);
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return <span className={className}>{format(display)}</span>;
}

/* Semi-circle Hatched Gauge (KPI Card 1) */
export function GaugeChart({
  value,
  label,
  color = "var(--sky)",
  children,
}: {
  value: number;
  label: string;
  color?: string;
  children?: React.ReactNode;
}) {
  const patId = useId().replace(/:/g, "");
  const clamped = Math.max(0, Math.min(1, value));
  const arcLen = Math.PI * 46;
  const [animatedOffset, setAnimatedOffset] = useState(arcLen);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      setAnimatedOffset(arcLen * (1 - clamped));
    });
    return () => cancelAnimationFrame(id);
  }, [arcLen, clamped]);

  return (
    <div className="gauge" role="img" aria-label={label}>
      <svg viewBox="0 0 120 66" aria-hidden="true">
        <defs>
          <HatchPattern id={patId} />
        </defs>
        <path
          d="M14 60 A46 46 0 0 1 106 60"
          fill="none"
          stroke={`url(#${patId})`}
          strokeWidth="22"
        />
        <path
          d="M14 60 A46 46 0 0 1 106 60"
          fill="none"
          stroke={color}
          strokeWidth="22"
          strokeDasharray={arcLen}
          strokeDashoffset={animatedOffset}
          style={{ transition: "stroke-dashoffset 1s cubic-bezier(0.22, 1, 0.36, 1)" }}
        />
      </svg>
      {children && <div className="gauge__in">{children}</div>}
    </div>
  );
}

/* Mini Vertical Hatched Bars (KPI Card 2) with hover emphasis */
export function HBarsChart({
  values,
  hi,
  label,
  color = "var(--leaf)",
  names,
}: {
  values: number[];
  hi: number;
  label: string;
  color?: string;
  names?: string[];
}) {
  const max = Math.max(...values, 1);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const activeBar = hoverIdx ?? hi;

  return (
    <div
      className="hbars"
      role="img"
      aria-label={label}
      onPointerLeave={() => setHoverIdx(null)}
    >
      {values.map((val, idx) => (
        <span
          className="hbars__col"
          key={idx}
          title={names?.[idx] ? `${names[idx]}: ${val}` : String(val)}
          onPointerEnter={() => setHoverIdx(idx)}
        >
          <i
            className={`hbars__bar${idx === activeBar ? " is-hi" : ""}`}
            style={{
              height: `${Math.max(12, (val / max) * 100)}%`,
              ...(idx === activeBar ? { background: color } : {}),
            }}
          />
        </span>
      ))}
    </div>
  );
}

function catmullRomPath(pts: [number, number][]) {
  if (!pts.length) return "";
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1: [number, number] = [
      p1[0] + (p2[0] - p0[0]) / 6,
      p1[1] + (p2[1] - p0[1]) / 6,
    ];
    const c2: [number, number] = [
      p2[0] - (p3[0] - p1[0]) / 6,
      p2[1] - (p3[1] - p1[1]) / 6,
    ];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}

/* Interactive Area Sparkline with Pointer Scrub (KPI Card 3) */
export function AreaSparkChart({
  values,
  labels,
  label,
  color = "var(--clay-ink)",
  fill = "var(--clay)",
  unit = (v) => String(v),
  tagAt,
}: {
  values: number[];
  labels: string[];
  label: string;
  color?: string;
  fill?: string;
  unit?: (v: number) => string;
  tagAt?: number;
}) {
  const [wrapRef, width] = useContainerWidth(210);
  const gradId = useId().replace(/:/g, "");
  const defaultIdx = tagAt ?? Math.max(0, values.length - 1);
  const [activeIdx, setActiveIdx] = useState(defaultIdx);

  const maxVal = Math.max(...values, 1) * 1.15;
  const points: [number, number][] = values.map((v, i) => [
    6 + (i / Math.max(1, values.length - 1)) * Math.max(20, width - 12),
    76 - (v / maxVal) * 62,
  ]);
  const curve = catmullRomPath(points);
  const activePt = points[activeIdx] ?? points[points.length - 1];
  const clampedTagLeft = activePt
    ? Math.max(28, Math.min(width - 28, activePt[0]))
    : 0;

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientX - rect.left - 6) / Math.max(1, width - 12);
    const nextIdx = Math.max(
      0,
      Math.min(values.length - 1, Math.round(ratio * (values.length - 1)))
    );
    setActiveIdx(nextIdx);
  };

  return (
    <div
      className="area"
      ref={wrapRef}
      role="img"
      aria-label={label}
      onPointerMove={handleMove}
      onPointerLeave={() => setActiveIdx(defaultIdx)}
    >
      <svg viewBox={`0 0 ${width} 92`} width={width} height={92} aria-hidden="true">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={fill} stopOpacity="0.9" />
            <stop offset="100%" stopColor={fill} stopOpacity="0.1" />
          </linearGradient>
        </defs>
        <path d={`${curve} L${width - 6},76 L6,76 Z`} fill={`url(#${gradId})`} />
        <path d={curve} fill="none" stroke={color} strokeWidth="1.9" />
        {activePt && (
          <>
            <line
              x1={activePt[0]}
              x2={activePt[0]}
              y1={activePt[1]}
              y2={76}
              stroke={color}
              strokeDasharray="2 3"
            />
            <circle
              cx={activePt[0]}
              cy={activePt[1]}
              r="3.5"
              fill="var(--card)"
              stroke={color}
              strokeWidth="2"
            />
          </>
        )}
      </svg>
      <div className="area__ticks" aria-hidden="true">
        {labels.map((lbl, idx) => (
          <small key={idx} className={idx === activeIdx ? "is-on" : ""}>
            {lbl}
          </small>
        ))}
      </div>
      {activePt && (
        <span
          className="area__tag"
          style={{ left: clampedTagLeft, top: activePt[1] }}
        >
          {unit(values[activeIdx] ?? 0)}
        </span>
      )}
    </div>
  );
}

export interface BandPoint {
  label: string;
  a: number;
  b: number;
}

/* Interactive Dual-Series Hatched Band Chart with Draggable Scrubber */
export function BandLineChart({
  points,
  label,
  unit = (v) => String(v),
  seriesLabels = ["Billed", "Collected"],
  initial,
}: {
  points: BandPoint[];
  label: string;
  unit?: (v: number) => string;
  seriesLabels?: [string, string];
  initial?: number;
}) {
  const [wrapRef, width] = useContainerWidth(520);
  const patId = useId().replace(/:/g, "");
  const [activeIdx, setActiveIdx] = useState(
    initial ?? Math.max(0, points.length - 2)
  );
  const draggingRef = useRef(false);

  const safeIdx = Math.max(0, Math.min(points.length - 1, activeIdx));
  const flatVals = points.flatMap((p) => [p.a, p.b]);
  const minRaw = Math.min(...flatVals, 0);
  const maxRaw = Math.max(...flatVals, 1);
  const span = maxRaw - minRaw || 1;
  const yMin = minRaw - span * 0.25;
  const yMax = maxRaw + span * 0.2;

  const leftPad = 56;
  const rightPad = 20;
  const getX = (idx: number) =>
    leftPad +
    (idx / Math.max(1, points.length - 1)) * Math.max(40, width - leftPad - rightPad);
  const getY = (val: number) =>
    22 + (1 - (val - yMin) / (yMax - yMin)) * 174;

  const lineA = points.map((p, i) => [getX(i), getY(p.a)] as [number, number]);
  const lineB = points.map((p, i) => [getX(i), getY(p.b)] as [number, number]);

  const toPoly = (pts: [number, number][]) =>
    pts
      .map((pt, i) => `${i === 0 ? "M" : "L"}${pt[0].toFixed(1)},${pt[1].toFixed(1)}`)
      .join(" ");

  const bandPath =
    points.length > 0
      ? `${toPoly(lineA)} ${toPoly([...lineB].reverse()).replace(/^M/, "L")} Z`
      : "";
  const gridLevels = [yMax, (yMax + yMin) / 2, yMin];
  const current = points[safeIdx];
  const rawTagX = getX(safeIdx);
  const clampedTagX = Math.max(82, Math.min(width - 78, rawTagX));

  const scrubToClientX = (clientX: number) => {
    const el = wrapRef.current;
    if (!el || points.length <= 1) return;
    const rect = el.getBoundingClientRect();
    const ratio =
      (clientX - rect.left - leftPad) / Math.max(40, width - leftPad - rightPad);
    const idx = Math.max(
      0,
      Math.min(points.length - 1, Math.round(ratio * (points.length - 1)))
    );
    setActiveIdx(idx);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => Math.min(points.length - 1, i + 1));
    } else if (e.key === "Home") {
      e.preventDefault();
      setActiveIdx(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setActiveIdx(points.length - 1);
    }
  };

  return (
    <div className="bl" ref={wrapRef}>
      <svg
        viewBox={`0 0 ${width} 230`}
        width={width}
        height={230}
        aria-hidden="true"
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          scrubToClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (draggingRef.current || e.pointerType === "mouse") {
            scrubToClientX(e.clientX);
          }
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
      >
        <defs>
          <HatchPattern id={patId} />
        </defs>

        {gridLevels.map((lvl, idx) => (
          <line
            key={idx}
            x1={leftPad}
            x2={width - rightPad}
            y1={getY(lvl)}
            y2={getY(lvl)}
            stroke="var(--line)"
          />
        ))}

        {points.length > 0 && (
          <>
            <text x={4} y={getY(points[0].a) + 4} className="bl__yr">
              {seriesLabels[0]}
            </text>
            <text x={4} y={getY(points[0].b) + 14} className="bl__yr">
              {seriesLabels[1]}
            </text>
          </>
        )}

        {points.length > 0 && <path d={bandPath} fill={`url(#${patId})`} />}
        {points.length > 1 && (
          <>
            <path d={toPoly(lineB)} fill="none" stroke="var(--line-2)" strokeWidth="1.7" />
            <path d={toPoly(lineA)} fill="none" stroke="var(--ink-2)" strokeWidth="2" />
          </>
        )}

        {current && (
          <>
            <line
              x1={rawTagX}
              x2={rawTagX}
              y1={14}
              y2={202}
              stroke="var(--ink)"
              strokeWidth="1.6"
            />
            <circle cx={rawTagX} cy={14} r="4" fill="var(--ink)" />
            <circle cx={rawTagX} cy={202} r="4" fill="var(--ink)" />
          </>
        )}

        {lineA.map((pt, idx) => (
          <circle
            key={`a-${idx}`}
            cx={pt[0]}
            cy={pt[1]}
            r={idx === safeIdx ? "4.5" : "3.4"}
            fill={idx === safeIdx ? "var(--accent-2)" : "var(--card)"}
            stroke="var(--ink-2)"
            strokeWidth="1.7"
          />
        ))}
        {lineB.map((pt, idx) => (
          <circle
            key={`b-${idx}`}
            cx={pt[0]}
            cy={pt[1]}
            r="3.4"
            fill="var(--card)"
            stroke="var(--faint)"
            strokeWidth="1.6"
          />
        ))}

        {points.map((pt, idx) => (
          <text
            key={pt.label}
            x={getX(idx)}
            y={222}
            textAnchor="middle"
            className={`bl__x${idx === safeIdx ? " is-on" : ""}`}
          >
            {pt.label}
          </text>
        ))}
      </svg>

      {current && (
        <span
          className="bl__tag"
          style={{
            left: clampedTagX,
            top: Math.max(28, Math.min(182, (getY(current.a) + getY(current.b)) / 2)),
          }}
        >
          {unit(current.a)}
          <small>
            {seriesLabels[1]} {unit(current.b)}
          </small>
        </span>
      )}

      <button
        type="button"
        className="bl__thumb"
        style={{ left: rawTagX }}
        role="slider"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={Math.max(0, points.length - 1)}
        aria-valuenow={safeIdx}
        aria-valuetext={
          current
            ? `${current.label}: ${seriesLabels[0]} ${unit(current.a)}, ${seriesLabels[1]} ${unit(current.b)}`
            : ""
        }
        onKeyDown={handleKeyDown}
      />
    </div>
  );
}

/* Segmented Horizontal Pill Bar (Attendance / Financial Split Card) */
export function StackBar({
  parts,
  label,
}: {
  parts: Array<{ label: string; value: number; color?: string; hatch?: boolean }>;
  label: string;
}) {
  const total = parts.reduce((acc, p) => acc + p.value, 0) || 1;
  return (
    <div
      className="stackbar"
      role="img"
      aria-label={`${label}: ${parts.map((p) => `${p.label} ${p.value}`).join(", ")}`}
    >
      {parts.map((part) => (
        <i
          key={part.label}
          className={`stackbar__seg${part.hatch ? " hatch" : ""}`}
          style={{
            flexGrow: Math.max(0.06, part.value / total),
            background: part.hatch ? undefined : part.color,
          }}
        />
      ))}
    </div>
  );
}
