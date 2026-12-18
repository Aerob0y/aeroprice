/**
 * Notes on a chart (GRA-NOTE-001..003): a short note at a year with a pointer, a span of years shaded, and one year
 * highlighted with the other years' bars faded. Kept with the chart's view; pure, so the changes can be tested
 * without a browser. On a phone the notes and shaded spans are left out (GRA-PHONE-003).
 */
import type { ChartData } from "../contracts/chart.js";
import { withAreas, type Area } from "./periodBands.js";

type Loose = Record<string, unknown>;

/** The empty series that carries the notes, and the one that carries the shaded spans; neither is in the legend. */
export const NOTES_SERIES = "Chart notes";
export const SPANS_SERIES = "Shaded years";
/** A shaded span: warm and light, so it reads differently from the pricing period bands. */
export const SPAN_FILL = "rgba(192, 138, 18, 0.13)";
/** The opacity of the bars outside the highlighted year. */
export const FADED = 0.35;

export interface ChartNote { at: string; text: string; value?: number | undefined }
export interface ChartSpan { from: string; to: string; text?: string | undefined }

const num = (d: unknown): number | null => {
  const v = d !== null && typeof d === "object" && !Array.isArray(d) && "value" in d ? (d as { value: unknown }).value : d;
  return v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v);
};

/** The top of the data at category `j`: the tallest stack's positive total, or the highest value there. */
export function dataTop(series: readonly Loose[], j: number): number | null {
  const stacks = new Map<string, number>();
  let best: number | null = null;
  for (const s of series) {
    if (s.silent === true || !Array.isArray(s.data)) continue;
    const v = num((s.data as unknown[])[j]);
    if (v === null) continue;
    if (s.stack === undefined) { best = best === null ? v : Math.max(best, v); continue; }
    const key = `${String(s.type)}|${String(s.stack)}`;
    stacks.set(key, (stacks.get(key) ?? 0) + Math.max(0, v));
  }
  for (const v of stacks.values()) best = best === null ? v : Math.max(best, v);
  return best;
}

/**
 * GRA-NOTE-001: each note as a boxed label above a small pointer at its year, at its own value when it has one,
 * else on top of the data there. A note whose year is not on the axis is left out; with none to draw the option is
 * unchanged.
 */
export function withNotes<T extends { series?: unknown }>(option: T, data: ChartData, notes: readonly ChartNote[] | undefined): T {
  const all = (Array.isArray(option.series) ? option.series : []) as Loose[];
  const points = (notes ?? []).flatMap((n) => {
    const j = data.categories.indexOf(n.at);
    const y = j < 0 ? null : n.value ?? dataTop(all, j);
    return y === null || !n.text.trim() ? [] : [{ value: [n.at, y], text: n.text.trim() }];
  });
  if (!points.length) return option;
  const series = {
    name: NOTES_SERIES,
    type: "scatter",
    silent: true,
    tooltip: { show: false },
    symbol: "triangle",
    symbolRotate: 180,
    symbolSize: 9,
    symbolOffset: [0, -20],
    z: 11,
    itemStyle: { color: "#30343B" },
    label: {
      show: true,
      position: "top",
      distance: 6,
      color: "#222326",
      fontSize: 11,
      lineHeight: 14,
      width: 150,
      overflow: "break",
      backgroundColor: "#ffffff",
      borderColor: "#64676C",
      borderWidth: 1,
      borderRadius: 3,
      padding: [3, 6],
      formatter: (p: { dataIndex: number }) => points[p.dataIndex]?.text ?? "",
    },
    labelLayout: { hideOverlap: false },
    data: points.map((p) => p.value),
  };
  return { ...option, series: [...all, series] };
}

/** GRA-NOTE-002: each span of years shaded, from its first year to its last, both included, named by its text. */
export function spanAreas(spans: readonly ChartSpan[] | undefined, categories: readonly string[]): Area[] {
  return (spans ?? []).flatMap((s) => {
    const a = categories.indexOf(s.from), b = categories.indexOf(s.to);
    if (a < 0 || b < 0) return [];
    const [from, to] = a <= b ? [a, b] : [b, a];
    return [{ from: from - 0.5, to: to + 0.5, name: s.text?.trim() ?? "", fill: SPAN_FILL }];
  });
}

export function withSpans<T extends { series?: unknown; grid?: unknown; xAxis?: unknown; dataZoom?: unknown }>(option: T, categories: readonly string[], spans: readonly ChartSpan[] | undefined): T {
  return withAreas(option, categories, spanAreas(spans, categories), SPANS_SERIES);
}

/**
 * GRA-NOTE-003: one year highlighted: every bar in the other years faded, the year's own bars as they were. Lines
 * and a year not on the axis leave the option unchanged.
 */
export function withHighlight<T extends { series?: unknown }>(option: T, categories: readonly string[], at: string | undefined): T {
  const j = at ? categories.indexOf(at) : -1;
  if (j < 0 || !Array.isArray(option.series)) return option;
  const series = (option.series as Loose[]).map((s) => {
    if (s.type !== "bar" || s.silent === true || !Array.isArray(s.data)) return s;
    const data = (s.data as unknown[]).map((d, i) => {
      if (i === j || d === null) return d;
      const item = d !== null && typeof d === "object" && !Array.isArray(d) ? (d as Loose) : { value: d };
      return { ...item, itemStyle: { ...((item.itemStyle as Loose | undefined) ?? {}), opacity: FADED } };
    });
    return { ...s, data };
  });
  return { ...option, series };
}
