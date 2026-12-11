/**
 * Decision steps (docs/modules/graphing/spec.md GRA-DEC-001 to 003, docs/modules/ui/spec.md UI-STORY-006), on
 * Southlake Regional: Base against "Tilt -2%" (Tilt) and "Board" (WACC).
 */
import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import type { Table } from "../src/contracts/table.js";
import { modelNodes } from "../src/calc/registry.js";
import { Engine } from "../src/engine/engine.js";
import { decisionChartData, decisionOptions, DECISIONS, pricedVersions, realAveragePrice, type DecisionId } from "../src/graphing/decisions.js";
import { pricedEndPoints } from "../src/graphing/views.js";
import { isDecision, TOPICS } from "../src/app/story.js";
import { southlakeState } from "./southlake.js";

const state = southlakeState();
const engine = new Engine(modelNodes(state.datasets));
const report = engine.run(state);
const names = ["input:parameters", "average_price", "cpi_index", "building_blocks", "prices"];
const results: Record<string, Table> = Object.fromEntries(names.map((n) => [n, engine.result(n)]));
const averagePrice = results.average_price!;
const cpiIndex = results.cpi_index!;
const buildingBlocks = results.building_blocks!;
const priced = pricedVersions(averagePrice);
const pick = { version: "Base", baseline: "Board" };

describe("decision steps", () => {
  it("draws the chosen version and one version per other setting of the switch (covers GRA-DEC-001)", () => {
    expect(report.errors).toEqual({});
    const params = results["input:parameters"];
    expect(decisionOptions(params, priced, pick, DECISIONS.priceRise.switches)).toEqual([
      { version: "Base", setting: "none set" },
      { version: "Tilt -2%", setting: "Tilt -0.02" },
    ]);
    // Board and Washup share Board's WACC: the compared-with version stands for that setting.
    const wacc = decisionOptions(params, priced, pick, DECISIONS.wacc.switches);
    expect(wacc.map((o) => o.version)).toEqual(["Base", "Board"]);
    expect(wacc[0]!.setting).toMatch(/^WACC 0\.0742/);
    expect(wacc[1]!.setting).not.toBe(wacc[0]!.setting);
    // Without the baseline, the first other version in natural order with that setting is taken.
    expect(decisionOptions(params, priced, { version: "Base", baseline: null }, DECISIONS.wacc.switches).map((o) => o.version)).toEqual(["Base", "Board"]);
    // No version differs in revaluation: only the chosen one.
    expect(decisionOptions(params, priced, pick, DECISIONS.revaluation.switches)).toEqual([{ version: "Base", setting: "none set" }]);
    // A prefix matches "<name>: x" but not another word that starts the same.
    const t: Table = {
      name: "p",
      columns: [],
      rows: [
        { Version: "A", FY: "All years", Parameter: "Tilt: Landing", Value: "0.01" },
        { Version: "B", FY: "All years", Parameter: "Tilting", Value: "1" },
      ],
    };
    expect(decisionOptions(t, ["A", "B"], { version: "A", baseline: null }, ["Tilt"])).toEqual([
      { version: "A", setting: "Tilt: Landing 0.01" },
      { version: "B", setting: "none set" },
    ]);
    expect(decisionOptions(t, ["B"], { version: "A", baseline: null }, ["Tilt"])).toEqual([]);
  });

  it("puts the average price in first-year dollars by the CPI index (covers GRA-DEC-002)", () => {
    const real = realAveragePrice(averagePrice, cpiIndex);
    const idx = cpiIndex.rows.find((r) => r.Version === "Base" && r.FY === "FY2030")!;
    const row = real.rows.find((r) => r.Version === "Base" && r.FY === "FY2030")!;
    expect(row["Average price (real)"]).toBe(new Decimal(String(row["Average price"])).div(String(idx["CPI index"])).toString());
    const blank = realAveragePrice(averagePrice, { ...cpiIndex, rows: [] });
    expect(blank.rows.every((r) => r["Average price (real)"] === null)).toBe(true);
  });

  it("draws one line per option, summed over priced end points (covers GRA-DEC-003)", () => {
    const versions = ["Base", "Board"];
    const ap = decisionChartData("averagePrice", results, versions)!;
    expect(ap.series.map((s) => s.name).sort()).toEqual(versions);
    const rev = decisionChartData("revenue", results, versions)!;
    const ends = pricedEndPoints(results.prices);
    expect(ends.length).toBeGreaterThan(0);
    const fy = rev.categories[rev.categories.length - 1]!;
    const want = buildingBlocks.rows
      .filter((r) => r.Version === "Base" && r.FY === fy && ends.includes(String(r["End point"])))
      .reduce((a, r) => a.plus(String(r["Revenue requirement"])), new Decimal(0));
    const base = rev.series.find((s) => s.name === "Base")!;
    expect(new Decimal(base.values[rev.categories.indexOf(fy)]!).toString()).toBe(want.toString());
    expect(decisionChartData("assetBase", results, versions)!.series).toHaveLength(2);
    expect(decisionChartData("averagePriceReal", results, versions)!.series).toHaveLength(2);
  });

  it("badges decision steps at the end of Capex, Asset base, Revenue and Prices (covers UI-STORY-006)", () => {
    const found: Record<string, DecisionId[]> = {};
    for (const t of TOPICS) {
      const ds = t.steps.filter(isDecision).map((s) => (s.chart.kind === "decision" ? s.chart.decision : ("" as DecisionId)));
      if (ds.length) found[t.id] = ds;
      // Decision steps come last in their tab.
      const first = t.steps.findIndex(isDecision);
      if (first >= 0) expect(t.steps.slice(first).every(isDecision)).toBe(true);
    }
    expect(found).toEqual({ capex: ["wipReturn"], assets: ["revaluation"], revenue: ["wacc"], prices: ["priceRise", "tilt"] });
    expect(TOPICS.find((t) => t.id === "prices")!.steps.find((s) => s.short === "Price rises")!.question).toBe("How much should prices rise each year?");
  });
});
