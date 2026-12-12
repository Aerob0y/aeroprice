/**
 * Decision summary (issue #33, GRA-DEC-SUM-001 to 003): the first Options step, a table of every pricing decision with
 * the chosen version's setting, the compared-with version's setting, and the change in average price per passenger it
 * causes. Pure. Attribution is one decision at a time: the chosen version is re-priced (a mixed run, ENG-015) with only
 * that decision taken from the compared-with version, and the decision's change is the chosen version's price less
 * that run's. What the rows do not explain (other inputs, and decisions acting together) is one more row, so the
 * column adds exactly from the compared-with version's price to the chosen version's.
 */
import DecimalBase from "decimal.js";
import type { RunMix } from "../contracts/run.js";
import type { Table } from "../contracts/table.js";
import { averagePriceMeasure, valueIn } from "./bridge.js";
import { DECISIONS, switchSetting } from "./decisions.js";

const Exact = DecimalBase.clone({ precision: 80, toExpNeg: -80, toExpPos: 80 });

/** How a decision is set: a switch of parameters, a pricing assumption, or which version's dataset is used. */
export type SummaryHow =
  | { kind: "switch"; names: readonly string[] }
  | { kind: "pricing"; key: "priceEscalation" | "pricingPeriods" }
  | { kind: "dataset"; dataset: "traffic" | "capex" | "allocators" };

export interface SummaryDecision {
  id: string;
  /** The row's name in the table. */
  label: string;
  how: SummaryHow;
}

/** The decisions summarised, in table order (GRA-DEC-SUM-001). */
export const SUMMARY_DECISIONS: readonly SummaryDecision[] = [
  { id: "priceEscalation", label: "Price escalation", how: { kind: "pricing", key: "priceEscalation" } },
  { id: "priceRise", label: "Tilt", how: { kind: "switch", names: DECISIONS.priceRise.switches } },
  { id: "tilt", label: "Asset profile", how: { kind: "switch", names: DECISIONS.tilt.switches } },
  { id: "pricingPeriods", label: "Pricing periods", how: { kind: "pricing", key: "pricingPeriods" } },
  { id: "traffic", label: "Traffic forecast", how: { kind: "dataset", dataset: "traffic" } },
  { id: "capex", label: "Capital plan", how: { kind: "dataset", dataset: "capex" } },
  { id: "wipReturn", label: "WIP return", how: { kind: "switch", names: DECISIONS.wipReturn.switches } },
  { id: "revaluation", label: "Revaluation", how: { kind: "switch", names: DECISIONS.revaluation.switches } },
  { id: "allocators", label: "Allocation rules", how: { kind: "dataset", dataset: "allocators" } },
  { id: "wacc", label: "WACC", how: { kind: "switch", names: DECISIONS.wacc.switches } },
];

/** A version's pricing assumptions as its mixed runs use them (saved scenario, else model settings). */
export type PricingOf = (version: string) => Readonly<Record<string, string | number | undefined>>;

export interface SummaryRow {
  id: string;
  label: string;
  /** The chosen version's setting, in words. */
  chosen: string;
  /** The compared-with version's setting, in words; "" with no compared-with version. */
  compared: string;
  /** Whether the two versions set it differently (always false with no compared-with version). */
  differs: boolean;
}

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v));

/** Digits grouped in threes, without the locale (the same in every browser). */
function grouped(n: InstanceType<typeof Exact>): string {
  const [whole, frac] = n.abs().toFixed(0).split(".");
  const g = whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${n.isNegative() ? "-" : ""}${g}${frac ? `.${frac}` : ""}`;
}

/** A version's resolved rows of an input node, as one comparable key (order and the Version column ignored). */
function rowsKey(table: Table | undefined, version: string): string {
  if (!table) return "";
  return table.rows
    .filter((r) => text(r.Version) === version)
    .map((r) => JSON.stringify(Object.keys(r).filter((k) => k !== "Version").sort().map((k) => [k, r[k]])))
    .sort()
    .join("\n");
}

/** A dataset decision in words: traffic as passengers in its last year, capex as its total, allocation by version. */
function datasetWords(dataset: string, table: Table | undefined, version: string): string {
  const rows = (table?.rows ?? []).filter((r) => text(r.Version) === version);
  if (!rows.length) return "none loaded";
  if (dataset === "traffic") {
    const years = [...new Set(rows.filter((r) => r.Passengers !== null && r.Passengers !== undefined).map((r) => text(r.FY)))].sort();
    const last = years.at(-1);
    if (!last) return `${version}'s forecast`;
    const pax = rows.filter((r) => text(r.FY) === last).reduce((t, r) => t.plus(text(r.Passengers) || "0"), new Exact(0));
    return `${version}'s forecast: ${grouped(pax)} passengers in ${last}`;
  }
  if (dataset === "capex") {
    const unit = table?.columns.find((c) => c.name === "Amount")?.unit ?? "";
    const total = rows.reduce((t, r) => t.plus(text(r.Amount) || "0"), new Exact(0));
    const thousands = /000$/.test(unit);
    const words = thousands ? `$${total.div(1000).toDecimalPlaces(1, DecimalBase.ROUND_HALF_UP).toFixed(1)}m` : `${grouped(total)}${unit ? ` ${unit}` : ""}`;
    return `${version}'s plan: ${words} in all`;
  }
  return `${version}'s rules`;
}

