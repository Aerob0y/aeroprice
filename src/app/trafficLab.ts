/**
 * The trial Traffic page (UI-LAB-001 to 004): an experiment beside the Traffic story, kept apart from it so either can
 * change without the other. Three panels: settings on the left, the chosen version's chart in the middle, and a
 * comparison on the right that shows the compared-with version's own chart or the difference between the two.
 * This file holds the page's rules; `components/TrafficLab.tsx` draws it.
 */
import type { ChartData, ChartSpec } from "../contracts/chart.js";

/** How the comparison panel shows the compared-with version (UI-LAB-002). */
export type CompareMode = "forecast" | "difference";

/** One chart on the trial page's list: what it reads and how it starts. */
export interface LabChart {
  id: string;
  /** The name in the chart list. */
  name: string;
  /** The question it answers, shown over the chart. */
  question: string;
  node: string;
  measure: string;
  series: string | null;
  type: ChartSpec["type"];
  /** Every version as its own line: the comparison panel has nothing to add (UI-LAB-002). */
  allVersions?: boolean;
  /** Starting filters beyond the version. */
  filters?: Record<string, string[]>;
}

/** The trial page's charts, in reading order (UI-LAB-001). "Change by market" is the comparison panel's Difference. */
export const LAB_CHARTS: readonly LabChart[] = [
  { id: "pax", name: "Passengers by market", question: "What are passenger numbers forecast to be?", node: "input:traffic", measure: "Passengers", series: "Market", type: "stacked" },
  { id: "airline", name: "Passengers by airline", question: "Which airlines carry them?", node: "input:traffic", measure: "Passengers", series: "Airline", type: "stacked" },
  { id: "movements", name: "Movements by market", question: "How are aircraft movements changing?", node: "input:traffic", measure: "Movements", series: "Market", type: "stacked" },
  { id: "aircraft", name: "Movements by aircraft type", question: "What aircraft are being used?", node: "input:traffic", measure: "Movements", series: "Aircraft", type: "stacked" },
  { id: "weight", name: "Landed weight", question: "How much weight lands, by weight band?", node: "input:traffic", measure: "MCTOW", series: "Weight band", type: "stacked" },
  { id: "volumes", name: "Charge volumes", question: "What volumes are the charges set on?", node: "charge_volumes", measure: "", series: null, type: "stacked", filters: { Basis: ["Passengers"] } },
  { id: "forecasts", name: "All forecasts", question: "How do the forecasts compare?", node: "input:traffic", measure: "Passengers", series: "Version", type: "line", allVersions: true },
];

export function labChart(id: string): LabChart {
  return LAB_CHARTS.find((c) => c.id === id) ?? LAB_CHARTS[0]!;
}

/**
 * A list chart's starting spec, on the dataset's own default (`base`): the chart's measure, split and type, with no
 * version filter (the page sets it) and no dashed baseline (the comparison panel takes its place).
 */
export function labStartSpec(chart: LabChart, base: ChartSpec, measures: readonly string[]): ChartSpec {
  const { baseline: _b, compare: _c, ...rest } = base;
  const { Version: _v, ...filters } = base.filters;
  return {
    ...rest,
    id: `${chart.node}:lab:${chart.id}`,
    title: chart.name,
    measure: chart.measure && measures.includes(chart.measure) ? chart.measure : base.measure,
    series: chart.measure ? chart.series : base.series,
    drill: chart.measure ? null : base.drill,
    type: chart.type,
    filters: { ...filters, ...(chart.filters ?? {}) },
  };
}

/** The middle panel's spec: the chart for the chosen version alone (an all-versions chart keeps every version). */
export function mainSpec(spec: ChartSpec, chart: LabChart, version: string, hasVersions: boolean): ChartSpec {
  const { baseline: _b, compare: _c, ...rest } = spec;
  if (chart.allVersions || !hasVersions) return rest;
  return { ...rest, filters: { ...spec.filters, Version: [version] } };
}

