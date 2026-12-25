/**
 * Phone chart rules (GRA-PHONE-001 to 004): under 700 px wide, easy to read beats full detail. A chart shows a headline
 * number first, its few largest series and Other, larger text, no data labels on every bar, at most five year labels,
 * and a short legend below. Pure, so the rules can be tested without a browser.
 */
import { NOTES_SERIES, SPANS_SERIES } from "./notes.js";
import type { ChartData } from "../contracts/chart.js";

/** Screens narrower than this take the phone rules (the same break as the phone layout, GRA-FLT-005). */
export const PHONE_WIDTH = 700;
/** Series kept on a phone, counting Other: the three largest and Other. */
export const PHONE_SERIES = 4;
/** Year labels along the axis on a phone, at most. */
export const PHONE_TICKS = 5;
/** Legend names are cut to this many characters with "…". */
export const PHONE_LEGEND_CHARS = 16;
/** Text sizes on a phone (px): title, axis and legend labels, headline number. */
export const PHONE_FONT = { title: 17, label: 13, headline: 26 } as const;

export const isPhone = (width: number) => width < PHONE_WIDTH;

const groupOf = (s: ChartData["series"][number]) => s.group ?? s.name;
const num = (v: string | null | undefined) => (v === null || v === undefined ? 0 : Number(v));

/**
 * The few largest series and Other (GRA-PHONE-001): series groups ranked by their total size (absolute, in the chosen
 * version, every version when none is chosen), the largest `max - 1` kept and the rest added into "Other (n)", one per
 * version, so versions are never added together. With `max` groups or fewer the data is unchanged.
 */
export function phoneFold(data: ChartData, max = PHONE_SERIES): ChartData {
  const groups = [...new Set(data.series.map(groupOf))];
  if (groups.length <= max) return data;
  const primary = data.versions?.primary;
  const size = new Map<string, number>();
  for (const s of data.series) {
    if (primary !== undefined && s.version !== undefined && s.version !== primary) continue;
    size.set(groupOf(s), (size.get(groupOf(s)) ?? 0) + s.values.reduce((t, v) => t + Math.abs(num(v)), 0));
  }
  const keep = new Set([...groups].sort((a, b) => (size.get(b) ?? 0) - (size.get(a) ?? 0) || groups.indexOf(a) - groups.indexOf(b)).slice(0, max - 1));
  const kept = data.series.filter((s) => keep.has(groupOf(s)));
  const rest = data.series.filter((s) => !keep.has(groupOf(s)));
  const name = `Other (${groups.length - keep.size})`;
  const versions = [...new Set(rest.map((s) => s.version))];
  const others = versions.map((version) => {
    const part = rest.filter((s) => s.version === version);
    const values = data.categories.map((_, i) => {
      const vals = part.map((s) => s.values[i]).filter((v): v is string => v !== null && v !== undefined);
      return vals.length ? String(vals.reduce((t, v) => t + Number(v), 0)) : null;
    });
    return version === undefined ? { name, values } : { name: data.seriesColumn ? `${name} (${version})` : version, values, group: name, version };
  });
  return { ...data, series: [...kept, ...others] };
}

/** A legend name cut short for a phone: at most `PHONE_LEGEND_CHARS` characters, ending "…" when cut. */
export function shortName(name: string, chars = PHONE_LEGEND_CHARS): string {
  return name.length <= chars ? name : `${name.slice(0, chars - 1).trimEnd()}…`;
}

/** The step between year labels so that at most `PHONE_TICKS` show (ECharts' interval: labels skipped between). */
export function tickInterval(categories: number, ticks = PHONE_TICKS): number {
  return categories <= ticks ? 0 : Math.ceil(categories / ticks) - 1;
}

export interface Headline {
  /** The last category with a value, e.g. "FY2037". */
  at: string;
  value: number;
  /** The first category with a value, and the change from it as a fraction, when there are two or more. */
  from?: { at: string; change: number | null };
}

/**
 * The headline number shown above a chart on a phone (GRA-PHONE-002): the chosen version's value in the last category
 * with one, on a chart along years (the stack total for stacked charts and a chart of one series; the largest series for lines
 * of several), and its change from the first category with one. Null when there is nothing to show.
 */
