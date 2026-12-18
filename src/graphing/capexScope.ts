/**
 * Aero-share capex (GRA-CAPEX-008, 009): the capital plan as all capex or only its priced (aeronautical) share, the
 * `allocated:capex` rows whose end point a charge recovers, and its totals by pricing period for two versions. Pure.
 */
import Decimal from "decimal.js";
import type { Table } from "../contracts/table.js";
import { naturalSort } from "./aggregate.js";

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

/** The two scopes every capex view offers. */
export const ALL_CAPEX = "All capex";
export const PRICED_CAPEX = "Priced share";
export type CapexScope = typeof ALL_CAPEX | typeof PRICED_CAPEX;

/**
 * GRA-CAPEX-008: the capex rows a view draws: with "Priced share" and an allocation, the `allocated:capex` rows whose
 * End point is in `priced` (so a project counts only its aeronautical part); otherwise every `input:capex` row.
 */
export function scopedCapex(input: Table | undefined, allocated: Table | undefined, priced: readonly string[], scope: CapexScope): Table | undefined {
  if (scope !== PRICED_CAPEX || !allocated) return input;
  const ends = new Set(priced);
  return { ...allocated, rows: allocated.rows.filter((r) => ends.has(text(r["End point"]))) };
}

export interface CapexPeriodTotals {
  /** The pricing periods of the chosen version, each with its first and last year. */
  periods: { period: string; from: string; to: string }[];
  /** The chosen version, the baseline (when given) and the chosen less the baseline: $000 per period and over all. */
  lines: { name: string; values: string[]; total: string }[];
}

/**
 * GRA-CAPEX-009: the Amount of `table` (already timed and scoped) summed over each pricing period's years, for the
 * chosen version and, when given, the baseline over the same years, then their difference; years outside a period are
 * left out, and every value is the exact sum of its rows.
 */
export function capexPeriodTotals(table: Table, periods: readonly { period: string; fys: readonly string[] }[], version: string, baseline: string | null): CapexPeriodTotals {
  const sum = (v: string) =>
    periods.map((p) => {
      const fys = new Set(p.fys);
      return table.rows.filter((r) => text(r.Version) === v && fys.has(text(r.FY))).reduce((t, r) => t.plus(text(r.Amount) || "0"), new Decimal(0));
    });
  const line = (name: string, values: Decimal[]) => ({ name, values: values.map((x) => x.toString()), total: values.reduce((t, x) => t.plus(x), new Decimal(0)).toString() });
  const now = sum(version);
  const lines = [line(version, now)];
  if (baseline && baseline !== version) {
    const was = sum(baseline);
    lines.push(line(baseline, was), line(`${version} less ${baseline}`, now.map((x, i) => x.minus(was[i]!))));
  }
  const sorted = [...periods].sort((a, b) => naturalSort(a.fys[0] ?? "", b.fys[0] ?? ""));
  return { periods: sorted.map((p) => ({ period: p.period, from: p.fys[0] ?? "", to: p.fys.at(-1) ?? "" })), lines };
}

/** One line of the capital plan table (GRA-CAPEX-010). */
export interface CapitalPlanLine {
  kind: "project" | "misc" | "group" | "total";
  group: string;
  /** The project, "Misc (n projects under $X)", "<group> total" or "Total". */
  name: string;
  /** $000 in each year of the chosen pricing period, then inside it, outside it and over all years. */
  values: string[];
  inside: string;
  outside: string;
  total: string;
  /** The priced (aeronautical) part of the total as a share, "0.62"; null without an allocation or with no total. */
  pricedShare: string | null;
  /** How many projects the line holds. */
  projects: number;
}

export interface CapitalPlan {
  period: string;
  fys: string[];
  /** Projects whose total over all years is below this ($000) are put together as Misc in their group. */
  under: string;
  lines: CapitalPlanLine[];
}

