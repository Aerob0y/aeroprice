/**
 * What-if questions (GRA-SANDBOX-001 to 004): the runs the What-if tab asks for, one per question beside the chosen
 * version, and what it shows of them: the average price per passenger by year, a summary by pricing period (aero
 * revenue, passengers, revenue per passenger, assets commissioned, each against the version and the period before),
 * each charge's price at the start of every period, and the assets commissioned in each period by class group. The
 * questions are mixed runs (ENG-015) and are never saved. Pure; exact decimals.
 */
import DecimalBase from "decimal.js";
import type { ChartData } from "../contracts/chart.js";
import type { RunMix } from "../contracts/run.js";
import type { Table } from "../contracts/table.js";

const Exact = DecimalBase.clone({ precision: 80, toExpNeg: -80, toExpPos: 80 });
type Exact = InstanceType<typeof Exact>;
type Results = Readonly<Record<string, Table>>;

/** The nodes every what-if run is asked for. */
export const WHAT_IF_NODES = ["average_price", "prices", "input:capex"];

/** A question ready to run: its name (the run's label) and its mix of the chosen version. */
export interface AskedQuestion {
  name: string;
  mix: RunMix;
  /** The question it came from, to keep it as an option (UI-SANDBOX-007). */
  id?: number;
}

/** GRA-SANDBOX-001: the version's own run, then one run per question, labelled with its name. Nothing without questions. */
export function whatIfRuns(version: string, questions: readonly AskedQuestion[]): RunMix[] | null {
  if (!questions.length) return null;
  return [{ base: version, label: version }, ...questions.map((q) => ({ ...q.mix, base: version, label: q.name }))];
}

const blank = (v: unknown) => v === null || v === undefined || String(v).trim() === "";
const fyNumber = (fy: string) => Number(String(fy).replace(/^FY/, ""));

/** The financial year an ISO date falls in, for a year ending in `yem` (1 to 12). */
function fyOf(date: string, yem: number): number {
  const [y, m] = date.split("-").map(Number) as [number, number];
  return yem === 12 ? y : m > yem ? y + 1 : y;
}

/** A pricing period of one run: its name and first and last financial year. */
export interface RunPeriod {
  name: string;
  first: number;
  last: number;
}

/** The pricing periods of a run, from its prices, in year order. */
export function runPeriods(results: Results | undefined): RunPeriod[] {
  const by = new Map<string, RunPeriod>();
  for (const r of results?.prices?.rows ?? []) {
    if (blank(r.Period)) continue;
    const name = String(r.Period);
    const fy = fyNumber(String(r.FY));
    const p = by.get(name) ?? { name, first: fy, last: fy };
    p.first = Math.min(p.first, fy);
    p.last = Math.max(p.last, fy);
    by.set(name, p);
  }
  return [...by.values()].sort((a, b) => a.first - b.first);
}

/** GRA-SANDBOX-002: the average price per passenger by year of every run, blank where a run has none. */
export function whatIfLines(labels: readonly string[], results: readonly (Results | undefined)[]): ChartData {
  const per = results.map((res) => {
    const m = new Map<string, string>();
    for (const r of res?.average_price?.rows ?? []) if (!blank(r["Average price"])) m.set(String(r.FY), String(r["Average price"]));
    return m;
  });
  const years = [...new Set(per.flatMap((m) => [...m.keys()]))].sort();
  return {
    categories: years,
    series: labels.map((name, i) => ({ name, values: years.map((y) => per[i]!.get(y) ?? null) })),
    seriesColumn: "Run",
    versions: null,
    unit: "$ per passenger",
  };
}

/** One run's figures for one pricing period. Money in the prices' unit ($000); null where the run has no such period. */
export interface PeriodFigures {
  years: string;
  revenue: string;
  passengers: string;
  /** Aero revenue from every charge per passenger, in dollars. */
  perPassenger: string | null;
  commissioned: string;
}

