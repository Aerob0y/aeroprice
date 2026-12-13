/**
 * The airline assumptions page (GRA-ASSUME-001 to 003): the assumptions an airline reads first, for one version, in
 * one place: the return allowed and its parts, the opening asset base by class, opex growth, the traffic forecast and
 * how assets are revalued and depreciated. Read only from tables an airline share file holds (`input:parameters`,
 * `asset_roll`, `opex_forecast`, `average_price`, `input:asset_classes`), so the same page draws from the full model
 * and from an airline's file. Pure: sums are exact decimals, returned as strings.
 */
import DecimalBase from "decimal.js";
import type { Cell, Table } from "../contracts/table.js";
import { ALL_YEARS, naturalSort } from "./aggregate.js";

/** The tables the page reads, by node id; each may be missing. */
export const ASSUMPTION_TABLES = ["input:parameters", "asset_roll", "opex_forecast", "average_price", "input:asset_classes"] as const;
/** Wide enough that sums of model decimals are exact, as in share files. */
const Decimal = DecimalBase.clone({ precision: 80, toExpNeg: -40, toExpPos: 40 });
type Decimal = InstanceType<typeof Decimal>;
type Tables = Readonly<Record<string, Table | undefined>>;

/** A run of years with one value: "FY2028" to "FY2032" at "0.0735". `from` equals `to` for one year. */
export interface Span {
  from: string;
  to: string;
  value: string;
}

export interface ParameterLine {
  parameter: string;
  unit: string;
  spans: Span[];
}

export interface YearGrowth {
  fy: string;
  value: string;
  /** Change from the year before as a fraction ("0.031"), null in the first year or when the year before is zero. */
  growth: string | null;
}

export interface AssumptionsPage {
  version: string;
  /** The years the page covers: the version's priced years, else every year its tables hold. */
  years: string[];
  /** WACC and its parts (every parameter but CPI and revaluation rates), each as runs of years with one value. */
  returnLines: ParameterLine[];
  /** The opening asset base by class in the first year covered. */
  assetBase: { fy: string; rows: { group: string; assetClass: string; opening: string }[]; total: string } | null;
  /** Total opex by year with its growth, and the average yearly growth over the years covered. */
  opex: { years: YearGrowth[]; average: string | null } | null;
  /** Passengers by year with growth, and the average yearly growth, from the version's own forecast. */
  traffic: { source: string; years: YearGrowth[]; average: string | null } | null;
  /** How each class is depreciated and whether it is revalued, and the rates revaluation uses (CPI or entered rates). */
  depreciation: { classes: { group: string; assetClass: string; life: string; method: string; revalued: boolean }[]; rates: ParameterLine[] } | null;
}

const text = (v: Cell | undefined) => (v === null || v === undefined ? "" : String(v));
const blank = (v: Cell | undefined) => v === null || v === undefined || v === "";
const isRevaluationRate = (p: string) => p === "CPI" || p === "Revaluation rate" || p.startsWith("Revaluation rate: ");

const rowsOf = (t: Table | undefined, version: string) => (t ? t.rows.filter((r) => !t.columns.some((c) => c.name === "Version") || text(r.Version) === version) : []);

/** Sum a fact over rows, by FY. */
function byYear(rows: readonly Record<string, Cell>[], fact: string): Map<string, Decimal> {
  const out = new Map<string, Decimal>();
  for (const r of rows) {
    if (blank(r[fact])) continue;
    const fy = text(r.FY);
    out.set(fy, (out.get(fy) ?? new Decimal(0)).plus(new Decimal(String(r[fact]))));
  }
  return out;
}

/** Growth year on year over `years`, the first year's against the year before it where the table has one. */
function growthLines(totals: Map<string, Decimal>, years: string[]): { years: YearGrowth[]; average: string | null } | null {
  const all = [...totals.keys()].sort(naturalSort);
  const shown = years.filter((y) => totals.has(y));
  if (!shown.length) return null;
  const lines = shown.map((fy) => {
    const before = all[all.indexOf(fy) - 1];
    const prev = before === undefined ? undefined : totals.get(before);
    const value = totals.get(fy)!;
    return { fy, value: value.toString(), growth: prev && !prev.isZero() ? value.div(prev).minus(1).toString() : null };
  });
  // Average yearly growth: from the year before the first shown (when there is one) to the last shown.
  const firstAt = all.indexOf(shown[0]!);
  const start = firstAt > 0 ? all[firstAt - 1]! : shown[0]!;
  const steps = all.indexOf(shown[shown.length - 1]!) - all.indexOf(start);
  const from = totals.get(start)!, to = totals.get(shown[shown.length - 1]!)!;
  const average = steps > 0 && from.gt(0) && to.gte(0) ? to.div(from).pow(new Decimal(1).div(steps)).minus(1).toString() : null;
  return { years: lines, average };
}

