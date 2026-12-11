/**
 * The explorer's filter bar (GRA-FLT): which control suits each filter, the one-line summaries the bar and the phone
 * panels show, the grouped tree for long lists (assets, projects, cost centres), and the merged "compared with"
 * choice. Pure functions of the table and the chart spec; the form itself is src/app/components/FilterBar.tsx.
 */
import type { ChartSpec } from "../contracts/chart.js";
import type { Table } from "../contracts/table.js";
import { BLANK, naturalSort } from "./aggregate.js";

/**
 * chips: a few short values, ticked in place. list: a tick list with a search box. tree: a searchable tree grouped by
 * a hierarchy or by the codes in the names. years: a from-to range. hidden: nothing to choose.
 */
export type FilterKind = "chips" | "list" | "tree" | "years" | "hidden";

/** How a tree groups its values: by columns of the table (top level first), or by the codes in the names ("1.1.01 ..."). */
export interface Grouping {
  name: string;
  levels: string[] | "code";
}

export interface FilterDef {
  /** The column the filter sets. */
  column: string;
  /** What the bar calls it: the hierarchy's name for a hierarchy's lowest level ("Capital plan"), else the column. */
  label: string;
  kind: FilterKind;
  values: string[];
  /** For a tree: the ways to group it, the first the default. */
  groupings: Grouping[];
}

/** At most this many values, each this short, show as chips. */
export const CHIP_MAX = 8;
export const CHIP_LABEL_MAX = 24;
/** A list longer than this gets a search box. */
export const SEARCH_FROM = 10;
/** A list longer than this with a way to group it shows as a tree. */
export const TREE_FROM = 12;

const CODE = /^(\d+(?:\.\d+)+)\s/;

/** True when most values start with a dotted code ("1.1.01 Runway reseal"), so the codes can group them. */
export function hasCodes(values: readonly string[]): boolean {
  if (values.length < TREE_FROM) return false;
  return values.filter((v) => CODE.test(v)).length >= 0.8 * values.length;
}

/**
 * One filter per column the user can narrow (GRA-FLT-001). A hierarchy is one filter on its lowest level, grouped by
 * the levels above it; its upper levels get no filter of their own. FY is a year range. Columns with one value are
 * left out.
 */
export function filterDefs(table: Table, valuesOf: (col: string) => string[]): FilterDef[] {
  const hierarchies = (table.hierarchies ?? []).filter((h) => h.levels.every((l) => table.columns.some((c) => c.name === l)));
  const upper = new Set(hierarchies.flatMap((h) => h.levels.slice(0, -1)));
  const leafOf = new Map(hierarchies.map((h) => [h.levels[h.levels.length - 1]!, h] as const));
  const cols = table.columns.filter((c) => (c.role === "dimension" || c.role === "attribute" || c.role === "date") && !upper.has(c.name));
  return cols.map((c): FilterDef => {
    const values = valuesOf(c.name);
    const own = leafOf.get(c.name);
    const label = own && own.levels.length > 1 ? own.name : c.name;
    const base = { column: c.name, label, values, groupings: [] as Grouping[] };
    if (values.length < 2) return { ...base, kind: "hidden" };
    if (c.name === "FY") return { ...base, kind: "years" };
    if (c.name === "Version") return { ...base, kind: "list" };
    const groupings: Grouping[] = [];
    if (own && own.levels.length > 1) groupings.push({ name: own.levels.slice(0, -1).join(" › "), levels: own.levels.slice(0, -1) });
    if (c.type !== "date") {
      for (const h of hierarchies) if (h !== own && !h.levels.includes(c.name)) groupings.push({ name: h.name, levels: h.levels });
      if (hasCodes(values)) groupings.push({ name: "Code", levels: "code" });
    }
    if (values.length <= CHIP_MAX && values.every((v) => v.length <= CHIP_LABEL_MAX)) return { ...base, kind: "chips" };
    if (groupings.length && (own || values.length > TREE_FROM)) return { ...base, kind: "tree", groupings };
    return { ...base, kind: "list" };
  });
}

