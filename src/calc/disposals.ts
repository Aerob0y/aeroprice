/**
 * Disposal rules (spec CALC-DISP). An optional `disposals` input file says which parts of the asset base and the
 * capital plan are sold, scrapped or transferred, when, how much of them, and for what:
 *
 *   Version    optional; blank applies to every version
 *   Dimension  Asset (the default: an asset ID or a capex project), All, Class group, Asset class, Pool or Source
 *              (Existing or Capital plan)
 *   Value      the member of that dimension the row applies to (blank for All)
 *   Date       when it leaves: a date (2029-03-31) or a financial year (FY2029 or 2029); it leaves at the end of
 *              that financial year
 *   Share      the share of what is left of each line that leaves, above 0 and up to 1; blank is 1 (all of it)
 *   Proceeds   optional sale price ($000) for everything the row disposes, split over its lines by the value each
 *              disposes; blank records no sale price and no gain or loss, 0 records a scrapping (a loss)
 *   Buyer      Other (the default), Related party or Regulated supplier; as in the ComCom information disclosure
 *              definitions, a gain or loss is only recognised on a sale to another party
 *
 * A line leaves at its opening value less that year's depreciation (plus any additions that year), the regulatory
 * value of a disposed asset in the ComCom definitions, so the share that leaves is not revalued in its disposal
 * year. An asset register's own Disposal date is a row of this file for that asset, with all of it leaving and no
 * proceeds.
 */
import type { Table } from "../contracts/table.js";
import { Decimal } from "./decimal.js";
import { REVALUATION_DIMENSIONS, dimensionCovers, type RevaluationDimension, type RevaluedLine } from "./revaluations.js";
import { financialYearOf } from "./time.js";

export const DISPOSALS = "disposals";
export const BUYERS = ["Other", "Related party", "Regulated supplier"] as const;
export type Buyer = (typeof BUYERS)[number];

export interface DisposalRule {
  version: string | null;
  dimension: RevaluationDimension;
  value: string;
  /** The financial year it leaves at the end of. */
  fy: number;
  /** The share of what is left that leaves (0 < share <= 1). */
  share: Decimal;
  /** The sale price of everything the row disposes; null when none is given. */
  proceeds: Decimal | null;
  buyer: Buyer;
}

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const ONE = new Decimal(1);

/** A Date cell as a financial year: an ISO date, FY2029 or 2029. */
function yearOf(v: unknown, yearEndMonth: number, where: string): number {
  const t = text(v);
  if (t === "") throw new Error(`${where}: give the Date it is disposed of, like 2029-03-31 or FY2029`);
  const fy = /^(?:FY)?(\d{4})$/i.exec(t);
  if (fy) return Number(fy[1]);
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return financialYearOf(t, yearEndMonth);
  throw new Error(`${where}: Date ${t} is not a date or a financial year; write it like 2029-03-31 or FY2029`);
}

function amount(v: unknown, where: string, col: string): Decimal | null {
  const t = text(v);
  if (t === "") return null;
  try {
    return new Decimal(t.replace(/,/g, ""));
  } catch {
    throw new Error(`${where}: ${col} ${t} is not a number`);
  }
}

/**
 * The rules of a `disposals` table, in file order (CALC-DISP-002): a wrong dimension or buyer, no Value, a Date that
 * is not a date or financial year, or a Share outside (0, 1] is an error naming the row.
 */
export function disposalRules(table: Table | undefined, yearEndMonth: number): DisposalRule[] {
  return (table?.rows ?? []).map((r, i) => {
    const where = `disposals row ${i + 2}`;
    const dim = REVALUATION_DIMENSIONS.find((d) => d.toLowerCase() === (text(r.Dimension) || "Asset").toLowerCase());
    if (!dim) throw new Error(`${where}: Dimension ${text(r.Dimension)} is not one of ${REVALUATION_DIMENSIONS.join(", ")}`);
    const value = dim === "All" ? "" : text(r.Value);
    if (dim !== "All" && value === "") throw new Error(`${where}: give the ${dim} it applies to in Value`);
    const share = amount(r.Share, where, "Share") ?? ONE;
    if (share.lte(0) || share.gt(ONE)) throw new Error(`${where}: Share must be above 0 and at most 1 (all of it), got ${share.toString()}`);
    const buyer = BUYERS.find((b) => b.toLowerCase() === (text(r.Buyer) || "Other").toLowerCase());
    if (!buyer) throw new Error(`${where}: Buyer ${text(r.Buyer)} is not one of ${BUYERS.join(", ")}`);
    return { version: text(r.Version) || null, dimension: dim, value, fy: yearOf(r.Date, yearEndMonth, where), share, proceeds: amount(r.Proceeds, where, "Proceeds"), buyer };
  });
}

/** The rules for one version that cover a line, in file order. */
export function lineDisposals(rules: readonly DisposalRule[], version: string, line: RevaluedLine): DisposalRule[] {
  return rules.filter((r) => (r.version === null || r.version === version) && dimensionCovers(r.dimension, r.value, line));
}
