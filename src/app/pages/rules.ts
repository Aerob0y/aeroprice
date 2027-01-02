/**
 * The Rules page's working-out (UI-PG-RULE-001 to 019): the price path's answers and what the scenario has now, the return
 * in each pricing period, and the wash-ups in words: what each rule covers, what was planned, what is now expected and
 * which way the money goes; then each rule's settings as plain answers and the edits to the `washups` input they make.
 * Money that could be checked is added exactly.
 */
import { Decimal } from "../../calc/decimal.js";
import { comparisonBases } from "../../calc/nodes/comparison.js";
import { parameterLookup } from "../../calc/parameters.js";
import { financialYearOf } from "../../calc/time.js";
import { appliesTo, isVolume, WASHUP_COLUMNS, washupRules, WASHUPS, type WashupRule } from "../../calc/washups.js";
import type { Table } from "../../contracts/table.js";
import { washupLines } from "../../graphing/washupViews.js";
import { washupsMarking, type Edit } from "../../state/app.js";
import { TILT_STEADY, washupEffect, type TiltSteady } from "../next.js";
import { pricedYears } from "../tryIt.js";
import { dollars } from "./figure.js";
import { pricedPeriods, priceStep, tidyTrial, type PricePath, type Trial } from "./trial.js";

export { ownPath } from "./trial.js";

type Results = Readonly<Record<string, Table | undefined>>;
type Periods = readonly { period: string; years: readonly string[] }[];
const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

// ---- How the price moves over time

export type PathId = "own" | PricePath["kind"];
export const PATH_NAMES: Readonly<Record<PricePath["kind"], string>> = { none: "Follow costs each period", overall: "Smooth over all periods", asset: "Smooth asset by asset" };
export const LEVEL_NAMES: Readonly<Record<TiltSteady, string>> = { "Real price": "Real price (after inflation)", Price: "Dollar price", Revenue: "Revenue" };
export const LEVELS = TILT_STEADY;

/** UI-PG-RULE-001: the answers, the scenario's own way first; none is offered twice. */
export function pathChoices(own: PricePath | null, scenario: string): { id: PathId; name: string; now: boolean }[] {
  const kinds = (Object.keys(PATH_NAMES) as PricePath["kind"][]).map((id) => ({ id, name: PATH_NAMES[id], now: own?.kind === id }));
  return own ? [...kinds].sort((a, b) => Number(b.now) - Number(a.now)) : [{ id: "own" as const, name: `As ${scenario} has it`, now: true }, ...kinds];
}

/** The answer pressed, and what it keeps level where it is a smooth one. */
export const pathNow = (trial: Trial, own: PricePath | null): { id: PathId; steady: TiltSteady | null } => { const p = trial.path ?? own; return { id: p?.kind ?? "own", steady: p && p.kind !== "none" ? p.steady : null }; };

/** UI-PG-RULE-002: the trial with an answer picked, or with something else kept level; the scenario's own way leaves no change. */
export function withPath(trial: Trial, own: PricePath | null, id: PathId, steady?: TiltSteady): Trial {
  if (id === "own") return { ...trial, path: null };
  const level = steady ?? (own?.kind === id && own.kind !== "none" ? own.steady : pathNow(trial, own).steady) ?? "Real price";
  return tidyTrial({ ...trial, path: id === "none" ? { kind: "none" } : { kind: id, steady: level } }, own);
}

/** A scenario's average price in each year; null where it has none. */
export function pricesOver(average: Table | null | undefined, version: string, years: readonly string[]): (number | null)[] {
  const of = new Map(pricedYears(average ?? undefined, version).map((p) => [`FY${p.fy}`, p.price]));
  return years.map((y) => of.get(y) ?? null);
}

// ---- The return

const percent = (v: Decimal, places: number) => `${v.times(100).toFixed(places)}%`;
export interface ReturnTile { period: string; years: string; now: string; tried: string | null }
/** UI-PG-RULE-003: the return in each pricing period (both ends where it moves within one), and what the trial makes it. */
export function returnTiles(parameters: Table | undefined, version: string, periods: Periods, change: number): ReturnTile[] {
  if (!parameters) return [];
  const find = parameterLookup(parameters);
  return periods.flatMap((p) => {
    const rates = p.years.map((y) => find.get(version, y, "WACC")).filter((r) => r !== undefined);
    if (!rates.length) return [];
    const ends = [Decimal.min(...rates), Decimal.max(...rates)], by = new Decimal(String(change)).div(100);
    const say = (add: Decimal) => [...new Set(ends.map((r) => percent(r.plus(add), 2)))].join(" to ");
    return [{ period: p.period, years: spanWords(p.years), now: say(new Decimal(0)), tried: change ? say(by) : null }];
  });
}
export const spanWords = (years: readonly string[]): string => (years.length > 1 ? `${years[0]} to ${years[years.length - 1]}` : years[0] ?? "");

