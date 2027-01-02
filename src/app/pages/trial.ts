/**
 * The trial (UI-PG-007 to 010, 016, 017, 050, 051): every change made on the pages, priced together as one mixed run beside the model, listed
 * one chip a change, and read back as a price per pricing period. Pure; its averages are for reading only, exact
 * figures stay the engine's.
 */
import { Decimal } from "../../calc/decimal.js";
import { resolveVersion, VERSION_COLUMN } from "../../calc/versions.js";
import type { CapexEdit, RunMix, TestProject } from "../../contracts/run.js";
import type { ModelState } from "../../contracts/state.js";
import type { Cell, Table } from "../../contracts/table.js";
import { centsOf } from "./figure.js";
import { hasOwnTilt, TILT_STEADY, tiltMixes, type TiltSteady } from "../next.js";
import { pricedYears, TRIAL, trialMix as growthMix, trialName as growthName, type Growth } from "../tryIt.js";

/** A change to one project: out, moved by whole years (later is above zero), or its cost changed by so many %. */
export interface ProjectChange { off?: true; later?: number; size?: number }
/** UI-PG-050: a project another scenario has, brought into this one: the test projects that stand for it, as it has it there, and what is then changed about it. */
export interface Brought { from: string; tests: readonly TestProject[]; later?: number; size?: number }
/** How the price moves over time: each period follows its own costs, or is smoothed with something kept level. */
export type PricePath = { kind: "none" } | { kind: "overall" | "asset"; steady: TiltSteady };

export interface Trial {
  /** Passenger growth by year, in % (tryIt.ts). */
  growth: Growth;
  /** All running costs, in % more or less. */
  costs: number;
  /** One division's running costs, in % more or less. */
  divisions: Readonly<Record<string, number>>;
  /** UI-PG-COST-009: divisions taken out whole. What each was changed by stays in `divisions`, for when it is put back. */
  out?: readonly string[] | undefined;
  projects: Readonly<Record<string, ProjectChange>>;
  /** Projects typed on the page. */
  tests: readonly TestProject[];
  /** Projects brought in from another scenario, by name. */
  brought: Readonly<Record<string, Brought>>;
  /** Null: as the scenario has it. */
  path: PricePath | null;
  /** The return allowed (WACC), in percentage points more or less. */
  wacc: number;
}

export const emptyTrial: Trial = { growth: {}, costs: 0, divisions: {}, projects: {}, tests: [], brought: {}, path: null, wacc: 0 };

const without = <T,>(of: Readonly<Record<string, T>>, key: string): Record<string, T> => Object.fromEntries(Object.entries(of).filter(([k]) => k !== key));

/** A trial with one project changed (UI-PG-007); a change of nothing takes the project's entry out. */
export function setProject(trial: Trial, project: string, change: ProjectChange): Trial {
  const kept: ProjectChange = { ...(change.off ? { off: true as const } : {}), ...(change.later ? { later: change.later } : {}), ...(change.size ? { size: change.size } : {}) };
  return { ...trial, projects: Object.keys(kept).length ? { ...trial.projects, [project]: kept } : without(trial.projects, project) };
}
/** UI-PG-050: a trial with a project brought in, or changed once it is (whole years later, % of cost); null takes it out, in all its parts. */
export function setBrought(trial: Trial, project: string, to: Brought | null): Trial {
  const { later, size, ...kept } = to ?? { from: "", tests: [] };
  return { ...trial, brought: to ? { ...trial.brought, [project]: { ...kept, ...(later ? { later } : {}), ...(size ? { size } : {}) } } : without(trial.brought, project) };
}
/** UI-PG-050: the test projects a run takes for a project brought in: moved and resized as the engine moves and resizes a scenario's own (CALC-WHATIF-001), its running cost kept. */
export function broughtTests(b: Brought): TestProject[] {
  const later = b.later ?? 0, by = new Decimal(String(b.size ?? 0)).div(100).plus(1);
  return b.tests.map((t) => (later || b.size ? { ...t, commissioningFY: t.commissioningFY + later, spend: t.spend.map((s) => ({ fy: s.fy + later, amount: new Decimal(s.amount).times(by).toFixed() })) } : t));
}
/** A trial with one division's running costs changed (UI-PG-007); 0% takes its entry out. */
export const setDivision = (trial: Trial, division: string, percent: number): Trial => ({ ...trial, divisions: percent ? { ...trial.divisions, [division]: percent } : without(trial.divisions, division) });
/** UI-PG-COST-009: a trial with one division taken out whole, or put back as it was changed before. */
export function setOut(trial: Trial, division: string, out: boolean): Trial {
  const { out: was = [], ...rest } = trial, list = [...was.filter((d) => d !== division), ...(out ? [division] : [])];
  return list.length ? { ...rest, out: list } : rest;
}
/** Whether a division is out of the trial: taken out, or cut by all of its cost. */
export const isOut = (trial: Trial, division: string): boolean => !!trial.out?.includes(division) || trial.divisions[division] === -100;

