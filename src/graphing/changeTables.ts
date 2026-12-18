/**
 * Change tables between two pricings (GRA-CHANGE-001 to 003): what moved in an input from the compared pricing to the
 * chosen one, one row per project, opex line, allocator route or passenger category, marked added, removed, moved or
 * changed. Pure; sums are exact, so the totals match the version waterfall (GRA-BRIDGE-001) over the same rows.
 */
import DecimalBase from "decimal.js";
import type { Table } from "../contracts/table.js";
import { naturalSort } from "./aggregate.js";

const Exact = DecimalBase.clone({ precision: 80, toExpNeg: -80, toExpPos: 80 });
type Exact = InstanceType<typeof Exact>;
const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

export const CHANGE_STATUSES = ["Added", "Removed", "Moved", "Changed", "Same"] as const;
export type ChangeStatus = (typeof CHANGE_STATUSES)[number];

export interface ChangeRow {
  key: string;
  status: ChangeStatus;
  /** One value per column (year), compared pricing, chosen pricing and the change; null where neither has a value. */
  before: (string | null)[];
  after: (string | null)[];
  change: (string | null)[];
  /** Over every column; null for a table whose values are not added (shares). */
  totalBefore: string | null;
  totalAfter: string | null;
  totalChange: string | null;
}

export interface ChangeTable {
  /** The years (FY values) across the top, in time order. */
  columns: string[];
  rows: ChangeRow[];
  /** Every row added up; null for a table whose values are not added. */
  total: ChangeRow | null;
  baseline: string;
  version: string;
}

export interface ChangeOptions {
  measure: string;
  /** The column each row is a value of; several columns are joined with " → " (an allocator's From and To). */
  by: string | readonly string[];
  baseline: string;
  version: string;
  /** Only these years; all when absent. */
  years?: readonly string[] | null;
  /** Only rows whose column holds one of the values. */
  filters?: Readonly<Record<string, readonly string[]>>;
  /** Whether values add up (amounts, passengers) or not (shares): no totals, and a row is Changed or Same only. */
  additive?: boolean;
}

/**
 * GRA-CHANGE-001: the change table of one input between two versions. A row is Added when only the chosen version has
 * it (or the compared version's values are all zero), Removed the other way round, Moved when its total is the same
 * but some year differs, Changed when its total differs, and Same otherwise. Rows run Added, Removed, Moved, Changed,
 * Same, the largest change first within each; the total row adds every row exactly.
 */
