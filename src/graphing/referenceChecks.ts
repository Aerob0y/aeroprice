/**
 * Checks against another model's figures (GRA-REFCHK-001, 002): an optional `reference_results` input (Measure, Year,
 * Charge, Class, Value) set beside this model's own results for the chosen pricing, with the difference. Never priced,
 * never in a share file (STO-REFCHK-001). Pure.
 */
import DecimalBase from "decimal.js";
import type { ChartData } from "../contracts/chart.js";
import type { Table } from "../contracts/table.js";
import { naturalSort } from "./aggregate.js";

const Decimal = DecimalBase.clone({ precision: 34, rounding: DecimalBase.ROUND_HALF_EVEN, toExpNeg: -40, toExpPos: 40 });
type Decimal = InstanceType<typeof Decimal>;
const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

/** The input's dataset name. */
export const REFERENCE_RESULTS = "reference_results";

/** The measures a reference file can give, where this model's figure comes from, and what may narrow it. */
export const REFERENCE_MEASURES = [
  { name: "Price", node: "prices", column: "Price", by: "Charge", needs: true, note: "$ per unit of the charge's basis" },
  { name: "Revenue", node: "prices", column: "Revenue", by: "Charge", needs: false, note: "$000" },
  { name: "Revenue requirement", node: "prices", column: "Revenue requirement", by: "Charge", needs: false, note: "$000" },
  { name: "Asset value", node: "asset_roll", column: "Closing", by: "Class", needs: false, note: "$000, closing" },
  { name: "Depreciation", node: "asset_roll", column: "Depreciation", by: "Class", needs: false, note: "$000" },
] as const;

export interface ReferenceLine {
  measure: string;
  year: string;
  /** The charge or class (class group or asset class) it is narrowed to, "" for the whole. */
  part: string;
  theirs: string;
  /** This model's figure, null when it has none to compare. */
  ours: string | null;
  /** Ours less theirs, and as a share of theirs; null when either is missing (or theirs is zero, for the share). */
  difference: string | null;
  share: string | null;
}

export interface ReferenceChecks {
  lines: ReferenceLine[];
  /** Plain problems with rows that can't be compared (an unknown measure, a price with no charge). */
  problems: string[];
}

/** A year as "FY2028", from "FY2028", "fy2028" or 2028. */
const fy = (v: unknown) => {
  const m = /^\s*(?:FY)?\s*(\d{4})\s*$/i.exec(text(v));
  return m ? `FY${m[1]}` : null;
};

/**
 * GRA-REFCHK-001: each reference row beside this model's figure for `version` and its year: a price is the charge's
 * own; revenue and revenue requirement sum over the charges (or the one named); asset value (closing) and depreciation
 * sum `asset_roll` over every asset (or a class group or asset class named in Class). The difference is ours less
 * theirs, exact; rows with an unknown measure, a bad year or a price with no charge are listed as problems.
 */
export function referenceChecks(reference: Table | undefined, results: Readonly<Record<string, Table | undefined>>, version: string): ReferenceChecks {
  const lines: ReferenceLine[] = [];
  const problems: string[] = [];
  (reference?.rows ?? []).forEach((r, i) => {
    const row = `Row ${i + 2}`;
    const name = text(r.Measure);
    const m = REFERENCE_MEASURES.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (!m) return void problems.push(`${row}: "${name}" is not a measure this check knows; use ${REFERENCE_MEASURES.map((x) => x.name).join(", ")}.`);
    const year = fy(r.Year);
    if (!year) return void problems.push(`${row}: "${text(r.Year)}" is not a year; write FY2028 or 2028.`);
    const part = text(m.by === "Charge" ? r.Charge : r.Class);
    if (m.needs && !part) return void problems.push(`${row}: a ${m.name.toLowerCase()} needs a Charge.`);
    let theirs: Decimal;
    try {
      theirs = new Decimal(text(r.Value));
    } catch {
      return void problems.push(`${row}: "${text(r.Value)}" is not a number.`);
    }
    const table = results[m.node];
    const mine = (table?.rows ?? []).filter((x) => text(x.Version) === version && text(x.FY) === year && (!part || (m.by === "Charge" ? text(x.Charge) === part : text(x["Class group"]) === part || text(x["Asset class"]) === part)));
    const ours = mine.length ? mine.reduce((s, x) => s.plus(text(x[m.column]) || "0"), new Decimal(0)) : null;
    const diff = ours ? ours.minus(theirs) : null;
    lines.push({ measure: m.name, year, part, theirs: theirs.toString(), ours: ours?.toString() ?? null, difference: diff?.toString() ?? null, share: diff && !theirs.isZero() ? diff.dividedBy(theirs).toString() : null });
  });
  lines.sort((a, b) => naturalSort(a.measure, b.measure) || naturalSort(a.part, b.part) || naturalSort(a.year, b.year));
  return { lines, problems };
}

/** The measures a check has, in the order of REFERENCE_MEASURES. */
export const referenceMeasures = (c: ReferenceChecks): string[] => REFERENCE_MEASURES.map((m): string => m.name).filter((n) => c.lines.some((l) => l.measure === n));

/**
 * GRA-REFCHK-002: one measure's differences (ours less theirs) by year, one bar series per charge or class ("All" for
 * the whole); null when the measure has no lines.
 */
export function referenceDifferenceData(c: ReferenceChecks, measure: string): ChartData | null {
  const mine = c.lines.filter((l) => l.measure === measure);
  if (!mine.length) return null;
  const years = [...new Set(mine.map((l) => l.year))].sort(naturalSort);
  const parts = [...new Set(mine.map((l) => l.part))].sort(naturalSort);
  return {
    categories: years,
    series: parts.map((p) => ({ name: p || "All", values: years.map((y) => mine.find((l) => l.year === y && l.part === p)?.difference ?? null) })),
    seriesColumn: "Part",
    unit: REFERENCE_MEASURES.find((m) => m.name === measure)?.note ?? null,
  };
}
