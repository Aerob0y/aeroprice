/**
 * Decision steps (GRA-DEC-001 to 004): a story step that puts the options for one pricing choice side by side. Version
 * based for now: the options are the priced versions that differ from the chosen version in that choice's switch (its
 * parameters), each drawn as its own line. Pure, so the choice of versions and the figures can be tested.
 */
import Decimal from "decimal.js";
import type { ChartData, ChartSpec } from "../contracts/chart.js";
import type { RunMix } from "../contracts/run.js";
import type { Table } from "../contracts/table.js";
import { aggregate, naturalSort } from "./aggregate.js";
import { pricedEndPoints, type VersionPick } from "./views.js";

export type DecisionId = "priceRise" | "tilt" | "wipReturn" | "revaluation" | "wacc";

export interface Decision {
  /** The parameters that make up the switch: a name matches itself and `<name>: <anything>` or `<name> <anything>`. */
  switches: string[];
  /** What the switch is, in words, for the legend table and the empty note. */
  what: string;
  /** Its name on the Pricing tab's Settings and What-if pages (UI-NAV-002). */
  label: string;
  /** The question its What-if answers. */
  question: string;
  /** How the setting reads when the version sets none (the engine's default). */
  unset: string;
  /** The charts drawn, one line per option. */
  charts: DecisionChart[];
}

export type DecisionChart = "averagePrice" | "averagePriceReal" | "revenue" | "assetBase";

export const DECISIONS: Record<DecisionId, Decision> = {
  wacc: { switches: ["WACC"], what: "the allowed return (WACC)", label: "WACC", question: "What if the allowed return (WACC) were different?", unset: "WACC not set", charts: ["revenue", "averagePrice", "assetBase"] },
  priceRise: { switches: ["Tilt"], what: "the price tilt (Tilt, Tilt: <charge>)", label: "Price tilt", question: "What if prices rose faster or slower each year, for the same revenue?", unset: "no tilt (default)", charts: ["averagePrice", "averagePriceReal"] },
  tilt: { switches: ["Asset profile"], what: "the asset charge profile (Asset profile: Straight, Tilted, Level or Indexed)", label: "Asset charge profile", question: "What if the asset charge were spread over the years differently?", unset: "Straight profile (default)", charts: ["revenue", "averagePrice", "assetBase"] },
  wipReturn: { switches: ["WIP return"], what: "the return on work in progress (WIP return)", label: "WIP return", question: "What if work in progress earned a return before it is commissioned?", unset: "WIP return off (default)", charts: ["revenue", "averagePrice", "assetBase"] },
  revaluation: { switches: ["Revalue", "Revaluation rate"], what: "revaluation (Revalue, Revaluation rate)", label: "Revaluation", question: "What if the asset base were not revalued each year?", unset: "revalued by CPI (default)", charts: ["assetBase", "revenue", "averagePrice"] },
};

/** The settings offered on the What-if page, in order (UI-NAV-005). */
export const WHAT_IF_SETTINGS: readonly DecisionId[] = ["wacc", "priceRise", "tilt", "wipReturn", "revaluation"];

/** Parameters whose values are rates, shown as percentages. */
const RATE_NAMES = ["WACC", "Tilt", "Revaluation rate", "Asset profile growth", "Cost of debt", "Leverage", "Tax rate", "CPI"];

/** A rate as a percentage to 2 places ("7.35%"); a value that is not a number as it is. */
export function percent(v: unknown): string {
  try {
    return `${new Decimal(text(v)).times(100).toFixed(2)}%`;
  } catch {
    return text(v);
  }
}

/**
 * One parameter row in words (UI-NAV-006): rates as percentages ("WACC 7.35%"), on/off switches as words ("WIP return
 * on", "not revalued"), an asset profile by its name, and a charge's tilt with its charge ("tilt on Landing +2.00%").
 */