/** The pill's words for a selection (GRA-FLT-002): "All", "None", the value, two short values, or "23 of 130". */
export function filterSummary(values: readonly string[], selected: readonly string[] | null | undefined): string {
  if (!selected) return "All";
  const on = values.filter((v) => selected.includes(v));
  if (on.length === values.length) return "All";
  if (on.length === 0) return "None";
  if (on.length === 1) return on[0]!;
  if (on.length === 2 && on.join(", ").length <= 28) return on.join(", ");
  return `${on.length} of ${values.length}`;
}

/** A from-to year summary: "FY2026 to FY2037", or the one year. */
export function yearsSummary(from: string, to: string): string {
  return from === to ? from : `${from} to ${to}`;
}

/** The years from and to, both included, as a filter; null when that is every year. */
export function yearRange(values: readonly string[], from: string, to: string): string[] | null {
  const a = values.indexOf(from), b = values.indexOf(to);
  if (a < 0 || b < 0) return null;
  const [lo, hi] = a <= b ? [a, b] : [b, a];
  return lo === 0 && hi === values.length - 1 ? null : values.slice(lo, hi + 1);
}

/**
 * One year slider with two handles (GRA-022): move the first or last handle to a year's place in the list; a handle
 * stops at the other one rather than passing it. Returns the new from and to.
 */
export function moveYearHandle(all: readonly string[], from: string, to: string, handle: "first" | "last", index: number): { from: string; to: string } {
  const fi = Math.max(0, all.indexOf(from)), ti = Math.max(0, all.indexOf(to));
  const i = Math.max(0, Math.min(all.length - 1, Math.round(index)));
  return handle === "first" ? { from: all[Math.min(i, ti)]!, to } : { from, to: all[Math.max(i, fi)]! };
}

/** Tick or untick some values; every value ticked is stored as null (no filter). */
export function setTicked(selected: readonly string[] | null | undefined, values: readonly string[], change: readonly string[], on: boolean): string[] | null {
  const cur = new Set(selected ?? values);
  for (const v of change) (on ? cur.add(v) : cur.delete(v));
  const next = values.filter((v) => cur.has(v));
  return next.length === values.length ? null : next;
}

/** A tree node: a group, or (with no children) one value. */
export interface TreeNode {
  key: string;
  label: string;
  /** Every value under the node (the value itself for a leaf), each once. */
  values: string[];
  children: TreeNode[];
}

const codeOf = (v: string) => CODE.exec(v)?.[1] ?? null;

/**
 * The values grouped as a tree (GRA-FLT-003). Grouped by columns, a value sits under every group its rows fall in; by
 * code, "1.1.01 X" sits under "1" then "1.1", and values without a code sit at the top. Groups and values in natural
 * order.
 */
export function buildTree(table: Table, column: string, grouping: Grouping | null, values: readonly string[]): TreeNode[] {
  const keep = new Set(values);
  const paths: { path: string[]; value: string }[] = [];
  if (!grouping) {
    for (const v of values) paths.push({ path: [], value: v });
  } else if (grouping.levels === "code") {
    for (const v of values) {
      const code = codeOf(v);
      const parts = code ? code.split(".") : [];
      paths.push({ path: parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join(".")), value: v });
    }
  } else {
    const levels = grouping.levels;
    const seen = new Set<string>();
    for (const r of table.rows) {
      const v = r[column] === null || r[column] === undefined ? BLANK : String(r[column]);
      if (!keep.has(v)) continue;
      const path = levels.map((l) => (r[l] === null || r[l] === undefined ? BLANK : String(r[l])));
      const id = JSON.stringify([path, v]);
      if (seen.has(id)) continue;
      seen.add(id);
      paths.push({ path, value: v });
    }
  }
  const root: TreeNode = { key: "", label: "", values: [], children: [] };
  for (const { path, value } of paths) {
    let node = root;
    for (const p of path) {
      const key = `${node.key}/${p}`;
      let child = node.children.find((c) => c.key === key);
      if (!child) {
        child = { key, label: p, values: [], children: [] };
        node.children.push(child);
      }
      node = child;
    }
    if (!node.children.some((c) => c.key === leafKey(node.key, value))) node.children.push({ key: leafKey(node.key, value), label: value, values: [value], children: [] });
  }
  const finish = (n: TreeNode): TreeNode => {
    const children = n.children.map(finish).sort((a, b) => Number(isLeafKey(a.key)) - Number(isLeafKey(b.key)) || naturalSort(a.label, b.label));
    const vals = isLeafKey(n.key) ? n.values : [...new Set(children.flatMap((c) => c.values))].sort(naturalSort);
    return { ...n, children, values: vals };
  };
  return finish(root).children;
}

