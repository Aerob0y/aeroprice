/**
 * The Overview (UI-OVER-001 to 004): one screen that answers the questions asked first in a pricing meeting. For the
 * chosen pricing and each of its pricing periods: how long the period is, the average price per passenger and what it
 * steps by at the start of the period, the WACC, passengers a year and how that compares with the period before, the
 * revenue required, and the assets commissioned (with the largest projects); then every charge's price in the first
 * and last year of each period (a levy with its own period over the same years) with its step at the start; then points to note (engine warnings, return checks that
 * differ, a period that is not five years, a large price step, falling passengers). Everything is read from results
 * the engine already gives: nothing here is calculated afresh beyond sums and ratios of them.
 */
import { Decimal } from "../calc/decimal.js";
import { parameterLookup } from "../calc/parameters.js";
import type { Table } from "../contracts/table.js";
import { checksFor } from "./checks.js";

type Results = Record<string, Table | undefined>;
type Row = Table["rows"][number];

/** A pricing period as the overview shows it. */
export interface OverviewPeriod {
  name: string;
  first: string;
  last: string;
  years: number;
  /** Average price per passenger in the first and last year ($), and its step from the year before the period. */
  averageFirst: number | null;
  averageLast: number | null;
  averageStep: number | null;
  /** The compared-with pricing's average price per passenger in the period's first year, when it has one. */
  baselineFirst: number | null;
  /** WACC: one value, or the lowest and highest across the period's years. */
  wacc: { low: number; high: number } | null;
  /** Passengers a year, on average over the period, and the change from the period before's average. */
  passengers: number | null;
  passengerChange: number | null;
  /** Revenue required and revenue from charges over the period ($000). */
  required: number | null;
  revenue: number | null;
  /** Additions to the asset base in the period ($000), and the capital projects commissioned in it, largest capex first. */
  commissioned: number;
  projects: { name: string; amount: number }[];
  projectCount: number;
}

/** One charge's prices: per period, the first and last year's price and the step at the period's start. */
export interface OverviewCharge {
  charge: string;
  basis: string;
  periods: Record<string, { first: number | null; last: number | null; step: number | null }>;
}

export interface OverviewNote {
  level: "red" | "amber" | "info";
  text: string;
  /** The tab that explains it, when there is one. */
  opens?: string;
}

export interface OverviewData {
  version: string;
  periods: OverviewPeriod[];
  charges: OverviewCharge[];
  notes: OverviewNote[];
}

/** How many of a period's largest projects are named. */
export const TOP_PROJECTS = 3;
/** A step in the average price at a period's start of this size or more is a point to note. */
export const BIG_STEP = 0.1;
/** The usual length of a pricing period (ComCom's information disclosure assumes five years). */
export const USUAL_YEARS = 5;

const dec = (v: unknown) => new Decimal(v === null || v === undefined || String(v).trim() === "" ? "0" : String(v));
const has = (v: unknown) => v !== null && v !== undefined && String(v).trim() !== "";
const fyNum = (fy: unknown) => Number(String(fy).slice(2));

/** Each period's years in order, from the chosen pricing's prices rows (a levy with its own period is left out). */
function periodYears(rows: Row[]): Map<string, string[]> {
  const out = new Map<string, Set<string>>();
  for (const r of rows) {
    if (!has(r.Period)) continue;
    const p = String(r.Period);
    if (!out.has(p)) out.set(p, new Set());
    out.get(p)!.add(String(r.FY));
  }
  return new Map([...out.entries()].map(([p, s]) => [p, [...s].sort()] as [string, string[]]).sort((a, b) => fyNum(a[1][0]) - fyNum(b[1][0])));
}

/** The price in a year, the last priced year before `fy`, by a year-to-price map. */
function before(prices: Map<string, number>, fy: string): number | null {
  const earlier = [...prices.keys()].filter((y) => y < fy).sort();
  return earlier.length ? prices.get(earlier.at(-1)!)! : null;
}

/** The financial year a capex row's project is commissioned in: its commissioning date's, else the year it is spent. */
export function commissionedFY(r: Row, yearEndMonth: number): string {
  const m = /^(\d{4})-(\d{2})/.exec(String(r["Commissioning date"] ?? ""));
  return m ? `FY${Number(m[1]) + (Number(m[2]) > yearEndMonth ? 1 : 0)}` : String(r.FY);
}

const step = (to: number | null, from: number | null) => (to === null || from === null || from === 0 ? null : to / from - 1);

/**
 * The overview for one pricing, compared with another when `baseline` is given. Null when the pricing has no prices.
 * `warnings` are the engine's warnings as shown on the flag (UI-WARN-001).
 */
