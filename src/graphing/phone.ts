/**
 * Phone chart rules (GRA-PHONE-001 to 004): under 700 px wide, easy to read beats full detail. A chart shows
 * its few largest series and Other, larger text, no data labels on every bar, at most five year labels,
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
/** Text sizes on a phone (px): title, axis and legend labels. */
export const PHONE_FONT = { title: 17, label: 13 } as const;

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
