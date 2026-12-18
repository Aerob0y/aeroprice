/**
 * Charts that mix bars and lines (GRA-MIX-001..003): chosen series drawn as lines over the bars, chosen series on a
 * second value axis on the right, and the compared pricing's total drawn as a line over this pricing's bars. Pure,
 * so the changes can be tested without a browser; the chart components add them to the ECharts option.
 */
import Decimal from "decimal.js";
import type { ChartData } from "../contracts/chart.js";
import { totals } from "./totals.js";

type Loose = Record<string, unknown>;

/** The name of the compared pricing's total line. */
export const comparedLineName = (name: string) => `${name} (total)`;

/**
 * Bars named in `names` drawn as lines over the other series (GRA-MIX-001): out of their stack, with markers, on
 * top. Series that are already lines, and totals over the stacks, are left as they are.
 */
export function withLines<T extends { series?: unknown }>(option: T, names: readonly string[]): T {
  if (!names.length || !Array.isArray(option.series)) return option;
  const wanted = new Set(names);
  const series = (option.series as Loose[]).map((s) => {
    if (s.type !== "bar" || s.silent === true || !wanted.has(String(s.name))) return s;
    const { stack: _stack, stackStrategy: _strategy, barWidth: _width, barGap: _gap, barMaxWidth: _max, ...rest } = s;
    const colour = (s.itemStyle as Loose | undefined)?.color;
    return { ...rest, type: "line", z: 4, symbol: "circle", symbolSize: 6, lineStyle: { width: 2.5, ...(colour ? { color: colour } : {}) }, ...(colour ? { itemStyle: { color: colour } } : {}) };
  });
  return { ...option, series };
}

/**
 * Series named in `names` read against a second value axis on the right (GRA-MIX-002). The right axis copies the
 * left one's labels and draws no gridlines of its own; with no series named the option is unchanged.
 */
export function withRightAxis<T extends { series?: unknown; yAxis?: unknown }>(option: T, names: readonly string[]): T {
  if (!names.length || !Array.isArray(option.series)) return option;
  const wanted = new Set(names);
  if (!(option.series as Loose[]).some((s) => wanted.has(String(s.name)))) return option;
  const axes = Array.isArray(option.yAxis) ? (option.yAxis as Loose[]) : [(option.yAxis ?? {}) as Loose];
  const left = axes[0] ?? {};
  const right = { ...left, position: "right", splitLine: { show: false }, axisLine: { show: false } };
  const series = (option.series as Loose[]).map((s) => (wanted.has(String(s.name)) ? { ...s, yAxisIndex: 1 } : s));
  return { ...option, yAxis: [left, right, ...axes.slice(1)], series };
}

/**
 * The compared pricing's total in each category of this chart, as a dashed line over the bars (GRA-MIX-003).
 * Categories the compared chart does not have are left blank. Null data, or data with no totals, leaves the option
 * unchanged.
 */
export function withComparedLine<T extends { series?: unknown; legend?: unknown }>(option: T, categories: readonly string[], compared: ChartData | null, name: string): T {
  if (!compared || !Array.isArray(option.series)) return option;
  const byCategory = totals(compared).byCategory[0];
  if (!byCategory) return option;
  const at = new Map(compared.categories.map((c, i) => [c, byCategory.values[i] ?? null]));
  const values = categories.map((c) => { const v = at.get(c); return v === null || v === undefined ? null : Number(v); });
  if (values.every((v) => v === null)) return option;
  const line = {
    name: comparedLineName(name),
    type: "line",
    data: values,
    z: 5,
    symbol: "circle",
    symbolSize: 5,
    connectNulls: false,
    lineStyle: { width: 2, type: "dashed", color: "#30343B" },
    itemStyle: { color: "#30343B" },
  };
  const legend = option.legend as { show?: boolean; data?: unknown[] } | undefined;
  const withLegend = legend && legend.show !== false && Array.isArray(legend.data) ? { legend: { ...legend, data: [...legend.data, line.name] } } : {};
  return { ...option, series: [...(option.series as unknown[]), line], ...withLegend };
}

/** Series that are marks drawn over a chart, not numbers: pricing period bands, shaded years, notes, numbered points. */
const MARKS = new Set(["Pricing periods", "Shaded years", "Chart notes", "Numbered points"]);

/**
 * The chart's numbers for its Excel and CSV downloads with every line the chart draws that its data does not hold,
 * such as the compared pricing's total (GRA-MIX-004): one more series per such line, by category, so the download has
 * what the chart shows. Totals over stacks and marks are left out; a chart with nothing extra comes back unchanged.
 */
