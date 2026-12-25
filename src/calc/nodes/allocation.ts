/**
 * Allocation (spec CALC-ALLOC). Allocators are a tree of any depth: each row
 * says what share of a node's cost goes to another node (From -> To, Share).
 * A node that receives cost may pass it on again, e.g.
 *   Corporate -> Airfield -> Airfield till -> General aviation -> Helicopters.
 * A node with no outgoing rows is an end point.
 *
 * Node "allocation": for every version, financial year and starting node, the
 * share that reaches each end point, with the route as Step 1..Step N columns.
 * Node "allocated:<dataset>": a cost dataset with a Pool column, spread along
 * those routes. Every amount that goes in comes out.
 */
import type { CalcNode } from "../../contracts/node.js";
import type { Column, Table } from "../../contracts/table.js";
import { Decimal } from "../decimal.js";
import { blockRules, ISOLATE_SETTING, keeps } from "../isolate.js";
import { ALL_YEARS, inputNodeId } from "./inputs.js";

export const ALLOCATION = "allocation";
export const allocatedId = (dataset: string) => `allocated:${dataset}`;
const ANY_VERSION = "\u0000any";

interface Route {
  steps: string[];
  share: Decimal;
}

/** Routes from every node with outgoing rows, keyed by version (or ANY_VERSION), FY, start node. */
function routes(alloc: Table, fys: string[]): Map<string, Route[]> {
  const versioned = alloc.columns.some((c) => c.name === "Version");
  const byVersion = new Map<string, Table["rows"]>();
  for (const r of alloc.rows) {
    const v = versioned ? String(r.Version) : ANY_VERSION;
    byVersion.set(v, [...(byVersion.get(v) ?? []), r]);
  }
  const out = new Map<string, Route[]>();
  for (const [v, rows] of [...byVersion].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    for (const fy of fys) {
      // A node's dated rows for this year replace its undated rows.
      const edges = new Map<string, { to: string; share: Decimal }[]>();
      const dated = new Set(rows.filter((r) => r.FY === fy).map((r) => String(r.From)));
      for (const r of rows) {
        const from = String(r.From);
        const applies = r.FY === fy || ((r.FY === ALL_YEARS || r.FY === undefined) && !dated.has(from));
        if (!applies) continue;
        const share = new Decimal(String(r.Share ?? "0"));
        if (share.isNegative()) throw new Error(`allocators: ${from} to ${String(r.To)} has a negative share (${v === ANY_VERSION ? "" : `${v}, `}${fy})`);
        if (share.isZero()) continue;
        edges.set(from, [...(edges.get(from) ?? []), { to: String(r.To), share }]);
      }
      for (const [from, list] of edges) {
        const total = list.reduce((t, e) => t.plus(e.share), new Decimal(0));
        if (!total.equals(1)) {
          throw new Error(`allocators: shares from ${from} add to ${total.toString()}, not 1 (${v === ANY_VERSION ? "" : `${v}, `}${fy})`);
        }
      }
      const walk = (node: string, path: string[], share: Decimal, acc: Route[]) => {
        const next = edges.get(node);
        if (!next) {
          acc.push({ steps: path, share });
          return;
        }
        for (const e of [...next].sort((a, b) => (a.to < b.to ? -1 : 1))) {
          if (e.to === path[0] || path.includes(e.to)) throw new Error(`allocators: ${[...path, e.to].join(" -> ")} goes round in a loop (${fy})`);
          walk(e.to, [...path, e.to], share.times(e.share), acc);
        }
      };
      for (const start of [...edges.keys()].sort()) {
        const acc: Route[] = [];
        walk(start, [], new Decimal(1), acc);
        // The start node is checked for loops through its own name too.
        if (acc.some((a) => a.steps.includes(start))) throw new Error(`allocators: ${start} allocates back to itself (${fy})`);
        out.set(JSON.stringify([v, fy, start]), acc);
      }
    }
  }
  return out;
}

const stepCols = (n: number): Column[] => Array.from({ length: n }, (_, i) => ({ name: `Step ${i + 1}`, role: "dimension" as const, type: "string" as const }));

