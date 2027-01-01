/**
 * The Projects page's working-out (UI-PG-PROJ-001 to 013): each project's cost, opening year and share of the price, as
 * the scenario has it or as the trial makes it, the plans' totals, how each differs in the compared scenario, and the
 * words for its facts; then the projects that are not the scenario's own: those typed on the page and those only the
 * compared scenario has, each carried by the trial as test projects. Totals are added exactly; the plain numbers are for drawing and sorting.
 */
import { Decimal } from "../../calc/decimal.js";
import { financialYearOf } from "../../calc/time.js";
import type { TestProject } from "../../contracts/run.js";
import type { ModelState } from "../../contracts/state.js";
import type { Table } from "../../contracts/table.js";
import { projectCode, shortSpend, type ProjectLine, type ProjectRegister } from "../../graphing/projectRegister.js";
import { blankForm, formProject } from "../projectTest.js";
import { setProject, type ProjectChange, type Trial } from "./trial.js";

/** One row of the table: the scenario's own line, and the figures shown, which are the trial's where it has them. */
export interface ProjectRow {
  /** The scenario's own, one typed on the page, or one only the compared scenario has (or had, when it was brought in). */
  kind: "own" | "test" | "other";
  name: string;
  /** What the engine calls it: more than one name where it was brought in from another scenario in parts. */
  names: readonly string[];
  /** Its code ("2.1.02"), "" for none, and the rest of its name. */
  code: string;
  title: string;
  plan: string;
  own: ProjectLine;
  /** Total cost, $000, and the years it opens. */
  spend: string;
  opens: string;
  /** The years its money is spent. */
  spent: string;
  /** What it adds per passenger in each pricing period, $; null where it has none. */
  adds: Readonly<Record<string, string | null>>;
  change: ProjectChange;
  /** Not in the scenario as tried: counted in no total. */
  off: boolean;
  /** Some of its parts are in and some are not. */
  part: boolean;
  /** What the trial holds, or would hold, to have it: for a project of another scenario, or one typed. */
  tests: readonly TestProject[];
  /** The change in words: "1 year later, 80% of its cost"; "" for none. */
  changed: string;
  /** How it differs in the compared scenario; null with none. */
  differs: string | null;
}

const num = (v: string | null | undefined) => Number(v ?? 0);
/** $000 as $ million with one decimal: "37.7". */
export const millions = (thousands: string | Decimal): string => new Decimal(thousands).div(1000).toFixed(1);

/** "FY2027", or "FY2029 to FY2033" for a project that opens in parts; "" for one that never opens. */
export function opensWords(commissioned: string): string {
  const years = commissioned.split(", ").filter(Boolean);
  return years.length > 1 ? `${years[0]} to ${years[years.length - 1]}` : years[0] ?? "";
}

/** UI-PG-PROJ-004: a change in quiet words: "1 year later", "80% of its cost". */
export function changeWords(c: ProjectChange): string {
  const n = Math.abs(c.later ?? 0);
  return [n ? `${n} year${n === 1 ? "" : "s"} ${c.later! > 0 ? "later" : "earlier"}` : "", c.size ? `${Number((100 + c.size).toFixed(2))}% of its cost` : ""].filter(Boolean).join(", ");
}

/** UI-PG-PROJ-003: the first thing that differs in the compared scenario, as the table would show it. */
export function differsWords(mine: Pick<ProjectLine, "spend" | "commissioned">, other: Pick<ProjectLine, "spend" | "commissioned"> | undefined): string {
  if (!other) return "Not in it";
  if (millions(other.spend) !== millions(mine.spend)) return `Costs $${millions(other.spend)}m`;
  return other.commissioned === mine.commissioned ? "Same" : other.commissioned ? `Opens ${opensWords(other.commissioned)}` : "Never opens";
}

/** A line that stands for several of the engine's projects, where one was brought in from another scenario in parts. */
export interface JoinedLine extends ProjectLine { names?: readonly string[] }
const namesOf = (l: JoinedLine): readonly string[] => l.names ?? [l.project];

const most = (l: ProjectLine, periods: readonly string[]) => Math.max(0, ...periods.map((p) => Math.abs(num(l.perPassenger[p]))));

