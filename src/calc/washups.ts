/**
 * Wash-up terms (spec CALC-WASHUPS). An optional `washups` input file lists the wash-ups a model runs, one row each,
 * so the options in docs/plans/washup-options.md can be set side by side and compared:
 *
 *   Wash-up        its name (each row its own)
 *   Applies to     the versions or pricings it is run for, separated by ";"; blank for every priced version
 *   Input          Volumes (each charge's own basis), Passengers (the charges whose basis is Passengers), Capex timing,
 *                  Capex amount, or Capex timing and amount
 *   Charges        volumes only: the charges covered, each named by charge, end point (Recovers) or basis; blank for all
 *   Capex groups   capex only: only projects carrying one of these capex values (Plan, Group, Stream, ...); blank for all
 *   Leave out      capex only: projects carrying one of these capex values are left out
 *   Compare by     capex amount only: Project (the default: each project's total on its own), Whole plan, or a capex
 *                  column such as Group, whose values are envelopes: swaps between projects in one envelope net out
 *   Test           volumes only: Each year (the default: each year and charge on its own) or Period total (each
 *                  charge's volume summed over the pricing period)
 *   Trigger        Full (any difference, the default), a percentage such as 5% of the priced value, or a number (units
 *                  of the charge's basis for volumes, $000 for a capex amount)
 *   Minimum move   capex timing only: the smallest move in a project's main commissioning year, in years (default 1)
 *   Smallest       capex only: the smallest project (or envelope) washed up, priced total in $000 (default 0)
 *   Washed up      Whole difference (the default) or Beyond trigger (only the part outside the trigger's band; volumes)
 *   Share          the share of the difference washed up, such as 50%; blank for 100%
 *   Share when below  the share when the outturn is below what was priced (a recovery); blank: Share (CALC-WASHUPS-008)
 *   Direction      Both (the default), Refunds only or Recoveries only
 *   De minimis     $000: a period's wash-up is paid only when its total (carried to the next period) is larger
 *   Cap            $000: a period's wash-up total is limited to this either way
 *   Paid           Start of next period (the default, one amount), Over next period (equal yearly amounts over the
 *                  next period, worth the same at its start) or Each year (each year's amount the year after)
 *   Rate           what carries an amount in time: blank or WACC for the version's WACC, or a rate such as 3%
 *
 * Names are matched without regard to case. A value the column does not take is an error naming the row.
 */
import type { Table } from "../contracts/table.js";
import { Decimal } from "./decimal.js";
import { parseTrigger, type Trigger } from "./washupTerms.js";

export const WASHUPS = "washups";
/** "Airline agreements": the revenue given up to prices agreed below the published price (CALC-AGREE-003). */
export const WASHUP_INPUTS = ["Volumes", "Passengers", "Capex timing", "Capex amount", "Capex timing and amount", "Airline agreements"] as const;
export type WashupInput = (typeof WASHUP_INPUTS)[number];
export const WASHUP_TESTS = ["Each year", "Period total"] as const;
export const WASHUP_PORTIONS = ["Whole difference", "Beyond trigger"] as const;
export const WASHUP_DIRECTIONS = ["Both", "Refunds only", "Recoveries only"] as const;
export const WASHUP_PAID = ["Start of next period", "Over next period", "Each year"] as const;
export type WashupPaid = (typeof WASHUP_PAID)[number];

export interface WashupRule {
  name: string;
  /** The versions it is run for; null for every priced version. */
  appliesTo: string[] | null;
  input: WashupInput;
  /** Volumes: charges, end points or bases covered (lower case); null for all. */
  charges: string[] | null;
  /** Capex: capex values a project must carry one of (lower case); null for all. */
  capexGroups: string[] | null;
  /** Capex: capex values whose projects are left out (lower case). */
  leaveOut: string[];
  /** Capex amount: null by project, "All" for the whole plan, else a capex column. */
  envelope: string | null;
  test: (typeof WASHUP_TESTS)[number];
  trigger: Trigger;
  minimumMove: number;
  smallest: Decimal;
  portion: (typeof WASHUP_PORTIONS)[number];
  share: Decimal;
  /** The share for a recovery (the outturn below what was priced); null: the same as `share` (CALC-WASHUPS-008). */
  shareDown: Decimal | null;
  direction: (typeof WASHUP_DIRECTIONS)[number];
  deMinimis: Decimal | null;
  cap: Decimal | null;
  paid: WashupPaid;
  /** null: the version's WACC. */
  rate: Decimal | null;
}

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const list = (v: unknown) => text(v).split(";").map((s) => s.trim()).filter((s) => s !== "");