function fyList(timegrid: Table): string[] {
  return timegrid.rows.map((r) => String(r.fy));
}

export const allocationNode: CalcNode = {
  id: ALLOCATION,
  version: 1,
  reads: { datasets: [], settings: [], nodes: [inputNodeId("allocators"), "timegrid"] },
  run({ nodes }) {
    const all = routes(nodes[inputNodeId("allocators")]!, fyList(nodes.timegrid!));
    const depth = Math.max(1, ...[...all.values()].flat().map((r) => r.steps.length));
    const rows: Table["rows"] = [];
    for (const [key, list] of all) {
      const [v, fy, start] = JSON.parse(key) as [string, string, string];
      for (const r of list) {
        const row: Table["rows"][number] = { Version: v === ANY_VERSION ? null : v, FY: fy, Pool: start, "End point": r.steps.at(-1) ?? start };
        stepCols(depth).forEach((c, i) => (row[c.name] = r.steps[i] ?? null));
        row.Share = r.share.toString();
        rows.push(row);
      }
    }
    const steps = stepCols(depth);
    return {
      name: ALLOCATION,
      columns: [
        { name: "Version", role: "dimension", type: "string" },
        { name: "FY", role: "dimension", type: "string" },
        { name: "Pool", role: "dimension", type: "string" },
        { name: "End point", role: "attribute", type: "string" },
        ...steps,
        { name: "Share", role: "fact", type: "decimal", unit: "share" },
      ],
      rows,
      hierarchies: [{ name: "Route", levels: steps.map((s) => s.name) }],
    };
  },
};

/**
 * The allocation routes of a cost row (by its Version, FY and Pool) and each route's share as a Decimal, read once.
 * A pool with no allocator rows keeps its cost: it is its own end point.
 */
function routeFinder(alloc: Table, steps: Column[]) {
  const byStart = new Map<string, Table["rows"]>();
  for (const r of alloc.rows) {
    const key = JSON.stringify([r.Version ?? ANY_VERSION, r.FY, r.Pool]);
    const list = byStart.get(key);
    if (list) list.push(r);
    else byStart.set(key, [r]);
  }
  const shares = new Map<string, Decimal>();
  const shareOf = (route: Table["rows"][number]) => {
    const text = String(route.Share);
    let d = shares.get(text);
    if (!d) shares.set(text, (d = new Decimal(text)));
    return d;
  };
  const ownRoutes = new Map<string, Table["rows"]>();
  const routesFor = (r: Table["rows"][number]): Table["rows"] => {
    const pool = r.Pool === null || r.Pool === undefined ? null : String(r.Pool);
    const found = pool === null ? undefined : byStart.get(JSON.stringify([r.Version ?? ANY_VERSION, r.FY, pool])) ?? byStart.get(JSON.stringify([ANY_VERSION, r.FY, pool]));
    if (found) return found;
    const own = pool ?? "(no pool)";
    let list = ownRoutes.get(own);
    if (!list) ownRoutes.set(own, (list = [{ Share: "1", "End point": own, ...Object.fromEntries(steps.map((s, i) => [s.name, i === 0 ? own : null])) }]));
    return list;
  };
  return { routesFor, shareOf };
}

/**
 * Spread a table's amounts along the allocation routes of its Pool. The table is the
 * input node of a dataset, or another node (e.g. asset_roll) when `source` is given.
 */
