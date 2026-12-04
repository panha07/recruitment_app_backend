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
  currency = "USD"
): string {
  const fmt = (n: number) => {
    if (currency === "USD") return `$${n.toLocaleString("en-US")}`;
    return `${n.toLocaleString("en-US")} ${currency}`;
  };
  if (min != null && max != null) return `${fmt(min)} – ${fmt(max)} / mo`;
  if (min != null) return `From ${fmt(min)} / mo`;
  if (max != null) return `Up to ${fmt(max)} / mo`;
  return "Competitive salary";
}

export function formatPublicLocation(job: {
  province_city?: string;
  district?: string;
  address_detail?: string;
  location?: string;
}): string {
  const parts = [job.province_city, job.district].filter(Boolean);
  if (parts.length > 0) return parts.join(" · ");
  return job.location || "Cambodia";
}
