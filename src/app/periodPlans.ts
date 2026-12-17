/**
 * Named pricing periods plans in the app (UI-OPT-002, CALC-PRICING-008): the list on the Edit pricing periods page,
 * with the pricings that choose each, and the edits that add, change, copy, rename, delete and start plans. Plans are
 * kept in the optional `period_plans` input file; a pricing names its plan in the pricings file's Pricing periods
 * column (`planEdits` in `pricings.ts`).
 */
import { PERIOD_PLANS, PERIODS_COLUMN, PRICINGS, readPeriodPlans, type Pricing } from "../calc/pricings.js";
import type { DatasetMarking } from "../contracts/marking.js";
import type { ModelState } from "../contracts/state.js";
import type { AppState, Edit, Source } from "../state/app.js";
import { flagsFrom } from "./periodFlags.js";

export interface PlanLine {
  name: string;
  periods: string;
  description: string | null;
  /** The pricings priced over this plan, in file order. */
  usedBy: string[];
}

const HEADER = ["Plan", "Periods", "Description"];

/** The plans of the model before pricing, each with the pricings that choose it; empty when there are none or they cannot be read. */
export function planLines(raw: ModelState, pricings: readonly Pricing[] | null): PlanLine[] {
  let plans;
  try {
    plans = readPeriodPlans(raw.datasets);
  } catch {
    return [];
  }
  return plans.map((p) => ({ ...p, usedBy: (pricings ?? []).filter((x) => x.periods === p.name).map((x) => x.name) }));
}

/** How long each period of a plan runs, in words ("PSE4 5 years, PSE5 3 years"); the text itself when it cannot be read. */
export function planSummary(periods: string): string {
  try {
    const f = flagsFrom(periods);
    return f.starts.map((s, i) => {
      const n = (i + 1 < f.starts.length ? f.starts[i + 1]! : f.end + 1) - s;
      return `${f.names[i]} ${n} ${n === 1 ? "year" : "years"}`;
    }).join(", ");
  } catch {
    return periods;
  }
}

/** A plain name for a set of periods: "5-year periods" when all are one length, else "3 then 5-year periods". */
export function planNameFor(periods: string): string {
  try {
    const f = flagsFrom(periods);
    const lengths = f.starts.map((s, i) => (i + 1 < f.starts.length ? f.starts[i + 1]! : f.end + 1) - s);
    if (lengths.every((n) => n === lengths[0])) return `${lengths[0]}-year periods`;
    return `${lengths.slice(0, -1).join(", ")} then ${lengths[lengths.length - 1]}-year periods`;
  } catch {
    return "Pricing periods";
  }
}

/** A plan name not yet used: the name itself, else "<name> 2", "<name> 3" and so on. */
export function freshPlanName(state: AppState, name: string, also: readonly string[] = []): string {
  const src = state.sources[PERIOD_PLANS];
  const col = (src?.raw[0] ?? []).map((h) => h.trim()).indexOf("Plan");
  const taken = new Set([...also, ...(col < 0 ? [] : (src?.raw ?? []).slice(1).map((r) => (r[col] ?? "").trim()))]);
  if (!taken.has(name)) return name;
  let n = 2;
  while (taken.has(`${name} ${n}`)) n++;
  return `${name} ${n}`;
}

function plansSource(rows: string[][]): Source {
  const marking: DatasetMarking = {
    dataset: PERIOD_PLANS,
    columns: HEADER.map((name) => ({ name, role: name === "Plan" ? "dimension" : "attribute", type: "string" })),
    hierarchies: [],
  };
  return { fileName: "period_plans.csv", raw: [HEADER, ...rows], marking };
}

/** The plans source's header and the 1-based raw row of a plan. */
function locate(state: AppState, plan: string): { src: Source; header: string[]; row: number } {
  const src = state.sources[PERIOD_PLANS];
  if (!src) throw new Error("There are no pricing period plans yet");
  const header = (src.raw[0] ?? []).map((h) => h.trim());
  const col = header.indexOf("Plan");
  const row = src.raw.findIndex((r, i) => i > 0 && (r[col] ?? "").trim() === plan);
  if (col < 0 || row < 1) throw new Error(`No pricing periods plan called "${plan}"`);
  return { src, header, row };
}

/** Check periods text before it is kept: it must read as periods ("PSE4: FY2028-FY2032; ..."). */
function checked(periods: string): string {
  const text = periods.trim();
  if (!text) throw new Error("Give the plan at least one pricing period");
  flagsFrom(text);
  return text;
}

