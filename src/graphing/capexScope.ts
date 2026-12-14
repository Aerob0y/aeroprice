/**
 * Aero-share capex (GRA-CAPEX-008, 009): the capital plan as all capex or only its priced (aeronautical) share, the
 * `allocated:capex` rows whose end point a charge recovers, and its totals by pricing period for two versions. Pure.
 */
import Decimal from "decimal.js";
import type { Table } from "../contracts/table.js";
import { naturalSort } from "./aggregate.js";

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

/** The two scopes every capex view offers. */
export const ALL_CAPEX = "All capex";
export const PRICED_CAPEX = "Priced share";
export type CapexScope = typeof ALL_CAPEX | typeof PRICED_CAPEX;

/**
 * GRA-CAPEX-008: the capex rows a view draws: with "Priced share" and an allocation, the `allocated:capex` rows whose
 * End point is in `priced` (so a project counts only its aeronautical part); otherwise every `input:capex` row.
 */
export function scopedCapex(input: Table | undefined, allocated: Table | undefined, priced: readonly string[], scope: CapexScope): Table | undefined {
  if (scope !== PRICED_CAPEX || !allocated) return input;
  const ends = new Set(priced);
  return { ...allocated, rows: allocated.rows.filter((r) => ends.has(text(r["End point"]))) };
}

export interface CapexPeriodTotals {
  /** The pricing periods of the chosen version, each with its first and last year. */
  periods: { period: string; from: string; to: string }[];
  /** The chosen version, the baseline (when given) and the chosen less the baseline: $000 per period and over all. */
  lines: { name: string; values: string[]; total: string }[];
}

/**
 * GRA-CAPEX-009: the Amount of `table` (already timed and scoped) summed over each pricing period's years, for the
 * chosen version and, when given, the baseline over the same years, then their difference; years outside a period are
 * left out, and every value is the exact sum of its rows.
 */
export function capexPeriodTotals(table: Table, periods: readonly { period: string; fys: readonly string[] }[], version: string, baseline: string | null): CapexPeriodTotals {
  const sum = (v: string) =>
    periods.map((p) => {
      const fys = new Set(p.fys);
      return table.rows.filter((r) => text(r.Version) === v && fys.has(text(r.FY))).reduce((t, r) => t.plus(text(r.Amount) || "0"), new Decimal(0));
    });
  const line = (name: string, values: Decimal[]) => ({ name, values: values.map((x) => x.toString()), total: values.reduce((t, x) => t.plus(x), new Decimal(0)).toString() });
  const now = sum(version);
  const lines = [line(version, now)];
  if (baseline && baseline !== version) {
    const was = sum(baseline);
    lines.push(line(baseline, was), line(`${version} less ${baseline}`, now.map((x, i) => x.minus(was[i]!))));
  }
  const sorted = [...periods].sort((a, b) => naturalSort(a.fys[0] ?? "", b.fys[0] ?? ""));
  return { periods: sorted.map((p) => ({ period: p.period, from: p.fys[0] ?? "", to: p.fys.at(-1) ?? "" })), lines };
}
