/**
 * Engine core. Runs calculation nodes in dependency order and reuses a node's
 * cached result whenever its input hash has not changed.
 *
 * Input hash of a node = hash(node id, node version, the datasets and settings
 * it declares, and the output hashes of the nodes it reads). If none of those
 * changed, the result cannot have changed, so the node is not run.
 */
import { WARNING_COLUMN, type CalcNode, type NodeInputs } from "../contracts/node.js";
import type { ModelState } from "../contracts/state.js";
import { parseTable, type Table } from "../contracts/table.js";
import { buildGraph, type Graph } from "./graph.js";
import { hashValue } from "./sha256.js";
import type { SnapshotEntry } from "./snapshot.js";

export interface NodeResult {
  table: Table;
  inputHash: string;
  outputHash: string;
}

export interface RunReport {
  /** Nodes that were calculated in this run, in order. */
  ran: string[];
  /** Nodes whose cached result was reused. */
  reused: string[];
  /** Output hash per node after the run. */
  outputHashes: Record<string, string>;
  /** Nodes that failed, with the message; their dependents are skipped. */
  errors: Record<string, string>;
  /** Nodes not run because a node they read failed. */
  skipped: string[];
  /** Warnings per node, from the rows of a result with a Warning column (ran or reused); nodes without warnings are left out. */
  warnings: Record<string, string[]>;
  /** Milliseconds each node took in this run (run or reused), for finding what is slow (ENG-027). */
  timings: Record<string, number>;
  /**
   * True when the run was cancelled at a node boundary. Nodes not reached keep
   * whatever result an earlier run left; the next run recalculates them only if
   * their input hash differs, so a cancelled run never leaves the cache wrong.
   */
  cancelled?: boolean;
}

/** What happened to one node, sent as soon as that node is done. */
export interface NodeEvent {
  id: string;
  status: "ran" | "reused" | "failed" | "skipped";
  /** The node's result, when it has one (ran or reused). */
  table?: Table;
  outputHash?: string;
  error?: string;
  /** Milliseconds the node took, when it was built after its run (ENG-026, ENG-032). */
  ms?: number;
}

export interface RunOptions {
  /**
   * Nodes to leave for after the run (ENG-032), each then built with `demand`. One that a node in the run reads is run
   * all the same.
   */
  leaveOut?: ReadonlySet<string>;
  /** Checked before each node; returning true stops the run there. */
  cancelled?: () => boolean;
  /** Called after each node, in run order. */
  onNode?: (event: NodeEvent) => void;
}

export interface AsyncRunOptions extends RunOptions {
  /** Awaited before each node, so newer requests can arrive (for example a macrotask yield in a worker). */
  pause?: () => Promise<void>;
}

export class Engine {
  private readonly graph: Graph;
  private readonly cache = new Map<string, NodeResult>();
  /** Frozen copies of datasets, by content hash, kept while that content is in the model. */
  private copies = new Map<string, Table>();
  /** The datasets of the run in progress: each hashed and copied once per run, not once per node (ENG-024). */
  private runDatasets = new Map<Table, { table: Table; hash: string }>();
  /** The model and failed nodes of the last run, for building on-demand nodes from its results (ENG-026). */
  private lastState: ModelState | null = null;
  private failed = new Set<string>();
  /** The nodes the last run left for later (ENG-032). */
  private left = new Set<string>();

  constructor(nodes: readonly CalcNode[]) {
    this.graph = buildGraph(nodes);
  }

  /** The nodes a run calculates, in run order; on-demand nodes (ENG-026) are left out. */
  get order(): readonly string[] {
    return this.graph.order.filter((id) => !this.graph.nodes.get(id)!.onDemand);
  }

  /** The nodes built only when asked for (ENG-026). */
  get onDemand(): readonly string[] {
    return this.graph.order.filter((id) => this.graph.nodes.get(id)!.onDemand);
  }

  result(id: string): Table {
    const r = this.cache.get(id);
    if (!r) throw new Error(`No result for node ${id}; run the engine first`);
    return r.table;
  }

  run(state: ModelState, options: RunOptions = {}): RunReport {
    const report = emptyReport();
    for (const _ of this.steps(state, report, options)) {
      if (options.cancelled?.()) {
        report.cancelled = true;
        break;
      }
    }
    return report;
  }

