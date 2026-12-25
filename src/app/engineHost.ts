/**
 * The logic of the engine worker, kept apart from `self` so it can be tested in Node.
 *
 * The worker keeps one Engine between runs so unchanged nodes are reused, and rebuilds it only when the set of
 * nodes changes. A newer request cancels the run in progress at its next node boundary. Each node's result is
 * posted as soon as it is done, so a chart whose inputs are ready updates before the rest of the model finishes.
 */
import { LATER_NODES, modelNodes, SENT_ON_DEMAND } from "../calc/registry.js";
import { mixState } from "../calc/versions.js";
import type { MixedRun, RunMix } from "../contracts/run.js";
import type { ModelState } from "../contracts/state.js";
import type { Table } from "../contracts/table.js";
import { emptyReport, Engine, type NodeEvent, type RunReport } from "../engine/engine.js";
import { runMix } from "../engine/mix.js";
import { decodeSnapshot, type SnapshotEntry } from "../engine/snapshot.js";

/** Run the model (a newer run request stops an older one). */
export interface RunRequest {
  type?: "run";
  id: number;
  model: ModelState;
}

/**
 * Run the model on each mix in turn (contract RunMix, ENG-015) and post the results of the named nodes only. A newer
 * mix request on the same channel stops an older one between mixes; requests on other channels and model runs are
 * left alone, so two charts can each keep their own mixes.
 */
export interface MixRequest {
  type: "mix";
  id: number;
  channel: string;
  model: ModelState;
  mixes: RunMix[];
  /** The result nodes to send back for each mix (all results are large). */
  nodes: string[];
}

/**
 * Results calculated earlier (ENG-023), as snapshot bytes: the next run request reuses every node whose inputs
 * are unchanged instead of running it. Send it before the run request of the model it belongs to.
 */
export interface SeedRequest {
  type: "seed";
  bytes: Uint8Array;
}

/**
 * Ask for nodes that are built only on demand (ENG-026). The worker builds them from the last completed run and
 * posts them as node messages of that run, and builds them again at the end of every later run.
 */
export interface DemandRequest {
  type: "demand";
  nodes: string[];
}

export type WorkerRequest = RunRequest | MixRequest | SeedRequest | DemandRequest;

/** One node is done in run `id`. `table` is absent when the node failed or was skipped. */
export interface NodeMessage {
  type: "node";
  id: number;
  node: string;
  status: NodeEvent["status"];
  table?: Table;
  error?: string;
  /** Milliseconds it took, when it was built after the run was done (UI-LATER-001). */
  ms?: number;
}

/** Every table of run `id` is in, those left for after it included (UI-LATER-001). */
export interface SettledMessage {
  type: "settled";
  id: number;
}

/** Run `id` finished. Its results are the tables sent in its node messages. */
export interface DoneMessage {
  type: "done";
  id: number;
  report: RunReport;
  ms: number;
  error?: string;
}

/** Mix request `id` finished (or was stopped by a newer one on its channel: `cancelled`). */
export interface MixesMessage {
  type: "mixes";
  id: number;
  channel: string;
  runs: MixedRun[];
  ms: number;
  cancelled?: true;
  error?: string;
}

export type WorkerMessage = NodeMessage | DoneMessage | SettledMessage | MixesMessage;

/** How many mixes keep their own engine (and cache) between requests. */
const MIX_ENGINES = 16;

/** The latest completed run as the app shows it. */
export interface WorkerResponse {
  id: number;
  results: Record<string, Table>;
  report: RunReport;
  ms: number;
  error?: string;
}

export interface EngineHostOptions {
  post: (message: WorkerMessage) => void;
  /** Yield to the event loop between nodes, so a newer request can arrive. */
  pause: () => Promise<void>;
  now?: () => number;
}