export function withDrawnSeries(data: ChartData, option: unknown): ChartData {
  const all = ((option as { series?: unknown } | null)?.series ?? []) as Loose[];
  if (!Array.isArray(all)) return data;
  const have = new Set(data.series.map((s) => s.name));
  const extra = all.flatMap((s) => {
    const name = String(s.name ?? "");
    if (!name || have.has(name) || s.silent === true || MARKS.has(name) || (s.type !== "line" && s.type !== "bar") || !Array.isArray(s.data)) return [];
    const values = data.categories.map((_, i) => {
      const d = (s.data as unknown[])[i];
      const v = d !== null && typeof d === "object" && !Array.isArray(d) ? (d as Loose).value : d;
      return v === null || v === undefined || v === "" || Array.isArray(v) || !Number.isFinite(Number(v)) ? null : String(v);
    });
    have.add(name);
    return values.some((v) => v !== null) ? [{ name, values }] : [];
  });
  return extra.length ? { ...data, series: [...data.series, ...extra] } : data;
}

/** The name of the per-passenger line. */
export const PER_PASSENGER = "Per passenger";

/**
 * How many dollars one unit of a chart's money is, for a per-passenger line in dollars: "$000" or "NZD000" is
 * 1000, "$m" a million, "$" one; null for anything that is not money (a count, a rate), which gets no per-passenger line.
 */
export function dollarsPerUnit(unit: string | null | undefined): number | null {
  const u = (unit ?? "").trim().split(/[\s,]/)[0] ?? "";
  // The model's own currency only: "$", "NZD" or "NZ$", in units, thousands ("000" or "k") or millions ("m").
  const m = /^(NZD|NZ\$|\$)(000|k|m)?$/i.exec(u);
  if (!m) return null;
  return !m[2] ? 1 : m[2].toLowerCase() === "m" ? 1_000_000 : 1000;
}

/**
 * The chart's total in each category per passenger, in dollars (GRA-MIX-005), exact: the total (the first version's,
 * as the bars show) times the dollars in one unit, over that year's passengers. A year with no passengers, or no
 * total, is blank.
 */
export function perPassengerValues(data: ChartData, passengers: ReadonlyMap<string, string>, dollars: number): (string | null)[] {
  const byCategory = totals(data).byCategory[0];
  return data.categories.map((c, i) => {
    const t = byCategory?.values[i] ?? null, p = passengers.get(c);
    if (t === null || p === undefined || new Decimal(p).isZero()) return null;
    return new Decimal(t).times(dollars).div(p).toString();
  });
}

/**
 * GRA-MIX-005: the per-passenger line on a right-hand axis of its own, labelled in dollars to two decimals. A right
 * axis already there is kept and the line gets a third, further right. No value to draw leaves the option unchanged.
 */
export function withPerPassenger<T extends { series?: unknown; yAxis?: unknown; legend?: unknown }>(option: T, values: readonly (string | null)[]): T {
  if (!Array.isArray(option.series) || values.every((v) => v === null)) return option;
  const axes = Array.isArray(option.yAxis) ? (option.yAxis as Loose[]) : [(option.yAxis ?? {}) as Loose];
  const own = { type: "value", position: "right", splitLine: { show: false }, axisLine: { show: false }, axisLabel: { color: "#64676C", formatter: (v: number) => `$${v.toFixed(2)}` } };
  const index = axes.length;
  const yAxis = [...axes, index === 1 ? own : { ...own, offset: 56 }];
  const line = {
    name: PER_PASSENGER,
    type: "line",
    yAxisIndex: index,
    data: values.map((v) => (v === null ? null : Number(v))),
    z: 5,
    symbol: "circle",
    symbolSize: 5,
    lineStyle: { width: 2, color: "#30343B" },
    itemStyle: { color: "#30343B" },
    tooltip: { valueFormatter: (v: unknown) => (v === null || v === undefined ? "–" : `$${Number(v).toFixed(2)} per passenger`) },
  };
  const legend = option.legend as { show?: boolean; data?: unknown[] } | undefined;
  const withLegend = legend && legend.show !== false && Array.isArray(legend.data) ? { legend: { ...legend, data: [...legend.data, PER_PASSENGER] } } : {};
  return { ...option, yAxis, series: [...(option.series as unknown[]), line], ...withLegend };
}