/**
 * UI-PG-PROJ-002, 004: the rows, the project that adds most to any period's price first. The order stays the scenario's own
 * while changes are tried. A project left out keeps its own figures; every other takes the trial's once they are in.
 */
export function projectRows(reg: ProjectRegister, tried: ProjectRegister | null, other: ProjectRegister | null, trial: Trial): ProjectRow[] {
  const after = new Map(tried?.lines.map((l) => [l.project, l])), theirs = new Map(other?.lines.map((l) => [l.project, l]));
  const rank = new Map(reg.lines.map((l) => [l, most(l, reg.periods)]));
  return [...reg.lines].sort((a, b) => rank.get(b)! - rank.get(a)!).map((own) => {
    const names = namesOf(own), outs = names.filter((n) => trial.projects[n]?.off).length, off = outs === names.length;
    const { off: _, ...rest } = trial.projects[names.find((n) => !trial.projects[n]?.off) ?? own.project] ?? {}, change: ProjectChange = off ? { ...rest, off: true } : rest;
    const now = (!off && after.get(own.project)) || own;
    // A project cut to none of its cost has no line in the trial's run.
    const gone = !off && change.size === -100;
    const { code, name: title } = projectCode(own.project);
    return {
      kind: "own", name: own.project, names, off, part: outs > 0 && !off, tests: [], code, title, plan: own.plan || "No plan", own,
      spend: gone ? "0" : now.spend, opens: opensWords(now.commissioned), spent: now.spent, adds: gone ? {} : now.perPassenger,
      change, changed: changeWords(change), differs: other ? differsWords(own, theirs.get(own.project)) : null,
    };
  });
}

/** UI-PG-PROJ-002: under a cent in every period, as the scenario has it, so a row does not jump while it is changed. */
export const isSmaller = (r: ProjectRow): boolean => r.kind === "own" && Object.values(r.own.perPassenger).every((v) => Math.abs(num(v)) < 0.01);

export interface ProjectTotals { count: number; spend: string; adds: Record<string, string | null> }
/** UI-PG-PROJ-002, 004: several projects added up exactly, without those left out. */
export function totalsOf(rows: readonly ProjectRow[], periods: readonly string[]): ProjectTotals {
  const inIt = rows.filter((r) => !r.off), sum = (vs: (string | null | undefined)[]) => vs.reduce<Decimal>((a, v) => a.plus(v ?? 0), new Decimal(0)).toString();
  return { count: inIt.length, spend: sum(inIt.map((r) => r.spend)), adds: Object.fromEntries(periods.map((p) => [p, inIt.length ? sum(inIt.map((r) => r.adds[p])) : null])) };
}

/** UI-PG-PROJ-001: how many projects, what they cost and what they add in the period where that is most; null with none. */
export function projectFact(reg: ProjectRegister | null): { count: number; cost: string; adds: string; period: string } | null {
  if (!reg?.lines.length || !reg.periods.length) return null;
  const sum = (vs: (string | null | undefined)[]) => vs.reduce<Decimal>((a, v) => a.plus(v ?? 0), new Decimal(0));
  const by = reg.periods.map((period) => ({ period, v: sum(reg.lines.map((l) => l.perPassenger[period])) })), top = by.reduce((a, b) => (b.v.gt(a.v) ? b : a));
  return { count: reg.lines.length, cost: millions(sum(reg.lines.map((l) => l.spend))), adds: top.v.toFixed(2), period: top.period };
}

/** UI-PG-PROJ-004: the trial with these projects all in or all out, whatever else is changed about each kept. */
export function withProjects(trial: Trial, names: readonly string[], on: boolean): Trial {
  return names.reduce((t, name) => { const { off: _, ...rest } = t.projects[name] ?? {}; return setProject(t, name, on ? rest : { ...rest, off: true }); }, trial);
}

/** The statuses the scenario's projects have, for the choice above the table; none where the data has none. */
export const statusesOf = (reg: ProjectRegister | null): string[] => [...new Set((reg?.lines ?? []).map((l) => l.status).filter(Boolean))].sort();

