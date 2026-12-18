/**
 * The bridge between two pricings (GRA-PBRIDGE-001 to 004): the move from the compared pricing to the chosen one as
 * steps, each step swapping one kind of input for the chosen pricing's and pricing the model again. Pure: this says
 * which mixed runs (contract RunMix) the bridge needs and turns their results into steps; the engine does the runs.
 * A step's size depends on where it comes in the order, so the order is part of the answer and is always shown.
 */
import DecimalBase from "decimal.js";
import type { ChartData } from "../contracts/chart.js";
import type { RunMix } from "../contracts/run.js";
import type { Table } from "../contracts/table.js";
import { naturalSort } from "./aggregate.js";
import { BRIDGE_FALL, BRIDGE_RISE, BRIDGE_TOTAL } from "./bridge.js";

/** Enough digits that a difference of two 34-digit results is exact, so the steps add up exactly. */
const Exact = DecimalBase.clone({ precision: 80, toExpNeg: -80, toExpPos: 80 });
type Exact = InstanceType<typeof Exact>;

export type BridgeStepId = "traffic" | "opex" | "capex" | "allocation" | "parameters" | "other" | "settings";

export interface BridgeStep {
  id: BridgeStepId;
  name: string;
  /** The versioned input files this step takes from the chosen pricing; none for the settings step. */
  datasets: string[];
}

const STEP_NAMES: Record<BridgeStepId, string> = {
  traffic: "Traffic",
  opex: "Opex",
  capex: "Capex and assets",
  allocation: "Allocation",
  parameters: "WACC and other parameters",
  other: "Other inputs",
  settings: "Pricing periods and price path",
};

/** The step a versioned input file belongs to. */
function stepOf(dataset: string): BridgeStepId {
  if (dataset === "traffic") return "traffic";
  if (dataset === "opex") return "opex";
  if (["capex", "projects", "disposals", "revaluations", "assets"].includes(dataset)) return "capex";
  if (dataset.startsWith("allocat")) return "allocation";
  if (dataset === "parameters") return "parameters";
  return "other";
}

/** The order the steps start in. The settings step is always last: it is what is left once every input is swapped. */
export const BRIDGE_ORDER: readonly BridgeStepId[] = ["traffic", "opex", "capex", "allocation", "parameters", "other", "settings"];

/**
 * GRA-PBRIDGE-001: the bridge's steps for a model, from its versioned input files (those a pricing can take from
 * another version), in `order` (ids not in the model are dropped, ids missing from `order` follow in the starting
 * order), then the settings step, always last.
 */
export function bridgeSteps(versioned: readonly string[], order: readonly string[] = BRIDGE_ORDER): BridgeStep[] {
  const groups = new Map<BridgeStepId, string[]>();
  for (const d of [...versioned].sort()) {
    const id = stepOf(d);
    groups.set(id, [...(groups.get(id) ?? []), d]);
  }
  const ids = [...order.filter((id): id is BridgeStepId => id !== "settings" && groups.has(id as BridgeStepId)), ...BRIDGE_ORDER.filter((id) => id !== "settings" && groups.has(id) && !order.includes(id))];
  const unique = [...new Set(ids)];
  return [...unique.map((id) => ({ id, name: STEP_NAMES[id], datasets: groups.get(id)! })), { id: "settings" as const, name: STEP_NAMES.settings, datasets: [] }];
}

/** The order with one step moved one place earlier (-1) or later (+1); the settings step never moves. */
export function moveStep(steps: readonly BridgeStep[], id: BridgeStepId, by: -1 | 1): BridgeStepId[] {
  const ids = steps.filter((s) => s.id !== "settings").map((s) => s.id);
  const i = ids.indexOf(id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= ids.length) return ids;
  [ids[i], ids[j]] = [ids[j]!, ids[i]!];
  return ids;
}

/** The order as text kept with a view ("traffic,opex,capex"), and read back. */
export const orderText = (steps: readonly BridgeStep[]) => steps.filter((s) => s.id !== "settings").map((s) => s.id).join(",");
export const orderFrom = (text: unknown): string[] => (typeof text === "string" && text ? text.split(",").map((s) => s.trim()).filter(Boolean) : [...BRIDGE_ORDER]);

/**
 * GRA-PBRIDGE-002: the mixed runs between the two ends. Run k is the compared pricing with the inputs of the first
 * k steps taken from the chosen pricing; the run with every input swapped still has the compared pricing's own
 * settings, so the last step, to the chosen pricing itself, is its pricing periods and price path. The two ends are
 * the pricings' own results and need no run.
 */
export function bridgeMixes(compared: string, chosen: string, steps: readonly BridgeStep[]): RunMix[] {
  const from: Record<string, string> = {};
  const out: RunMix[] = [];
  for (const s of steps) {
    if (s.id === "settings") continue;
    for (const d of s.datasets) from[d] = chosen;
    out.push({ base: compared, from: { ...from }, label: `${compared} to ${chosen}: after ${s.name}` });
  }
  return out;
}

/** What the bridge measures. */
export type BridgeMeasure =
  | { kind: "revenue"; years: readonly string[] }
  | { kind: "average"; fy: string }
  | { kind: "category"; category: string; fy: string };

export const BRIDGE_NODES = ["prices", "average_price", "published_charges"] as const;

/**
 * The measure in one run's results, exact; `version` picks the rows of one pricing in the model's own results (a
 * mixed run holds one version, so null there). Revenue is the charges' revenue over the years; the average price and
 * a category's price are read for one year. Null when the run has no such figure.
 */
