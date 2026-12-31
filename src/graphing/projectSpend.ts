/**
 * Cashflow by project and Commissioned by project (UI-CAPPLAN-002): the capital plan laid out as the project register,
 * each project's $000 in each year or pricing period, counted when spent or when commissioned (GRA-CAPEX-007). The
 * amounts are read from the capex input alone, so they need no pricing. Pure, so the figures can be tested.
 */
import Decimal from "decimal.js";
import type { Table } from "../contracts/table.js";
import { naturalSort } from "./aggregate.js";
import { projectRegister, type ProjectLine, type ProjectRegister } from "./projectRegister.js";
import { capexTimingTable, NOT_COMMISSIONED, type CapexTiming } from "./views.js";

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const ZERO = new Decimal(0);

export const OTHER_YEARS = "Other years";
export const NO_DATE = "No date";

/** A column of amounts: a year, a pricing period, or what is in neither. */
export interface SpendColumn {
  label: string;
  /** Whether a year (FY label, or "No commissioning date") counts in it. */
  holds: (fy: string) => boolean;
}

export interface ProjectSpend {
  /** The projects as the register has them, largest first, to search, filter and group; no price per passenger. */
  register: ProjectRegister;
  /** Project to its $000 in each year it has any. */
  amounts: ReadonlyMap<string, ReadonlyMap<string, Decimal>>;
}

/** UI-CAPPLAN-002: a version's projects with their $000 by year, counted as `timing` says; null when it has no capex. */
export function projectSpend(capex: Table | undefined, impacts: Table | undefined, classes: Table | undefined, version: string, timing: CapexTiming, yearEndMonth: number, allocation?: Table): ProjectSpend | null {
  if (!capex) return null;
  const spent = capex.rows.filter((r) => text(r.Version) === version);
  const built = capexTimingTable({ ...capex, rows: spent }, "commissioning", yearEndMonth).rows;
  // A project's status and description are in the project impacts, which come after the rest of the results.
  const said = new Map((impacts?.rows ?? []).filter((r) => text(r.Version) === version).map((r) => [text(r.Project), r]));
  const line = (r: Table["rows"][number], amounts: { Spend: string; Commissioned: string }) => {
    const own = said.get(text(r.Project));
    return { Version: version, Project: r.Project ?? null, FY: r.FY ?? null, Plan: r.Plan ?? null, Status: own?.Status ?? null, Description: own?.Description ?? null, Period: null, ...amounts };
  };
  const rows = [
    ...spent.map((r) => line(r, { Spend: text(r.Amount) || "0", Commissioned: "0" })),
    ...built.filter((r) => r.FY !== NOT_COMMISSIONED).map((r) => line(r, { Spend: "0", Commissioned: text(r.Amount) || "0" })),
  ];
  const register = projectRegister({ name: "project_spend", columns: [], rows }, capex, classes, version, allocation);
  if (!register) return null;
  const amounts = new Map<string, Map<string, Decimal>>();
  for (const r of timing === "spend" ? spent : built) {
    const years = amounts.get(text(r.Project)) ?? new Map<string, Decimal>();
    amounts.set(text(r.Project), years.set(text(r.FY), (years.get(text(r.FY)) ?? ZERO).plus(text(r.Amount) || "0")));
  }
  // What a project's revaluation is belongs to its price, not its spend.
  return { register: { ...register, lines: register.lines.map((l) => ({ ...l, revaluation: "" })) }, amounts };
}

/** The projects' $000 in a column, added up, or in total without one. */
export function amountOf(spend: ProjectSpend, lines: readonly ProjectLine[], column?: SpendColumn): string {
  let sum = ZERO;
  for (const l of lines) for (const [fy, v] of spend.amounts.get(l.project) ?? []) if (!column || column.holds(fy)) sum = sum.plus(v);
  return sum.toString();
}

/**
 * The columns shown: every year from the first with any amount to the last, or each pricing period with any, then the
 * years in no period; and what has no commissioning date. Together they always add up to the total.
 */
export function spendColumns(spend: ProjectSpend, by: "years" | "periods", periods: readonly { period: string; fys: readonly string[] }[]): SpendColumn[] {
  const used = [...new Set([...spend.amounts.values()].flatMap((years) => [...years].filter(([, v]) => !v.isZero()).map(([fy]) => fy)))].sort(naturalSort);
  const years = used.filter((fy) => fy !== NOT_COMMISSIONED);
  const out: SpendColumn[] = [];
  if (by === "years" && years.length) {
    const first = Number(years[0]!.slice(2)), last = Number(years.at(-1)!.slice(2));
    for (let y = first; y <= last; y++) out.push({ label: `FY${y}`, holds: (fy) => fy === `FY${y}` });
  } else if (by === "periods") {
    for (const p of periods) if (years.some((fy) => p.fys.includes(fy))) out.push({ label: p.period, holds: (fy) => p.fys.includes(fy) });
    const outside = (fy: string) => fy !== NOT_COMMISSIONED && !periods.some((p) => p.fys.includes(fy));
    if (years.some(outside)) out.push({ label: OTHER_YEARS, holds: outside });
  }
  if (used.includes(NOT_COMMISSIONED)) out.push({ label: NO_DATE, holds: (fy) => fy === NOT_COMMISSIONED });
  return out;
}
