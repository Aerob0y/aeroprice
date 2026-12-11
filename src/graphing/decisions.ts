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
  /** The charts drawn, one line per option. */
  charts: DecisionChart[];
}

export type DecisionChart = "averagePrice" | "averagePriceReal" | "revenue" | "assetBase";

export const DECISIONS: Record<DecisionId, Decision> = {
  priceRise: { switches: ["Tilt"], what: "the price tilt (Tilt, Tilt: <charge>)", charts: ["averagePrice", "averagePriceReal"] },
  tilt: { switches: ["Asset profile"], what: "the asset charge profile (Asset profile: Straight, Tilted, Level or Indexed)", charts: ["averagePrice", "revenue", "assetBase"] },
  wipReturn: { switches: ["WIP return"], what: "the return on work in progress (WIP return)", charts: ["averagePrice", "revenue", "assetBase"] },
  revaluation: { switches: ["Revalue", "Revaluation rate"], what: "revaluation (Revalue, Revaluation rate)", charts: ["averagePrice", "revenue", "assetBase"] },
  wacc: { switches: ["WACC"], what: "the allowed return (WACC)", charts: ["averagePrice", "revenue", "assetBase"] },
};

export const CHART_TITLES: Record<DecisionChart, { title: string; unit: string }> = {
  averagePrice: { title: "Average price per passenger", unit: "$ per passenger" },
  averagePriceReal: { title: "Average price per passenger in first-year dollars", unit: "$ per passenger, first-year $" },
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
  const label = (setting: string) => `${chosen.version} with ${setting}`;
  if (options.length > 1) {
    return options.slice(1).map((o) => {
      const setting = o.setting === "none set" ? `no ${names.join(" or ")} set` : o.setting;
      return { label: label(setting), setting: `${setting}, as ${o.version}`, mix: { base: chosen.version, label: label(setting), switch: { names, from: o.version } } };
    });
  }
  return defaultAlternatives(id, parameters, chosen.version).map((a) => ({ label: label(a.setting), setting: a.setting, mix: { base: chosen.version, label: label(a.setting), switch: { names, values: a.values } } }));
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
