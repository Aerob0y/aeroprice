/**
 * Opex, Asset base, Revenue and Prices on the chart page (docs/modules/ui/spec.md UI-PAGE-001 to 004), on Southlake.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { aggregate } from "../src/graphing/aggregate.js";
import { chartForStep, compareSpec, hasPage, labStartSpec, mainSpec, pageCharts, type SpecChart } from "../src/app/chartPage.js";
import { defaultSpec } from "../src/app/components/Explorer.js";
import { renderPage, southlakeResults } from "./pages.js";
import { placeOf } from "../src/app/next.js";
import { storyTab, topic, TOPICS } from "../src/app/story.js";

const results = southlakeResults();
const names = (id: Parameters<typeof pageCharts>[0]) => pageCharts(id, results).map((c) => `${c.group}: ${c.name}`);

/** A spec chart's middle and Difference data, to check compare works. */
function compared(c: SpecChart, pick = { version: "Base", baseline: "High pax" }) {
  const t = results[c.node]!;
  const start = labStartSpec(c, defaultSpec(t, c.node, c.name), t.columns.filter((x) => x.role === "fact").map((x) => x.name));
  const main = aggregate(t, mainSpec(start, c, pick.version, true), { yearEndMonth: 6 });
  const fore = aggregate(t, compareSpec(start, c, pick, "forecast", true)!, { yearEndMonth: 6 });
  const diff = aggregate(t, compareSpec(start, c, pick, "difference", true)!, { yearEndMonth: 6 });
  return { main, fore, diff };
}

describe("Opex on the chart page", () => {
  it("lists the pricing-chain steps, then opex and the opex forecast by their dimensions, with Forecast and Difference (covers UI-PAGE-001)", () => {
    expect(hasPage("opex")).toBe(true);
    const list = names("opex");
    expect(list.slice(0, 4)).toEqual(["Selected charts: Total Opex", "Selected charts: Opex Allocations", "Selected charts: Opex Per Unit", "Selected charts: Opex Versions"]);
    expect(list).toContain("Opex: Amount: Amount by Division (Opex)");
    expect(list).toContain("Opex forecast: Amount: Amount by Division (Opex forecast)");
    // Cost structure drills inside the chart; Pool is an attribute and never a split.
    const div = pageCharts("opex", results).find((c) => c.id === "opex_forecast|Amount|Division") as SpecChart;
    expect(div.start.kind === "generated" && div.start.spec.drill).toEqual({ hierarchy: "Cost structure", path: [] });
    expect(list.some((n) => /by (Pool|Department|Cost centre)/.test(n))).toBe(false);
    const { main, fore, diff } = compared(div);
    expect(main.series.length).toBeGreaterThan(0);
    expect(fore.series.length).toBeGreaterThan(0);
    expect(diff.difference).toEqual({ version: "Base", baseline: "High pax" });
    // Story steps and Key charts open their step's chart.
    expect(chartForStep("opex", 2, pageCharts("opex", results))).toBe("view:opexShare");
    const html = renderPage("opex", 1, results);
    expect(html).toContain('aria-current="true">Total Opex</button>');
    expect(readFileSync("src/app/chartPage.ts", "utf8")).toMatch(/opex: \{ generate: \[\{ node: "input:opex" \}, \{ node: "opex_forecast" \}\] \}/);
  });
});

describe("Asset base on the chart page", () => {
  it("lists its steps, the roll-forward by asset class and the register by class, with compare (covers UI-PAGE-002)", () => {
    expect(hasPage("assets")).toBe(true);
    const list = names("assets");
    expect(list.slice(0, 7)).toEqual([
      "Selected charts: By class", "Selected charts: Roll-forward", "Selected charts: Asset base, existing and new",
      "Selected charts: Opening value by class", "Selected charts: Depreciation by class", "Selected charts: Revaluation by class", "Selected charts: Closing value by class",
    ]);
    // The register: Cost and opening book value by class group (Southlake's register is small enough to split by
    // asset too); remaining lives are never added up.
    expect(list.slice(7)).toEqual(expect.arrayContaining(["Cost: Cost by Class group", "Opening book value: Opening book value by Class group"]));
    expect(list.some((n) => n.startsWith("Remaining life"))).toBe(false);
    const closing = pageCharts("assets", results).find((c) => c.id === "roll:Closing") as SpecChart;
    const { main, diff } = compared(closing);
    expect(main.seriesColumn).toBe("Class group");
    expect(diff.difference).toEqual({ version: "Base", baseline: "High pax" });
    // Drill inside the chart: a class group opens its asset classes.
    const t = results.asset_roll!;
    const top = main.series[0]!.name;
    const down = aggregate(t, { ...mainSpec(labStartSpec(closing, defaultSpec(t, "asset_roll", closing.name), ["Closing"]), closing, "Base", true), drill: { hierarchy: "Asset classes", path: [top] } }, { yearEndMonth: 6 });
    expect(down.seriesColumn).toBe("Asset class");
    expect(renderPage("assets", 2, results)).toContain('aria-current="true">Roll-forward</button>');
    // The roll-forward is built only when shown: the page asks for it.
    expect(readFileSync("src/app/components/ChartPage.tsx", "utf8")).toContain("useDemand(chart?.node)");
  });
});

