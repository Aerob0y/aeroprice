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
import { runsByVersion } from "../sharedRows.js";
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
  // The routes are looked up again and again (once for each wash-up re-run), so they are kept with the table (ENG-029).
  let kept = finders.get(alloc.rows);
  if (!kept) finders.set(alloc.rows, (kept = findRoutes(alloc, steps)));
  return kept;
}

const finders = new WeakMap<Table["rows"], ReturnType<typeof findRoutes>>();

function findRoutes(alloc: Table, steps: Column[]) {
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

const amounts = new WeakMap<Table["rows"], ReadonlyMap<string, Decimal>>();

/**
 * An allocated table's Amount added up by version, year and end point, in the order its rows come, by the key
 * `JSON.stringify([version, fy, end point])` (blank: null). Several nodes need these sums of the same large table, so
 * they are kept with it (ENG-029).
 */
export function amountsByEndPoint(table: Table): ReadonlyMap<string, Decimal> {
  const kept = amounts.get(table.rows);
  if (kept) return kept;
  const text = (v: unknown) => (v === null || v === undefined ? null : String(v));
  const sums = new Map<string, { of: (string | null)[]; amount: Decimal }>();
  for (const r of table.rows) {
    if (r.Amount === null || r.Amount === undefined) continue;
    const of = [text(r.Version), text(r.FY), text(r["End point"])];
    const key = `${of[0] ?? "\u0001"}\u0000${of[1] ?? "\u0001"}\u0000${of[2] ?? "\u0001"}`;
    const s = sums.get(key);
    if (!s) sums.set(key, { of, amount: ZERO.plus(String(r.Amount)) });
    else if (r.Amount !== "0") s.amount = s.amount.plus(String(r.Amount));
  }
  const out = new Map([...sums.values()].map(({ of, amount }) => [JSON.stringify(of), amount]));
  amounts.set(table.rows, out);
  return out;
}

export const ASSET_TOTALS = "asset_totals";
const ZERO = new Decimal(0);
/** The asset roll-forward amounts summed in `asset_totals`. */
export const ASSET_TOTAL_FIELDS = ["Opening", "Closing", "Additions", "Revaluation", "Depreciation", "Disposals", "Opening gross", "Tax depreciation"] as const;

type Sums = (Decimal | null)[];
type Pools = Map<string, { line: Table["rows"][number]; values: Sums }>;

/** Which roll-forward lines `assetTotalRows` adds up: all of them, or one Source's and one version's. */
export interface TotalledLines {
  source?: string;
  version?: string;
}

/** Sums worked out for the runs of a noted table (ENG-031), by the runs' contents; three nodes start from the same ones. */
const sumsOfRuns = new WeakMap<Table["rows"], Map<string, Pools>>();

/** Reads each value text as a Decimal once: versions share most of their lines' values (CALC-AST-021). */
function reader(): (v: unknown) => Decimal {
  const read = new Map<string, Decimal>();
  return (v) => {
    const text = String(v);
    let d = read.get(text);
    if (d === undefined) read.set(text, (d = new Decimal(text)));
    return d;
  };
}

/** The key of a pool and year in the sums of some runs (`version` is blank there, as versions share them). */
const poolKey = (version: string, r: Table["rows"][number]) => `${version}\u0000${String(r.FY ?? null)}\u0000${r.Pool === null || r.Pool === undefined ? "\u0001" : String(r.Pool)}`;

const copyPools = (pools: Pools): Pools => new Map([...pools].map(([k, p]) => [k, { line: p.line, values: [...p.values] }]));

/**
 * The sums of a roll-forward's runs, made while its lines are rolled (ENG-031): their values are at hand then, and need
 * not be read back from the table's text. A run of lines already rolled for another version, after different runs, is
 * left for `assetTotalRows` to add up.
 */
export class RollSums {
  private readonly known = new Map<string, Pools>();
  private sofar: Pools | null = new Map();
  private contents = "";
  private adding: Pools | null = null;

  startVersion(): void {
    this.sofar = new Map();
    this.contents = "";
  }

  /** A run whose lines are about to be rolled; each row then goes to `add`. */
  startRun(content: number): void {
    this.contents += `${content},`;
    this.adding = this.sofar && copyPools(this.sofar);
    this.sofar = this.adding;
    if (this.adding) this.known.set(this.contents, this.adding);
  }

  /** A run that repeats one rolled before. */
  repeatRun(content: number): void {
    this.contents += `${content},`;
    this.adding = null;
    this.sofar = this.known.get(this.contents) ?? null;
  }

  /** A row's values, in the order of ASSET_TOTAL_FIELDS. */
  add(row: Table["rows"][number], amounts: readonly Decimal[]): void {
    if (!this.adding) return;
    const key = poolKey("", row);
    const rec = this.adding.get(key);
    if (!rec) this.adding.set(key, { line: row, values: amounts.map((d) => ZERO.plus(d)) });
    else for (let i = 0; i < amounts.length; i++) if (!amounts[i]!.isZero()) rec.values[i] = rec.values[i]!.plus(amounts[i]!);
  }

  /** Note the sums for the finished table. */
  keep(rows: Table["rows"]): void {
    sumsOfRuns.set(rows, this.known);
  }
}

/** Add a line's amounts to its sums. */
function addAmounts(values: Sums, r: Table["rows"][number], decimal: (v: unknown) => Decimal, skip: Set<string> | null): void {
  for (let i = 0; i < ASSET_TOTAL_FIELDS.length; i++) {
    const f = ASSET_TOTAL_FIELDS[i]!;
    if (skip?.has(f)) continue;
    // A line without a tax depreciation is depreciated for tax as for book.
    const v = f === "Tax depreciation" ? (r[f] ?? r.Depreciation) : r[f];
    if (v === null || v === undefined) continue;
    const sum = values[i];
    // Adding zero leaves a sum as it is, so it is skipped (most additions and disposals are zero).
    if (v === "0" && sum) continue;
    const d = decimal(v);
    values[i] = sum === null || sum === undefined ? ZERO.plus(d) : d.isZero() ? sum : sum.plus(d);
  }
}

/** Pool sums spread along each pool's routes and added per Version, FY and End point. */
function spread(pools: Iterable<{ line: Table["rows"][number]; values: Sums }>, alloc: Table): Table["rows"] {
  const { routesFor, shareOf } = routeFinder(alloc, alloc.columns.filter((c) => c.name.startsWith("Step ")));
  const sums = new Map<string, { version: unknown; fy: unknown; end: unknown; values: Sums }>();
  for (const { line, values } of pools) {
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
 * The asset roll-forward lines summed per Version, FY and End point, as `asset_totals` gives them (CALC-ALLOC-006),
 * optionally only some of the lines (CALC-RRS-001 sums the existing assets this way). Isolate's rules apply.
 */
export function assetTotalRows(costs: Table, alloc: Table, isolate: unknown, which: TotalledLines = {}): Table["rows"] {
  // Isolate (CALC-ISO-002): a line whose depreciation (with its tax depreciation) or revaluation is not kept adds none.
  const rules = blockRules(isolate as Parameters<typeof blockRules>[0]);
  const dropped = (r: Table["rows"][number]) => {
    const out = new Set<string>();
    if (!keeps(rules.depreciation, r)) out.add("Depreciation").add("Tax depreciation");
    if (!keeps(rules.revaluation, r)) out.add("Revaluation");
    return out;
  };
  const ruled = !!(rules.depreciation || rules.revaluation);
  const decimal = reader();
  // Lines added up per version, year and pool, in the order they come.
  const addLine = (pools: Pools, r: Table["rows"][number], version: string) => {
    const key = poolKey(version, r);
    let rec = pools.get(key);
    if (!rec) pools.set(key, (rec = { line: r, values: ASSET_TOTAL_FIELDS.map(() => null) }));
    addAmounts(rec.values, r, decimal, ruled ? dropped(r) : null);
  };
  const byVersion = ruled ? null : runsByVersion(costs.rows);
  if (!byVersion) {
    const pools: Pools = new Map();
    for (const r of costs.rows) {
      if ((which.source !== undefined && r.Source !== which.source) || (which.version !== undefined && String(r.Version) !== which.version)) continue;
      addLine(pools, r, String(r.Version ?? null));
    }
    return spread(pools.values(), alloc);
  }
  let known = sumsOfRuns.get(costs.rows);
  if (!known) sumsOfRuns.set(costs.rows, (known = new Map()));
  const pools: { line: Table["rows"][number]; values: Sums }[] = [];
  for (const { version, runs } of byVersion) {
    if (which.version !== undefined && version !== which.version) continue;
    // A version whose runs so far repeat another's has the same sums so far, so they are taken from it (ENG-031).
    let mine: Pools = new Map();
    let contents = "";
    for (const run of runs) {
      if (which.source !== undefined && run.source !== which.source) continue;
      contents += `${run.content},`;
      let sums = known.get(contents);
      if (!sums) {
        known.set(contents, (sums = copyPools(mine)));
        for (let i = run.start; i < run.end; i++) addLine(sums, costs.rows[i]!, "");
      }
      mine = sums;
    }
    for (const p of mine.values()) pools.push({ line: { ...p.line, Version: version }, values: p.values });
  }
  return spread(pools, alloc);
}

/** What `lineTotalRows` keeps between calls: each pool's sums by year, by the lines in it. */
export interface KeptTotals {
  ids: Map<Table["rows"], number>;
  pools: Map<string, Map<string, { line: Table["rows"][number]; values: Sums }>>;
  decimal: (v: unknown) => Decimal;
}

export const keptTotals = (): KeptTotals => ({ ids: new Map(), pools: new Map(), decimal: reader() });

/**
 * `assetTotalRows` of one version's lines, each given as its rows, for the wash-ups' re-runs (ENG-029): a pool whose
 * lines are all ones added up before, in the same order, has the same sums, so only the moved project's pools are
 * added up again.
 */
export function lineTotalRows(lines: readonly Table["rows"][], alloc: Table, kept: KeptTotals): Table["rows"] {
  const byPool = new Map<unknown, { lines: Table["rows"][]; ids: number[] }>();
  // Each pool and year where it first comes, which is the order `assetTotalRows` takes them in.
  const order: { pool: unknown; fy: string }[] = [];
  const seen = new Map<unknown, Set<string>>();
  for (const rows of lines) {
    if (!rows.length) continue;
    const pool = rows[0]!.Pool ?? null;
    let id = kept.ids.get(rows);
    if (id === undefined) kept.ids.set(rows, (id = kept.ids.size));
    let p = byPool.get(pool);
    if (!p) byPool.set(pool, (p = { lines: [], ids: [] })), seen.set(pool, new Set());
    p.lines.push(rows);
    p.ids.push(id);
    const years = seen.get(pool)!;
    for (const r of rows) {
      const fy = String(r.FY);
      if (years.has(fy)) continue;
      years.add(fy);
      order.push({ pool, fy });
    }
  }
  const sums = new Map<unknown, Map<string, { line: Table["rows"][number]; values: Sums }>>();
  for (const [pool, p] of byPool) {
    const key = p.ids.join();
    let years = kept.pools.get(key);
    if (!years) {
      kept.pools.set(key, (years = new Map()));
      for (const rows of p.lines) {
        for (const r of rows) {
          const fy = String(r.FY);
          let rec = years.get(fy);
          if (!rec) years.set(fy, (rec = { line: r, values: ASSET_TOTAL_FIELDS.map(() => null) }));
          addAmounts(rec.values, r, kept.decimal, null);
        }
      }
    }
    sums.set(pool, years);
  }
  return spread(order.map(({ pool, fy }) => sums.get(pool)!.get(fy)!), alloc);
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
