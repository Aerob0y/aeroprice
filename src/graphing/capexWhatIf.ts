/**
 * Capex what-if (catalogue C31, issue #52): the average price per passenger of a version and of the same version with
 * capex projects or groups moved, scaled or removed. Pure. The runs are the engine's mixed runs (ENG-015) with
 * `capex` edits (CALC-WHATIF-001), run in the background without saving; this file says which runs to ask for and
 * turns their results into line data and a change per year.
 */
import DecimalBase from "decimal.js";
import type { ChartData } from "../contracts/chart.js";
import type { CapexEdit, RunMix } from "../contracts/run.js";
import type { Table } from "../contracts/table.js";
import { averagePriceMeasure, valueIn } from "./bridge.js";

const Exact = DecimalBase.clone({ precision: 80, toExpNeg: -80, toExpPos: 80 });

export const WHAT_IF = "What-if";

/** The groups and projects of a version's capex (from `input:capex`), sorted, for the what-if picker. */
export function capexTargets(capex: Table | undefined, version: string): { groups: string[]; projects: string[] } {
  if (!capex) return { groups: [], projects: [] };
  const rows = capex.rows.filter((r) => !capex.columns.some((c) => c.name === "Version") || String(r.Version) === version);
  const of = (col: string) => (capex.columns.some((c) => c.name === col) ? [...new Set(rows.map((r) => r[col]).filter((v) => v !== null && v !== undefined).map(String))].sort() : []);
  return { groups: of("Group"), projects: of("Project") };
}

/** GRA-WHATIF-001: the version's own run, then the same version with the edits. */
export function whatIfRuns(version: string, edits: readonly CapexEdit[]): RunMix[] {
  return [{ base: version }, { base: version, capex: [...edits] }];
}

export interface WhatIfData {
  /** One line per run: the version's own (named after it) and "What-if". */
  lines: ChartData;
  /** Per year, the what-if's price less the version's own, exact. */
  change: { fy: string; value: string }[];
}

/** GRA-WHATIF-002: the two runs' average price per passenger by year, and the change, in the version's own years. */
export function whatIfData(version: string, results: readonly Readonly<Record<string, Table>>[]): WhatIfData {
  if (results.length !== 2) throw new Error("The capex what-if needs two runs");
  const own = results[0]!.average_price;
  if (!own) throw new Error(`${version}: no average_price result`);
  const years = [...new Set(own.rows.map((r) => String(r.FY)))].sort();
  const base = years.map((fy) => valueIn(results[0]!, averagePriceMeasure(fy), version));
  const next = years.map((fy) => valueIn(results[1]!, averagePriceMeasure(fy), WHAT_IF));
  return {
    lines: {
      categories: years,
      series: [
        { name: version, values: base.map((v) => v.toString()) },
        { name: WHAT_IF, values: next.map((v) => v.toString()) },
      ],
      seriesColumn: "Run",
      versions: null,
      unit: "$ per passenger",
    },
    change: years.map((fy, i) => ({ fy, value: next[i]!.minus(base[i]!).toString() })),
  };
}

/** True when an edit list changes nothing (no edits, or only unchanged ones). */
export const noEdits = (edits: readonly CapexEdit[]) => !edits.some((e) => e.remove || e.shiftYears || (e.scale !== undefined && !new Exact(e.scale).eq(1)));
