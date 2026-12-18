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

/** One term's monthly average risk-free rate (annualised, as a decimal), from the bond yields file. */
export interface TermMonths {
  term: number;
  months: { month: string; rate: string }[];
}

export interface BondChartInput {
  /** The terms to draw; the first is the calculator's term, which the moving average and the WACC follow. */
  terms: readonly TermMonths[];
  /** The WACC each month's risk-free rate gives with the charted scenario's other inputs, and its name. */
  wacc: readonly { month: string; postTax: string | null }[];
  scenario: string;
  /** Months in the moving average of the first term; 0 for none. */
  movingMonths: number;
  /** The version's WACC by financial year ("FY2028" to rate), drawn as a step along the months; null to leave out. */
  modelWacc: { version: string; byYear: Readonly<Record<string, string>> } | null;
  yearEndMonth: number;
}

/** The financial year ("FY2028") of a month ("2027-09") for a year ending in `yearEndMonth`. */
export const monthFY = (month: string, yearEndMonth: number) => `FY${Number(month.slice(0, 4)) + (Number(month.slice(5, 7)) > yearEndMonth ? 1 : 0)}`;

/**
 * GRA-BOND-001: the WACC page's rate chart: by month, each term's average risk-free rate, the first term's moving
 * average over `movingMonths` months (blank until that many months are in), the WACC it gives, and the version's
 * WACC by year as a step; null with no months.
 */
export function bondYieldData(o: BondChartInput): ChartData | null {
  const months = [...new Set([...o.terms.flatMap((t) => t.months.map((m) => m.month)), ...o.wacc.map((w) => w.month)])].sort();
  if (!months.length) return null;
  const series: ChartData["series"] = o.terms.map((t) => {
    const at = new Map(t.months.map((m) => [m.month, m.rate]));
    return { name: `${t.term}-year risk-free rate`, values: months.map((m) => at.get(m) ?? null) };
  });
  const first = o.terms[0];
  if (first && o.movingMonths > 1) {
    const at = new Map(first.months.map((m) => [m.month, m.rate]));
    series.push({
      name: `${first.term}-year, ${o.movingMonths}-month moving average`,
      values: months.map((_, i) => {
        if (i + 1 < o.movingMonths) return null;
        const window = months.slice(i + 1 - o.movingMonths, i + 1).map((m) => at.get(m));
        if (window.some((v) => v === undefined)) return null;
        return window.reduce((s, v) => s.plus(v!), new Decimal(0)).dividedBy(o.movingMonths).toDecimalPlaces(8).toString();
      }),
    });
  }
  const wacc = new Map(o.wacc.map((w) => [w.month, w.postTax]));
  if (o.wacc.some((w) => w.postTax !== null)) series.push({ name: `Post-tax WACC, ${o.scenario}`, values: months.map((m) => wacc.get(m) ?? null) });
  if (o.modelWacc) {
    const by = o.modelWacc.byYear;
    const values = months.map((m) => by[monthFY(m, o.yearEndMonth)] ?? null);
    if (values.some((v) => v !== null)) series.push({ name: `${o.modelWacc.version}'s WACC`, values });
  }
  return { categories: months, series, seriesColumn: "Rate", unit: "rate" };
}

type Option = Record<string, unknown>;

/**
 * GRA-BOND-002: the averaging window shaded and the WACC date marked on the rate chart: from the month of the first
 * day averaged to the month of the last (the WACC date's month when it is in the data), labelled with the dates.
 */
export function bondMarksDecorate(window: { from: string; to: string; waccDate: string }) {
  return (option: Option): Option => {
    const series = ((option.series as Option[] | undefined) ?? []).slice();
    if (!series.length) return option;
    const a = window.from.slice(0, 7);
    const b = window.to.slice(0, 7);
    series[0] = {
      ...series[0],
      markArea: { silent: true, itemStyle: { color: "rgba(120,120,120,0.12)" }, label: { show: true, position: "insideTop", formatter: `Averaged ${window.from} to ${window.to}` }, data: [[{ xAxis: a }, { xAxis: b }]] },
      markLine: { silent: true, symbol: "none", lineStyle: { type: "dashed", color: "#555" }, label: { formatter: `WACC date ${window.waccDate}` }, data: [{ xAxis: b }] },
    };
    return { ...option, series };
  };
}