export function allocatedNode(dataset: string, source: string = inputNodeId(dataset)): CalcNode {
  return {
    id: allocatedId(dataset),
    version: 2,
    reads: { datasets: [], settings: [], nodes: [source, ALLOCATION] },
    run({ nodes }) {
      const costs = nodes[source]!;
      const alloc = nodes[ALLOCATION]!;
      const steps = alloc.columns.filter((c) => c.name.startsWith("Step "));
      const { routesFor, shareOf } = routeFinder(alloc, steps);
      // A fact that may not be added up (a line's remaining life, CALC-LIFE-001) is not an amount to spread: left out.
      const facts = costs.columns.filter((c) => c.role === "fact" && (c.type === "decimal" || c.type === "integer") && c.aggregation?.kind !== "none");
      const keep = costs.columns.filter((c) => c.role !== "fact");
      const rows: Table["rows"] = [];
      for (const r of costs.rows) {
        // Each amount is read once as a Decimal and then spread along every route.
        const amounts = facts.map((f) => {
          const v = r[f.name];
          return v === null || v === undefined ? null : new Decimal(String(v));
        });
        for (const route of routesFor(r)) {
          const out: Table["rows"][number] = {};
          for (const c of keep) out[c.name] = r[c.name] ?? null;
          out["End point"] = route["End point"] ?? null;
          for (const s of steps) out[s.name] = route[s.name] ?? null;
          const share = shareOf(route);
          facts.forEach((f, i) => {
            const v = amounts[i];
            out[f.name] = v === null || v === undefined ? null : v.times(share).toString();
          });
          rows.push(out);
        }
      }
      return {
        name: allocatedId(dataset),
        columns: [...keep, { name: "End point", role: "attribute" as const, type: "string" as const }, ...steps, ...facts.map((f) => ({ ...f, type: "decimal" as const }))],
        rows,
        hierarchies: [...(costs.hierarchies ?? []), { name: "Route", levels: steps.map((s) => s.name) }],
      };
    },
  };
}

export const ASSET_TOTALS = "asset_totals";
const ZERO = new Decimal(0);
/** The asset roll-forward amounts summed in `asset_totals`. */
export const ASSET_TOTAL_FIELDS = ["Opening", "Closing", "Additions", "Revaluation", "Depreciation", "Disposals", "Opening gross", "Tax depreciation"] as const;

/**
 * The asset roll-forward lines summed per Version, FY and End point, as `asset_totals` gives them (CALC-ALLOC-006),
 * optionally only the lines `only` keeps (CALC-RRS-001 sums the existing assets this way). Isolate's rules apply.
 */
export function assetTotalRows(costs: Table, alloc: Table, isolate: unknown, only?: (r: Table["rows"][number]) => boolean, read = new Map<string, Decimal>()): Table["rows"] {
    // Isolate (CALC-ISO-002): a line whose depreciation (with its tax depreciation) or revaluation is not kept adds none.
    const rules = blockRules(isolate as Parameters<typeof blockRules>[0]);
    const dropped = (r: Table["rows"][number]) => {
      const out = new Set<string>();
      if (!keeps(rules.depreciation, r)) out.add("Depreciation").add("Tax depreciation");
      if (!keeps(rules.revaluation, r)) out.add("Revaluation");
      return out;
    };
    const ruled = !!(rules.depreciation || rules.revaluation);
    const steps = alloc.columns.filter((c) => c.name.startsWith("Step "));
    const { routesFor, shareOf } = routeFinder(alloc, steps);
    // Lines added up per version, year and pool, in the order they come. Versions share most of their lines'
    // values (existing assets, CALC-AST-021), so each value text is read as a Decimal once; `read` holds them.
    const decimal = (v: unknown) => {
      const text = String(v);
      let d = read.get(text);
      if (d === undefined) read.set(text, (d = new Decimal(text)));
      return d;
    };
    const pools = new Map<string, { line: Table["rows"][number]; values: (Decimal | null)[] }>();
    const fields = ASSET_TOTAL_FIELDS.length;
    for (const r of costs.rows) {
      if (only && !only(r)) continue;
      const key = `${String(r.Version ?? null)}\u0000${String(r.FY ?? null)}\u0000${r.Pool === null || r.Pool === undefined ? "\u0001" : String(r.Pool)}`;
      let rec = pools.get(key);
      if (!rec) pools.set(key, (rec = { line: r, values: ASSET_TOTAL_FIELDS.map(() => null) }));
      const values = rec.values;
      const skip = ruled ? dropped(r) : null;
      for (let i = 0; i < fields; i++) {
        const f = ASSET_TOTAL_FIELDS[i]!;
        if (skip?.has(f)) continue;
        // A line without a tax depreciation is depreciated for tax as for book.
        const v = f === "Tax depreciation" ? (r[f] ?? r.Depreciation) : r[f];
        if (v === null || v === undefined) continue;
        const d = decimal(v);
        const sum = values[i];
        // Adding zero leaves a sum as it is, so it is skipped (most additions and disposals are zero).
        values[i] = sum === null || sum === undefined ? ZERO.plus(d) : d.isZero() ? sum : sum.plus(d);
      }
    }
    const sums = new Map<string, { version: unknown; fy: unknown; end: unknown; values: (Decimal | null)[] }>();
    for (const { line, values } of pools.values()) {
      for (const route of routesFor(line)) {
        const end = route["End point"] ?? null;
        const key = JSON.stringify([String(line.Version), String(line.FY), String(end)]);
        let rec = sums.get(key);
        if (!rec) sums.set(key, (rec = { version: line.Version ?? null, fy: line.FY ?? null, end, values: ASSET_TOTAL_FIELDS.map(() => null) }));
        const share = shareOf(route);
        const out = rec.values;
        values.forEach((v, i) => {
          if (v !== null) out[i] = (out[i] ?? ZERO).plus(v.times(share));
        });
      }
    }
    const rows: Table["rows"] = [];
    for (const { version, fy, end, values } of sums.values()) {
      const row: Table["rows"][number] = { Version: version as string | null, FY: fy as string | null, "End point": end as string | null };
      ASSET_TOTAL_FIELDS.forEach((f, i) => (row[f] = values[i]?.toString() ?? null));
      rows.push(row);
    }
  return rows;
}