// ---- Wash-ups

/** $000 as money: "$1.2m", or "$40k" where a tenth of a million would show as nothing. */
export function thousandsWords(v: number): string {
  const size = Math.abs(v);
  return size >= 50 ? `$${(size / 1000).toFixed(1)}m` : `$${Math.round(size)}k`;
}
/** UI-PG-RULE-006: an amount with the way it goes: above zero it is owed to airlines. */
export const settledWords = (v: number): string => (Math.abs(v) < 0.5 ? "Nothing to settle" : `${thousandsWords(v)} ${v > 0 ? "back to airlines" : "owed to the airport"}`);

const listed = (names: readonly string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0] ?? "");
const plain = (v: Decimal) => v.toNumber().toLocaleString("en-NZ");
const partWords = (share: Decimal) => (share.eq(1) ? "all" : share.eq("0.5") ? "half" : percent(share, share.times(100).isInteger() ? 0 : 1));

/** UI-PG-RULE-005 (`people`: every charge it covers is charged by the passenger): a rule as one sentence: what it covers, how big a difference counts, how much is shared, which way and how it is paid back. */
export function ruleWords(rule: WashupRule, row: Table["rows"][number] = {}, people = false): string {
  const given = (column: string) => listed(text(row[column]).split(";").map((s) => s.trim()).filter(Boolean)), volume = isVolume(rule), t = rule.trigger;
  const size = t.kind === "percent" ? percent(t.value, t.value.times(100).isInteger() ? 0 : 1) : t.kind === "absolute" && !t.value.isZero() ? (volume ? plain(t.value) : thousandsWords(t.value.toNumber())) : null;
  const scope = [given("Capex groups") && `in ${given("Capex groups")}`, given("Leave out") && `leaving out ${given("Leave out")}`].filter(Boolean).join(", ");
  const covers = rule.input === "Passengers" ? "Passengers" : rule.input === "Volumes" ? (given("Charges") ? `${people ? "Passengers" : "Everything"} paying ${given("Charges")}` : "Passengers and everything else charged for")
    : rule.input === "Airline agreements" ? "Prices agreed with airlines below the published price" : { "Capex timing": "When projects open", "Capex amount": "What projects cost", "Capex timing and amount": "When projects open and what they cost" }[rule.input] + (scope ? `, ${scope}` : "");
  const counts: string[] = [];
  if (volume) {
    const over = rule.test === "Each year" ? " in any year" : "";
    counts.push(size === null ? `any difference${over}` : rule.portion === "Beyond trigger" ? `only the part more than ${size} either side of the plan${over}` : `the whole difference once it is more than ${size} either side of the plan${over}`);
  } else if (rule.input === "Airline agreements") counts.push("the whole difference");
  else {
    const total = rule.envelope === null ? "a cost" : rule.envelope === "All" ? "a total cost" : `a total cost for each ${rule.envelope.toLowerCase()}`;
    const move = `a move of ${rule.minimumMove === 1 ? "a year" : `${rule.minimumMove} years`} or more`, cost = size === null ? `any change in ${rule.envelope === null ? "cost" : total.slice(2)}` : `${total} more than ${size} from the plan`;
    counts.push(rule.input === "Capex timing" ? move : rule.input === "Capex amount" ? cost : `${move}, or ${cost}`);
    if (!rule.smallest.isZero()) counts.push(`for ${rule.envelope === null ? "projects" : "totals"} of ${thousandsWords(rule.smallest.toNumber())} or more`);
  }
  const share = rule.shareDown && !rule.shareDown.eq(rule.share) ? `${partWords(rule.share)} of what airlines are owed and ${partWords(rule.shareDown)} of what the airport is owed` : `${partWords(rule.share)} of it`;
  const way = rule.direction === "Refunds only" ? "only when airlines are owed" : rule.direction === "Recoveries only" ? "only when the airport is owed" : "";
  const limits = [rule.deMinimis && !rule.deMinimis.isZero() ? `nothing up to ${thousandsWords(rule.deMinimis.toNumber())} a period` : "", rule.cap ? `at most ${thousandsWords(rule.cap.toNumber())} a period` : ""];
  const paid = { "Start of next period": "paid back at the start of the next period", "Over next period": "paid back over the next period", "Each year": "paid back the year after" }[rule.paid];
  return `${covers}: ${[...counts, share, way, ...limits, paid, rule.rate ? `with interest at ${percent(rule.rate, rule.rate.times(100).isInteger() ? 0 : 2)}` : ""].filter(Boolean).join(", ")}.`;
}