const listed = (text: string, last: string) => { const all = text.split(", ").filter(Boolean); return all.length > 1 ? `${all.slice(0, -1).join(", ")} ${last} ${all[all.length - 1]}` : all[0] ?? ""; };
/** UI-PG-PROJ-006: a project's facts in plain words, only those the data has. */
export function projectFacts(l: ProjectLine): { name: string; value: string }[] {
  const status = l.status.toLowerCase();
  return [
    { name: "What it is", value: l.description },
    { name: "Kind of asset", value: l.assetClass },
    { name: "Lasts", value: l.life ? `${listed(l.life, "or")} years` : "" },
    { name: "Who pays for it", value: l.pool },
    { name: "Status", value: status.charAt(0).toUpperCase() + status.slice(1) },
    { name: "Money spent", value: l.spent.replace("-", " to ") },
    { name: "Costs to run", value: l.opex ? `${shortSpend(l.opex)} a year` : "" },
  ].filter((f) => f.value);
}

export interface ProjectYears { spend: (number | null)[]; adds: (number | null)[] }
/** UI-PG-PROJ-006: one project's spend ($ million) and what it adds per passenger ($) in each of the years; null where it is not in the scenario. */
export function projectYears(impacts: Table | undefined, version: string | null, project: string | readonly string[], years: readonly string[]): ProjectYears | null {
  const rows = (impacts?.rows ?? []).filter((r) => r.Version === version && (typeof project === "string" ? r.Project === project : project.includes(String(r.Project))));
  if (!rows.length) return null;
  const of = (col: string, by: number) => years.map((fy) => { const vs = rows.filter((r) => r.FY === fy).map((r) => r[col]).filter((v) => v !== null && v !== undefined && v !== ""); return vs.length ? vs.reduce<number>((a, v) => a + Number(v), 0) / by : null; });
  return { spend: of("Spend", 1000), adds: of("Per passenger", 1) };
}

// Projects that are not the scenario's own.

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const fyOf = (v: unknown) => Number(/^FY(\d{4})$/.exec(text(v))?.[1] ?? NaN);
const classKey = (r: Table["rows"][number]) => `${text(r["Class group"])} / ${text(r["Asset class"])}`;
/** The plan and group the engine files every test project under, and the heading the page gives them. */
const WHAT_IF = "What-if", TEST_GROUP = "Test projects";
export const YOURS = "Your test projects";
/** Between a project's name and the kind of asset, in the name of one of its parts. */
export const PART = " \u00b7 ";
const whole = (name: string) => { const at = name.lastIndexOf(PART); return at > 0 ? name.slice(0, at) : name; };
const joined = (texts: readonly string[]) => [...new Set(texts.flatMap((t) => t.split(", ")).filter(Boolean))].sort((a, b) => a.localeCompare(b, "en", { numeric: true })).join(", ");

/** Several lines as one: money and prices added exactly, the rest listed. */
function joinLines(name: string, lines: readonly JoinedLine[], plan: string): JoinedLine {
  const first = lines.find((l) => l.project === name) ?? lines[0]!, add = (vs: (string | null | undefined)[]) => (vs.every((v) => v === null || v === undefined) ? null : vs.reduce<Decimal>((a, v) => a.plus(v ?? 0), new Decimal(0)).toString());
  const of = (k: "commissioned" | "assetClass" | "life" | "pool") => joined(lines.map((l) => l[k])), years = lines.flatMap((l) => l.spent.split("-")).filter(Boolean).sort();
  return {
    ...first, project: name, plan, names: lines.flatMap(namesOf), spend: add(lines.map((l) => l.spend)) ?? "0", spent: [...new Set([years[0], years[years.length - 1]].filter(Boolean))].join("-"),
    commissioned: of("commissioned"), assetClass: of("assetClass"), life: of("life"), pool: of("pool"), opex: lines.find((l) => l.opex)?.opex ?? "",
    perPassenger: Object.fromEntries(Object.keys(first.perPassenger).map((p) => [p, add(lines.map((l) => l.perPassenger[p]))])),
  };
}

