/**
 * The Pricing periods page's first chart and its table (UI-INDEX-007, 008): the average price in each pricing
 * period, split by what it pays for, on the model's years, and each period's main figures. Read from results the engine gives; pure.
 */
import Decimal from "decimal.js";
import type { ChartData } from "../contracts/chart.js";
import type { Table } from "../contracts/table.js";
import { pricingPeriodYears } from "./views.js";

type Results = Readonly<Record<string, Table | undefined>>;
type Row = Table["rows"][number];

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const ALL_YEARS = "All years";
const PASSENGERS = "Passengers";
/** What is left of a price whose end point needs no revenue in the period, so there is nothing to split it by. */
const NOT_SPLIT = "Not split";
/**
 * The parts of a price from the foot of the stack: building blocks added together, the second taken off the first (both
 * keep their sign), so the stack tops out at the price itself and not over it.
 */
const PARTS: readonly { block: string; less?: string; name: string; netName?: string }[] = [
  { block: "Opex", less: "Other revenue", name: "Operating costs", netName: "Operating costs less other revenue" },
  { block: "Return on capital", less: "Revaluation", name: "Return on assets", netName: "Return less revaluation" },
  { block: "Depreciation", name: "Depreciation" },
  { block: "Tax", name: "Tax" },
];

const rowsOf = (table: Table | undefined, version: string): Row[] => (table?.rows ?? []).filter((r) => text(r.Version) === version);
/** A column added up over the years given; null when no row has a value. */
function sum(rows: readonly Row[], column: string, fys: readonly string[]): Decimal | null {
  let out: Decimal | null = null;
  for (const r of rows) if (fys.includes(text(r.FY)) && text(r[column]) !== "") out = (out ?? new Decimal(0)).plus(text(r[column]));
  return out;
}
const per = (a: Decimal | null, b: Decimal | null): Decimal | null => (a && b && !b.isZero() ? a.dividedBy(b) : null);

/**
 * UI-INDEX-007: the average price per passenger over each pricing period ($), split by what it pays for. Each passenger
 * charge's revenue over the period is split as the revenue its end point needs over the same years, so the parts add to
 * the period's average price exactly. Every year of a period holds the period's own figure, so its bars run together
 * into one block as wide as the period is long. A part that is nothing throughout is left out.
 */
export function periodPriceData(results: Results, version: string): ChartData | null {
  const periods = pricingPeriodYears(results.average_price, version);
  if (!periods.length) return null;
  const average = rowsOf(results.average_price, version), blocks = rowsOf(results.building_blocks, version);
  const charged = rowsOf(results.prices, version).filter((r) => text(r.Basis) === PASSENGERS);
  const netted = new Set<string>();
  const split = periods.map((p) => {
    const parts = new Map<string, Decimal>();
    const add = (name: string, v: Decimal) => parts.set(name, (parts.get(name) ?? new Decimal(0)).plus(v));
    const inPeriod = charged.filter((r) => p.fys.includes(text(r.FY)));
    for (const end of new Set(inPeriod.map((r) => text(r.Recovers)))) {
      const revenue = sum(inPeriod.filter((r) => text(r.Recovers) === end), "Revenue", p.fys);
      if (!revenue || revenue.isZero()) continue;
      const needs = blocks.filter((r) => text(r["End point"]) === end);
      const amounts = PARTS.map((x) => {
        const less = x.less ? sum(needs, x.less, p.fys) : null;
        if (less && !less.isZero()) netted.add(x.name);
        return (sum(needs, x.block, p.fys) ?? new Decimal(0)).plus(less ?? 0);
      });
      const whole = amounts.reduce((t, v) => t.plus(v), new Decimal(0));
      if (whole.lessThanOrEqualTo(0)) add(NOT_SPLIT, revenue);
      else PARTS.forEach((x, i) => add(x.name, revenue.times(amounts[i]!).dividedBy(whole)));
    }
    return { fys: p.fys, parts, passengers: sum(average, "Passengers", p.fys) };
  });
  const series = [...PARTS.map((x) => x.name), NOT_SPLIT].map((name) => ({
    name: (netted.has(name) && PARTS.find((x) => x.name === name)?.netName) || name,
    values: split.flatMap((p) => {
      const v = per((p.parts.get(name) ?? new Decimal(0)).times(1000), p.passengers)?.toDecimalPlaces(6).toString() ?? null;
      return p.fys.map(() => v);
    }),
  })).filter((s) => s.values.some((v) => v !== null && Number(v) !== 0));
  if (!series.length) return null;
  return { categories: periods.flatMap((p) => p.fys), series, seriesColumn: "Part", unit: "$ per passenger" };
}

export interface PeriodFigures {
  /** Revenue over passengers, $. */
  price: number | null;
  /** The price over the period before's, less one; null for the first. */
  change: number | null;
  /** Revenue from passenger charges, $m. */
  revenue: number | null;
  /** Passengers a year, millions. */
  passengers: number | null;
  /** Additions to the asset base over the period, $m. */
  assets: number | null;
  /** The lowest and highest WACC over the period's years, as rates. */
  wacc: { low: number; high: number } | null;
}
export interface PeriodRow {
  period: string;
  first: string;
  last: string;
  years: number;
  shown: PeriodFigures;
  /** The compared scenario over the same years, whatever its own periods are. */
  compared: PeriodFigures | null;
}

/** UI-INDEX-008: the figures of each of the version's pricing periods, and the compared scenario's over the same years. */
export function periodRows(results: Results, version: string, compared: string | null): PeriodRow[] {
  const periods = pricingPeriodYears(results.average_price, version);
  const figures = (v: string): PeriodFigures[] => {
    const average = rowsOf(results.average_price, v), assets = rowsOf(results.asset_totals, v);
    const waccs = rowsOf(results["input:parameters"], v).filter((r) => text(r.Parameter) === "WACC" && text(r.Value) !== "");
    const everyYear = waccs.find((r) => !text(r.FY) || text(r.FY) === ALL_YEARS);
    let before: Decimal | null = null;
    return periods.map((p) => {
      // A scenario priced for only some of the years has no figure like for like.
      const whole = p.fys.every((fy) => average.some((r) => text(r.FY) === fy));
      const revenue = whole ? sum(average, "Revenue", p.fys) : null, pax = whole ? sum(average, "Passengers", p.fys) : null;
      const price = per(revenue?.times(1000) ?? null, pax), change = price && before && !before.isZero() ? price.dividedBy(before).minus(1) : null;
      before = price;
      const rates = p.fys.flatMap((fy) => { const r = waccs.find((x) => text(x.FY) === fy) ?? everyYear; return r ? [Number(text(r.Value))] : []; });
      return {
        price: price?.toNumber() ?? null,
        change: change?.toNumber() ?? null,
        revenue: revenue?.dividedBy(1000).toNumber() ?? null,
        passengers: pax?.dividedBy(p.fys.length).dividedBy(1e6).toNumber() ?? null,
        assets: sum(assets, "Additions", p.fys)?.dividedBy(1000).toNumber() ?? null,
        wacc: whole && rates.length ? { low: Math.min(...rates), high: Math.max(...rates) } : null,
      };
    });
  };
  const shown = figures(version), other = compared && compared !== version ? figures(compared) : null;
  return periods.map((p, i) => ({ period: p.period, first: p.fys[0]!, last: p.fys.at(-1)!, years: p.fys.length, shown: shown[i]!, compared: other?.[i] ?? null }));
}
