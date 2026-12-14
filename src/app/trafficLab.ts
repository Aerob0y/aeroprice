/**
 * The trial Traffic page (UI-LAB-001 to 004): an experiment beside the Traffic story, kept apart from it so either can
 * change without the other. Three panels: settings on the left, the chosen version's chart in the middle, and a
 * comparison on the right that shows the compared-with version's own chart or the difference between the two.
 * This file holds the page's rules; `components/TrafficLab.tsx` draws it.
 */
import { isFreeChart, type ChartData, type ChartSpec, type KeyChart } from "../contracts/chart.js";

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

/** What the right panel shows: nothing, the compared-with forecast, or the difference (UI-LAB-002). */
export type CompareChoice = "none" | CompareMode;

/** The part of a Key charts id that marks a view kept from the trial page, with its chart and comparison. */
const KEY = /:lab:([a-z]+):(none|forecast|difference):/;

/**
 * The page as it stands, kept as a Key chart (UI-LAB-005): the chart with its settings and the chosen version, and the
 * comparison as Key charts draws it, the compared-with version dashed ("forecast") or the difference. Its id names the
 * chart and the comparison so the page can open it again as it was.
 */
export function labKeyChart(spec: ChartSpec, chart: LabChart, pick: { version: string; baseline: string | null }, compare: CompareChoice, hasVersions: boolean, stamp: string, name = ""): ChartSpec {
  const main = mainSpec(spec, chart, pick.version, hasVersions);
  const other = compare === "none" ? null : compareSpec(spec, chart, pick, compare, hasVersions);
  const shown: CompareChoice = other ? compare : "none";
  const title = name.trim() || (isOwnTitle(spec, chart) ? spec.title : keyTitle(chart, pick, shown, hasVersions));
  const out: ChartSpec = { ...main, id: `${chart.node}:lab:${chart.id}:${shown}:${stamp}`, title };
  if (shown === "forecast" && pick.baseline) out.baseline = pick.baseline;
  if (shown === "difference" && other?.compare) return { ...out, compare: other.compare, type: other.type };
  return out;
}

/** The name a kept view gets when none is typed (UI-LAB-005): the chart and its versions. */
export function keyTitle(chart: LabChart, pick: { version: string; baseline: string | null }, shown: CompareChoice, hasVersions: boolean): string {
  if (chart.allVersions || !hasVersions) return chart.name;
  if (shown === "forecast") return `${chart.name}: ${pick.version} and ${pick.baseline}`;
  if (shown === "difference") return `${chart.name}: ${pick.version} less ${pick.baseline}`;
  return `${chart.name}: ${pick.version}`;
}

/** Whether the reader has given the chart a title of their own (UI-LAB-006). */
export function isOwnTitle(spec: ChartSpec, chart: LabChart): boolean {
  return spec.title.trim() !== "" && spec.title !== chart.name;
}

/**
 * The middle and right charts' titles (UI-LAB-006): the reader's own title as typed in the middle, and with the
 * compared-with version or "change" on the right; otherwise the chart's name with its versions.
 */
export function panelTitles(spec: ChartSpec, chart: LabChart, pick: { version: string; baseline: string | null }, mode: CompareMode, hasVersions: boolean): { main: string; other: string } {
  const own = isOwnTitle(spec, chart);
  const base = own ? spec.title : chart.name;
  const main = own ? spec.title : keyTitle(chart, pick, "none", hasVersions);
  const other = mode === "forecast" ? `${base}: ${pick.baseline ?? ""}` : own ? `${base}: change from ${pick.baseline ?? ""}` : `${base}: ${pick.version} less ${pick.baseline ?? ""}`;
  return { main, other };
}

/** The trial page's own Key charts, in Key charts order: its storyline (UI-LAB-005). */
export function labStory(charts: readonly KeyChart[]): ChartSpec[] {
  return charts.filter((c): c is ChartSpec => isFreeChart(c) && KEY.test(c.id) && LAB_CHARTS.some((l) => l.id === KEY.exec(c.id)![1]));
}

/** How to put the page back as a kept view showed it: its chart, settings, versions and comparison. */
export function openLabKeyChart(entry: ChartSpec, start: { version: string; baseline: string | null }): { chartId: string; compare: CompareChoice; pick: { version: string; baseline: string | null }; spec: ChartSpec } {
  const m = KEY.exec(entry.id);
  const chartId = m?.[1] ?? LAB_CHARTS[0]!.id;
  const compare = (m?.[2] ?? "none") as CompareChoice;
  const chart = labChart(chartId);
  const version = chart.allVersions ? start.version : (entry.compare ? (entry.filters.Version ?? []).find((v) => v !== entry.compare!.baseline) : entry.filters.Version?.[0]) ?? start.version;
  const baseline = entry.compare?.baseline ?? entry.baseline ?? (compare === "none" ? start.baseline : null);
  const { baseline: _b, compare: _c, ...rest } = entry;
  const { Version: _v, ...filters } = entry.filters;
  // A typed name stays as the chart's own title; the name made from the versions goes back to the chart's name.
  const made = keyTitle(chart, { version, baseline: baseline ?? null }, compare, true);
  const title = entry.title === made || entry.title === chart.name ? chart.name : entry.title;
  const spec: ChartSpec = { ...rest, id: `${chart.node}:lab:${chart.id}`, title, filters: chart.allVersions ? entry.filters : filters, type: compare === "difference" ? (chart.type) : entry.type };
  return { chartId, compare, pick: { version, baseline: baseline && baseline !== version ? baseline : null }, spec };
}

/** Where a storyline entry goes in the whole Key charts list when it moves up or down past its neighbour; null at an end. */
export function storyMove(charts: readonly KeyChart[], id: string, step: -1 | 1): number | null {
  const story = labStory(charts);
  const i = story.findIndex((c) => c.id === id);
  const neighbour = story[i + step];
  if (i < 0 || !neighbour) return null;
  return charts.findIndex((c) => c.id === neighbour.id);
}