/** The plan a project has in the scenario it is from; null where it was typed on the page. */
export function planOf(capex: Table | undefined): (project: string) => string | null {
  const plans = new Map<string, string>();
  for (const r of capex?.rows ?? []) if (text(r.Plan) !== WHAT_IF && text(r.Group) !== TEST_GROUP && !plans.has(text(r.Project))) plans.set(text(r.Project), text(r.Plan));
  return (project) => plans.get(project) ?? null;
}

/**
 * UI-PG-PROJ-011: a register with the projects of a kept trial where a reader looks for them: one typed on the page under
 * "Your test projects", and one brought in from another scenario whole again under its own plan.
 */
export function keptRegister(reg: ProjectRegister | null, capex: Table | undefined): ProjectRegister | null {
  const isTest = (l: ProjectLine) => l.plan === WHAT_IF || !!l.filterOn.Group?.includes(TEST_GROUP);
  if (!reg?.lines.some(isTest)) return reg;
  const plans = planOf(capex), parts = new Map<string, JoinedLine[]>();
  for (const l of reg.lines) if (isTest(l)) parts.set(whole(l.project), [...(parts.get(whole(l.project)) ?? []), l]);
  return { ...reg, lines: [...reg.lines.filter((l) => !isTest(l)), ...[...parts].map(([name, lines]) => joinLines(name, lines, plans(name) ?? YOURS))] };
}

/** The trial's test projects, those that are parts of one project together; `known` are the projects some scenario has. */
function testsByProject(trial: Trial, known: ReadonlySet<string>): Map<string, TestProject[]> {
  const out = new Map<string, TestProject[]>();
  for (const t of trial.tests) { const key = known.has(whole(t.project)) ? whole(t.project) : t.project; out.set(key, [...(out.get(key) ?? []), t]); }
  return out;
}
const knownProjects = (capex: Table | undefined) => new Set((capex?.rows ?? []).flatMap((r) => [text(r.Project), whole(text(r.Project))]).filter(Boolean));

/** A line for a project the trial holds, from what it holds, until (and beside) what the run says of it. */
function testLine(name: string, tests: readonly TestProject[], plan: string, lives: ReadonlyMap<string, string>): JoinedLine {
  const years = tests.flatMap((t) => t.spend.map((s) => s.fy)).sort((a, b) => a - b), ends = [...new Set([years[0], years[years.length - 1]])];
  return {
    project: name, plan, names: tests.map((t) => t.project), status: "", description: "", revaluation: "As its class", filterOn: {}, perPassenger: {},
    spend: tests.flatMap((t) => t.spend).reduce((a, s) => a.plus(s.amount), new Decimal(0)).toString(), spent: ends.map((y) => `FY${y}`).join("-"),
    commissioned: joined(tests.map((t) => `FY${t.commissioningFY}`)), assetClass: joined(tests.map((t) => t.assetClass)), life: joined(tests.map((t) => lives.get(`${t.classGroup} / ${t.assetClass}`) ?? "")),
    pool: joined(tests.map((t) => t.pool ?? "")), opex: tests.find((t) => t.opexAYear)?.opexAYear ?? "",
  };
}

/**
 * UI-PG-PROJ-012, 013: a project of another scenario as the trial can hold it: a test project for each kind of asset, cost
 * pool and opening year its rows have, with their spend by year, so the run prices the same rows. The largest keeps the
 * project's own name where the shown scenario leaves it free, and with it what the projects file says of that name
 * (its running cost, its rise in value, its description); where it is taken that is given to the parts instead. Null
 * where the trial cannot hold it: money below zero, or a row with no year or kind of asset.
 */
