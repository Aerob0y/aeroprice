/**
 * What each airline pays (GRA-AIR, issue #38), read from the `airline_charges` result: one bar per airline for the
 * chosen years, the chosen version beside the compared-with one, and a table of each airline's change.
 */
import DecimalBase from "decimal.js";
import type { ChartSpec } from "../contracts/chart.js";
import type { Table } from "../contracts/table.js";
import { naturalSort } from "./aggregate.js";
import { versionFilter, type VersionPick } from "./views.js";

export const AIRLINE_CHARGES = "airline_charges";

/** Sums wide enough that adding the model's decimals is exact. */
const Decimal = DecimalBase.clone({ precision: 80, toExpNeg: -40, toExpPos: 40 });
type Decimal = InstanceType<typeof Decimal>;

/** The bar chart: $000 paid by each airline in the chosen years, one series per version shown, never added (GRA-004). */
export function airlinePaidSpec(pick: VersionPick, years: string[]): ChartSpec {
  return {
    id: `view:${AIRLINE_CHARGES}:Paid`,
    title: "What each airline pays",
    node: AIRLINE_CHARGES,
    measure: "Paid",
    x: "Airline",
    series: "Version",
    type: "bar",
    drill: null,
    filters: { Version: versionFilter(pick), FY: years },
  };
}

/** The years a choice covers: a year itself, or every year of a pricing period of the chosen version. */
export function airlineYears(table: Table, version: string, choice: string): string[] {
  const inPeriod = [...new Set(table.rows.filter((r) => r.Version === version && r.Period === choice).map((r) => String(r.FY)))].sort(naturalSort);
  return inPeriod.length ? inPeriod : [choice];
}

export interface AirlineChange {
  airline: string;
  /** $000 the chosen version charges the airline. */
  paid: string;
  /** $000 the compared-with version charges it; null with no compared-with version. */
  before: string | null;
  /** paid - before; null with no compared-with version. */
  change: string | null;
  /** change / before; null with no compared-with version or nothing paid before. */
  changePct: string | null;
}

/**
 * Each airline's total paid in the chosen years under the chosen version and the compared-with one, with the change,
 * largest payer first, and a "Total" line that is the sum of the airlines (exact decimals).
 */
export function airlineChanges(table: Table, pick: VersionPick, years: string[]): { airlines: AirlineChange[]; total: AirlineChange } {
  const inYears = new Set(years);
  const base = pick.baseline && pick.baseline !== pick.version ? pick.baseline : null;
  const sum = (version: string) => {
    const out = new Map<string, Decimal>();
    for (const r of table.rows) {
      if (r.Version !== version || !inYears.has(String(r.FY))) continue;
      const a = String(r.Airline);
      out.set(a, (out.get(a) ?? new Decimal(0)).plus(String(r.Paid ?? 0)));
    }
    return out;
  };
  const now = sum(pick.version);
  const was = base ? sum(base) : new Map<string, Decimal>();
  const line = (airline: string, p: Decimal, b: Decimal | null): AirlineChange => ({
    airline,
    paid: p.toString(),
    before: b ? b.toString() : null,
    change: b ? p.minus(b).toString() : null,
    changePct: b && !b.isZero() ? p.minus(b).dividedBy(b).toString() : null,
  });
  const names = [...new Set([...now.keys(), ...was.keys()])];
  const zero = new Decimal(0);
  const airlines = names
    .map((a) => line(a, now.get(a) ?? zero, base ? (was.get(a) ?? zero) : null))
    .sort((x, y) => new Decimal(y.paid).comparedTo(new Decimal(x.paid)) || naturalSort(x.airline, y.airline));
  const tot = (m: Map<string, Decimal>) => [...m.values()].reduce((t, v) => t.plus(v), zero);
  return { airlines, total: line("Total", tot(now), base ? tot(was) : null) };
}

/** One airline's line in the table by pricing period: a value per period and its total over them. */
export interface AirlinePeriodLine {
  airline: string;
  /** $000 per period, in the order of `periods`; null where the airline has no rows in that period. */
  values: (string | null)[];
  /** The sum of `values`. */
  total: string;
  /** For a difference: the total change as a share of the total paid before; null when nothing was paid before. */
  changePct?: string | null;
}

/** The table by pricing period (GRA-AIR-003): one line per airline and a Total line, periods in natural order. */
export interface AirlinePeriods {
  periods: string[];
  airlines: AirlinePeriodLine[];
  total: AirlinePeriodLine;
}

/**
 * What each airline pays in each pricing period of `version` ($000), largest payer over the periods first, with a
 * Total line that is the exact sum of the airlines. With `baseline`, each value is instead the chosen version less the
 * compared-with one, over the periods either version prices, airlines in the chosen version's order (GRA-AIR-003).
 * Years outside any pricing period are left out.
 */
export function airlinePeriods(table: Table, version: string, baseline: string | null = null): AirlinePeriods {
  const sum = (v: string) => {
    const out = new Map<string, Map<string, Decimal>>();
    for (const r of table.rows) {
      if (r.Version !== v || r.Period === null || r.Period === undefined || String(r.Period) === "") continue;
      const a = String(r.Airline);
      const byPeriod = out.get(a) ?? new Map<string, Decimal>();
      const p = String(r.Period);
      byPeriod.set(p, (byPeriod.get(p) ?? new Decimal(0)).plus(String(r.Paid ?? 0)));
      out.set(a, byPeriod);
    }
    return out;
  };
  const now = sum(version);
  const was = baseline ? sum(baseline) : null;
  const periodsOf = (m: Map<string, Map<string, Decimal>>) => [...m.values()].flatMap((b) => [...b.keys()]);
  const periods = [...new Set([...periodsOf(now), ...(was ? periodsOf(was) : [])])].sort(naturalSort);
  const zero = new Decimal(0);
  const totalOf = (b: Map<string, Decimal> | undefined) => [...(b?.values() ?? [])].reduce((t, v) => t.plus(v), zero);
  const order = [...new Set([...now.keys(), ...(was?.keys() ?? [])])].sort(
    (x, y) => totalOf(now.get(y)).comparedTo(totalOf(now.get(x))) || totalOf(was?.get(y)).comparedTo(totalOf(was?.get(x))) || naturalSort(x, y),
  );
  const line = (airline: string, n: Map<string, Decimal> | undefined, b: Map<string, Decimal> | undefined): AirlinePeriodLine => {
    const values = periods.map((p) => {
      const a = n?.get(p);
      if (!was) return a ? a.toString() : null;
      const c = b?.get(p);
      return a || c ? (a ?? zero).minus(c ?? zero).toString() : null;
    });
    const total = values.reduce((t, v) => (v === null ? t : t.plus(v)), zero);
    if (!was) return { airline, values, total: total.toString() };
    const before = totalOf(b);
    return { airline, values, total: total.toString(), changePct: before.isZero() ? null : total.dividedBy(before).toString() };
  };
  const airlines = order.map((a) => line(a, now.get(a), was?.get(a)));
  const add = (m: Map<string, Map<string, Decimal>> | null) => {
    if (!m) return undefined;
    const out = new Map<string, Decimal>();
    for (const b of m.values()) for (const [p, v] of b) out.set(p, (out.get(p) ?? zero).plus(v));
    return out;
  };
  return { periods, airlines, total: line("Total", add(now), add(was)) };
}