export function headline(data: ChartData, type: "bar" | "stacked" | "line" | "area"): Headline | null {
  const primary = data.versions?.primary;
  const own = data.series.filter((s) => primary === undefined || s.version === undefined || s.version === primary).filter((s) => s.version !== data.versions?.baseline || s.version === primary);
  if (!own.length || !data.categories.length) return null;
  // Only along years: a chart of pools, steps or projects has no first and last year to compare.
  if (!data.categories.every((c) => /^(FY)?\d{4}/.test(c))) return null;
  const add = type === "stacked" || type === "area" || new Set(own.map(groupOf)).size === 1;
  const at = (i: number): number | null => {
    const vals = own.map((s) => s.values[i]).filter((v): v is string => v !== null && v !== undefined);
    if (!vals.length) return null;
    return add ? vals.reduce((t, v) => t + Number(v), 0) : Math.max(...vals.map(Number));
  };
  // For lines of several series, follow the series largest in the last category, so first and last are the same line.
  let value: (i: number) => number | null = at;
  const lastIdx = [...data.categories.keys()].reverse().find((i) => at(i) !== null);
  if (lastIdx === undefined) return null;
  if (!add) {
    const lead = own.reduce((a, b) => (num(b.values[lastIdx]) > num(a.values[lastIdx]) ? b : a));
    value = (i) => (lead.values[i] === null || lead.values[i] === undefined ? null : Number(lead.values[i]));
  }
  const firstIdx = data.categories.findIndex((_, i) => value(i) !== null);
  const last = value(lastIdx)!;
  const h: Headline = { at: data.categories[lastIdx]!, value: last };
  if (firstIdx >= 0 && firstIdx < lastIdx) {
    const first = value(firstIdx)!;
    h.from = { at: data.categories[firstIdx]!, change: first === 0 ? null : (last - first) / Math.abs(first) };
  }
  return h;
}

type Loose = Record<string, unknown>;
const isTotal = (s: Loose) => s.silent === true && /^Total( \(.*\))?$/.test(String(s.name));

/**
 * The house-rule chart option adjusted for a phone (GRA-PHONE-003, GRA-PHONE-004): larger title and labels, the
 * subtitle cut to its unit, no data labels on bars or points (totals over stacks dropped), at most five year labels,
 * four value gridlines, a short wrapping legend below in larger text, and no zoom toolbar.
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
    label: { ...((s.label as Loose | undefined) ?? {}), show: false },
    // Labels set on single points (a price at each period start, a callout) go too.
    ...(Array.isArray(s.data) ? { data: (s.data as unknown[]).map((d) => (d && typeof d === "object" && !Array.isArray(d) && "label" in d ? { ...(d as Loose), label: { show: false } } : d)) } : {}),
    ...(s.markPoint ? { markPoint: { ...(s.markPoint as Loose), label: { show: false } } } : {}),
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
      ? { ...legend, type: "plain", bottom: 0, left: 0, itemWidth: 14, itemHeight: 14, textStyle: { ...((legend.textStyle as Loose | undefined) ?? {}), fontSize: PHONE_FONT.label }, formatter: (n: string) => shortName(typeof legend.formatter === "function" ? String((legend.formatter as (x: string) => unknown)(n)) : n) }
      : legend,
    toolbox: { show: false },
    grid: { ...grid, top: 64, bottom: legendShown ? 44 : 12 },
    xAxis: Array.isArray(o.xAxis) ? o.xAxis : phoneAxis(xAxis, categories),
    yAxis: Array.isArray(o.yAxis) ? o.yAxis : phoneAxis(yAxis, categories),
    series,
  } as unknown as T;
}

/** One axis on a phone: larger labels; a category axis shows at most five labels, a value axis four gridlines. */
function phoneAxis(axis: Loose, categories: number): Loose {
  const label = { ...((axis.axisLabel as Loose | undefined) ?? {}), fontSize: PHONE_FONT.label };
  return axis.type === "category"
    ? { ...axis, axisLabel: { ...label, interval: tickInterval(categories), hideOverlap: true } }
    : { ...axis, splitNumber: 4, axisLabel: label };
}

/**
 * A headline value with its unit in words (GRA-PHONE-002): money puts the dollar sign first ("$9.09 per passenger",
 * "$12.3m"), a percentage is already in the number, and other units follow it ("2.35 million passengers").
 */
export function headlineText(number: string, label: string): string {
  if (label === "%" || number.endsWith("%")) return number;
  if (label.startsWith("$")) return `$${number}${label.slice(1)}`;
  return `${number} ${label}`.trim();
}