/** What was planned and what is now expected, in one unit: millions of passengers, $ million, or another number charged for. */
export interface Measure { unit: "passengers" | "money" | string; planned: number; now: number }
export interface SettledPeriod {
  period: string;
  years: string;
  measures: Measure[];
  /** $000 in the year it first falls due, above zero owed to airlines. */
  settled: number;
  /** When it is paid; null where nothing is. */
  due: string | null;
  /** Why a difference settles nothing, or only so much. */
  why: string | null;
}
export interface SettledRule { name: string; words: string; kind: "volume" | "projects" | "agreements"; periods: SettledPeriod[] }
export type Washups =
  | { kind: "none"; base: string | null }
  | { kind: "unmeasured" }
  | { kind: "rules"; base: string; rules: SettledRule[] }
  | { kind: "wrong"; message: string };

/** The covered projects' costs by the end of each period, by the year each opens: the base's and the scenario's, $000. */
function projectsBuilt(rule: WashupRule, capex: Table | undefined, base: string, version: string, yearEnd: number, periods: Periods): Measure[] {
  const skip = new Set(["Version", "FY", "Project", "Amount", "Commissioning date"]);
  const columns = (capex?.columns ?? []).map((c) => c.name).filter((c) => !skip.has(c));
  const plan = (of: string) => {
    const words = new Map<string, Set<string>>(), rows = (capex?.rows ?? []).filter((r) => text(r.Version) === of);
    for (const r of rows) { const w = words.get(text(r.Project)) ?? new Set<string>(); for (const c of columns) w.add(text(r[c]).toLowerCase()); words.set(text(r.Project), w); }
    return rows.filter((r) => { const w = words.get(text(r.Project))!; return !rule.leaveOut.some((g) => w.has(g)) && (rule.capexGroups === null || rule.capexGroups.some((g) => w.has(g))); });
  };
  const unit = (r: Table["rows"][number]) => (rule.envelope === null ? text(r.Project) : rule.envelope === "All" ? "" : text(r[rule.envelope]));
  const before = plan(base), sizes = new Map<string, Decimal>();
  for (const r of before) sizes.set(unit(r), (sizes.get(unit(r)) ?? new Decimal(0)).plus(text(r.Amount) || 0));
  const counted = (r: Table["rows"][number]) => { const s = sizes.get(unit(r)); return !!s && !s.lt(rule.smallest); };
  const by = (rows: Table["rows"], last: number) => rows.filter((r) => counted(r) && text(r["Commissioning date"]) && financialYearOf(text(r["Commissioning date"]), yearEnd) <= last).reduce((a, r) => a + Number(r.Amount ?? 0), 0);
  const after = plan(version);
  return periods.map((p) => { const last = Number(p.years[p.years.length - 1]!.slice(2)); return { unit: "money", planned: by(before, last) / 1000, now: by(after, last) / 1000 }; });
}

/** Each kind of number charged for, counted once: charges with the same numbers in every year are the same passengers. */
function volumesOf(rows: readonly Table["rows"][number][], basis: ReadonlyMap<string, string>): Measure[] {
  const charges = new Map<string, Table["rows"][number][]>();
  for (const r of rows) charges.set(text(r.Charge), [...(charges.get(text(r.Charge)) ?? []), r]);
  const seen = new Set<string>(), out = new Map<string, Measure>();
  for (const [charge, list] of charges) {
    const unit = basis.get(charge) || "Units", pax = unit === "Passengers", key = JSON.stringify([unit, list.map((r) => [r.FY, text(r.Priced), text(r.Outturn)])]);
    if (seen.has(key)) continue;
    seen.add(key);
    const m = out.get(unit) ?? { unit: pax ? "passengers" : unit.toLowerCase(), planned: 0, now: 0 }, scale = pax ? 1e6 : 1;
    for (const r of list) { m.planned += Number(r.Priced) / scale; m.now += Number(r.Outturn) / scale; }
    out.set(unit, m);
  }
  return [...out.values()];
}

/** The scenario another is washed up against: the priced one its row in the versions list names (CALC-CMP-001); null for none. */
export function planOf(average: Table | undefined, versions: Table | undefined, version: string): string | null {
  const priced = [...new Set((average?.rows ?? []).map((r) => text(r.Version)))];
  return versions ? comparisonBases(versions, priced).find(([v]) => v === version)?.[1] ?? null : null;
}

/** UI-PG-RULE-004: what is compared, around the two scenarios' names: prices that were set, or that would be. */
export function planWords(versions: Table | undefined, base: string, version: string): [string, string, string] {
  const status = (of: string) => text(versions?.rows.find((r) => text(r.Version) === of)?.Status);
  return !["", "Set"].includes(status(base)) && status(version) !== "Outturn" ? ["If prices were set on ", ", and ", " is what happens:"] : ["Prices were set on ", ". ", status(version) === "Outturn" ? " is what happened." : " is what is now expected."];
}

/**
 * UI-PG-RULE-004 to 007: each rule that applies to the scenario with what it settles in each pricing period. An amount paid
 * at once or spread over the next period is what it is worth when it first falls due; one paid each year is the sum of
 * those payments.
 */
