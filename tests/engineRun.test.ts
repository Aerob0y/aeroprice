/** Cancelling a run at node boundaries, per-node events, and the worker host built on them. */
import { describe, expect, it, vi } from "vitest";
import { LATER_NODES, modelNodes, SENT_ON_DEMAND } from "../src/calc/registry.js";
import type { ModelState } from "../src/contracts/state.js";
import { emptyReport, Engine, LARGE_RESULT_CELLS, outputHashOf, type NodeEvent } from "../src/engine/engine.js";
import { hashValue } from "../src/engine/sha256.js";
import { applyMessage, createEngineHost, currentResult, emptyView, messageBatcher, type WorkerMessage } from "../src/app/engineHost.js";
import { southlakeState } from "./southlake.js";

const full = (s: ModelState) => modelNodes(s.datasets);
/** A single-input change: one opex amount edited. */
const oneEdit = (s: ModelState): ModelState => {
  const opex = s.datasets.opex!;
  const rows = opex.rows.map((r, i) => (i === 0 ? { ...r, Amount: "123456.78" } : r));
  return { ...s, datasets: { ...s.datasets, opex: { ...opex, rows } } };
};

describe("cancelling a run", () => {
  it("stops at a node boundary and leaves the cache consistent, so a rerun gives the same hashes as a fresh engine (covers ENG-011)", async () => {
    const base = southlakeState();
    const changed = oneEdit(base);
    const fresh = new Engine(full(changed)).run(changed).outputHashes;
    expect(fresh).not.toEqual(new Engine(full(base)).run(base).outputHashes);

    for (const stopAfter of [0, 1, 3, 6]) {
      const engine = new Engine(full(base));
      engine.run(base);
      let seen = 0;
      const cancelled = engine.run(changed, { cancelled: () => seen > stopAfter, onNode: () => { seen += 1; } });
      expect(cancelled.cancelled).toBe(true);
      expect(cancelled.ran.length + cancelled.reused.length).toBe(stopAfter + 1);
      const rerun = engine.run(changed);
      expect(rerun.cancelled).toBeUndefined();
      expect(rerun.outputHashes).toEqual(fresh);
      // And going back to the original state still matches.
      expect(engine.run(base).outputHashes).toEqual(new Engine(full(base)).run(base).outputHashes);
    }

    // The async form cancels the same way.
    const engine = new Engine(full(base));
    let calls = 0;
    const r = await engine.runAsync(changed, { pause: async () => { calls += 1; }, cancelled: () => calls > 2 });
    expect(r.cancelled).toBe(true);
    expect(r.ran).toHaveLength(2);
    expect(engine.run(changed).outputHashes).toEqual(fresh);
  }); // several full Southlake runs; about 35 s on a busy runner, so it takes the suite's 90 s limit
});

describe("per-node events", () => {
  it("arrive once per node, in dependency order, each with its result as soon as the node is done (covers ENG-012)", () => {
    const state = southlakeState();
    const nodes = full(state);
    const engine = new Engine(nodes);
    const events: NodeEvent[] = [];
    let finished = false;
    const report = engine.run(state, { onNode: (e) => { events.push(e); expect(finished).toBe(false); } });
    finished = true;
    expect(events.map((e) => e.id)).toEqual(engine.order);
    const pos = new Map(events.map((e, i) => [e.id, i]));
    for (const n of nodes.filter((x) => !x.onDemand)) for (const d of n.reads.nodes) expect(pos.get(d)!).toBeLessThan(pos.get(n.id)!);
    for (const e of events) {
      expect(e.status).toBe("ran");
      expect(e.table).toEqual(engine.result(e.id));
      expect(e.outputHash).toBe(report.outputHashes[e.id]);
    }
    const again: NodeEvent[] = [];
    engine.run(oneEdit(state), { onNode: (e) => again.push(e) });
    expect(again.map((e) => e.id)).toEqual(engine.order);
    expect(new Set(again.map((e) => e.status))).toEqual(new Set(["ran", "reused"]));
  });

  it("report failed and skipped nodes without a result (covers ENG-012)", () => {
    const table = { name: "t", columns: [{ name: "x", role: "fact" as const, type: "integer" as const }], rows: [] };
    const engine = new Engine([
      { id: "a", version: 1, reads: { datasets: [], settings: [], nodes: [] }, run: () => { throw new Error("boom"); } },
      { id: "b", version: 1, reads: { datasets: [], settings: [], nodes: ["a"] }, run: () => table },
    ]);
    const events: NodeEvent[] = [];
    engine.run(southlakeState(), { onNode: (e) => events.push(e) });
    expect(events).toEqual([{ id: "a", status: "failed", error: "boom" }, { id: "b", status: "skipped" }]);
  });
});

