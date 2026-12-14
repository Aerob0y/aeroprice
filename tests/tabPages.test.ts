/**
 * Opex, Asset base, Revenue and Prices on the chart page (docs/modules/ui/spec.md UI-PAGE-001 to 004), on Southlake.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { aggregate } from "../src/graphing/aggregate.js";
import { chartForStep, compareSpec, hasPage, labStartSpec, mainSpec, pageCharts, type SpecChart } from "../src/app/chartPage.js";
import { defaultSpec } from "../src/app/components/Explorer.js";
import { renderPage, southlakeResults } from "./pages.js";

const results = southlakeResults();
const pick = { version: "Base", baseline: "High pax" };
const names = (id: Parameters<typeof pageCharts>[0]) => pageCharts(id, results).map((c) => `${c.group}: ${c.name}`);

/** A spec chart's middle and Difference data, to check compare works. */
function compared(c: SpecChart) {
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
    expect(html).toContain("<strong>Opex</strong>");
    expect(html).toContain('aria-current="true">Total Opex</button>');
    expect(readFileSync("src/app/chartPage.ts", "utf8")).toMatch(/opex: \{ generate: \[\{ node: "input:opex" \}, \{ node: "opex_forecast" \}\] \}/);
  });
});