const word = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
/** UI-PG-RULE-001: how the scenario's own price moves: one of the answers, or null for a mix none of them describes. */
export function ownPath(parameters: Table | undefined, version: string): PricePath | null {
  if (!hasOwnTilt(parameters, version)) return { kind: "none" };
  const own = (parameters?.rows ?? []).filter((r) => word(r.Version) === version && Number(r.Value) && /^(Tilt($|:)|Overall tilt:|Asset tilt:|Asset profile:)/.test(word(r.Parameter)));
  const m = own.length === 1 ? /^(Overall|Asset) tilt: (.+)$/.exec(word(own[0]!.Parameter)) : null, steady = TILT_STEADY.find((s) => s === m?.[2]);
  return m && steady ? { kind: m[1] === "Overall" ? "overall" : "asset", steady } : null;
}
/** UI-PG-017: a trial with its price path taken out where that is the scenario's own way, which changes nothing; otherwise the same trial. */
export function tidyTrial(trial: Trial, own: PricePath | null): Trial {
  const { path } = trial;
  return path && own && path.kind === own.kind && (path.kind === "none" || own.kind === "none" || path.steady === own.steady) ? { ...trial, path: null } : trial;
}

/** The plan and group the engine files every test project under (CALC-SANDBOX-002). */
export const WHAT_IF = "What-if", TEST_GROUP = "Test projects";
/** Between a project's name and the kind of asset, in the name of one of its parts. */
export const PART = " \u00b7 ";
/** The project a part belongs to; any other name as it is. */
export const wholeName = (name: string): string => { const at = name.lastIndexOf(PART); return at > 0 ? name.slice(0, at) : name; };
const isTestRow = (r: Table["rows"][number]) => word(r.Plan) === WHAT_IF || word(r.Group) === TEST_GROUP;
/** The plan a project has in the scenario it is from; null where it was typed on the page. */
export function planOf(capex: Table | undefined): (project: string) => string | null {
  const plans = new Map<string, string>();
  for (const r of capex?.rows ?? []) if (!isTestRow(r) && !plans.has(word(r.Project))) plans.set(word(r.Project), word(r.Plan));
  return (project) => plans.get(project) ?? null;
}

/** Each project of a scenario and the plan it is in ("" for none), for telling a whole plan left out from its projects (UI-PG-016). */
export type ProjectPlans = ReadonlyMap<string, string>;
/** UI-PG-016: a scenario's projects and their plans, from the priced projects (`project_impacts`) where they are in, else its capex rows; one brought in and kept is in the plan it came from. */
export function projectPlans(results: Readonly<Record<string, Table | undefined>>, version: string): ProjectPlans {
  const from = planOf(results["input:capex"]), plan = (r: Table["rows"][number]) => (isTestRow(r) ? from(wholeName(word(r.Project))) ?? "" : word(r.Plan));
  const of = (table: Table | undefined) => new Map((table?.rows ?? []).flatMap((r) => (word(r.Version) === version && word(r.Project) ? [[word(r.Project), plan(r)] as const] : [])));
  const priced = of(results.project_impacts);
  return priced.size ? priced : of(results["input:capex"]);
}

