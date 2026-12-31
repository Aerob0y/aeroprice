/**
 * The Projects tab's register (UI-PROJ-002): one line per capex project of a version with its assumptions as priced
 * (after the projects file) and what it adds to the price per passenger in each pricing period. Pure, so the figures
 * can be tested.
 */
import Decimal from "decimal.js";
import type { ChartData } from "../contracts/chart.js";
import type { Table } from "../contracts/table.js";
import { naturalSort } from "./aggregate.js";
import type { FilterDef } from "./filters.js";

const NO_PLAN = "No plan";
const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const fyNum = (v: string) => Number(v.slice(2));
const dec = (v: unknown) => new Decimal(text(v) || "0");

/** The filter on a project's cost pool: the allocator that shares its costs out (UI-PROJ-006). */
export const ALLOCATOR = "Allocator (pool)";
/** Capex columns that are no filter of their own: the version, the project itself, its dates, and those named above. */
const NOT_FILTERS = new Set(["Version", "Project", "Description", "FY", "Plan", "Pool", "Status"]);

export interface ProjectLine {
  project: string;
  plan: string;
  status: string;
  description: string;
  /** Total spend over the model's years, $000. */
  spend: string;
  /** "FY2028-FY2030", or one year. */
  spent: string;
  /** Commissioning years, "FY2030" or "FY2030, FY2034". */
  commissioned: string;
  assetClass: string;
  /** The class's life in years ("" for none), "40" or "40, 50" when its rows differ. */
  life: string;
  pool: string;
  /** The project's own revaluation rule from the projects file, else "As its class". */
  revaluation: string;
  /** The projects file's Opex a year, "" for none. */
  opex: string;
  /** What each filter matches it on (UI-PROJ-006); a project of several classes, pools or years has each. */
  filterOn: Record<string, string[]>;
  /** Period name to the level price per passenger it adds there ($, CALC-PROJ-006), null where it has none. */
  perPassenger: Record<string, string | null>;
}

export interface ProjectRegister {
  /** The filters of `filterOn` (UI-PROJ-006), in the order they are shown. */
  filters: string[];
  periods: string[];
  lines: ProjectLine[];
}

const distinct = (xs: Iterable<string>) => [...new Set([...xs].filter((x) => x !== ""))].sort(naturalSort);
const joined = (xs: Iterable<string>) => distinct(xs).join(", ");
const orNone = (xs: string[], none: string) => (xs.length ? xs : [none]);
const span = (fys: number[]) => (fys.length ? (Math.min(...fys) === Math.max(...fys) ? `FY${fys[0]}` : `FY${Math.min(...fys)}-FY${Math.max(...fys)}`) : "");

/**
 * UI-PROJ-002: the version's projects, largest spend first (ties by name), each with its spend, years, class, life,
 * pool, revaluation, opex and the period average per passenger (CALC-PROJ-006) of each pricing period; with the
 * `allocation` result, also the end points its pools reach, to filter on (UI-PROJ-006).
 */