/** Returns the request handler. A run that a newer request overtakes stops at its next node boundary and posts nothing more. */
export function createEngineHost({ post, pause, now = () => performance.now() }: EngineHostOptions) {
  let engine: Engine | null = null;
  let shape = "";
  let latest = -Infinity;
  const latestMix = new Map<string, number>();
  // One engine per mix label, so a mix asked for again on an unchanged model reuses its results.
  let mixShape = "";
  const mixEngines = new Map<string, Engine>();

  async function handleMix(req: MixRequest): Promise<void> {
    const { id, channel, model, mixes, nodes: wanted } = req;
    latestMix.set(channel, id);
    const t0 = now();
    const stopped = () => latestMix.get(channel) !== id;
    const runs: MixedRun[] = [];
    try {
      const nodes = modelNodes(model.datasets);
      const nextShape = JSON.stringify(nodes.map((n) => [n.id, n.version, n.reads]));
      if (nextShape !== mixShape) {
        mixEngines.clear();
        mixShape = nextShape;
      }
      for (const mix of mixes) {
        await pause();
        if (stopped()) return post({ type: "mixes", id, channel, runs: [], ms: now() - t0, cancelled: true });
        const key = JSON.stringify(mix);
        let engine = mixEngines.get(key);
        if (engine) mixEngines.delete(key);
        else engine = new Engine(nodes);
        mixEngines.set(key, engine);
        while (mixEngines.size > MIX_ENGINES) mixEngines.delete(mixEngines.keys().next().value!);
        const { report: _report, ...run } = runMix(engine, model, mix, mixState, { leaveOut: new Set(LATER_NODES.filter((n) => !wanted.includes(n))) });
        runs.push({ ...run, results: Object.fromEntries(wanted.filter((n) => run.results[n]).map((n) => [n, run.results[n]!])) });
      }
      post({ type: "mixes", id, channel, runs, ms: now() - t0 });
    } catch (e) {
      if (stopped()) return post({ type: "mixes", id, channel, runs: [], ms: now() - t0, cancelled: true });
      post({ type: "mixes", id, channel, runs, ms: now() - t0, error: e instanceof Error ? e.message : String(e) });
    }
  }

  // A seed being read; the next run waits for it, then puts its results in the engine's cache.
  let seeding: Promise<SnapshotEntry[] | null> | null = null;

  // On-demand nodes asked for so far, and the last run that completed (ENG-026).
  const wanted = new Set<string>();
  let completed: number | null = null;
  // The nodes the last run left for later and has not built yet (UI-LATER-001).
  const later = new Set<string>();
  const postDemanded = (id: number, nodes: Iterable<string>) => {
    for (const node of nodes) {
      if (!engine || !(node in SENT_ON_DEMAND || later.has(node))) continue;
      // Built now (an on-demand node), or a result of the run that was held back.
      const e: NodeEvent = engine.onDemand.includes(node) || later.delete(node) ? engine.demand(node) : engine.has(node) ? { id: node, status: "reused", table: engine.result(node) } : { id: node, status: "skipped" };
      const msg: NodeMessage = { type: "node", id, node, status: e.status };
      if (e.table) msg.table = e.table;
      if (e.error !== undefined) msg.error = e.error;
      if (e.ms !== undefined) msg.ms = e.ms;
      post(msg);
    }
  };

  return async function handle(req: WorkerRequest): Promise<void> {
    if (req.type === "mix") return handleMix(req);
    if (req.type === "demand") {
      const fresh = req.nodes.filter((n) => !wanted.has(n));
      for (const n of fresh) wanted.add(n);
      // Built now when the last run is complete and no newer one has started; otherwise at the end of the next run.
      if (completed !== null && completed === latest) postDemanded(completed, fresh);
      return;
    }
    if (req.type === "seed") {
      // A snapshot that cannot be read is ignored: the model is simply calculated.
      seeding = decodeSnapshot(req.bytes).catch(() => null);
      return;
    }
    const { id, model } = req;
    latest = id;
    completed = null;
    const t0 = now();
    try {
      const seed = seeding;
      const entries = seed ? await seed : null;
      // A newer request arrived while the seed was read: it takes the seed instead.
      if (latest !== id) return;
      if (seeding === seed) seeding = null;
      const nodes = modelNodes(model.datasets);
      const nextShape = JSON.stringify(nodes.map((n) => [n.id, n.version, n.reads]));
      if (!engine || nextShape !== shape) {
        engine = new Engine(nodes);
        shape = nextShape;
      }
      if (entries) engine.seed(entries);
      // What only a detail page shows waits until the rest is up to date, unless such a page has asked for it.
      const order = engine.order;
      later.clear();
      for (const n of LATER_NODES) if (order.includes(n) && !wanted.has(n)) later.add(n);
      const report = await engine.runAsync(model, {
        pause,
        leaveOut: new Set(later),
        cancelled: () => latest !== id,
        onNode: (e) => {
          const msg: NodeMessage = { type: "node", id, node: e.id, status: e.status };
          // A large result the opening views do not need is sent only once asked for (UI-DEMAND-001).
          if (e.table && (!(e.id in SENT_ON_DEMAND) || wanted.has(e.id))) msg.table = e.table;
          if (e.error !== undefined) msg.error = e.error;
          post(msg);
        },
      });
      if (report.cancelled) return;
      postDemanded(id, wanted);
      completed = id;
      post({ type: "done", id, report, ms: now() - t0 });
      while (later.size) {
        await pause();
        if (latest !== id) return;
        postDemanded(id, [...later].slice(0, 1));
      }
      post({ type: "settled", id });
    } catch (e) {
      if (latest !== id) return;
      post({ type: "done", id, report: emptyReport(), ms: now() - t0, error: e instanceof Error ? e.message : String(e) });
    }
  };
}

