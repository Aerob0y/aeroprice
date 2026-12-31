/**
 * Phone chart rules (GRA-PHONE-001 to 004): under 700 px wide, easy to read beats full detail. A chart shows
 * its few largest series and Other, larger text, no data labels on every bar, at most five year labels,
 * and a short legend below. Pure, so the rules can be tested without a browser.
 */
import { NOTES_SERIES, SPANS_SERIES } from "./notes.js";
import type { ChartData } from "../contracts/chart.js";
import { isRate } from "./units.js";

/** Screens narrower than this take the phone rules (the same break as the phone layout, GRA-FLT-005). */
export const PHONE_WIDTH = 700;
/** Series kept on a phone, counting Other: the three largest and Other. */
export const PHONE_SERIES = 4;
/** Year labels along the axis on a phone, at most. */
export const PHONE_TICKS = 5;
/** Text sizes on a phone (px): title, axis and legend labels. */
export const PHONE_FONT = { title: 17, label: 13 } as const;

export const isPhone = (width: number) => width < PHONE_WIDTH;

const stacks = (type?: string) => type === "stacked" || type === "area";
/** Whether every series is a ratio that carries its two parts, so several can be worked as one. */
const pools = (data: ChartData) => data.aggregation?.kind === "ratio" && data.series.every((s) => s.ratioParts);

/**
 * Whether series may be folded into one "Other" (GRA-FOLD-001). Shares, rates and prices of different things do not add
 * up (ten pools at 90% are not 900%): they fold only when the chart stacks them, or when they carry the parts of their
 * ratio, so that Other is the ratio of them together.
 */
export function canFold(data: ChartData, type?: string): boolean {
  if (stacks(type) || pools(data)) return true;
  return !isRate(data.unit) && data.aggregation?.kind !== "none" && data.aggregation?.kind !== "ratio" && data.aggregation?.acrossSeries !== false;
}

/** The series left over as "Other (n)", one per version so versions are never added together: their sum, or the ratio of them together. */
export function otherSeries(data: ChartData, rest: ChartData["series"], count: number, type?: string): ChartData["series"] {
  const name = `Other (${count})`;
  const add = (vals: (string | null | undefined)[]) => {
    const filled = vals.filter((v): v is string => v !== null && v !== undefined);
    return filled.length ? String(filled.reduce((t, v) => t + Number(v), 0)) : null;
  };
  const asRatio = !stacks(type) && pools(data);
  return [...new Set(rest.map((s) => s.version))].map((version) => {
    const part = rest.filter((s) => s.version === version);
    const own = version === undefined ? { name } : { name: data.seriesColumn ? `${name} (${version})` : version, group: name, version };
    if (!asRatio) return { ...own, values: data.categories.map((_, i) => add(part.map((s) => s.values[i]))) };
    const scale = part[0]!.ratioParts!.scale;
    const numerator = data.categories.map((_, i) => add(part.map((s) => s.ratioParts!.numerator[i])));
    const denominator = data.categories.map((_, i) => add(part.map((s) => s.ratioParts!.denominator[i])));
    const values = numerator.map((n, i) => (n === null || Number(denominator[i] ?? 0) === 0 ? null : String((Number(n) * scale) / Number(denominator[i]))));
    return { ...own, values, ratioParts: { numerator, denominator, scale } };
  });
}

const groupOf = (s: ChartData["series"][number]) => s.group ?? s.name;
const num = (v: string | null | undefined) => (v === null || v === undefined ? 0 : Number(v));

/**
 * The few largest series and Other (GRA-PHONE-001): series groups ranked by their total size (absolute, in the chosen
 * version, every version when none is chosen), the largest `max - 1` kept and the rest added into "Other (n)", one per
 * version, so versions are never added together. With `max` groups or fewer, or series that cannot fold (`canFold`), the data is unchanged.
 */
export function phoneFold(data: ChartData, max = PHONE_SERIES, type?: string): ChartData {
  const groups = [...new Set(data.series.map(groupOf))];
  // Versions are never added together (GRA-PHONE-005): a chart with one series per version keeps the first few as they are.
  if (data.seriesColumn === "Version" && data.series.length > max) return { ...data, series: data.series.slice(0, max) };
  if (groups.length <= max || !canFold(data, type)) return data;
  const primary = data.versions?.primary;
  const size = new Map<string, number>();
  for (const s of data.series) {
    if (primary !== undefined && s.version !== undefined && s.version !== primary) continue;
    size.set(groupOf(s), (size.get(groupOf(s)) ?? 0) + s.values.reduce((t, v) => t + Math.abs(num(v)), 0));
  }
  const keep = new Set([...groups].sort((a, b) => (size.get(b) ?? 0) - (size.get(a) ?? 0) || groups.indexOf(a) - groups.indexOf(b)).slice(0, max - 1));
  const kept = data.series.filter((s) => keep.has(groupOf(s)));
  const rest = data.series.filter((s) => !keep.has(groupOf(s)));
  return { ...data, series: [...kept, ...otherSeries(data, rest, groups.length - keep.size, type)] };
}

/** The step between year labels so that at most `PHONE_TICKS` show (ECharts' interval: labels skipped between). */
export function tickInterval(categories: number, ticks = PHONE_TICKS): number {
  return categories <= ticks ? 0 : Math.ceil(categories / ticks) - 1;
}

type Loose = Record<string, unknown>;

