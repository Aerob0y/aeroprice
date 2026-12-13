/** Tax depreciation by asset class and tax losses carried forward (issue #6). */
import { describe, expect, it } from "vitest";
import { Decimal } from "../src/calc/decimal.js";
import { allocatedId, ASSET_TOTALS } from "../src/calc/nodes/allocation.js";
import { ASSET_ROLL, assetRollNode } from "../src/calc/nodes/assetRoll.js";
import { buildingBlocksNode } from "../src/calc/nodes/buildingBlocks.js";
import { inputNodeId } from "../src/calc/nodes/inputs.js";
import type { Column, Table } from "../src/contracts/table.js";

type Row = Record<string, string | number | null>;
function table(name: string, rows: Row[], facts: string[] = []): Table {
  const names = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const columns: Column[] = names.map((n) => (facts.includes(n) ? { name: n, role: "fact", type: "decimal" } : { name: n, role: "dimension", type: "string" }));
  return { name, columns, rows };
}
const d = (v: unknown) => new Decimal(String(v));
const cls = (asset: string, tax: Row = {}): Row => ({ "Class group": "G", "Asset class": asset, "Life years": 4, Method: "Straight line", Revalued: "N", "Tax method": null, "Tax rate": null, ...tax });
const params = table("p", [{ Version: "Base", FY: "All years", Parameter: "WACC", Value: "0.08" }, { Version: "Base", FY: "All years", Parameter: "CPI", Value: "0.02" }], ["Value"]);

function roll(classes: Row[], assets: Row[] = [], capex: Row[] = []) {
  return assetRollNode.run({
    datasets: {},
    settings: { firstFY: 2028, lastFY: 2031, yearEndMonth: 6, firstYearDepreciation: "next-year" },
    nodes: {
      [inputNodeId("assets")]: table("a", assets, ["Opening book value", "Remaining life years", "Cost", "Tax value", "Tax rate"]),
      [inputNodeId("asset_classes")]: table("c", classes, ["Life years", "Tax rate"]),
      [inputNodeId("capex")]: table("x", capex, ["Amount", "Tax rate"]),
      [inputNodeId("parameters")]: params,
      allocation: table("allocation", []),
      charge_volumes: table("charge_volumes", []),
    },
  }).rows;
}
const taxLine = (rows: Table["rows"], asset: string) => rows.filter((r) => r.Asset === asset).map((r) => [r.FY, r["Tax depreciation"], r["Tax closing"]]);
const existing = (id: string, asset: string, extra: Row = {}): Row => ({ "Asset ID": id, "Class group": "G", "Asset class": asset, Pool: "P", "Opening book value": "400", "Remaining life years": 4, ...extra });
const capexRow = (project: string, asset: string, amount: string): Row => ({ Version: "Base", FY: "FY2028", Project: project, "Class group": "G", "Asset class": asset, Pool: "P", Amount: amount, "Commissioning date": "2028-06-30" });