describe("engine worker host", () => {
  /** A pause that lets the test decide when the next node may run. */
  function host() {
    const messages: WorkerMessage[] = [];
    const queue: Array<() => void> = [];
    const handle = createEngineHost({ post: (m) => messages.push(m), pause: () => new Promise((r) => queue.push(r)), now: () => 0 });
    const step = async () => { queue.shift()?.(); await new Promise((r) => setTimeout(r, 0)); };
    const drain = async () => { while (queue.length) await step(); };
    return { messages, handle, step, drain };
  }

  it("posts each node's result as it is done, then a done message (covers ENG-013)", async () => {
    const state = southlakeState();
    const { messages, handle, step, drain } = host();
    const finished = handle({ id: 1, model: state });
    await step();
    await step();
    expect(messages.map((m) => m.type)).toEqual(["node", "node"]);
    await drain();
    await finished;
    // The detail pages' tables come after the rest is done (UI-LATER-001).
    const all = new Engine(full(state)).order;
    const later = LATER_NODES.filter((n) => all.includes(n));
    const order = [...all.filter((n) => !later.includes(n)), ...later];
    expect(messages.filter((m) => m.type === "node").map((m) => m.type === "node" && m.node)).toEqual(order);
    expect(messages.findIndex((m) => m.type === "done")).toBe(all.length - later.length);
    expect(messages.at(-1)!.type).toBe("settled");

    let view = emptyView;
    for (const m of messages.slice(0, 3)) view = applyMessage(view, m, 1);
    expect(Object.keys(currentResult(view)!.results)).toEqual(order.slice(0, 3));
    for (const m of messages.slice(3)) view = applyMessage(view, m, 1);
    // The asset roll-forward is sent only when asked for (UI-DEMAND-001).
    expect(Object.keys(currentResult(view)!.results)).toEqual(order.filter((n) => !(n in SENT_ON_DEMAND)));
    expect(view.live).toBeNull();
  });

  it("stops an older run at the next node boundary when a newer request arrives, and the newer run gives fresh-engine hashes (covers ENG-014)", async () => {
    const base = southlakeState();
    const changed = oneEdit(base);
    const { messages, handle, step, drain } = host();
    const first = handle({ id: 1, model: base });
    await step();
    await step();
    await step();
    const second = handle({ id: 2, model: changed });
    await drain();
    await Promise.all([first, second]);
    const fromFirst = messages.filter((m) => m.id === 1);
    expect(fromFirst.every((m) => m.type === "node")).toBe(true);
    expect(fromFirst.length).toBeLessThan(new Engine(full(base)).order.length);
    const done = messages.find((m) => m.type === "done" && m.id === 2);
    const fresh = new Engine(full(changed)).run(changed).outputHashes;
    expect(done?.type === "done" && done.report.outputHashes).toEqual(Object.fromEntries(Object.entries(fresh).filter(([n]) => !LATER_NODES.includes(n))));

    // The app keeps only the newest run's messages.
    let view = emptyView;
    for (const m of messages) view = applyMessage(view, m, 2);
    expect(view.done?.id).toBe(2);
    expect(Object.keys(view.done!.results).sort()).toEqual(new Engine(full(changed)).order.filter((n) => !(n in SENT_ON_DEMAND)).sort());
  });

  it("builds the detail pages' tables after the run is done, exactly as a full run gives them, and within the run once asked for (covers UI-LATER-001)", async () => {
    const state = southlakeState();
    const { messages, handle, drain } = host();
    const run = handle({ id: 1, model: state });
    await drain();
    await run;
    const full_ = new Engine(full(state));
    full_.run(state);
    const later = LATER_NODES.filter((n) => full_.order.includes(n));
    expect(later.length).toBeGreaterThan(2);
    const doneAt = messages.findIndex((m) => m.type === "done");
    let view = emptyView;
    for (const m of messages.slice(0, doneAt + 1)) view = applyMessage(view, m, 1);
    for (const n of later) expect(view.done!.results[n]).toBeUndefined();
    for (const m of messages.slice(doneAt + 1)) view = applyMessage(view, m, 1);
    for (const n of later) {
      expect(view.done!.results[n]).toEqual(full_.result(n));
      expect(view.done!.report.ran).toContain(n);
      expect(view.done!.report.timings[n]).toBeGreaterThanOrEqual(0);
    }
    // Asked for: it is in every later run. An edit made meanwhile stops the ones still to come.
    messages.length = 0;
    await handle({ type: "demand", nodes: [later[0]!] });
    const second = handle({ id: 2, model: oneEdit(state) });
    await drain();
    await second;
    const at = (type: string, node?: string) => messages.findIndex((m) => m.type === type && (node === undefined || (m.type === "node" && m.node === node)));
    expect(at("node", later[0]!)).toBeLessThan(at("done"));
    expect(at("node", later[1]!)).toBeGreaterThan(at("done"));
  });
});

