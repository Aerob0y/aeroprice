/**
 * Capex wash-up helpers for the `washups` node (spec CALC-WASHUPS-004, CALC-WASH-008; reference
 * docs/reference/pricing-mechanics.md section 7): which projects moved or changed cost between the priced base and
 * the outturn version, and the base's own chain re-run with them moved or scaled.
 *
 *   Main year     = a project's amount-weighted average commissioning year, rounded half up
 *   Move          = main year in the outturn version - main year in the base
 *   Amount change = project total in the outturn version - project total in the base (0 if dropped)
 *   Re-run        = the base's own chain (asset roll, allocation, building blocks, prices) with the project's base
 *                   capex moved by its move and/or scaled by outturn / base total; volumes and opex unchanged
 *
 * The older settings-driven `washup` and `volume_washup` nodes are gone: their settings become `washups` rows when a
 * model is opened (CALC-WASHUPS-007).
 */
import type { CalcNode, NodeInputs } from "../../contracts/node.js";
import type { SettingValue } from "../../contracts/state.js";
import type { Table } from "../../contracts/table.js";
import { Decimal } from "../decimal.js";
import { parameterLookup } from "../parameters.js";
import { intSetting, stringSetting } from "../settings.js";
import { triggered, type Trigger } from "../washupTerms.js";
import { financialYearOf, fyLabel } from "../time.js";
import { addAssetTotals, ALLOCATION, allocatedId, ASSET_TOTALS, assetTotalRows, assetTotalsTable, keptTotals, lineTotalRows, type KeptTotals } from "./allocation.js";
import { ESCALATORS_DATASET, REVALUATION_ESCALATOR } from "../escalators.js";
import { REVALUATIONS } from "../revaluations.js";
import { DISPOSALS } from "../disposals.js";
import { ASSET_ROLL, assetRollForward, INTEREST_RATES, type RolledLine } from "./assetRoll.js";
import { BUILDING_BLOCKS, buildingBlocks } from "./buildingBlocks.js";
import { CHARGE_VOLUMES } from "./chargeVolumes.js";
import { comparisonBases } from "./comparison.js";
import { inputNodeId } from "./inputs.js";
import { PERIODS, TIMING_EARLIER, TIMING_SETTINGS } from "./periods.js";
import { makePricesNode, PAST_PRICES, MODEL_PRICES } from "./prices.js";

export const CAPEX_BASES = ["Timing", "Amount", "Timing and amount"] as const;
export type CapexBasis = (typeof CAPEX_BASES)[number];
const ZERO = new Decimal(0);
const ONE = new Decimal(1);
const HALF = new Decimal("0.5");
const CAPEX = inputNodeId("capex");
const PARAMS = inputNodeId("parameters");
/** Capex columns that never name a group. */
const NOT_GROUPS = new Set(["Version", "FY", "Project", "Amount", "Commissioning date"]);

export interface ProjectMove {
  project: string;
  pricedYear: number;
  outturnYear: number;
  move: number;
  amount: Decimal;
  /** The project's total in the outturn version (0 when it was dropped). */
  outturnAmount: Decimal;
  /** What is washed up for a project with status "Washed up": its timing, its amount, or both. */
  washed: "Timing" | "Amount" | "Timing and amount" | null;
  status: "Washed up" | "Excluded group" | "Below threshold" | "Move too small" | "Change too small";
  /** By envelope (CALC-WASHUPS-004): the envelope's outturn over priced total, which scales the project in place of its own. */
  scale?: Decimal;
}

/** Projects of one version: amount, amount-weighted main commissioning year, and every text value (for group exclusion). */
function projectsOf(capex: Table, version: string, yem: number) {
  const out = new Map<string, { amount: Decimal; weighted: Decimal; years: number[]; texts: Set<string> }>();
  for (const r of capex.rows) {
    if (String(r.Version) !== version) continue;
    const project = String(r.Project);
    const date = r["Commissioning date"];
    if (date === null || date === undefined || date === "") throw new Error(`washup: ${project} (${version}) has no commissioning date`);
    const year = financialYearOf(String(date), yem);
    const amount = new Decimal(String(r.Amount ?? 0));
    const p = out.get(project) ?? { amount: ZERO, weighted: ZERO, years: [], texts: new Set<string>() };
    p.amount = p.amount.plus(amount);
    p.weighted = p.weighted.plus(amount.times(year));
    p.years.push(year);
    for (const c of capex.columns) if (!NOT_GROUPS.has(c.name) && r[c.name] !== null && r[c.name] !== undefined) p.texts.add(String(r[c.name]).trim().toLowerCase());
    out.set(project, p);
  }
  const main = new Map<string, { year: number; amount: Decimal; texts: Set<string> }>();
  for (const [project, p] of out) {
    // Amount-weighted average year, rounded half up; a project whose amounts add to zero or less takes the plain average.
    const avg = p.amount.gt(0) ? p.weighted.dividedBy(p.amount) : new Decimal(p.years.reduce((s, y) => s + y, 0)).dividedBy(p.years.length);
    main.set(project, { year: avg.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber(), amount: p.amount, texts: p.texts });
  }
  return main;
}

