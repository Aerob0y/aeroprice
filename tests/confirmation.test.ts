/** Confirmation: the priced cash flows earn exactly the WACC (spec CALC-CONF). */
import { describe, expect, it } from "vitest";
import { Decimal } from "../src/calc/decimal.js";
import { allocatedId } from "../src/calc/nodes/allocation.js";
import { ASSET_ROLL } from "../src/calc/nodes/assetRoll.js";
import { BUILDING_BLOCKS } from "../src/calc/nodes/buildingBlocks.js";
import { CONFIRMATION, confirmationNode } from "../src/calc/nodes/confirmation.js";
import { inputNodeId } from "../src/calc/nodes/inputs.js";
import { PERIODS } from "../src/calc/nodes/periods.js";
import { PRICES } from "../src/calc/nodes/prices.js";
import { modelNodes } from "../src/calc/registry.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { southlakeState } from "./southlake.js";

const d = (v: unknown) => new Decimal(String(v));

function run(settings: Record<string, string> = {}) {
  const base = southlakeState();
  const state = { ...base, settings: { ...base.settings, ...settings } };
  const engine = new Engine(modelNodes(state.datasets));
  const report = engine.run(state);
  return { engine, report };
}

/** Run the node on the chain's own inputs, with the prices table swapped. */
function confirm(engine: Engine, prices: Table) {
  const ids = [BUILDING_BLOCKS, allocatedId(ASSET_ROLL), PERIODS, inputNodeId("parameters")];
  const nodes: Record<string, Table> = { [PRICES]: prices };
  for (const id of ids) nodes[id] = engine.result(id);
  return confirmationNode.run({ datasets: {}, settings: {}, nodes }).rows;
}

describe("confirmation on Southlake", () => {
  const { engine, report } = run({ cashFlowTiming: "end-year" });
  const rows = engine.result(CONFIRMATION).rows;

  it("passes for every priced version, period and recovered end point (covers CALC-CONF-001, CALC-CONF-002)", () => {
    expect(report.errors).toEqual({});
    expect(new Set(rows.map((r) => r.Version))).toEqual(new Set(["Base", "Board", "High pax", "Tilt -2%", "Washup"]));
    expect(rows).toHaveLength(5 * 7); // five versions, seven end points recovered by charges, each over its own period (the levy over BDL1)
    for (const r of rows) {
      const diff = d(r["PV of cash flows"]).plus(d(r["PV of closing asset value"])).minus(d(r["PV of transfers"])).minus(d(r["Opening asset value"]));
      expect(diff.minus(d(r.Difference)).abs().lt("1e-25")).toBe(true);
      expect(d(r.Difference).abs().lte("1e-20"), `${String(r.Version)} ${String(r["End point"])}`).toBe(true);
      expect(r.Pass).toBe("Yes");
    }
    // Floorplate shares change in FY2030, so terminal end points have transfers; the check still passes
    expect(rows.some((r) => !d(r["PV of transfers"]).isZero())).toBe(true);
  });

  it("fails a row when a price is wrong (covers CALC-CONF-002)", () => {
    const prices = engine.result(PRICES);
    let changed = false;
    const wrong = prices.rows.map((r) => {
      if (changed || r.Version !== "Base" || r.Charge !== "International passenger") return r;
      changed = true;
      return { ...r, Revenue: d(r.Revenue).times("1.001").toString() };
    });
    const out = confirm(engine, { ...prices, rows: wrong });
    const bad = out.filter((r) => r.Pass === "No");
    expect(bad.map((r) => [r.Version, r["End point"]])).toEqual([["Base", "International"]]);
    expect(d(bad[0]!["Return residual"]).gt(0)).toBe(true);
    expect(bad[0]!["Revenue recovery pass"]).toBe("No");
  });

  it("reports mid-year recovery and return separately (covers CALC-CONF-003)", () => {
    const mid = run({ cashFlowTiming: "mid-year" }).engine.result(CONFIRMATION).rows;
    expect(mid.every((r) => r["Revenue recovery pass"] === "Yes")).toBe(true);
    expect(mid.some((r) => r["Return pass"] === "No" && d(r["Return residual"]).abs().gt("1e-20"))).toBe(true);
    expect(mid.every((r) => r["Return timing basis"] === "mid-year")).toBe(true);
  });

  it("reconciles days-based prices on their own dates (covers CALC-CONF-004)", () => {
    const days = run({ cashFlowTiming: "days" });
    const actual = days.engine.result(CONFIRMATION).rows;
    expect(days.report.errors).toEqual({});
    expect(actual.every((r) => r["Return timing basis"] === "days" && r["Return pass"] === "Yes" && r["Revenue recovery pass"] === "Yes")).toBe(true);
    const prices = days.engine.result(PRICES);
    const wrong = prices.rows.map((r, i) => i === 0 ? { ...r, Revenue: d(r.Revenue).plus(1).toString() } : r);
    const bad = confirm(days.engine, { ...prices, rows: wrong });
    expect(bad.some((r) => r["Return pass"] === "No" && r["Revenue recovery pass"] === "No")).toBe(true);
  });
});