describe("nodes built on demand", () => {
  const table = (name: string) => ({ name, columns: [{ name: "x", role: "fact" as const, type: "integer" as const }], rows: [{ x: 1 }] });
  const nodes = (calls: { n: number }) => [
    { id: "a", version: 1, reads: { datasets: [], settings: [], nodes: [] }, run: () => table("a") },
    { id: "big", version: 1, onDemand: true, reads: { datasets: [], settings: [], nodes: ["a"] }, run: () => { calls.n += 1; return table("big"); } },
  ];

  it("leaves an on-demand node out of a run, builds it when asked, reuses it while its inputs are unchanged, and refuses a node that reads one (covers ENG-026)", () => {
    const calls = { n: 0 };
    const engine = new Engine(nodes(calls));
    expect(engine.order).toEqual(["a"]);
    expect(engine.onDemand).toEqual(["big"]);
    const events: NodeEvent[] = [];
    const report = engine.run(southlakeState(), { onNode: (e) => events.push(e) });
    expect(events.map((e) => e.id)).toEqual(["a"]);
    expect(Object.keys(report.outputHashes)).toEqual(["a"]);
    expect(engine.has("big")).toBe(false);
    expect(calls.n).toBe(0);
    expect(engine.demand("big").status).toBe("ran");
    expect(engine.result("big").rows).toEqual([{ x: 1 }]);
    engine.run(southlakeState());
    expect(engine.demand("big").status).toBe("reused");
    expect(calls.n).toBe(1);
    expect(() => engine.demand("a")).toThrow(/not a node built on demand/);
    expect(() => new Engine([...nodes(calls), { id: "c", version: 1, reads: { datasets: [], settings: [], nodes: ["big"] }, run: () => table("c") }])).toThrow(/built only on demand/);
    // A node it reads failed: skipped.
    const failing = new Engine([{ ...nodes(calls)[0]!, run: () => { throw new Error("boom"); } }, nodes(calls)[1]!]);
    failing.run(southlakeState());
    expect(failing.demand("big").status).toBe("skipped");
  });

  it("is built by the worker when asked after a run, added to that run's results, and again at the end of later runs (covers ENG-026)", async () => {
    const state = southlakeState();
    const messages: WorkerMessage[] = [];
    const handle = createEngineHost({ post: (m) => messages.push(m), pause: async () => {}, now: () => 0 });
    await handle({ id: 1, model: state });
    expect(messages.some((m) => m.type === "node" && m.node === "allocated:asset_roll")).toBe(false);
    let view = emptyView;
    for (const m of messages) view = applyMessage(view, m, 1);
    expect(view.done!.results["allocated:asset_roll"]).toBeUndefined();
    messages.length = 0;
    expect(view.done!.results.asset_roll).toBeUndefined();
    await handle({ type: "demand", nodes: ["allocated:asset_roll", "asset_roll", "prices"] });
    expect(messages.map((m) => m.type === "node" && [m.id, m.node, m.status])).toEqual([[1, "allocated:asset_roll", "ran"], [1, "asset_roll", "reused"]]);
    for (const m of messages) view = applyMessage(view, m, 1);
    expect(view.done!.results["allocated:asset_roll"]!.rows.length).toBeGreaterThan(0);
    expect(view.done!.results.asset_roll!.rows.length).toBeGreaterThan(0);
    expect(view.done!.results.prices).toBeDefined();
    messages.length = 0;
    await handle({ id: 2, model: oneEdit(state) });
    const at = messages.findIndex((m) => m.type === "node" && m.node === "allocated:asset_roll");
    expect(at).toBeGreaterThan(-1);
    expect(at).toBeLessThan(messages.findIndex((m) => m.type === "done"));
  });

  it("leaves a node for after the run when told to, unless a node of the run reads it (covers ENG-032)", () => {
    const calls: string[] = [];
    const node = (id: string, reads: string[] = []) => ({ id, version: 1, reads: { datasets: [], settings: [], nodes: reads }, run: () => { calls.push(id); return table(id); } });
    const engine = new Engine([node("a"), node("b", ["a"]), node("detail", ["b"])]);
    const report = engine.run(southlakeState(), { leaveOut: new Set(["b", "detail"]) });
    expect(calls).toEqual(["a"]);
    expect(Object.keys(report.outputHashes)).toEqual(["a"]);
    const read = new Engine([node("a"), node("b", ["a"]), node("detail", ["b"])]);
    read.run(southlakeState(), { leaveOut: new Set(["b"]) });
    expect(read.has("b")).toBe(true);
    read.run(southlakeState(), { leaveOut: new Set(["detail"]) });
    expect(read.demand("detail").status).toBe("reused");
    expect(() => read.demand("b")).toThrow(/not a node built on demand/);
  });

  it("times every node of a run (covers ENG-027)", () => {
    const state = southlakeState();
    const engine = new Engine(full(state));
    const report = engine.run(state);
    expect(Object.keys(report.timings).sort()).toEqual([...engine.order].sort());
    for (const ms of Object.values(report.timings)) expect(ms).toBeGreaterThanOrEqual(0);
  });
});

