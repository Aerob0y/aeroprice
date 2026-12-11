/**
 * Scenario comparison view (step 5, issue #3): reads the `comparison` node (CALC-CMP) and lays a version beside its
 * base. Pure: only filters and sums of the node's rows, and one difference over a total; the per-row differences come
 * from the node.
 */
import DecimalBase from "decimal.js";
import type { ChartData } from "../contracts/chart.js";
import type { Table } from "../contracts/table.js";
import { BRIDGE_FALL, BRIDGE_RISE, BRIDGE_TOTAL } from "./bridge.js";
import { naturalSort } from "./aggregate.js";

/** Exact enough for sums of the node's 34-digit values (as in bridge.ts). */
const Decimal = DecimalBase.clone({ precision: 80, toExpNeg: -80, toExpPos: 80 });

/** Every version `comparison` compares, with its base, in natural order. */
export function comparedVersions(table: Table): { version: string; base: string }[] {
  const pairs = new Map<string, string>();
  for (const r of table.rows) pairs.set(String(r.Version), String(r["Base version"]));
  return [...pairs].sort((a, b) => naturalSort(a[0], b[0])).map(([version, base]) => ({ version, base }));
}

/** The financial years in `comparison` for one version, in order. */
export function comparisonYears(table: Table, version: string): string[] {
  return [...new Set(table.rows.filter((r) => r.Version === version).map((r) => String(r.FY)))].sort(naturalSort);
}

export interface SideBySideRow {
  measure: "Price" | "Revenue";
  item: string;
  unit: string;
  base: string;
  value: string;
  difference: string;
  /** Difference / base value; null when the base is zero. */
  percent: string | null;
}

export const TOTAL_REVENUE = "Total revenue";

const isBlank = (v: unknown) => v === null || v === undefined;

/**
 * GRA-SCN-001: each charge's price and revenue in the base and the version for one year, as `comparison` gives them,
 * then a total revenue row (sums over the charges).
 */
export function sideBySide(table: Table, version: string, fy: string): SideBySideRow[] {
  const rows = table.rows.filter((r) => r.Version === version && r.FY === fy);
  const out: SideBySideRow[] = [];
  for (const measure of ["Price", "Revenue"] as const) {
    for (const r of rows.filter((x) => x.Measure === measure).sort((a, b) => naturalSort(String(a.Item), String(b.Item)))) {
      out.push({
        measure,
        item: String(r.Item),
        unit: String(r.Unit),
        base: String(r["Base value"]),
        value: String(r.Value),
        difference: String(r.Difference),
        percent: isBlank(r["% difference"]) ? null : String(r["% difference"]),
      });
    }
  }
  const revenue = out.filter((r) => r.measure === "Revenue");
  if (revenue.length) {
    const add = (k: "base" | "value") => revenue.reduce((t, r) => t.plus(r[k]), new Decimal(0));
    const base = add("base"), value = add("value"), diff = value.minus(base);
    out.push({ measure: "Revenue", item: TOTAL_REVENUE, unit: revenue[0]!.unit, base: base.toString(), value: value.toString(), difference: diff.toString(), percent: base.isZero() ? null : diff.dividedBy(base).toString() });
  }
  return out;
}

/** The blocks that add to the revenue requirement in `building_blocks` (Revaluation and Other revenue negative). */
export const REQUIREMENT_STEPS = ["Opex", "Depreciation", "Revaluation", "Return on capital", "Tax", "Other revenue"] as const;
const REQUIREMENT = "Revenue requirement";

/**
 * GRA-SCN-002: a waterfall from the base's revenue requirement to the version's, one step per building block, summed
 * over the given end points (all when null) and years (all when null). Uses the bridge's series names so the C05
 * waterfall drawing applies.
 */
export function requirementBridgeData(table: Table, version: string, endPoints: string[] | null, fys: string[] | null): ChartData {
  const rows = table.rows.filter(
    (r) => r.Version === version && (fys === null || fys.includes(String(r.FY))) && (endPoints === null || endPoints.includes(String(r.Item))),
  );
  const base = rows.length ? String(rows[0]!["Base version"]) : "";
  const sum = (measure: string, col: "Value" | "Base value" | "Difference") =>
    rows.filter((r) => r.Measure === measure).reduce((t, r) => t.plus(String(r[col])), new Decimal(0));
  const categories = [base, ...REQUIREMENT_STEPS, version];
  const total: (string | null)[] = categories.map(() => null);
  const rise: (string | null)[] = categories.map(() => null);
  const fall: (string | null)[] = categories.map(() => null);
  total[0] = sum(REQUIREMENT, "Base value").toString();
  total[categories.length - 1] = sum(REQUIREMENT, "Value").toString();
  REQUIREMENT_STEPS.forEach((step, i) => {
    const d = sum(step, "Difference");
    (d.isNegative() ? fall : rise)[i + 1] = d.toString();
  });
  return {
    categories,
    series: [
      { name: BRIDGE_TOTAL, values: total },
      { name: BRIDGE_RISE, values: rise },
      { name: BRIDGE_FALL, values: fall },
    ],
    seriesColumn: "Step",
    versions: null,
    unit: "$000",
  };
}
