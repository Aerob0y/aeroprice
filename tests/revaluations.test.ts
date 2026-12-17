/**
 * Revaluation rules by dimension (docs/modules/calculation/spec.md CALC-REVAL-001, 002), and the lives the asset
 * roll-forward carries and `asset_lives` adds up (CALC-LIFE-001, 002).
 */
import { describe, expect, it } from "vitest";
import { Decimal } from "../src/calc/decimal.js";
import { ASSET_LIVES, assetLivesNode } from "../src/calc/nodes/assetLives.js";
import { ASSET_ROLL, makeAssetRollNode } from "../src/calc/nodes/assetRoll.js";
import { inputNodeId } from "../src/calc/nodes/inputs.js";
import { makeWashupsNode } from "../src/calc/nodes/washups.js";
import { modelNodes } from "../src/calc/registry.js";
import { REVALUATIONS, revaluationRules } from "../src/calc/revaluations.js";
import type { SettingValue } from "../src/contracts/state.js";
import type { Column, Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { airportState } from "./airports.js";

type Row = Record<string, string | number | null>;
function table(name: string, rows: Row[], facts: string[] = []): Table {
  const names = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const columns: Column[] = names.map((n) => (facts.includes(n) ? { name: n, role: "fact", type: "decimal" } : { name: n, role: "dimension", type: "string" }));
  return { name, columns, rows };
}
const classes = table("c", [
  { "Class group": "Airfield", "Asset class": "Runway", "Life years": 4, Method: "Straight line", Revalued: "N" },
  { "Class group": "Land", "Asset class": "Land", "Life years": null, Method: "None", Revalued: "Y" },
], ["Life years"]);
const params = table("p", [
  { Version: "Base", FY: "All years", Parameter: "WACC", Value: "0.08" },
  { Version: "Other", FY: "All years", Parameter: "WACC", Value: "0.08" },
  ...[2028, 2029, 2030, 2031].flatMap((y) => ["Base", "Other"].map((v) => ({ Version: v, FY: `FY${y}`, Parameter: "CPI", Value: "0.02" }))),
], ["Value"]);
const land: Row = { "Asset ID": "L1", "Class group": "Land", "Asset class": "Land", Pool: "Common", "Opening book value": "1000", "Remaining life years": null, "Disposal date": null };
const runway: Row = { "Asset ID": "R1", "Class group": "Airfield", "Asset class": "Runway", Pool: "Terminal", "Opening book value": "300", "Remaining life years": 3, "Disposal date": null };
const overlay: Row = { Version: "Base", FY: "FY2029", Project: "Overlay", "Class group": "Airfield", "Asset class": "Runway", Pool: "Airfield", Amount: "400", "Commissioning date": "2029-06-30" };
const rules = (rows: Row[]) => table(REVALUATIONS, rows.map((r) => ({ Dimension: null, Value: null, Index: null, Method: null, From: null, To: null, ...r })));

function roll(opts: { rules?: Row[]; capex?: Row[]; settings?: Record<string, SettingValue> } = {}) {
  return makeAssetRollNode(false, false, opts.rules !== undefined).run({
    datasets: opts.rules ? { [REVALUATIONS]: rules(opts.rules) } : {},
    settings: { firstFY: 2028, lastFY: 2031, yearEndMonth: 6, firstYearDepreciation: "next-year", ...opts.settings },
    nodes: {
      [inputNodeId("assets")]: table("a", [land, runway], ["Opening book value", "Remaining life years"]),
      [inputNodeId("asset_classes")]: classes,
      [inputNodeId("capex")]: table("x", opts.capex ?? [overlay], ["Amount"]),
      [inputNodeId("parameters")]: params,
      allocation: table("allocation", []),
      charge_volumes: table("charge_volumes", []),
    },
  });
}
const col = (t: Table, version: string, asset: string, c: string) => t.rows.filter((r) => r.Version === version && r.Asset === asset).map((r) => r[c]);

describe("revaluation rules (covers CALC-REVAL-001)", () => {
  it("revalues each line and year by the last matching row's index, method and years, and by the class flags where no row matches", () => {
    // Without the file: land by CPI, the runway not at all.
    expect(col(roll(), "Base", "L1", "Revaluation")).toEqual(["20", "20.4", "20.808", "21.22416"]);
    expect(col(roll(), "Base", "R1", "Revaluation")).toEqual(["0", "0", "0", "0"]);
    const t = roll({ rules: [
      { Dimension: "All", Method: "None" },
      { Dimension: "Class group", Value: "airfield", Index: "10%", From: "FY2029" },
      { Version: "Other", Dimension: "Asset", Value: "R1", Index: "Flat" },
      { Dimension: "Pool", Value: "Airfield", Index: "5%", Method: "Opening and additions", From: "2029", To: "FY2030" },
    ] });
    // Land is matched by "All, None": not revalued, although its class is.
    expect(col(t, "Base", "L1", "Revaluation")).toEqual(["0", "0", "0", "0"]);
    // The runway (Terminal pool) is revalued at 10% from FY2029 on its opening value; in Other its own row (Flat) wins.
    expect(col(t, "Base", "R1", "Revaluation")).toEqual(["0", "20", "11", "0"]);
    expect(col(t, "Base", "R1", "Revalued value")).toEqual(["0", "200", "110", "0"]);
    expect(col(t, "Other", "R1", "Revaluation")).toEqual(["0", "0", "0", "0"]);
    // The overlay (Airfield pool) is revalued on its opening value and that year's additions at 5% in FY2029 and FY2030,
    // then at 10% (the class group row) in FY2031.
    expect(col(t, "Base", "Overlay", "Revaluation")).toEqual(["20", "21", "33.075"]);
    expect(col(t, "Base", "Overlay", "Revalued value")).toEqual(["400", "420", "330.75"]);
    // A blank Index keeps the model's rate (CPI here).
    expect(col(roll({ rules: [{ Dimension: "Asset class", Value: "Runway" }] }), "Base", "R1", "Revaluation")).toEqual(["6", "4.08", "2.0808", "0"]);
  });

  it("is read by the asset roll-forward and the wash-up's re-runs when the file is loaded, and leaves Ridgeway's results as its class flags give them", () => {
    expect(makeWashupsNode(false, false, false, false, true).reads.datasets).toContain(REVALUATIONS);
    const state = airportState("ridgeway");
    expect(modelNodes(state.datasets).find((n) => n.id === ASSET_ROLL)!.reads.datasets).toContain(REVALUATIONS);
    const run = (s: typeof state) => { const e = new Engine(modelNodes(s.datasets)); const r = e.run(s); expect(r.errors).toEqual({}); return e.result("building_blocks"); };
    const withFile = run(state);
    const { [REVALUATIONS]: _drop, ...rest } = state.datasets;
    expect(JSON.stringify(run({ ...state, datasets: rest }).rows)).toBe(JSON.stringify(withFile.rows));
  }, 120_000); // two full Ridgeway runs (sixteen years, three periods)
});

describe("revaluation rule errors (covers CALC-REVAL-002)", () => {
  it("names the row of a wrong dimension, a missing value, a wrong method or year, years the wrong way round, and a traffic index", () => {
    const bad = (r: Row) => () => revaluationRules(rules([r]));
    expect(bad({ Dimension: "Colour", Value: "Red" })).toThrow(/revaluations row 2: Dimension Colour is not one of All, Class group/);
    expect(bad({ Dimension: "Pool" })).toThrow(/give the Pool it applies to in Value/);
    expect(bad({ Method: "Closing" })).toThrow(/Method Closing is not one of Opening, Opening and additions, None/);
    expect(bad({ From: "next year" })).toThrow(/From next year is not a financial year/);
    expect(bad({ From: "FY2031", To: "FY2030" })).toThrow(/To \(FY2030\) is before From \(FY2031\)/);
    expect(revaluationRules(rules([{ Index: "CPI" }]))[0]).toMatchObject({ dimension: "All", method: "Opening", version: null, from: null, to: null });
    expect(() => roll({ rules: [{ Index: "Bananas" }] })).toThrow(/"Bananas" is not an escalator/);
  });
});

describe("lives in the roll-forward (covers CALC-LIFE-001)", () => {
  it("gives each row its remaining life at the start of the year, its class's useful life, and the year its life runs out", async () => {
    const t = roll();
    expect(col(t, "Base", "R1", "Remaining life")).toEqual(["3", "2", "1", "0"]);
    expect(col(t, "Base", "R1", "Useful life")).toEqual([4, 4, 4, 4]);
    expect(col(t, "Base", "R1", "Life ends")).toEqual([0, 0, 1, 0]);
    // New capex keeps its full life until depreciation starts (the year after commissioning here).
    expect(col(t, "Base", "Overlay", "Remaining life")).toEqual(["4", "4", "3"]);
    // Half a year in the commissioning year: the life runs out half a year later than it starts.
    const half = roll({ settings: { firstYearDepreciation: "half-year" }, capex: [{ ...overlay, "Commissioning date": "2028-06-30", "Asset class": "Runway" }] });
    expect(col(half, "Base", "Overlay", "Remaining life")).toEqual(["4", "3.5", "2.5", "1.5"]);
    // Land is not depreciated: no lives.
    expect(col(t, "Base", "L1", "Remaining life")).toEqual([null, null, null, null]);
    expect(col(t, "Base", "L1", "Useful life")).toEqual([null, null, null, null]);
    // Spread to end points, the lives are left out: they are not amounts.
    const { allocatedNode } = await import("../src/calc/nodes/allocation.js");
    const allocation = table("allocation", [{ From: "Airfield", To: "Runway charge", Share: "1", "Step 1": "Airfield", "End point": "Runway charge" }], ["Share"]);
    const spread = allocatedNode(ASSET_ROLL, ASSET_ROLL).run({ datasets: {}, settings: {}, nodes: { [ASSET_ROLL]: t, allocation } });
    expect(spread.columns.map((c) => c.name)).not.toContain("Remaining life");
    expect(spread.columns.map((c) => c.name)).toContain("Life ends");
  });
});

describe("asset lives summary (covers CALC-LIFE-002)", () => {
  it("adds up revaluation, depreciation and lives ending by class, pool and source, with rates and lives pooled by value", () => {
    const lives = assetLivesNode.run({ datasets: {}, settings: {}, nodes: { [ASSET_ROLL]: roll() } });
    expect(lives.name).toBe(ASSET_LIVES);
    const at = (fy: string, cls: string, source: string) => lives.rows.find((r) => r.Version === "Base" && r.FY === fy && r["Asset class"] === cls && r.Source === source)!;
    // Land: revalued by CPI on its opening value, never depreciated, so no lives.
    expect(at("FY2028", "Land", "Existing")).toMatchObject({ Revaluation: "20", "Revalued value": "1000", "Revaluation rate": "0.02", "Average remaining life": null });
    // The runway's life runs out in FY2030: one line, at its gross value in service (its opening book value, no Cost).
    expect(at("FY2030", "Runway", "Existing")).toMatchObject({ "Lives ending": "1", "Gross value ending": "300", Depreciation: "100", "Average remaining life": "1", "Average useful life": "4" });
    // Fully depreciated lines are left out of the averages.
    expect(at("FY2031", "Runway", "Existing")["Average remaining life"]).toBeNull();
    // Pooled over existing and new runway in FY2030: (1 x 300 + 4 x 400) / 700 years.
    const pooled = (n: string) => lives.rows.filter((r) => r.Version === "Base" && r.FY === "FY2030" && r["Asset class"] === "Runway").reduce((s, r) => s.plus(String(r[n])), new Decimal(0));
    expect(pooled("Remaining life x value").dividedBy(pooled("Life value")).toString()).toBe(new Decimal(1900).dividedBy(700).toString());
    expect(lives.columns.find((c) => c.name === "Average remaining life")!.aggregation).toEqual({ kind: "ratio", numerator: "Remaining life x value", denominator: "Life value", scale: 1 });
  });
});