export function parameterWords(parameter: string, value: unknown): string {
  const v = new Decimal(text(value));
  const on = !v.isZero();
  if (parameter === "WIP return") return on ? "WIP return on" : "WIP return off";
  if (parameter === "Revalue") return on ? "revalued" : "not revalued";
  if (parameter.startsWith("Revalue: ")) return `${parameter.slice(9)} ${on ? "revalued" : "not revalued"}`;
  if (parameter === "Revaluation rate") return `revalued at ${percent(value)}`;
  if (parameter.startsWith("Asset profile: ")) return on ? `${parameter.slice(15)} profile` : `not ${parameter.slice(15)}`;
  if (parameter.startsWith("Asset profile index: ")) return on ? `indexed to ${parameter.slice(21)}` : "";
  if (parameter === "Asset profile growth") return `growing ${percent(value)} a year`;
  if (parameter === "Tilt" || parameter.startsWith("Tilt: ")) {
    const signed = `${v.isNegative() ? "" : "+"}${percent(value)}`;
    return parameter === "Tilt" ? `tilt ${signed} a year` : `tilt on ${parameter.slice(6)} ${signed} a year`;
  }
  if (RATE_NAMES.includes(parameter)) return `${parameter} ${percent(value)}`;
  return `${parameter} ${v.toString()}`;
}

/**
 * A version's setting of a decision in words (UI-NAV-006): each matching row through parameterWords, a dated row with
 * its year, more than three dated values cut to the first and last; the decision's default words when none is set.
 */
export function settingWords(parameters: Table | undefined, version: string, id: DecisionId): string {
  const rows = (parameters?.rows ?? []).filter((r) => text(r.Version) === version && r.Value !== null && r.Value !== undefined && matches(text(r.Parameter), DECISIONS[id].switches));
  return rowsInWords(rows.map((r) => ({ parameter: text(r.Parameter), value: r.Value, fy: text(r.FY) })), DECISIONS[id].unset);
}

/** Rows of one or more parameters in words, undated first then by year; `unset` when there are none. */
export function rowsInWords(rows: { parameter: string; value: unknown; fy: string }[], unset: string): string {
  if (!rows.length) return unset;
  const undated = rows.filter((r) => !r.fy || r.fy === "All years");
  const dated = rows.filter((r) => r.fy && r.fy !== "All years").sort((a, b) => naturalSort(a.fy, b.fy) || naturalSort(a.parameter, b.parameter));
  const shown = dated.length > 3 ? [dated[0]!, dated.at(-1)!] : dated;
  const parts = [...undated.map((r) => parameterWords(r.parameter, r.value)), ...shown.map((r) => `${parameterWords(r.parameter, r.value)} in ${r.fy}`)].filter((x) => x);
  return [...new Set(parts)].join(dated.length > 3 ? " … " : ", ") || unset;
}

export const CHART_TITLES: Record<DecisionChart, { title: string; unit: string }> = {
  averagePrice: { title: "Average price per passenger", unit: "$ per passenger" },
  averagePriceReal: { title: "Average price per passenger in first-year dollars", unit: "first-year $ per passenger" },
  revenue: { title: "Revenue requirement of the priced end points", unit: "$000" },
  assetBase: { title: "Closing asset base of the priced end points", unit: "$000" },
};

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v));

function matches(parameter: string, switches: string[]): boolean {
  return switches.some((s) => parameter === s || parameter.startsWith(`${s}:`) || parameter.startsWith(`${s} `));
}

/** A version's setting of the switch, in words: each matching parameter, year and value; "" when none is set. */
export function switchSetting(parameters: Table | undefined, version: string, switches: string[]): string {
  if (!parameters) return "";
  const parts = parameters.rows
    .filter((r) => text(r.Version) === version && r.Value !== null && r.Value !== undefined && matches(text(r.Parameter), switches))
    .map((r) => {
      const fy = text(r.FY);
      const value = new Decimal(text(r.Value)).toString();
      return `${text(r.Parameter)} ${value}${fy && fy !== "All years" ? ` in ${fy}` : ""}`;
    });
  return [...new Set(parts)].sort(naturalSort).join(", ");
}

/**
 * The options drawn (GRA-DEC-001): the chosen version first, then one priced version for each other setting of the
 * switch, the compared-with version when it holds that setting, else the first in natural order. Each comes with its
 * setting in words ("none set" for the default).
 */
