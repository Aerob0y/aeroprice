/**
 * Revaluation rules (spec CALC-REVAL). An optional `revaluations` input file says, for a part of the asset base and
 * the capital plan, which index revalues it, how, and in which years:
 *
 *   Version    optional; blank applies to every version
 *   Dimension  All, Class group, Asset class, Pool, Source (Existing or Capital plan) or Asset (an asset ID or a
 *              capex project)
 *   Value      the member of that dimension the row applies to (blank for All)
 *   Index      an escalator (CALC-ESC-001) such as CPI, 2%, Flat or a series from the escalators file; blank keeps the
 *              model's own rate (a Revaluation rate parameter, else the revaluation escalator, else CPI)
 *   Method     Opening (the default: rate x opening value), Opening and additions (rate x opening value plus that
 *              year's additions) or None (not revalued)
 *   From, To   the first and last financial years it applies to, written FY2027 or 2027; blank is open-ended
 *
 * For a line and year the last matching row in the file decides, so general rows go first and exceptions after. A
 * line and year that no row matches is revalued as without the file (the class's Revalued flag, the Revalue
 * switches and rates of CALC-AST-007 and CALC-AST-017).
 */
import type { Table } from "../contracts/table.js";

export const REVALUATIONS = "revaluations";
export const REVALUATION_DIMENSIONS = ["All", "Class group", "Asset class", "Pool", "Source", "Asset"] as const;
export type RevaluationDimension = (typeof REVALUATION_DIMENSIONS)[number];
export const REVALUATION_METHODS = ["Opening", "Opening and additions", "None"] as const;
export type RevaluationMethod = (typeof REVALUATION_METHODS)[number];

export interface RevaluationRule {
  version: string | null;
  dimension: RevaluationDimension;
  value: string;
  /** The escalator; null keeps the model's own rate. */
  index: string | null;
  method: RevaluationMethod;
  from: number | null;
  to: number | null;
}

/** What a rule is matched on: a line of the roll-forward. */
export interface RevaluedLine {
  asset: string;
  source: string;
  classGroup: string;
  assetClass: string;
  pool: string | null;
}

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

function year(v: unknown, where: string, col: string): number | null {
  const t = text(v);
  if (t === "") return null;
  const m = /^(?:FY)?(\d{4})$/i.exec(t);
  if (!m) throw new Error(`${where}: ${col} ${t} is not a financial year; write it like FY2027`);
  return Number(m[1]);
}

/** The rules of a `revaluations` table, in file order; a wrong dimension, method or year is an error naming the row. */
export function revaluationRules(table: Table | undefined): RevaluationRule[] {
  return (table?.rows ?? []).map((r, i) => {
    const where = `revaluations row ${i + 2}`;
    const dim = REVALUATION_DIMENSIONS.find((d) => d.toLowerCase() === (text(r.Dimension) || "All").toLowerCase());
    if (!dim) throw new Error(`${where}: Dimension ${text(r.Dimension)} is not one of ${REVALUATION_DIMENSIONS.join(", ")}`);
    const value = dim === "All" ? "" : text(r.Value);
    if (dim !== "All" && value === "") throw new Error(`${where}: give the ${dim} it applies to in Value`);
    const method = REVALUATION_METHODS.find((m) => m.toLowerCase() === (text(r.Method) || "Opening").toLowerCase());
    if (!method) throw new Error(`${where}: Method ${text(r.Method)} is not one of ${REVALUATION_METHODS.join(", ")}`);
    const from = year(r.From, where, "From");
    const to = year(r.To, where, "To");
    if (from !== null && to !== null && to < from) throw new Error(`${where}: To (FY${to}) is before From (FY${from})`);
    return { version: text(r.Version) || null, dimension: dim, value, index: text(r.Index) || null, method, from, to };
  });
}

/** Whether a rule covers a line (any version or year). */
export function ruleCovers(rule: RevaluationRule, line: RevaluedLine): boolean {
  return dimensionCovers(rule.dimension, rule.value, line);
}

/** Whether a line's Dimension is Value, not case sensitive (All covers every line); shared with disposals (CALC-DISP-001). */
export function dimensionCovers(dimension: RevaluationDimension, value: string, line: RevaluedLine): boolean {
  const v = value.toLowerCase();
  switch (dimension) {
    case "All": return true;
    case "Class group": return line.classGroup.toLowerCase() === v;
    case "Asset class": return line.assetClass.toLowerCase() === v;
    case "Pool": return (line.pool ?? "").toLowerCase() === v;
    case "Source": return line.source.toLowerCase() === v;
    case "Asset": return line.asset.toLowerCase() === v;
  }
}

/** The rules for one version that cover a line, in file order. */
export function lineRules(rules: readonly RevaluationRule[], version: string, line: RevaluedLine): RevaluationRule[] {
  return rules.filter((r) => (r.version === null || r.version === version) && ruleCovers(r, line));
}

/** The rule that decides a year, from a line's rules: the last one whose years include it; null when none does. */
export function ruleAt(rules: readonly RevaluationRule[], fy: number): RevaluationRule | null {
  for (let i = rules.length - 1; i >= 0; i--) {
    const r = rules[i]!;
    if ((r.from === null || fy >= r.from) && (r.to === null || fy <= r.to)) return r;
  }
  return null;
}