describe("Revenue on the chart page", () => {
  it("lists its steps, the revenue requirement by end point, the CPI index and other revenue, with Difference on building blocks (covers UI-PAGE-003)", () => {
    expect(hasPage("revenue")).toBe(true);
    const list = names("revenue");
    expect(list.slice(0, 9)).toEqual([
      "Selected charts: Revenue needed", "Selected charts: Assumptions", "Selected charts: How it's built", "Selected charts: Worked example",
      "Selected charts: Revenue billed", "Selected charts: Cash figures", "Selected charts: Opex, existing, new", "Selected charts: One year by charge", "Selected charts: Revenue requirement by end point",
    ]);
    expect(list).toContain("Amount: Amount by Group");
    const rr = pageCharts("revenue", results).find((c) => c.id === "bb:Revenue requirement") as SpecChart;
    const { main, diff } = compared(rr, { version: "Board", baseline: "Base" });
    expect(main.seriesColumn).toBe("End point");
    expect(diff.difference).toEqual({ version: "Board", baseline: "Base" });
    expect(diff.series.some((s) => s.values.some((v) => v !== null && Number(v) !== 0))).toBe(true);
    expect(renderPage("revenue", 1, results)).toContain('aria-current="true">Revenue needed</button>');
  });
});

describe("Prices on the chart page", () => {
  it("lists its steps, the checks as tables and revenue by charge, with compare on the price path and build-up (covers UI-PAGE-004)", () => {
    expect(hasPage("prices")).toBe(true);
    const page = pageCharts("prices", results);
    const list = names("prices");
    expect(list.slice(0, 14)).toEqual([
      "Selected charts: Each charge", "Selected charts: Per passenger", "Selected charts: What's in it", "Selected charts: Smoothing",
      "Selected charts: Checks", "Selected charts: Disclosure", "Selected charts: By category",
      "Selected charts: What each airline pays", "Selected charts: Each airline by pricing period", "Selected charts: Each airline by charge",
      "Tables and checks: Airlines by pricing period", "Tables and checks: How the price is solved", "Tables and checks: Horizon checks", "Tables and checks: Return confirmation",
    ]);
    expect(list.slice(14)).toEqual(["Revenue: Revenue by Charge", "Revenue: Revenue by Version"]);
    // The price build-up and the price path are the page's own charts, so Forecast and Difference work.
    for (const id of ["preset:priceBuildUp", "preset:priceSmoothing"]) {
      const c = page.find((x) => x.id === id) as SpecChart;
      expect(c.kind).toBe("spec");
      const { main, fore, diff } = compared(c, { version: "Board", baseline: "Base" });
      expect(main.series.length).toBeGreaterThan(0);
      expect(fore.series.length).toBeGreaterThan(0);
      expect(diff.difference).toEqual({ version: "Board", baseline: "Base" });
    }
    // Tables show the chosen version's rows in the middle and the compared-with version's under Forecast.
    const html = renderPage("prices", 1, results, { version: "Board", baseline: "Base" });
    // Prices opens on By category, the price each category of passenger pays (UI-LAB-007).
    expect(html).toContain('aria-current="true">By category</button>');
    expect(page.filter((c) => c.kind === "table").every((c) => c.group === "Tables and checks")).toBe(true);
    expect(chartForStep("prices", 3, page)).toBe("preset:priceBuildUp");
    const src = readFileSync("src/app/components/ChartPage.tsx", "utf8");
    expect(src).toContain("<ResultTable table={ctx.results[tableItem.node]} version={ctx.pick.baseline} />");
    expect(src).toContain("A table of checks has no difference");
  });
});

