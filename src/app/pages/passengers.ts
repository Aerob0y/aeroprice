/**
 * What the Passengers page draws (UI-PG-PAX-001 to 008), worked out from `input:traffic` and the growth typed on the page,
 * with no React and no browser. Its adding up by year serves the Costs page too. Numbers are for drawing; exact figures
 * stay the engine's.
 */
import type { ChartSpec } from "../../contracts/chart.js";
import type { Cell, Table } from "../../contracts/table.js";
import { trialPassengers, type Growth, type TrialBase } from "../tryIt.js";
import type { FigSeries } from "./figure.js";

/** What a trial's line is called in every key. */
export const YOURS = "Your changes";

type Row = Table["rows"][number];
const words = (v: Cell | undefined) => (v === null || v === undefined ? "" : String(v));
/** A scenario's figures in one column added up by year; null for a year it has no rows in. */
export function yearSums(table: Table | undefined, version: string, column: string, years: readonly string[], keep: (row: Row) => boolean = () => true): (number | null)[] {
  const sums = new Map<string, number>();
  for (const r of table?.rows ?? []) {
    if (words(r.Version) !== version || !keep(r)) continue;
    const fy = words(r.FY), v = Number(r[column] ?? 0);
    if (Number.isFinite(v)) sums.set(fy, (sums.get(fy) ?? 0) + v);
  }
  return years.map((fy) => sums.get(fy) ?? null);
}
/** The names in one column of a scenario's rows, in the order they come. */
export const namesIn = (table: Table | undefined, version: string, column: string): string[] => [...new Set((table?.rows ?? []).flatMap((r) => (words(r.Version) === version ? [words(r[column])] : [])))];
/** Every figure by a number; nothing stays nothing. */
export const over = (values: readonly (number | null)[], by: number): (number | null)[] => values.map((v) => (v === null ? null : v / by));

/** The years a page draws: those priced, or every year the scenario has rows in where none is. */
export function drawnYears(periods: readonly { years: readonly string[] }[], table: Table | undefined, version: string): string[] {
  const priced = periods.flatMap((p) => p.years);
  return priced.length ? priced : namesIn(table, version, "FY").filter((fy) => /^FY\d{4}$/.test(fy)).sort();
}
/** "Minimal capex against Last plan", or the scenario alone (every card's subtitle, after its unit). */
export const compared = (shown: string, against: string | null): string => (against ? `${shown} against ${against}` : shown);
/** The two scenarios' names in a key: short, unless that would make them one. */
export function keyNames(shown: string, against: string | null, nameOf: (scenario: string) => string): { shown: string; against: string } {
  const a = nameOf(shown), b = against === null ? "" : nameOf(against);
  return a === b ? { shown, against: against ?? "" } : { shown: a, against: b };
}

/** A count's own scale: millions, or thousands for a small airport. */
export interface Scale { by: number; unit: string; places: number }
export const scaleOf = (values: readonly (number | null)[]): Scale => { const most = Math.max(0, ...values.map((v) => v ?? 0)); return most >= 1e6 || most === 0 ? { by: 1e6, unit: "million", places: 2 } : most >= 1e4 ? { by: 1e3, unit: "thousand", places: 1 } : { by: 1, unit: "", places: 0 }; };

/** From one figure to another in words, by the figures as they are shown. */
export const turn = (from: string, to: string): "rising to" | "falling to" | "and still" => (Number(to) > Number(from) ? "rising to" : Number(to) < Number(from) ? "falling to" : "and still");