export interface PeriodSummary {
  /** Period names in order (the version's first, then any a question adds). */
  periods: string[];
  /** One row per run: its figures per period (null where it has no such period). */
  rows: { name: string; cells: (PeriodFigures | null)[] }[];
}

/** Capex commissioned by financial year (and class group) in a run, from its capex input. */
function commissionedByYear(results: Results | undefined, yem: number): { fy: number; group: string; amount: Exact }[] {
  const out: { fy: number; group: string; amount: Exact }[] = [];
  for (const r of results?.["input:capex"]?.rows ?? []) {
    if (blank(r.Amount)) continue;
    const when = !blank(r["Commissioning date"]) ? String(r["Commissioning date"]) : !blank(r.Date) ? String(r.Date) : null;
    if (!when) continue;
    out.push({ fy: fyOf(when, yem), group: blank(r["Class group"]) ? "Other" : String(r["Class group"]), amount: new Exact(String(r.Amount)) });
  }
  return out;
}

/** Period names over all runs: the first run's in order, then any others by their first year. */
function periodNames(all: RunPeriod[][]): string[] {
  const seen = new Map<string, number>();
  for (const ps of all) for (const p of ps) if (!seen.has(p.name)) seen.set(p.name, p.first);
  const first = (all[0] ?? []).map((p) => p.name);
  return [...first, ...[...seen.keys()].filter((n) => !first.includes(n)).sort((a, b) => seen.get(a)! - seen.get(b)!)];
}

/**
 * GRA-SANDBOX-003: for every run and pricing period (each run's own years), the aero revenue from every charge, the
 * passengers, revenue per passenger (1000 x revenue / passengers, in dollars) and the capex commissioned in those
 * years, exact.
 */
export function periodSummary(labels: readonly string[], results: readonly (Results | undefined)[], yearEndMonth: number): PeriodSummary {
  const all = results.map(runPeriods);
  const periods = periodNames(all);
  const rows = labels.map((name, i) => {
    const res = results[i];
    const own = all[i]!;
    const revenue = new Map<number, Exact>();
    for (const r of res?.prices?.rows ?? []) {
      if (blank(r.Revenue)) continue;
      const fy = fyNumber(String(r.FY));
      revenue.set(fy, (revenue.get(fy) ?? new Exact(0)).plus(String(r.Revenue)));
    }
    const pax = new Map<number, Exact>();
    for (const r of res?.average_price?.rows ?? []) if (!blank(r.Passengers)) pax.set(fyNumber(String(r.FY)), new Exact(String(r.Passengers)));
    const built = commissionedByYear(res, yearEndMonth);
    const cells = periods.map((pn) => {
      const p = own.find((x) => x.name === pn);
      if (!p) return null;
      const inP = (fy: number) => fy >= p.first && fy <= p.last;
      const sum = (m: Map<number, Exact>) => [...m.entries()].filter(([fy]) => inP(fy)).reduce((a, [, v]) => a.plus(v), new Exact(0));
      const rev = sum(revenue);
      const px = sum(pax);
      const com = built.filter((b) => inP(b.fy)).reduce((a, b) => a.plus(b.amount), new Exact(0));
      return {
        years: `FY${p.first}-FY${p.last}`,
        revenue: rev.toString(),
        passengers: px.toString(),
        perPassenger: px.isZero() ? null : rev.times(1000).dividedBy(px).toString(),
        commissioned: com.toString(),
      };
    });
    return { name, cells };
  });
  return { periods, rows };
}

/** The change from `from` to `to` as a fraction, exact; null where either is missing or `from` is zero. */
export function change(from: string | null | undefined, to: string | null | undefined): string | null {
  if (from === null || from === undefined || to === null || to === undefined) return null;
  const a = new Exact(from);
  return a.isZero() ? null : new Exact(to).minus(a).dividedBy(a).toString();
}

export interface ChargePrices {
  periods: string[];
  /** One row per charge and run: the price in each period's first year (the run's own), null where it has none. */
  rows: { charge: string; basis: string; name: string; values: (string | null)[] }[];
}

