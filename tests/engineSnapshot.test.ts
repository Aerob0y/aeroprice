/** Engine snapshots: results written out and read back so an unchanged model is not recalculated. */
import { describe, expect, it } from "vitest";
import { modelNodes } from "../src/calc/registry.js";
import type { ModelState } from "../src/contracts/state.js";
import { Engine } from "../src/engine/engine.js";
import { decodeSnapshot, encodeSnapshot, fromBase64, toBase64 } from "../src/engine/snapshot.js";
import { createEngineHost, type WorkerMessage } from "../src/app/engineHost.js";
import { bundledAppState } from "../src/app/southlake.js";
import { toModelState } from "../src/state/app.js";
import { southlakeState } from "./southlake.js";

const nodes = (s: ModelState) => modelNodes(s.datasets);
const editOpex = (s: ModelState): ModelState => {
  const opex = s.datasets.opex!;
  return { ...s, datasets: { ...s.datasets, opex: { ...opex, rows: opex.rows.map((r, i) => (i === 0 ? { ...r, Amount: "123456.78" } : r)) } } };
};

async function snapshotOf(state: ModelState): Promise<Uint8Array> {
  const engine = new Engine(nodes(state));
  engine.run(state);
  return encodeSnapshot(engine.snapshot());
}

describe("engine snapshots", () => {
  it("reuses every node of an unchanged model and reruns only what an edit touches (covers ENG-022)", async () => {
    const base = southlakeState();
    const fresh = new Engine(nodes(base)).run(base);
    const bytes = await snapshotOf(base);

    const seeded = new Engine(nodes(base));
    seeded.seed(await decodeSnapshot(bytes));
    const again = seeded.run(southlakeState());
    expect(again.ran).toEqual([]);
    expect(again.reused.length).toBe(fresh.ran.length);
    expect(again.outputHashes).toEqual(fresh.outputHashes);

    const changed = editOpex(base);
    const seeded2 = new Engine(nodes(base));
    seeded2.seed(await decodeSnapshot(bytes));
    const edited = seeded2.run(changed);
    expect(edited.ran).toContain("input:opex");
    expect(edited.reused).toContain("input:assets");
    expect(edited.outputHashes).toEqual(new Engine(nodes(changed)).run(changed).outputHashes);
  });

  it("round-trips tables exactly, through base64 too (covers ENG-022)", async () => {
    const state = southlakeState();
    const engine = new Engine(nodes(state));
    engine.run(state);
    const back = await decodeSnapshot(fromBase64(toBase64(await encodeSnapshot(engine.snapshot()))));
    for (const e of back) expect(e.table).toEqual(engine.result(e.id));
  });

  it("uses a seed for the next run in the worker, and ignores bytes that are not a snapshot (covers ENG-023)", async () => {
    const state = southlakeState();
    const bytes = await snapshotOf(state);
    const run = async (seed: Uint8Array) => {
      const posted: WorkerMessage[] = [];
      const handle = createEngineHost({ post: (m) => posted.push(m), pause: async () => {}, now: () => 0 });
      await handle({ type: "seed", bytes: seed });
      await handle({ id: 1, model: state });
      const done = posted.find((m) => m.type === "done");
      return done?.type === "done" ? done.report : null;
    };
    const seeded = await run(bytes);
    expect(seeded?.ran).toEqual([]);
    const junk = await run(new Uint8Array([1, 2, 3]));
    expect(junk?.reused).toEqual([]);
    expect(junk?.outputHashes).toEqual(seeded?.outputHashes);
  });

  it("hashes each dataset once a run and shares frozen copies, still seeing a table changed in place (covers ENG-024)", () => {
    const state = southlakeState();
    const engine = new Engine(nodes(state));
    engine.run(state);
    const second = engine.run(state);
    expect(second.ran).toEqual([]);
    // Two nodes reading the same dataset get the same frozen copy.
    const seen: unknown[] = [];
    const probe = (id: string) => ({ id, version: 1, reads: { datasets: ["opex"], settings: [], nodes: [] }, run: (i: { datasets: Record<string, unknown> }) => { seen.push(i.datasets.opex); return { name: id, columns: [{ name: "x", role: "fact" as const, type: "integer" as const }], rows: [] }; } });
    new Engine([probe("a"), probe("b")]).run(state);
    expect(seen[0]).toBe(seen[1]);
    // A row changed in place makes the nodes that read it run again.
    (state.datasets.opex!.rows[0] as Record<string, unknown>).Amount = "1";
    expect(engine.run(state).ran).toContain("input:opex");
    // Results are frozen once when stored, so a reader cannot change them.
    expect(Object.isFrozen(engine.result("input:opex").rows[0])).toBe(true);
    // The caller's own tables are left as they were.
    expect(Object.isFrozen(state.datasets.opex!.rows[0])).toBe(false);
  });

  it("gives a bundled demo's prebuilt results the same input hashes the app computes (covers UI-005)", async () => {
    // The build script and the app both build the model with bundledAppState and toModelState.
    const { model } = toModelState(bundledAppState("southlake"));
    const bytes = await snapshotOf(model);
    const { model: opened } = toModelState(bundledAppState("southlake"));
    const engine = new Engine(nodes(opened));
    engine.seed(await decodeSnapshot(bytes));
    expect(engine.run(opened).ran).toEqual([]);
  });
});
