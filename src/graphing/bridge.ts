/**
 * Capex against passengers (C06) and the waterfall series names: which mixed runs (contract RunMix) the chart
 * needs, and how their results become chart data. Pure. The runs themselves are the engine's (ENG-015); the steps
 * here are differences of the runs' own results, a display transform like the change from baseline (C08), carried
 * at enough digits that they add up exactly.
 */
import DecimalBase from "decimal.js";
import type { ChartData } from "../contracts/chart.js";
import type { RunMix } from "../contracts/run.js";
import type { Table } from "../contracts/table.js";
import { naturalSort } from "./aggregate.js";

/** Enough digits that a difference of two 34-digit results is exact, so the effects add up exactly. */
const Exact = DecimalBase.clone({ precision: 80, toExpNeg: -80, toExpPos: 80 });
type Exact = InstanceType<typeof Exact>;

/** Names of the datasets that hold versions (a Version column), the ones a mix can take from another version. */
export function versionedDatasets(datasets: Readonly<Record<string, Table>>): string[] {
  return Object.keys(datasets)
    .filter((d) => d !== "versions" && datasets[d]!.columns.some((c) => c.name === "Version"))
    .sort();
}

export interface RunMeasure {
  node: string;
  measure: string;
  filters: Readonly<Record<string, string>>;
}

/** The average price per passenger for one year (C02 node `average_price`). */
export const averagePriceMeasure = (fy: string): RunMeasure => ({ node: "average_price", measure: "Average price", filters: { FY: fy } });

/** The measure's value in one run's results: the sum of the matching rows, exact. */
export function valueIn(results: Readonly<Record<string, Table>>, m: RunMeasure, run: string): Exact {
  const t = results[m.node];
  if (!t) throw new Error(`${run}: no ${m.node} result`);
  const rows = t.rows.filter((r) => Object.entries(m.filters).every(([c, v]) => String(r[c]) === v) && r[m.measure] !== null && r[m.measure] !== undefined);
  if (!rows.length) throw new Error(`${run}: no ${m.measure} in ${m.node} for ${Object.values(m.filters).join(", ")}`);
  return rows.reduce((t, r) => t.plus(String(r[m.measure])), new Exact(0));
}

export const BRIDGE_TOTAL = "Price";
export const BRIDGE_RISE = "Rise";
export const BRIDGE_FALL = "Fall";

/** The four cells of C06, in drawing order. */
export type CapexPaxCell = "this capex, this traffic" | "this capex, baseline traffic" | "baseline capex, this traffic" | "baseline capex, baseline traffic";
export const CAPEX_PAX_CELLS: readonly CapexPaxCell[] = ["this capex, this traffic", "this capex, baseline traffic", "baseline capex, this traffic", "baseline capex, baseline traffic"];

/** C06: the four runs {this, baseline capex} x {this, baseline traffic}, all on this version's other datasets. */
export function capexPaxRuns(version: string, baseline: string): { cell: CapexPaxCell; name: string; mix: RunMix }[] {
  const make = (capex: string, traffic: string) => {
    const from: Record<string, string> = {};
    if (capex !== version) from.capex = capex;
    if (traffic !== version) from.traffic = traffic;
    return { base: version, from };
  };
  return [
    { cell: "this capex, this traffic", name: `${version} capex, ${version} traffic`, mix: make(version, version) },
    { cell: "this capex, baseline traffic", name: `${version} capex, ${baseline} traffic`, mix: make(version, baseline) },
    { cell: "baseline capex, this traffic", name: `${baseline} capex, ${version} traffic`, mix: make(baseline, version) },
    { cell: "baseline capex, baseline traffic", name: `${baseline} capex, ${baseline} traffic`, mix: make(baseline, baseline) },
  ];
}

/** One measure by FY from one run (a single version's results), exact sums. */
function byYear(results: Readonly<Record<string, Table>>, node: string, measure: string): Map<string, Exact> {
  const out = new Map<string, Exact>();
  for (const r of results[node]?.rows ?? []) {
    if (r[measure] === null || r[measure] === undefined) continue;
    const fy = String(r.FY);
    out.set(fy, (out.get(fy) ?? new Exact(0)).plus(String(r[measure])));
  }
  return out;
}

export const PASSENGER_EFFECT = "Passenger effect";
export const CAPEX_EFFECT = "Capex effect";

/**
 * C06: the average price per passenger by FY in each of the four runs (one series per cell, named by its versions)
 * and, by FY, the passenger effect = (this capex, this traffic) less (this capex, baseline traffic) and the capex
 * effect = (this capex, this traffic) less (baseline capex, this traffic) (GRC-06a).
 */
export function capexPaxData(runs: readonly { cell: CapexPaxCell; name: string }[], results: readonly Readonly<Record<string, Table>>[]): { lines: ChartData; effects: ChartData } {
  const cells = new Map(runs.map((r, i) => [r.cell, { name: r.name, years: byYear(results[i] ?? {}, "average_price", "Average price") }]));
  const categories = [...new Set([...cells.values()].flatMap((c) => [...c.years.keys()]))].sort(naturalSort);
  const lines: ChartData = {
    categories,
    series: CAPEX_PAX_CELLS.filter((c) => cells.has(c)).map((c) => ({ name: cells.get(c)!.name, values: categories.map((fy) => cells.get(c)!.years.get(fy)?.toString() ?? null) })),
    seriesColumn: "Run",
    versions: null,
  };
  const cell = (c: CapexPaxCell, fy: string) => cells.get(c)?.years.get(fy);
  const effect = (other: CapexPaxCell) =>
    categories.map((fy) => {
      const own = cell("this capex, this traffic", fy), o = cell(other, fy);
      return own === undefined || o === undefined ? null : own.minus(o).toString();
    });
  const effects: ChartData = {
    categories,
    series: [
      { name: PASSENGER_EFFECT, values: effect("this capex, baseline traffic") },
      { name: CAPEX_EFFECT, values: effect("baseline capex, this traffic") },
    ],
    seriesColumn: "Effect",
    versions: null,
  };
  return { lines, effects };
}
