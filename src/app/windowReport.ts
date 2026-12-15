/**
 * Any window of years (UI-WIN-001): for the chosen pricing and the compared-with one, what is commissioned in the
 * chosen years (by class group, and the largest projects) and the prices in each of them (the average per passenger
 * and each charge). The quick answer to "what do we build in FY28 to FY30 and what does it do to prices". Pure: sums of
 * the engine's results only.
 */
import { Decimal } from "../calc/decimal.js";
import type { Table } from "../contracts/table.js";
import { commissionedFY } from "./overview.js";

type Results = Record<string, Table | undefined>;
type Row = Table["rows"][number];

export interface WindowRun {
  version: string;
  /** Additions to the asset base in the window ($000), from the asset roll-forward, else the capex commissioned. */
  commissioned: number;
  byGroup: { group: string; amount: number }[];
  projects: { name: string; amount: number }[];
  /** Average price per passenger by year ($), and each charge's price by year. */
  average: Record<string, number | null>;
  charges: { charge: string; basis: string; prices: Record<string, number | null> }[];
  /** Revenue from charges in the window ($000). */
  revenue: number;
}

export interface WindowReport {
  years: string[];
  runs: WindowRun[];
}

/** How many of the largest projects are named. */
export const WINDOW_PROJECTS = 10;

const has = (v: unknown) => v !== null && v !== undefined && String(v).trim() !== "";
const dec = (v: unknown) => new Decimal(has(v) ? String(v) : "0");
const num = (v: unknown) => (has(v) ? Number(String(v)) : null);

/** The model's financial years, from the prices (or the average price), in order. */
export function reportYears(results: Results): string[] {
  const t = results.prices ?? results.average_price;
  return [...new Set((t?.rows ?? []).map((r) => String(r.FY)).filter((fy) => /^FY\d{4}$/.test(fy)))].sort();
}

function run(results: Results, version: string, years: string[], yearEndMonth: number): WindowRun {
  const inWindow = new Set(years);
  const capex = (results["input:capex"]?.rows ?? []).filter((r) => r.Version === version && inWindow.has(commissionedFY(r, yearEndMonth)));
  const sumBy = (rows: Row[], key: (r: Row) => string) => {
    const m = new Map<string, Decimal>();
    for (const r of rows) m.set(key(r), (m.get(key(r)) ?? new Decimal(0)).plus(dec(r.Amount)));
    return [...m.entries()].map(([name, a]) => ({ name, amount: a.toNumber() })).filter((x) => x.amount !== 0).sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
  };
  const byGroup = sumBy(capex, (r) => (has(r["Class group"]) ? String(r["Class group"]) : "Other")).map((x) => ({ group: x.name, amount: x.amount }));
  const projects = sumBy(capex.filter((r) => has(r.Project)), (r) => String(r.Project)).slice(0, WINDOW_PROJECTS);
  const totals = (results.asset_totals?.rows ?? []).filter((r) => r.Version === version && inWindow.has(String(r.FY)));
  const commissioned = totals.length ? totals.reduce((s, r) => s.plus(dec(r.Additions)), new Decimal(0)).toNumber() : byGroup.reduce((s, g) => s + g.amount, 0);
  const averages = new Map((results.average_price?.rows ?? []).filter((r) => r.Version === version).map((r) => [String(r.FY), num(r["Average price"])]));
  const prices = (results.prices?.rows ?? []).filter((r) => r.Version === version);
  const charges = [...new Set(prices.map((r) => String(r.Charge)))].map((charge) => {
    const rows = prices.filter((r) => r.Charge === charge);
    const byYear = new Map(rows.map((r) => [String(r.FY), num(r.Price)]));
    return { charge, basis: String(rows[0]?.Basis ?? ""), prices: Object.fromEntries(years.map((fy) => [fy, byYear.get(fy) ?? null])) };
  });
  const revenue = prices.filter((r) => inWindow.has(String(r.FY))).reduce((s, r) => s.plus(dec(r.Revenue)), new Decimal(0)).toNumber();
  return { version, commissioned, byGroup, projects, average: Object.fromEntries(years.map((fy) => [fy, averages.get(fy) ?? null])), charges, revenue };
}

/** The report for the years `first` to `last` (inclusive), for the version and, when given, the compared-with one. */
export function windowReport(results: Results, version: string, baseline: string | null, first: string, last: string, yearEndMonth = 6): WindowReport {
  const years = reportYears(results).filter((fy) => fy >= first && fy <= last);
  return { years, runs: [version, ...(baseline && baseline !== version ? [baseline] : [])].map((v) => run(results, v, years, yearEndMonth)) };
}

/** The report as sheet rows for Excel (UI-WIN-001): one block per section, the runs side by side. */
export function windowSheet(r: WindowReport): (string | number | null)[][] {
  const out: (string | number | null)[][] = [];
  const names = r.runs.map((x) => x.version);
  out.push([`Years ${r.years[0] ?? ""} to ${r.years.at(-1) ?? ""}`, ...names]);
  out.push(["Assets commissioned ($000)", ...r.runs.map((x) => x.commissioned)]);
  out.push(["Revenue from charges ($000)", ...r.runs.map((x) => x.revenue)]);
  out.push([]);
  out.push(["Commissioned by class group ($000)", ...names]);
  for (const g of [...new Set(r.runs.flatMap((x) => x.byGroup.map((b) => b.group)))]) out.push([g, ...r.runs.map((x) => x.byGroup.find((b) => b.group === g)?.amount ?? 0)]);
  out.push([]);
  out.push(["Largest projects commissioned ($000)", ...names]);
  for (const p of [...new Set(r.runs.flatMap((x) => x.projects.map((b) => b.name)))]) out.push([p, ...r.runs.map((x) => x.projects.find((b) => b.name === p)?.amount ?? null)]);
  out.push([]);
  for (const x of r.runs) {
    out.push([`Prices: ${x.version}`, ...r.years]);
    out.push(["Average per passenger ($)", ...r.years.map((fy) => x.average[fy] ?? null)]);
    for (const c of x.charges) out.push([`${c.charge} (${c.basis})`, ...r.years.map((fy) => c.prices[fy] ?? null)]);
    out.push([]);
  }
  return out;
}
