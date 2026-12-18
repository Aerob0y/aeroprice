/**
 * Value labels on a chart (GRA-LABEL-001 to 003): which points are labelled, and on which side of its point a line's
 * label sits so labels stay clear of the other lines and of each other. Pure, so the choices can be tested without a
 * browser; the chart components turn them into ECharts labels.
 */
import type { ChartData } from "../contracts/chart.js";

/** Which values a chart labels: every value, each series' first and last, or the first year of each pricing period. */
export type LabelMode = "all" | "ends" | "periods";

export const LABEL_MODES: readonly { value: LabelMode | "none"; name: string }[] = [
  { value: "none", name: "No labels" },
  { value: "all", name: "Every value" },
  { value: "ends", name: "First and last" },
  { value: "periods", name: "Start of each pricing period" },
];

/**
 * GRA-LABEL-001: the places along the x axis where a series is labelled. "all": everywhere it has a value; "ends": its
 * first and last value; "periods": the categories that start a pricing period, where it has a value.
 */
export function labelIndexes(mode: LabelMode, categories: readonly string[], values: readonly (string | number | null)[], periodStarts: readonly string[] = []): number[] {
  const filled = values.map((v, i) => (v === null || v === undefined || v === "" ? -1 : i)).filter((i) => i >= 0 && i < categories.length);
  if (mode === "all") return filled;
  if (mode === "ends") return filled.length ? [...new Set([filled[0]!, filled[filled.length - 1]!])] : [];
  const starts = new Set(periodStarts);
  return filled.filter((i) => starts.has(categories[i]!));
}

/**
 * GRA-LABEL-002: the side of its point a line's label sits. Of the lines with a value at that place, the upper half
 * (highest first, the middle one of an odd count included) are labelled above their points and the rest below, so two
 * lines' labels never sit between them; a line on its own is labelled above. Ties keep series order.
 */
export function labelSide(series: number, at: readonly (number | null)[]): "top" | "bottom" {
  const ranked = at
    .map((v, i) => ({ v, i }))
    .filter((x): x is { v: number; i: number } => x.v !== null)
    .sort((a, b) => b.v - a.v || a.i - b.i);
  const rank = ranked.findIndex((x) => x.i === series);
  return rank < 0 || rank < Math.ceil(ranked.length / 2) ? "top" : "bottom";
}

/** The series a chart labels: the chosen version's when several versions are drawn, else every series. */
export function labelledSeries(data: ChartData): boolean[] {
  const primary = data.versions?.primary;
  return data.series.map((s) => s.version === undefined || primary === undefined || s.version === primary);
}

/** A label's look outside a bar or beside a line: small, dark, with a white edge so it reads over a line or gridline. */
export const LABEL_STYLE = { fontSize: 11, color: "#222326", textBorderColor: "#ffffff", textBorderWidth: 2 } as const;

interface LooseSeries {
  type?: unknown;
  stack?: unknown;
  data?: unknown;
  [key: string]: unknown;
}

/**
 * GRA-LABEL-003: the chart option with value labels added, by `mode`, to the series `labelledSeries` names (the first
 * `data.series.length` series of the option, in order). A line's label sits above or below its point (GRA-LABEL-002);
 * a bar's sits over it (under it when negative) and a stacked bar's inside its segment; labels that would still
 * overlap are hidden rather than drawn over each other. A point that already has its own label is left as it is.
 */
export function withValueLabels<T extends { series?: unknown }>(option: T, data: ChartData, mode: LabelMode, format: (v: number) => string, periodStarts: readonly string[] = []): T {
  const all = (Array.isArray(option.series) ? option.series : []) as LooseSeries[];
  const on = labelledSeries(data);
  const num = (d: unknown): number | null => {
    const v = d !== null && typeof d === "object" && "value" in d ? (d as { value: unknown }).value : d;
    return v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v);
  };
  const own = (i: number) => (Array.isArray(all[i]?.data) ? (all[i]!.data as unknown[]) : []);
  const lines = all.map((s, i) => i < data.series.length && on[i] && s.type === "line");
  const series = all.map((s, i) => {
    if (i >= data.series.length || !on[i]) return s;
    const points = own(i);
    const at = new Set(labelIndexes(mode, data.categories, points.map(num), periodStarts));
    if (!at.size) return s;
    const stacked = s.type === "bar" && s.stack !== undefined;
    return {
      ...s,
      labelLayout: { hideOverlap: true },
      data: points.map((d, j) => {
        const v = num(d);
        if (v === null || !at.has(j) || (d !== null && typeof d === "object" && "label" in d)) return d;
        const position = stacked ? "inside" : s.type === "line" ? labelSide(i, all.map((_, k) => (lines[k] ? num(own(k)[j]) : null))) : v < 0 ? "bottom" : "top";
        const label = { show: true, position, formatter: () => format(v), ...(stacked ? { fontSize: 10 } : LABEL_STYLE) };
        return d !== null && typeof d === "object" ? { ...(d as object), label } : { value: v, label };
      }),
    };
  });
  return { ...option, series };
}