export function decisionOptions(parameters: Table | undefined, priced: string[], pick: VersionPick, switches: string[]): { version: string; setting: string }[] {
  if (!priced.includes(pick.version)) return [];
  const setting = (v: string) => switchSetting(parameters, v, switches);
  const chosen = setting(pick.version);
  const out = [{ version: pick.version, setting: chosen }];
  const others = [...priced].filter((v) => v !== pick.version).sort(naturalSort);
  if (pick.baseline && others.includes(pick.baseline)) others.unshift(...others.splice(others.indexOf(pick.baseline), 1));
  for (const v of others) {
    const s = setting(v);
    if (s !== chosen && !out.some((o) => o.setting === s)) out.push({ version: v, setting: s });
  }
  return out.map((o) => ({ ...o, setting: o.setting || "none set" }));
}

/** The priced versions: those with an average price. */
export function pricedVersions(averagePrice: Table | undefined): string[] {
  return averagePrice ? [...new Set(averagePrice.rows.map((r) => text(r.Version)))].sort(naturalSort) : [];
}

/**
 * `average_price` with "Average price (real)" added (GRA-DEC-002): the average price over that version's CPI index
 * (`cpi_index`, 1 in the first model year), so prices read in first-year dollars; blank where the index is blank.
 */
export function realAveragePrice(averagePrice: Table, cpiIndex: Table | undefined): Table {
  const index = new Map<string, string>();
  for (const r of cpiIndex?.rows ?? []) if (r["CPI index"] !== null && r["CPI index"] !== undefined) index.set(`${text(r.Version)}|${text(r.FY)}`, text(r["CPI index"]));
  return {
    ...averagePrice,
    columns: [...averagePrice.columns, { name: "Average price (real)", role: "fact", type: "decimal", unit: "$ per passenger" }],
    rows: averagePrice.rows.map((r) => {
      const i = index.get(`${text(r.Version)}|${text(r.FY)}`);
      const p = r["Average price"];
      const real = i && p !== null && p !== undefined && !new Decimal(i).isZero() ? new Decimal(text(p)).div(i).toString() : null;
      return { ...r, "Average price (real)": real };
    }),
  };
}

/**
 * One decision chart (GRA-DEC-003): one line per option by FY. Revenue and asset base are summed over the priced end
 * points (those a charge recovers), so unpriced activities do not hide the difference.
 */
export function decisionChartData(chart: DecisionChart, results: Readonly<Record<string, Table>>, versions: string[]): ChartData | null {
  const lines = (table: Table, measure: string, filters: Record<string, string[]> = {}): ChartData => {
    const s: ChartSpec = { id: `decision:${chart}`, title: CHART_TITLES[chart].title, node: table.name, measure, x: "FY", series: null, filters: { ...filters, Version: versions }, drill: null, type: "line" };
    return aggregate(table, s);
  };
  const ap = results.average_price;
  const bb = results.building_blocks;
  switch (chart) {
    case "averagePrice":
      return ap ? lines(ap, "Average price") : null;
    case "averagePriceReal":
      return ap ? lines(realAveragePrice(ap, results.cpi_index), "Average price (real)") : null;
    case "revenue":
    case "assetBase": {
      if (!bb) return null;
      const priced = pricedEndPoints(results.prices);
      return lines(bb, chart === "revenue" ? "Revenue requirement" : "Closing asset value", priced.length ? { "End point": priced } : {});
    }
  }
}

/** One "Try the alternative" run (GRA-DEC-004): the chosen version with only the switch changed. */
export interface Alternative {
  /** The run's label, which its results carry in place of the version. */
  label: string;
  /** The setting it tries, in words. */
  setting: string;
  /** The same, as the What-if page shows it (UI-NAV-006). */
  words: string;
  mix: RunMix;
}

/** A version's undated value of one parameter, else its value in the first year that has one. */
function valueOf(parameters: Table | undefined, version: string, name: string): string | undefined {
  const rows = (parameters?.rows ?? []).filter((r) => text(r.Version) === version && text(r.Parameter) === name && r.Value !== null && r.Value !== undefined);
  const undated = rows.find((r) => !r.FY || text(r.FY) === "All years");
  const first = [...rows].sort((a, b) => naturalSort(text(a.FY), text(b.FY)))[0];
  const v = undated ?? first;
  return v ? new Decimal(text(v.Value)).toString() : undefined;
}