export interface PassengerFact {
  from: { year: string; value: string };
  /** Null where one year is all there is. */
  to: { year: string; value: string; how: ReturnType<typeof turn> } | null;
  unit: string;
  /** Against the compared scenario in the last year: the difference of the two figures as they are shown. */
  gap: { value: string; way: "more" | "fewer" | "same" } | null;
}
/** UI-PG-PAX-001: the page's headline: passengers in the first and last year drawn, and how many more than the compared scenario. */
export function passengerFact(years: readonly string[], shown: readonly (number | null)[], against: readonly (number | null)[] | null): PassengerFact | null {
  const at = shown.flatMap((v, i) => (v === null ? [] : [i])), first = at[0], last = at[at.length - 1];
  if (first === undefined || last === undefined) return null;
  const s = scaleOf(shown), say = (v: number) => (v / s.by).toFixed(s.places), a = say(shown[first]!), b = say(shown[last]!), theirs = against?.[last] ?? null;
  const d = theirs === null ? 0 : Number(b) - Number(say(theirs));
  return {
    from: { year: years[first]!, value: a }, to: last === first ? null : { year: years[last]!, value: b, how: turn(a, b) }, unit: s.unit,
    gap: theirs === null ? null : { value: Math.abs(d).toFixed(s.places), way: Number(d.toFixed(s.places)) === 0 ? "same" : d > 0 ? "more" : "fewer" },
  };
}

export type PassengerCut = "total" | "market" | "airline";
/** UI-PG-PAX-003: what the passengers can be cut by. */
export const PASSENGER_CUTS: readonly { id: PassengerCut; name: string }[] = [{ id: "total", name: "Total" }, { id: "market", name: "Market" }, { id: "airline", name: "Airline" }];
export const CUT_COLUMN: Readonly<Record<PassengerCut, string | null>> = { total: null, market: "Market", airline: "Airline" };

/** The passengers the typed growth gives in each year drawn (UI-PG-PAX-002): none before the last actual year, and null with no growth typed. */
export function grown(base: TrialBase | null, growth: Growth, years: readonly string[]): (number | null)[] | null {
  if (!base || !Object.keys(growth).length) return null;
  const at = new Map(trialPassengers(base, growth).map((v, i) => [`FY${base.years[i]}`, v]));
  return years.map((fy) => at.get(fy) ?? null);
}

/** UI-PG-PAX-002, 003: the passengers by year: one bar or its parts, the compared scenario's total, and the trial's. */
export function passengerSeries(table: Table | undefined, pick: { shown: string; against: string | null; names: { shown: string; against: string } }, years: readonly string[], cut: PassengerCut, trial: readonly (number | null)[] | null, by: number): FigSeries[] {
  const column = CUT_COLUMN[cut], of = (version: string, keep?: (r: Row) => boolean) => over(yearSums(table, version, "Passengers", years, keep), by);
  const own: FigSeries[] = column === null ? [{ name: pick.names.shown, role: "shown", values: of(pick.shown) }]
    : namesIn(table, pick.shown, column).map((name): FigSeries => ({ name: name || "Other", role: "part", values: of(pick.shown, (r) => words(r[column]) === name) })).filter((s) => s.values.some(Boolean));
  return [...own, ...(pick.against === null ? [] : [{ name: pick.names.against, role: "against" as const, values: of(pick.against) }]), ...(trial ? [{ name: YOURS, role: "trial" as const, values: over(trial, by) }] : [])];
}

/** UI-PG-PAX-006: each year's growth on the year before, in %; null for a year with none before it. */
export function growthRates(table: Table | undefined, version: string, years: readonly string[]): (number | null)[] {
  const before = years.map((fy) => `FY${Number(fy.slice(2)) - 1}`), now = yearSums(table, version, "Passengers", years), last = yearSums(table, version, "Passengers", before);
  return now.map((v, i) => (v !== null && last[i] ? (v / last[i]! - 1) * 100 : null));
}
/** The growth each year with what is typed in place of the scenario's own (UI-PG-PAX-006). */
export const triedRates = (own: readonly (number | null)[], growth: Growth, years: readonly string[], base: TrialBase): (number | null)[] => years.map((fy, i) => (Number(fy.slice(2)) < base.years[0]! ? null : growth[Number(fy.slice(2))] ?? own[i] ?? null));

/** UI-PG-PAX-008: the standard chart of the same numbers, for the pack. */
export function packChart(id: string, title: string, of: { node: string; measure: string; series: string | null; type?: ChartSpec["type"] }, pick: { shown: string; against: string | null }, years: readonly string[]): ChartSpec {
  return { id, title, node: of.node, measure: of.measure, x: "FY", series: of.series, filters: { Version: [pick.shown], FY: [...years] }, drill: null, type: of.type ?? "stacked", ...(pick.against ? { baseline: pick.against } : {}) };
}
