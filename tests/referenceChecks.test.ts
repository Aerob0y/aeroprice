/** Checks against another model's figures (GRA-REFCHK-001, 002, STO-REFCHK-001, UI-REFCHK-001), on Southlake. */
import { describe, expect, it } from "vitest";
import { modelNodes } from "../src/calc/registry.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { referenceChecks, referenceDifferenceData, REFERENCE_RESULTS } from "../src/graphing/referenceChecks.js";
import { reviewerModel } from "../src/app/share.js";
import { SCREENS } from "../src/app/story.js";
import { emptyState } from "../src/state/app.js";
import { airportState } from "./airports.js";

const model = airportState("southlake");
const engine = new Engine(modelNodes(model.datasets));
engine.run(model);
if (engine.onDemand.includes("asset_roll") && !engine.has("asset_roll")) engine.demand("asset_roll");
const results: Record<string, Table> = Object.fromEntries(engine.order.filter((id) => engine.has(id)).map((id) => [id, engine.result(id)]));
const prices = results.prices!;
const V = String(prices.rows[0]!.Version);
const charge = String(prices.rows.find((r) => Number(r.Price) > 0)!.Charge);
const priceOf = (fy: string) => String(prices.rows.find((r) => r.Version === V && r.Charge === charge && r.FY === fy)!.Price);
const roll = results.asset_roll!;
const closing = (fy: string) => roll.rows.filter((r) => r.Version === V && r.FY === fy).reduce((s, r) => s + Number(r.Closing), 0);

/** A fictional other model: two prices copied exactly, one a cent out, and an asset value copied. */
const reference: Table = {
  name: REFERENCE_RESULTS,
  columns: ["Measure", "Year", "Charge", "Class", "Value"].map((name) => ({ name, role: name === "Value" ? ("fact" as const) : ("dimension" as const), type: name === "Value" ? ("decimal" as const) : ("string" as const) })),
  rows: [
    { Measure: "Price", Year: "FY2029", Charge: charge, Class: "", Value: priceOf("FY2029") },
    { Measure: "Price", Year: "2030", Charge: charge, Class: "", Value: priceOf("FY2030") },
    { Measure: "Price", Year: "FY2031", Charge: charge, Class: "", Value: String(Number(priceOf("FY2031")) - 0.01) },
    { Measure: "Asset value", Year: "FY2029", Charge: "", Class: "", Value: String(closing("FY2029")) },
    { Measure: "Landing fee", Year: "FY2029", Charge: "", Class: "", Value: "1" },
    { Measure: "Price", Year: "FY2029", Charge: "", Class: "", Value: "1" },
  ],
};

describe("checks against another model", () => {
  it("shows zero where it copies this model and the gap where it does not (covers GRA-REFCHK-001)", () => {
    const c = referenceChecks(reference, results, V);
    const price = c.lines.filter((l) => l.measure === "Price");
    expect(price.map((l) => l.year)).toEqual(["FY2029", "FY2030", "FY2031"]);
    expect(Number(price[0]!.difference)).toBe(0);
    expect(Number(price[1]!.difference)).toBe(0);
    expect(Number(price[2]!.difference)).toBeCloseTo(0.01, 10);
    const assets = c.lines.find((l) => l.measure === "Asset value")!;
    expect(Number(assets.difference)).toBeCloseTo(0, 6);
    expect(c.problems).toHaveLength(2);
    expect(c.problems[0]).toMatch(/^Row 6: "Landing fee" is not a measure/);
    expect(c.problems[1]).toMatch(/^Row 7: a price needs a Charge/);
    expect(referenceChecks(undefined, results, V)).toEqual({ lines: [], problems: [] });
  });

  it("charts one measure's differences by year (covers GRA-REFCHK-002)", () => {
    const d = referenceDifferenceData(referenceChecks(reference, results, V), "Price")!;
    expect(d.categories).toEqual(["FY2029", "FY2030", "FY2031"]);
    expect(d.series.map((s) => s.name)).toEqual([charge]);
    expect(referenceDifferenceData(referenceChecks(reference, results, V), "Depreciation")).toBeNull();
  });

  it("is left out of reviewer share files (covers STO-REFCHK-001)", () => {
    const state = { ...emptyState(), sources: { [REFERENCE_RESULTS]: { fileName: "ref.csv", raw: [["Measure", "Year", "Charge", "Class", "Value"], ["Price", "FY2029", charge, "", "1"]], marking: { dataset: REFERENCE_RESULTS, columns: reference.columns } } } } as unknown as Parameters<typeof reviewerModel>[0];
    expect(Object.keys(reviewerModel(state, undefined, [V], []).sources)).toEqual([]);
  });

  it("sits under Results' Diagnostics (covers UI-REFCHK-001)", () => {
    const items = SCREENS.find((s) => s.id === "results")!.items;
    expect(items.find((i) => i.kind === "page" && i.page === "reference")).toEqual({ kind: "page", page: "reference", label: "Against another model", diagnostics: true });
  });
});