/** The settings tried when no priced version sets the switch differently (GRA-DEC-004), by decision. */
function defaultAlternatives(id: DecisionId, parameters: Table | undefined, version: string): { setting: string; values: Record<string, string> }[] {
  const on = (name: string) => valueOf(parameters, version, name) === "1";
  switch (id) {
    case "wipReturn":
      return on("WIP return") ? [{ setting: "no return before commissioning (WIP return 0)", values: { "WIP return": "0" } }] : [{ setting: "WIP return 1", values: { "WIP return": "1" } }];
    case "revaluation": {
      const off = valueOf(parameters, version, "Revalue") === "0";
      return off ? [{ setting: "revalued by CPI (none set)", values: {} }] : [{ setting: "not revalued (Revalue 0)", values: { Revalue: "0" } }];
    }
    case "wacc": {
      const w = valueOf(parameters, version, "WACC");
      if (w === undefined) return [];
      return ["-0.01", "0.01"].map((by) => {
        const v = new Decimal(w).plus(by).toString();
        return { setting: `WACC ${v}`, values: { WACC: v } };
      });
    }
    case "priceRise":
      return switchSetting(parameters, version, DECISIONS.priceRise.switches)
        ? [{ setting: "no tilt (none set)", values: {} }]
        : ["-0.02", "0.02"].map((v) => ({ setting: `Tilt ${v}`, values: { Tilt: v } }));
    case "tilt": {
      const current = (["Tilted", "Level", "Indexed"] as const).find((p) => on(`Asset profile: ${p}`)) ?? "Straight";
      const all: Record<string, { setting: string; values: Record<string, string> }> = {
        Straight: { setting: "Straight (none set)", values: {} },
        Tilted: { setting: "Asset profile: Tilted 1, Asset profile growth 0.02", values: { "Asset profile: Tilted": "1", "Asset profile growth": "0.02" } },
        Level: { setting: "Asset profile: Level 1", values: { "Asset profile: Level": "1" } },
        Indexed: { setting: "Asset profile: Indexed 1, Asset profile index: CPI 1", values: { "Asset profile: Indexed": "1", "Asset profile index: CPI": "1" } },
      };
      return Object.keys(all).filter((p) => p !== current).map((p) => all[p]!);
    }
  }
}

/**
 * The "Try the alternative" runs (GRA-DEC-004): the chosen version re-priced with only the decision's switch changed,
 * nothing saved. Where other priced versions set the switch differently, one run per such option takes that option's
 * switch rows; where none does, the decision's own alternatives are tried (WIP return and revaluation flipped, WACC
 * one percentage point down and up, a tilt of -2% and +2% or none, each other asset profile), all years alike.
 */
export function alternativeRuns(id: DecisionId, parameters: Table | undefined, options: { version: string; setting: string }[]): Alternative[] {
  const chosen = options[0];
  if (!chosen) return [];
  const names = DECISIONS[id].switches;
  const label = (setting: string) => setting;
  if (options.length > 1) {
    return options.slice(1).map((o) => {
      const setting = o.setting === "none set" ? `no ${names.join(" or ")} set` : o.setting;
      const w = settingWords(parameters, o.version, id);
      return { label: label(w), setting: `${setting}, as ${o.version}`, words: `${w}, as ${o.version}`, mix: { base: chosen.version, label: label(w), switch: { names, from: o.version } } };
    });
  }
  const words = (values: Record<string, string>) => rowsInWords(Object.entries(values).map(([parameter, value]) => ({ parameter, value, fy: "" })), DECISIONS[id].unset);
  return defaultAlternatives(id, parameters, chosen.version).map((a) => ({ label: label(words(a.values)), setting: a.setting, words: words(a.values), mix: { base: chosen.version, label: label(words(a.values)), switch: { names, values: a.values } } }));
}

/** The result nodes a decision chart reads, asked of the alternative runs. */
export const DECISION_NODES = ["average_price", "cpi_index", "building_blocks", "prices"];

/** Results with each run's rows added to the nodes the decision charts read, so a run draws as one more line. */
export function withRuns(results: Readonly<Record<string, Table>>, runs: { results: Record<string, Table> }[]): Record<string, Table> {
  const out: Record<string, Table> = { ...results };
  for (const node of DECISION_NODES) {
    const base = results[node];
    if (!base) continue;
    out[node] = { ...base, rows: [...base.rows, ...runs.flatMap((r) => r.results[node]?.rows ?? [])] };
  }
  return out;
}
