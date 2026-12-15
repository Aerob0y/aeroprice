/**
 * Capex commissioning timing wash-up (spec CALC-WASH; reference
 * docs/reference/pricing-mechanics.md section 7). Node "washup": for each
 * priced version against its comparison base (the version that was priced,
 * as in `comparison`), the revenue the base would have earned had its major
 * projects been commissioned when this version commissions them, carried to
 * the start of the next pricing period at the WACC.
 *
 *   Main year     = a project's amount-weighted average commissioning year, rounded
 *   Move          = main year in this version - main year in the base
 *   Qualifies     = move of at least washupMinimumMove years either way, base
 *                   amount at least washupThreshold ($000), and no capex value
 *                   (Plan, Group, Stream, ...) listed in washupExcludedGroups
 *   Re-run        = the base's own chain (asset roll, allocation, building
 *                   blocks, prices) with each qualifying project's base capex
 *                   moved by its move: timing only, cost, volumes and opex unchanged
 *   Difference_fy = base revenue_fy - re-run revenue_fy     (positive: over-recovered, refund)
 *   Factor_fy     = (1 + r_fy)^0.5 x prod over later years of the period (1 + r_y)
 *   Carried_fy    = Difference_fy x Factor_fy, due at the start of the next period
 *
 * Attribution "Together" moves every qualifying project at once (Project
 * "All moved projects"); "One at a time" moves each alone, one row set per
 * project, ready for a chart with one bar per project (C14).
 *
 * DRAFT amount wash-up (CALC-WASH-006, docs/plans/washup-options.md): optional setting
 * washupCapexBasis "Timing" (default, as above), "Amount" or "Timing and amount".
 *   Amount change = project total in this version - project total in the base
 *   Qualifies     = the change sets off washupAmountTrigger ("10%" of the base total,
 *                   a $000 figure, or "Full"/"0" for any change), plus the threshold and groups above
 *   Re-run        = the base's rows of each qualifying project scaled by outturn / base total
 *                   (a project dropped from this version scales to nothing); with "Timing and
 *                   amount" a project can be moved and scaled. Timing stays the base's when only
 *                   the amount is washed up.
 */
import type { CalcNode, NodeInputs } from "../../contracts/node.js";
import type { SettingValue } from "../../contracts/state.js";
import type { Table } from "../../contracts/table.js";
import { Decimal } from "../decimal.js";
import { parameterLookup } from "../parameters.js";
import { intSetting, stringSetting } from "../settings.js";
import { choiceSetting, parseTrigger, triggered, type Trigger } from "../washupTerms.js";
import { financialYearOf, fyLabel } from "../time.js";
import { addAssetTotals, ALLOCATION, allocatedId, ASSET_TOTALS, assetTotalsNode } from "./allocation.js";
import { ESCALATORS_DATASET, REVALUATION_ESCALATOR } from "../escalators.js";
import { REVALUATIONS } from "../revaluations.js";
import { DISPOSALS } from "../disposals.js";
import { ASSET_ROLL, INTEREST_RATES, makeAssetRollNode } from "./assetRoll.js";
import { BUILDING_BLOCKS, buildingBlocks } from "./buildingBlocks.js";
import { CHARGE_VOLUMES } from "./chargeVolumes.js";
import { comparisonBases } from "./comparison.js";
import { inputNodeId } from "./inputs.js";
import { PERIODS, TIMING_EARLIER, TIMING_SETTINGS } from "./periods.js";
import { makePricesNode, PAST_PRICES, PRICES } from "./prices.js";

export const WASHUP = "washup";
export const WASHUP_SETTINGS = ["washupThreshold", "washupMinimumMove", "washupExcludedGroups"] as const;
/** Draft amount wash-up settings (CALC-WASH-006); missing means timing only, as before. */
export const WASHUP_AMOUNT_SETTINGS = ["washupCapexBasis", "washupAmountTrigger"] as const;
export const CAPEX_BASES = ["Timing", "Amount", "Timing and amount"] as const;
export type CapexBasis = (typeof CAPEX_BASES)[number];
export const ALL_MOVED = "All moved projects";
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

