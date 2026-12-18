/**
 * "How the price is solved" (GRA-SOLVE-001, 002): for one pricing and charge, or all charges, the `prices` rows laid
 * out as the sum the model does in each pricing period: revenue needed and indexed volume, each discounted, their
 * period totals, the price they give and the revenue collected under it. Pure, from `prices` alone, so every figure
 * is the model's own.
 */
import DecimalBase from "decimal.js";
import type { Table } from "../contracts/table.js";
import { naturalSort } from "./aggregate.js";

/** The calculation's own precision, so the sums here repeat the model's figures digit for digit. */
const Decimal = DecimalBase.clone({ precision: 34, rounding: DecimalBase.ROUND_HALF_EVEN, toExpNeg: -40, toExpPos: 40 });
type Decimal = InstanceType<typeof Decimal>;

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const dec = (v: unknown) => new Decimal(text(v) || "0");
const ZERO = new Decimal(0);

/** Every charge together. */
export const ALL_CHARGES = "All charges";

export interface SolveYear {
  fy: string;
  /** $000: the revenue requirement the charge recovers (net of other revenue). */
  needed: string;
  discount: string;
  /** $000: needed x discount factor. */
  neededPV: string;
  /** Volume (by basis), the price index and their product discounted; null for all charges together. */
  volume: string | null;
  index: string | null;
  unitsPV: string | null;
  /** $ per unit, as in `prices`; null for all charges together. */
  price: string | null;
  /** $000 collected, and discounted. */
  revenue: string;
  revenuePV: string;
  locked: boolean;
}

export interface SolvePeriod {
  period: string;
  years: SolveYear[];
  /** $000 totals over the period. */
  neededPV: string;
  revenuePV: string;
  /** The period's discounted indexed volume, and the first-year price it gives (PV needed x 1000 / PV of indexed volume). */
  unitsPV: string | null;
  firstPrice: string | null;
  /**
   * Whether the period is the plain sum (no locked years, no weighted group, no overall tilt, no cash-flow timing), so
   * the first-year price times each year's index is the model's price exactly. Otherwise the table still shows the
   * model's prices and the discounted totals, and says it is not the plain sum.
   */
  plain: boolean;
}

export interface PriceSolve {
  version: string;
  charge: string;
  basis: string;
  periods: SolvePeriod[];
}

/** The charges a pricing prices, for the picker. */
export const solveCharges = (prices: Table | undefined, version: string): string[] =>
  [...new Set((prices?.rows ?? []).filter((r) => text(r.Version) === version).map((r) => text(r.Charge)))].sort(naturalSort);

/** GRA-SOLVE-001: the solve of one charge (or ALL_CHARGES) of one pricing, period by period; null when it has no rows. */
export function priceSolve(prices: Table | undefined, version: string, charge: string): PriceSolve | null {
  const all = charge === ALL_CHARGES;
  const rows = (prices?.rows ?? []).filter((r) => text(r.Version) === version && (all || text(r.Charge) === charge));
  if (!rows.length) return null;
  const byPeriod = new Map<string, Table["rows"]>();
  for (const r of rows) byPeriod.set(text(r.Period), [...(byPeriod.get(text(r.Period)) ?? []), r]);
  const periods: SolvePeriod[] = [...byPeriod].map(([period, list]) => {
    const fys = [...new Set(list.map((r) => text(r.FY)))].sort(naturalSort);
    const years: SolveYear[] = fys.map((fy) => {
      const here = list.filter((r) => text(r.FY) === fy);
      const discount = dec(here[0]!["Discount factor"]);
      const needed = here.reduce((s, r) => s.plus(dec(r["Revenue requirement"])), ZERO);
      const revenue = here.reduce((s, r) => s.plus(dec(r.Revenue)), ZERO);
      const one = all ? null : here[0]!;
      const volume = one ? dec(one.Volume) : null;
      const index = one ? dec(one["Price index"]) : null;
      return {
        fy,
        needed: needed.toString(),
        discount: discount.toString(),
        neededPV: needed.times(discount).toString(),
        volume: volume?.toString() ?? null,
        index: index?.toString() ?? null,
        unitsPV: volume && index ? volume.times(index).times(discount).toString() : null,
        price: one ? dec(one.Price).toString() : null,
        revenue: revenue.toString(),
        revenuePV: revenue.times(discount).toString(),
        locked: here.some((r) => text(r.Locked) === "Yes"),
      };
    });
    const sum = (k: "neededPV" | "revenuePV" | "unitsPV") => years.reduce((s, y) => s.plus(y[k] ?? "0"), ZERO);
    const unitsPV = all ? null : sum("unitsPV");
    const firstPrice = unitsPV && !unitsPV.isZero() ? sum("neededPV").times(1000).dividedBy(unitsPV) : null;
    const plain =
      !all &&
      firstPrice !== null &&
      !years.some((y) => y.locked) &&
      list.every((r) => text(r["Tilted to"]) === "Period" || text(r["Tilted to"]) === "") &&
      years.every((y) => firstPrice.times(y.index!).equals(y.price!));
    return { period, years, neededPV: sum("neededPV").toString(), revenuePV: sum("revenuePV").toString(), unitsPV: unitsPV?.toString() ?? null, firstPrice: firstPrice?.toString() ?? null, plain };
  });
  periods.sort((a, b) => naturalSort(a.years[0]?.fy ?? "", b.years[0]?.fy ?? ""));
  const basis = all ? "" : text(rows[0]!.Basis);
  return { version, charge, basis, periods };
}