/** GRA-SANDBOX-004: each charge's price in the first year of every pricing period, for every run, charge by charge. */
export function chargePrices(labels: readonly string[], results: readonly (Results | undefined)[]): ChargePrices {
  const all = results.map(runPeriods);
  const periods = periodNames(all);
  const charges: { charge: string; basis: string }[] = [];
  for (const res of results) {
    for (const r of res?.prices?.rows ?? []) {
      const c = String(r.Charge);
      if (!charges.some((x) => x.charge === c)) charges.push({ charge: c, basis: blank(r.Basis) ? "" : String(r.Basis) });
    }
  }
  const rows: ChargePrices["rows"] = [];
  for (const c of charges) {
    labels.forEach((name, i) => {
      const own = all[i]!;
      const prices = results[i]?.prices?.rows ?? [];
      rows.push({
        charge: c.charge,
        basis: c.basis,
        name,
        values: periods.map((pn) => {
          const p = own.find((x) => x.name === pn);
          const r = p && prices.find((x) => String(x.Charge) === c.charge && fyNumber(String(x.FY)) === p.first);
          return r && !blank(r.Price) ? String(r.Price) : null;
        }),
      });
    });
  }
  return { periods, rows };
}

export interface CommissionedTable {
  /** Columns: "Before <first period>", each period, "After <last period>". */
  columns: string[];
  /** One row per class group, then Total. */
  rows: { name: string; values: string[] }[];
}

/**
 * GRA-SANDBOX-004: one run's capex commissioned by class group in each of its pricing periods, with what is
 * commissioned before the first and after the last, and a total row, exact.
 */
export function commissionedTable(results: Results | undefined, yearEndMonth: number): CommissionedTable {
  const periods = runPeriods(results);
  const built = commissionedByYear(results, yearEndMonth);
  if (!periods.length) return { columns: [], rows: [] };
  const first = periods[0]!;
  const last = periods[periods.length - 1]!;
  const columns = [`Before ${first.name}`, ...periods.map((p) => `${p.name} (FY${p.first}-FY${p.last})`), `After ${last.name}`];
  const col = (fy: number) => {
    if (fy < first.first) return 0;
    if (fy > last.last) return columns.length - 1;
    const at = periods.findIndex((p) => fy >= p.first && fy <= p.last);
    return at < 0 ? -1 : at + 1;
  };
  const groups = [...new Set(built.map((b) => b.group))].sort();
  const sums = (pick: (g: string) => boolean) => {
    const v = columns.map(() => new Exact(0));
    for (const b of built) if (pick(b.group)) { const c = col(b.fy); if (c >= 0) v[c] = v[c]!.plus(b.amount); }
    return v.map((x) => x.toString());
  };
  return { columns, rows: [...groups.map((g) => ({ name: g, values: sums((x) => x === g) })), { name: "Total", values: sums(() => true) }] };
}

/** The period-summary figures an impact chart can rank. */
export type ImpactMeasure = "perPassenger" | "revenue" | "passengers" | "commissioned";

/**
 * GRA-SANDBOX-005: what moves the result most, for one pricing period and measure: one bar per question, its figure
 * less the version's (the first row) in that period, largest move first (ties in question order), exact; a question
 * without the period, or a version without it, has no bar.
 */
export function impactData(summary: PeriodSummary, period: string, measure: ImpactMeasure, unit: string): ChartData {
  const at = summary.periods.indexOf(period);
  const base = at < 0 ? null : summary.rows[0]?.cells[at]?.[measure] ?? null;
  const bars = summary.rows.slice(1).flatMap((r, order) => {
    const v = at < 0 ? null : r.cells[at]?.[measure] ?? null;
    if (base === null || v === null) return [];
    const d = new Exact(v).minus(base);
    return [{ name: r.name, d, order }];
  });
  bars.sort((a, b) => b.d.abs().comparedTo(a.d.abs()) || a.order - b.order);
  return {
    categories: bars.map((b) => b.name),
    series: [{ name: "Change", values: bars.map((b) => b.d.toString()) }],
    seriesColumn: "Move",
    versions: null,
    unit,
  };
}

