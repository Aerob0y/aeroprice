/**
 * The Reserve Bank's daily wholesale interest rates (table B2, `hb2-daily-close.xlsx`) as bond yields by day
 * (spec INP-RBNZ). The Data sheet has a group row, a series row (a bond's maturity month, e.g. "May 2028"), then
 * notes, unit and series id rows, then one row per business day. Only the nominal government bonds are read
 * ("Secondary market government bond closing yields" with a month and year); New Zealand government bonds mature on
 * the 15th of their month. Inflation-indexed bonds, swaps and bank bills are left out.
 */
import type { YieldDay } from "../contracts/rates.js";

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const NOMINAL = /^secondary market government bond/i;
const MATURITY = /^([A-Za-z]+)\s+(\d{4})$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface BondColumn {
  /** The series name as published, e.g. "May 2028". */
  label: string;
  /** ISO maturity, the 15th of that month. */
  maturity: string;
}

export interface Rbnz {
  bonds: BondColumn[];
  days: YieldDay[];
  /** First and last day with data. */
  first: string;
  last: string;
}

/** Read the B2 Data sheet's cells (text, header rows first) into bond yields by day; an error if it is not B2. */
export function readRbnzB2(rows: readonly (readonly string[])[]): Rbnz {
  const groupRow = rows.findIndex((r) => r.some((c) => NOMINAL.test(c.trim())));
  if (groupRow < 0 || !rows[groupRow + 1]) throw new Error('This is not the Reserve Bank B2 table: no "Secondary market government bond closing yields" columns');
  const groups = rows[groupRow]!;
  const series = rows[groupRow + 1]!;
  const cols: (BondColumn & { col: number })[] = [];
  groups.forEach((g, col) => {
    const m = MATURITY.exec((series[col] ?? "").trim());
    if (!NOMINAL.test(g.trim()) || !m) return;
    const month = MONTHS.indexOf(m[1]!.toLowerCase());
    if (month < 0) return;
    cols.push({ col, label: `${m[1]} ${m[2]}`, maturity: `${m[2]}-${String(month + 1).padStart(2, "0")}-15` });
  });
  if (!cols.length) throw new Error("The B2 table has no nominal government bond columns with a maturity month");
  const days: YieldDay[] = [];
  for (const r of rows.slice(groupRow + 2)) {
    const date = (r[0] ?? "").trim().slice(0, 10);
    if (!DATE.test(date)) continue;
    const bonds = cols.flatMap(({ col, maturity }) => {
      const v = (r[col] ?? "").trim();
      return v !== "" && Number.isFinite(Number(v)) ? [{ maturity, yield: v }] : [];
    });
    if (bonds.length) days.push({ date, bonds });
  }
  if (!days.length) throw new Error("The B2 table has no days with bond yields");
  days.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { bonds: cols.map(({ label, maturity }) => ({ label, maturity })), days, first: days[0]!.date, last: days[days.length - 1]!.date };
}