function choice<T extends string>(raw: unknown, options: readonly T[], where: string, column: string): T {
  const t = text(raw);
  if (t === "") return options[0]!;
  const hit = options.find((o) => o.toLowerCase() === t.toLowerCase());
  if (!hit) throw new Error(`${where}: ${column} ${t} is not one of ${options.join(", ")}`);
  return hit;
}

/** A share or rate: "50%" or "0.5". */
function fraction(raw: unknown, where: string, column: string): Decimal | null {
  const t = text(raw);
  if (t === "") return null;
  const pct = /^(-?\d+(?:\.\d+)?)\s*%$/.exec(t);
  if (pct) return new Decimal(pct[1]!).dividedBy(100);
  if (/^-?\d+(?:\.\d+)?$/.test(t)) return new Decimal(t);
  throw new Error(`${where}: ${column} ${t} is not a percentage such as 50% or a fraction such as 0.5`);
}

function amount(raw: unknown, where: string, column: string): Decimal | null {
  const t = text(raw).replace(/,/g, "");
  if (t === "") return null;
  if (!/^\d+(?:\.\d+)?$/.test(t)) throw new Error(`${where}: ${column} ${t} is not an amount in $000 such as 500`);
  return new Decimal(t);
}

/** Whether a rule washes up volumes (as against capex). */
export const isVolume = (r: WashupRule) => r.input === "Volumes" || r.input === "Passengers";

/** The rules of a `washups` table, in file order (CALC-WASHUPS-001). */
export function washupRules(table: Table | undefined): WashupRule[] {
  const names = new Set<string>();
  return (table?.rows ?? []).map((r, i) => {
    const where = `washups row ${i + 2}`;
    const name = text(r["Wash-up"]);
    if (name === "") throw new Error(`${where}: give the wash-up a name in Wash-up`);
    if (names.has(name.toLowerCase())) throw new Error(`${where}: there is already a wash-up named ${name}`);
    names.add(name.toLowerCase());
    if (text(r.Input) === "") throw new Error(`${where}: give the Input it washes up (${WASHUP_INPUTS.join(", ")})`);
    const input = choice(r.Input, WASHUP_INPUTS, where, "Input");
    const compare = text(r["Compare by"]);
    const envelope = compare === "" || /^project$/i.test(compare) ? null : /^(whole plan|all)$/i.test(compare) ? "All" : compare;
    let trigger: Trigger;
    try {
      trigger = parseTrigger({ t: text(r.Trigger) }, "t", "Full");
    } catch {
      throw new Error(`${where}: Trigger ${text(r.Trigger)} is not Full, a percentage such as 5% or a number such as 50000`);
    }
    if (trigger.kind === "off") trigger = { kind: "absolute", value: new Decimal(0) };
    const move = text(r["Minimum move"]);
    if (move !== "" && !/^\d+$/.test(move)) throw new Error(`${where}: Minimum move ${move} is not a whole number of years`);
    const share = fraction(r.Share, where, "Share") ?? new Decimal(1);
    if (share.lt(0) || share.gt(1)) throw new Error(`${where}: Share ${text(r.Share)} must be between 0% and 100%`);
    const shareDown = fraction(r["Share when below"], where, "Share when below");
    if (shareDown && (shareDown.lt(0) || shareDown.gt(1))) throw new Error(`${where}: Share when below ${text(r["Share when below"])} must be between 0% and 100%`);
    const appliesTo = list(r["Applies to"]);
    const charges = list(r.Charges).map((c) => c.toLowerCase());
    const groups = list(r["Capex groups"]).map((c) => c.toLowerCase());
    return {
      name,
      appliesTo: appliesTo.length ? appliesTo : null,
      input,
      charges: input === "Passengers" ? ["passengers"] : charges.length ? charges : null,
      capexGroups: groups.length ? groups : null,
      leaveOut: list(r["Leave out"]).map((c) => c.toLowerCase()),
      envelope,
      test: choice(r.Test, WASHUP_TESTS, where, "Test"),
      trigger,
      minimumMove: move === "" ? 1 : Number(move),
      smallest: amount(r.Smallest, where, "Smallest") ?? new Decimal(0),
      portion: choice(r["Washed up"], WASHUP_PORTIONS, where, "Washed up"),
      share,
      shareDown,
      direction: choice(r.Direction, WASHUP_DIRECTIONS, where, "Direction"),
      deMinimis: amount(r["De minimis"], where, "De minimis"),
      cap: amount(r.Cap, where, "Cap"),
      paid: choice(r.Paid, WASHUP_PAID, where, "Paid"),
      rate: /^wacc$/i.test(text(r.Rate)) ? null : fraction(r.Rate, where, "Rate"),
    };
  });
}