export function testsFrom(capex: Table | undefined, from: string, line: JoinedLine, shown: string, model: ModelState): TestProject[] | null {
  const names = new Set(namesOf(line)), name = line.project, yearEnd = Number(model.settings.yearEndMonth ?? 6), parts = new Map<string, TestProject & { spend: { fy: number; amount: string }[] }>();
  const rows = (capex?.rows ?? []).filter((r) => text(r.Version) === from && names.has(text(r.Project)) && num(text(r.Amount)) !== 0);
  for (const r of rows) {
    const fy = fyOf(r.FY), date = text(r["Commissioning date"]), pool = text(r.Pool), last = Math.max(...rows.filter((x) => classKey(x) === classKey(r) && text(x.Pool) === pool && text(x["Commissioning date"]) === date).map((x) => fyOf(x.FY)));
    const opens = Math.max(last, /^\d{4}-\d{2}-\d{2}$/.test(date) ? financialYearOf(date, yearEnd) : last);
    if (!Number.isFinite(opens) || num(text(r.Amount)) < 0 || !text(r["Class group"]) || !text(r["Asset class"])) return null;
    const key = JSON.stringify([classKey(r), pool, opens]), at = parts.get(key) ?? { project: "", classGroup: text(r["Class group"]), assetClass: text(r["Asset class"]), ...(pool ? { pool } : {}), commissioningFY: opens, spend: [] };
    const year = at.spend.find((s) => s.fy === fy);
    if (year) year.amount = new Decimal(year.amount).plus(text(r.Amount)).toFixed(); else at.spend.push({ fy, amount: new Decimal(text(r.Amount)).toFixed() });
    parts.set(key, at);
  }
  if (!parts.size) return null;
  const size = (t: TestProject) => t.spend.reduce((a, s) => a + Number(s.amount), 0), list = [...parts.values()].sort((a, b) => size(b) - size(a));
  const taken = (capex?.rows ?? []).some((r) => text(r.Version) === shown && text(r.Project).toLowerCase() === name.toLowerCase());
  const filed = (model.datasets.projects?.rows ?? []).filter((r) => [...names].some((n) => n.toLowerCase() === text(r.Project).toLowerCase())), said = (version: string) => filed.find((r) => text(r.Version) === version) ?? filed.find((r) => !text(r.Version));
  const theirs = said(from), follows = !taken && !!said(shown), index = text(theirs?.["Revaluation index"]), method = text(theirs?.["Revaluation method"]).toLowerCase();
  const revaluation = index.toLowerCase() === "none" || method === "none" ? "None" : index && (!method || method === "opening") ? index : undefined;
  const words = (t: TestProject, by: number) => [t.assetClass, ...(by > 0 ? [t.pool ?? ""] : []), ...(by > 1 ? [`FY${t.commissioningFY}`] : []), ...(by > 2 ? [t.classGroup] : [])].filter(Boolean).join(", ");
  const label = (t: TestProject) => { for (let by = 0; ; by++) if (by > 2 || list.filter((x) => words(x, by) === words(t, by)).length === 1) return `${name}${PART}${words(t, by)}`; };
  return list.map((t, i) => {
    const own = i === 0 && !taken, filedHere = own && follows, opex = text(theirs?.["Opex a year"]), escalator = text(theirs?.["Opex escalator"]);
    return {
      ...t, project: own ? name : label(t), spend: t.spend.sort((a, b) => a.fy - b.fy),
      ...(i === 0 && !filedHere && num(opex) > 0 ? { opexAYear: new Decimal(opex).toFixed(), ...(escalator ? { opexEscalator: escalator } : {}) } : {}),
      ...(!filedHere && revaluation ? { revaluation } : {}),
    };
  });
}

/** What the page reads the projects that are not the scenario's own from. */
export interface OtherArgs { trial: Trial; tried: ProjectRegister | null; own: ProjectRegister; other: ProjectRegister | null; shown: string; against: string | null; capex: Table | undefined; classes: Table | undefined; model: ModelState }

/**
 * UI-PG-PROJ-010, 012: the projects typed on the page, then those only the compared scenario has and those brought in from
 * another, each with the trial's figures once they are in and, while it is out, those it has where it is from.
 */
