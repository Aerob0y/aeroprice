/**
 * A chart as a table (GRA-TABLE-001 to 004): the numbers the chart draws with the series as rows and the categories
 * (usually years) as columns, then a total, the growth a year and, where a second pricing is compared, the change in
 * value and in per cent. Exact with Decimal and pure, so the sums can be tested without a browser.
 */
import Decimal from "decimal.js";
import type { ChartData } from "../contracts/chart.js";
import { sum, totals } from "./totals.js";
import { isRate, splitUnit, unitWords } from "./units.js";

export type ChartTableRowKind = "series" | "total" | "growth" | "change" | "changePct";

export interface ChartTableRow {
  kind: ChartTableRowKind;
  /** The series' name, or "Total", "Growth a year" and so on. */
  name: string;
  /** The version the row belongs to, when the chart draws several; null otherwise. */
  version: string | null;
  /** One value per category. Series, total and change rows are in the chart's unit; growth and change % are fractions (0.05 = 5%). */
  values: (string | null)[];
  /** The value for the Total column; null where a total along the categories means nothing. */
  total: string | null;
}

export interface ChartTable {
  /** The heading over the row names: the column the series come from. */
  corner: string;
  categories: string[];
  /** True when the chart draws several versions, so each row says which one it is. */
  versioned: boolean;
  rows: ChartTableRow[];
  /** True when the table has a Total column: more than one category and at least one total along them. */
  totalColumn: boolean;
  unit: string | null;
}

const dec = (v: string | null | undefined) => (v === null || v === undefined || v === "" ? null : new Decimal(v));

/** The growth from each category to the next, as a fraction: null for the first, and where either value is missing or the earlier one is zero. */
export function growthAlong(values: readonly (string | null)[]): (string | null)[] {
  return values.map((v, i) => {
    const now = dec(v), before = i > 0 ? dec(values[i - 1]) : null;
    return !now || !before || before.isZero() ? null : now.div(before).minus(1).toString();
  });
}

/** `a` less `b` for each place, null where either is missing; and that change as a fraction of `b` (null where `b` is zero). */
export function changeFrom(a: readonly (string | null)[], b: readonly (string | null)[]): { value: (string | null)[]; pct: (string | null)[] } {
  const value = a.map((v, i) => {
    const x = dec(v), y = dec(b[i]);
    return x && y ? x.minus(y).toString() : null;
  });
  const pct = value.map((v, i) => {
    const d = dec(v), y = dec(b[i]);
    return d && y && !y.isZero() ? d.div(y).toString() : null;
  });
  return { value, pct };
}

/** One version's line through the table: its Total where it has several series that add up, else its only series. */
function lineOf(data: ChartData, version: string | null): { values: (string | null)[]; total: string | null; isTotal: boolean } | null {
  const t = totals(data);
  const own = data.series.map((s, i) => ({ s, i })).filter(({ s }) => (s.version ?? null) === version);
  if (own.length === 1) return { values: own[0]!.s.values, total: t.bySeries[own[0]!.i] ?? null, isTotal: false };
  const sums = t.byCategory.find((b) => b.version === version);
  if (!sums || sums.values.every((v) => v === null)) return null;
  return { values: sums.values, total: sums.total, isTotal: true };
}

/**
 * GRA-TABLE-001 to 003: the table of a chart's data. After each version's series come its Total (only when it has
 * several series and they may be added, GRA-017) and its growth a year (not for rates, shares or running totals).
 * With `compared` (the compared pricing's chart, named by `comparedName` when its data does not say) or a baseline
 * version in the chart itself, two more rows give the chosen version's total less the other's, and that as a per cent of the other's.
 */
