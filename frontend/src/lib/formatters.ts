export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function toLocalDateTimeInput(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function formatMoney(
  amount: number,
  currency = "USD",
  { maximumFractionDigits = 2 }: { maximumFractionDigits?: number } = {}
): string {
  const numeric = Number(amount || 0);
  const value =
    maximumFractionDigits === 0 ? Math.round(numeric) : numeric;
  const formatted = value.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits,
  });
  return currency === "USD" ? `$${formatted}` : `${currency} ${formatted}`;
}

export function formatLabel(value: string): string {
  return value.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function formatDateTimeLabel(
  iso?: string | null,
  options: Intl.DateTimeFormatOptions = {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }
): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleString([], options);
}

export async function copyJobShareUrl(
  jobRef: number | string
): Promise<{ copied: boolean; path: string }> {
  const path = `/jobs/${jobRef}`;
  const url =
    typeof window !== "undefined" ? `${window.location.origin}${path}` : path;
  try {
    await navigator.clipboard.writeText(url);
    return { copied: true, path };
  } catch {
    return { copied: false, path };
  }
}