export function otherRows(a: OtherArgs): ProjectRow[] {
  const known = knownProjects(a.capex), held = testsByProject(a.trial, known), plans = planOf(a.capex), mine = new Set(a.own.lines.map((l) => l.project));
  const lives = new Map((a.classes?.rows ?? []).map((r) => [classKey(r), text(r["Life years"])])), theirs = new Map((a.other?.lines ?? []).filter((l) => !mine.has(l.project)).map((l) => [l.project, l]));
  const row = (kind: "test" | "other", name: string): ProjectRow => {
    const tests = held.get(name) ?? [], from = theirs.get(name), full = (from && testsFrom(a.capex, a.against!, from, a.shown, a.model)) || tests, off = !tests.length;
    const asHeld = off ? null : testLine(name, tests, "", lives), ran = a.tried?.lines.filter((l) => tests.some((t) => t.project === l.project)) ?? [];
    const own: JoinedLine = { ...(from ?? asHeld!), plan: kind === "test" ? YOURS : from?.plan || plans(name) || "No plan" }, now = ran.length ? joinLines(name, ran, own.plan) : asHeld ?? own;
    const { code, name: title } = projectCode(name), there = a.against && a.other ? (off ? `Only in ${a.against}` : differsWords(asHeld!, from)) : null;
    return { kind, name, names: tests.map((t) => t.project), code, title, plan: own.plan, own, spend: (asHeld ?? own).spend, opens: opensWords((asHeld ?? own).commissioned), spent: (asHeld ?? own).spent, adds: now.perPassenger, change: {}, off, part: !off && tests.length < full.length, tests: full, changed: "", differs: there };
  };
  return [...[...held.keys()].filter((n) => !known.has(n)).map((n) => row("test", n)), ...[...new Set([...theirs.keys(), ...[...held.keys()].filter((n) => known.has(n))])].map((n) => row("other", n))];
}

/**
 * UI-PG-PROJ-002, 010, 012: every row in the table's order: those typed on the page first, then the plans by the project that
 * adds most, the scenario's own before those it lacks. Ticking moves no row.
 */
export function arranged(own: readonly ProjectRow[], others: readonly ProjectRow[], periods: readonly string[]): ProjectRow[] {
  const typed = others.filter((r) => r.kind === "test"), rest = others.filter((r) => r.kind !== "test"), size = new Map([...own, ...rest].map((r) => [r, most(r.own, periods)]));
  const plans = new Map<string, number>();
  for (const [r, v] of size) plans.set(r.plan, r.plan === YOURS ? Infinity : Math.max(plans.get(r.plan) ?? 0, v));
  return [...typed, ...[...plans].sort((a, b) => (a[1] === b[1] ? 0 : b[1] - a[1])).flatMap(([plan]) => [...own.filter((r) => r.plan === plan), ...rest.filter((r) => r.plan === plan).sort((a, b) => size.get(b)! - size.get(a)!)])];
}

/** UI-PG-PROJ-004, 010, 012: the trial with these rows all in or all out: a project of its own ticked, one of another scenario brought in, one typed taken off. */
export function withRows(trial: Trial, rows: readonly ProjectRow[], on: boolean): Trial {
  const own = withProjects(trial, rows.filter((r) => r.kind === "own").flatMap((r) => r.names), on);
  return rows.filter((r) => r.kind !== "own").reduce((t, r) => {
    const gone = new Set([...r.names, ...r.tests.map((x) => x.project)]);
    return on ? { ...t, tests: [...t.tests, ...r.tests.filter((x) => !t.tests.some((y) => y.project === x.project))] } : { ...t, tests: t.tests.filter((x) => !gone.has(x.project)) };
  }, own);
}

/** The rows a plan's tick stands for: those in the scenario or brought in, or where there are none all it could bring in. */
export const counted = (rows: readonly ProjectRow[]): ProjectRow[] => rows.filter((r) => r.kind !== "other" || !r.off);
const projects = (n: number) => `${n} project${n === 1 ? "" : "s"}`;
/** UI-PG-PROJ-012: how many projects are in, and how many more only the compared scenario has: "93 projects, 11 more in Last plan". */
export function countWords(rows: readonly ProjectRow[], against: string | null): string {
  const mine = counted(rows), on = mine.filter((r) => !r.off).length, more = rows.length - mine.length;
  return [mine.length ? (on === mine.length ? projects(on) : `${on} of ${projects(mine.length)}`) : "", more ? (mine.length ? `${more} more in ${against}` : `${projects(more)} only in ${against}`) : ""].filter(Boolean).join(", ");
}