/** No data labels on bars or points, nor totals over stacks: a small chart among several (UI-NEXT-028). A bridge keeps its few. */
export function noLabels<T extends object>(option: T): T {
  const o = option as unknown as Loose;
  if (!Array.isArray(o.series)) return option;
  const series = (o.series as Loose[]).filter((s) => !isTotal(s)).map((s) => ({
    ...s,
    label: { ...((s.label as Loose | undefined) ?? {}), show: (s.label as Loose | undefined)?.onPhone === true },
    ...(Array.isArray(s.data) ? { data: (s.data as unknown[]).map((d) => (d && typeof d === "object" && !Array.isArray(d) && "label" in d ? { ...(d as Loose), label: { show: false } } : d)) } : {}),
  }));
  return { ...o, series } as unknown as T;
}

const KEY_BOX = "path://M0,0H12V12H0Z", KEY_LINE = "path://M0,0H18V3H0Z", KEY_DASH = "path://M0,0H7V3H0ZM11,0H18V3H11Z";

/**
 * The key's marks by how each series is drawn (GRA-LEGEND-002): a box for bars and areas, a line for a line, a broken
 * line for a dashed one. Unchanged where the key is hidden or already has marks of its own.
 */
export function lineKeys<T>(option: T): T {
  const o = option as unknown as { legend?: Loose; series?: Loose[] };
  const legend = o.legend, series = Array.isArray(o.series) ? o.series : [];
  if (!legend || Array.isArray(legend) || legend.show === false || !Array.isArray(legend.data)) return option;
  const lines = series.filter((s) => s.type === "line" && !s.areaStyle);
  if (!lines.length) return option;
  const data = (legend.data as unknown[]).map((d) => {
    if (typeof d !== "string") return d;
    const s = series.find((x) => x.name === d);
    if (!s) return d;
    const line = s.type === "line" && !s.areaStyle, kind = (s.lineStyle as Loose | undefined)?.type;
    return { name: d, icon: !line ? KEY_BOX : kind && kind !== "solid" ? KEY_DASH : KEY_LINE };
  });
  return { ...option, legend: { ...legend, itemWidth: 18, data } } as T;
}
const isTotal = (s: Loose) => s.silent === true && /^Total( \(.*\))?$/.test(String(s.name));

/**
 * The house-rule chart option adjusted for a phone (GRA-PHONE-003, GRA-PHONE-004): larger title and labels, the
 * subtitle cut to its unit, no data labels on bars or points (totals over stacks dropped) but a bridge's and a pricing period's price, at most five
 * year labels, four value gridlines, the legend below in larger text (on the page a line that slides, GRA-PHONE-004), and no zoom toolbar.
 */
export function phoneOption<T extends object>(option: T, categories: number): T {
  const o = option as unknown as Loose;
  const title = (o.title ?? {}) as Loose;
  const legend = (o.legend ?? {}) as Loose;
  const xAxis = (o.xAxis ?? {}) as Loose;
  const yAxis = (o.yAxis ?? {}) as Loose;
  const grid = (o.grid ?? {}) as Loose;
  // Notes and shaded spans of years are left out too (GRA-NOTE-001, 002).
  const series = ((o.series ?? []) as Loose[]).filter((s) => !isTotal(s) && s.name !== NOTES_SERIES && s.name !== SPANS_SERIES).map((s) => ({
    ...s,
    label: { ...((s.label as Loose | undefined) ?? {}), show: (s.label as Loose | undefined)?.onPhone === true },
    // Labels set on single points (a price at each period start, a callout) go too.
    ...(Array.isArray(s.data) ? { data: (s.data as unknown[]).map((d) => (d && typeof d === "object" && !Array.isArray(d) && "label" in d && ((d as Loose).label as Loose | undefined)?.onPhone !== true ? { ...(d as Loose), label: { show: false } } : d)) } : {}),
    ...(s.markPoint ? { markPoint: { ...(s.markPoint as Loose), label: { show: false } } } : {}),
    // The shading of the actual years stays; its words would sit on the axis (GRA-PHONE-005).
    ...(s.markArea && Array.isArray((s.markArea as Loose).data) ? { markArea: { ...(s.markArea as Loose), data: ((s.markArea as Loose).data as Loose[][]).map((pair) => pair.map((end) => (end.label ? { ...end, label: { ...(end.label as Loose), show: false } } : end))) } } : {}),
  }));
  const legendShown = legend.show !== false;
  return {
    ...o,
    title: {
      ...title,
      textStyle: { ...((title.textStyle as Loose | undefined) ?? {}), fontSize: PHONE_FONT.title },
      subtext: String(title.subtext ?? "").split(" · ")[0] ?? "",
      subtextStyle: { ...((title.subtextStyle as Loose | undefined) ?? {}), fontSize: PHONE_FONT.label },
    },
    legend: legendShown
      ? { ...legend, type: "plain", bottom: 0, left: 0, itemWidth: 14, itemHeight: 14, textStyle: { ...((legend.textStyle as Loose | undefined) ?? {}), fontSize: PHONE_FONT.label } }
      : legend,
    toolbox: { show: false },
    grid: { ...grid, top: 64, bottom: legendShown ? 44 : 12 },
    xAxis: Array.isArray(o.xAxis) ? o.xAxis : phoneAxis(xAxis, categories),
    yAxis: Array.isArray(o.yAxis) ? o.yAxis : phoneAxis(yAxis, categories, true),
    series,
  } as unknown as T;
}

/** One axis on a phone: larger labels; a category axis along the foot shows at most five labels, the last inside the chart, one down the side every name with room; a value axis four gridlines. */
function phoneAxis(axis: Loose, categories: number, down = false): Loose {
  const label = { ...((axis.axisLabel as Loose | undefined) ?? {}), fontSize: PHONE_FONT.label };
  return axis.type === "category"
    ? { ...axis, axisLabel: { ...label, interval: down ? 0 : tickInterval(categories), hideOverlap: true, ...(down ? {} : { alignMaxLabel: "right" }) } }
    : { ...axis, splitNumber: 4, axisLabel: label };
}
