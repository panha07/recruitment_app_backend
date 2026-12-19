export function splitJdAndJr(raw: string): { description: string; requirements: string } {
  const text = (raw || "").trim();
  if (!text) return { description: "", requirements: "" };
  const match = text.match(/(?:\r?\n){1,2}(?:Job Requirements|Requirements)\s*:\s*\r?\n/i);
  if (!match || match.index === undefined) {
    return { description: text, requirements: "" };
  }
  const idx = match.index;
  return {
    description: text.slice(0, idx).trim(),
    requirements: text.slice(idx + match[0].length).trim(),
  };
}

export function combineJdAndJr(description: string, requirements: string): string {
  const jd = description.trim();
  const jr = requirements.trim();
  if (jd && jr) return `${jd}\n\nJob Requirements:\n${jr}`;
  return jd || jr;
}

export function formatEmploymentType(value?: string | null): string {
  switch (value) {
    case "full_time":
      return "Full-time";
    case "part_time":
      return "Part-time";
    case "contract":
      return "Contract";
    case "remote":
      return "Remote";
    case "hybrid":
      return "Hybrid";
    default:
      return value ? value.replaceAll("_", " ") : "Full-time";
  }
}

export function formatSalaryBand(
  min?: number | null,
  max?: number | null,
  currency = "USD",
  translate?: (message: string, values?: Record<string, string>) => string
): string {
  const fmt = (n: number) => {
    if (currency === "USD") return `$${n.toLocaleString("en-US")}`;
    return `${n.toLocaleString("en-US")} ${currency}`;
  };
  if (min != null && max != null) {
    return translate?.("{min} – {max} / mo", { min: fmt(min), max: fmt(max) }) ?? `${fmt(min)} – ${fmt(max)} / mo`;
  }
  if (min != null) return translate?.("From {amount} / mo", { amount: fmt(min) }) ?? `From ${fmt(min)} / mo`;
  if (max != null) return translate?.("Up to {amount} / mo", { amount: fmt(max) }) ?? `Up to ${fmt(max)} / mo`;
  return translate?.("Competitive salary") ?? "Competitive salary";
}

export function formatPublicLocation(job: {
  province_city?: string;
  district?: string;
  address_detail?: string;
  location?: string;
}, translate = (name: string) => name): string {
  const parts = [job.province_city, job.district].filter((part): part is string => Boolean(part));
  if (parts.length > 0) return parts.map(translate).join(" · ");
  return translate(job.location || "Cambodia");
}

export function parseRequirementsList(raw: string): string[] {
  return (raw || "")
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[-*•]\s*/, "").trim())
    .filter(Boolean);
}

const DEPT_TONES = [
  { bg: "var(--sky)", fg: "var(--sky-ink)" },
  { bg: "var(--leaf)", fg: "var(--leaf-ink)" },
  { bg: "var(--sage)", fg: "var(--sage-ink)" },
  { bg: "var(--clay)", fg: "var(--clay-ink)" },
  { bg: "var(--accent-2)", fg: "var(--on-accent-2)" },
];

export function getDepartmentTone(department?: string | null): { bg: string; fg: string } {
  const key = (department || "General").toLowerCase();
  if (key.includes("tech") || key.includes("eng")) return DEPT_TONES[0];
  if (key.includes("finance") || key.includes("account")) return DEPT_TONES[1];
  if (key.includes("product") || key.includes("design")) return DEPT_TONES[4];
  if (key.includes("operat") || key.includes("supply")) return DEPT_TONES[2];
  if (key.includes("sales") || key.includes("business") || key.includes("market")) return DEPT_TONES[3];
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  return DEPT_TONES[hash % DEPT_TONES.length];
}

export function getJobRouteRef(job: { id: number; uuid?: string | null }): string {
  const uuid = (job.uuid || "").trim();
  return uuid || String(job.id);
}