/** Add a plan (one undo step), starting the plans file when there is none. Returns the edits and the plan's name. */
export function addPlanEdits(state: AppState, periods: string, name?: string, description = ""): { edits: Edit[]; name: string } {
  const text = checked(periods);
  const plan = freshPlanName(state, (name ?? planNameFor(text)).trim() || "Pricing periods");
  const src = state.sources[PERIOD_PLANS];
  if (!src) return { edits: [{ kind: "addSource", dataset: PERIOD_PLANS, source: plansSource([[plan, text, description]]) }], name: plan };
  const header = (src.raw[0] ?? []).map((h) => h.trim());
  const cells = header.map((h) => (h === "Plan" ? plan : h === "Periods" ? text : h === "Description" ? description : ""));
  return { edits: [{ kind: "addRow", dataset: PERIOD_PLANS, cells }], name: plan };
}

/** Change a plan's periods in place (UI-OPT-002): every pricing choosing it follows. */
export function setPlanEdits(state: AppState, plan: string, periods: string): Edit[] {
  const text = checked(periods);
  const { header, row } = locate(state, plan);
  return [{ kind: "setCell", dataset: PERIOD_PLANS, row, col: header.indexOf("Periods"), value: text }];
}

/** Rename a plan, and every pricing that chooses it. A blank or taken name is an error. */
export function renamePlanEdits(state: AppState, from: string, to: string): Edit[] {
  const name = to.trim();
  if (!name) throw new Error("Give the plan a name");
  if (name === from) return [];
  if (freshPlanName(state, name) !== name) throw new Error(`There is already a plan called "${name}"`);
  const { header, row } = locate(state, from);
  const edits: Edit[] = [{ kind: "setCell", dataset: PERIOD_PLANS, row, col: header.indexOf("Plan"), value: name }];
  const pricings = state.sources[PRICINGS];
  const col = (pricings?.raw[0] ?? []).map((h) => h.trim()).indexOf(PERIODS_COLUMN);
  if (pricings && col >= 0) pricings.raw.forEach((r, i) => { if (i > 0 && (r[col] ?? "").trim() === from) edits.push({ kind: "setCell", dataset: PRICINGS, row: i, col, value: name }); });
  return edits;
}

/** Delete a plan no pricing chooses; one a pricing chooses is refused, naming them. */
export function deletePlanEdits(state: AppState, plan: string, usedBy: readonly string[]): Edit[] {
  if (usedBy.length) throw new Error(`"${plan}" is used by ${usedBy.join(", ")}; choose another plan for ${usedBy.length === 1 ? "it" : "them"} first`);
  const { row } = locate(state, plan);
  return [{ kind: "deleteRow", dataset: PERIOD_PLANS, row }];
}

/**
 * Start plans from the periods the pricings use now (one undo step): one plan per different set of periods, named for
 * its lengths, and every pricing set to the plan that holds its own periods, so no number changes. `periodsOf` gives
 * each pricing's periods as priced now.
 */
export function startPlansEdits(state: AppState, pricings: readonly Pricing[], periodsOf: (pricing: string) => string): Edit[] {
  const src = state.sources[PRICINGS];
  if (!src || !pricings.length) throw new Error("Start a pricings file first, on Pricings and versions");
  const plans = new Map<string, string>();
  const named: string[] = [];
  for (const p of pricings) {
    const text = periodsOf(p.name).trim();
    if (!text || plans.has(text)) continue;
    const name = freshPlanName(state, planNameFor(text), named);
    named.push(name);
    plans.set(text, name);
  }
  if (!plans.size) throw new Error("No pricing has pricing periods yet; set them in Settings");
  const header = (src.raw[0] ?? []).map((h) => h.trim());
  const name = header.indexOf("Pricing");
  let at = header.indexOf(PERIODS_COLUMN);
  const raw = src.raw.map((r) => [...r]);
  let marking = src.marking;
  if (at < 0) {
    at = header.length;
    raw.forEach((r, i) => { while (r.length < at) r.push(""); r.push(i === 0 ? PERIODS_COLUMN : ""); });
    if (marking) marking = { ...marking, columns: [...marking.columns, { name: PERIODS_COLUMN, role: "attribute", type: "string" }] };
  }
  raw.forEach((r, i) => {
    if (i < 1 || (r[at] ?? "").trim()) return;
    const plan = plans.get(periodsOf((r[name] ?? "").trim()).trim());
    if (plan) r[at] = plan;
  });
  const rows = [...plans].map(([text, plan]) => [plan, text, ""]);
  const existing = state.sources[PERIOD_PLANS];
  const planEdits: Edit[] = existing
    ? rows.map((cells) => ({ kind: "addRow" as const, dataset: PERIOD_PLANS, cells: (existing.raw[0] ?? []).map((h) => cells[HEADER.indexOf(h.trim())] ?? "") }))
    : [{ kind: "addSource", dataset: PERIOD_PLANS, source: plansSource(rows) }];
  return [...planEdits, { kind: "removeSource", dataset: PRICINGS }, { kind: "addSource", dataset: PRICINGS, source: { ...src, raw, ...(marking ? { marking } : {}) } }];
}