export function overviewData(results: Results, version: string, baseline: string | null, warnings: readonly string[] = [], yearEndMonth = 6): OverviewData | null {
  const prices = (results.prices?.rows ?? []).filter((r) => r.Version === version);
  if (!prices.length) return null;
  const averages = (results.average_price?.rows ?? []).filter((r) => r.Version === version);
  // The average price's periods when there are passenger charges, else every charge's.
  const years = periodYears(averages.length ? averages : prices);
  const avg = new Map(averages.filter((r) => has(r["Average price"])).map((r) => [String(r.FY), Number(String(r["Average price"]))]));
  const pax = new Map(averages.map((r) => [String(r.FY), dec(r.Passengers)]));
  const baseAvg = new Map((results.average_price?.rows ?? []).filter((r) => baseline && r.Version === baseline && has(r["Average price"])).map((r) => [String(r.FY), Number(String(r["Average price"]))]));
  const params = results["input:parameters"] ? parameterLookup(results["input:parameters"]) : null;
  const bb = (results.building_blocks?.rows ?? []).filter((r) => r.Version === version);
  const totals = (results.asset_totals?.rows ?? []).filter((r) => r.Version === version);
  // Projects by the year they are commissioned (the year of their commissioning date, else the year spent).
  const capex = (results["input:capex"]?.rows ?? []).filter((r) => r.Version === version && has(r.Project));

  const periods: OverviewPeriod[] = [];
  let previousPax: number | null = null;
  for (const [name, fys] of years) {
    const first = fys[0]!, last = fys.at(-1)!;
    const inPeriod = new Set(fys);
    const waccs = params ? fys.map((fy) => params.get(version, fy, "WACC")).filter((w): w is Decimal => !!w).map((w) => w.toNumber()) : [];
    const paxYears = fys.filter((fy) => pax.has(fy));
    const paxAvg = paxYears.length ? paxYears.reduce((s, fy) => s.plus(pax.get(fy)!), new Decimal(0)).dividedBy(paxYears.length).toNumber() : null;
    const sum = (rows: Row[], col: string) => (rows.length ? rows.reduce((s, r) => s.plus(dec(r[col])), new Decimal(0)).toNumber() : null);
    const byProject = new Map<string, Decimal>();
    for (const r of capex) if (inPeriod.has(commissionedFY(r, yearEndMonth))) byProject.set(String(r.Project), (byProject.get(String(r.Project)) ?? new Decimal(0)).plus(dec(r.Amount)));
    const added = totals.filter((r) => inPeriod.has(String(r.FY)));
    const projects = [...byProject.entries()].map(([n, a]) => ({ name: n, amount: a.toNumber() })).sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
    periods.push({
      name, first, last, years: fys.length,
      averageFirst: avg.get(first) ?? null,
      averageLast: avg.get(last) ?? null,
      averageStep: step(avg.get(first) ?? null, before(avg, first)),
      baselineFirst: baseline ? baseAvg.get(first) ?? null : null,
      wacc: waccs.length ? { low: Math.min(...waccs), high: Math.max(...waccs) } : null,
      passengers: paxAvg,
      passengerChange: step(paxAvg, previousPax),
      required: sum(bb.filter((r) => inPeriod.has(String(r.FY))), "Revenue requirement"),
      revenue: sum(prices.filter((r) => inPeriod.has(String(r.FY))), "Revenue"),
      commissioned: added.length ? sum(added, "Additions")! : projects.reduce((s, p) => s + p.amount, 0),
      projects: projects.slice(0, TOP_PROJECTS),
      projectCount: projects.length,
    });
    previousPax = paxAvg;
  }

  // Every charge's prices, in the order the prices list them.
  const charges: OverviewCharge[] = [];
  for (const charge of [...new Set(prices.map((r) => String(r.Charge)))]) {
    const rows = prices.filter((r) => r.Charge === charge);
    const byYear = new Map(rows.filter((r) => has(r.Price)).map((r) => [String(r.FY), Number(String(r.Price))]));
    const out: OverviewCharge["periods"] = {};
    for (const p of periods) {
      // A levy with its own period is shown over the pricing period's years too.
      const fys = [...byYear.keys()].filter((fy) => fy >= p.first && fy <= p.last).sort();
      if (!fys.length) continue;
      const first = byYear.get(fys[0]!) ?? null;
      out[p.name] = { first, last: byYear.get(fys.at(-1)!) ?? null, step: step(first, before(byYear, fys[0]!)) };
    }
    charges.push({ charge, basis: String(rows[0]!.Basis ?? ""), periods: out });
  }

  return { version, periods, charges, notes: overviewNotes(results, version, periods, warnings) };
}

const pct = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v * 100).toFixed(1)}%`;

/** Points to note, most serious first: checks that differ, engine warnings, then the period and price notes. */
export function overviewNotes(results: Results, version: string, periods: readonly OverviewPeriod[], warnings: readonly string[]): OverviewNote[] {
  const red: OverviewNote[] = [], amber: OverviewNote[] = [], info: OverviewNote[] = [];
  for (const pc of checksFor(results.comcom_checks, results.confirmation, version)) {
    const differ = pc.rows.filter((r) => r.light === "red");
    if (differ.length) red.push({ level: "red", text: `${pc.period}: ${differ.length} ComCom ${differ.length === 1 ? "check differs" : "checks differ"} (${differ.map((r) => r.topic).join(", ")})`, opens: "st:prices:5" });
  }
  for (const w of warnings) amber.push({ level: "amber", text: w });
  for (const p of periods) {
    if (p.years !== USUAL_YEARS) amber.push({ level: "amber", text: `${p.name} is ${p.years} ${p.years === 1 ? "year" : "years"} long (${p.first} to ${p.last}), not ${USUAL_YEARS}`, opens: "st:pricingPeriods:1" });
    if (p.averageStep !== null && Math.abs(p.averageStep) >= BIG_STEP) amber.push({ level: "amber", text: `The average price per passenger ${p.averageStep > 0 ? "rises" : "falls"} ${pct(Math.abs(p.averageStep)).slice(1)} at the start of ${p.name}`, opens: "st:prices:2" });
    if (p.passengerChange !== null && p.passengerChange < 0) amber.push({ level: "amber", text: `Passengers a year in ${p.name} are ${pct(-p.passengerChange).slice(1)} lower than in ${periods[periods.indexOf(p) - 1]?.name ?? "the period before"}`, opens: "st:traffic:1" });
  }
  if (!red.length && !amber.length) info.push({ level: "info", text: "No warnings, and no ComCom check differs." });
  return [...red, ...amber, ...info];
}
