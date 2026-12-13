/** Existing assets rolled once and shared by versions with the same terms (CALC-AST-021). */
import { describe, expect, it } from "vitest";
import { ASSET_ROLL } from "../src/calc/nodes/assetRoll.js";
import { inputNodeId } from "../src/calc/nodes/inputs.js";
import { modelNodes } from "../src/calc/registry.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { southlakeState } from "./southlake.js";

describe("existing assets shared between versions", () => {
  it("gives every version exactly the rows it gets when rolled on its own (covers CALC-AST-021)", () => {
    const state = southlakeState();
    const nodes = modelNodes(state.datasets);
    const engine = new Engine(nodes);
    expect(engine.run(state).errors).toEqual({});
    const node = nodes.find((n) => n.id === ASSET_ROLL)!;
    const inputs = (params: Table) => ({
      datasets: {},
      settings: Object.fromEntries([...node.reads.settings, ...(node.reads.optionalSettings ?? [])].filter((s) => state.settings[s] !== undefined).map((s) => [s, state.settings[s]!])),
      nodes: { ...Object.fromEntries(node.reads.nodes.map((n) => [n, engine.result(n)])), [inputNodeId("parameters")]: params },
    });
    const params = engine.result(inputNodeId("parameters"));
    const all = node.run(inputs(params)).rows;
    const versions = [...new Set(all.map((r) => String(r.Version)))];
    expect(versions.length).toBeGreaterThan(2);
    for (const v of versions) {
      const alone = node.run(inputs({ ...params, rows: params.rows.filter((r) => String(r.Version) === v) })).rows;
      expect(all.filter((r) => r.Version === v)).toEqual(alone);
    }
    // Versions whose revaluation terms differ still differ: a version with CPI raised in one year.
    const raised = { ...params, rows: params.rows.map((r) => (r.Version === versions[0] && r.Parameter === "CPI" ? { ...r, Value: "0.09" } : r)) };
    const changed = node.run(inputs(raised)).rows;
    const revalued = (rows: Table["rows"], v: string) => rows.filter((r) => r.Version === v && r.Source === "Existing").map((r) => r.Revaluation);
    expect(revalued(changed, versions[0]!)).not.toEqual(revalued(all, versions[0]!));
    expect(revalued(changed, versions[1]!)).toEqual(revalued(all, versions[1]!));
  });
});
