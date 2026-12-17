import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Table } from "../src/contracts/table.js";
import { OverviewPage } from "../src/app/components/Overview.js";
import { BIG_STEP, commissionedFY, overviewData, overviewNotes, TOP_PROJECTS, type OverviewPeriod } from "../src/app/overview.js";
import { SCREENS } from "../src/app/story.js";
import { southlakeResults } from "./pages.js";

const results = southlakeResults();
const data = overviewData(results, "Base", "High pax", ["Horizon checks: traffic ends in FY2035"])!;
const num = (v: unknown) => Number(String(v));

describe("Overview tab", () => {
  it("is the first tab and fits the headline figures on one page, each opening its chart (covers UI-OVER-001)", () => {
    const app = readFileSync("src/app/App.tsx", "utf8");
    const nav = app.slice(app.indexOf('<nav className="tabs"'));
    expect(nav).toContain("SCREENS.map");
    expect(SCREENS[0]!.id).toBe("overview");
    const opened: string[] = [];
    const html = renderToStaticMarkup(createElement(OverviewPage, { results, pick: { version: "Base", baseline: "High pax" }, warnings: [], bar: null, go: (t: string) => opened.push(t) }));
    expect(html).toContain("PSE4");
    expect(html).toContain("Prices by charge");
    expect(html).toContain("Points to note");
    expect(html).toContain("Assets commissioned");
    // Every figure is a button that opens a chart.
    expect((html.match(/class="ov-figure"/g) ?? []).length).toBe(3 * data.periods.length);
    expect(renderToStaticMarkup(createElement(OverviewPage, { results: {}, pick: { version: "Base", baseline: null }, warnings: [], bar: null, go: () => {} }))).toContain("has no prices yet");
  });

  it("shows each period's length, average price, WACC, passengers, revenue and assets commissioned (covers UI-OVER-002)", () => {
    const card = renderToStaticMarkup(createElement(OverviewPage, { results, pick: { version: "Base", baseline: null }, warnings: [], bar: null, go: () => {} }));
    expect(card).toContain("Average price per passenger (all passengers), FY2028");
    const p = data.periods[0]!;
    expect([p.name, p.first, p.last, p.years]).toEqual(["PSE4", "FY2028", "FY2032", 5]);
    const avg = results.average_price!.rows.filter((r) => r.Version === "Base");
    expect(p.averageFirst).toBeCloseTo(num(avg.find((r) => r.FY === "FY2028")!["Average price"]), 9);
    expect(p.averageLast).toBeCloseTo(num(avg.find((r) => r.FY === "FY2032")!["Average price"]), 9);
    expect(p.baselineFirst).toBeCloseTo(num(results.average_price!.rows.find((r) => r.Version === "High pax" && r.FY === "FY2028")!["Average price"]), 9);
    const fys = ["FY2028", "FY2029", "FY2030", "FY2031", "FY2032"];
    expect(p.passengers).toBeCloseTo(avg.filter((r) => fys.includes(String(r.FY))).reduce((s, r) => s + num(r.Passengers), 0) / 5, 3);
    expect(p.wacc).toEqual({ low: 0.0742, high: 0.0742 });
    const req = results.building_blocks!.rows.filter((r) => r.Version === "Base" && fys.includes(String(r.FY))).reduce((s, r) => s + num(r["Revenue requirement"]), 0);
    expect(p.required).toBeCloseTo(req, 6);
    // Assets commissioned: additions to capital plan assets in the period's years, the largest three named.
    // Assets commissioned: additions to the asset base in the period's years; projects by their commissioning year.
    const adds = results.asset_totals!.rows.filter((r) => r.Version === "Base" && fys.includes(String(r.FY)));
    expect(p.commissioned).toBeCloseTo(adds.reduce((s, r) => s + num(r.Additions), 0), 6);
    expect(p.commissioned).toBeGreaterThan(0);
    expect(p.projects.length).toBe(TOP_PROJECTS);
    expect(p.projects[0]!.amount).toBeGreaterThanOrEqual(p.projects[1]!.amount);
    const capex = results["input:capex"]!.rows.filter((r) => r.Version === "Base");
    expect(p.projectCount).toBe(new Set(capex.filter((r) => fys.includes(commissionedFY(r, 6))).map((r) => r.Project)).size);
    expect(commissionedFY({ "Commissioning date": "2029-06-30", FY: "FY2027" }, 6)).toBe("FY2029");
    expect(commissionedFY({ "Commissioning date": "2029-07-01", FY: "FY2027" }, 6)).toBe("FY2030");
    expect(commissionedFY({ "Commissioning date": null, FY: "FY2027" }, 6)).toBe("FY2027");
  });

  it("lists every charge's first and last price per period and the step into it (covers UI-OVER-003)", () => {
    const dom = data.charges.find((c) => c.charge === "Domestic jet passenger")!;
    const rows = results.prices!.rows.filter((r) => r.Version === "Base" && r.Charge === "Domestic jet passenger");
    expect(dom.basis).toBe("Passengers");
    expect(dom.periods.PSE4!.first).toBeCloseTo(num(rows.find((r) => r.FY === "FY2028")!.Price), 9);
    expect(dom.periods.PSE4!.last).toBeCloseTo(num(rows.find((r) => r.FY === "FY2032")!.Price), 9);
    expect(dom.periods.PSE4!.step).toBeNull(); // no priced year before PSE4
    // A levy with its own period shows over the pricing period's years.
    const levy = data.charges.find((c) => c.charge === "Baggage development levy")!;
    expect(levy.periods.PSE4!.first).toBe(0);
    expect(levy.periods.PSE4!.last).toBeGreaterThan(0);
    // A step: a two-period model.
    const t: Table = { columns: [], rows: [
      { Version: "V", Period: "P1", FY: "FY2030", Charge: "Pax", Basis: "Passengers", Price: "10" },
      { Version: "V", Period: "P2", FY: "FY2031", Charge: "Pax", Basis: "Passengers", Price: "12" },
      { Version: "V", Period: "P2", FY: "FY2032", Charge: "Pax", Basis: "Passengers", Price: "12.5" },
    ] } as unknown as Table;
    const two = overviewData({ prices: t }, "V", null)!;
    expect(two.periods.map((p) => p.name)).toEqual(["P1", "P2"]);
    expect(two.charges[0]!.periods.P2).toEqual({ first: 12, last: 12.5, step: expect.closeTo(0.2, 9) });
  });

  it("lists points to note, most serious first, or says there are none (covers UI-OVER-004)", () => {
    expect(data.notes[0]!.level).toBe("red");
    expect(data.notes[0]!.text).toMatch(/^PSE4: \d+ ComCom checks? differs?/);
    expect(data.notes.some((n) => n.text === "Horizon checks: traffic ends in FY2035")).toBe(true);
    const period = (o: Partial<OverviewPeriod>): OverviewPeriod => ({ name: "P", first: "FY2030", last: "FY2034", years: 5, averageFirst: 10, averageLast: 10, averageStep: null, baselineFirst: null, wacc: null, passengers: 100, passengerChange: null, required: null, revenue: null, commissioned: 0, projects: [], projectCount: 0, ...o });
    expect(overviewNotes({}, "V", [period({})], [])).toEqual([{ level: "info", text: "No warnings, and no ComCom check differs." }]);
    const notes = overviewNotes({}, "V", [period({ name: "P1" }), period({ name: "P2", first: "FY2035", last: "FY2038", years: 4, averageStep: BIG_STEP + 0.05, passengerChange: -0.03 })], ["w"]);
    expect(notes.map((n) => n.text)).toEqual([
      "w",
      "P2 is 4 years long (FY2035 to FY2038), not 5",
      "The average price per passenger rises 15.0% at the start of P2",
      "Passengers a year in P2 are 3.0% lower than in P1",
    ]);
    expect(overviewNotes({}, "V", [period({ averageStep: 0.09 })], [])[0]!.level).toBe("info");
  });
});