export function washupsOf(results: Results, washups: Table | undefined, version: string, yearEnd: number, versions?: Table): Washups {
  const plan = planOf(results.average_price, versions, version);
  if (!washups?.rows.length) return { kind: "none", base: plan };
  let rules: WashupRule[];
  try { rules = washupRules(washups); } catch (e) { return { kind: "wrong", message: e instanceof Error ? e.message : String(e) }; }
  const lines = washupLines(results as Record<string, Table>, version), base = lines[0]?.base ?? plan;
  if (!base) return { kind: "unmeasured" };
  const basis = new Map((results.prices?.rows ?? []).map((r) => [text(r.Charge), text(r.Basis)])), periods = pricedPeriods(results.average_price, base);
  const mine = (table: Table | undefined, rule: string, period?: string) => (table?.rows ?? []).filter((r) => text(r.Version) === version && text(r["Wash-up"]) === rule && (period === undefined || text(r.Period) === period));
  return { kind: "rules", base, rules: rules.flatMap((rule, i): SettledRule[] => {
    if (!appliesTo(rule, version)) return [];
    const kind = isVolume(rule) ? "volume" : rule.input === "Airline agreements" ? "agreements" : "projects";
    const built = kind === "projects" ? projectsBuilt(rule, results["input:capex"], base, version, yearEnd, periods) : [];
    return [{ name: rule.name, kind, words: ruleWords(rule, washups.rows[i], mine(results.washups, rule.name).every((r) => basis.get(text(r.Charge)) === "Passengers")), periods: periods.map((p, k): SettledPeriod => {
      const rows = mine(results.washups, rule.name, p.period), sum = (col: string) => rows.reduce((a, r) => a.plus(text(r[col]) || 0), new Decimal(0));
      const paid = new Map<string, Decimal>();
      for (const r of mine(results.washup_payments, rule.name, p.period)) paid.set(text(r.FY), (paid.get(text(r.FY)) ?? new Decimal(0)).plus(text(r.Payment) || 0));
      const years = [...paid].filter(([, v]) => v.abs().gte("0.5")).map(([fy]) => fy).sort();
      const settled = (rule.paid === "Each year" ? [...paid.values()].reduce((a, v) => a.plus(v), new Decimal(0)) : lines.filter((l) => l.washup === rule.name && l.period === p.period).reduce((a, l) => a.plus(l.carried.toString()), new Decimal(0))).toNumber();
      const some = Math.abs(settled) >= 0.5;
      const measures = kind === "volume" ? volumesOf(rows, basis) : kind === "projects" ? [built[k]!] : [{ unit: "money", planned: sum("Priced").toNumber() / 1000, now: sum("Outturn").toNumber() / 1000 }];
      const limit = text(rows.find((r) => !["", "None"].includes(text(r.Limit)))?.Limit), differ = measures.some((m) => m.planned.toFixed(2) !== m.now.toFixed(2));
      const size = rule.trigger.kind === "percent" ? percent(rule.trigger.value, rule.trigger.value.times(100).isInteger() ? 0 : 1) : null;
      const why = limit === "Capped" ? `Held to the ${thousandsWords(rule.cap!.toNumber())} limit`
        : some || !differ ? null : limit === "Below de minimis" ? `Not over ${thousandsWords(rule.deMinimis!.toNumber())}`
        : rule.direction !== "Both" && rows.some((r) => text(r.Triggered) === "Yes" || Number(r.Difference)) ? (rule.direction === "Refunds only" ? "The airport bears it" : "Airlines keep it")
        : size && kind === "volume" && !rows.some((r) => text(r.Triggered) === "Yes") ? `Within ${size} of the plan` : null;
      const each = years.length ? thousandsWords(paid.get(years[0]!)!.toNumber()) : "";
      const due = !some || !years.length ? null : rule.paid === "Start of next period" ? `At the start of ${years[0]}` : rule.paid === "Over next period" ? `${spanWords(years)}, ${each}${years.length > 1 ? " a year" : ""} with interest` : years.length > 1 ? `Each year, ${spanWords(years)}` : `In ${years[0]}`;
      return { period: p.period, years: spanWords(p.years), measures, settled: some ? settled : 0, due, why };
    }) }];
  }) };
}

export interface WashupPrice { period: string; years: string; change: number; without: number; with: number }
/**
 * UI-PG-RULE-008: what every rule's payments together do to each pricing period's average price per passenger, in the years
 * they are made, and whether the scenario's price already holds them.
 */
export function washupPrices(results: Results, version: string, periods: Periods): { inPrice: boolean; rows: WashupPrice[] } {
  const { byYear, inPrice } = washupEffect(results, version), priced = pricedYears(results.average_price, version);
  return { inPrice, rows: periods.flatMap((p) => {
    const mine = priced.filter((y) => p.years.includes(`FY${y.fy}`)), pax = mine.reduce((a, y) => a + y.passengers, 0);
    if (!pax) return [];
    const mean = (of: (y: (typeof mine)[number]) => number) => mine.reduce((a, y) => a + of(y) * y.passengers, 0) / pax;
    const price = mean((y) => y.price), change = mean((y) => byYear.get(`FY${y.fy}`) ?? 0), without = inPrice ? price - change : price, after = without + change;
    return [{ period: p.period, years: spanWords(p.years), without, with: after, change: priceStep(without, after) }];
  }) };
}

