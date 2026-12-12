/**
 * The logic of the engine worker, kept apart from `self` so it can be tested in Node.
 *
 * The worker keeps one Engine between runs so unchanged nodes are reused, and rebuilds it only when the set of
 * nodes changes. A newer request cancels the run in progress at its next node boundary. Each node's result is
 * posted as soon as it is done, so a chart whose inputs are ready updates before the rest of the model finishes.
 */
import { modelNodes } from "../calc/registry.js";
import { effectiveScenario, mixState } from "../calc/versions.js";
import type { MixedRun, RunMix } from "../contracts/run.js";
import type { ModelState } from "../contracts/state.js";
import type { Table } from "../contracts/table.js";
import { emptyReport, Engine, type NodeEvent, type RunReport } from "../engine/engine.js";
import { runMix } from "../engine/mix.js";
import { decodeSnapshot, type SnapshotEntry } from "../engine/snapshot.js";

/**
 * A version's pricing assumptions as its mixed runs take them (saved scenario through its parents, else the model
 * settings), for the decision summary; an unknown version has none.
 */
export function pricingOf(model: ModelState): (version: string) => Record<string, string | number> {
  return (version) => {
    try {
      return Object.fromEntries(Object.entries(effectiveScenario(model, { base: version }).pricing).map(([k, c]) => [k, c.value]));
    } catch {
      return {};
    }
  };
}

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

export type WorkerRequest = RunRequest | MixRequest | SeedRequest;

/** One node is done in run `id`. `table` is absent when the node failed or was skipped. */
export interface NodeMessage {
  type: "node";
  id: number;
  node: string;
  status: NodeEvent["status"];
  table?: Table;
  error?: string;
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

export type WorkerMessage = NodeMessage | DoneMessage | MixesMessage;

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
        const { report: _report, ...run } = runMix(engine, model, mix, mixState);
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

  return async function handle(req: WorkerRequest): Promise<void> {
    if (req.type === "mix") return handleMix(req);
    if (req.type === "seed") {
      // A snapshot that cannot be read is ignored: the model is simply calculated.
      seeding = decodeSnapshot(req.bytes).catch(() => null);
      return;
    }
    const { id, model } = req;
    latest = id;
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
      const report = await engine.runAsync(model, {
        pause,
        cancelled: () => latest !== id,
        onNode: (e) => {
          const msg: NodeMessage = { type: "node", id, node: e.id, status: e.status };
          if (e.table) msg.table = e.table;
          if (e.error !== undefined) msg.error = e.error;
          post(msg);
        },
      });
      if (report.cancelled) return;
      post({ type: "done", id, report, ms: now() - t0 });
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
  if (msg.type === "mixes" || msg.id !== latest) return view;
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