  /** Like `run`, but awaits `pause` before each node so a newer edit can cancel it at a node boundary. */
  async runAsync(state: ModelState, options: AsyncRunOptions = {}): Promise<RunReport> {
    const report = emptyReport();
    for (const _ of this.steps(state, report, options)) {
      if (options.pause) await options.pause();
      if (options.cancelled?.()) {
        report.cancelled = true;
        break;
      }
    }
    return report;
  }

  /** Of the nodes asked to be left out, those no other node of the run reads (ENG-032). */
  private leaves(leaveOut: ReadonlySet<string> | undefined): Set<string> {
    const read = new Set<string>();
    for (const n of this.graph.nodes.values()) if (!leaveOut?.has(n.id)) for (const r of n.reads.nodes) read.add(r);
    return new Set(this.graph.order.filter((id) => leaveOut?.has(id) && !read.has(id)));
  }

  /** Walk the nodes in order; yields before each node, which is where a run can be cancelled. */
  private *steps(state: ModelState, report: RunReport, { onNode, leaveOut }: RunOptions): Generator<void> {
    const failed = new Set<string>();
    // Each run hashes the datasets afresh, so a table changed in place is still seen as changed.
    this.runDatasets = new Map();
    const before = this.copies;
    this.copies = new Map();
    for (const t of Object.values(state.datasets)) {
      const hash = hashValue(t);
      const table = before.get(hash) ?? this.copies.get(hash) ?? freezeTable(structuredClone(t));
      this.copies.set(hash, table);
      this.runDatasets.set(t, { table, hash });
    }
    this.lastState = state;
    this.failed = failed;
    this.left = this.leaves(leaveOut);
    for (const id of this.graph.order) {
      const node = this.graph.nodes.get(id)!;
      // Built only when asked for (ENG-026), or left for after the run (ENG-032).
      if (node.onDemand || this.left.has(id)) continue;
      yield;
      if (node.reads.nodes.some((n) => failed.has(n))) {
        failed.add(id);
        this.cache.delete(id);
        report.skipped.push(id);
        onNode?.({ id, status: "skipped" });
        continue;
      }
      try {
        const t0 = performance.now();
        const status = this.runNode(node, state, report);
        report.timings[id] = performance.now() - t0;
        const r = this.cache.get(id)!;
        onNode?.({ id, status, table: r.table, outputHash: r.outputHash });
      } catch (e) {
        failed.add(id);
        this.cache.delete(id);
        const error = e instanceof Error ? e.message : String(e);
        report.errors[id] = error;
        onNode?.({ id, status: "failed", error });
      }
    }
  }

  /** Run one node, or reuse its cached result, and record what happened. */
  private runNode(node: CalcNode, state: ModelState, report: RunReport): "ran" | "reused" {
    const id = node.id;
    {
      const inputs = this.collectInputs(node, state);
      // Datasets are represented by their content hashes (worked out once per run), node results by their output hashes.
      const inputHash = hashValue({
        id: node.id,
        version: node.version,
        datasets: Object.fromEntries(node.reads.datasets.map((d) => [d, this.dataset(state.datasets[d]!).hash])),
        settings: inputs.settings,
        nodes: Object.fromEntries(
          node.reads.nodes.map((n) => [n, this.cache.get(n)!.outputHash]),
        ),
      });
      const cached = this.cache.get(id);
      const status = cached && cached.inputHash === inputHash ? "reused" : "ran";
      if (status === "reused") {
        report.reused.push(id);
      } else {
        // The result is validated and frozen once, so later nodes can read it without copying.
        const table = freezeTable(parseTable(node.run(inputs)));
        this.cache.set(id, { table, inputHash, outputHash: outputHashOf(table, inputHash) });
        report.ran.push(id);
      }
      const result = this.cache.get(id)!;
      report.outputHashes[id] = result.outputHash;
      if (result.table.columns.some((c) => c.name === WARNING_COLUMN)) {
        const found = result.table.rows.map((r) => r[WARNING_COLUMN]).filter((w) => w !== null && w !== undefined && w !== "").map(String);
        if (found.length) report.warnings[id] = found;
      }
      return status;
    }
  }

  /**
   * The cached results, in run order, for writing a snapshot (ENG-022). A node whose last run failed or was not
   * reached has no entry.
   */
  snapshot(): SnapshotEntry[] {
    const out: SnapshotEntry[] = [];
    for (const id of this.graph.order) {
      const r = this.cache.get(id);
      if (r) out.push({ id, inputHash: r.inputHash, outputHash: r.outputHash, table: r.table });
    }
    return out;
  }

