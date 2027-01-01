/**
 * The Projects page's working-out (UI-PG-PROJ-001 to 007): each project's cost, opening year and share of the price, as
 * the scenario has it or as the trial makes it, the plans' totals, how each differs in the compared scenario, and the
 * words for its facts. Totals are added exactly; the plain numbers are for drawing and sorting.
 */
import { Decimal } from "../../calc/decimal.js";
import type { Table } from "../../contracts/table.js";
import { projectCode, shortSpend, type ProjectLine, type ProjectRegister } from "../../graphing/projectRegister.js";
import { setProject, type ProjectChange, type Trial } from "./trial.js";

/** One row of the table: the scenario's own line, and the figures shown, which are the trial's where it has them. */
export interface ProjectRow {
  name: string;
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

const most = (l: ProjectLine, periods: readonly string[]) => Math.max(0, ...periods.map((p) => Math.abs(num(l.perPassenger[p]))));

/**
 * UI-PG-PROJ-002, 004: the rows, the project that adds most to any period's price first. The order stays the scenario's own
 * while changes are tried. A project left out keeps its own figures; every other takes the trial's once they are in.
 */
export function projectRows(reg: ProjectRegister, tried: ProjectRegister | null, other: ProjectRegister | null, trial: Trial): ProjectRow[] {
  const after = new Map(tried?.lines.map((l) => [l.project, l])), theirs = new Map(other?.lines.map((l) => [l.project, l]));
  const rank = new Map(reg.lines.map((l) => [l, most(l, reg.periods)]));
  return [...reg.lines].sort((a, b) => rank.get(b)! - rank.get(a)!).map((own) => {
    const change = trial.projects[own.project] ?? {}, now = (!change.off && after.get(own.project)) || own;
    // A project cut to none of its cost has no line in the trial's run.
    const gone = !change.off && change.size === -100;
    const { code, name: title } = projectCode(own.project);
    return {
      name: own.project, code, title, plan: own.plan || "No plan", own,
      spend: gone ? "0" : now.spend, opens: opensWords(now.commissioned), spent: now.spent, adds: gone ? {} : now.perPassenger,
      change, changed: changeWords(change), differs: other ? differsWords(own, theirs.get(own.project)) : null,
    };
  });
}

/** UI-PG-PROJ-002: under a cent in every period, as the scenario has it, so a row does not jump while it is changed. */
export const isSmaller = (r: ProjectRow): boolean => Object.values(r.own.perPassenger).every((v) => Math.abs(num(v)) < 0.01);

export interface ProjectTotals { count: number; spend: string; adds: Record<string, string | null> }
/** UI-PG-PROJ-002, 004: several projects added up exactly, without those left out. */
export function totalsOf(rows: readonly ProjectRow[], periods: readonly string[]): ProjectTotals {
  const inIt = rows.filter((r) => !r.change.off), sum = (vs: (string | null | undefined)[]) => vs.reduce<Decimal>((a, v) => a.plus(v ?? 0), new Decimal(0)).toString();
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
export function projectYears(impacts: Table | undefined, version: string | null, project: string, years: readonly string[]): ProjectYears | null {
  const rows = (impacts?.rows ?? []).filter((r) => r.Version === version && r.Project === project);
  if (!rows.length) return null;
  const of = (col: string, by: number) => years.map((fy) => { const v = rows.find((r) => r.FY === fy)?.[col]; return v === null || v === undefined || v === "" ? null : Number(v) / by; });
  return { spend: of("Spend", 1000), adds: of("Per passenger", 1) };
}