/** UI-PG-PROJ-008: a new project as it is typed: money in $ million, years as "2029". */
export interface TestForm {
  name: string;
  cost: string;
  opens: string;
  /** Years its cost is spread over, ending in the year it opens. */
  built: string;
  /** "Class group / Asset class". */
  kind: string;
  pool: string;
  /** Whether the reader chose who pays; until then it follows the kind of asset. */
  poolChosen: boolean;
  running: string;
}
export type FormProblems = Partial<Record<"name" | "cost" | "opens" | "built" | "kind" | "running", string>>;
export interface TestChoices {
  years: readonly number[];
  kinds: readonly { group: string; items: readonly { id: string; name: string }[] }[];
  pools: readonly string[];
  /** The model's first year: money before it is in no price. */
  first: number;
  /** Who pays for most projects of a kind of asset. */
  poolFor: (kind: string) => string;
  blank: (trial: Trial) => TestForm;
  /** Names no new project may have: those of every scenario, and of the projects file. */
  taken: readonly string[];
}

/** What is used by most projects, each project counted once; the first of `all` where none is. */
function commonest(rows: Table["rows"], of: (r: Table["rows"][number]) => string, all: readonly string[]): string {
  const by = new Map<string, Set<string>>(all.map((x) => [x, new Set<string>()]));
  for (const r of rows) by.get(of(r))?.add(text(r.Project));
  return [...by].reduce<[string, number]>((a, [k, v]) => (v.size > a[1] ? [k, v.size] : a), [all[0] ?? "", 0])[0];
}

/**
 * UI-PG-PROJ-008: what a new project can be, and what the form starts on: $10 million over two years, opening in the first
 * year whose price is neither set nor past, of the kind of asset most projects are, paid for as most of that kind are.
 */
export function testChoices(results: Readonly<Record<string, Table>>, model: ModelState, shown: string, periods: readonly { period: string; years: readonly string[] }[], actuals: readonly string[] = []): TestChoices {
  const capex = results["input:capex"], rows = capex?.rows ?? [], mine = rows.filter((r) => text(r.Version) === shown && num(text(r.Amount)) !== 0);
  const classes = results["input:asset_classes"]?.rows ?? [], names = new Set(classes.map(classKey));
  // A class the engine made for one project's own life is that project's, not a kind to choose.
  const offered = classes.filter((r) => { const own = / \((?:test, )?\d+ years\)$/.exec(classKey(r)); return !own || !names.has(classKey(r).slice(0, own.index)); });
  const groups = [...new Set(offered.map((r) => text(r["Class group"])))].map((group) => ({ group, items: offered.filter((r) => text(r["Class group"]) === group).map((r) => ({ id: classKey(r), name: `${text(r["Asset class"])}${text(r["Life years"]) ? `, ${text(r["Life years"])} years` : ""}` })) }));
  const pools = [...new Set([...rows, ...(results["input:opex"]?.rows ?? [])].map((r) => text(r.Pool)).filter(Boolean))].sort();
  const years = periods.flatMap((p) => p.years).map(fyOf), set = (results.prices?.rows ?? []).filter((r) => text(r.Version) === shown), past = new Set(actuals);
  const open = periods.flatMap((p) => p.years).find((fy) => { const own = set.filter((r) => text(r.FY) === fy); return !past.has(fy) && !(own.length && own.every((r) => text(r.Locked) === "Yes")); });
  const modelled = (results.project_impacts?.rows ?? []).map((r) => fyOf(r.FY)), first = Number(model.settings.firstFY ?? NaN) || (modelled.length ? modelled.reduce((a, b) => Math.min(a, b)) : years[0] ?? 0);
  const poolFor = (kind: string) => { const same = (rs: Table["rows"]) => rs.filter((r) => classKey(r) === kind && text(r.Pool)), here = same(mine), any = here.length ? here : same(rows); return commonest(any.length ? any : mine, (r) => text(r.Pool), pools); };
  const taken = [...new Set([...rows, ...(model.datasets.projects?.rows ?? [])].map((r) => text(r.Project)).filter(Boolean))];
  const kind = commonest(mine.length ? mine : rows, classKey, offered.map(classKey));
  return {
    years, kinds: groups, pools, first, poolFor, taken,
    blank: (trial) => {
      const used = new Set([...taken, ...trial.tests.map((t) => t.project)].map((n) => n.toLowerCase())), named = (i: number) => (i > 1 ? `Test project ${i}` : "Test project");
      let i = 1; while (used.has(named(i).toLowerCase())) i++;
      return { name: named(i), cost: "10", opens: String(open ? fyOf(open) : years[years.length - 1] ?? ""), built: "2", kind, pool: poolFor(kind), poolChosen: false, running: "" };
    },
  };
}

