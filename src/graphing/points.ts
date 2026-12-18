/**
 * Bullet points on a Key charts entry (GRA-POINT-001, 002): typed one a line, shown beside the exhibit on its slide.
 * A point that starts with a place on the chart in square brackets ("[FY2028] The terminal opens") is numbered, and
 * its number is marked on the chart at that place. Pure, so the reading, numbering and marks can be tested.
 */
import type { ChartData, KeyPoint } from "../contracts/chart.js";

/**
 * Points from typed text: one a line, blank lines dropped, a leading "-", "*" or "•" taken off. With `markers`, a line
 * starting "[place]" keeps the place as where its number goes; without, the brackets stay part of the text.
 */
export function parsePoints(text: string, markers: boolean): KeyPoint[] {
  const out: KeyPoint[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/^[-*•]\s+/, "").trim();
    if (!line) continue;
    const m = markers ? /^\[([^\]]+)\]\s*(.+)$/.exec(line) : null;
    out.push(m && m[1]!.trim() ? { text: m[2]!.trim(), at: m[1]!.trim() } : { text: line });
  }
  return out;
}

/** The text to edit for these points: one a line, a marked point starting with its place in square brackets. */
export function pointsText(points: readonly KeyPoint[] | undefined): string {
  return (points ?? []).map((p) => (p.at ? `[${p.at}] ${p.text}` : p.text)).join("\n");
}

/** A point as its slide shows it: its text, and its number when it is marked on the chart (null for a plain bullet). */
export interface ShownPoint {
  text: string;
  n: number | null;
}

/** GRA-POINT-001: the points in order, the marked ones numbered 1, 2, 3 in the order typed; with `markers` off none is numbered. */
export function numberedPoints(points: readonly KeyPoint[] | undefined, markers = true): ShownPoint[] {
  let n = 0;
  return (points ?? []).map((p) => ({ text: p.text, n: markers && p.at ? ++n : null }));
}

interface LooseSeries {
  type?: unknown;
  stack?: unknown;
  data?: unknown;
  [key: string]: unknown;
}

/** The name of the series that carries the numbered marks; it is never in the legend. */
export const MARKER_SERIES = "Numbered points";

/**
 * GRA-POINT-002: the chart option with a numbered dark circle above the top of the data at each marked point's place
 * (the tallest stack's positive total, or the highest value, there). A point whose place is not on the chart's axis
 * gets no mark; with no mark to draw the option comes back unchanged.
 */
export function withMarkers<T extends { series?: unknown }>(option: T, data: ChartData, points: readonly KeyPoint[] | undefined): T {
  const all = (Array.isArray(option.series) ? option.series : []) as LooseSeries[];
  const num = (d: unknown): number | null => {
    const v = d !== null && typeof d === "object" && "value" in d ? (d as { value: unknown }).value : d;
    return v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v);
  };
  const top = (j: number): number | null => {
    const stacks = new Map<string, number>();
    let best: number | null = null;
    all.slice(0, data.series.length).forEach((s, i) => {
      const v = Array.isArray(s.data) ? num((s.data as unknown[])[j]) : null;
      if (v === null) return;
      if (s.stack === undefined) return void (best = best === null ? v : Math.max(best, v));
      const key = `${String(s.type)}|${String(s.stack)}`;
      stacks.set(key, (stacks.get(key) ?? 0) + Math.max(0, v));
      void i;
    });
    for (const v of stacks.values()) best = best === null ? v : Math.max(best, v);
    return best;
  };
  const marks = numberedPoints(points).flatMap((p, i) => {
    const j = p.n === null ? -1 : data.categories.indexOf(points![i]!.at!);
    const y = j < 0 ? null : top(j);
    return y === null ? [] : [{ value: [data.categories[j]!, y], n: p.n! }];
  });
  if (!marks.length) return option;
  const series = {
    name: MARKER_SERIES,
    type: "scatter",
    silent: true,
    tooltip: { show: false },
    symbol: "circle",
    symbolSize: 20,
    symbolOffset: [0, -16],
    z: 10,
    itemStyle: { color: "#222326", borderColor: "#ffffff", borderWidth: 1 },
    label: { show: true, color: "#ffffff", fontSize: 11, fontWeight: 600, formatter: (p: { dataIndex: number }) => String(marks[p.dataIndex]?.n ?? "") },
    data: marks.map((m) => m.value),
  };
  return { ...option, series: [...all, series] };
}
