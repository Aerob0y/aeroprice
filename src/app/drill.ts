/**
 * Drill-through (UI-DRILL-001 to 003): from a value on a chart to the result rows behind it, then to the rows of the
 * results and input datasets those were built from, one level at a time, following the engine's own dependencies.
 * Pure, so it can be tested without a browser.
 */
import { createContext } from "react";
import type { Table } from "../contracts/table.js";
import { modelNodes } from "../calc/registry.js";

/** A value clicked on a chart: its category (usually a year), its series and the version it belongs to. */
export interface DrillPoint {
  category?: string | undefined;
  series?: string | undefined;
  version?: string | undefined;
}

/** What a chart's card offers a click: the result it is drawn from, and a way to open the rows behind a point. */
export const DrillContext = createContext<((p: DrillPoint) => void) | null>(null);

/**
 * The result each chart is drawn from, by story step chart (a view or preset name): every Overview chart, and the
 * story steps that draw the same results.
 */
export const DRILL_NODE: Readonly<Record<string, string>> = {
  averagePrice: "average_price",
  priceBuildUp: "price_build_up",
  passengersByMarket: "input:traffic",
  forecastsCompared: "input:traffic",
  movementsByMarket: "input:traffic",
  movementsByAircraft: "input:traffic",
  chargeVolumes: "charge_volumes",
  priceSmoothing: "price_path",
  capexByGroup: "input:capex",
  capexByProject: "input:capex",
  projectCashflow: "input:capex",
  projectCommissioned: "input:capex",
  assetRoll: "asset_roll",
  assetClasses: "asset_roll",
  requiredRevenue: "building_blocks",
  pricePath: "prices",
  revenueBilled: "prices",
  cashFigures: "cash_figures",
  revenueSplit: "revenue_split",
  opexByDivision: "opex_forecast",
};

/** One criterion used to pick rows: the column and value, or why a part of the point could not be used. */
export interface DrillMatch {
  rows: Table["rows"];
  /** Columns the rows were picked by, with their values, in the order applied. */
  by: { column: string; value: string }[];
  /** Parts of the point no column of this table holds, so they did not narrow it. */
  unused: string[];
  /** The fact column the clicked series names, when the series is a measure rather than a value. */
  measure?: string;
}

const has = (t: Table, column: string, value: string) => t.rows.some((r) => r[column] === value);

/** Columns to look for a category in: FY first, then dates, then dimensions and attributes. */
function categoryColumns(t: Table): string[] {
  const named = t.columns.filter((c) => c.name === "FY").map((c) => c.name);
  const dates = t.columns.filter((c) => c.role === "date" && c.name !== "FY").map((c) => c.name);
  const rest = t.columns.filter((c) => c.role === "dimension" || c.role === "attribute").map((c) => c.name);
  return [...named, ...dates, ...rest.filter((c) => c !== "Version")];
}

/**
 * The rows of a table behind a point (UI-DRILL-001): rows of the point's version (where the table has a Version
 * column), then of the point's category in the first column that holds it (FY first), then of its series in the first
 * dimension or attribute column that holds it. A series named after a fact column picks that column instead of rows; a
 * series named after a version is that version. A part no column holds is listed as unused and does not narrow the rows.
 */
export function matchRows(t: Table, p: DrillPoint): DrillMatch {
  const by: DrillMatch["by"] = [];
  const unused: string[] = [];
  let measure: string | undefined;
  const hasVersion = t.columns.some((c) => c.name === "Version");
  let version = p.version;
  let series = p.series;
  if (series && hasVersion && has(t, "Version", series)) {
    version = series;
    series = undefined;
  }
  let rows = t.rows;
  const narrow = (column: string, value: string) => {
    rows = rows.filter((r) => r[column] === value);
    by.push({ column, value });
  };
  if (version && hasVersion) {
    if (has(t, "Version", version)) narrow("Version", version);
    else unused.push(version);
  }
  if (p.category) {
    const col = categoryColumns(t).find((c) => rows.some((r) => r[c] === p.category));
    if (col) narrow(col, p.category);
    else unused.push(p.category);
  }
  if (series) {
    const fact = t.columns.find((c) => c.role === "fact" && c.name === series);
    if (fact) measure = fact.name;
    else {
      const col = t.columns.filter((c) => c.role === "dimension" || c.role === "attribute").map((c) => c.name).find((c) => rows.some((r) => r[c] === series));
      if (col) narrow(col, series);
      else unused.push(series);
    }
  }
  return { rows, by, unused, ...(measure ? { measure } : {}) };
}

/**
 * The results and input datasets a result was built from (UI-DRILL-002), as the engine reads them, leaving out the
 * financial years grid every result reads. Input datasets are the end of the chain.
 */
export function sourcesOf(node: string, reads: Readonly<Record<string, readonly string[]>>): string[] {
  return (reads[node] ?? []).filter((n) => n !== "timegrid");
}

/**
 * One level of the drill (UI-DRILL-002): the rows of a source behind the same point, picked by the version and
 * category only (the series names a column of the result drilled from, which its sources rarely share), unless the
 * source has a column holding the series too.
 */
export function sourceRows(t: Table, p: DrillPoint): DrillMatch {
  const first = matchRows(t, { version: p.version, category: p.category });
  if (!p.series) return first;
  const withSeries = matchRows(t, p);
  return withSeries.unused.length <= first.unused.length && withSeries.rows.length > 0 && !withSeries.measure ? withSeries : first;
}

/** The point in words, for the panel's heading: "FY2030 · Base · Opex". */
export function pointLabel(p: DrillPoint): string {
  return [p.category, p.version, p.series && p.series !== p.version ? p.series : undefined].filter(Boolean).join(" · ");
}

/** A cell as the panel shows it: decimals to at most four places (the exact value is kept for the tooltip). */
export function shortCell(v: string | number | null | undefined, type: Table["columns"][number]["type"]): string {
  if (v === null || v === undefined) return "";
  if (type !== "decimal") return String(v);
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  return n.toLocaleString("en-NZ", { maximumFractionDigits: 4 });
}

/** What each result reads, by the engine's own node list for these datasets: results and input datasets (as nodes). */
export function nodeReads(datasets: Readonly<Record<string, Table>>): Record<string, readonly string[]> {
  return Object.fromEntries(modelNodes(datasets).map((n) => [n.id, n.reads.nodes]));
}