describe("Airlines on the Prices page", () => {
  it("charts what each airline pays by year, period and charge, and tables it by period with Forecast and Difference (covers UI-AIR-001)", () => {
    const page = pageCharts("prices", results);
    const pick = { version: "Board", baseline: "Base" };
    const byYear = compared(page.find((c) => c.id === "air:paid") as SpecChart, pick);
    expect(byYear.main.categories.every((c) => /^FY\d{4}$/.test(c))).toBe(true);
    expect(byYear.main.series.length).toBeGreaterThan(1);
    expect(byYear.diff.difference).toEqual(pick);
    const byPeriod = compared(page.find((c) => c.id === "air:period") as SpecChart, pick);
    expect(byPeriod.main.categories.length).toBeGreaterThan(0);
    expect(byPeriod.main.categories.every((c) => /^PSE/.test(c) || !/^FY/.test(c))).toBe(true);
    const byCharge = compared(page.find((c) => c.id === "air:charge") as SpecChart, pick);
    expect(new Set(byCharge.main.categories)).toEqual(new Set(results.airline_charges!.rows.filter((r) => r.Version === "Board").map((r) => String(r.Airline))));
    expect(new Set(byCharge.main.series.map((s) => s.name))).toEqual(new Set(results.airline_charges!.rows.filter((r) => r.Version === "Board").map((r) => String(r.Charge))));
    const t = page.find((c) => c.id === "table:airlinePeriods");
    expect(t).toMatchObject({ kind: "table", node: "airline_charges", view: "airlinePeriods" });
    expect(renderPage("prices", 1, results, pick, [], { openOn: "table:airlinePeriods" })).toContain("Airlines by pricing period");
    const src = readFileSync("src/app/components/ChartPage.tsx", "utf8");
    expect(src).toContain('version={mode === "difference" ? ctx.pick.version : ctx.pick.baseline} baseline={mode === "difference" ? ctx.pick.baseline : null}');
  });
});

describe("tab pages", () => {
  it("every story tab opens on the chart page (covers UI-PAGE-001, UI-PAGE-004)", () => {
    expect(TOPICS.map((t) => t.id).filter((id) => !hasPage(id))).toEqual([]);
  });
});

describe("Capex on the chart page", () => {
  it("lists its steps, then the capital plan by plan and by asset class with drill-down and compare (covers UI-PAGE-005)", () => {
    expect(hasPage("capex")).toBe(true);
    const list = names("capex");
    expect(list.slice(0, 9)).toEqual(["Investment", "Big projects", "Against traffic", "Since last plan", "Change table", "Year by year", "Cashflow by project", "Commissioned by project", "Commissioned capex by pool"].map((n) => `Selected charts: ${n}`));
    expect(list.slice(9)).toEqual(["Amount: Amount by Plan", "Amount: Amount by Class group", "Amount: Amount by Version"]);
    const plan = pageCharts("capex", results).find((c) => c.id === "Amount|Plan") as SpecChart;
    expect(plan.start.kind === "generated" && plan.start.spec.drill).toEqual({ hierarchy: "Capital plan", path: [] });
    const { diff } = compared(plan, { version: "Board", baseline: "Base" });
    expect(diff.difference).toEqual({ version: "Board", baseline: "Base" });
    const own = pageCharts("capex", results).filter((c) => c.kind === "step" && c.ownCompare).map((c) => c.name);
    expect(own).toEqual(["Since last plan", "Change table"]);
    expect(renderPage("capex", 1, results)).toContain('aria-current="true">Investment</button>');
  });
});

describe("Allocation on the chart page", () => {
  it("splits into Opex allocation and Capex allocation, each with its own steps and charts (covers UI-PAGE-006)", () => {
    expect(hasPage("allocation") && hasPage("capexAllocation")).toBe(true);
    expect(topic("allocation").name).toBe("Opex allocation");
    expect(topic("capexAllocation").name).toBe("Capex allocation");
    expect(placeOf(storyTab("capexAllocation", 1))!.place.id).toBe("assets");
    const list = names("allocation");
    expect(list).toEqual(["Aeronautical share", "Pool split", "Share by pool", "Priced share", "Pool size", "By charge", "Change table", "Opex by end point"].map((n) => `Selected charts: ${n}`));
    const capex = names("capexAllocation");
    expect(capex).toEqual(["Aeronautical share", "The airport", "Pool split", "Share by pool", "Pool size", "By charge", "Capex by end point", "Asset base by end point", "Depreciation by end point"].map((n) => `Selected charts: ${n}`));
    expect(topic("allocation").steps.find((s) => s.short === "Pool size")!.chart).toMatchObject({ name: "poolCarries" });
    expect(topic("capexAllocation").steps.find((s) => s.short === "Pool size")!.chart).toMatchObject({ name: "poolCarriesAssets" });
    const closing = pageCharts("capexAllocation", results).find((c) => c.id === "alloc:closing") as SpecChart;
    expect(compared(closing, { version: "Board", baseline: "Base" }).main.seriesColumn).toBe("End point");
    const opex = pageCharts("allocation", results).find((c) => c.id === "alloc:opex") as SpecChart;
    const { main, diff } = compared(opex, { version: "Board", baseline: "Base" });
    expect(main.seriesColumn).toBe("End point");
    expect(diff.difference).toEqual({ version: "Board", baseline: "Base" });
    expect(renderPage("allocation", 2, results)).toContain('aria-current="true">Pool split</button>');
  });
});
