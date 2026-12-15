/** Incentive cost rows (CALC-INC-001). */
import { describe, expect, it } from "vitest";
import { bundledAppState } from "../src/app/southlake.js";
import { modelNodes } from "../src/calc/registry.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { suggestMarking } from "../src/inputs/suggest.js";
import { applyEdit, toModelState, type AppState } from "../src/state/app.js";

const AT = "2026-12-15T00:00:00Z";
const V = "Minimal capex";
const n = (v: unknown) => (v === null || v === undefined || v === "" ? 0 : Number(String(v)));

function run(app: AppState) {
  const { model } = toModelState(app);
  const e = new Engine(modelNodes(model.datasets));
  const report = e.run(model);
  return { errors: report.errors, result: (name: string) => e.result(name) as Table };
}

function withIncentives(app: AppState, rows: string[][]): AppState {
  const raw = [["Version", "Date", "End point", "Scheme", "Amount"], ...rows];
  return applyEdit(app, { kind: "addSource", dataset: "incentives", source: { fileName: "incentives.csv", raw, marking: suggestMarking(raw, "incentives") } }, AT);
}

describe("incentive costs (covers CALC-INC-001)", () => {
  it("are recovered like opex in the year and end point given, and shown on their own", () => {
    const app = bundledAppState("ridgeway");
    const before = run(app);
    expect(before.errors).toEqual({});
    const row = before.result("building_blocks").rows.find((r) => r.Version === V && r.FY === "FY2029")!;
    const end = String(row["End point"]);
    const after = run(withIncentives(app, [[V, "2029-06-30", end, "New route discount", "150"]]));
    expect(after.errors).toEqual({});
    const got = after.result("building_blocks").rows.find((r) => r.Version === V && r.FY === "FY2029" && r["End point"] === end)!;
    expect(n(got.Incentives)).toBe(150);
    expect(n(got.Opex)).toBeCloseTo(n(row.Opex) + 150, 6);
    expect(n(got["Revenue requirement"])).toBeCloseTo(n(row["Revenue requirement"]) + 150, 6);
    expect(n(got.Tax)).toBeCloseTo(n(row.Tax), 6);
    // Without the file there is no Incentives column; a row with no end point is an error.
    expect(before.result("building_blocks").columns.some((c) => c.name === "Incentives")).toBe(false);
    expect(String(run(withIncentives(app, [[V, "2029-06-30", "", "X", "5"]])).errors.building_blocks)).toMatch(/needs an End point/);
  }, 240_000);
});