// ---- What is settled in all, and what it does to the price

/** What paying one period's settlement does to the price per passenger of a period it is paid in. */
export interface PriceMove { period: string; change: number }
export interface SettledSum { period: string; years: string; settled: number; moves: PriceMove[]; /** Some of it falls due after the last year with a price. */ past: boolean }
/**
 * UI-PG-RULE-008: every rule's settlement of each pricing period added up, and what its payments do to the average price
 * per passenger of each period they are made in. Over the settled periods the moves add to `washupPrices`.
 */
export function settledSums(results: Results, rules: readonly SettledRule[], version: string, periods: Periods): SettledSum[] {
  const onPassengers = new Set((results.prices?.rows ?? []).filter((r) => text(r.Basis) === "Passengers").map((r) => text(r.Charge))), priced = pricedYears(results.average_price, version), names = new Set(rules.map((r) => r.name));
  const payments = (results.washup_payments?.rows ?? []).filter((r) => text(r.Version) === version && names.has(text(r["Wash-up"])) && Number(r.Payment));
  return [...new Map(rules.flatMap((r) => r.periods.map((p) => [p.period, p.years] as const)))].map(([period, years]) => {
    const mine = payments.filter((r) => text(r.Period) === period), settled = rules.reduce((a, r) => a + (r.periods.find((p) => p.period === period)?.settled ?? 0), 0);
    const moves = periods.flatMap((p) => {
      const pax = priced.filter((y) => p.years.includes(`FY${y.fy}`)).reduce((a, y) => a + y.passengers, 0), paid = mine.filter((r) => onPassengers.has(text(r.Charge)) && p.years.includes(text(r.FY))).reduce((a, r) => a + Number(r.Payment), 0);
      return pax && paid ? [{ period: p.period, change: (-paid * 1000) / pax }] : [];
    });
    return { period, years, settled, moves, past: mine.some((r) => !priced.some((y) => `FY${y.fy}` === text(r.FY))) };
  });
}
const cents = (v: number) => `${dollars(2)(Math.abs(v))} ${v < 0 ? "less" : "more"}`;
/** UI-PG-RULE-008: what paying it does, in parts that each stay whole: "If paid:", "$1.93 less per passenger in PSE6"; `was`, before the rules were changed. */
export function moveWords(sum: SettledSum, inPrice: boolean, was?: SettledSum): string[] {
  const seen = (s: SettledSum | undefined) => (s?.moves ?? []).filter((m) => Math.abs(m.change) >= 0.005), moves = seen(sum), old = seen(was);
  if (!moves.length) return Math.abs(sum.settled) < 0.5 ? [] : [sum.past ? "Paid after the last year priced" : "Under a cent per passenger"];
  const parts = moves.map((m, i) => { const o = old.find((x) => x.period === m.period); return `${cents(m.change)}${i ? "" : " per passenger"} in ${m.period}${was && (!o || cents(o.change) !== cents(m.change)) ? ` (was ${o ? cents(o.change) : "no change"})` : ""}`; });
  if (sum.past) parts.push("the rest after the last year priced");
  return [inPrice ? "Already in the price:" : "If paid:", ...parts.map((t, i) => (i < parts.length - 1 ? `${t},` : t))];
}

/** UI-PG-RULE-018: for each rule, the earlier ones that settle some of the same passengers, or the same projects, as well. */
export function settledTwice(results: Results, rules: readonly SettledRule[], version: string): Map<string, string[]> {
  const of = new Map(rules.map((r) => [r.name, new Set<string>()]));
  for (const r of results.washups?.rows ?? []) if (text(r.Version) === version && Number(r["Washed up"])) of.get(text(r["Wash-up"]))?.add(text(r.Project) ? `${text(r.Project)}|${text(r.Period)}` : `${text(r.Charge)}|${text(r.FY)}`);
  return new Map(rules.map((r, i) => [r.name, rules.slice(0, i).filter((o) => o.kind === r.kind && [...of.get(o.name)!].some((k) => of.get(r.name)!.has(k))).map((o) => o.name)]));
}

// ---- Changing a rule

/** What an answer writes in the rule's row, by column. */
export type Cells = Readonly<Record<string, string>>;
export interface RuleAnswer { id: string; name: string; cells: Cells }
/** UI-PG-RULE-012: one setting as a question: its answers, the one it has, and where it is an amount a stepper for any other. */
export interface RuleSetting {
  id: string;
  label: string;
  /** The columns it writes; one the file has none of cannot be changed. */
  columns: readonly string[];
  value: string;
  answers: RuleAnswer[];
  amount?: { value: number; unit: string; step: number; min: number; max: number; cells: (v: number) => Cells } | undefined;
}

