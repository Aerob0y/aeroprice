/**
 * What the Costs page draws (UI-PG-COST-001 to 008), worked out from `opex_forecast` and `opex_per_passenger`, the model's
 * and the trial's, with no React and no browser. The engine's amounts are in thousands of dollars; the page's in millions.
 */
import type { Table } from "../../contracts/table.js";
import { PART_COLOURS, stackOrder, type FigSeries } from "./figure.js";
import { namesIn, over, turn, yearSums, YOURS } from "./passengers.js";
import { SPLIT_NAMES } from "./words.js";

/** The division the engine puts a project's own running costs under (`PROJECT_OPEX_GROUP` in src/calc/projects.ts). */
const PROJECT_COSTS = "Capex projects";

export interface CostFact { from: { year: string; value: string }; to: { year: string; value: string; how: ReturnType<typeof turn> } | null; each: number | null }
/** UI-PG-COST-001: the page's headline: all running costs ($m) in the first and last year drawn, and in the last a passenger ($). */
export function costFact(years: readonly string[], costs: readonly (number | null)[], passengers: readonly (number | null)[]): CostFact | null {
  const at = costs.flatMap((v, i) => (v === null ? [] : [i])), first = at[0], last = at[at.length - 1];
  if (first === undefined || last === undefined) return null;
  const a = costs[first]!.toFixed(1), b = costs[last]!.toFixed(1);
  return { from: { year: years[first]!, value: a }, to: last === first ? null : { year: years[last]!, value: b, how: turn(a, b) }, each: passengers[last] ? (costs[last]! * 1e6) / passengers[last]! : null };
}

export type CostCut = "total" | "division" | "pool" | "per";
/** UI-PG-COST-003: what the running costs can be cut by. */
export const COST_CUTS: readonly { id: CostCut; name: string }[] = [{ id: "total", name: "Total" }, { id: "division", name: "Division" }, { id: "pool", name: "Cost pool" }, { id: "per", name: "Per passenger" }];

export interface DivisionLine {
  division: string;
  /** What the page calls it. */
  name: string;
  color: string;
  /** $ million by year drawn. */
  values: (number | null)[];
  /** The costs projects bring are changed on Projects, not here. */
  fromProjects: boolean;
}
/** UI-PG-COST-004: the scenario's divisions, the largest first, each in the colour it has in the figure. */
export function divisionLines(table: Table | undefined, version: string, years: readonly string[]): DivisionLine[] {
  const own = namesIn(table, version, "Division").map((division) => ({ division, values: over(yearSums(table, version, "Amount", years, (r) => String(r.Division ?? "") === division), 1e3) })).filter((d) => d.values.some(Boolean));
  return stackOrder(own).map((d, i) => { const fromProjects = d.division === PROJECT_COSTS; return { ...d, name: fromProjects ? SPLIT_NAMES["New capex"]!.name : d.division || "Other", color: PART_COLOURS[i % PART_COLOURS.length]!, fromProjects }; });
}

/** The average over the years that have a figure; 0 with none. */
export const average = (values: readonly (number | null)[]): number => { const v = values.filter((x): x is number => x !== null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; };

/** All running costs by year, $ million. */
export const allCosts = (table: Table | undefined, version: string, years: readonly string[]): (number | null)[] => over(yearSums(table, version, "Amount", years), 1e3);

/** UI-PG-COST-005: the trial's figures, or null where they are the scenario's own in every year, as a change of return leaves them. */
export const moved = (own: readonly (number | null)[], tried: readonly (number | null)[]): (number | null)[] | null => (tried.some((v, i) => v !== null && Math.abs(v - (own[i] ?? 0)) > 1e-6) ? [...tried] : null);

/** $ million by year as dollars a passenger; null with no passengers. */
export const perPassenger = (costs: readonly (number | null)[], passengers: readonly (number | null)[]): (number | null)[] => costs.map((v, i) => (v !== null && passengers[i] ? (v * 1e6) / passengers[i]! : null));

/** A pool with a division's name keeps that division's colour, so a name never changes colour with the cut; the rest take those left. */
function poolColours(pools: readonly string[], divisions: readonly DivisionLine[]): [string, string][] {
  const named = new Map(divisions.filter((d) => pools.includes(d.division)).map((d) => [d.division, d.color])), free = PART_COLOURS.filter((c) => ![...named.values()].includes(c));
  let k = 0;
  return pools.map((p) => [p, named.get(p) ?? free[k++ % free.length]!]);
}

export interface CostSide { costs: readonly (number | null)[]; passengers: readonly (number | null)[] }
/** UI-PG-COST-002, 003, 005: the running costs by year, cut one way, with the compared scenario's total and the trial's. */
export function costSeries(table: Table | undefined, version: string, years: readonly string[], cut: CostCut, divisions: readonly DivisionLine[], own: CostSide & { name: string }, against: (CostSide & { name: string }) | null, trial: CostSide | null): FigSeries[] {
  const show = (v: readonly (number | null)[], passengers: readonly (number | null)[]) => (cut === "per" ? perPassenger(v, passengers) : [...v]);
  const parts: FigSeries[] = cut === "total" ? [{ name: own.name, role: "shown", values: [...own.costs] }]
    : cut === "pool" ? poolColours(namesIn(table, version, "Pool"), divisions).map(([pool, color]): FigSeries => ({ name: pool || "Other", role: "part", color, values: over(yearSums(table, version, "Amount", years, (r) => String(r.Pool ?? "") === pool), 1e3) })).filter((s) => s.values.some(Boolean))
    : divisions.map((d): FigSeries => ({ name: d.name, role: "part", color: d.color, values: show(d.values, own.passengers) }));
  const line = trial && moved(show(own.costs, own.passengers), show(trial.costs, trial.passengers));
  return [...parts, ...(against ? [{ name: against.name, role: "against" as const, values: show(against.costs, against.passengers) }] : []), ...(line ? [{ name: YOURS, role: "trial" as const, values: line }] : [])];
}

/** UI-PG-COST-006: from `opex_per_passenger`, what airlines are charged for running costs, $ a passenger. */
export const chargedEach = (table: Table | undefined, version: string, years: readonly string[]): (number | null)[] => yearSums(table, version, "Opex per passenger", years);
/** UI-PG-COST-006: the priced part of all running costs, %. */
export function chargedShare(table: Table | undefined, version: string, years: readonly string[], costs: readonly (number | null)[]): (number | null)[] {
  return over(yearSums(table, version, "Priced opex", years), 1e3).map((v, i) => (v !== null && costs[i] ? (v / costs[i]!) * 100 : null));
}
