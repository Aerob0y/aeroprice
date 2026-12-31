/**
 * Try it on Passengers (UI-TRY-001 to 004): the shown scenario's own growth, the growth typed over it, the passengers that
 * gives and what it does to the price by pricing period. The trial is priced as a mixed run (CALC-SANDBOX-001) and is
 * never in the model unless kept (CALC-KEEP-001). Pure; its numbers are for drawing only, exact figures stay the engine's.
 */
import { versionTrafficTotals } from "../calc/sandbox.js";
import type { RunMix } from "../contracts/run.js";
import type { ModelState } from "../contracts/state.js";
import type { Table } from "../contracts/table.js";
import { placeOf } from "./next.js";

export const TRIAL = "Your trial";

/** Whether a page has Try it (UI-TRY-001): Passengers, the first. */
export const canTryIt = (tab: string): boolean => { const at = placeOf(tab); return at?.place.id === "traffic" && at.item.name === "Passengers"; };

/** Growth typed by financial year (2027), in % to one decimal; a year not here keeps the scenario's own. */
export type Growth = Readonly<Record<number, number>>;

const num = (v: unknown) => { const n = Number(v); return v === null || v === undefined || v === "" || Number.isNaN(n) ? null : n; };
const year = (fy: unknown) => Number(String(fy).replace(/^FY/, ""));
const round1 = (v: number) => Math.round(v * 10) / 10;

export interface Priced { fy: number; period: string; price: number; passengers: number }
/** A version's priced years, in order. */
export function pricedYears(table: Table | undefined, version: string): Priced[] {
  return (table?.rows ?? []).flatMap((r) => {
    const price = num(r["Average price"]), passengers = num(r.Passengers);
    return String(r.Version) === version && price !== null && passengers ? [{ fy: year(r.FY), period: String(r.Period ?? ""), price, passengers }] : [];
  }).sort((a, b) => a.fy - b.fy);
}

export interface TrialBase {
  /** The years drawn: those priced, from the last actual one on. */
  years: number[];
  /** The scenario's own passengers and growth (%, unrounded) in each. */
  passengers: number[];
  own: (number | null)[];
  /** The years whose growth can be typed: forecasts with a year before them. */
  open: number[];
}

/** What a trial starts from; null for a scenario with no prices or no passengers. */
export function trialBase(model: ModelState, version: string, average: Table | undefined, actuals: readonly string[] = []): TrialBase | null {
  if (!pricedYears(average, version).length) return null;
  const totals = versionTrafficTotals(model, version).Passengers;
  if (!totals) return null;
  const at = (fy: number) => Number(totals.get(fy)?.toString() ?? 0);
  const last = Math.max(0, ...actuals.map(year));
  const priced = pricedYears(average, version).map((p) => p.fy).filter((fy) => at(fy) > 0);
  const ahead = priced.filter((fy) => fy >= last);
  const years = ahead.some((fy) => fy > last) ? ahead : [];
  if (!years.length) return null;
  const own = years.map((fy) => (at(fy - 1) > 0 ? (at(fy) / at(fy - 1) - 1) * 100 : null));
  return { years, passengers: years.map(at), own, open: years.filter((fy, i) => fy > last && own[i] !== null) };
}

/** Sets a year's growth, kept between -50% and 100%; the scenario's own, as shown, is no change. */
export function setGrowth(base: TrialBase, growth: Growth, fy: number, value: number): Growth {
  const v = round1(Math.max(-50, Math.min(100, value))), own = base.own[base.years.indexOf(fy)];
  const { [fy]: _, ...rest } = growth;
  return own !== null && own !== undefined && round1(own) === v ? rest : { ...rest, [fy]: v };
}
export const growthOf = (base: TrialBase, growth: Growth, fy: number): number => growth[fy] ?? round1(base.own[base.years.indexOf(fy)] ?? 0);
/** Every open year up or down by the same points. */
export const shiftGrowth = (base: TrialBase, growth: Growth, by: number): Growth => base.open.reduce((g, fy) => setGrowth(base, g, fy, growthOf(base, growth, fy) + by), growth);

/** A typed box as a %; null for one that cannot be read yet. */
export function readGrowth(text: string): number | null {
  const t = text.trim().replace(/%$/, "").trim().replace(",", ".").replace("−", "-");
  return /^-?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : null;
}

/** The passengers the growth gives: each year from the one before, later years at the scenario's own growth. */
export function trialPassengers(base: TrialBase, growth: Growth): number[] {
  let k = 1;
  return base.years.map((fy, i) => { const g = growth[fy], own = base.own[i]; if (g !== undefined && own !== null && own !== undefined) k *= (1 + g / 100) / (1 + own / 100); return base.passengers[i]! * k; });
}

/** The run behind it; null while nothing is changed. */
export function trialMix(version: string, growth: Growth, label: string = TRIAL): RunMix | null {
  const list = Object.entries(growth).map(([fy, v]) => ({ measure: "Passengers" as const, fy: Number(fy), rate: (v / 100).toFixed(3) })).sort((a, b) => a.fy - b.fy);
  return list.length ? { base: version, label, growth: list } : null;
}

export interface PeriodChange { period: string; from: number; to: number | null }
/** Each pricing period's average price per passenger ($) or revenue ($m), saved and tried. */
export function periodChanges(saved: readonly Priced[], tried: readonly Priced[] | null, what: "price" | "revenue"): PeriodChange[] {
  const value = (list: readonly Priced[], years: ReadonlySet<number>) => {
    const own = list.filter((p) => years.has(p.fy)), revenue = own.reduce((s, p) => s + p.price * p.passengers, 0);
    return what === "revenue" ? revenue / 1e6 : revenue / own.reduce((s, p) => s + p.passengers, 0);
  };
  return [...new Set(saved.map((p) => p.period))].map((period) => {
    const years = new Set(saved.filter((p) => p.period === period).map((p) => p.fy));
    return { period, from: value(saved, years), to: tried ? value(tried, years) : null };
  });
}

/** A name for a kept trial that nothing else has. */
export function trialName(version: string, taken: readonly string[]): string {
  const name = `${version}, my passengers`, used = new Set(taken);
  for (let i = 1; ; i++) { const n = i === 1 ? name : `${name} ${i}`; if (!used.has(n)) return n; }
}