describe("assumed or missing (covers UI-OVER-005)", () => {
  it("lists forecasts carried on, blanks read as zero and optional files not given, each opening where to change it", async () => {
    const { southlakeState } = await import("./southlake.js");
    const { modelNodes } = await import("../src/calc/registry.js");
    const { Engine } = await import("../src/engine/engine.js");
    const { assumedLines, isAssumedWarning } = await import("../src/app/assumed.js");
    const s = southlakeState();
    s.settings = { ...s.settings, lastFY: 2034, pricingPeriods: "PSE4: FY2028-FY2032; PSE5: FY2033-FY2034" };
    s.datasets.parameters = { ...s.datasets.parameters!, rows: s.datasets.parameters!.rows.filter((r) => r.Parameter !== "Cost of debt") };
    const e = new Engine(modelNodes(s.datasets));
    e.run(s);
    const results = Object.fromEntries(e.order.map((n) => [n, e.result(n)]));
    const lines = assumedLines(s.datasets, s.settings, results, "Base");
    const texts = lines.map((l) => l.text);
    expect(texts).toContain("Traffic for Base after FY2032 is held flat (the default)");
    expect(texts.some((t) => /^Other revenue for Base after FY\d{4} grows by Passengers x CPI \(the default\)$/.test(t))).toBe(true);
    expect(texts.some((t) => t.startsWith("Cost of debt is blank for Base from FY") && isAssumedWarning(t))).toBe(true);
    expect(texts).toContain("No disposals file, so no asset leaves the base except by its register's disposal date");
    expect(texts.some((t) => t.startsWith("No other revenue file"))).toBe(false);
    expect(new Set(lines.map((l) => l.opens))).toEqual(new Set(["settings", "data"]));
  }, 120_000);
});