const leafKey = (parent: string, value: string) => `${parent}\u0000${value}`;
const isLeafKey = (key: string) => key.includes("\u0000");

/** "on" when every value under the node is ticked, "off" when none is, else "part". */
export function tickState(node: TreeNode, selected: readonly string[] | null | undefined): "on" | "part" | "off" {
  if (!selected) return "on";
  const n = node.values.filter((v) => selected.includes(v)).length;
  return n === node.values.length ? "on" : n === 0 ? "off" : "part";
}

/** The tree cut to the values whose name holds the search words (any case), with the groups above them. */
export function searchTree(nodes: readonly TreeNode[], query: string): TreeNode[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...nodes];
  const walk = (n: TreeNode): TreeNode | null => {
    if (!n.children.length) return n.label.toLowerCase().includes(q) ? n : null;
    const children = n.children.map(walk).filter((c): c is TreeNode => c !== null);
    if (!children.length) return null;
    return { ...n, children, values: [...new Set(children.flatMap((c) => c.values))].sort(naturalSort) };
  };
  return nodes.map(walk).filter((c): c is TreeNode => c !== null);
}

/** Every value in a (searched) tree, each once. */
export function treeValues(nodes: readonly TreeNode[]): string[] {
  return [...new Set(nodes.flatMap((n) => n.values))].sort(naturalSort);
}

/**
 * "Compared with" (GRA-FLT-004): one choice for the old Baseline and Show controls. "" is nothing; "line:V" draws
 * version V as a dashed baseline; "change:V" shows each version's change from V. Picking one clears the other.
 */
export function compareChoice(spec: ChartSpec): string {
  if (spec.compare?.baseline) return `change:${spec.compare.baseline}`;
  if (spec.baseline) return `line:${spec.baseline}`;
  return "";
}

export function withCompareChoice(spec: ChartSpec, choice: string): ChartSpec {
  const { baseline: _b, compare: _c, ...rest } = spec;
  if (choice.startsWith("change:")) return { ...rest, compare: { baseline: choice.slice(7), mode: "difference" } };
  if (choice.startsWith("line:")) return { ...rest, baseline: choice.slice(5), compare: null };
  return { ...rest, compare: null };
}

const TYPE_WORDS: Record<ChartSpec["type"], string> = { stacked: "stacked bars", bar: "side-by-side bars", line: "lines", area: "stacked area" };

/** The phone's Chart panel summary (GRA-FLT-005): "Amount by FY, split by Group, stacked bars". */
export function chartSummary(spec: ChartSpec): string {
  const split = spec.drill ? spec.drill.hierarchy : spec.series;
  return `${spec.measure} by ${spec.x}${split ? `, split by ${split}` : ""}, ${TYPE_WORDS[spec.type]}`;
}

/** The phone's Filters panel summary and count: each filter that narrows, as "Label: summary". */
export function filtersSummary(defs: readonly FilterDef[], spec: ChartSpec, years?: string | null): { count: number; text: string } {
  const parts: string[] = [];
  for (const d of defs) {
    if (d.kind === "hidden") continue;
    if (d.kind === "years") {
      if (years) parts.push(years);
      else if (spec.filters[d.column]) parts.push(filterSummary(d.values, spec.filters[d.column]));
      continue;
    }
    const sel = spec.filters[d.column];
    if (!sel || filterSummary(d.values, sel) === "All") continue;
    parts.push(d.column === "Version" ? filterSummary(d.values, sel) : `${d.label}: ${filterSummary(d.values, sel)}`);
  }
  return { count: parts.length, text: parts.length ? parts.join(" · ") : "None: everything shown" };
}