/** What else the changes are told from, to say several as one (UI-PG-050). */
export interface ChipContext {
  /** The shown scenario's projects that are parts of one brought in and kept, each with the whole's name. */
  parts?: ReadonlyMap<string, string>;
  /** Every project another scenario has and the shown one lacks, by plan. */
  lacked?: (from: string) => ReadonlyMap<string, readonly string[]>;
}
/** UI-PG-050: that context, from the results. */
export function chipContext(results: Readonly<Record<string, Table | undefined>>, shown: string): ChipContext {
  const capex = results["input:capex"], rows = (results.project_impacts ?? capex)?.rows ?? [], made = new Map<string, ReadonlyMap<string, readonly string[]>>();
  const names = (version: string) => new Set(rows.filter((r) => word(r.Version) === version && word(r.Project)).map((r) => (isTestRow(r) ? wholeName(word(r.Project)) : word(r.Project))));
  return {
    parts: new Map(rows.filter((r) => word(r.Version) === shown && isTestRow(r)).map((r) => [word(r.Project), wholeName(word(r.Project))])),
    lacked: (from) => {
      const has = made.get(from);
      if (has) return has;
      const mine = names(shown), plans = planOf(capex), out = new Map<string, string[]>();
      for (const p of names(from)) { const plan = plans(p); if (plan && !mine.has(p)) out.set(plan, [...(out.get(plan) ?? []), p]); }
      made.set(from, out);
      return out;
    },
  };
}

/** One change of the trial in words, and the trial without it (UI-PG-008); `short` is how a kept scenario is named for it, where that is not the label. */
export interface TrialChip { key: string; label: string; short?: string; without: Trial }

const figure = (v: number) => String(Number(v.toFixed(2)));
const signed = (v: number) => `${v > 0 ? "+" : ""}${figure(v)}`;
const years = (n: number) => `${n} year${n === 1 ? "" : "s"}`;
const LEVEL: Readonly<Record<TiltSteady, string>> = { "Real price": "", Price: ", dollar price level", Revenue: ", revenue level" };
function pathWords(p: PricePath): string {
  return p.kind === "none" ? "following costs each period" : `smooth ${p.kind === "overall" ? "over all periods" : "asset by asset"}${LEVEL[p.steady]}`;
}
/** A project moved or resized, in words: "1 year later, 80% of its cost"; "" for neither. */
export const changeWords = (c: Pick<ProjectChange, "later" | "size">): string =>
  [c.later ? `${years(Math.abs(c.later))} ${c.later > 0 ? "later" : "earlier"}` : "", c.size ? `${figure(100 + c.size)}% of its cost` : ""].filter(Boolean).join(", ");
function projectWords(name: string, c: ProjectChange): string | null {
  const words = changeWords(c);
  return c.off ? `Without ${name}` : words ? `${name} ${words}` : null;
}

/** UI-PG-016: the plans whose every project is out, each with its projects; one of a single project goes by the project. */
function plansOut(trial: Trial, plans: ProjectPlans | undefined, whole: (p: string) => string): Map<string, string[]> {
  const all = new Map<string, string[]>();
  for (const [project, plan] of plans ?? []) if (plan) all.set(plan, [...(all.get(plan) ?? []), project]);
  return new Map([...all].filter(([, list]) => new Set(list.map(whole)).size > 1 && list.every((p) => trial.projects[p]?.off)));
}

/** UI-PG-050: the projects brought in, a chip each; where a plan's every project the shown scenario lacks is in, one for all of them and one for each that is then moved or resized. */
function broughtChips(trial: Trial, plans: ProjectPlans | undefined, lacked: ChipContext["lacked"]): TrialChip[] {
  const all = Object.entries(trial.brought), said = new Set<string>(), here = new Set(plans?.values());
  return all.flatMap(([name, b]): TrialChip[] => {
    const [plan, list] = [...(lacked?.(b.from) ?? [])].find(([, of]) => of.length > 1 && of.includes(name) && of.every((p) => trial.brought[p]?.from === b.from)) ?? [], words = changeWords(b);
    if (!plan || !list) return [{ key: `brought:${name}`, label: `With ${name}, from ${b.from}${words ? `, ${words}` : ""}`, short: `With ${name}${words ? ` ${words}` : ""}`, without: setBrought(trial, name, null) }];
    const own: TrialChip[] = words ? [{ key: `brought:${name}`, label: `${name} ${words}`, without: setBrought(trial, name, { from: b.from, tests: b.tests }) }] : [], key = `brought:${b.from}|${plan}`;
    if (said.has(key)) return own;
    said.add(key);
    const gone = new Set(list), what = here.has(plan) ? `${list.length} more of ${plan}` : plan;
    return [{ key, label: `With ${what}, from ${b.from}${here.has(plan) ? "" : ` (${list.length} projects)`}`, short: `With ${what}`, without: { ...trial, brought: Object.fromEntries(all.filter(([p]) => !gone.has(p))) } }, ...own];
  });
}