describe("tax depreciation in the asset roll", () => {
  it("equals book depreciation for a class with no tax method (covers CALC-AST-016)", () => {
    const rows = roll([cls("Book")], [existing("A1", "Book")], [capexRow("C1", "Book", "200")]);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(r["Tax depreciation"]).toBe(r.Depreciation);
      expect(r["Tax closing"]).toBe(r.Closing);
    }
  });

  it("depreciates capex at cost by diminishing value from the book start year, never revalued (covers CALC-AST-016)", () => {
    const rows = roll([cls("DV", { "Tax method": "Diminishing value", "Tax rate": "0.25", Revalued: "Y" })], [], [capexRow("C1", "DV", "400")]);
    expect(taxLine(rows, "C1")).toEqual([
      ["FY2028", "0", "400"],
      ["FY2029", "100", "300"],
      ["FY2030", "75", "225"],
      ["FY2031", "56.25", "168.75"],
    ]);
    // Book value is revalued; tax value is not.
    expect(rows.find((r) => r.FY === "FY2029")!.Revaluation).not.toBe("0");
  });

  it("leaves a capitalised WIP return out of the tax value (covers CALC-AST-016)", () => {
    const wip = { Version: "Base", FY: "All years", Parameter: "WIP return", Value: "1" };
    const saved = params.rows;
    params.rows = [...saved, wip];
    try {
      const rows = roll([cls("DV", { "Tax method": "Diminishing value", "Tax rate": "0.25" })], [], [capexRow("C1", "DV", "400")]);
      const first = rows.find((r) => r.Asset === "C1" && r.FY === "FY2028")!;
      expect(d(first["Capitalised WIP return"]).gt(0)).toBe(true);
      expect(first.Additions).not.toBe("400");
      expect(taxLine(rows, "C1").slice(0, 2)).toEqual([
        ["FY2028", "0", "400"],
        ["FY2029", "100", "300"],
      ]);
    } finally {
      params.rows = saved;
    }
  });

  it("depreciates an existing asset straight line on cost from its tax value, stops at zero and leaves on disposal (covers CALC-AST-016)", () => {
    const sl = cls("SL", { "Tax method": "Straight line", "Tax rate": "0.25" });
    const rows = roll([sl, cls("Nil", { "Tax method": "None" })], [
      existing("A1", "SL", { Cost: "800", "Tax value": "300" }),
      existing("A2", "SL", { "Tax value": "300", "Disposal date": "2029-03-31" }),
      existing("A3", "Nil"),
    ]);
    expect(taxLine(rows, "A1")).toEqual([
      ["FY2028", "200", "100"],
      ["FY2029", "100", "0"],
      ["FY2030", "0", "0"],
      ["FY2031", "0", "0"],
    ]);
    // No Cost: straight line on the opening tax value; the rest leaves at disposal.
    expect(taxLine(rows, "A2")).toEqual([
      ["FY2028", "75", "225"],
      ["FY2029", "75", "0"],
    ]);
    expect(taxLine(rows, "A3").map((r) => r.slice(1))).toEqual([["0", "400"], ["0", "400"], ["0", "400"], ["0", "400"]]);
  });

  it("rejects an unknown tax method or a missing rate (covers CALC-AST-016)", () => {
    expect(() => roll([cls("X", { "Tax method": "Accelerated", "Tax rate": "0.1" })])).toThrow(/Tax method Accelerated/);
    expect(() => roll([cls("X", { "Tax method": "Diminishing value" })])).toThrow(/needs a Tax rate/);
    expect(() => roll([cls("X", { "Tax method": "Straight line", "Tax rate": "1.5" })])).toThrow(/needs a Tax rate/);
  });

  it("lets an existing asset or capex row set its own tax method and rate, each blank one taken from its class (covers CALC-AST-018)", () => {
    const sl = cls("SL", { "Tax method": "Straight line", "Tax rate": "0.25" });
    const rows = roll([sl, cls("Book")], [
      existing("A1", "SL", { "Tax rate": "0.5" }),
      existing("A2", "SL", { "Tax method": "Diminishing value", "Tax rate": "0.5" }),
      existing("A3", "Book", { "Tax method": "None" }),
    ], [
      capexRow("C1", "SL", "400"),
      { ...capexRow("C1", "SL", "400"), "Tax method": "Diminishing value", "Tax rate": "0.5" },
    ]);
    // A1: the class's straight line at its own 50%.
    expect(taxLine(rows, "A1").slice(0, 2)).toEqual([["FY2028", "200", "200"], ["FY2029", "200", "0"]]);
    // A2: its own diminishing value at 50%.
    expect(taxLine(rows, "A2").slice(0, 2)).toEqual([["FY2028", "200", "200"], ["FY2029", "100", "100"]]);
    // A3: no tax depreciation although its class follows book depreciation.
    expect(taxLine(rows, "A3")[0]).toEqual(["FY2028", "0", "400"]);
    // C1: two lines, one on the class's terms and one on its own; they are not merged.
    const c1 = rows.filter((r) => r.Asset === "C1" && r.FY === "FY2029").map((r) => r["Tax depreciation"]).sort();
    expect(c1).toEqual(["100", "200"]);
    // A rate with no method anywhere, a method without a rate, or an unknown method is an error.
    expect(() => roll([cls("Book")], [existing("A4", "Book", { "Tax rate": "0.1" })])).toThrow(/assets: A4 has a Tax rate but no tax method/);
    expect(() => roll([sl], [existing("A5", "SL", { "Tax method": "Diminishing value" })])).toThrow(/assets: A5 needs a Tax rate/);
    expect(() => roll([sl], [], [{ ...capexRow("C2", "SL", "1"), "Tax method": "Fast" }])).toThrow(/capex: C2 \(Base\) has Tax method Fast/);
  });

  it("starts a tax value dated after the first model year in that year, with no tax before it (covers CALC-AST-019)", () => {
    const dv = cls("DV", { "Tax method": "Diminishing value", "Tax rate": "0.25" });
    // A tax-only line (no book value) whose tax value of 400 is at 1 July 2029 (FY2030).
    const rows = roll([dv], [existing("T1", "DV", { "Opening book value": "0", "Remaining life years": null, "Tax value": "400", "Tax value date": "2029-07-01" })]);
    expect(taxLine(rows, "T1")).toEqual([
      ["FY2030", "100", "300"],
      ["FY2031", "75", "225"],
    ]);
    expect(rows.filter((r) => r.Asset === "T1").every((r) => r.Closing === "0" && r.Depreciation === "0")).toBe(true);
    // Dated in the first model year: as if undated.
    const same = roll([dv], [existing("T2", "DV", { "Tax value": "400", "Tax value date": "2027-07-01" })]);
    expect(taxLine(same, "T2")[0]).toEqual(["FY2028", "100", "300"]);
    expect(() => roll([dv], [existing("T3", "DV", { "Tax value date": "2040-01-01" })])).toThrow(/assets: T3 has a Tax value date in FY2040, outside the model years/);
  });
});

