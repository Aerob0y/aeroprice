/**
 * The trial (UI-PG-007 to 010): every change made on the pages, priced together as one mixed run beside the model, listed
 * one chip a change, and read back as a price per pricing period. Pure; its averages are for reading only, exact
 * figures stay the engine's.
 */
import { Decimal } from "../../calc/decimal.js";
import { resolveVersion, VERSION_COLUMN } from "../../calc/versions.js";
import type { CapexEdit, RunMix, TestProject } from "../../contracts/run.js";
import type { ModelState } from "../../contracts/state.js";
import type { Cell, Table } from "../../contracts/table.js";
import { hasOwnTilt, TILT_STEADY, tiltMixes, type TiltSteady } from "../next.js";
import { periodChanges, pricedYears, TRIAL, trialMix as growthMix, trialName as growthName, type Growth } from "../tryIt.js";

/** A change to one project: out, moved by whole years (later is above zero), or its cost changed by so many %. */
export interface ProjectChange { off?: true; later?: number; size?: number }
/** How the price moves over time: each period follows its own costs, or is smoothed with something kept level. */
export type PricePath = { kind: "none" } | { kind: "overall" | "asset"; steady: TiltSteady };

export interface Trial {
  /** Passenger growth by year, in % (tryIt.ts). */
  growth: Growth;
  /** All running costs, in % more or less. */
  costs: number;
  /** One division's running costs, in % more or less. */
  divisions: Readonly<Record<string, number>>;
  projects: Readonly<Record<string, ProjectChange>>;
  tests: readonly TestProject[];
  /** Null: as the scenario has it. */
  path: PricePath | null;
  /** The return allowed (WACC), in percentage points more or less. */
  wacc: number;
}

export const emptyTrial: Trial = { growth: {}, costs: 0, divisions: {}, projects: {}, tests: [], path: null, wacc: 0 };

const without = <T,>(of: Readonly<Record<string, T>>, key: string): Record<string, T> => Object.fromEntries(Object.entries(of).filter(([k]) => k !== key));

/** A trial with one project changed (UI-PG-007); a change of nothing takes the project's entry out. */
export function setProject(trial: Trial, project: string, change: ProjectChange): Trial {
  const kept: ProjectChange = { ...(change.off ? { off: true as const } : {}), ...(change.later ? { later: change.later } : {}), ...(change.size ? { size: change.size } : {}) };
  return { ...trial, projects: Object.keys(kept).length ? { ...trial.projects, [project]: kept } : without(trial.projects, project) };
}
/** A trial with one division's running costs changed (UI-PG-007); 0% takes its entry out. */
export const setDivision = (trial: Trial, division: string, percent: number): Trial => ({ ...trial, divisions: percent ? { ...trial.divisions, [division]: percent } : without(trial.divisions, division) });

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

/** Each project of a scenario and the plan it is in ("" for none), for telling a whole plan left out from its projects (UI-PG-016). */
export type ProjectPlans = ReadonlyMap<string, string>;
/** UI-PG-016: a scenario's projects and their plans, from the priced projects (`project_impacts`) where they are in, else its capex rows. */
export function projectPlans(results: Readonly<Record<string, Table | undefined>>, version: string): ProjectPlans {
  const of = (table: Table | undefined) => new Map((table?.rows ?? []).flatMap((r) => (word(r.Version) === version && word(r.Project) ? [[word(r.Project), word(r.Plan)] as const] : [])));
  const priced = of(results.project_impacts);
  return priced.size ? priced : of(results["input:capex"]);
}

/** One change of the trial in words, and the trial without it (UI-PG-008). */
export interface TrialChip { key: string; label: string; without: Trial }

const figure = (v: number) => String(Number(v.toFixed(2)));
const signed = (v: number) => `${v > 0 ? "+" : ""}${figure(v)}`;
const years = (n: number) => `${n} year${n === 1 ? "" : "s"}`;
const LEVEL: Readonly<Record<TiltSteady, string>> = { "Real price": "", Price: ", dollar price level", Revenue: ", revenue level" };
function pathWords(p: PricePath): string {
  return p.kind === "none" ? "following costs each period" : `smooth ${p.kind === "overall" ? "over all periods" : "asset by asset"}${LEVEL[p.steady]}`;
}
function projectWords(name: string, c: ProjectChange): string | null {
  if (c.off) return `Without ${name}`;
  const parts = [c.later ? `${years(Math.abs(c.later))} ${c.later > 0 ? "later" : "earlier"}` : "", c.size ? `cost ${signed(c.size)}%` : ""].filter(Boolean);
  return parts.length ? `${name} ${parts.join(", ")}` : null;
}

/** UI-PG-016: the plans whose every project is out, each with its projects; one of a single project goes by the project. */
function plansOut(trial: Trial, plans: ProjectPlans | undefined): Map<string, string[]> {
  const all = new Map<string, string[]>();
  for (const [project, plan] of plans ?? []) if (plan) all.set(plan, [...(all.get(plan) ?? []), project]);
  return new Map([...all].filter(([, list]) => list.length > 1 && list.every((p) => trial.projects[p]?.off)));
}

/**
 * UI-PG-008, UI-PG-016: one chip per change, in plain words, each with the trial as it is once the change is taken off. Given
 * the scenario's plans, one with every project out is a single change.
 */
