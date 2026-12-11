/** Financial aggregation rules for charts, CSV and comparisons. */
import { describe, expect, it } from "vitest";
import { aggregate, toCsv } from "../src/graphing/aggregate.js";
import { totals } from "../src/graphing/totals.js";
import type { Table } from "../src/contracts/table.js";
import type { ChartSpec } from "../src/contracts/chart.js";

const prices: Table = {
  name: "prices",
  columns: [
    { name: "Version", role: "dimension", type: "string" },
    { name: "FY", role: "dimension", type: "string" },
    { name: "Charge", role: "dimension", type: "string" },
    { name: "Price", role: "fact", type: "decimal", unit: "$ per passenger", aggregation: { kind: "ratio", numerator: "Revenue", denominator: "Volume", scale: 1000 } },
    { name: "Revenue", role: "fact", type: "decimal", unit: "$000", aggregation: { kind: "sum" } },
    { name: "Volume", role: "fact", type: "decimal", unit: "passengers", aggregation: { kind: "sum" } },
    { name: "Price index", role: "fact", type: "decimal", unit: "index", aggregation: { kind: "none" } },
    { name: "Discount factor", role: "fact", type: "decimal", unit: "factor", aggregation: { kind: "none" } },
  ],
  rows: [
    { Version: "Base", FY: "FY2028", Charge: "A", Price: "10", Revenue: "10", Volume: "1000", "Price index": "1", "Discount factor": "0.9" },
    { Version: "Base", FY: "FY2029", Charge: "A", Price: "20", Revenue: "40", Volume: "2000", "Price index": "1.1", "Discount factor": "0.8" },
    { Version: "Other", FY: "FY2028", Charge: "A", Price: "12", Revenue: "12", Volume: "1000", "Price index": "1", "Discount factor": "0.9" },
    { Version: "Other", FY: "FY2029", Charge: "A", Price: "24", Revenue: "48", Volume: "2000", "Price index": "1.1", "Discount factor": "0.8" },
  ],
};
const spec = (measure: string, x = "FY", series: string | null = null): ChartSpec => ({ id: "test", title: "test", node: "prices", measure, x, series, filters: { Version: ["Base"] }, drill: null, type: "line" });

describe("measure aggregation", () => {
  it("sums revenue over years in the chart and CSV (covers GRA-AGG-001)", () => {
    const data = aggregate(prices, spec("Revenue", "Charge"));
    expect(data.series[0]!.values).toEqual(["50"]);
    expect(toCsv(data, "Charge")).toContain("A,50");
  });

  it("weights a unit price by total revenue and units over years (covers GRA-AGG-002)", () => {
    const data = aggregate(prices, spec("Price"));
    expect(data.series[0]!.values).toEqual(["10", "20"]);
    expect(totals(data).bySeries).toEqual(["16.666666666666666667"]);
    expect(toCsv(data, "FY")).toContain("Total,16.666666666666666667");
    expect(aggregate(prices, spec("Price", "Charge")).series[0]!.values).toEqual(["16.666666666666666667"]);
  });

  it("omits an aggregate of indices and discount factors (covers GRA-AGG-003)", () => {
    for (const measure of ["Price index", "Discount factor"]) {
      const data = aggregate(prices, spec(measure));
      expect(data.series[0]!.values).toHaveLength(2);
      expect(totals(data).bySeries).toEqual([null]);
      expect(toCsv(data, "FY")).not.toContain("Total");
      expect(aggregate(prices, spec(measure, "Charge")).series[0]!.values).toEqual([null]);
    }
  });

  it("sums opening assets across classes in one year but not across years (covers GRA-AGG-004)", () => {
    const assets: Table = { name: "assets", columns: [
      { name: "FY", role: "dimension", type: "string" },
      { name: "Class", role: "dimension", type: "string" },
      { name: "Opening", role: "fact", type: "decimal", unit: "$000", aggregation: { kind: "snapshot", period: "FY" } },
    ], rows: [
      { FY: "FY2028", Class: "A", Opening: "10" }, { FY: "FY2028", Class: "B", Opening: "20" },
      { FY: "FY2029", Class: "A", Opening: "12" }, { FY: "FY2029", Class: "B", Opening: "22" },
    ] };
    const byYear = aggregate(assets, { ...spec("Opening"), node: "assets", filters: {} });
    expect(byYear.series[0]!.values).toEqual(["30", "34"]);
    expect(totals(byYear).bySeries).toEqual([null]);
    expect(toCsv(byYear, "FY")).not.toContain("Total");
    const byClass = aggregate(assets, { ...spec("Opening", "Class"), node: "assets", filters: { FY: ["FY2028"] } });
    expect(byClass.series[0]!.values).toEqual(["10", "20"]);
    expect(totals(byClass).bySeries).toEqual(["30"]);
  });

  it("uses the grouped chart values in a scenario comparison and its CSV (covers GRA-AGG-005)", () => {
    const compared = aggregate(prices, { ...spec("Revenue", "Charge"), filters: { Version: ["Other"] }, compare: { baseline: "Base", mode: "difference" } });
    expect(compared.series[0]!.values).toEqual(["10"]);
    expect(toCsv(compared, "Charge")).toContain("A,10");
    const price = aggregate(prices, { ...spec("Price", "Charge"), filters: { Version: ["Other"] }, compare: { baseline: "Base", mode: "difference" } });
    expect(price.series[0]!.values).toEqual(["3.333333333333333333"]);
    expect(toCsv(price, "Charge")).toContain("A,3.333333333333333333");
    expect(toCsv(price, "Charge")).not.toContain("Total");
  });
});