function pricingWords(key: string, value: string | number | undefined): string {
  if (value === undefined || value === "") return "not set";
  if (key === "priceEscalation") return value === "CPI" ? "with CPI" : value === "Flat" ? "flat (no CPI)" : String(value);
  return String(value);
}

/**
 * GRA-DEC-SUM-001: one row per decision with each version's setting in words: a switch as its parameters ("none set"
 * when none is), a pricing assumption as the version's value, and a dataset as the version's own data (traffic with
 * passengers in its last year, capex with its total). A decision differs when the switch's words, the pricing value
 * or the version's resolved rows of the dataset differ.
 */
export function summaryRows(results: Readonly<Record<string, Table>>, pricing: PricingOf, chosen: string, compared: string | null): SummaryRow[] {
  const b = compared && compared !== chosen ? compared : null;
  return SUMMARY_DECISIONS.map((d) => {
    const words = (v: string): { words: string; key: string } => {
      switch (d.how.kind) {
        case "switch": {
          const s = switchSetting(results["input:parameters"], v, [...d.how.names]);
          return { words: s || "none set", key: s };
        }
        case "pricing": {
          const value = pricing(v)[d.how.key];
          return { words: pricingWords(d.how.key, value), key: text(value) };
        }
        case "dataset": {
          const t = results[`input:${d.how.dataset}`];
          return { words: datasetWords(d.how.dataset, t, v), key: rowsKey(t, v) };
        }
      }
    };
    const a = words(chosen);
    if (!b) return { id: d.id, label: d.label, chosen: a.words, compared: "", differs: false };
    const c = words(b);
    const differs = a.key !== c.key;
    // Data that is the same in both reads the same, whichever version it is named after.
    return { id: d.id, label: d.label, chosen: a.words, compared: differs || d.how.kind !== "dataset" ? c.words : a.words, differs };
  });
}

export interface SummaryRun {
  /** The decision the run takes from the compared-with version; "chosen" and "compared" for the two versions alone. */
  id: string;
  mix: RunMix;
}

/**
 * GRA-DEC-SUM-002: the runs: the chosen version alone, then for each decision it sets differently the chosen version
 * with only that decision from the compared-with version (a switch's rows, CALC-SWITCH-001; a pricing assumption as an
 * override; a dataset from that version), then the compared-with version alone. Each run is labelled.
 */
export function summaryRuns(rows: readonly SummaryRow[], pricing: PricingOf, chosen: string, compared: string): SummaryRun[] {
  const runs: SummaryRun[] = [{ id: "chosen", mix: { base: chosen, label: chosen } }];
  for (const r of rows) {
    if (!r.differs) continue;
    const d = SUMMARY_DECISIONS.find((x) => x.id === r.id)!;
    const label = `${chosen} with ${d.label.toLowerCase()} from ${compared}`;
    if (d.how.kind === "switch") runs.push({ id: d.id, mix: { base: chosen, label, switch: { names: [...d.how.names], from: compared } } });
    else if (d.how.kind === "dataset") runs.push({ id: d.id, mix: { base: chosen, label, from: { [d.how.dataset]: compared } } });
    else {
      const value = pricing(compared)[d.how.key];
      if (value === undefined) continue;
      runs.push({ id: d.id, mix: { base: chosen, label, pricing: { [d.how.key]: value } as RunMix["pricing"] } });
    }
  }
  runs.push({ id: "compared", mix: { base: compared, label: compared } });
  return runs;
}

/** The row that holds what no single decision explains. */
export const OTHER_ROW = "Other inputs and decisions together";

export interface SummaryChanges {
  /** Change in average price per passenger by decision id, as exact decimal strings; absent for a decision set alike. */
  changes: Record<string, string>;
  /** The compared-with version's price less the sum of the rows: other inputs and interactions. */
  other: string;
  chosenPrice: string;
  comparedPrice: string;
  /** The chosen version's price less the compared-with version's. */
  total: string;
}

/**
 * GRA-DEC-SUM-003: the changes in one year: each decision's change is the chosen version's average price per
 * passenger less the price with only that decision from the compared-with version, so it reads as what the chosen
 * version's setting adds; "other" is the total change less the decisions' changes, so they add exactly to the total.
 */
export function summaryChanges(runs: readonly SummaryRun[], results: readonly Readonly<Record<string, Table>>[], fy: string): SummaryChanges {
  if (results.length !== runs.length) throw new Error("The decision summary needs one result per run");
  const measure = averagePriceMeasure(fy);
  const at = (id: string) => {
    const i = runs.findIndex((r) => r.id === id);
    if (i < 0) throw new Error(`The decision summary has no "${id}" run`);
    return valueIn(results[i]!, measure, runs[i]!.mix.label ?? id);
  };
  const a = at("chosen");
  const b = at("compared");
  const changes: Record<string, string> = {};
  let explained = new Exact(0);
  runs.forEach((r, i) => {
    if (r.id === "chosen" || r.id === "compared") return;
    const change = a.minus(valueIn(results[i]!, measure, r.mix.label ?? r.id));
    changes[r.id] = change.toString();
    explained = explained.plus(change);
  });
  const total = a.minus(b);
  return { changes, other: total.minus(explained).toString(), chosenPrice: a.toString(), comparedPrice: b.toString(), total: total.toString() };
}