describe("tax losses carried forward in the building blocks", () => {
  // One end point, four years: opening 1000, WACC 10%, book depreciation 100, tax rate 28%.
  const taxDep = ["300", "100", "50", "100"];
  const fys = ["FY2028", "FY2029", "FY2030", "FY2031"];
  const run = () =>
    buildingBlocksNode.run({
      datasets: {},
      settings: {},
      nodes: {
        [allocatedId("opex")]: table("o", fys.map((FY) => ({ Version: "Base", FY, "End point": "E", Amount: "50" })), ["Amount"]),
        [ASSET_TOTALS]: table(
          "r",
          fys.flatMap((FY, i) => [
            { Version: "Base", FY, "End point": "E", Opening: "1000", Depreciation: "100", Revaluation: "0", Closing: "1000", "Opening gross": "1000", "Tax depreciation": taxDep[i]! },
            { Version: "Base", FY, "End point": "F", Opening: "1000", Depreciation: "100", Revaluation: "0", Closing: "1000", "Opening gross": "1000", "Tax depreciation": "100" },
          ]),
          ["Opening", "Depreciation", "Revaluation", "Closing", "Opening gross", "Tax depreciation"],
        ),
        [inputNodeId("parameters")]: table("p", [
          { Version: "Base", FY: "All years", Parameter: "WACC", Value: "0.1" },
          { Version: "Base", FY: "All years", Parameter: "Tax rate", Value: "0.28" },
        ], ["Value"]),
        timegrid: table("timegrid", fys.map((fy) => ({ fy }))),
      },
    }).rows;

  it("carries a year's tax loss forward and uses it before charging tax, per end point (covers CALC-BB-003)", () => {
    const rows = run();
    const e = rows.filter((r) => r["End point"] === "E").map((r) => [r.FY, r["Tax depreciation"], r["Tax loss used"], r["Tax losses carried forward"]]);
    // B = 100 return + 100 depreciation - tax depreciation: -100, 100, 150, 100.
    expect(e).toEqual([
      ["FY2028", "300", "0", "100"],
      ["FY2029", "100", "100", "0"],
      ["FY2030", "50", "0", "0"],
      ["FY2031", "100", "0", "0"],
    ]);
    const tax = rows.filter((r) => r["End point"] === "E").map((r) => d(r.Tax));
    const gross = d("0.28").dividedBy("0.72");
    expect(tax[0]!.isZero() && tax[1]!.isZero()).toBe(true);
    expect(tax[2]!.equals(gross.times(150))).toBe(true);
    expect(tax[3]!.equals(gross.times(100))).toBe(true);
    // The other end point has no losses: tax on B = 100 every year, as when tax depreciation equals book.
    for (const r of rows.filter((x) => x["End point"] === "F")) {
      expect(d(r.Tax).equals(gross.times(100))).toBe(true);
      expect(r["Tax losses carried forward"]).toBe("0");
    }
    for (const r of rows) {
      const sum = d(r.Opex).plus(d(r.Depreciation)).plus(d(r.Revaluation)).plus(d(r["Return on capital"])).plus(d(r.Tax)).plus(d(r["Other revenue"]));
      expect(sum.equals(d(r["Revenue requirement"]))).toBe(true);
    }
  });

  it("partly uses a loss larger than the year's taxable income (covers CALC-BB-003)", () => {
    taxDep.splice(0, 4, "500", "50", "100", "100");
    const e = run().filter((r) => r["End point"] === "E");
    // B: -300, 150, 100, 100. Losses 300 -> 150 -> 50 -> 0.
    expect(e.map((r) => [r["Tax loss used"], r["Tax losses carried forward"], d(r.Tax).isZero()])).toEqual([
      ["0", "300", true],
      ["150", "150", true],
      ["100", "50", true],
      ["50", "0", false],
    ]);
    expect(d(e[3]!.Tax).equals(d("0.28").dividedBy("0.72").times(50))).toBe(true);
  });
});