/** One line of the price grid: a run's price for a charge each year, or its difference from the line it is compared with. */
export interface GridLine {
  charge: string;
  basis: string;
  name: string;
  kind: "price" | "difference";
  values: (string | null)[];
}

/**
 * GRA-SANDBOX-006: each charge's price in every year for every run, and under each question a difference row: the
 * question less the version, or, when the questions build on each other, less the question before (so each row is
 * that question's own step). Exact; blank where a run has no price that year.
 */
export function chargeYearGrid(labels: readonly string[], results: readonly (Results | undefined)[], cumulative: boolean): { years: string[]; lines: GridLine[] } {
  const prices = results.map((res) => {
    const m = new Map<string, string>();
    for (const r of res?.prices?.rows ?? []) if (!blank(r.Price)) m.set(`${String(r.Charge)}|${String(r.FY)}`, String(r.Price));
    return m;
  });
  const years = [...new Set(results.flatMap((res) => (res?.prices?.rows ?? []).filter((r) => !blank(r.Price)).map((r) => String(r.FY))))].sort((a, b) => fyNumber(a) - fyNumber(b));
  const charges: { charge: string; basis: string }[] = [];
  for (const res of results) for (const r of res?.prices?.rows ?? []) if (!charges.some((c) => c.charge === String(r.Charge))) charges.push({ charge: String(r.Charge), basis: blank(r.Basis) ? "" : String(r.Basis) });
  const lines: GridLine[] = [];
  for (const c of charges) {
    labels.forEach((name, i) => {
      const own = years.map((y) => prices[i]!.get(`${c.charge}|${y}`) ?? null);
      lines.push({ ...c, name, kind: "price", values: own });
      if (i === 0) return;
      const ref = cumulative ? i - 1 : 0;
      lines.push({
        ...c,
        name,
        kind: "difference",
        values: years.map((y, j) => {
          const a = prices[ref]!.get(`${c.charge}|${y}`);
          const b = own[j];
          return a === undefined || b === null || b === undefined ? null : new Exact(b).minus(a).toString();
        }),
      });
    });
  }
  return { years, lines };
}

/**
 * GRA-SANDBOX-007: questions that build on each other as a waterfall for one pricing period and measure: the version's
 * figure, each question's step (its figure less the one before), then the last question's figure, so the steps add
 * exactly to the last question's total. A missing figure leaves the chart empty.
 */
export function cumulativeSteps(summary: PeriodSummary, period: string, measure: ImpactMeasure, unit: string): ChartData | null {
  const at = summary.periods.indexOf(period);
  if (at < 0 || summary.rows.length < 2) return null;
  const vals = summary.rows.map((r) => r.cells[at]?.[measure] ?? null);
  if (vals.some((v) => v === null)) return null;
  const v = vals.map((x) => new Exact(x!));
  const names = summary.rows.map((r) => r.name);
  const n = names.length;
  const categories = [names[0]!, ...names.slice(1).map((x) => `+ ${x}`), `${names[n - 1]!} (all)`];
  const step = (j: number) => v[j]!.minus(v[j - 1]!);
  return {
    categories,
    series: [
      { name: "Price", values: categories.map((_, j) => (j === 0 ? v[0]!.toString() : j === n ? v[n - 1]!.toString() : null)) },
      { name: "Rise", values: categories.map((_, j) => (j > 0 && j < n && !step(j).isNegative() ? step(j).toString() : null)) },
      { name: "Fall", values: categories.map((_, j) => (j > 0 && j < n && step(j).isNegative() ? step(j).toString() : null)) },
    ],
    seriesColumn: "Step",
    versions: null,
    unit,
  };
}