/** What the app holds: the last completed run, and the nodes of the run in progress received so far. */
export interface EngineView {
  done: WorkerResponse | null;
  live: { id: number; tables: Record<string, Table | null> } | null;
}

export const emptyView: EngineView = { done: null, live: null };

/** Fold one worker message into the view. Messages from any run but `latest` are ignored. */
export function applyMessage(view: EngineView, msg: WorkerMessage, latest: number): EngineView {
  if (msg.type === "mixes" || msg.type === "settled" || msg.id !== latest) return view;
  // A node built after its run was done (ENG-026, UI-LATER-001) joins that run's results and report.
  if (msg.type === "node" && !view.live && view.done?.id === msg.id) {
    const results = { ...view.done.results };
    if (msg.table) results[msg.node] = msg.table;
    else delete results[msg.node];
    const { report } = view.done;
    const errors = { ...report.errors };
    delete errors[msg.node];
    if (msg.error !== undefined) errors[msg.node] = msg.error;
    const timings = msg.ms === undefined ? report.timings : { ...report.timings, [msg.node]: msg.ms };
    const once = (list: string[], on: boolean) => (on && !list.includes(msg.node) ? [...list, msg.node] : list);
    const ran = once(report.ran, msg.status === "ran");
    const reused = once(report.reused, msg.status === "reused" && msg.ms !== undefined);
    return { ...view, done: { ...view.done, results, report: { ...report, ran, reused, errors, timings } } };
  }
  const live = view.live?.id === msg.id ? view.live : { id: msg.id, tables: {} };
  if (msg.type === "node") {
    return { ...view, live: { id: msg.id, tables: { ...live.tables, [msg.node]: msg.table ?? null } } };
  }
  const results: Record<string, Table> = {};
  for (const [n, t] of Object.entries(live.tables)) if (t) results[n] = t;
  const done: WorkerResponse = { id: msg.id, results, report: msg.report, ms: msg.ms };
  if (msg.error !== undefined) done.error = msg.error;
  return { done, live: null };
}

/** The results to show now: the last completed run, overlaid with every node of the current run that is already done. */
export function currentResult(view: EngineView): WorkerResponse | null {
  if (!view.live) return view.done;
  const results = { ...(view.done?.results ?? {}) };
  for (const [n, t] of Object.entries(view.live.tables)) {
    if (t) results[n] = t;
    else delete results[n];
  }
  return { ...(view.done ?? { id: view.live.id, report: emptyReport(), ms: 0 }), results };
}

/** How long node results wait before being shown together (UI-006). */
export const BATCH_MS = 250;

/**
 * Show node results in batches (UI-006): every chart redraws when results change, so drawing once per node would
 * redraw the page dozens of times while a large model opens. Messages wait up to `delay` ms and are handed over
 * together, in order; a done message hands over the batch at once.
 */
export function messageBatcher(onBatch: (batch: WorkerMessage[]) => void, delay = BATCH_MS) {
  let pending: WorkerMessage[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  const flush = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    const batch = pending;
    pending = [];
    if (batch.length) onBatch(batch);
  };
  return {
    push(msg: WorkerMessage) {
      pending.push(msg);
      if (msg.type === "done" || msg.type === "settled") flush();
      else if (timer === null) timer = setTimeout(flush, delay);
    },
    /** Drop what is waiting (the worker is going away). */
    cancel() {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      pending = [];
    },
  };
}
