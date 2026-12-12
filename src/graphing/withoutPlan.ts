/**
 * Prices with and without the capital plan (catalogue C33, issue #39). Pure.
 *
 * Two runs of the chosen version: its own, and the same version with its whole capex plan removed, the "remove whole
 * plan" run of the price effect view (C32, `effectRuns`) built from `capex` remove edits (CALC-WHATIF-001).
 */
import DecimalBase from "decimal.js";
import type { CapexEdit, RunMix } from "../contracts/run.js";
import type { Table } from "../contracts/table.js";
import { effectRuns } from "./capexEffect.js";
import { whatIfData, type WhatIfData } from "./capexWhatIf.js";

const Exact = DecimalBase.clone({ precision: 80, toExpNeg: -80, toExpPos: 80 });

export const WITHOUT_PLAN = "Without capital plan";

const blank = (v: unknown) => v === null || v === undefined || String(v).trim() === "";

/**
 * GRA-NOPLAN-001: the edits that remove every capex row of a version: each group, then each project whose rows have
 * no group (so no edit names a row an earlier one already removed). Empty when the version has no capex.
 */
export function wholePlanEdits(capex: Table | undefined, version: string): CapexEdit[] {
  if (!capex) return [];
  const has = (c: string) => capex.columns.some((x) => x.name === c);
  const rows = capex.rows.filter((r) => !has("Version") || String(r.Version) === version);
  const groups = has("Group") ? [...new Set(rows.filter((r) => !blank(r.Group)).map((r) => String(r.Group)))].sort() : [];
  const loose = has("Project") ? [...new Set(rows.filter((r) => !has("Group") || blank(r.Group)).filter((r) => !blank(r.Project)).map((r) => String(r.Project)))].sort() : [];
  return [
    ...effectRuns(version, "Group", groups)[1]?.capex ?? [],
    ...loose.map((name) => ({ column: "Project" as const, name, remove: true as const })),
  ];
}

/** GRA-NOPLAN-001: the version's own run and the version without its capital plan; nothing to run with no capex. */
export function withoutPlanRuns(version: string, edits: readonly CapexEdit[]): RunMix[] {
  return edits.length ? [{ base: version }, { base: version, capex: [...edits] }] : [];
}

export interface WithoutPlanData extends WhatIfData {
  /** Per year, what the capital plan adds: the version's price less the price without it, exact. */
  added: { fy: string; value: string }[];
}

/** GRA-NOPLAN-002: both runs' average price per passenger by year, and what the plan adds (with less without). */
export function withoutPlanData(version: string, results: readonly Readonly<Record<string, Table>>[]): WithoutPlanData {
  const d = whatIfData(version, results);
  return {
    lines: { ...d.lines, series: d.lines.series.map((s, i) => (i === 1 ? { ...s, name: WITHOUT_PLAN } : s)) },
    change: d.change,
    added: d.change.map((c) => ({ fy: c.fy, value: new Exact(c.value).negated().toString() })),
  };
}