/**
 * Node "asset_totals" (CALC-ALLOC-006): the asset roll-forward per Version, FY and End point. The lines are first
 * added up per Version, FY and Pool, and each pool's sums are then spread along its routes, so a large register
 * costs one multiplication per pool and route rather than one per line and route. The building blocks and the
 * checks read these totals; the line-by-line `allocated:asset_roll` is only for viewing (CALC-ALLOC-007).
 */
export function assetTotalsNode(source: string): CalcNode {
  return {
    id: ASSET_TOTALS,
    version: 2,
    reads: { datasets: [], settings: [], optionalSettings: [ISOLATE_SETTING], nodes: [source, ALLOCATION] },
    run({ settings, nodes }) {
      return assetTotalsTable(assetTotalRows(nodes[source]!, nodes[ALLOCATION]!, settings[ISOLATE_SETTING]));
    },
  };
}

export function assetTotalsTable(rows: Table["rows"]): Table {
  const money = (name: string) => ({ name, role: "fact" as const, type: "decimal" as const, unit: "$000" });
  return {
    name: ASSET_TOTALS,
    columns: [
      { name: "Version", role: "dimension", type: "string" },
      { name: "FY", role: "dimension", type: "string" },
      { name: "End point", role: "dimension", type: "string" },
      ...ASSET_TOTAL_FIELDS.map((f) => (f === "Opening" ? { ...money(f), aggregation: { kind: "snapshot" as const, period: "FY" } } : money(f))),
    ],
    rows,
  };
}

/**
 * Two `asset_totals` tables added together per Version, FY and End point (CALC-WASH-008): rows of `a` first, then
 * keys only in `b`; a field blank in both stays blank.
 */
export function addAssetTotals(a: Table, b: Table): Table {
  const sums = new Map<string, Table["rows"][number]>();
  for (const r of [...a.rows, ...b.rows]) {
    const key = JSON.stringify([String(r.Version), String(r.FY), String(r["End point"])]);
    const had = sums.get(key);
    if (!had) {
      sums.set(key, { ...r });
      continue;
    }
    for (const f of ASSET_TOTAL_FIELDS) {
      const x = had[f];
      const y = r[f];
      if (y === null || y === undefined) continue;
      had[f] = x === null || x === undefined ? y : new Decimal(String(x)).plus(String(y)).toString();
    }
  }
  return { ...a, rows: [...sums.values()] };
}
