/** The Pricing periods chart and table (docs/modules/ui/spec.md UI-INDEX-007, 008), on small tables. */
import { describe, expect, it } from "vitest";
import type { Table } from "../src/contracts/table.js";
import { phoneOption } from "../src/graphing/phone.js";
import { periodPriceData, periodRows } from "../src/graphing/periodView.js";

const t = (name: string, rows: Table["rows"]): Table => ({ name, columns: [], rows });
const price = (Version: string, FY: string, Period: string, Revenue: string, Passengers: string) => ({ Version, FY, Period, Revenue, Passengers });
const results = {
  average_price: t("average_price", [
    price("A", "FY2028", "P1", "1000", "100000"), price("A", "FY2029", "P1", "1400", "100000"), price("A", "FY2030", "P2", "3000", "200000"),
    price("B", "FY2028", "Q1", "900", "100000"), price("B", "FY2029", "Q2", "1100", "100000"),
  ]),
  prices: t("prices", [
    { Version: "A", FY: "FY2028", Basis: "Passengers", Recovers: "Terminal", Revenue: "1000" },
    { Version: "A", FY: "FY2029", Basis: "Passengers", Recovers: "Terminal", Revenue: "1400" },
    { Version: "A", FY: "FY2029", Basis: "MCTOW", Recovers: "Runway", Revenue: "9999" },
    { Version: "A", FY: "FY2030", Basis: "Passengers", Recovers: "Terminal", Revenue: "2000" },
    { Version: "A", FY: "FY2030", Basis: "Passengers", Recovers: "Levy", Revenue: "1000" },
  ]),
  building_blocks: t("building_blocks", [
    { Version: "A", FY: "FY2028", "End point": "Terminal", Opex: "500", "Other revenue": "-100", "Return on capital": "300", Revaluation: "-50", Depreciation: "150", Tax: "0" },
    { Version: "A", FY: "FY2029", "End point": "Terminal", Opex: "700", "Other revenue": "-100", "Return on capital": "300", Revaluation: "-50", Depreciation: "350", Tax: "0" },
    { Version: "A", FY: "FY2030", "End point": "Terminal", Opex: "1000", "Return on capital": "500", Depreciation: "500", Tax: "0" },
  ]),
  asset_totals: t("asset_totals", [{ Version: "A", FY: "FY2028", Additions: "2000" }, { Version: "A", FY: "FY2029", Additions: "3000" }, { Version: "B", FY: "FY2029", Additions: "4000" }]),
  "input:parameters": t("input:parameters", [
    { Version: "A", FY: "All years", Parameter: "WACC", Value: "0.07" }, { Version: "A", FY: "FY2029", Parameter: "WACC", Value: "0.08" },
    { Version: "B", FY: "All years", Parameter: "WACC", Value: "0.06" },
  ]),
};

describe("Average price by pricing period (covers UI-INDEX-007)", () => {
  it("splits each period's price as its end points' needs, level over its years, adding to the average price", () => {
    const d = periodPriceData(results, "A")!;
    expect(d.categories).toEqual(["FY2028", "FY2029", "FY2030"]);
    // P1: $12 a passenger, needs 1000 + 500 + 500 of 2000; P2: $15, of which the levy's $5 has nothing to split it by.
    expect(d.series).toEqual([
      { name: "Operating costs less other revenue", values: ["6", "6", "5"] },
      { name: "Return less revaluation", values: ["3", "3", "2.5"] },
      { name: "Depreciation", values: ["3", "3", "2.5"] },
      { name: "Not split", values: ["0", "0", "5"] },
    ]);
    const rows = periodRows(results, "A", null);
    [[1, 0], [2, 1]].forEach(([year, period]) => expect(d.series.reduce((s, x) => s + Number(x.values[year!]), 0)).toBeCloseTo(rows[period!]!.shown.price!, 9));
    expect(periodPriceData(results, "Nope")).toBeNull();
  });
  it("keeps the price on each block on a phone, where other labels go", () => {
    const out = phoneOption({ xAxis: { type: "category", data: ["FY2028", "FY2029"] }, series: [{ type: "bar", name: "Tax", data: [{ value: 1, label: { show: true, onPhone: true } }, { value: 1, label: { show: true } }] }] } as never, 2) as unknown as { series: { data: { label: { show: boolean } }[] }[] };
    expect(out.series[0]!.data.map((d) => d.label.show)).toEqual([true, false]);
  });
});

describe("Pricing periods table (covers UI-INDEX-008)", () => {
  it("gives each period's figures, and the compared scenario's over the same years", () => {
    const [p1, p2] = periodRows(results, "A", "B");
    expect(p1).toEqual({
      period: "P1", first: "FY2028", last: "FY2029", years: 2,
      shown: { price: 12, change: null, revenue: 2.4, passengers: 0.1, assets: 5, wacc: { low: 0.07, high: 0.08 } },
      compared: { price: 10, change: null, revenue: 2, passengers: 0.1, assets: 4, wacc: { low: 0.06, high: 0.06 } },
    });
    expect(p2!.shown).toMatchObject({ price: 15, change: 0.25 });
    expect(p2!.compared).toEqual({ price: null, change: null, revenue: null, passengers: null, assets: null, wacc: null });
  });
});
