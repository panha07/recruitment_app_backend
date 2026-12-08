"use client";

import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Calendar, ChevronDown, ChevronLeft, ChevronRight, Clock, X } from "lucide-react";

const WEEKDAY_SHORT = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const;
const QUICK_TIMES = ["09:00", "10:30", "14:00", "15:30"] as const;
const HOURS_12 = Array.from({ length: 12 }, (_, idx) => idx + 1);
const BASE_MINUTES = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function parseDateTimeValue(value: string): Date | null {
  if (!value) return null;
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!match) return null;
  const [, y, m, d, h, min] = match;
  const dt = new Date(Number(y), Number(m) - 1, Number(d), Number(h), Number(min), 0, 0);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function formatDateTimeValue(d: Date): string {
  return `${toDateKey(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function formatTriggerLabel(d: Date): string {
  return d.toLocaleString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function to12Hour(hour24: number): { hour12: number; period: "AM" | "PM" } {
  const period: "AM" | "PM" = hour24 >= 12 ? "PM" : "AM";
  const mod = hour24 % 12;
  return { hour12: mod === 0 ? 12 : mod, period };
}

function to24Hour(hour12: number, period: "AM" | "PM"): number {
  if (period === "AM") return hour12 === 12 ? 0 : hour12;
  return hour12 === 12 ? 12 : hour12 + 12;
}

/**
 * Custom Kindro obsidian-and-lime Date & Time Picker replacing native `<input type="datetime-local">`.
 * Works seamlessly with `"YYYY-MM-DDTHH:mm"` string values and renders above drawers/modals cleanly.
 */
export function DateTimePicker({
  value,
  onChange,
  ariaLabel = "Select date and time",
  placeholder = "Select date & time...",
  required = false,
  disabled = false,
}: {
  value: string;
  onChange: (nextValue: string) => void;
  ariaLabel?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const parsed = useMemo(() => parseDateTimeValue(value), [value]);
  const [viewMonth, setViewMonth] = useState(() => {
    const base = parsed ?? new Date();
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });
  const [pos, setPos] = useState<{ top: number; left: number; width: number }>({
    top: 80,
    left: 16,
    width: 416,
  });

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const dialogId = useId();

  const updatePopoverPosition = () => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const popWidth = Math.min(430, window.innerWidth - 24);
    const estHeight = 368;
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const top =
      spaceBelow >= estHeight || rect.top < estHeight
        ? Math.min(rect.bottom + 6, Math.max(12, window.innerHeight - estHeight - 12))
        : Math.max(12, rect.top - estHeight - 6);
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - popWidth - 12));
    setPos({ top, left, width: popWidth });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePopoverPosition();
    window.addEventListener("resize", updatePopoverPosition);
    window.addEventListener("scroll", updatePopoverPosition, true);
    return () => {
      window.removeEventListener("resize", updatePopoverPosition);
      window.removeEventListener("scroll", updatePopoverPosition, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || popRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const toggleOpen = () => {
    if (disabled) return;
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        const base = parsed ?? new Date();
        setViewMonth(new Date(base.getFullYear(), base.getMonth(), 1));
      }
      return next;
    });
  };

  const baseDate = useMemo(() => {
    if (parsed) return parsed;
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 30, 0, 0);
  }, [parsed]);

  const selectedKey = parsed ? toDateKey(parsed) : "";
  const todayKey = toDateKey(new Date());
  const { hour12, period } = to12Hour(baseDate.getHours());
  const currentMinute = baseDate.getMinutes();

  const minuteOptions = useMemo(() => {
    if (BASE_MINUTES.includes(currentMinute)) return BASE_MINUTES;
    return [...BASE_MINUTES, currentMinute].sort((a, b) => a - b);
  }, [currentMinute]);

  const monthCells = useMemo(() => {
    const y = viewMonth.getFullYear();
    const m = viewMonth.getMonth();
    const first = new Date(y, m, 1);
    const startOffset = first.getDay();
    const start = new Date(y, m, 1 - startOffset);
    return Array.from({ length: 42 }, (_, idx) => {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + idx);
      return {
        date: d,
        key: toDateKey(d),
        inMonth: d.getMonth() === m,
        isToday: toDateKey(d) === todayKey,
      };
    });
  }, [todayKey, viewMonth]);

  const commitDate = (next: Date) => {
    onChange(formatDateTimeValue(next));
  };

  const selectDay = (d: Date) => {
    const next = new Date(
      d.getFullYear(),
      d.getMonth(),
      d.getDate(),
      baseDate.getHours(),
      baseDate.getMinutes(),
      0,
      0
    );
    commitDate(next);
    if (d.getMonth() !== viewMonth.getMonth() || d.getFullYear() !== viewMonth.getFullYear()) {
      setViewMonth(new Date(d.getFullYear(), d.getMonth(), 1));
    }
  };

  const selectHour12 = (nextHour12: number) => {
    const next = new Date(baseDate);
    next.setHours(to24Hour(nextHour12, period));
    commitDate(next);
  };

  const selectMinute = (nextMin: number) => {
    const next = new Date(baseDate);
    next.setMinutes(nextMin);
    commitDate(next);
  };

  const selectPeriod = (nextPeriod: "AM" | "PM") => {
    const next = new Date(baseDate);
    next.setHours(to24Hour(hour12, nextPeriod));
    commitDate(next);
  };

  const selectToday = () => {
    const now = new Date();
    const next = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      baseDate.getHours(),
      baseDate.getMinutes(),
      0,
      0
    );
    setViewMonth(new Date(now.getFullYear(), now.getMonth(), 1));
    commitDate(next);
  };

  const applyQuickTime = (timeStr: string) => {
    const [hh, mm] = timeStr.split(":").map(Number);
    const next = new Date(baseDate);
    next.setHours(hh, mm, 0, 0);
    commitDate(next);
  };

  const popoverNode =
    open && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={popRef}
            id={dialogId}
            role="dialog"
            aria-label={ariaLabel}
            className="kdt__pop"
            style={{ top: pos.top, left: pos.left, width: pos.width }}
          >
            <div className="kdt__body">
              {/* Left: Month Calendar */}
              <div className="kdt__cal">
                <div className="kdt__cal-head">
                  <span className="kdt__month-label">
                    {viewMonth.toLocaleDateString([], { month: "long", year: "numeric" })}
                  </span>
                  <div className="kdt__nav">
                    <button
                      type="button"
                      className="btn btn--sm kdt__today-btn"
                      onClick={selectToday}
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      className="kdt__icon-btn"
                      aria-label="Previous month"
                      onClick={() =>
                        setViewMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))
                      }
                    >
                      <ChevronLeft size={14} />
                    </button>
                    <button
                      type="button"
                      className="kdt__icon-btn"
                      aria-label="Next month"
                      onClick={() =>
                        setViewMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))
                      }
                    >
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </div>

                <div className="kdt__weekdays" aria-hidden="true">
                  {WEEKDAY_SHORT.map((wd) => (
                    <span key={wd}>{wd}</span>
                  ))}
                </div>

                <div className="kdt__days">
                  {monthCells.map((cell) => {
                    const isSelected = cell.key === selectedKey;
                    return (
                      <button
                        key={cell.key}
                        type="button"
                        className={`kdt__day${cell.inMonth ? "" : " is-out"}${cell.isToday ? " is-today" : ""}${isSelected ? " is-selected" : ""}`}
                        onClick={() => selectDay(cell.date)}
                        aria-label={cell.date.toDateString()}
                        aria-pressed={isSelected}
                      >
                        {cell.date.getDate()}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right: Time Picker */}
              <div className="kdt__time">
                <div className="kdt__time-head">
                  <Clock size={13} aria-hidden="true" />
                  <span>
                    {pad2(hour12)}:{pad2(currentMinute)} {period}
                  </span>
                </div>

                <div className="kdt__time-cols">
                  <div className="kdt__col" role="listbox" aria-label="Hour">
                    {HOURS_12.map((h) => (
                      <button
                        key={h}
                        type="button"
                        role="option"
                        aria-selected={h === hour12}
                        className={`kdt__slot${h === hour12 ? " is-selected" : ""}`}
                        onClick={() => selectHour12(h)}
                      >
                        {pad2(h)}
                      </button>
                    ))}
                  </div>

                  <div className="kdt__col" role="listbox" aria-label="Minute">
                    {minuteOptions.map((m) => (
                      <button
                        key={m}
                        type="button"
                        role="option"
                        aria-selected={m === currentMinute}
                        className={`kdt__slot${m === currentMinute ? " is-selected" : ""}`}
                        onClick={() => selectMinute(m)}
                      >
                        {pad2(m)}
                      </button>
                    ))}
                  </div>

                  <div className="kdt__col kdt__col--period" role="listbox" aria-label="AM or PM">
                    {(["AM", "PM"] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        role="option"
                        aria-selected={p === period}
                        className={`kdt__slot${p === period ? " is-selected" : ""}`}
                        onClick={() => selectPeriod(p)}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="kdt__foot">
              <div className="kdt__presets">
                {QUICK_TIMES.map((timeStr) => {
                  const active = `${pad2(baseDate.getHours())}:${pad2(currentMinute)}` === timeStr && Boolean(parsed);
                  return (
                    <button
                      key={timeStr}
                      type="button"
                      className={`kdt__preset${active ? " is-active" : ""}`}
                      onClick={() => applyQuickTime(timeStr)}
                    >
                      {timeStr}
                    </button>
                  );
                })}
              </div>

              <div style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                {!required && value && (
                  <button
                    type="button"
                    className="btn btn--sm"
                    onClick={() => {
                      onChange("");
                      setOpen(false);
                    }}
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={() => {
                    if (!parsed) commitDate(baseDate);
                    setOpen(false);
                  }}
                >
                  Done
                </button>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="kdt">
      <button
        ref={triggerRef}
        type="button"
        className={`kdt__trigger${open ? " is-open" : ""}`}
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={open ? dialogId : undefined}
        disabled={disabled}
        onClick={toggleOpen}
      >
        <span className="kdt__trigger-main">
          <Calendar size={15} strokeWidth={1.9} className="kdt__cal-ico" aria-hidden="true" />
          <span className={parsed ? "kdt__val" : "kdt__placeholder"}>
            {parsed ? formatTriggerLabel(parsed) : placeholder}
          </span>
        </span>
        <span className="kdt__trigger-end">
          {!required && value && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              aria-label="Clear date and time"
              className="kdt__clear-ico"
              onClick={(e) => {
                e.stopPropagation();
                onChange("");
              }}
            >
              <X size={13} strokeWidth={2.2} />
            </span>
          )}
          <ChevronDown size={14} strokeWidth={2} className="kdt__chev" aria-hidden="true" />
        </span>
      </button>
      {popoverNode}
    </div>
  );
}