export function chartTable(data: ChartData, compared: ChartData | null = null, comparedName: string | null = null): ChartTable {
  const t = totals(data);
  const unit = data.unit ?? null;
  const versions = [...new Set(data.series.map((s) => s.version ?? null))];
  const versioned = versions.some((v) => v !== null) && versions.length > 1;
  const growable = !isRate(splitUnit(unit).unit) && !data.cumulative && data.categories.length > 1;
  const rows: ChartTableRow[] = [];
  for (const version of versions) {
    data.series.forEach((s, i) => {
      if ((s.version ?? null) !== version) return;
      rows.push({ kind: "series", name: s.group ?? s.name, version, values: [...s.values], total: t.bySeries[i] ?? null });
    });
    const line = lineOf(data, version);
    if (!line) continue;
    if (line.isTotal) rows.push({ kind: "total", name: "Total", version, values: line.values, total: line.total });
    if (growable) rows.push({ kind: "growth", name: "Growth a year", version, values: growthAlong(line.values), total: null });
  }
  // The comparison: the chosen version (the first, or the chart's primary) against the compared chart's first
  // version, or against the baseline drawn in this chart.
  const primary = data.versions?.primary ?? versions[0] ?? null;
  const mine = lineOf(data, versions.includes(primary) ? primary : (versions[0] ?? null));
  let other: { name: string; line: NonNullable<ReturnType<typeof lineOf>> } | null = null;
  if (compared && compared.series.length) {
    // The compared chart's own version: its primary when its series say which version they are, else its only one.
    const theirs = [...new Set(compared.series.map((s) => s.version ?? null))];
    const named = compared.versions?.primary ?? null;
    const v = theirs.includes(named) ? named : (theirs[0] ?? null);
    // Read the other chart at this chart's categories, so a year one of them lacks compares as missing, not shifted.
    const at = data.categories.map((c) => compared.categories.indexOf(c));
    const line = lineOf(compared, v);
    if (line) other = { name: v ?? named ?? comparedName ?? "the compared pricing", line: { ...line, values: at.map((i) => (i < 0 ? null : (line.values[i] ?? null))) } };
  } else {
    const base = data.versions?.baseline ?? (versioned ? versions.find((v) => v !== primary) : undefined);
    const line = base !== undefined && base !== primary ? lineOf(data, base) : null;
    if (line && base !== undefined) other = { name: base ?? "", line };
  }
  if (mine && other) {
    const along = changeFrom(mine.values, other.line.values);
    // The Total column: for a pooled ratio (an average price) the difference of the two pooled totals; otherwise the
    // change row added up (its last value for running totals) over the categories both have, so it adds up exactly.
    let whole: { value: (string | null)[]; pct: (string | null)[] } = { value: [null], pct: [null] };
    if (data.aggregation?.kind === "ratio") whole = changeFrom([mine.total], [other.line.total]);
    else if (mine.total !== null && other.line.total !== null) {
      const both = along.value.map((v, i) => (v === null ? -1 : i)).filter((i) => i >= 0);
      const pick = (values: readonly (string | null)[]) => (data.cumulative ? (both.length ? (values[both[both.length - 1]!] ?? null) : null) : sum(both.map((i) => values[i] ?? null)));
      const theirs = pick(other.line.values);
      const diff = pick(along.value);
      const base = dec(theirs);
      whole = { value: [diff], pct: [diff !== null && base && !base.isZero() ? new Decimal(diff).div(base).toString() : null] };
    }
    rows.push({ kind: "change", name: `Change from ${other.name}`, version: null, values: along.value, total: whole.value[0] ?? null });
    rows.push({ kind: "changePct", name: `Change from ${other.name} (%)`, version: null, values: along.pct, total: whole.pct[0] ?? null });
  }
  const totalColumn = data.categories.length > 1 && rows.some((r) => r.kind !== "growth" && r.total !== null);
  return { corner: data.seriesColumn ?? "", categories: [...data.categories], versioned, rows, totalColumn, unit };
}

/** How a table's money is written: as the chart stores it, in thousands, or in millions. */
export type TableScale = "auto" | "thousands" | "millions";

/** A number with thousands separators at fixed decimals, exact (no locale): "-1234.5" at 1 -> "-1,234.5". */
export function fixed(v: Decimal, decimals: number): string {
  const [whole, frac] = v.toFixed(decimals).split(".");
  const neg = whole!.startsWith("-");
  const digits = (neg ? whole!.slice(1) : whole!).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const zero = /^0*$/.test(digits.replace(/,/g, "")) && /^0*$/.test(frac ?? "");
  return `${neg && !zero ? "-" : ""}${digits}${frac !== undefined ? `.${frac}` : ""}`;
}

/**
 * GRA-TABLE-004: the scale a money table is written in. "thousands" gives $000 to no decimals and "millions" $m to
 * one, whatever the chart stores ($ or $000); null when the unit is not plain money (a price, a count, a rate), which
 * keeps its own scale.
 */
export function tableScale(unit: string | null | undefined, choice: TableScale): { factor: Decimal; decimals: number; words: string } | null {
  if (choice === "auto" || !unit) return null;
  const m = /^(first-year\s+|\S+ dollars\s+)?(NZD|AUD|USD|\$)\s*(000|k)?$/i.exec(splitUnit(unit).unit.trim());
  if (!m) return null;
  const stored = m[3] ? 1000 : 1;
  const sym = /^(\$|NZD)$/i.test(m[2]!) ? "$" : `${m[2]!.toUpperCase()} `;
  return choice === "thousands"
    ? { factor: new Decimal(stored).div(1000), decimals: 0, words: `${sym}000` }
    : { factor: new Decimal(stored).div(1e6), decimals: 1, words: `${sym}m` };
}

/** True for a plain count of passengers, not passengers per something. */
export const isPassengers = (unit: string | null | undefined): boolean => /^passengers$/i.test(splitUnit(unit).unit.trim());

/** GRA-TABLE-005: a count in thousands to one decimal: "2345678" -> "2,345.7". */
export const inThousands = (v: string): string => fixed(new Decimal(v).div(1000), 1);

/** The unit a table's caption names: passengers in thousands (GRA-TABLE-005), rates as %, the rest as stored. */
export const tableUnitWords = (unit: string | null | undefined): string => (isPassengers(unit) ? "thousand passengers" : isRate(unit) ? "%" : unitWords(unit));

/** A fraction as a signed per cent to one decimal: "0.0512" -> "+5.1%"; null -> "". */
export function signedPct(v: string | null): string {
  if (v === null) return "";
  const p = new Decimal(v).times(100);
  const text = fixed(p, 1);
  return `${p.isPositive() && !/^0\.0$/.test(text) ? "+" : ""}${text}%`;
}

/**
 * GRA-TABLE-004: how strongly a cell is shaded, 0 to 1: its size against the largest series value in the table
 * (totals and change rows are not shaded, so they do not flatten the rest).
 */
export function shadeOf(v: string | null, table: ChartTable): number {
  const d = dec(v);
  if (!d) return 0;
  let max = new Decimal(0);
  for (const r of table.rows) if (r.kind === "series") for (const x of r.values) { const y = dec(x); if (y && y.abs().gt(max)) max = y.abs(); }
  return max.isZero() ? 0 : Number(d.abs().div(max).toDecimalPlaces(3).toString());
}