  /**
   * Fill the cache from a snapshot (ENG-022). Entries for nodes this engine does not have are ignored. A seeded
   * result is reused only when the node's input hash on the next run equals the one stored with it, exactly as a
   * result from an earlier run would be; otherwise the node runs.
   */
  seed(entries: readonly SnapshotEntry[]): void {
    for (const e of entries) {
      if (!this.graph.nodes.has(e.id)) continue;
      this.cache.set(e.id, { table: freezeTable(e.table), inputHash: e.inputHash, outputHash: e.outputHash });
    }
  }

  /**
   * Build an on-demand node (ENG-026), or one the last run left for later (ENG-032), from the results of the last run, or reuse its cached result when its inputs
   * are unchanged. Throws when the node is unknown or not on demand, no run has been made, or a node it reads
   * failed or was not reached.
   */
  demand(id: string): NodeEvent {
    const node = this.graph.nodes.get(id);
    if (!node || !(node.onDemand || this.left.has(id))) throw new Error(`${id} is not a node built on demand`);
    const state = this.lastState;
    if (!state) throw new Error(`No run yet to build ${id} from`);
    const missing = node.reads.nodes.find((n) => this.failed.has(n) || !this.cache.has(n));
    if (missing) {
      this.cache.delete(id);
      return { id, status: "skipped" };
    }
    try {
      const t0 = performance.now();
      const status = this.runNode(node, state, emptyReport());
      const r = this.cache.get(id)!;
      return { id, status, table: r.table, outputHash: r.outputHash, ms: performance.now() - t0 };
    } catch (e) {
      this.cache.delete(id);
      return { id, status: "failed", error: e instanceof Error ? e.message : String(e) };
    }
  }

  /** Whether a node has a current result. */
  has(id: string): boolean {
    return this.cache.has(id);
  }

  /** A dataset as nodes see it: a frozen copy, with its content hash. */
  private dataset(t: Table): { table: Table; hash: string } {
    let d = this.runDatasets.get(t);
    if (!d) {
      const hash = hashValue(t);
      d = { table: this.copies.get(hash) ?? freezeTable(structuredClone(t)), hash };
      this.runDatasets.set(t, d);
    }
    return d;
  }

  private collectInputs(node: CalcNode, state: ModelState): NodeInputs {
    const datasets: Record<string, Table> = {};
    for (const d of node.reads.datasets) {
      const t = state.datasets[d];
      if (!t) throw new Error(`Node ${node.id} needs dataset ${d}, which is not loaded`);
      datasets[d] = this.dataset(t).table;
    }
    const settings: NodeInputs["settings"] = {};
    for (const s of node.reads.settings) {
      const v = state.settings[s];
      if (v === undefined) throw new Error(`Node ${node.id} needs setting ${s}, which is not set`);
      (settings as Record<string, unknown>)[s] = v;
    }
    for (const s of node.reads.optionalSettings ?? []) {
      const v = state.settings[s];
      if (v !== undefined) (settings as Record<string, unknown>)[s] = v;
    }
    const nodes: Record<string, Table> = {};
    // Cached results are frozen when stored.
    for (const n of node.reads.nodes) nodes[n] = this.cache.get(n)!.table;
    // Frozen: a node cannot change its inputs (ENG-007). Dataset copies and results are frozen once and shared; the
    // small settings object is copied for each node.
    return Object.freeze({ datasets: Object.freeze(datasets), settings: deepFreeze(structuredClone(settings)), nodes: Object.freeze(nodes) });
  }
}

/**
 * A result with more cells than this is identified by its input hash rather than by hashing its content (ENG-028).
 * Hashing a large asset roll-forward took longer than calculating it; nodes are pure, so the same inputs always
 * give the same result.
 */
export const LARGE_RESULT_CELLS = 200_000;

/** The output hash of a result: its content hash, or for a large result one made from its input hash (ENG-028). */
export function outputHashOf(table: Table, inputHash: string): string {
  return table.rows.length * table.columns.length > LARGE_RESULT_CELLS ? hashValue({ fromInputs: inputHash }) : hashValue(table);
}

export function emptyReport(): RunReport {
  return { ran: [], reused: [], outputHashes: {}, errors: {}, skipped: [], warnings: {}, timings: {} };
}

/** Freeze a table and everything in it. Rows hold only strings, numbers and nulls, so each row is frozen as it is. */
function freezeTable(t: Table): Table {
  for (const row of t.rows) Object.freeze(row);
  Object.freeze(t.rows);
  return deepFreeze(t);
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}