export function projectRegister(impacts: Table | undefined, capex: Table | undefined, classes: Table | undefined, version: string, allocation?: Table): ProjectRegister | null {
  const rows = (impacts?.rows ?? []).filter((r) => text(r.Version) === version);
  if (!rows.length) return null;
  const periods = [...new Set(rows.map((r) => text(r.Period)).filter((p) => p !== ""))];
  periods.sort((a, b) => Math.min(...rows.filter((r) => text(r.Period) === a).map((r) => fyNum(text(r.FY)))) - Math.min(...rows.filter((r) => text(r.Period) === b).map((r) => fyNum(text(r.FY)))));
  const capexRows = (capex?.rows ?? []).filter((r) => text(r.Version) === version);
  const lifeOf = new Map((classes?.rows ?? []).map((r) => [JSON.stringify([text(r["Class group"]), text(r["Asset class"])]), text(r["Life years"])]));
  const own = (capex?.columns ?? []).filter((c) => (c.role === "dimension" || c.role === "attribute") && c.type === "string" && !NOT_FILTERS.has(c.name)).map((c) => c.name);
  const ends = new Map<string, Set<string>>();
  for (const r of allocation?.rows ?? []) {
    if ((r.Version !== null && text(r.Version) !== version) || dec(r.Share).isZero()) continue;
    ends.set(text(r.Pool), (ends.get(text(r.Pool)) ?? new Set()).add(text(r["End point"])));
  }
  const byProject = new Map<string, Table["rows"]>();
  for (const r of rows) byProject.set(text(r.Project), [...(byProject.get(text(r.Project)) ?? []), r]);
  const lines: ProjectLine[] = [...byProject].map(([project, list]) => {
    const mine = capexRows.filter((r) => text(r.Project) === project);
    const perPassenger: Record<string, string | null> = {};
    for (const period of periods) {
      const v = list.find((r) => text(r.Period) === period)?.["Period average per passenger"];
      perPassenger[period] = text(v) === "" ? null : new Decimal(text(v)).toString();
    }
    const commissioned = distinct(list.filter((r) => !dec(r.Commissioned).isZero()).map((r) => text(r.FY)));
    const classNames = distinct(mine.map((r) => text(r["Asset class"]))), pools = distinct(mine.map((r) => text(r.Pool)));
    return {
      project,
      plan: text(list[0]!.Plan),
      status: text(list[0]!.Status),
      description: text(list[0]!.Description),
      spend: list.reduce((s, r) => s.plus(dec(r.Spend)), new Decimal(0)).toString(),
      spent: span(list.filter((r) => !dec(r.Spend).isZero()).map((r) => fyNum(text(r.FY)))),
      commissioned: commissioned.join(", "),
      assetClass: classNames.join(", "),
      life: joined(mine.map((r) => lifeOf.get(JSON.stringify([text(r["Class group"]), text(r["Asset class"])])) ?? "")),
      pool: pools.join(", "),
      revaluation: text(list[0]!["Own revaluation"]) || "As its class",
      opex: text(list[0]!["Opex a year"]),
      filterOn: {
        Plan: [text(list[0]!.Plan) || NO_PLAN],
        [ALLOCATOR]: orNone(pools, "No pool"),
        // A pool with no allocator rows keeps its cost: it is its own end point.
        ...(allocation ? { "End point": orNone(distinct(pools.flatMap((p) => [...(ends.get(p) ?? [p])])), "No pool") } : {}),
        ...Object.fromEntries(own.map((c) => [c, orNone(distinct(mine.map((r) => text(r[c]))), "None given")])),
        Status: [text(list[0]!.Status) || "No status"],
        Commissioned: orNone(commissioned, "Not commissioned"),
      },
      perPassenger,
    };
  });
  lines.sort((a, b) => new Decimal(b.spend).comparedTo(a.spend) || naturalSort(a.project, b.project));
  return { periods, lines, filters: Object.keys(lines[0]!.filterOn) };
}

/**
 * UI-PROJ-003: the projects that add most to the price per passenger: one bar per project per pricing period (the
 * period average per passenger, CALC-PROJ-006), the `top` largest by their sum over the periods (ties by name), in $.
 */
export function projectPriceData(reg: ProjectRegister | null, top = 15, other = false): ChartData | null {
  if (!reg || !reg.periods.length) return null;
  const total = (l: ProjectLine) => reg.periods.reduce((s, p) => s.plus(l.perPassenger[p] ?? "0"), new Decimal(0));
  const ranked = [...reg.lines].sort((a, b) => total(b).comparedTo(total(a)) || naturalSort(a.project, b.project));
  const lines = ranked.slice(0, top), rest = other ? ranked.slice(top) : [];
  if (!lines.length) return null;
  // On a small screen the rest are one bar, each period's own sum (UI-PROJ-003).
  const sum = (p: string) => rest.reduce((s, l) => s.plus(l.perPassenger[p] ?? "0"), new Decimal(0)).toString();
  return {
    categories: [...lines.map((l) => l.project), ...(rest.length ? [`Other (${rest.length})`] : [])],
    series: reg.periods.map((p) => ({ name: p, values: [...lines.map((l) => l.perPassenger[p] ?? null), ...(rest.length ? [sum(p)] : [])] })),
    seriesColumn: "Period",
    unit: "$ per passenger",
  };
}