const short = (thousands: number) => thousandsWords(thousands).replace(".0m", "m");
/** The usual amounts with the rule's own among them, in order. */
const among = (usual: readonly number[], own: number | null) => [...new Set(own === null ? usual : [...usual, own])].sort((a, b) => a - b);
/** An amount in $000 with none as its first answer; the file's blank is none. */
function moneySetting(id: string, label: string, column: string, own: Decimal | null, none: string, usual: readonly number[]): RuleSetting {
  const v = own === null ? null : own.toNumber(), write = (t: number): Cells => ({ [column]: t ? String(t) : "" });
  return { id, label, columns: [column], value: v === null ? "none" : String(v), answers: [{ id: "none", name: none, cells: write(0) }, ...among(usual, v).map((t) => ({ id: String(t), name: short(t), cells: { [column]: String(t) } }))],
    amount: v === null ? undefined : { value: v / 1000, unit: "million", step: 0.5, min: 0.5, max: 1000, cells: (m) => write(Math.round(m * 1000)) } };
}

/** UI-PG-RULE-012, 013: a rule's settings that mean something for what it covers, each with the exact text every answer writes. */
export function ruleSettings(rule: WashupRule, shown: string, capexColumns: readonly string[] = []): RuleSetting[] {
  const volume = isVolume(rule), projects = rule.input.startsWith("Capex"), timing = rule.input === "Capex timing", t = rule.trigger, out: RuleSetting[] = [];
  const pick = (id: string, label: string, column: string, value: string, answers: readonly (readonly [string, string])[]) => out.push({ id, label, columns: [column], value, answers: answers.map(([cell, name]) => ({ id: cell, name, cells: { [column]: cell } })) });
  if (projects) pick("counts", "What counts", "Input", rule.input, [["Capex timing", "When projects open"], ["Capex amount", "What they cost"], ["Capex timing and amount", "Both"]]);
  if (volume || (projects && !timing)) {
    const size = t.kind === "percent" ? t.value.times(100).toNumber() : 0, flat = t.kind === "absolute" && !t.value.isZero() ? t.value.toString() : null, write = (p: number): Cells => ({ Trigger: p ? `${p}%` : "Full" });
    out.push({ id: "trigger", label: volume ? "How big a difference counts" : "How big a change in cost counts", columns: ["Trigger"], value: flat ?? String(size),
      answers: [{ id: "0", name: "Any", cells: write(0) }, ...among([2, 5, 10], size || null).map((p) => ({ id: String(p), name: `Over ${p}%`, cells: write(p) })), ...(flat ? [{ id: flat, name: `Over ${volume ? plain(new Decimal(flat)) : short(Number(flat))}`, cells: { Trigger: flat } }] : [])],
      amount: flat ? undefined : { value: size, unit: "%", step: 1, min: 0, max: 100, cells: write } });
    if (volume && (size || flat)) pick("portion", `Once it is over ${flat ? plain(new Decimal(flat)) : `${size}%`}`, "Washed up", rule.portion, [["Beyond trigger", "Settle the part over"], ["Whole difference", "Settle all of it"]]);
  }
  const share = rule.share.times(100).toNumber(), passed = (p: number): Cells => ({ Share: p === 100 ? "" : `${p}%` });
  out.push({ id: "share", label: "How much is passed on", columns: ["Share"], value: String(share), answers: among([50, 100], share).reverse().map((p) => ({ id: String(p), name: p === 100 ? "All of it" : p === 50 ? "Half" : p === 0 ? "None" : `${p}%`, cells: passed(p) })), amount: { value: share, unit: "%", step: 5, min: 0, max: 100, cells: passed } });
  pick("direction", "Which way", "Direction", rule.direction, [["Both", "Both ways"], ["Refunds only", "Only back to airlines"], ["Recoveries only", "Only to the airport"]]);
  pick("paid", "When it is paid", "Paid", rule.paid, [["Start of next period", "Start of the next period"], ["Over next period", "Over the next period"], ["Each year", "The year after"]]);
  out.push(moneySetting("cap", "Most a period can settle", "Cap", rule.cap, "No limit", [1000, 5000, 10000]));
  out.push(moneySetting("least", "Smallest amount settled", "De minimis", rule.deMinimis?.isZero() ? null : rule.deMinimis, "Any amount", [500, 1000, 2000]));
  if (projects && !timing) {
    const own = rule.envelope, column = capexColumns.find((c) => c === (own && own !== "All" ? own : "Group"));
    pick("compare", "Compared with the plan", "Compare by", own === null ? "Project" : own === "All" ? "Whole plan" : own, [["Project", "Project by project"], ...(column ? [[column, `By ${column.toLowerCase()}`] as const] : []), ["Whole plan", "The whole plan"]]);
  }
  if (projects) out.push(moneySetting("smallest", rule.envelope === null || timing ? "Smallest project counted" : "Smallest total counted", "Smallest", rule.smallest.isZero() ? null : rule.smallest, "Any size", [1000, 5000, 10000]));
  // A name with a ";" in it cannot be written in a list of names.
  const all: readonly [string, string] = ["", "All scenarios"], own = rule.appliesTo?.join("; ") ?? "";
  if (!shown.includes(";")) pick("applies", "Applies to", "Applies to", own.toLowerCase() === shown.toLowerCase() ? shown : own, [all, ...(own && own.toLowerCase() !== shown.toLowerCase() ? [[own, scopeWords(rule)] as const] : []), [shown, `${shown} only`]]);
  return out;
}
/** UI-PG-RULE-014: whom a rule is for: "All scenarios", or "Minimal capex only". */
export const scopeWords = (rule: WashupRule): string => (rule.appliesTo === null ? "All scenarios" : rule.appliesTo.length === 1 ? `${rule.appliesTo[0]} only` : listed(rule.appliesTo));