/**
 * GRA-CAPEX-010: the capital plan as a table of the chosen version's projects by Group, with $000 in each year of a
 * chosen pricing period, inside and outside it and in total, and the share priced (the `priced` rows, already scoped to
 * end points a charge recovers, over the project's total). Projects below `under` in total are one Misc line per group;
 * each group then has a total line and the table a grand total. Groups and projects run largest first, ties by name.
 * `all` and `priced` are already timed (when spent or when commissioned), so every value is the exact sum of its rows.
 */
export function capitalPlan(all: Table, priced: Table | undefined, version: string, period: { period: string; fys: readonly string[] }, under: string | number): CapitalPlan {
  const fys = [...period.fys];
  const inPeriod = new Set(fys);
  const limit = new Decimal(String(under || 0));
  const zero = () => fys.map(() => new Decimal(0));
  interface Sum { years: Decimal[]; inside: Decimal; total: Decimal; priced: Decimal; projects: number }
  const blank = (): Sum => ({ years: zero(), inside: new Decimal(0), total: new Decimal(0), priced: new Decimal(0), projects: 0 });
  const groups = new Map<string, Map<string, Sum>>();
  const at = (r: Table["rows"][number]) => {
    const g = text(r.Group) || "(no group)";
    const p = text(r.Project) || "(no project)";
    const m = groups.get(g) ?? new Map<string, Sum>();
    groups.set(g, m);
    const s = m.get(p) ?? { ...blank(), projects: 1 };
    m.set(p, s);
    return s;
  };
  for (const r of all.rows) {
    if (text(r.Version) !== version) continue;
    const s = at(r);
    const a = new Decimal(text(r.Amount) || "0");
    const fy = text(r.FY);
    s.total = s.total.plus(a);
    if (inPeriod.has(fy)) {
      s.inside = s.inside.plus(a);
      s.years[fys.indexOf(fy)] = s.years[fys.indexOf(fy)]!.plus(a);
    }
  }
  for (const r of priced?.rows ?? []) if (text(r.Version) === version) at(r).priced = at(r).priced.plus(new Decimal(text(r.Amount) || "0"));
  const add = (a: Sum, b: Sum): Sum => ({ years: a.years.map((x, i) => x.plus(b.years[i]!)), inside: a.inside.plus(b.inside), total: a.total.plus(b.total), priced: a.priced.plus(b.priced), projects: a.projects + b.projects });
  const line = (kind: CapitalPlanLine["kind"], group: string, name: string, s: Sum): CapitalPlanLine => ({
    kind,
    group,
    name,
    values: s.years.map((x) => x.toString()),
    inside: s.inside.toString(),
    outside: s.total.minus(s.inside).toString(),
    total: s.total.toString(),
    pricedShare: priced && !s.total.isZero() ? s.priced.div(s.total).toString() : null,
    projects: s.projects,
  });
  const bigFirst = <T extends [string, Sum]>(a: T, b: T) => b[1].total.comparedTo(a[1].total) || naturalSort(a[0], b[0]);
  const money = (d: Decimal) => `$${d.toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}k`;
  const ordered = [...groups].map(([g, m]) => [g, m, [...m.values()].reduce(add, blank())] as const).sort((a, b) => bigFirst([a[0], a[2]], [b[0], b[2]]));
  const lines: CapitalPlanLine[] = [];
  let grand = blank();
  for (const [g, m, sum] of ordered) {
    const projects = [...m].sort(bigFirst);
    const small = limit.gt(0) ? projects.filter(([, s]) => s.total.abs().lt(limit)) : [];
    for (const [p, s] of projects) if (!small.some(([q]) => q === p)) lines.push(line("project", g, p, s));
    if (small.length) lines.push(line("misc", g, `Misc (${small.length} ${small.length === 1 ? "project" : "projects"} under ${money(limit)})`, small.map(([, s]) => s).reduce(add, blank())));
    lines.push(line("group", g, `${g} total`, sum));
    grand = add(grand, sum);
  }
  if (ordered.length) lines.push(line("total", "", "Total", grand));
  return { period: period.period, fys, under: limit.toString(), lines };
}
