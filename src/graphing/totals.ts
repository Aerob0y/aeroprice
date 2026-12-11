/**
 * Totals for chart data, exact with Decimal. Versions are never added together: the totals across series are kept
 * separately for each version shown.
 */
import Decimal from "decimal.js";
import type { ChartData } from "../contracts/chart.js";

/** The exact sum of the values given, or null when every value is empty. */
export function sum(values: readonly (string | null | undefined)[]): string | null {
  const filled = values.filter((v): v is string => v !== null && v !== undefined);
  return filled.length ? filled.reduce((t, v) => t.plus(new Decimal(v)), new Decimal(0)).toString() : null;
}

export interface Totals {
  /** One total per series: the sum of its values across every category. */
  bySeries: (string | null)[];
  /** The totals across series for each category, one entry per version shown (version null when there is one). */
  byCategory: { version: string | null; values: (string | null)[]; total: string | null }[];
}

/**
 * Totals of chart data. When the series are running totals (cumulative), a total along the categories is the last
 * running total, not the sum of them.
 */
export function totals(data: ChartData): Totals {
  const versions = [...new Set(data.series.map((s) => s.version ?? null))];
  const allowedAlong = data.aggregation?.acrossCategories !== false;
  const along = (values: (string | null)[]) => !allowedAlong ? null : (data.cumulative ? ([...values].reverse().find((v) => v !== null) ?? null) : sum(values));
  const ratioTotal = (s: ChartData["series"][number]) => {
    if (!s.ratioParts || !allowedAlong) return null;
    const n = sum(s.ratioParts.numerator), d = sum(s.ratioParts.denominator);
    return n === null || d === null || new Decimal(d).isZero() ? null : new Decimal(n).times(s.ratioParts.scale).div(d).toString();
  };
  const pooledRatio = (part: ChartData["series"], indices: number[]) => {
    const n = sum(part.flatMap((s) => indices.map((i) => s.ratioParts?.numerator[i] ?? null)));
    const d = sum(part.flatMap((s) => indices.map((i) => s.ratioParts?.denominator[i] ?? null)));
    const scale = part[0]?.ratioParts?.scale;
    return n === null || d === null || scale === undefined || new Decimal(d).isZero() ? null : new Decimal(n).times(scale).div(d).toString();
  };
  return {
    bySeries: data.series.map((s) => data.aggregation?.kind === "ratio" ? ratioTotal(s) : along(s.values)),
    byCategory: versions.map((version) => {
      const part = data.series.filter((s) => (s.version ?? null) === version);
      const values = data.categories.map((_, i) => data.aggregation?.acrossSeries === false ? null : data.aggregation?.kind === "ratio" ? pooledRatio(part, [i]) : sum(part.map((s) => s.values[i])));
      return { version, values, total: data.aggregation?.kind === "ratio" ? (allowedAlong ? pooledRatio(part, data.categories.map((_, i) => i)) : null) : along(values) };
    }),
  };
}
