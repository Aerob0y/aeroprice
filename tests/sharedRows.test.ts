/** Runs of rows that repeat between versions are added up once, to exactly the same totals (ENG-031). */
import { describe, expect, it } from "vitest";
import { bundledAppState } from "../src/app/southlake.js";
import { ALLOCATION, assetTotalRows } from "../src/calc/nodes/allocation.js";
import { ASSET_LIVES } from "../src/calc/nodes/assetLives.js";
import { ASSET_ROLL } from "../src/calc/nodes/assetRoll.js";
import { modelNodes } from "../src/calc/registry.js";
import { runsByVersion } from "../src/calc/sharedRows.js";
import { Engine } from "../src/engine/engine.js";
import { toModelState } from "../src/state/app.js";

describe("rows repeated between versions (covers ENG-031)", () => {
  it("adds up the asset roll-forward the same with and without the note of its runs", () => {
    const { model } = toModelState(bundledAppState("southlake"));
    const nodes = modelNodes(model.datasets);
    const engine = new Engine(nodes);
    expect(engine.run(model).errors).toEqual({});
    const roll = engine.result(ASSET_ROLL), alloc = engine.result(ALLOCATION);
    const runs = runsByVersion(roll.rows)!;
    expect(runs.length).toBeGreaterThan(1);
    const contents = runs.flatMap((v) => v.runs.map((r) => r.content));
    expect(new Set(contents).size).toBeLessThan(contents.length);
    // A run that repeats another holds the same rows but for the version.
    const first = new Map<number, unknown>();
    for (const { runs: own } of runs) for (const r of own) {
      const rows = roll.rows.slice(r.start, r.end).map((x) => ({ ...x, Version: null }));
      if (first.has(r.content)) expect(rows).toEqual(first.get(r.content));
      else first.set(r.content, rows);
    }
    // The same table with its note lost, as when read back from a snapshot.
    const plain = { ...roll, rows: roll.rows.map((r) => ({ ...r })) };
    expect(runsByVersion(plain.rows)).toBeNull();
    const version = runs[1]!.version;
    for (const which of [{}, { source: "Existing" }, { source: "Existing", version }, { version }]) {
      expect(assetTotalRows(roll, alloc, undefined, which)).toEqual(assetTotalRows(plain, alloc, undefined, which));
    }
    const lives = nodes.find((n) => n.id === ASSET_LIVES)!;
    const read = (t: typeof roll) => lives.run({ datasets: {}, settings: {}, nodes: { [ASSET_ROLL]: t } });
    expect(read(roll)).toEqual(read(plain));
  });
});
