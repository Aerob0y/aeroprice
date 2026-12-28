/**
 * The Projects tab's register (UI-PROJ-002): one line per capex project of a version with its assumptions as priced
 * (after the projects file) and what it adds to the price per passenger in each pricing period. Pure, so the figures
 * can be tested.
 */
import Decimal from "decimal.js";
import type { ChartData } from "../contracts/chart.js";
import type { Table } from "../contracts/table.js";
import { naturalSort } from "./aggregate.js";

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const fyNum = (v: string) => Number(v.slice(2));
const dec = (v: unknown) => new Decimal(text(v) || "0");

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
  /** Period name to the level price per passenger it adds there ($, CALC-PROJ-006), null where it has none. */
  perPassenger: Record<string, string | null>;
}

export interface ProjectRegister {
  periods: string[];
  lines: ProjectLine[];
}

const joined = (xs: Iterable<string>) => [...new Set([...xs].filter((x) => x !== ""))].sort(naturalSort).join(", ");
const span = (fys: number[]) => (fys.length ? (Math.min(...fys) === Math.max(...fys) ? `FY${fys[0]}` : `FY${Math.min(...fys)}-FY${Math.max(...fys)}`) : "");

/**
 * UI-PROJ-002: the version's projects, largest spend first (ties by name), each with its spend, years, class, life,
 * pool, revaluation, opex and the period average per passenger (CALC-PROJ-006) of each pricing period.
 */
export function projectRegister(impacts: Table | undefined, capex: Table | undefined, classes: Table | undefined, version: string): ProjectRegister | null {
  const rows = (impacts?.rows ?? []).filter((r) => text(r.Version) === version);
  if (!rows.length) return null;
  const periods = [...new Set(rows.map((r) => text(r.Period)).filter((p) => p !== ""))];
  periods.sort((a, b) => Math.min(...rows.filter((r) => text(r.Period) === a).map((r) => fyNum(text(r.FY)))) - Math.min(...rows.filter((r) => text(r.Period) === b).map((r) => fyNum(text(r.FY)))));
  const capexRows = (capex?.rows ?? []).filter((r) => text(r.Version) === version);
  const lifeOf = new Map((classes?.rows ?? []).map((r) => [JSON.stringify([text(r["Class group"]), text(r["Asset class"])]), text(r["Life years"])]));
  const byProject = new Map<string, Table["rows"]>();
  for (const r of rows) byProject.set(text(r.Project), [...(byProject.get(text(r.Project)) ?? []), r]);
  const lines: ProjectLine[] = [...byProject].map(([project, list]) => {
    const mine = capexRows.filter((r) => text(r.Project) === project);
    const perPassenger: Record<string, string | null> = {};
    for (const period of periods) {
      const v = list.find((r) => text(r.Period) === period)?.["Period average per passenger"];
      perPassenger[period] = text(v) === "" ? null : new Decimal(text(v)).toString();
    }
    return {
      project,
      plan: text(list[0]!.Plan),
      status: text(list[0]!.Status),
      description: text(list[0]!.Description),
      spend: list.reduce((s, r) => s.plus(dec(r.Spend)), new Decimal(0)).toString(),
      spent: span(list.filter((r) => !dec(r.Spend).isZero()).map((r) => fyNum(text(r.FY)))),
      commissioned: joined(list.filter((r) => !dec(r.Commissioned).isZero()).map((r) => text(r.FY))),
      assetClass: joined(mine.map((r) => text(r["Asset class"]))),
      life: joined(mine.map((r) => lifeOf.get(JSON.stringify([text(r["Class group"]), text(r["Asset class"])])) ?? "")),
      pool: joined(mine.map((r) => text(r.Pool))),
      revaluation: text(list[0]!["Own revaluation"]) || "As its class",
      opex: text(list[0]!["Opex a year"]),
      perPassenger,
    };
  });
  lines.sort((a, b) => new Decimal(b.spend).comparedTo(a.spend) || naturalSort(a.project, b.project));
  return { periods, lines };
}

/**
 * UI-PROJ-003: the projects that add most to the price per passenger: one bar per project per pricing period (the
 * period average per passenger, CALC-PROJ-006), the `top` largest by their sum over the periods (ties by name), in $.
 */
export function projectPriceData(reg: ProjectRegister | null, top = 15): ChartData | null {
  if (!reg || !reg.periods.length) return null;
  const total = (l: ProjectLine) => reg.periods.reduce((s, p) => s.plus(l.perPassenger[p] ?? "0"), new Decimal(0));
  const lines = [...reg.lines].sort((a, b) => total(b).comparedTo(total(a)) || naturalSort(a.project, b.project)).slice(0, top);
  if (!lines.length) return null;
  return {
    categories: lines.map((l) => l.project),
    series: reg.periods.map((p) => ({ name: p, values: lines.map((l) => l.perPassenger[p] ?? null) })),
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
  for (const l of reg.lines) plans.set(l.plan || "No plan", [...(plans.get(l.plan || "No plan") ?? []), l]);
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
