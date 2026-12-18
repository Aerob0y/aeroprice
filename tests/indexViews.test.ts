/**
 * The Index tabs' charts (docs/modules/ui/spec.md UI-INDEX-002 to 004), on small tables.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Table } from "../src/contracts/table.js";
import { assetLivesData, bondMarksDecorate, bondYieldData, monthFY, disposalSaleData, escalatorIndexData, escalatorRateData, periodRevenueData, waccByYearData } from "../src/graphing/indexViews.js";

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

describe("Revaluation, Depreciation, Useful lives and Remaining lives (covers UI-INDEX-005)", () => {
  it("adds four Index tabs on the chart page, each with two steps and charts by asset class, pool and source", async () => {
    const { screenTopics, topic } = await import("../src/app/story.js");
    const { PAGES } = await import("../src/app/chartPage.js");
    expect(screenTopics("inputs", true).slice(1)).toEqual(["revaluation", "depreciation", "disposals", "usefulLives", "remainingLives"]);
    expect(topic("revaluation").datasets).toEqual(["asset_lives"]);
    for (const id of ["revaluation", "depreciation", "usefulLives", "remainingLives"] as const) {
      expect(topic(id).steps.length).toBe(2);
      const extra = PAGES[id]!.extra!;
      expect(extra.every((e) => e.node === "asset_lives")).toBe(true);
      expect(extra.some((e) => e.drill === "Asset classes")).toBe(true);
    }
    expect(PAGES.depreciation!.extra!.map((e) => e.measure)).toEqual(expect.arrayContaining(["Depreciation", "Lives ending", "Gross value ending", "Average remaining life"]));
  });

  it("draws one asset_lives measure for the version by year and split, money summed and lives pooled by value", () => {
    const lives: Table = {
      name: "asset_lives",
      columns: [
        ...["Version", "FY", "Class group", "Pool"].map((name) => ({ name, role: "dimension" as const, type: "string" as const })),
        { name: "Depreciation", role: "fact", type: "decimal", unit: "$000" },
        { name: "Remaining life x value", role: "fact", type: "decimal" },
        { name: "Life value", role: "fact", type: "decimal", unit: "$000" },
        { name: "Average remaining life", role: "fact", type: "decimal", unit: "years", aggregation: { kind: "ratio", numerator: "Remaining life x value", denominator: "Life value", scale: 1 } },
      ],
      rows: [
        { Version: "A", FY: "FY2028", "Class group": "Airfield", Pool: "P1", Depreciation: "10", "Remaining life x value": "100", "Life value": "10", "Average remaining life": "10" },
        { Version: "A", FY: "FY2028", "Class group": "Airfield", Pool: "P2", Depreciation: "5", "Remaining life x value": "60", "Life value": "30", "Average remaining life": "2" },
        { Version: "A", FY: "FY2028", "Class group": "Land", Pool: "P1", Depreciation: "0", "Remaining life x value": "0", "Life value": "0", "Average remaining life": null },
        { Version: "B", FY: "FY2028", "Class group": "Airfield", Pool: "P1", Depreciation: "99", "Remaining life x value": "0", "Life value": "0", "Average remaining life": null },
      ],
    };
    const dep = assetLivesData(lives, "A", "Depreciation", "Class group")!;
    expect(dep.series.map((s) => [s.name, s.values])).toEqual([["Airfield", ["15"]], ["Land", ["0"]]]);
    const life = assetLivesData(lives, "A", "Average remaining life", "Class group")!;
    // (100 + 60) / (10 + 30) years for Airfield; Land has nothing being depreciated, so no line.
    expect(life.series.map((s) => [s.name, s.values])).toEqual([["Airfield", ["4"]]]);
    expect(assetLivesData(lives, "C", "Depreciation", "Pool")).toBeNull();
    expect(assetLivesData(undefined, "A", "Depreciation", "Pool")).toBeNull();
  });
});

describe("Disposals (covers UI-INDEX-006)", () => {
  it("adds a Disposals tab after Depreciation with two steps and charts by asset class, pool and source", async () => {
    const { screenTopics, topic } = await import("../src/app/story.js");
    const { PAGES } = await import("../src/app/chartPage.js");
    const index = screenTopics("inputs", true);
    expect(index.indexOf("disposals")).toBe(index.indexOf("depreciation") + 1);
    expect(topic("disposals").steps.map((s) => s.short)).toEqual(["Disposals by class", "Gain or loss on sale"]);
    const extra = PAGES.disposals!.extra!;
    expect(extra.every((e) => e.node === "asset_lives")).toBe(true);
    expect(extra.map((e) => [e.measure, e.series])).toEqual([["Disposals", "Class group"], ["Disposals", "Pool"], ["Disposals", "Source"], ["Disposal proceeds", "Class group"], ["Gain on disposal", "Class group"]]);
    expect(extra[0]!.drill).toBe("Asset classes");
  });

  it("draws the value disposed of, the sale proceeds and the gain or loss in each year with a disposal", () => {
    const money = (name: string) => ({ name, role: "fact" as const, type: "decimal" as const, unit: "$000" });
    const lives: Table = {
      name: "asset_lives",
      columns: [...["Version", "FY", "Class group"].map((name) => ({ name, role: "dimension" as const, type: "string" as const })), money("Disposals"), money("Disposal proceeds"), money("Gain on disposal")],
      rows: [
        { Version: "A", FY: "FY2028", "Class group": "Land", Disposals: "0", "Disposal proceeds": "0", "Gain on disposal": "0" },
        { Version: "A", FY: "FY2029", "Class group": "Land", Disposals: "100", "Disposal proceeds": "150", "Gain on disposal": "50" },
        { Version: "A", FY: "FY2029", "Class group": "Buildings", Disposals: "40", "Disposal proceeds": "0", "Gain on disposal": "-40" },
        { Version: "B", FY: "FY2029", "Class group": "Land", Disposals: "7", "Disposal proceeds": "0", "Gain on disposal": "0" },
      ],
    };
    const d = disposalSaleData(lives, "A")!;
    expect(d.categories).toEqual(["FY2029"]);
    expect(d.series.map((s) => [s.name, s.values])).toEqual([["Value disposed of", ["140"]], ["Sale proceeds", ["150"]], ["Gain or loss on sale", ["10"]]]);
    expect(d.unit).toBe("$000");
    expect(disposalSaleData(lives, "C")).toBeNull();
    expect(disposalSaleData({ ...lives, rows: lives.rows.slice(0, 1) }, "A")).toBeNull();
  });
});

describe("Escalator settings (covers UI-ESC-001)", () => {
  it("offers each escalator setting as a text box on the Settings page, saying what blank means", () => {
    const app = readFileSync(new URL("../src/app/App.tsx", import.meta.url), "utf8");
    for (const key of ["opexEscalator", "extendTraffic", "extendOtherRevenue", "revaluationEscalator"]) expect(app).toMatch(new RegExp(`text\\("${key}", "[^"]*\\(blank: `));
  });
});

describe("bond yield chart", () => {
  const terms = [
    { term: 5, months: ["2026-03", "2026-04", "2026-05", "2026-06", "2026-07"].map((month, i) => ({ month, rate: String(0.04 + i / 1000) })) },
    { term: 10, months: ["2026-03", "2026-04", "2026-05", "2026-06", "2026-07"].map((month, i) => ({ month, rate: String(0.045 + i / 1000) })) },
  ];
  it("draws two terms, a moving average, the WACC and the version's WACC by year (covers GRA-BOND-001)", () => {
    const d = bondYieldData({ terms, wacc: terms[0]!.months.map((m) => ({ month: m.month, postTax: "0.07" })), scenario: "This model", movingMonths: 3, modelWacc: { version: "Base", byYear: { FY2026: "0.068", FY2027: "0.071" } }, yearEndMonth: 6 })!;
    expect(d.categories).toEqual(["2026-03", "2026-04", "2026-05", "2026-06", "2026-07"]);
    expect(d.series.map((s) => s.name)).toEqual(["5-year risk-free rate", "10-year risk-free rate", "5-year, 3-month moving average", "Post-tax WACC, This model", "Base's WACC"]);
    expect(d.series[2]!.values).toEqual([null, null, "0.041", "0.042", "0.043"]);
    expect(d.series[4]!.values).toEqual(["0.068", "0.068", "0.068", "0.068", "0.071"]);
    expect(monthFY("2026-07", 6)).toBe("FY2027");
    const plain = bondYieldData({ terms: terms.slice(0, 1), wacc: [], scenario: "x", movingMonths: 0, modelWacc: null, yearEndMonth: 6 })!;
    expect(plain.series.map((s) => s.name)).toEqual(["5-year risk-free rate"]);
    expect(bondYieldData({ terms: [], wacc: [], scenario: "x", movingMonths: 0, modelWacc: null, yearEndMonth: 6 })).toBeNull();
  });

  it("shades the averaging window and marks the WACC date (covers GRA-BOND-002)", () => {
    const o = bondMarksDecorate({ from: "2026-04-01", to: "2026-06-30", waccDate: "2026-07-01" })({ series: [{ name: "a" }, { name: "b" }] }) as { series: { markArea?: { data: unknown }; markLine?: { data: unknown; label: { formatter: string } } }[] };
    expect(o.series[0]!.markArea!.data).toEqual([[{ xAxis: "2026-04" }, { xAxis: "2026-06" }]]);
    expect(o.series[0]!.markLine!.data).toEqual([{ xAxis: "2026-06" }]);
    expect(o.series[0]!.markLine!.label.formatter).toBe("WACC date 2026-07-01");
    expect(o.series[1]!.markArea).toBeUndefined();
  });
});