/** Whether a rule is run for a version. */
export const appliesTo = (rule: WashupRule, version: string) => rule.appliesTo === null || rule.appliesTo.some((v) => v.toLowerCase() === version.toLowerCase());

/** The columns of a `washups` file, in the order the templates and the upgrade write them. */
export const WASHUP_COLUMNS = ["Wash-up", "Applies to", "Input", "Charges", "Capex groups", "Leave out", "Compare by", "Test", "Trigger", "Minimum move", "Smallest", "Washed up", "Share", "Share when below", "Direction", "De minimis", "Cap", "Paid", "Rate", "Note"] as const;

/** The settings older models used for wash-ups before the `washups` file was the one route (CALC-WASHUPS-007). */
export const LEGACY_WASHUP_SETTINGS = ["washupThreshold", "washupMinimumMove", "washupExcludedGroups", "washupCapexBasis", "washupAmountTrigger", "volumeWashupTrigger", "volumeWashupShare", "volumeWashupDirection"] as const;

/**
 * The `washups` rows that do what an older model's wash-up settings did (CALC-WASHUPS-007), in WASHUP_COLUMNS order:
 * a capex wash-up when any capex setting is there (timing, amount or both, by project, its threshold, minimum move,
 * left-out groups and amount trigger), and a volume wash-up when `volumeWashupTrigger` is set (each year and charge,
 * its share and direction: a higher volume is a refund). Both carried to the start of the next period at the WACC.
 * Empty when the settings name no wash-up.
 */
export function legacyWashupRows(settings: Readonly<Record<string, unknown>>): string[][] {
  const get = (k: string) => text(settings[k]);
  const rows: string[][] = [];
  const row = (cells: Partial<Record<(typeof WASHUP_COLUMNS)[number], string>>) => WASHUP_COLUMNS.map((c) => cells[c] ?? "");
  if (["washupThreshold", "washupMinimumMove", "washupExcludedGroups", "washupCapexBasis", "washupAmountTrigger"].some((k) => get(k) !== "")) {
    const basis = get("washupCapexBasis") || "Timing";
    const input = basis === "Amount" ? "Capex amount" : basis === "Timing and amount" ? "Capex timing and amount" : "Capex timing";
    rows.push(row({
      "Wash-up": "Capex",
      Input: input,
      "Leave out": get("washupExcludedGroups"),
      "Compare by": input === "Capex timing" ? "" : "Project",
      Trigger: input === "Capex timing" ? "" : get("washupAmountTrigger") || "Full",
      "Minimum move": input === "Capex amount" ? "" : get("washupMinimumMove"),
      Smallest: get("washupThreshold"),
      Direction: "Both",
      Paid: "Start of next period",
      Note: "From the model's earlier wash-up settings",
    }));
  }
  if (get("volumeWashupTrigger") !== "") {
    const direction = get("volumeWashupDirection");
    rows.push(row({
      "Wash-up": "Volumes",
      Input: "Volumes",
      Test: "Each year",
      Trigger: get("volumeWashupTrigger"),
      "Washed up": get("volumeWashupShare") || "Whole difference",
      Direction: direction === "Higher only" ? "Refunds only" : direction === "Lower only" ? "Recoveries only" : "Both",
      Paid: "Start of next period",
      Note: "From the model's earlier volume wash-up settings",
    }));
  }
  return rows;
}