const BUILT = [1, 2, 3, 4, 5];
/** UI-PG-PROJ-008: the years a project can be built over. */
export const BUILT_OVER: readonly { id: string; name: string }[] = BUILT.map((n) => ({ id: String(n), name: `${n} year${n === 1 ? "" : "s"}` }));
/** "12.5", "$12.5m" or "1,200" as an exact number of $ million; null where it is not an amount. */
function amount(typed: string): Decimal | null {
  const t = typed.replace(/[\s,$]/g, "").replace(/m$/i, "");
  return /^(\d+\.?\d*|\.\d+)$/.test(t) ? new Decimal(t) : null;
}

/**
 * UI-PG-PROJ-008, 009: the test project a form describes, or what is wrong with each field in plain words. The cost is spread
 * evenly, to the dollar, over the years that end in the year it opens, the last taking what is left over.
 */
export function readTest(form: TestForm, choices: Pick<TestChoices, "first" | "taken">, others: readonly string[] = []): { project: TestProject | null; problems: FormProblems } {
  const problems: FormProblems = {}, name = form.name.trim(), cost = amount(form.cost), running = form.running.trim() ? amount(form.running) : new Decimal(0), opens = Number(form.opens), built = Number(form.built), taken = [...choices.taken, ...others];
  const big = (v: Decimal) => `That is $${v.toNumber().toLocaleString("en-NZ")} million. Write it in millions.`;
  if (!name) problems.name = "Give it a name.";
  else if (taken.some((t) => t.toLowerCase() === name.toLowerCase())) problems.name = `There is already a project called ${name}.`;
  else if (name.includes(PART)) problems.name = `Use a name without a \u201c${PART.trim()}\u201d.`;
  if (!form.cost.trim()) problems.cost = "Give its cost.";
  else if (!cost) problems.cost = "Write a number, like 12.5.";
  else if (cost.lt("0.001")) problems.cost = "The cost must be more than zero.";
  else if (cost.gte(10000)) problems.cost = big(cost);
  if (!running) problems.running = "Write a number, or leave it empty.";
  else if (running.gte(10000)) problems.running = big(running);
  if (!opens) problems.opens = "Choose a year.";
  else if (opens - built + 1 < choices.first) problems.built = `Work would start in FY${opens - built + 1}, but the model starts in FY${choices.first}.`;
  if (!form.kind) problems.kind = "Choose a kind of asset.";
  if (Object.keys(problems).length) return { project: null, problems };
  const total = cost!.times(1000), each = total.div(built).toDecimalPlaces(3, Decimal.ROUND_DOWN), spend = Object.fromEntries(Array.from({ length: built }, (_, i) => [opens - built + 1 + i, (i === built - 1 ? total.minus(each.times(built - 1)) : each).toFixed()]));
  const read = formProject({ ...blankForm(form.kind, form.pool), name, spend, commissioned: String(opens), opex: running!.isZero() ? "" : running!.times(1000).toFixed() }, taken);
  return { project: read.project, problems: read.project ? {} : { name: read.problems.join(". ") } };
}

/** UI-PG-PROJ-010: the form a test project was typed in, filled in again. */
export function formOf(t: TestProject): TestForm {
  const spent = t.spend.reduce((a, s) => a.plus(s.amount), new Decimal(0));
  return { name: t.project, cost: spent.div(1000).toFixed(), opens: String(t.commissioningFY), built: String(t.spend.length), kind: `${t.classGroup} / ${t.assetClass}`, pool: t.pool ?? "", poolChosen: true, running: t.opexAYear ? new Decimal(t.opexAYear).div(1000).toFixed() : "" };
}