export function changeTable(t: Table, o: ChangeOptions): ChangeTable {
  const by = typeof o.by === "string" ? [o.by] : o.by;
  const additive = o.additive ?? true;
  const keep = (r: Table["rows"][number]) =>
    (o.years ? o.years.includes(text(r.FY)) : true) && Object.entries(o.filters ?? {}).every(([c, vals]) => vals.includes(text(r[c])));
  const sums = new Map<string, { before: Map<string, Exact>; after: Map<string, Exact> }>();
  const columns = new Set<string>();
  for (const r of t.rows) {
    const v = text(r.Version);
    if ((v !== o.baseline && v !== o.version) || !keep(r) || r[o.measure] === null || r[o.measure] === undefined || text(r[o.measure]) === "") continue;
    const key = by.map((c) => text(r[c]) || "(blank)").join(" → ");
    const fy = text(r.FY);
    columns.add(fy);
    const s = sums.get(key) ?? { before: new Map(), after: new Map() };
    const side = v === o.version ? s.after : s.before;
    side.set(fy, (side.get(fy) ?? new Exact(0)).plus(String(r[o.measure])));
    // The same version as both sides counts on both.
    if (o.baseline === o.version) s.before.set(fy, s.after.get(fy)!);
    sums.set(key, s);
  }
  const cols = [...columns].sort(naturalSort);
  const zero = new Exact(0);
  const rows: (ChangeRow & { size: Exact })[] = [...sums].map(([key, s]) => {
    const b = cols.map((c) => s.before.get(c) ?? null);
    const a = cols.map((c) => s.after.get(c) ?? null);
    const d = cols.map((_, i) => (b[i] === null && a[i] === null ? null : (a[i] ?? zero).minus(b[i] ?? zero)));
    const tb = b.reduce<Exact>((x, v) => x.plus(v ?? zero), zero);
    const ta = a.reduce<Exact>((x, v) => x.plus(v ?? zero), zero);
    const hasB = b.some((v) => v !== null && !v.isZero());
    const hasA = a.some((v) => v !== null && !v.isZero());
    const anyYear = d.some((v) => v !== null && !v.isZero());
    const status: ChangeStatus = !anyYear ? "Same" : !additive ? "Changed" : !hasB ? "Added" : !hasA ? "Removed" : ta.equals(tb) ? "Moved" : "Changed";
    const size = additive ? ta.minus(tb).abs() : d.reduce<Exact>((x, v) => (v && v.abs().greaterThan(x) ? v.abs() : x), zero);
    return {
      key,
      status,
      before: b.map((v) => v?.toString() ?? null),
      after: a.map((v) => v?.toString() ?? null),
      change: d.map((v) => v?.toString() ?? null),
      totalBefore: additive ? tb.toString() : null,
      totalAfter: additive ? ta.toString() : null,
      totalChange: additive ? ta.minus(tb).toString() : null,
      size,
    };
  });
  rows.sort((x, y) => CHANGE_STATUSES.indexOf(x.status) - CHANGE_STATUSES.indexOf(y.status) || y.size.comparedTo(x.size) || naturalSort(x.key, y.key));
  const add = (pick: (r: ChangeRow) => (string | null)[]) => cols.map((_, i) => (rows.some((r) => pick(r)[i] !== null) ? rows.reduce((x, r) => x.plus(pick(r)[i] ?? "0"), new Exact(0)).toString() : null));
  const total: ChangeRow | null = additive
    ? {
        key: "Total",
        status: "Same",
        before: add((r) => r.before),
        after: add((r) => r.after),
        change: add((r) => r.change),
        totalBefore: rows.reduce((x, r) => x.plus(r.totalBefore!), new Exact(0)).toString(),
        totalAfter: rows.reduce((x, r) => x.plus(r.totalAfter!), new Exact(0)).toString(),
        totalChange: rows.reduce((x, r) => x.plus(r.totalChange!), new Exact(0)).toString(),
      }
    : null;
  if (total) total.status = new Exact(total.totalChange!).isZero() ? (rows.some((r) => r.status !== "Same") ? "Moved" : "Same") : "Changed";
  return { columns: cols, rows: rows.map(({ size: _s, ...r }) => r), total, baseline: o.baseline, version: o.version };
}

/** GRA-CHANGE-002: how many rows of each status, in words ("2 added, 1 moved, 3 changed"); "No change" when none. */
export function changeSummary(t: ChangeTable): string {
  const parts = CHANGE_STATUSES.filter((s) => s !== "Same").map((s) => [s, t.rows.filter((r) => r.status === s).length] as const).filter(([, n]) => n > 0);
  return parts.length ? parts.map(([s, n]) => `${n} ${s.toLowerCase()}`).join(", ") : "No change";
}

/**
 * GRA-CHANGE-003: the table with each row as three lines, the compared version, the chosen version and the
 * difference (as passengers by category are shown), with the total's three lines last when values add up.
 */
export function beforeAfterLines(t: ChangeTable): { key: string; line: string; values: (string | null)[]; total: string | null }[] {
  const out: { key: string; line: string; values: (string | null)[]; total: string | null }[] = [];
  for (const r of [...t.rows, ...(t.total ? [t.total] : [])]) {
    out.push({ key: r.key, line: t.baseline, values: r.before, total: r.totalBefore });
    out.push({ key: r.key, line: t.version, values: r.after, total: r.totalAfter });
    out.push({ key: r.key, line: "Difference", values: r.change, total: r.totalChange });
  }
  return out;
}
