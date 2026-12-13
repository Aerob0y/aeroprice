/** Large asset registers (ENG-025): results bigger than the longest string a JavaScript engine can hold still hash and run. */
import { describe, expect, it } from "vitest";
import { modelNodes } from "../src/calc/registry.js";
import type { CalcNode } from "../src/contracts/node.js";
import { Engine } from "../src/engine/engine.js";
import { Sha256, hashValue } from "../src/engine/sha256.js";
import { southlakeState } from "./southlake.js";

/** The node and every node it reads, directly or not. */
function upTo(nodes: readonly CalcNode[], id: string): CalcNode[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const keep = new Set<string>();
  const visit = (n: string) => {
    if (keep.has(n)) return;
    keep.add(n);
    for (const dep of byId.get(n)!.reads.nodes) visit(dep);
  };
  visit(id);
  return nodes.filter((n) => keep.has(n.id));
}

describe("large asset registers", () => {
  it("hashes a value whose canonical JSON is longer than the longest string allowed (covers ENG-025)", () => {
    const piece = "x".repeat(1 << 20); // about 1 MB, repeated by reference so memory stays small
    const value = Array.from({ length: 600 }, () => piece); // canonical JSON of about 630 million characters
    expect(() => JSON.stringify(value)).toThrow(/string length/i);
    // The same as hashing the pieces of the canonical JSON one after another.
    const expected = new Sha256();
    expected.update("[");
    value.forEach((p, i) => expected.update(`${i ? "," : ""}"${p}"`));
    expected.update("]");
    expect(hashValue(value)).toBe(expected.hex());
  }, 120_000);

  it("runs the allocated asset roll for a generated 10,000-line Southlake register (covers ENG-025)", () => {
    const state = southlakeState();
    const assets = state.datasets.assets!;
    const rows = Array.from({ length: 10_000 }, (_, i) => ({ ...assets.rows[i % assets.rows.length]!, "Asset ID": `G${String(i).padStart(5, "0")}` }));
    const big = { ...state, datasets: { ...state.datasets, assets: { ...assets, rows } } };
    const engine = new Engine(upTo(modelNodes(big.datasets), "allocated:asset_roll"));
    const report = engine.run(big);
    expect(report.errors).toEqual({});
    expect(engine.demand("allocated:asset_roll").status).toBe("ran");
    expect(engine.result("allocated:asset_roll").rows.length).toBeGreaterThan(1_000_000);
  }, 300_000);
});
