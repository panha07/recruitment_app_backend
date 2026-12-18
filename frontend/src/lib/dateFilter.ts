export type DatePeriod = "all" | "today" | "week" | "month" | "year";

export const DATE_PERIOD_OPTIONS: { value: DatePeriod; label: string }[] = [
  { value: "all", label: "All time" },
  { value: "today", label: "Today" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "year", label: "Year" },
];

export function formatLocalIsoWithOffset(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const absOffset = Math.abs(offsetMinutes);
  const offsetHours = pad(Math.floor(absOffset / 60));
  const offsetMins = pad(absOffset % 60);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}${sign}${offsetHours}:${offsetMins}`;
}

export function getDatePeriodBounds(period: DatePeriod): { start: Date; end: Date } | null {
  if (period === "all") return null;
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();

  if (period === "today") {
    return {
      start: new Date(y, m, d, 0, 0, 0, 0),
      end: new Date(y, m, d, 23, 59, 59, 999),
    };
  }
  if (period === "week") {
    const day = now.getDay();
    const diffToMonday = day === 0 ? 6 : day - 1;
    return {
      start: new Date(y, m, d - diffToMonday, 0, 0, 0, 0),
      end: new Date(y, m, d - diffToMonday + 6, 23, 59, 59, 999),
    };
  }
  if (period === "month") {
    return {
      start: new Date(y, m, 1, 0, 0, 0, 0),
      end: new Date(y, m + 1, 0, 23, 59, 59, 999),
    };
  }
  return {
    start: new Date(y, 0, 1, 0, 0, 0, 0),
    end: new Date(y, 11, 31, 23, 59, 59, 999),
  };
}

export function getDatePeriodIsoRange(period: DatePeriod): {
  date_from?: string;
  date_to?: string;
} {
  const bounds = getDatePeriodBounds(period);
  if (!bounds) return {};
  return {
    date_from: formatLocalIsoWithOffset(bounds.start),
    date_to: formatLocalIsoWithOffset(bounds.end),
  };
}

function parseDateValue(rawDate: string): Date | null {
  const trimmed = rawDate.trim();
  if (!trimmed) return null;
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnly) {
    return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]), 12, 0, 0, 0);
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function matchesDatePeriod(
  rawDate: string | null | undefined,
  period: DatePeriod
): boolean {
  if (period === "all") return true;
  if (!rawDate) return false;
  const bounds = getDatePeriodBounds(period);
  if (!bounds) return true;
  const dt = parseDateValue(rawDate);
  if (!dt) return false;
  return dt.getTime() >= bounds.start.getTime() && dt.getTime() <= bounds.end.getTime();
}

export function matchesAnyDatePeriod(
  dates: ReadonlyArray<string | null | undefined>,
  period: DatePeriod
): boolean {
  if (period === "all") return true;
  const firstPresent = dates.find((value) => typeof value === "string" && value.trim().length > 0);
  return matchesDatePeriod(firstPresent, period);
}