/**
 * UI-PG-008, UI-PG-016, UI-PG-050: one chip per change, in plain words, each with the trial as it is once the change is taken
 * off. Given the scenario's plans, one with every project out is a single change; given the context too, so are the
 * parts of one project and a whole plan brought in.
 */
export function trialChips(trial: Trial, plans?: ProjectPlans, context: ChipContext = {}): TrialChip[] {
  const whole = (p: string) => context.parts?.get(p) ?? p, drop = (names: ReadonlySet<string>): Trial => ({ ...trial, projects: Object.fromEntries(Object.entries(trial.projects).filter(([k]) => !names.has(k))) });
  const grown = Object.keys(trial.growth).length, out = plansOut(trial, plans, whole), said = new Set<string>();
  const projects = Object.entries(trial.projects).flatMap(([p, c]): TrialChip[] => {
    const plan = plans?.get(p) ?? "", all = out.get(plan);
    if (all) {
      if (said.has(plan)) return [];
      said.add(plan);
      return [{ key: `plan:${plan}`, label: `Without ${plan} (${new Set(all.map(whole)).size} projects)`, short: `Without ${plan}`, without: drop(new Set(all)) }];
    }
    const label = projectWords(whole(p), c);
    if (!label || said.has(`project:${label}`)) return [];
    said.add(`project:${label}`);
    return [{ key: `project:${whole(p)}`, label, without: drop(new Set(Object.keys(trial.projects).filter((k) => whole(k) === whole(p) && projectWords(whole(k), trial.projects[k]!) === label))) }];
  });
  return [
    ...(grown ? [{ key: "growth", label: `Passengers: your growth (${years(grown)})`, without: { ...trial, growth: {} } }] : []),
    ...(trial.costs ? [{ key: "costs", label: `Running costs ${signed(trial.costs)}%`, without: { ...trial, costs: 0 } }] : []),
    // A division taken out is one change; what it was changed by before waits under it, and is back when it is put back.
    ...(trial.out ?? []).map((d) => ({ key: `out:${d}`, label: `Without ${d}`, without: setOut(trial, d, false) })),
    ...Object.entries(trial.divisions).flatMap(([d, v]) => (v && !trial.out?.includes(d) ? [{ key: `division:${d}`, label: `${d} ${signed(v)}%`, without: setDivision(trial, d, 0) }] : [])),
    ...projects,
    ...trial.tests.map((t, i) => ({ key: `test:${t.project}`, label: `Test: ${t.project}`, without: { ...trial, tests: trial.tests.filter((_, j) => j !== i) } })),
    ...broughtChips(trial, plans, context.lacked),
    ...(trial.path ? [{ key: "path", label: `Price path: ${pathWords(trial.path)}`, without: { ...trial, path: null } }] : []),
    ...(trial.wacc ? [{ key: "wacc", label: `Return ${signed(trial.wacc)} points`, without: { ...trial, wacc: 0 } }] : []),
  ];
}

/** Whether a trial changes nothing (UI-PG-007). */
export const isEmpty = (trial: Trial): boolean => trialChips(trial).length === 0;

/** A % as the exact decimal string a run takes: 5 is "0.05". */
const share = (percent: number) => new Decimal(String(percent)).div(100);
const scaled = (v: Cell, by: Decimal): Cell => {
  if (v === null || String(v).trim() === "") return v;
  const d = new Decimal(String(v)).times(by);
  return typeof v === "number" ? Number(d.toString()) : d.toString();
};