type Rows = Table["rows"];
const same = (a: unknown, b: unknown) => text(a).toLowerCase() === text(b).toLowerCase();
const indexOf = (rows: Rows, name: string) => rows.findIndex((r) => same(r["Wash-up"], name));
/** A name no rule has yet: "Passengers", then "Passengers 2". */
export function freeName(rows: Rows, name: string): string { for (let n = 1; ; n++) { const t = n === 1 ? name : `${name} ${n}`; if (indexOf(rows, t) < 0) return t; } }

/** UI-PG-RULE-013: the cells with the rule's new name where the old one holds the size that no longer counts: "Passengers beyond 5%" at 2%. */
export function renamed(rows: Rows, name: string, cells: Cells): Cells {
  const was = text(rows[indexOf(rows, name)]?.Trigger), now = cells.Trigger;
  if (now === undefined || now === was || !was.endsWith("%") || !new RegExp(`(^|[^\\d.])${was.replace(".", "\\.")}`).test(name)) return cells;
  const next = now.endsWith("%") ? name.replace(was, now) : name.replace(new RegExp(`\\s*(\\b(beyond|over|above|past|outside|more than)\\s+)?${was.replace(".", "\\.")}`, "i"), "").trim();
  return next && indexOf(rows, next) < 0 ? { ...cells, "Wash-up": next } : cells;
}

/** The table with one rule's cells changed, as it will read once written. */
export const withCells = (file: Table, name: string, cells: Cells): Table => ({ ...file, rows: file.rows.map((r) => (same(r["Wash-up"], name) ? { ...r, ...Object.fromEntries(Object.entries(cells).map(([k, v]) => [k, v || null])) } : r)) });

/** Edits to the `washups` input and the table they should give. */
export interface RuleChange { edits: Edit[]; file: Table }
const NUMBER = { integer: /^\d+$/, decimal: /^\d+(\.\d+)?$/ };
/**
 * UI-PG-RULE-013: one rule's cells written, found by its name; a column read as numbers that is given words or a percentage
 * is read as text from then on. Throws what is wrong, so nothing the engine cannot read is ever written.
 */
export function changeRule(file: Table, name: string, cells: Cells): RuleChange {
  const row = indexOf(file.rows, name), next = withCells(file, name, cells);
  if (row < 0) throw new Error(`There is no rule called ${name}`);
  washupRules(next);
  const numbers = Object.entries(cells).some(([k, v]) => { const type = file.columns.find((c) => c.name === k)?.type; return v !== "" && (type === "integer" || type === "decimal") && !NUMBER[type].test(v); });
  const columns = file.columns.map((c) => ({ name: c.name, role: c.name === "Wash-up" ? "dimension" as const : "attribute" as const, type: "string" as const }));
  return { file: next, edits: [
    ...(numbers ? [{ kind: "setMarking" as const, dataset: WASHUPS, marking: { dataset: WASHUPS, columns, hierarchies: [] } }] : []),
    ...Object.entries(cells).map(([k, value]) => { const col = file.columns.findIndex((c) => c.name === k); if (col < 0) throw new Error(`The wash-ups file has no column ${k}`); return { kind: "setCell" as const, dataset: WASHUPS, row: row + 1, col, value }; }),
  ] };
}
/** UI-PG-RULE-015: a rule taken out. */
export function removeRule(file: Table, name: string): RuleChange {
  const row = indexOf(file.rows, name);
  if (row < 0) throw new Error(`There is no rule called ${name}`);
  return { file: { ...file, rows: file.rows.filter((_, i) => i !== row) }, edits: [{ kind: "deleteRow", dataset: WASHUPS, row: row + 1 }] };
}

