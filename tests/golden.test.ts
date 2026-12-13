/**
 * Golden results: the output hash of every node `modelNodes` returns for
 * Southlake Regional (the whole pricing chain), plus a small readable sample.
 * A change to any of these numbers fails the build. To accept a change on
 * purpose: `npm run golden:update`, then say why in the pull request.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ModelState } from "../src/contracts/state.js";
import { modelNodes } from "../src/calc/registry.js";
import { PRICES } from "../src/calc/nodes/prices.js";
import { Engine } from "../src/engine/engine.js";
import { hashValue } from "../src/engine/sha256.js";
import { southlakeState } from "./southlake.js";

const FILE = new URL("./golden/southlake.json", import.meta.url);

function runChain(state: ModelState) {
  const nodes = modelNodes(state.datasets);
  const engine = new Engine(nodes);
  const report = engine.run(state);
  return { nodes, engine, report };
}

/** Base prices per charge in the first year every charge is priced: a readable check beside the hashes. */
function priceSample(engine: Engine): Record<string, unknown> {
  const base = engine.result(PRICES).rows.filter((r) => r.Version === "Base");
  const count = (fy: string) => base.filter((r) => String(r.FY) === fy).length;
  const fys = [...new Set(base.map((r) => String(r.FY)))].sort();
  const fy = fys.find((f) => count(f) === Math.max(...fys.map(count)))!;
  const prices: Record<string, string> = {};
  for (const r of base.filter((x) => String(x.FY) === fy)) prices[String(r.Charge)] = String(r.Price);
  return { version: "Base", fy, prices };
}

const readGolden = () => JSON.parse(readFileSync(FILE, "utf8")) as { hashes: Record<string, string> };

describe("golden results (covers ACC-001)", () => {
  it("runs the full Southlake pricing chain without errors (covers CALC-GOLD-001)", () => {
    const { nodes, engine, report } = runChain(southlakeState());
    expect(report.errors).toEqual({});
    expect(report.skipped).toEqual([]);
    expect(engine.has(PRICES)).toBe(true);
    expect(Object.keys(report.outputHashes).sort()).toEqual(nodes.filter((n) => !n.onDemand).map((n) => n.id).sort());
  });

  it("matches the recorded output hash of every node modelNodes returns", () => {
    const { engine, report } = runChain(southlakeState());
    // Nodes built on demand (ENG-026) are built here, and every result is hashed by its content (a large result's
    // output hash comes from its inputs, ENG-028), so a change to any result is caught.
    for (const id of engine.onDemand) engine.demand(id);
    const hashes = Object.fromEntries([...Object.keys(report.outputHashes), ...engine.onDemand].map((id) => [id, hashValue(engine.result(id))]));
    if (process.env.GOLDEN_UPDATE) {
      writeFileSync(FILE, JSON.stringify({ hashes, sample: priceSample(engine) }, null, 2) + "\n");
    }
    expect(hashes).toEqual(readGolden().hashes);
  });

  it("fails when one Southlake input changes", () => {
    const state = southlakeState();
    const capex = state.datasets.capex!;
    const rows = capex.rows.map((r, i) => (i === 0 ? { ...r, Amount: String(Number(r.Amount) + 1) } : r));
    const changed: ModelState = { ...state, datasets: { ...state.datasets, capex: { ...capex, rows } } };
    const { report } = runChain(changed);
    expect(report.errors).toEqual({});
    expect(report.outputHashes).not.toEqual(readGolden().hashes);
    expect(report.outputHashes[PRICES]).not.toEqual(readGolden().hashes[PRICES]);
  });
});