export function trialChips(trial: Trial, plans?: ProjectPlans): TrialChip[] {
  const grown = Object.keys(trial.growth).length, out = plansOut(trial, plans), said = new Set<string>();
  const projects = Object.entries(trial.projects).flatMap(([p, c]): TrialChip[] => {
    const plan = plans?.get(p) ?? "", whole = out.get(plan);
    if (whole) {
      if (said.has(plan)) return [];
      said.add(plan);
      const gone = new Set(whole);
      return [{ key: `plan:${plan}`, label: `Without ${plan} (${whole.length} projects)`, without: { ...trial, projects: Object.fromEntries(Object.entries(trial.projects).filter(([k]) => !gone.has(k))) } }];
    }
    const label = projectWords(p, c);
    return label ? [{ key: `project:${p}`, label, without: setProject(trial, p, {}) }] : [];
  });
  return [
    ...(grown ? [{ key: "growth", label: `Passengers: your growth (${years(grown)})`, without: { ...trial, growth: {} } }] : []),
    ...(trial.costs ? [{ key: "costs", label: `Running costs ${signed(trial.costs)}%`, without: { ...trial, costs: 0 } }] : []),
    ...Object.entries(trial.divisions).flatMap(([d, v]) => (v ? [{ key: `division:${d}`, label: `${d} ${signed(v)}%`, without: setDivision(trial, d, 0) }] : [])),
    ...projects,
    ...trial.tests.map((t, i) => ({ key: `test:${t.project}`, label: `Test: ${t.project}`, without: { ...trial, tests: trial.tests.filter((_, j) => j !== i) } })),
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
function divisionOpex(model: ModelState, version: string, divisions: Trial["divisions"]): Table["rows"] {
  const opex = model.datasets.opex;
  if (!opex) throw new Error("The model has no running costs to change");
  const { versions } = model.datasets, tagged = opex.columns.some((c) => c.name === VERSION_COLUMN);
  // With no versions list none has a parent, so a version's rows are those that name it.
  const rows = !tagged ? opex.rows : versions ? resolveVersion(opex, versions, version).rows : opex.rows.filter((r) => String(r.Version) === version);
  return rows.map((r) => { const by = divisions[String(r.Division)]; return by ? { ...r, Amount: scaled(r.Amount ?? null, share(by).plus(1)) } : r; });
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
  const divisions = Object.values(trial.divisions).some(Boolean);
  const path = trial.path && tiltMixes(version, trial.path.kind === "none" ? "own" : trial.path.kind, trial.path.kind === "none" ? "Real price" : trial.path.steady).at(-1)!.switch;
  return {
    base: version, label,
    ...(divisions ? { tables: { opex: { version, rows: divisionOpex(model, version, trial.divisions) } } } : {}),
    ...(path ? { switch: path } : {}),
    ...(trial.costs || trial.wacc ? { shift: { ...(trial.costs ? { opex: share(trial.costs).toFixed() } : {}), ...(trial.wacc ? { wacc: share(trial.wacc).toFixed() } : {}) } } : {}),
    ...(capex.length ? { capex } : {}),
    ...(growth ? { growth } : {}),
    ...(trial.tests.length ? { testProjects: [...trial.tests] } : {}),
  };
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
  const own = pricedYears(average, shown);
  const over = (table: Table | null | undefined, version: string | null) => {
    const theirs = table && version !== null ? pricedYears(table, version) : [], has = new Set(theirs.map((p) => p.fy));
    const changes = periodChanges(own, theirs, "price");
    return (period: string) => (own.every((p) => p.period !== period || has.has(p.fy)) ? changes.find((c) => c.period === period)?.to ?? null : null);
  };
  const tried = over(triedAverage, TRIAL), theirs = over(average, against);
  return pricedPeriods(average, shown).map(({ period, years: ys }) => ({
    period, years: ys.length > 1 ? `${ys[0]} to ${ys[ys.length - 1]}` : ys[0]!,
    shown: periodChanges(own, null, "price").find((c) => c.period === period)!.from, tried: tried(period), against: theirs(period),
  }));
}

/** The difference of two prices as they are shown, to the cent, so it always agrees with the figures beside it (UI-PG-011). */
export const priceGap = (from: number, to: number): number => (Number(to.toFixed(2)) * 100 - Number(from.toFixed(2)) * 100) / 100;
/** What a trial does to a price (UI-PG-011): that difference, and nothing under half a cent. */
export const priceStep = (from: number, to: number): number => (Math.abs(to - from) < 0.005 ? 0 : Math.round(priceGap(from, to) * 100) / 100);

/** UI-PG-013: a name for the trial once kept that nothing else has: its one change, or "my changes". */
export function trialName(version: string, trial: Trial, taken: readonly string[], plans?: ProjectPlans): string {
  const chips = trialChips(trial, plans), used = new Set(taken.map((t) => t.toLowerCase()));
  if (chips.length === 1 && chips[0]!.key === "growth") return growthName(version, taken);
  const only = chips.length === 1 ? chips[0]! : null;
  const words = only ? (/^(costs|path|wacc)$/.test(only.key) || only.label.startsWith("Without ") ? only.label.replace(/^./, (c) => c.toLowerCase()).replace(/ \(\d+ projects\)$/, "") : only.label) : "my changes";
  const name = `${version}, ${words}`.slice(0, 110);
  for (let i = 1; ; i++) { const n = i === 1 ? name : `${name} ${i}`; if (!used.has(n.toLowerCase())) return n; }
}