/** Each parameter's value in each year (a dated row, else its All years row), as runs of years with one value. */
function parameterLines(rows: readonly Record<string, Cell>[], years: string[], keep: (p: string) => boolean): ParameterLine[] {
  const params = new Map<string, { unit: string; all: string | null; dated: Map<string, string> }>();
  for (const r of rows) {
    const p = text(r.Parameter);
    if (!p || !keep(p) || blank(r.Value)) continue;
    const e = params.get(p) ?? { unit: text(r.Unit), all: null, dated: new Map<string, string>() };
    if (text(r.FY) === ALL_YEARS) e.all = String(r.Value);
    else e.dated.set(text(r.FY), String(r.Value));
    if (!e.unit) e.unit = text(r.Unit);
    params.set(p, e);
  }
  const out: ParameterLine[] = [];
  for (const [parameter, e] of [...params].sort((a, b) => naturalSort(a[0], b[0]))) {
    const span = years.length ? years : [...e.dated.keys()].sort(naturalSort);
    const spans: Span[] = [];
    if (!span.length && e.all !== null) spans.push({ from: ALL_YEARS, to: ALL_YEARS, value: e.all });
    for (const fy of span) {
      const value = e.dated.get(fy) ?? e.all;
      if (value === null) continue;
      const last = spans[spans.length - 1];
      if (last && new Decimal(last.value).equals(value) && span.indexOf(last.to) === span.indexOf(fy) - 1) last.to = fy;
      else spans.push({ from: fy, to: fy, value });
    }
    if (spans.length) out.push({ parameter, unit: e.unit, spans });
  }
  return out;
}

/** WACC and its parts first, in the order an airline reads them, then the rest by name. */
const RETURN_ORDER = ["WACC", "Leverage", "Cost of debt", "Tax rate"];
const returnRank = (p: string) => (RETURN_ORDER.includes(p) ? RETURN_ORDER.indexOf(p) : RETURN_ORDER.length);

/**
 * The assumptions page for one version (GRA-ASSUME-001): the years are the version's priced years (those of
 * `average_price` with a Period), else every year its asset base, opex or parameters hold.
 */
export function assumptionsPage(tables: Tables, version: string): AssumptionsPage {
  const priced = rowsOf(tables.average_price, version).filter((r) => !blank(r.Period));
  const roll = rowsOf(tables.asset_roll, version);
  const opexRows = rowsOf(tables.opex_forecast, version);
  const params = rowsOf(tables["input:parameters"], version);
  let years = [...new Set(priced.map((r) => text(r.FY)))].sort(naturalSort);
  if (!years.length) years = [...new Set([...roll, ...opexRows].map((r) => text(r.FY)))].filter((y) => y && y !== ALL_YEARS).sort(naturalSort);

  const returnLines = parameterLines(params, years, (p) => !isRevaluationRate(p)).sort((a, b) => returnRank(a.parameter) - returnRank(b.parameter) || naturalSort(a.parameter, b.parameter));

  // Opening asset base by class in the first year covered (GRA-ASSUME-002).
  let assetBase: AssumptionsPage["assetBase"] = null;
  const first = years.find((y) => roll.some((r) => text(r.FY) === y));
  if (first) {
    const classes = new Map<string, { group: string; assetClass: string; opening: Decimal }>();
    for (const r of roll) {
      if (text(r.FY) !== first || blank(r.Opening)) continue;
      const key = JSON.stringify([text(r["Class group"]), text(r["Asset class"])]);
      const c = classes.get(key) ?? { group: text(r["Class group"]), assetClass: text(r["Asset class"]), opening: new Decimal(0) };
      c.opening = c.opening.plus(new Decimal(String(r.Opening)));
      classes.set(key, c);
    }
    const rows = [...classes.values()].sort((a, b) => naturalSort(a.group, b.group) || naturalSort(a.assetClass, b.assetClass));
    const total = rows.reduce((t, r) => t.plus(r.opening), new Decimal(0));
    assetBase = { fy: first, rows: rows.map((r) => ({ group: r.group, assetClass: r.assetClass, opening: r.opening.toString() })), total: total.toString() };
  }

  const opex = opexRows.length ? growthLines(byYear(opexRows, "Amount"), years) : null;
  const pax = growthLines(byYear(rowsOf(tables.average_price, version), "Passengers"), years);
  const traffic = pax ? { source: `${version} passenger forecast`, ...pax } : null;

  const classTable = tables["input:asset_classes"];
  const classes = (classTable?.rows ?? [])
    .map((r) => ({
      group: text(r["Class group"]),
      assetClass: text(r["Asset class"]),
      life: text(r["Life years"]),
      method: text(r.Method),
      revalued: ["y", "yes", "1", "true"].includes(text(r.Revalued).trim().toLowerCase()),
    }))
    .sort((a, b) => naturalSort(a.group, b.group) || naturalSort(a.assetClass, b.assetClass));
  const rates = parameterLines(params, years, isRevaluationRate);
  const depreciation = classes.length || rates.length ? { classes, rates } : null;

  return { version, years, returnLines, assetBase, opex, traffic, depreciation };
}

/** Collect the page's tables from a share file's payload, by table name (GRA-ASSUME-003). */
export function tablesFromShare(tables: readonly Table[]): Record<string, Table> {
  const out: Record<string, Table> = {};
  for (const t of tables) if ((ASSUMPTION_TABLES as readonly string[]).includes(t.name)) out[t.name] = t;
  return out;
}