/** The version's own opex rows with each changed division's Amount scaled. */
function divisionOpex(model: ModelState, version: string, divisions: Trial["divisions"], out: readonly string[] = []): Table["rows"] {
  const opex = model.datasets.opex;
  if (!opex) throw new Error("The model has no running costs to change");
  const { versions } = model.datasets, tagged = opex.columns.some((c) => c.name === VERSION_COLUMN);
  // With no versions list none has a parent, so a version's rows are those that name it.
  const rows = !tagged ? opex.rows : versions ? resolveVersion(opex, versions, version).rows : opex.rows.filter((r) => String(r.Version) === version);
  return rows.map((r) => { const by = out.includes(String(r.Division)) ? -100 : divisions[String(r.Division)]; return by ? { ...r, Amount: scaled(r.Amount ?? null, share(by).plus(1)) } : r; });
}

/**
 * UI-PG-051: the test projects of a run. The projects file goes by name alone, for every scenario, so a name typed here that
 * some scenario has since taken would share a running cost with it, or have the run fail: that is refused, in plain
 * words. A part brought in takes the running cost the file has for it where it is the same.
 */
function testProjects(model: ModelState, version: string, trial: Trial): TestProject[] {
  const low = (v: unknown) => word(v).toLowerCase(), filed = (model.datasets.projects?.rows ?? []).filter((r) => !word(r.Version) || word(r.Version) === version);
  const taken = new Set([...(model.datasets.capex?.rows ?? []), ...(model.datasets.projects?.rows ?? [])].map((r) => low(r.Project)));
  const clash = (name: string) => new Error(`Another scenario already has a project called \u201c${name}\u201d, so this one needs another name.`);
  for (const t of trial.tests) if (taken.has(low(t.project))) throw clash(t.project);
  return [...trial.tests, ...Object.values(trial.brought).flatMap(broughtTests).map((t) => {
    const at = t.opexAYear === undefined ? undefined : filed.find((r) => low(r.Project) === low(t.project));
    if (!at) return t;
    if (!new Decimal(word(at["Opex a year"]) || "0").eq(t.opexAYear!) || word(at["Opex escalator"]) !== (t.opexEscalator ?? "")) throw clash(t.project);
    const { opexAYear: _a, opexEscalator: _e, ...rest } = t;
    return rest;
  })];
}

/**
 * UI-PG-009: every change of the trial as one mixed run on the version, each made the way the classic pages make it; null
 * when nothing is changed. The engine takes the division rows first, then the price path, the costs and return, the
 * projects, the growth and the test projects.
 */
export function trialMix(model: ModelState, version: string, trial: Trial, label: string = TRIAL): RunMix | null {
  if (isEmpty(trial)) return null;
  const growth = growthMix(version, trial.growth)?.growth;
  const capex: CapexEdit[] = Object.entries(trial.projects).filter(([p, c]) => projectWords(p, c)).sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, c]) => ({
    column: "Project", name,
    ...(c.off ? { remove: true } : { ...(c.later ? { shiftYears: c.later } : {}), ...(c.size ? { scale: share(c.size).plus(1).toFixed() } : {}) }),
  }));
  const divisions = Object.values(trial.divisions).some(Boolean) || !!trial.out?.length, tests = testProjects(model, version, trial);
  const path = trial.path && tiltMixes(version, trial.path.kind === "none" ? "own" : trial.path.kind, trial.path.kind === "none" ? "Real price" : trial.path.steady).at(-1)!.switch;
  return {
    base: version, label,
    ...(divisions ? { tables: { opex: { version, rows: divisionOpex(model, version, trial.divisions, trial.out) } } } : {}),
    ...(path ? { switch: path } : {}),
    ...(trial.costs || trial.wacc ? { shift: { ...(trial.costs ? { opex: share(trial.costs).toFixed() } : {}), ...(trial.wacc ? { wacc: share(trial.wacc).toFixed() } : {}) } } : {}),
    ...(capex.length ? { capex } : {}),
    ...(growth ? { growth } : {}),
    ...(tests.length ? { testProjects: tests } : {}),
  };
}

/** UI-PG-058: the scenario priced alone with nothing changed: the run a trial's answer is checked against. */
/**
 * UI-PG-062: what went wrong, as words a reader can act on. What a validator or the engine writes for itself (a list of issues,
 * a path into the data) is not shown.
 */