export function bridgeValue(results: Readonly<Record<string, Table>>, m: BridgeMeasure, version: string | null): Exact | null {
  const rows = (node: string) => (results[node]?.rows ?? []).filter((r) => version === null || String(r.Version) === version);
  const add = (list: Table["rows"], col: string) => {
    const filled = list.filter((r) => r[col] !== null && r[col] !== undefined);
    return filled.length ? filled.reduce((t, r) => t.plus(String(r[col])), new Exact(0)) : null;
  };
  if (m.kind === "revenue") return add(rows("prices").filter((r) => m.years.includes(String(r.FY))), "Revenue");
  if (m.kind === "average") return add(rows("average_price").filter((r) => String(r.FY) === m.fy), "Average price");
  return add(rows("published_charges").filter((r) => String(r.FY) === m.fy && String(r["Published charge"]) === m.category), "Price");
}

export interface PricingBridge {
  compared: string;
  chosen: string;
  start: string;
  end: string;
  /** One entry per step, in order: the change it makes, exact. They add up to `end` less `start`. */
  steps: { id: BridgeStepId; name: string; change: string }[];
}

/**
 * GRA-PBRIDGE-003: the bridge from the values at each stage: the compared pricing's own result, the result after each
 * mixed run in order, and the chosen pricing's own result. Each step is the value after it less the value before it,
 * so the steps add up exactly to the difference between the two pricings whatever the order.
 */
export function pricingBridge(compared: string, chosen: string, steps: readonly BridgeStep[], stages: readonly (Exact | DecimalBase | string)[]): PricingBridge {
  const inputs = steps.filter((s) => s.id !== "settings");
  if (stages.length !== inputs.length + 2) throw new Error(`The bridge needs ${inputs.length + 2} values (both pricings and one after each step) and has ${stages.length}`);
  const v = stages.map((s) => new Exact(s.toString()));
  return {
    compared,
    chosen,
    start: v[0]!.toString(),
    end: v[v.length - 1]!.toString(),
    steps: steps.map((s, i) => ({ id: s.id, name: s.name, change: v[i + 1]!.minus(v[i]!).toString() })),
  };
}

/**
 * GRA-PBRIDGE-004: the bridge as waterfall chart data: the compared pricing's total, each step that is not zero as
 * a rise or a fall, then the chosen pricing's total.
 */
export function bridgeChart(b: PricingBridge, unit: string): ChartData {
  const steps = b.steps.filter((s) => !new Exact(s.change).isZero());
  const categories = [b.compared, ...steps.map((s) => s.name), b.chosen];
  const n = steps.length;
  const at = (f: (j: number) => string | null) => categories.map((_, j) => f(j));
  return {
    categories,
    series: [
      { name: BRIDGE_TOTAL, values: at((j) => (j === 0 ? b.start : j === n + 1 ? b.end : null)) },
      { name: BRIDGE_RISE, values: at((j) => (j > 0 && j <= n && new Exact(steps[j - 1]!.change).isPositive() ? steps[j - 1]!.change : null)) },
      { name: BRIDGE_FALL, values: at((j) => (j > 0 && j <= n && new Exact(steps[j - 1]!.change).isNegative() ? steps[j - 1]!.change : null)) },
    ],
    seriesColumn: "Step",
    versions: null,
    unit,
    aggregation: { kind: "none", acrossCategories: false, acrossSeries: false },
  };
}

/** The years of each pricing period of one pricing in the prices result, in time order. */
export function periodYears(prices: Table | undefined, version: string): { period: string; years: string[] }[] {
  const by = new Map<string, Set<string>>();
  for (const r of prices?.rows ?? []) {
    if (String(r.Version) !== version || r.Period === null || r.Period === undefined || String(r.Period) === "") continue;
    const p = String(r.Period);
    by.set(p, (by.get(p) ?? new Set()).add(String(r.FY)));
  }
  return [...by].map(([period, ys]) => ({ period, years: [...ys].sort(naturalSort) })).sort((a, b) => naturalSort(a.years[0]!, b.years[0]!));
}

/** The measure in words, for the chart's title and the note. */
export function measureText(m: BridgeMeasure, period: string | null): string {
  if (m.kind === "revenue") return `Revenue from charges${period ? `, ${period}` : ""} (${m.years[0] ?? ""} to ${m.years.at(-1) ?? ""})`;
  if (m.kind === "average") return `Average price per passenger, ${m.fy}`;
  return `${m.category}, ${m.fy}`;
}

/**
 * GRA-PBRIDGE-005: the bridge as table rows: the compared pricing, each step in order with its change and the level
 * after it (zero steps kept, so the order reads in full), then the chosen pricing. The last level equals the chosen
 * pricing's value exactly.
 */
export function bridgeRows(b: PricingBridge): { name: string; change: string | null; level: string }[] {
  let level = new Exact(b.start);
  const rows: { name: string; change: string | null; level: string }[] = [{ name: b.compared, change: null, level: level.toString() }];
  for (const s of b.steps) {
    level = level.plus(s.change);
    rows.push({ name: s.name, change: s.change, level: level.toString() });
  }
  rows.push({ name: b.chosen, change: new Exact(b.end).minus(b.start).toString(), level: b.end });
  return rows;
}

/** The order in words, as shown on the chart ("Traffic, then Opex, then ..."). */
export const orderWords = (steps: readonly BridgeStep[]) => steps.map((s) => s.name).join(", then ");
