/** Wash-up re-runs roll existing assets once (CALC-WASH-008). */
import { describe, expect, it } from "vitest";
import { addAssetTotals, ASSET_TOTALS, assetTotalsNode, ALLOCATION } from "../src/calc/nodes/allocation.js";
import { ASSET_ROLL } from "../src/calc/nodes/assetRoll.js";
import { inputNodeId } from "../src/calc/nodes/inputs.js";
import { modelNodes } from "../src/calc/registry.js";
import { Decimal } from "../src/calc/decimal.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { southlakeState } from "./southlake.js";

describe("wash-up re-runs", () => {
  it("adds existing-asset totals and capital-plan totals to the totals of both rolled together (covers CALC-WASH-008)", () => {
    const state = southlakeState();
    const nodes = modelNodes(state.datasets);
    const engine = new Engine(nodes);
    expect(engine.run(state).errors).toEqual({});
    const roll = nodes.find((n) => n.id === ASSET_ROLL)!;
    const inputs = (assets: Table, capex: Table) => ({
      datasets: {},
      settings: Object.fromEntries([...roll.reads.settings, ...(roll.reads.optionalSettings ?? [])].filter((s) => state.settings[s] !== undefined).map((s) => [s, state.settings[s]!])),
      nodes: { ...Object.fromEntries(roll.reads.nodes.map((n) => [n, engine.result(n)])), [inputNodeId("assets")]: assets, [inputNodeId("capex")]: capex },
    });
    const assets = engine.result(inputNodeId("assets"));
    const capex = engine.result(inputNodeId("capex"));
    const totals = (t: Table) => assetTotalsNode(ASSET_ROLL).run({ datasets: {}, settings: {}, nodes: { [ASSET_ROLL]: t, [ALLOCATION]: engine.result(ALLOCATION) } });
    const existing = totals(roll.run(inputs(assets, { ...capex, rows: [] })));
    const plan = totals(roll.run(inputs({ ...assets, rows: [] }, capex)));
    const both = addAssetTotals(existing, plan);
    const whole = engine.result(ASSET_TOTALS);
    expect(both.rows).toHaveLength(whole.rows.length);
    const key = (r: Table["rows"][number]) => JSON.stringify([r.Version, r.FY, r["End point"]]);
    const byKey = new Map(both.rows.map((r) => [key(r), r]));
    for (const r of whole.rows) {
      const b = byKey.get(key(r))!;
      for (const f of ["Opening", "Closing", "Additions", "Depreciation", "Tax depreciation"]) expect(new Decimal(String(b[f])).minus(String(r[f])).abs().lt("1e-20")).toBe(true);
    }
    // Blank in both stays blank.
    const blank = addAssetTotals({ ...whole, rows: [{ Version: "V", FY: "FY2030", "End point": "E", Opening: null }] }, { ...whole, rows: [{ Version: "V", FY: "FY2030", "End point": "E", Opening: null }] });
    expect(blank.rows).toEqual([{ Version: "V", FY: "FY2030", "End point": "E", Opening: null }]);
  });
});