export const COULD_NOT_PRICE = "These changes could not be priced. Take the last one back and try another.";
export const plainError = (message: string | null): string | null =>
  message === null ? null : /^\s*[[{]|"code"\s*:|invalid_type|ZodError|\bat\s+\S+\s+\(/.test(message) ? COULD_NOT_PRICE : message;

export const aloneMix = (version: string): RunMix => ({ base: version, label: TRIAL });

/**
 * UI-PG-058: whether a run of the scenario alone gives the prices the model has for it, year by year. Where it does not, the
 * scenario's prices also depend on another's (prices it has already charged, amounts being settled between the two), which a
 * run of one scenario does not hold: the difference would be put down to whatever was changed.
 */
export function pricesAlone(average: Table | undefined, version: string, alone: Table | null | undefined): boolean {
  const own = pricedYears(average, version), theirs = new Map(pricedYears(alone ?? undefined, TRIAL).map((p) => [p.fy, p.price]));
  return own.length > 0 && own.length === theirs.size && own.every((p) => { const t = theirs.get(p.fy); return t !== undefined && Math.abs(t - p.price) < 1e-6; });
}

/**
 * UI-PG-058: what the model itself says a scenario's prices depend on beside its own inputs: it is what happened against
 * another (an outturn: that one's prices at first, and the difference settled), or it is charged another's prices up to a year.
 * A run of one scenario holds neither, so it cannot say what a change to such a scenario does. Null for a scenario priced
 * on its own inputs alone.
 */
export interface Depends { on: string; how: "outturn" | "charged"; to: string }
export function dependsOn(versions: Table | undefined, version: string): Depends | null {
  const row = versions?.rows.find((r) => word(r.Version) === version);
  if (!row) return null;
  const on = word(row["Compare with"]), to = word(row["Charged to"]);
  if (word(row.Status) === "Outturn") return { on, how: "outturn", to: "" };
  return to ? { on, how: "charged", to: to.replace(/^\s*(?:FY)?\s*(\d{4})\s*$/i, "FY$1") } : null;
}

/**
 * UI-PG-058: why no change can be tried on a scenario, in plain words, naming the scenario its prices depend on: from what
 * the model says of it (`dependsOn`), else what a run of it alone showed.
 */
export function cannotTry(versions: Table | undefined, version: string): string {
  const d = dependsOn(versions, version), other = d?.on || word(versions?.rows.find((r) => word(r.Version) === version)?.["Compare with"]) || "another scenario";
  if (d?.how === "outturn") return `A change cannot be tried on ${version} here yet. It is what happened against ${other}: it is charged that scenario's prices at first, and the difference is settled between the two.`;
  if (d?.how === "charged") return `A change cannot be tried on ${version} here yet. It is charged the prices of ${other} up to ${d.to}.`;
  return `A change cannot be tried on ${version} here yet. Its prices also depend on ${other}: prices already charged, or amounts settled between the two.`;
}
/**
 * UI-PG-058: the one decision every page goes by: null where a change to the scenario can be priced in a run of its own, else
 * why not. A trial, a project's own effect, keeping, and the steps between two scenarios all ask this, so none says more
 * than another.
 */
export const barredFrom = (versions: Table | undefined, version: string): string | null => (dependsOn(versions, version) ? cannotTry(versions, version) : null);
/** UI-PG-MOVED-007: why the steps between two scenarios are not given, where either cannot be priced in a run of its own. */
export function cannotStep(versions: Table | undefined, from: string, to: string): string | null {
  const at = [from, to].find((v) => dependsOn(versions, v));
  if (!at) return null;
  const d = dependsOn(versions, at)!, other = d.on || "another scenario";
  return d.how === "outturn"
    ? `The steps between these cannot be worked out here yet. ${at} is what happened against ${other}, and is charged that scenario's prices at first.`
    : `The steps between these cannot be worked out here yet. ${at} is charged the prices of ${other} up to ${d.to}.`;
}

/** One pricing period of the shown scenario: its average price per passenger, the trial's and the compared scenario's. */
export interface AnswerRow { period: string; years: string; shown: number; tried: number | null; against: number | null }

/** A scenario's pricing periods with the years priced in each, in order (UI-PG-010). */
export function pricedPeriods(average: Table | undefined, version: string): { period: string; years: string[] }[] {
  const out: { period: string; years: string[] }[] = [];
  for (const p of pricedYears(average, version)) {
    const at = out.find((x) => x.period === p.period);
    if (at) at.years.push(`FY${p.fy}`);
    else out.push({ period: p.period, years: [`FY${p.fy}`] });
  }
  return out;
}

/**
 * UI-PG-010: by pricing period of the shown scenario, its average price, the trial's (rows of version TRIAL) and the
 * compared scenario's over the same years; null where a year of the period has no price to take.
 */
export function answerRows(average: Table | undefined, shown: string, triedAverage: Table | null | undefined, against: string | null): AnswerRow[] {
  return pricedPeriods(average, shown).map(({ period, years: ys }) => ({
    period, years: ys.length > 1 ? `${ys[0]} to ${ys[ys.length - 1]}` : ys[0]!,
    shown: exactPrice(average, shown, ys) ?? 0, tried: exactPrice(triedAverage, TRIAL, ys), against: exactPrice(average, against, ys),
  }));
}

const filled = (v: unknown) => v !== null && v !== undefined && v !== "";
/**
 * UI-PG-067: a scenario's average price over some years, $ per passenger: the passenger charges' revenue over the passengers,
 * added up and divided in decimal, so a price on the half cent is written as the model has it and never a cent under. Null
 * where a year of them has no price.
 */
export function exactPrice(average: Table | null | undefined, version: string | null, years: readonly string[]): number | null {
  const price = version === null ? null : priceOver(average, version, years);
  return price === null ? null : Number(price.toString());
}
/** UI-PG-067: the same, as the exact decimal; `version` null takes every row, for a mixed run, which holds one scenario. */
export function priceOver(average: Table | null | undefined, version: string | null, years: readonly string[]): Decimal | null {
  if (!average || !years.length) return null;
  const want = new Set(years), rows = average.rows.filter((r) => (version === null || String(r.Version) === version) && want.has(String(r.FY)) && filled(r["Average price"]) && Number(r.Passengers));
  if (rows.length !== want.size) return null;
  const all = (of: (r: Table["rows"][number]) => Decimal) => rows.reduce((t, r) => t.plus(of(r)), new Decimal(0)), passengers = all((r) => new Decimal(String(r.Passengers)));
  // The table's own revenue ($000) where it gives it; else what each year's price and passengers make.
  const revenue = rows.every((r) => filled(r.Revenue)) ? all((r) => new Decimal(String(r.Revenue))).times(1000) : all((r) => new Decimal(String(r["Average price"])).times(String(r.Passengers)));
  return revenue.dividedBy(passengers);
}

/** The difference of two prices as they are shown, to the cent, so it always agrees with the figures beside it (UI-PG-011, UI-PG-060). */
export const priceGap = (from: number, to: number): number => (centsOf(to) - centsOf(from)) / 100;
/**
 * What a trial does to a price (UI-PG-011, UI-PG-060): the difference of the two prices as they are written. A move that takes the
 * price to another cent is a cent, however small it is; one that leaves the cent as it was is no change.
 */
export const priceStep = priceGap;

/** UI-PG-013: a name for the trial once kept that nothing else has: its one change, or "my changes". */
export function trialName(version: string, trial: Trial, taken: readonly string[], plans?: ProjectPlans, context?: ChipContext): string {
  const chips = trialChips(trial, plans, context), used = new Set(taken.map((t) => t.toLowerCase()));
  if (chips.length === 1 && chips[0]!.key === "growth") return growthName(version, taken);
  const only = chips.length === 1 ? chips[0]! : null;
  const said = only?.short ?? only?.label ?? "my changes", words = only && (/^(costs|path|wacc)$/.test(only.key) || /^With(out)? /.test(said)) ? said.replace(/^./, (c) => c.toLowerCase()) : said;
  const name = `${version}, ${words}`.slice(0, 110);
  for (let i = 1; ; i++) { const n = i === 1 ? name : `${name} ${i}`; if (!used.has(n.toLowerCase())) return n; }
}
