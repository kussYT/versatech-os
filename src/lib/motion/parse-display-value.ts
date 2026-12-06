/**
 * Parses KPI / total display strings for CountUp without inventing values.
 * Supports plain integers, fr-FR money (€), and rates ("12,5 %"). Non-numeric
 * placeholders like "—" stay static.
 */

export type ParsedDisplay =
  | { kind: "static"; text: string }
  | { kind: "integer"; value: number }
  | { kind: "money"; value: number; fractionDigits: number }
  | { kind: "percent"; value: number; fractionDigits: number };

const PERCENT_SUFFIX = /\s*%$/;

export function parseDisplayValue(input: string): ParsedDisplay {
  const text = input.trim();
  if (!text || text === "—" || text === "-" || text === "N/A") {
    return { kind: "static", text: text || "—" };
  }

  if (PERCENT_SUFFIX.test(text)) {
    const body = text.replace(PERCENT_SUFFIX, "").trim();
    const value = parseFrenchNumber(body);
    if (value == null) {
      return { kind: "static", text };
    }
    const fractionDigits = body.includes(",") || body.includes(".") ? 1 : 0;
    return { kind: "percent", value, fractionDigits };
  }

  if (text.includes("€")) {
    const body = text.replace(/€/g, "").trim();
    const value = parseFrenchNumber(body);
    if (value == null) {
      return { kind: "static", text };
    }
    const decimals = (body.split(",")[1] ?? "").replace(/\D/g, "");
    const fractionDigits = body.includes(",") ? Math.min(2, decimals.length) : 0;
    return { kind: "money", value, fractionDigits };
  }

  const asNumber = parseFrenchNumber(text);
  if (asNumber == null) {
    return { kind: "static", text };
  }
  if (Number.isInteger(asNumber)) {
    return { kind: "integer", value: asNumber };
  }
  return { kind: "integer", value: Math.round(asNumber) };
}

/** fr-FR: spaces as thousands, comma as decimal; also plain JS numbers. */
export function parseFrenchNumber(input: string): number | null {
  const cleaned = input.replace(/\u202f|\u00a0/g, " ").trim();
  if (!cleaned) {
    return null;
  }

  const noSpaces = cleaned.replace(/\s/g, "");
  let normalized: string;
  if (noSpaces.includes(",") && noSpaces.includes(".")) {
    // 1.234,56
    normalized = noSpaces.replace(/\./g, "").replace(",", ".");
  } else if (noSpaces.includes(",")) {
    normalized = noSpaces.replace(",", ".");
  } else {
    normalized = noSpaces;
  }

  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

export function formatAnimatedValue(parsed: ParsedDisplay, progress: number): string {
  const t = Math.min(1, Math.max(0, progress));

  if (parsed.kind === "static") {
    return parsed.text;
  }

  if (parsed.kind === "integer") {
    const current = Math.round(parsed.value * t);
    return current.toLocaleString("fr-FR");
  }

  if (parsed.kind === "percent") {
    const current = parsed.value * t;
    const formatted = current.toLocaleString("fr-FR", {
      minimumFractionDigits: t >= 1 ? parsed.fractionDigits : 0,
      maximumFractionDigits: parsed.fractionDigits,
    });
    return `${formatted} %`;
  }

  const current = parsed.value * t;
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: t >= 1 ? parsed.fractionDigits : 0,
    maximumFractionDigits: Math.max(parsed.fractionDigits, 0),
  }).format(current);
}

export function easeOutCubic(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return 1 - (1 - x) ** 3;
}
