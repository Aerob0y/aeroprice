/**
 * The Index tabs' charts (docs/modules/ui/spec.md UI-INDEX-002 to 004), on small tables.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Table } from "../src/contracts/table.js";
import { escalatorIndexData, escalatorRateData, periodRevenueData, waccByYearData } from "../src/graphing/indexViews.js";

const t = (name: string, rows: Table["rows"]): Table => ({ name, columns: [{ name: "Revenue requirement", role: "fact", type: "decimal", unit: "NZD000" }], rows });
const average = t("average_price", [
  { Version: "A", FY: "FY2028", Period: "P1" }, { Version: "A", FY: "FY2029", Period: "P1" }, { Version: "A", FY: "FY2030", Period: "P2" },
  { Version: "B", FY: "FY2028", Period: "Q" },
]);

describe("WACC by year (covers UI-INDEX-002)", () => {
  it("takes a year's own row, else All years, over the priced years", () => {
    const params = t("input:parameters", [
      { Version: "A", FY: "All years", Parameter: "WACC", Value: "0.07" },
      { Version: "A", FY: "FY2030", Parameter: "WACC", Value: "0.08" },
      { Version: "A", FY: "All years", Parameter: "Cost of debt", Value: "0.05" },
      { Version: "B", FY: "All years", Parameter: "WACC", Value: "0.09" },
    ]);
    const d = waccByYearData(params, average, "A")!;
    expect(d.categories).toEqual(["FY2028", "FY2029", "FY2030"]);
    expect(d.series).toEqual([{ name: "WACC", values: ["0.07", "0.07", "0.08"] }, { name: "Cost of debt", values: ["0.05", "0.05", "0.05"] }]);
    expect(d.unit).toBe("rate");
    expect(waccByYearData(params, average, "Nope")).toBeNull();
  });
});

describe("Revenue by period (covers UI-INDEX-003)", () => {
  it("sums the priced end points' revenue requirement over each period's years", () => {
    const bb = t("building_blocks", [
      { Version: "A", FY: "FY2028", "End point": "Runway", "Revenue requirement": "10" },
      { Version: "A", FY: "FY2029", "End point": "Runway", "Revenue requirement": "12" },
      { Version: "A", FY: "FY2029", "End point": "Retail", "Revenue requirement": "99" },
      { Version: "A", FY: "FY2030", "End point": "Runway", "Revenue requirement": "15" },
    ]);
    const d = periodRevenueData(bb, average, ["Runway"], "A")!;
    expect(d.categories).toEqual(["P1 (FY2028–FY2029)", "P2 (FY2030–FY2030)"]);
    expect(d.series[0]!.values).toEqual(["22", "15"]);
    expect(d.unit).toBe("NZD000");
    expect(periodRevenueData(bb, average, [], "A")!.series[0]!.values).toEqual(["121", "15"]);
  });
});

describe("Escalator rates and indices (covers UI-INDEX-004)", () => {
  it("draws each escalator's rate, and compounds it until the first gap", () => {
    const rates = t("escalator_rates", [
      { Version: "A", FY: "FY2028", Escalator: "CPI", Rate: "0.02" },
      { Version: "A", FY: "FY2029", Escalator: "CPI", Rate: "0.03" },
      { Version: "A", FY: "FY2030", Escalator: "CPI", Rate: "0.02" },
      { Version: "A", FY: "FY2028", Escalator: "Passengers", Rate: "0.1" },
      { Version: "A", FY: "FY2029", Escalator: "Passengers", Rate: null },
      { Version: "A", FY: "FY2030", Escalator: "Passengers", Rate: "0.1" },
    ]);
    expect(escalatorRateData(rates, "A")!.series).toEqual([
      { name: "CPI", values: ["0.02", "0.03", "0.02"] },
      { name: "Passengers", values: ["0.1", null, "0.1"] },
    ]);
    const idx = escalatorIndexData(rates, "A")!;
    expect(idx.series[0]!.values).toEqual(["1.02", "1.0506", "1.071612"]);
    expect(idx.series[1]!.values).toEqual(["1.1", null, null]);
    expect(escalatorRateData(rates, "B")).toBeNull();
  });
});

describe("Escalator settings (covers UI-ESC-001)", () => {
  it("offers each escalator setting as a text box in the Data menu's Settings, saying what blank means", () => {
    const app = readFileSync(new URL("../src/app/App.tsx", import.meta.url), "utf8");
    for (const key of ["opexEscalator", "extendTraffic", "extendOtherRevenue", "revaluationEscalator"]) expect(app).toMatch(new RegExp(`text\\("${key}", "[^"]*\\(blank: `));
  });
});
