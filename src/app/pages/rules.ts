/**
 * The Rules page's working-out (UI-PG-RULE-001 to 009): the price path's answers and what the scenario has now, the return
 * in each pricing period, and the wash-ups in words: what each rule covers, what was planned, what is now expected and
 * which way the money goes. Money that could be checked is added exactly.
 */
import { Decimal } from "../../calc/decimal.js";
import { parameterLookup } from "../../calc/parameters.js";
import { financialYearOf } from "../../calc/time.js";
import { appliesTo, isVolume, washupRules, type WashupRule } from "../../calc/washups.js";
import type { Table } from "../../contracts/table.js";
import { washupLines } from "../../graphing/washupViews.js";
import { hasOwnTilt, TILT_STEADY, washupEffect, type TiltSteady } from "../next.js";
import { pricedYears } from "../tryIt.js";
import { pricedPeriods, priceStep, type PricePath, type Trial } from "./trial.js";

type Results = Readonly<Record<string, Table | undefined>>;
type Periods = readonly { period: string; years: readonly string[] }[];
const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

// ---- How the price moves over time

export type PathId = "own" | PricePath["kind"];
export const PATH_NAMES: Readonly<Record<PricePath["kind"], string>> = { none: "Follow costs each period", overall: "Smooth over all periods", asset: "Smooth asset by asset" };
export const LEVEL_NAMES: Readonly<Record<TiltSteady, string>> = { "Real price": "Real price (after inflation)", Price: "Dollar price", Revenue: "Revenue" };
export const LEVELS = TILT_STEADY;

/** UI-PG-RULE-001: how the scenario's own price moves: one of the answers, or null for a mix none of them describes. */
export function ownPath(parameters: Table | undefined, version: string): PricePath | null {
  if (!hasOwnTilt(parameters, version)) return { kind: "none" };
  const own = (parameters?.rows ?? []).filter((r) => text(r.Version) === version && Number(r.Value) && /^(Tilt($|:)|Overall tilt:|Asset tilt:|Asset profile:)/.test(text(r.Parameter)));
  const m = own.length === 1 ? /^(Overall|Asset) tilt: (.+)$/.exec(text(own[0]!.Parameter)) : null, steady = LEVELS.find((s) => s === m?.[2]);
  return m && steady ? { kind: m[1] === "Overall" ? "overall" : "asset", steady } : null;
}

/** UI-PG-RULE-001: the answers, the scenario's own way first; none is offered twice. */
export function pathChoices(own: PricePath | null, scenario: string): { id: PathId; name: string; now: boolean }[] {
  const kinds = (Object.keys(PATH_NAMES) as PricePath["kind"][]).map((id) => ({ id, name: PATH_NAMES[id], now: own?.kind === id }));
  return own ? [...kinds].sort((a, b) => Number(b.now) - Number(a.now)) : [{ id: "own" as const, name: `As ${scenario} has it`, now: true }, ...kinds];
}

/** The answer pressed, and what it keeps level where it is a smooth one. */
export const pathNow = (trial: Trial, own: PricePath | null): { id: PathId; steady: TiltSteady | null } => { const p = trial.path ?? own; return { id: p?.kind ?? "own", steady: p && p.kind !== "none" ? p.steady : null }; };

const same = (a: PricePath | null, b: PricePath) => a?.kind === b.kind && (a.kind === "none" || b.kind === "none" || a.steady === b.steady);
/** UI-PG-RULE-002: the trial with an answer picked, or with something else kept level; the scenario's own way leaves no change. */
export function withPath(trial: Trial, own: PricePath | null, id: PathId, steady?: TiltSteady): Trial {
  if (id === "own") return { ...trial, path: null };
  const level = steady ?? (own?.kind === id && own.kind !== "none" ? own.steady : pathNow(trial, own).steady) ?? "Real price";
  const path: PricePath = id === "none" ? { kind: "none" } : { kind: id, steady: level };
  return { ...trial, path: same(own, path) ? null : path };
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
  | { kind: "none" }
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

/**
 * UI-PG-RULE-004 to 007: each rule that applies to the scenario with what it settles in each pricing period. An amount paid
 * at once or spread over the next period is what it is worth when it first falls due; one paid each year is the sum of
 * those payments.
 */
export function washupsOf(results: Results, washups: Table | undefined, version: string, yearEnd: number): Washups {
  if (!washups?.rows.length) return { kind: "none" };
  let rules: WashupRule[];
  try { rules = washupRules(washups); } catch (e) { return { kind: "wrong", message: e instanceof Error ? e.message : String(e) }; }
  const lines = washupLines(results as Record<string, Table>, version), base = lines[0]?.base;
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
