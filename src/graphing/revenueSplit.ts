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

/** The blocks of one charge's revenue in a year (GRA-RRS-003), in drawing order. */
export const CHARGE_BLOCKS = ["Return", "Depreciation", "Tax", "Opex", "Other revenue"] as const;
/** The waterfall's steps (GRA-RRS-004), in order. */
export const YEAR_STEPS = ["Existing asset return", "Existing depreciation", "New asset return", "New depreciation", "Tax", "Opex", "Other revenue"] as const;

export interface YearByCharge {
  /** One per charge (charge order): each block in $000 and as a share of the year's total, exact. */
  charges: { charge: string; total: string; blocks: Record<(typeof CHARGE_BLOCKS)[number], string>; shares: Record<(typeof CHARGE_BLOCKS)[number], string> }[];
  /** The year's total over every charge, and the waterfall's steps summed over every charge. */
  total: string;
  steps: Record<(typeof YEAR_STEPS)[number], string>;
}

/**
 * GRA-RRS-003, 004: one version's year by charge: each charge's share (charge_costs Share) of its end point's
 * revenue_split row, split into return, depreciation (less revaluation), tax, opex and other revenue, which add to
 * that share of the revenue requirement; each block also as a share of the year's total over every charge. The
 * steps split the same total into existing and new assets' return and depreciation, tax, opex and other revenue.
 * Null when the version has no such year.
 */
export function yearByCharge(split: Table | undefined, chargeCosts: Table | undefined, version: string, fy: string): YearByCharge | null {
  const X = Decimal.clone({ precision: 80, toExpNeg: -80, toExpPos: 80 });
  const n = (v: unknown) => new X(v === null || v === undefined || v === "" ? 0 : String(v));
  const rowOf = new Map((split?.rows ?? []).filter((r) => text(r.Version) === version && text(r.FY) === fy).map((r) => [text(r["End point"]), r]));
  const costs = (chargeCosts?.rows ?? []).filter((r) => text(r.Version) === version && text(r.FY) === fy && rowOf.has(text(r.Recovers)));
  if (!costs.length) return null;
  const zero = () => Object.fromEntries(YEAR_STEPS.map((s) => [s, new X(0)])) as Record<(typeof YEAR_STEPS)[number], InstanceType<typeof X>>;
  const steps = zero();
  const each = costs
    .map((c) => {
      const r = rowOf.get(text(c.Recovers))!;
      const share = n(c.Share);
      const part = (...cols: string[]) => cols.reduce((t, col) => t.plus(n(r[col])), new X(0)).times(share);
      const s = {
        "Existing asset return": part("Existing return"),
        "Existing depreciation": part("Existing depreciation", "Existing revaluation"),
        "New asset return": part("New capex return"),
        "New depreciation": part("New capex depreciation", "New capex revaluation"),
        Tax: part("Existing tax", "New capex tax"),
        Opex: part("Opex"),
        "Other revenue": part("Other revenue"),
      };
      for (const k of YEAR_STEPS) steps[k] = steps[k].plus(s[k]);
      const blocks = { Return: s["Existing asset return"].plus(s["New asset return"]), Depreciation: s["Existing depreciation"].plus(s["New depreciation"]), Tax: s.Tax, Opex: s.Opex, "Other revenue": s["Other revenue"] };
      return { charge: text(c.Charge), blocks, total: CHARGE_BLOCKS.reduce((t, b) => t.plus(blocks[b]), new X(0)) };
    })
    .sort((a, b) => naturalSort(a.charge, b.charge));
  const total = each.reduce((t, c) => t.plus(c.total), new X(0));
  const asShare = (v: InstanceType<typeof X>) => (total.isZero() ? "0" : v.dividedBy(total).toString());
  return {
    charges: each.map((c) => ({
      charge: c.charge,
      total: c.total.toString(),
      blocks: Object.fromEntries(CHARGE_BLOCKS.map((b) => [b, c.blocks[b].toString()])) as Record<(typeof CHARGE_BLOCKS)[number], string>,
      shares: Object.fromEntries(CHARGE_BLOCKS.map((b) => [b, asShare(c.blocks[b])])) as Record<(typeof CHARGE_BLOCKS)[number], string>,
    })),
    total: total.toString(),
    steps: Object.fromEntries(YEAR_STEPS.map((k) => [k, steps[k].toString()])) as Record<(typeof YEAR_STEPS)[number], string>,
  };
}

/** GRA-RRS-003: the year by charge as a stacked bar per charge, a segment per block, in $000 or as shares of the total. */
export function yearByChargeChart(y: YearByCharge, as: "dollars" | "shares"): ChartData {
  const blocks = CHARGE_BLOCKS.filter((b) => y.charges.some((c) => !new Decimal(c.blocks[b]).isZero()));
  return {
    categories: y.charges.map((c) => c.charge),
    series: blocks.map((b) => ({ name: b, values: y.charges.map((c) => (as === "shares" ? c.shares[b] : c.blocks[b])) })),
    seriesColumn: "Block",
    unit: as === "shares" ? "share" : "$000",
  };
}

/** GRA-RRS-004: the waterfall from nothing to the year's total: one step per part that is not zero, then the total. */
export function yearWaterfall(y: YearByCharge, total: string, rise: string, fall: string): ChartData {
  const steps = YEAR_STEPS.filter((k) => !new Decimal(y.steps[k]).isZero());
  const categories = [...steps, "Revenue"];
  return {
    categories,
    series: [
      { name: total, values: categories.map((_, j) => (j === steps.length ? y.total : null)) },
      { name: rise, values: categories.map((_, j) => (j < steps.length && new Decimal(y.steps[steps[j]!]).isPositive() ? y.steps[steps[j]!] : null)) },
      { name: fall, values: categories.map((_, j) => (j < steps.length && new Decimal(y.steps[steps[j]!]).isNegative() ? y.steps[steps[j]!] : null)) },
    ],
    seriesColumn: "Step",
    versions: null,
    unit: "$000",
    aggregation: { kind: "none", acrossCategories: false, acrossSeries: false },
  };
}