/**
 * The right panel's spec (UI-LAB-002): the same chart, with the same settings, for the compared-with version
 * ("forecast"), or the chosen version less the compared-with one ("difference"). Null when there is nothing to compare:
 * no compared-with version, the same version twice, no versions in the data, or a chart that already shows every version.
 */
export function compareSpec(spec: ChartSpec, chart: LabChart, pick: { version: string; baseline: string | null }, mode: CompareMode, hasVersions: boolean): ChartSpec | null {
  if (chart.allVersions || !hasVersions || !pick.baseline || pick.baseline === pick.version) return null;
  const { baseline: _b, compare: _c, ...rest } = spec;
  if (mode === "forecast") return { ...rest, title: `${spec.title}: ${pick.baseline}`, filters: { ...spec.filters, Version: [pick.baseline] } };
  return {
    ...rest,
    title: `${spec.title}: change`,
    filters: { ...spec.filters, Version: [pick.version] },
    compare: { baseline: pick.baseline, mode: "difference" },
    // A change reads as side-by-side bars either side of zero; stacks and areas of gains and losses do not.
    type: spec.type === "line" ? "line" : "bar",
  };
}

/**
 * The comparison chart's data coloured like the middle chart's (UI-LAB-002): each series keeps its colour on both
 * sides, whichever series the comparison has.
 */
export function sameColours(data: ChartData, like: ChartData | null): ChartData {
  if (!like) return data;
  const groups = like.domain?.groups ?? like.series.map((s) => s.group ?? s.name);
  const extra = data.series.map((s) => s.group ?? s.name).filter((g) => !groups.includes(g));
  return { ...data, domain: { groups: [...groups, ...extra], versions: data.domain?.versions ?? like.domain?.versions ?? [] } };
}

/** Why the comparison panel is empty, in words; null when it has a chart. */
export function compareGap(chart: LabChart, pick: { version: string; baseline: string | null }, hasVersions: boolean): string | null {
  if (!hasVersions) return "This data has no versions to compare.";
  if (chart.allVersions) return "This chart already shows every forecast.";
  if (!pick.baseline || pick.baseline === pick.version) return "Choose a version to compare with on the left.";
  return null;
}

/** The highest and lowest point a chart reaches as drawn: stacks add their positive and negative parts by category. */
export function extent(data: ChartData, type: ChartSpec["type"]): { min: number; max: number } {
  let min = 0;
  let max = 0;
  const stacked = type === "stacked" || type === "area";
  data.categories.forEach((_, i) => {
    let up = 0;
    let down = 0;
    for (const s of data.series) {
      const raw = s.values[i];
      if (raw === null || raw === undefined) continue;
      const v = Number(raw);
      if (stacked) {
        if (v >= 0) up += v;
        else down += v;
      } else {
        up = Math.max(up, v);
        down = Math.min(down, v);
      }
    }
    max = Math.max(max, up);
    min = Math.min(min, down);
  });
  return { min, max };
}

/** A round number at or beyond `v`, away from zero: 1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6 or 8 times a power of ten. */
export function roundUp(v: number): number {
  if (v === 0 || !Number.isFinite(v)) return 0;
  const sign = v < 0 ? -1 : 1;
  const a = Math.abs(v);
  let power = 1;
  while (power * 10 <= a) power *= 10;
  while (power > a) power /= 10;
  const step = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((m) => m * power >= a * (1 - 1e-12))!;
  return sign * step * power;
}

/**
 * One value axis for the middle and right charts when the right shows the compared-with forecast (UI-LAB-003), so the
 * same height means the same number on both; null when either chart is missing.
 */
export function sharedAxis(a: ChartData | null, b: ChartData | null, type: ChartSpec["type"]): { min: number; max: number } | null {
  if (!a || !b) return null;
  const x = extent(a, type);
  const y = extent(b, type);
  return { min: roundUp(Math.min(x.min, y.min)), max: roundUp(Math.max(x.max, y.max)) };
}
