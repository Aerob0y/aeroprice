/**
 * Price effect of each capex project or group, ranked (catalogue C32, issue #53). Pure.
 *
 * The effect of a project is the version's average price per passenger less the same version with that project's
 * capex removed (a mixed run with a `capex` remove edit, CALC-WHATIF-001). One more run removes every project at once,
 * so the effects can be checked against the plan's total effect; what they do not add up to is the interaction
 * residual (tax losses, smoothing and other non-linear steps), shown as its own bar so the bars always add to the total.
 */
import DecimalBase from "decimal.js";
import type { ChartData } from "../contracts/chart.js";
import type { RunMix } from "../contracts/run.js";
import type { Table } from "../contracts/table.js";
import { averagePriceMeasure, valueIn } from "./bridge.js";

const Exact = DecimalBase.clone({ precision: 80, toExpNeg: -80, toExpPos: 80 });

export type EffectLevel = "Group" | "Project";

/** The bar for what the single effects do not add up to. */
export const INTERACTION = "Interaction";
export const EFFECT_SERIES = "Price effect";

/**
 * GRA-EFFECT-001: the runs, in order: the version's own, the version with every named group or project removed, then
 * the version without each one. With no names there is nothing to run.
 */
export function effectRuns(version: string, level: EffectLevel, names: readonly string[]): RunMix[] {
  if (!names.length) return [];
  return [
    { base: version },
    { base: version, capex: names.map((name) => ({ column: level, name, remove: true })) },
    ...names.map((name) => ({ base: version, capex: [{ column: level, name, remove: true as const }] })),
  ];
}

export interface CapexEffects {
  years: string[];
  /** The version's own average price per passenger by year. */
  own: string[];
  /** Per group or project, the price it adds in each year (own less without it). */
  items: { name: string; values: string[] }[];
  /** The whole plan's effect by year (own less without every one). */
  total: string[];
  /** Total less the sum of the single effects, by year. */
  interaction: string[];
}

/** GRA-EFFECT-002: exact effects by year from the runs' results, in `effectRuns` order. */
export function capexEffects(version: string, names: readonly string[], results: readonly Readonly<Record<string, Table>>[]): CapexEffects {
  if (results.length !== names.length + 2) throw new Error("The price effect needs one result per run");
  const table = results[0]!.average_price;
  if (!table) throw new Error(`${version}: no average_price result`);
  const years = [...new Set(table.rows.map((r) => String(r.FY)))].sort();
  const price = (i: number, label: string) => years.map((fy) => valueIn(results[i]!, averagePriceMeasure(fy), label));
  const own = price(0, version);
  const none = price(1, "Without all");
  const items = names.map((name, k) => ({ name, values: price(k + 2, name).map((v, j) => own[j]!.minus(v)) }));
  const total = own.map((v, j) => v.minus(none[j]!));
  const interaction = total.map((t, j) => items.reduce((s, it) => s.minus(it.values[j]!), t));
  const str = (xs: InstanceType<typeof Exact>[]) => xs.map((x) => x.toString());
  return {
    years,
    own: str(own),
    items: items.map((it) => ({ name: it.name, values: str(it.values) })),
    total: str(total),
    interaction: str(interaction),
  };
}

/**
 * GRA-EFFECT-002: one bar per group or project for a year, largest effect first (ties by name), with an Interaction bar
 * last when the single effects do not add up to the total exactly; the bars add up to the total.
 */
export function rankedEffects(e: CapexEffects, fy: string): ChartData {
  const j = e.years.indexOf(fy);
  if (j < 0) throw new Error(`No price in ${fy}`);
  const bars = e.items.map((it) => ({ name: it.name, value: new Exact(it.values[j]!) }));
  bars.sort((a, b) => b.value.comparedTo(a.value) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const rest = new Exact(e.interaction[j]!);
  if (!rest.isZero()) bars.push({ name: INTERACTION, value: rest });
  return {
    categories: bars.map((b) => b.name),
    series: [{ name: EFFECT_SERIES, values: bars.map((b) => b.value.toString()) }],
    seriesColumn: "Measure",
    versions: null,
    unit: "$ per passenger",
  };
}