/** What decides which projects a capex wash-up covers and whether each qualifies (CALC-WASH-001, 006; CALC-WASHUPS-004). */
export interface CapexTerms {
  /** Smallest project washed up: its priced total ($000). */
  threshold: Decimal;
  /** Smallest move in its main commissioning year (years). */
  minimum: number;
  /** Capex values (Plan, Group, Stream, ...) whose projects are left out, lower case. */
  excluded: ReadonlySet<string>;
  /** When given, only projects carrying one of these capex values are covered, lower case. */
  included: ReadonlySet<string> | null;
  basis: CapexBasis;
  /** The amount trigger. */
  trigger: Trigger;
  /** null: each project's amount on its own; else the capex column whose values group projects into envelopes ("All": the whole plan). */
  envelope: string | null;
}

/** The envelope a project's rows fall in: the value of the envelope column, or "All" for the whole plan. */
function envelopeOf(capex: Table, version: string, column: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const r of capex.rows) {
    if (String(r.Version) !== version) continue;
    const project = String(r.Project);
    if (!out.has(project)) out.set(project, column === "All" ? "All" : String(r[column] ?? ""));
  }
  return out;
}

/** projectMoves with explicit terms (CALC-WASHUPS-004): a covered set of projects and amounts by project or by envelope. */
export function projectMovesWith(capex: Table, priced: string, outturn: string, yem: number, terms: CapexTerms): ProjectMove[] {
  const { threshold, minimum, excluded, included, basis, trigger, envelope } = terms;
  if (envelope !== null && envelope !== "All" && !capex.columns.some((c) => c.name === envelope)) throw new Error(`capex has no column ${envelope} to compare by`);
  const timing = basis !== "Amount";
  const amounts = basis !== "Timing";
  const base = projectsOf(capex, priced, yem);
  const now = projectsOf(capex, outturn, yem);
  const covered = (texts: ReadonlySet<string>) => included === null || [...texts].some((t) => included.has(t));
  // By envelope: each envelope's priced and outturn totals over the covered projects; every project in an envelope
  // that sets off the trigger is scaled by the envelope's outturn over priced total.
  const envelopeScale = new Map<string, { changed: boolean; met: boolean; scale: Decimal }>();
  const baseEnvelope = envelope === null ? null : envelopeOf(capex, priced, envelope);
  if (envelope !== null) {
    const nowEnvelope = envelopeOf(capex, outturn, envelope);
    const totals = new Map<string, { b: Decimal; o: Decimal }>();
    for (const [project, b] of base) {
      if (!covered(b.texts) || [...b.texts].some((t) => excluded.has(t))) continue;
      const e = baseEnvelope!.get(project)!;
      const t = totals.get(e) ?? { b: ZERO, o: ZERO };
      totals.set(e, { ...t, b: t.b.plus(b.amount) });
    }
    for (const [project, o] of now) {
      if (!covered(o.texts) || [...o.texts].some((t) => excluded.has(t))) continue;
      const e = nowEnvelope.get(project)!;
      const t = totals.get(e);
      if (t) totals.set(e, { ...t, o: t.o.plus(o.amount) });
    }
    for (const [e, t] of totals) {
      envelopeScale.set(e, { changed: !t.o.equals(t.b), met: !t.b.lt(threshold) && triggered(trigger, t.b, t.o), scale: t.b.isZero() ? ONE : t.o.dividedBy(t.b) });
    }
  }
  const moves: ProjectMove[] = [];
  for (const project of [...base.keys()].sort()) {
    const b = base.get(project)!;
    if (!covered(b.texts)) continue;
    const o = now.get(project);
    const move = o ? o.year - b.year : 0;
    const outturnAmount = o ? o.amount : ZERO;
    const moved = timing && o !== undefined && move !== 0;
    const env = baseEnvelope ? envelopeScale.get(baseEnvelope.get(project)!) : undefined;
    const changed = amounts && (env ? env.changed : !outturnAmount.equals(b.amount));
    if (!moved && !changed) continue; // nothing this basis washes up (timing alone needs the project in both plans)
    // The size test is the project's own, but for an amount compared by envelope, where it is the envelope's (above).
    const small = b.amount.lt(threshold);
    const timingQ = moved && Math.abs(move) >= minimum && !small;
    const amountQ = changed && (env ? env.met : !small && triggered(trigger, b.amount, outturnAmount));
    const status = [...b.texts].some((t) => excluded.has(t)) ? "Excluded group" : timingQ || amountQ ? "Washed up" : small ? "Below threshold" : moved && !changed ? "Move too small" : "Change too small";
    const washed = status !== "Washed up" ? null : timingQ && amountQ ? "Timing and amount" : timingQ ? "Timing" : "Amount";
    moves.push({ project, pricedYear: b.year, outturnYear: o ? o.year : b.year, move, amount: b.amount, outturnAmount, washed, status, ...(env && amountQ ? { scale: env.scale } : {}) });
  }
  return moves;
}

