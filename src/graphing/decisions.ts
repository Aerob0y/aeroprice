/**
 * Decision steps (GRA-DEC-001 to 004): a story step that puts the options for one pricing choice side by side. Version
 * based for now: the options are the priced versions that differ from the chosen version in that choice's switch (its
 * parameters), each drawn as its own line. Pure, so the choice of versions and the figures can be tested.
 */
import Decimal from "decimal.js";
import type { ChartData, ChartSpec } from "../contracts/chart.js";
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