describe("showing node results in batches", () => {
  it("holds node messages up to the delay and hands them over together, a done message at once (covers UI-006)", () => {
    vi.useFakeTimers();
    try {
      const batches: WorkerMessage[][] = [];
      const b = messageBatcher((batch) => batches.push(batch), 250);
      const node = (n: string): WorkerMessage => ({ type: "node", id: 1, node: n, status: "ran" });
      b.push(node("a"));
      b.push(node("b"));
      expect(batches).toEqual([]);
      vi.advanceTimersByTime(250);
      expect(batches).toEqual([[node("a"), node("b")]]);
      b.push(node("c"));
      const done: WorkerMessage = { type: "done", id: 1, report: emptyReport(), ms: 0 };
      b.push(done);
      expect(batches).toEqual([[node("a"), node("b")], [node("c"), done]]);
      b.push(node("d"));
      b.cancel();
      vi.advanceTimersByTime(1000);
      expect(batches).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("output hashes of large results", () => {
  it("hashes a small result by its content and a large one by its inputs (covers ENG-028)", () => {
    const col = [{ name: "x", role: "fact" as const, type: "integer" as const }];
    const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ x: i }));
    const engine = new Engine([
      { id: "small", version: 1, reads: { datasets: [], settings: [], nodes: [] }, run: () => ({ name: "small", columns: col, rows: rows(10) }) },
      { id: "large", version: 1, reads: { datasets: [], settings: [], nodes: [] }, run: () => ({ name: "large", columns: col, rows: rows(LARGE_RESULT_CELLS + 1) }) },
    ]);
    const report = engine.run(southlakeState());
    expect(report.outputHashes.small).toBe(hashValue(engine.result("small")));
    const [entry] = engine.snapshot().filter((e) => e.id === "large");
    expect(report.outputHashes.large).toBe(hashValue({ fromInputs: entry!.inputHash }));
    expect(outputHashOf(engine.result("small"), "x")).toBe(hashValue(engine.result("small")));
  });
});