/** "2031-06-30" moved by n years (29 February becomes 28 February in a year that is not a leap year). */
function shiftDate(iso: string, years: number): string {
  const y = Number(iso.slice(0, 4)) + years;
  let rest = iso.slice(4);
  if (rest === "-02-29" && !((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0)) rest = "-02-28";
  return `${y}${rest}`;
}

/** How a washed-up project changes in the re-run: whole years to move, and a factor on its base amounts. */
export interface ProjectEdit {
  move: number;
  scale: Decimal;
}

export function editOf(m: ProjectMove): ProjectEdit {
  const t = m.washed === "Timing" || m.washed === "Timing and amount";
  const a = m.washed === "Amount" || m.washed === "Timing and amount";
  return { move: t ? m.move : 0, scale: !a ? ONE : m.scale ?? (!m.amount.isZero() ? m.outturnAmount.dividedBy(m.amount) : ONE) };
}

/** What the re-runs of one base share (ENG-029): its capital plan as priced, rolled once, and the pools already added up. */
export interface KeptRolls {
  plan: RolledLine[] | null;
  totals: KeptTotals;
}

export const keptRolls = (): KeptRolls => ({ plan: null, totals: keptTotals() });

/** The roll-forward of the given capex alone, for one version's parameters; `lines` collects each line's rows. */
function rollPlan(inputs: NodeInputs, params: Table, capex: Table, lines?: RolledLine[]): Table {
  const { settings, nodes } = inputs;
  // The interest-rate file, when the model loads one, carries work in progress as in the base (CALC-AST-020).
  const interest = nodes[inputNodeId(INTEREST_RATES)];
  // The escalators file and revaluation escalator, as in the base roll-forward (CALC-ESC-004).
  const escalators = nodes[inputNodeId(ESCALATORS_DATASET)];
  // The revaluation rules, as in the base roll-forward (CALC-REVAL-001).
  const revaluations = inputs.datasets[REVALUATIONS];
  // And the disposals, as in the base roll-forward (CALC-DISP-001).
  const disposals = inputs.datasets[DISPOSALS];
  return assetRollForward({
    datasets: { ...(revaluations ? { [REVALUATIONS]: revaluations } : {}), ...(disposals ? { [DISPOSALS]: disposals } : {}) },
    settings: { firstFY: settings.firstFY!, lastFY: settings.lastFY!, yearEndMonth: settings.yearEndMonth!, firstYearDepreciation: settings.firstYearDepreciation ?? "next-year", ...(settings.firstYearDepreciationEarlier !== undefined ? { firstYearDepreciationEarlier: settings.firstYearDepreciationEarlier } : {}), ...(settings[REVALUATION_ESCALATOR] !== undefined ? { [REVALUATION_ESCALATOR]: settings[REVALUATION_ESCALATOR] } : {}) },
    nodes: { [inputNodeId("assets")]: { ...nodes[inputNodeId("assets")]!, rows: [] }, [inputNodeId("asset_classes")]: nodes[inputNodeId("asset_classes")]!, [CAPEX]: capex, [PARAMS]: params, ...(interest ? { [inputNodeId(INTEREST_RATES)]: interest } : {}), ...(escalators ? { [inputNodeId(ESCALATORS_DATASET)]: escalators } : {}) },
  }, lines);
}

/** The asset totals of a version's capital plan with some projects edited; `before` is the plan as priced. */
function planTotals(inputs: NodeInputs, params: Table, before: Table, after: Table, edited: ReadonlySet<string>, kept?: KeptRolls): Table {
  const allocation = inputs.nodes[ALLOCATION]!;
  if (!kept) return assetTotalsTable(assetTotalRows(rollPlan(inputs, params, after), allocation, undefined));
  if (!kept.plan) rollPlan(inputs, params, before, (kept.plan = []));
  // Lines never mix projects, so only the edited projects' are rolled again, each then put back in its place.
  const at = after.rows.flatMap((r, i) => (edited.has(String(r.Project)) ? [i] : []));
  const moved: RolledLine[] = [];
  rollPlan(inputs, params, { ...after, rows: at.map((i) => after.rows[i]!) }, moved);
  const lines = [...kept.plan.filter((l) => !edited.has(l.project)), ...moved.map((l) => ({ ...l, at: at[l.at]! }))].sort((a, b) => a.at - b.at);
  return assetTotalsTable(lineTotalRows(lines.map((l) => l.rows), allocation, kept.totals));
}

/** The existing assets' totals for a priced version (its capital plan left out), from the roll-forward; no capex move changes them. */
export function existingTotals(inputs: NodeInputs, priced: string): Table {
  return assetTotalsTable(assetTotalRows(inputs.nodes[ASSET_ROLL]!, inputs.nodes[ALLOCATION]!, undefined, { source: "Existing", version: priced }));
}

/**
 * The base's revenue by FY and charge, re-run with the given projects moved and scaled. `kept` holds what
 * the re-runs of one base share.
 */
export function rerun(inputs: NodeInputs, priced: string, edits: ReadonlyMap<string, ProjectEdit>, pastPrices: boolean, existing: Table, kept?: KeptRolls): Map<string, Decimal> {
  const { datasets, settings, nodes } = inputs;
  // Other revenue is netted off as in the base's building blocks when it is loaded (CALC-BB-002).
  const otherRevenue = nodes[allocatedId("other_revenue")] !== undefined;
  const capex = nodes[CAPEX]!;
  const params: Table = { ...nodes[PARAMS]!, rows: nodes[PARAMS]!.rows.filter((r) => String(r.Version) === priced) };
  const before = capex.rows.filter((r) => String(r.Version) === priced);
  const after = before.map((r) => {
    const e = edits.get(String(r.Project));
    if (!e) return r;
    const out = { ...r };
    if (e.move !== 0) out["Commissioning date"] = shiftDate(String(r["Commissioning date"]), e.move);
    if (!e.scale.equals(ONE)) out.Amount = new Decimal(String(r.Amount ?? 0)).times(e.scale).toString();
    return out;
  });
  // Only the capital plan is rolled again; the existing assets' totals, which no capex move changes, are added (CALC-WASH-008).
  const totals = addAssetTotals(existing, planTotals(inputs, params, { ...capex, rows: before }, { ...capex, rows: after }, new Set(edits.keys()), kept));
  const blocks = buildingBlocks(otherRevenue).run({
    datasets: {},
    settings: {},
    nodes: {
      [allocatedId("opex")]: nodes[allocatedId("opex")]!,
      [ASSET_TOTALS]: totals,
      [PARAMS]: params,
      timegrid: nodes.timegrid!,
      ...(otherRevenue ? { [allocatedId("other_revenue")]: nodes[allocatedId("other_revenue")]! } : {}),
    },
  });
  const prices = makePricesNode(pastPrices).run({
    datasets: { charges: datasets.charges! },
    settings: Object.fromEntries(["priceEscalation", "firstFY", "lastFY", ...TIMING_SETTINGS, ...TIMING_EARLIER].filter((k) => settings[k] !== undefined).map((k) => [k, settings[k]!])),
    nodes: {
      [BUILDING_BLOCKS]: blocks,
      [CHARGE_VOLUMES]: nodes[CHARGE_VOLUMES]!,
      [PERIODS]: nodes[PERIODS]!,
      [PARAMS]: params,
      ...(pastPrices ? { [inputNodeId(PAST_PRICES)]: nodes[inputNodeId(PAST_PRICES)]! } : {}),
    },
  });
  const out = new Map<string, Decimal>();
  for (const r of prices.rows) out.set(JSON.stringify([String(r.FY), String(r.Charge)]), new Decimal(String(r.Revenue)));
  return out;
}
