/**
 * The revenue requirement split (GRA-RRS-001, 002): opex, existing assets, new capex and other revenue from
 * `revenue_split`, summed over the priced end points, by year or by pricing period, for the chosen version and a
 * baseline side by side. Pure: exact sums only.
 */
import Decimal from "decimal.js";
import type { ChartData } from "../contracts/chart.js";
import type { Table } from "../contracts/table.js";
import { naturalSort } from "./aggregate.js";

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
/** The parts stacked, in order (CALC-RRS-001). */
export const SPLIT_PARTS = ["Opex", "Existing assets", "New capex", "Other revenue"] as const;

/**
 * GRA-RRS-001: one stack per version in `versions` (the first the chosen one), a segment per part, summed over the rows
 * whose end point is in `priced` (every row when `priced` is empty) and over each category's years: each FY, or with
 * `periods` each pricing period's years (categories "PSE4 (FY2027–FY2031)"). A part that is zero in every category of
 * every version is left out; null when nothing is left.
 */
export function revenueSplitData(table: Table | undefined, versions: readonly string[], priced: readonly string[], periods: readonly { period: string; fys: readonly string[] }[] | null = null): ChartData | null {
  if (!table || !versions.length) return null;
  const ends = new Set(priced);
  const rows = table.rows.filter((r) => versions.includes(text(r.Version)) && (!ends.size || ends.has(text(r["End point"]))));
  const cats = periods
    ? periods.map((p) => ({ name: `${p.period} (${p.fys[0]}–${p.fys.at(-1)})`, fys: new Set(p.fys) }))
    : [...new Set(rows.map((r) => text(r.FY)))].sort(naturalSort).map((fy) => ({ name: fy, fys: new Set([fy]) }));
  if (!cats.length) return null;
  const several = versions.length > 1;
  const series: ChartData["series"] = [];
  for (const part of SPLIT_PARTS) {
    const per = versions.map((v) => ({
      v,
      values: cats.map((c) => {
        const mine = rows.filter((r) => text(r.Version) === v && c.fys.has(text(r.FY)));
        return mine.length ? mine.reduce((t, r) => t.plus(text(r[part]) || "0"), new Decimal(0)).toString() : null;
      }),
    }));
    if (per.every((p) => p.values.every((x) => x === null || new Decimal(x).isZero()))) continue;
    for (const p of per) series.push({ name: several ? `${part} (${p.v})` : part, group: part, version: p.v, values: p.values });
  }
  if (!series.length) return null;
  return {
    categories: cats.map((c) => c.name),
    series,
    seriesColumn: "Part",
    versions: { list: [...versions], primary: versions[0]! },
    domain: { groups: [...SPLIT_PARTS], versions: [...versions] },
    unit: "$000",
    aggregation: { kind: "sum", acrossCategories: true, acrossSeries: true },
  };
}
