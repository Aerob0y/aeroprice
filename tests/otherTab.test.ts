/**
 * Any page's chart beside the open one (docs/modules/ui/spec.md UI-NEXT-015).
 */
import { describe, expect, it } from "vitest";
import type { ChartData } from "../src/contracts/chart.js";
import { alignYears, type OtherTab } from "../src/app/chartPage.js";
import { renderPage, southlakeResults } from "./pages.js";

const results = southlakeResults();

const page = (otherTab: OtherTab | null) => renderPage("traffic", 1, results, { version: "Base", baseline: null }, [], { otherTab, setOtherTab: () => {}, next: { input: true, second: "other", setSecond: () => {}, effect: () => null, bar: null } });

describe("any page's chart as the second one (covers UI-NEXT-015)", () => {
  it("draws the chart chosen, for the scenario shown or the one it is held on", () => {
    expect(page({ topic: "opex", chartId: null, version: null })).toContain('<option value="opex|view:opexByDivision" selected="">Total Opex</option>');
    const held = page({ topic: "traffic", chartId: "Movements|Market", version: "High pax" });
    expect(held).toContain('<option value="traffic|Movements|Market" selected="">');
    expect(held).toMatch(/aria-pressed="true"[^>]*><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 11h14v9H5z/);
    expect(held).toContain("High pax");
    expect(page(null)).toContain('<option value="revenue|view:requiredRevenue" selected="">');
  });

  it("puts the same year in the same place on both charts", () => {
    const d = (cats: string[], vals: string[]): ChartData => ({ categories: cats, series: [{ name: "s", values: vals }], seriesColumn: null });
    const [a, b] = alignYears(d(["FY2026", "FY2027"], ["1", "2"]), d(["FY2027", "FY2028"], ["3", "4"]));
    expect(a.categories).toEqual(["FY2026", "FY2027", "FY2028"]);
    expect(a.series[0]!.values).toEqual(["1", "2", null]);
    expect(b.series[0]!.values).toEqual([null, "3", "4"]);
    const other = d(["Domestic", "International"], ["1", "2"]);
    expect(alignYears(other, b)).toEqual([other, b]);
  });
});