/** UI-PG-RULE-016: the two rules a reader can add, with sensible settings to start from. */
export const NEW_RULES = [
  { id: "passengers", ask: "Passengers differ from the plan", name: "Passengers", cells: { Input: "Passengers", Test: "Period total", Trigger: "5%", "Washed up": "Beyond trigger", Direction: "Both", Paid: "Over next period" } },
  { id: "projects", ask: "Projects cost more or less, or open late", name: "Projects", cells: { Input: "Capex timing and amount", "Compare by": "Project", Trigger: "10%", "Minimum move": "1", Direction: "Both", Paid: "Start of next period" } },
] as const;
const LEFT_OUT: Cells = { "Compare by": "Project", "Minimum move": "1", Direction: "Both", Paid: "Start of next period" };
/** UI-PG-RULE-016: one of them added under a free name; a model with no `washups` input is given one. */
export function addRule(file: Table | undefined, id: (typeof NEW_RULES)[number]["id"]): RuleChange & { name: string } {
  const rule = NEW_RULES.find((r) => r.id === id)!, name = freeName(file?.rows ?? [], rule.name), cells: Cells = { ...rule.cells, "Wash-up": name };
  const columns = file?.columns ?? washupsMarking().columns.filter((c) => c.role !== "ignore").map((c) => ({ name: c.name, role: c.role as "dimension", type: "string" as const }));
  // A column the file has none of reads as its default, so only one that says something else is missed.
  const missing = Object.keys(cells).find((k) => !columns.some((c) => c.name === k) && LEFT_OUT[k] !== cells[k]);
  if (missing) throw new Error(`The wash-ups file has no column ${missing}`);
  const next: Table = { name: WASHUPS, ...file, columns, rows: [...(file?.rows ?? []), Object.fromEntries(columns.map((c) => [c.name, cells[c.name] ?? null]))] };
  washupRules(next);
  return { name, file: next, edits: file ? [{ kind: "addRow", dataset: WASHUPS, cells: columns.map((c) => cells[c.name] ?? "") }]
    : [{ kind: "addSource", dataset: WASHUPS, source: { fileName: "washups.csv", raw: [[...WASHUP_COLUMNS], WASHUP_COLUMNS.map((c) => cells[c] ?? "")], marking: washupsMarking() } }] };
}

/** UI-PG-RULE-013: whether the model now reads as the change meant it to; where the file is laid out some other way it does not, and the change is taken back. */
export function readsAs(file: Table | undefined, meant: Table): boolean {
  const cell = (v: unknown) => text(v).replace(/,/g, "");
  return !!file && file.rows.length === meant.rows.length && meant.rows.every((r, i) => meant.columns.every((c) => cell(r[c.name]) === cell(file.rows[i]![c.name])));
}

// ---- Before and now

/** The wash-up results of one run with the rules they were worked out from. */
export interface Held { results: Results; file: Table | undefined }
/** How many changes back the opening is after a move, and what each renamed rule was called then. */
export interface Move { steps: number; names: Readonly<Record<string, string>> }
/** UI-PG-RULE-017: the rules changed since something else in the model was: how they stood then, and the last results that are in. `behind` is the average price those results had, null once newer ones are in. */
export interface Visit extends Move { held: Held; opening: Held; behind: Table | undefined | null; /** Taken up on coming back to the page (UI-PG-RULE-020). */ late?: boolean | undefined }
/**
 * UI-PG-RULE-010, 017: the visit once the model is another: after a change made here (`move`) the opening stays and the last results
 * with their rules are held; after any other change, or at first, it starts afresh.
 */
export function nextVisit(from: Visit | undefined, move: Move | null, average: Table | undefined, fresh: Held): Visit {
  if (from && move) return { ...from, steps: move.steps, names: move.names, behind: average };
  const held = from?.held ?? fresh;
  return { held, opening: held, steps: 0, names: {}, behind: from ? average : null };
}
/**
 * UI-PG-RULE-010: results are behind until `average_price`, which the engine works out after the wash-ups, is a new table. A
 * change taken up on coming back (UI-PG-RULE-020) may have its results in already: it is behind only while the model is still
 * being worked out (`running`).
 */
export const stillBehind = (visit: Visit, average: Table | undefined, running = true): boolean => visit.behind !== null && visit.behind === average && (!visit.late || running);

/**
 * UI-PG-RULE-020: a change made as the page was left, which the page was not there to see arrive: what it moved, the table it
 * should give, and how many changes the model will have had once it is in.
 */
export interface Left extends Move { meant: Table | null; step: number }
/** UI-PG-RULE-020: that change is still the last thing that happened to the model, so what it is taken back to still holds. */
export const stillLast = (left: Pick<Left, "step"> | null, step: number): boolean => !!left && left.step === step;
/** UI-PG-RULE-020: the visit on coming back to such a change: the opening and the steps to take back kept, as if the page had stayed. */
export const visitBack = (from: Visit, left: Move, average: Table | undefined, running: boolean): Visit => ({ ...from, steps: left.steps, names: left.names, behind: running ? average : null, late: true });
