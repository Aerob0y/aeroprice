import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WindowReportPage } from "../src/app/components/WindowReport.js";
import { screenOfPage } from "../src/app/story.js";
import { reportYears, windowReport, windowSheet, WINDOW_PROJECTS } from "../src/app/windowReport.js";
import { southlakeResults } from "./pages.js";

const results = southlakeResults();
const num = (v: unknown) => Number(String(v));

describe("Any years report", () => {
  it("shows what is commissioned and the prices for any window of years, both pricings side by side (covers UI-WIN-001)", () => {
    const years = reportYears(results);
    expect(years.length).toBeGreaterThan(3);
    const [first, last] = [years[1]!, years[3]!];
    const r = windowReport(results, "Base", "High pax", first, last);
    expect(r.years).toEqual(years.slice(1, 4));
    expect(r.runs.map((x) => x.version)).toEqual(["Base", "High pax"]);
    const base = r.runs[0]!;
    // Commissioned = the roll-forward's additions over the window.
    const additions = results.asset_totals!.rows.filter((x) => x.Version === "Base" && r.years.includes(String(x.FY))).reduce((s, x) => s + num(x.Additions), 0);
    expect(base.commissioned).toBeCloseTo(additions, 6);
    expect(base.projects.length).toBeLessThanOrEqual(WINDOW_PROJECTS);
    for (let i = 1; i < base.byGroup.length; i++) expect(base.byGroup[i - 1]!.amount).toBeGreaterThanOrEqual(base.byGroup[i]!.amount);
    // Prices match the yearly results.
    for (const fy of r.years) {
      const avg = results.average_price!.rows.find((x) => x.Version === "Base" && x.FY === fy)!;
      expect(base.average[fy]).toBeCloseTo(num(avg["Average price"]), 9);
      for (const c of base.charges) {
        const p = results.prices!.rows.find((x) => x.Version === "Base" && x.FY === fy && x.Charge === c.charge)!;
        expect(c.prices[fy]).toBeCloseTo(num(p.Price), 9);
      }
    }
    const revenue = results.prices!.rows.filter((x) => x.Version === "Base" && r.years.includes(String(x.FY))).reduce((s, x) => s + num(x.Revenue), 0);
    expect(base.revenue).toBeCloseTo(revenue, 6);
    // Excel rows carry the same figures, runs side by side.
    const sheet = windowSheet(r);
    expect(sheet[0]).toEqual([`Years ${first} to ${last}`, "Base", "High pax"]);
    expect(sheet[1]![1]).toBe(base.commissioned);
    expect(sheet.some((row) => row[0] === "Prices: High pax")).toBe(true);
    // The page draws with its pickers and the Excel button, under Results.
    const html = renderToStaticMarkup(createElement(WindowReportPage, { results, pick: { version: "Base", baseline: "High pax" }, bar: null, yearEndMonth: 6 }));
    expect(html).toContain("Download Excel");
    expect(html).toContain("Assets commissioned");
    expect(screenOfPage("window")?.id).toBe("results");
  });
});