/** A project's name in its code ("1.1.02", "FA001420") and the rest; code "" where the name starts with none. */
export function projectCode(name: string): { code: string; name: string } {
  const m = /^(\d+(?:\.\d+)+[a-z]?|(?!FY\d)[A-Z]{1,4}-?\d{3,})\s+(?:[-\u2013:]\s*)?(\S.*)$/.exec(name.trim());
  return m ? { code: m[1]!, name: m[2]! } : { code: "", name: name.trim() };
}

/** Spend held in $000 as a short figure: "$12.5m", or "$450k" under a million. */
export function shortSpend(thousands: string): string {
  const v = new Decimal(thousands || "0");
  return v.abs().gte(1000) ? `$${v.dividedBy(1000).toFixed(1)}m` : `$${v.toFixed(0)}k`;
}

export interface PlanGroup {
  /** The plan's name, "No plan" for projects without one. */
  plan: string;
  /** The projects' spend added up, $000. */
  spend: string;
  /** Period name to the projects' price per passenger added up; null where none has one. */
  perPassenger: Record<string, string | null>;
  lines: ProjectLine[];
}

/** UI-PROJ-005: the register's projects under their plans, the largest spend first (ties by name), each plan with its totals. */
export function registerByPlan(reg: ProjectRegister): PlanGroup[] {
  const plans = new Map<string, ProjectLine[]>();
  for (const l of reg.lines) plans.set(l.plan || NO_PLAN, [...(plans.get(l.plan || NO_PLAN) ?? []), l]);
  const groups = [...plans].map(([plan, lines]) => ({ plan, lines, spend: lines.reduce((s, l) => s.plus(l.spend), new Decimal(0)).toString(), perPassenger: periodTotals(reg.periods, lines) }));
  return groups.sort((a, b) => new Decimal(b.spend).comparedTo(a.spend) || naturalSort(a.plan, b.plan));
}

function periodTotals(periods: readonly string[], lines: readonly ProjectLine[]): Record<string, string | null> {
  return Object.fromEntries(periods.map((p) => {
    const vs = lines.map((l) => l.perPassenger[p] ?? null).filter((v): v is string => v !== null);
    return [p, vs.length ? vs.reduce((s, v) => s.plus(v), new Decimal(0)).toString() : null];
  }));
}

/** UI-PROJ-005: the pricing periods with a column of their own on a phone: those in which some project adds to the price. */
export function pricedPeriods(reg: ProjectRegister): string[] {
  return reg.periods.filter((p) => reg.lines.some((l) => !new Decimal(l.perPassenger[p] ?? "0").isZero()));
}

/** UI-PROJ-006: a filter for each heading the projects differ on, as tick lists, whose "only" picks one value in a tap. */
export function registerFilterDefs(reg: ProjectRegister): FilterDef[] {
  return reg.filters.map((column): FilterDef => {
    const values = distinct(reg.lines.flatMap((l) => l.filterOn[column]!));
    return { column, label: column, values, groupings: [], kind: values.length < 2 ? "hidden" : "list" };
  }).filter((d) => d.kind !== "hidden");
}

/** The filters that still apply to this register: one whose every ticked value has gone (another version was chosen) is dropped. */
export function liveFilters(defs: readonly FilterDef[], filters: Readonly<Record<string, string[]>>): Record<string, string[]> {
  return Object.fromEntries(Object.entries(filters).filter(([column, on]) => {
    const def = defs.find((d) => d.column === column);
    return def && (!on.length || on.some((v) => def.values.includes(v)));
  }));
}

/**
 * UI-PROJ-006: the projects whose name, plan or description holds every word of the search and that have a ticked value
 * under every filter, in the register's order.
 */
export function filterRegister(reg: ProjectRegister, search: string, filters: Readonly<Record<string, string[]>>): ProjectRegister {
  const words = search.toLowerCase().split(/\s+/).filter((w) => w !== "");
  const on = reg.filters.filter((c) => filters[c]);
  if (!words.length && !on.length) return reg;
  const lines = reg.lines.filter((l) => {
    const said = `${l.project} ${l.plan} ${l.description}`.toLowerCase();
    return words.every((w) => said.includes(w)) && on.every((c) => l.filterOn[c]!.some((v) => filters[c]!.includes(v)));
  });
  return { ...reg, lines };
}