function numberSetting(settings: Readonly<Record<string, SettingValue>>, key: string): Decimal {
  const v = settings[key];
  if (typeof v !== "number") throw new Error(`Setting ${key} must be a number, got ${String(v)}`);
  return new Decimal(String(v));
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

/** The capex wash-up terms the settings give (CALC-WASH-001, 006). */
export function capexTermsOf(settings: Readonly<Record<string, SettingValue>>): CapexTerms {
  return {
    threshold: numberSetting(settings, "washupThreshold"),
    minimum: intSetting(settings, "washupMinimumMove"),
    excluded: new Set(stringSetting(settings, "washupExcludedGroups").split(";").map((g) => g.trim().toLowerCase()).filter((g) => g !== "")),
    included: null,
    basis: choiceSetting(settings, "washupCapexBasis", CAPEX_BASES),
    trigger: parseTrigger(settings, "washupAmountTrigger", "Full"),
    envelope: null,
  };
}

/** Each project whose main commissioning year differs between the priced base and the outturn version, with whether it qualifies. */
export function projectMoves(capex: Table, priced: string, outturn: string, settings: Readonly<Record<string, SettingValue>>): ProjectMove[] {
  return projectMovesWith(capex, priced, outturn, intSetting(settings, "yearEndMonth"), capexTermsOf(settings));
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

/** The asset totals of a roll-forward of the given assets and capex, for one version's parameters. */
function rolledTotals(inputs: NodeInputs, params: Table, assets: Table, capex: Table): Table {
  const { settings, nodes } = inputs;
  // The interest-rate file, when the model loads one, carries work in progress as in the base (CALC-AST-020).
  const interest = nodes[inputNodeId(INTEREST_RATES)];
  // The escalators file and revaluation escalator, as in the base roll-forward (CALC-ESC-004).
  const escalators = nodes[inputNodeId(ESCALATORS_DATASET)];
  // The revaluation rules, as in the base roll-forward (CALC-REVAL-001).
  const revaluations = inputs.datasets[REVALUATIONS];
  // And the disposals, as in the base roll-forward (CALC-DISP-001).
  const disposals = inputs.datasets[DISPOSALS];
  const roll = makeAssetRollNode(interest !== undefined, escalators !== undefined, revaluations !== undefined, disposals !== undefined).run({
    datasets: { ...(revaluations ? { [REVALUATIONS]: revaluations } : {}), ...(disposals ? { [DISPOSALS]: disposals } : {}) },
    settings: { firstFY: settings.firstFY!, lastFY: settings.lastFY!, yearEndMonth: settings.yearEndMonth!, firstYearDepreciation: settings.firstYearDepreciation ?? "next-year", ...(settings.firstYearDepreciationEarlier !== undefined ? { firstYearDepreciationEarlier: settings.firstYearDepreciationEarlier } : {}), ...(settings[REVALUATION_ESCALATOR] !== undefined ? { [REVALUATION_ESCALATOR]: settings[REVALUATION_ESCALATOR] } : {}) },
    nodes: { [inputNodeId("assets")]: assets, [inputNodeId("asset_classes")]: nodes[inputNodeId("asset_classes")]!, [CAPEX]: capex, [PARAMS]: params, ...(interest ? { [inputNodeId(INTEREST_RATES)]: interest } : {}), ...(escalators ? { [inputNodeId(ESCALATORS_DATASET)]: escalators } : {}) },
  });
  return assetTotalsNode(ASSET_ROLL).run({ datasets: {}, settings: {}, nodes: { [ASSET_ROLL]: roll, [ALLOCATION]: nodes[ALLOCATION]! } });
}

/** The existing assets' totals for a priced version (its capital plan left out), rolled once for all its re-runs. */
export function existingTotals(inputs: NodeInputs, priced: string): Table {
  const { nodes } = inputs;
  const params: Table = { ...nodes[PARAMS]!, rows: nodes[PARAMS]!.rows.filter((r) => String(r.Version) === priced) };
  return rolledTotals(inputs, params, nodes[inputNodeId("assets")]!, { ...nodes[CAPEX]!, rows: [] });
}

/** The base's revenue by FY and charge, re-run with the given projects moved and scaled. */
export function rerun(inputs: NodeInputs, priced: string, edits: ReadonlyMap<string, ProjectEdit>, pastPrices: boolean, existing: Table): Map<string, Decimal> {
  const { datasets, settings, nodes } = inputs;
  // Other revenue is netted off as in the base's building blocks when it is loaded (CALC-BB-002).
  const otherRevenue = nodes[allocatedId("other_revenue")] !== undefined;
  const capex = nodes[CAPEX]!;
  const params: Table = { ...nodes[PARAMS]!, rows: nodes[PARAMS]!.rows.filter((r) => String(r.Version) === priced) };
  const capexRows = capex.rows
    .filter((r) => String(r.Version) === priced)
    .map((r) => {
      const e = edits.get(String(r.Project));
      if (!e) return r;
      const out = { ...r };
      if (e.move !== 0) out["Commissioning date"] = shiftDate(String(r["Commissioning date"]), e.move);
      if (!e.scale.equals(ONE)) out.Amount = new Decimal(String(r.Amount ?? 0)).times(e.scale).toString();
      return out;
    });
  // Only the capital plan is rolled again; the existing assets' totals, which no capex move changes, are added (CALC-WASH-008).
  const totals = addAssetTotals(existing, rolledTotals(inputs, params, { ...nodes[inputNodeId("assets")]!, rows: [] }, { ...capex, rows: capexRows }));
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

/**
 * Carry terms for a priced version's price rows (CALC-WASH-003): each year's factor to the start of the year after
 * its period ends, (1 + WACC)^0.5 x the product of (1 + WACC) over the later years, keyed [period, FY], and the
 * year a period's wash-up is due from. The periods are those the rows are priced on, global or a charge's own.
 */
export function carryTerms(base: Table["rows"], params: ReturnType<typeof parameterLookup>, priced: string) {
  // The years of each pricing period the base is priced on: the global periods and any charge's own (CALC-PRC-008).
  const periods = new Map<string, string[]>();
  for (const r of base) {
    const years = periods.get(String(r.Period)) ?? [];
    if (!years.includes(String(r.FY))) years.push(String(r.FY));
    periods.set(String(r.Period), years);
  }
  for (const years of periods.values()) years.sort();
  // Carry factor of each year to the start of the year after its period ends, by period and year.
  const factor = new Map<string, Decimal>();
  for (const [period, years] of periods) {
    let later = ONE;
    for (const fy of [...years].reverse()) {
      const growth = ONE.plus(params.need(priced, fy, "WACC"));
      factor.set(JSON.stringify([period, fy]), growth.pow(HALF).times(later));
      later = later.times(growth);
    }
  }
  const nextStart = (period: string) => {
    const years = periods.get(period)!;
    return fyLabel(Number(years[years.length - 1]!.slice(2)) + 1);
  };
  return { factor, nextStart };
}

/** The wash-up rows for the given (outturn version, priced base) pairs. */
export function washUp(inputs: NodeInputs, pairs: readonly (readonly [string, string])[], pastPrices: boolean): Table {
  const { nodes, settings } = inputs;
  const params = parameterLookup(nodes[PARAMS]!);
  const rows: Table["rows"] = [];
  for (const [outturn, priced] of pairs) {
    const base = nodes[PRICES]!.rows.filter((r) => String(r.Version) === priced);
    const moves = projectMoves(nodes[CAPEX]!, priced, outturn, settings).filter((m) => m.status === "Washed up");
    const { factor, nextStart } = carryTerms(base, params, priced);
    const sets: { attribution: string; project: string; move: ProjectMove | null; revenue: Map<string, Decimal> | null }[] = [];
    const existing = moves.length ? existingTotals(inputs, priced) : null;
    const together = existing ? rerun(inputs, priced, new Map(moves.map((m) => [m.project, editOf(m)])), pastPrices, existing) : null;
    sets.push({ attribution: "Together", project: ALL_MOVED, move: null, revenue: together });
    for (const m of moves) {
      sets.push({ attribution: "One at a time", project: m.project, move: m, revenue: moves.length === 1 ? together : rerun(inputs, priced, new Map([[m.project, editOf(m)]]), pastPrices, existing!) });
    }
    for (const set of sets) {
      for (const r of base) {
        const fy = String(r.FY);
        const pricedRevenue = new Decimal(String(r.Revenue));
        const washed = set.revenue ? set.revenue.get(JSON.stringify([fy, String(r.Charge)])) ?? ZERO : pricedRevenue;
        const difference = pricedRevenue.minus(washed);
        const f = factor.get(JSON.stringify([String(r.Period), fy]))!;
        const carried = difference.times(f);
        rows.push({
          Version: outturn,
          "Base version": priced,
          Period: String(r.Period),
          Attribution: set.attribution,
          Project: set.project,
          FY: fy,
          Charge: String(r.Charge),
          "End point": r.Recovers ?? null,
          "Priced year": set.move ? fyLabel(set.move.pricedYear) : null,
          "Outturn year": set.move ? fyLabel(set.move.outturnYear) : null,
          Move: set.move ? set.move.move : null,
          Washed: set.move ? set.move.washed : null,
          "Priced amount": set.move ? set.move.amount.toString() : null,
          "Outturn amount": set.move ? set.move.outturnAmount.toString() : null,
          "Priced revenue": pricedRevenue.toString(),
          "Washed-up revenue": washed.toString(),
          Difference: difference.toString(),
          "Carry factor": f.toString(),
          "Carried to next period": carried.toString(),
          "Due from": nextStart(String(r.Period)),
          Direction: carried.isZero() ? "None" : carried.isPositive() ? "Refund" : "Recover",
        });
      }
    }
  }
  const money = (name: string) => ({ name, role: "fact" as const, type: "decimal" as const, unit: "$000" });
  return {
    name: WASHUP,
    columns: [
      { name: "Version", role: "dimension", type: "string" },
      { name: "Base version", role: "attribute", type: "string" },
      { name: "Period", role: "dimension", type: "string" },
      { name: "Attribution", role: "dimension", type: "string" },
      { name: "Project", role: "dimension", type: "string" },
      { name: "FY", role: "dimension", type: "string" },
      { name: "Charge", role: "dimension", type: "string" },
      { name: "End point", role: "attribute", type: "string" },
      { name: "Priced year", role: "attribute", type: "string" },
      { name: "Outturn year", role: "attribute", type: "string" },
      { name: "Move", role: "fact", type: "integer", unit: "years" },
      { name: "Washed", role: "attribute", type: "string" },
      { ...money("Priced amount"), aggregation: { kind: "none" as const } },
      { ...money("Outturn amount"), aggregation: { kind: "none" as const } },
      money("Priced revenue"),
      money("Washed-up revenue"),
      money("Difference"),
      { name: "Carry factor", role: "fact", type: "decimal", unit: "factor" },
      money("Carried to next period"),
      { name: "Due from", role: "attribute", type: "string" },
      { name: "Direction", role: "attribute", type: "string" },
    ],
    rows,
  };
}

/** The wash-up node: every priced version against its comparison base. With `pastPrices` the re-runs keep the base's locked years. */
export function makeWashupNode(pastPrices: boolean, otherRevenue = false, interestRates = false, escalators = false, revaluations = false, disposals = false): CalcNode {
  return {
    id: WASHUP,
    version: 11,
    reads: {
      datasets: ["charges", "versions", ...(revaluations ? [REVALUATIONS] : []), ...(disposals ? [DISPOSALS] : [])],
      settings: ["firstFY", "lastFY", "priceEscalation", "firstYearDepreciation", ...TIMING_SETTINGS, ...WASHUP_SETTINGS],
      optionalSettings: [...TIMING_EARLIER, "firstYearDepreciationEarlier", ...WASHUP_AMOUNT_SETTINGS, REVALUATION_ESCALATOR],
      nodes: [
        inputNodeId("assets"),
        inputNodeId("asset_classes"),
        CAPEX,
        PARAMS,
        ALLOCATION,
        allocatedId("opex"),
        "timegrid",
        CHARGE_VOLUMES,
        PERIODS,
        PRICES,
        ...(pastPrices ? [inputNodeId(PAST_PRICES)] : []),
        ...(otherRevenue ? [allocatedId("other_revenue")] : []),
        ...(interestRates ? [inputNodeId(INTEREST_RATES)] : []),
        ...(escalators ? [inputNodeId(ESCALATORS_DATASET)] : []),
      ],
    },
    run(inputs) {
      const priced = [...new Set(inputs.nodes[PRICES]!.rows.map((r) => String(r.Version)))];
      return washUp(inputs, comparisonBases(inputs.datasets.versions!, priced), pastPrices);
    },
  };
}
