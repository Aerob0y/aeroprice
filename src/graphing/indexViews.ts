/**
 * The Index tabs' charts (UI-INDEX-002 to 004): the WACC by year, the revenue each pricing period recovers, and each
 * escalator's rate and compounded index by year, for one version. Pure, so the figures can be tested.
 */
import Decimal from "decimal.js";
import type { ChartData } from "../contracts/chart.js";
import type { Table } from "../contracts/table.js";
import { aggregate, naturalSort } from "./aggregate.js";
import { pricingPeriodYears } from "./views.js";

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const ALL_YEARS = "All years";

/**
 * UI-INDEX-002: the version's WACC and cost of debt in each model year (a year's own row, else its "All years" row),
 * one line each; the years are those of `average_price` (the priced years), else of any dated parameter row.
 */
export function waccByYearData(parameters: Table | undefined, averagePrice: Table | undefined, version: string): ChartData | null {
  const rows = (parameters?.rows ?? []).filter((r) => text(r.Version) === version && r.Value !== null && r.Value !== undefined);
  const years = [...new Set((averagePrice?.rows ?? []).filter((r) => text(r.Version) === version).map((r) => text(r.FY)))].sort(naturalSort);
  const fys = years.length ? years : [...new Set(rows.map((r) => text(r.FY)).filter((f) => f && f !== ALL_YEARS))].sort(naturalSort);
  const at = (name: string, fy: string) => {
    const r = rows.find((x) => text(x.Parameter) === name && text(x.FY) === fy) ?? rows.find((x) => text(x.Parameter) === name && (!text(x.FY) || text(x.FY) === ALL_YEARS));
    return r ? new Decimal(text(r.Value)).toString() : null;
  };
  const series = ["WACC", "Cost of debt"]
    .map((name) => ({ name, values: fys.map((fy) => at(name, fy)) }))
    .filter((s) => s.values.some((v) => v !== null));
  if (!fys.length || !series.length) return null;
  return { categories: fys, series, seriesColumn: "Parameter", unit: "rate" };
}

/**
 * UI-INDEX-003: the revenue requirement each pricing period recovers, for the version: `building_blocks` summed over
 * the priced end points (all end points when none is priced) and the period's years, one bar per period, in $m.
 */
export function periodRevenueData(buildingBlocks: Table | undefined, averagePrice: Table | undefined, priced: readonly string[], version: string): ChartData | null {
  const periods = pricingPeriodYears(averagePrice, version);
  if (!buildingBlocks || !periods.length) return null;
  const rows = buildingBlocks.rows.filter((r) => text(r.Version) === version && (priced.length === 0 || priced.includes(text(r["End point"]))));
  const values = periods.map((p) => {
    const sum = rows.filter((r) => p.fys.includes(text(r.FY))).reduce((s, r) => s.plus(text(r["Revenue requirement"]) || "0"), new Decimal(0));
    return sum.toString();
  });
  const unit = buildingBlocks.columns.find((c) => c.name === "Revenue requirement")?.unit ?? null;
  return { categories: periods.map((p) => `${p.period} (${p.fys[0]}–${p.fys.at(-1)})`), series: [{ name: "Revenue requirement", values }], seriesColumn: null, unit };
}

/** The version's escalators in the order the node gives them, and their years. */
function escalatorRows(table: Table | undefined, version: string) {
  const rows = (table?.rows ?? []).filter((r) => text(r.Version) === version);
  const years = [...new Set(rows.map((r) => text(r.FY)))].sort(naturalSort);
  const names = [...new Set(rows.map((r) => text(r.Escalator)))];
  const rate = (name: string, fy: string) => {
    const v = rows.find((r) => text(r.Escalator) === name && text(r.FY) === fy)?.Rate;
    return v === null || v === undefined || text(v) === "" ? null : new Decimal(text(v));
  };
  return { years, names, rate };
}

/** UI-INDEX-004: each escalator's growth rate by year for the version, one line each; a blank rate is a gap. */
export function escalatorRateData(table: Table | undefined, version: string): ChartData | null {
  const { years, names, rate } = escalatorRows(table, version);
  if (!years.length) return null;
  return { categories: years, series: names.map((name) => ({ name, values: years.map((fy) => rate(name, fy)?.toString() ?? null) })), seriesColumn: "Escalator", unit: "rate" };
}

/**
 * UI-INDEX-004: each escalator compounded into an index, 1 in the year before its first rate, times (1 + rate) each
 * year after; the index stops at the first blank rate, since nothing can be compounded past it.
 */
export function escalatorIndexData(table: Table | undefined, version: string): ChartData | null {
  const { years, names, rate } = escalatorRows(table, version);
  if (!years.length) return null;
  const series = names.map((name) => {
    let index: Decimal | null = new Decimal(1);
    return { name, values: years.map((fy) => {
      const r = rate(name, fy);
      index = index && r ? index.times(r.plus(1)) : null;
      return index ? index.toDecimalPlaces(6).toString() : null;
    }) };
  });
  return { categories: years, series, seriesColumn: "Escalator", unit: "index" };
}

/** The `asset_lives` measures the Revaluation, Depreciation and lives tabs draw (UI-INDEX-005). */
export type AssetLivesMeasure = "Revaluation" | "Revaluation rate" | "Depreciation" | "Gross value ending" | "Lives ending" | "Average useful life" | "Average remaining life" | "Disposals" | "Disposal proceeds" | "Gain on disposal";

/**
 * UI-INDEX-005: one `asset_lives` measure for the version by year, split by a column (Class group, Pool or Source):
 * money and counts stacked, rates and lives pooled over each split's rows (value-weighted, CALC-LIFE-002).
 */
export function assetLivesData(table: Table | undefined, version: string, measure: AssetLivesMeasure, series: string): ChartData | null {
  if (!table || !table.rows.some((r) => text(r.Version) === version)) return null;
  const pooled = measure === "Revaluation rate" || measure.startsWith("Average");
  return aggregate(table, { id: `${table.name}:${measure}|${series}`, title: measure, node: table.name, measure, x: "FY", series, filters: { Version: [version] }, drill: null, type: pooled ? "line" : "stacked" });
}

/**
 * UI-INDEX-006: the version's disposals by year from `asset_lives` (CALC-DISP-004): the value they left the asset base
 * at, their sale proceeds and the gain or loss on sale, one bar each, in the years anything was disposed of; null when
 * nothing was.
 */
export function disposalSaleData(table: Table | undefined, version: string): ChartData | null {
  const rows = (table?.rows ?? []).filter((r) => text(r.Version) === version);
  const sum = (fy: string, c: string) => rows.filter((r) => text(r.FY) === fy).reduce((s, r) => s.plus(text(r[c]) || "0"), new Decimal(0));
  const years = [...new Set(rows.map((r) => text(r.FY)))].sort(naturalSort).filter((fy) => !sum(fy, "Disposals").isZero());
  if (!years.length) return null;
  const series = [["Value disposed of", "Disposals"], ["Sale proceeds", "Disposal proceeds"], ["Gain or loss on sale", "Gain on disposal"]].map(([name, c]) => ({ name: name!, values: years.map((fy) => sum(fy, c!).toString()) }));
  const unit = table!.columns.find((c) => c.name === "Disposals")?.unit ?? null;
  return { categories: years, series, seriesColumn: null, unit };
}
