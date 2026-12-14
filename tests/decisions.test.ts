/**
 * Decision steps (docs/modules/graphing/spec.md GRA-DEC-001 to 003, docs/modules/ui/spec.md UI-STORY-009), on
 * Southlake Regional: Base against "Tilt -2%" (Tilt) and "Board" (WACC).
 */
import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import type { Table } from "../src/contracts/table.js";
import { modelNodes } from "../src/calc/registry.js";
import { Engine } from "../src/engine/engine.js";
import { alternativeRuns, decisionChartData, decisionOptions, DECISION_NODES, DECISIONS, parameterWords, pricedVersions, realAveragePrice, settingWords, WHAT_IF_SETTINGS, withRuns, type DecisionId } from "../src/graphing/decisions.js";
import { mixState } from "../src/calc/versions.js";
import { runMix } from "../src/engine/mix.js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DecisionStep, ownColours } from "../src/app/components/Decision.js";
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

  it("shows every decision on the Pricing tab's What-if page, with its question (covers UI-STORY-009)", () => {
    expect(TOPICS.flatMap((t) => t.steps.filter(isDecision))).toEqual([]);
    const whatIf = TOPICS.flatMap((t) => t.steps.map((s) => ({ t: t.id, s }))).filter((x) => x.s.chart.kind === "view" && x.s.chart.name === "settingWhatIf");
    expect(whatIf.map((x) => x.t)).toEqual(["pricing"]);
    expect(WHAT_IF_SETTINGS.map((d) => DECISIONS[d].question)).toEqual([
      "What if the allowed return (WACC) were different?",
      "What if prices rose faster or slower each year, for the same revenue?",
      "What if the asset charge were spread over the years differently?",
      "What if work in progress earned a return before it is commissioned?",
      "What if the asset base were not revalued each year?",
    ]);
    for (const d of ["wacc", "tilt", "wipReturn"] as const) expect(DECISIONS[d].charts).toEqual(["revenue", "averagePrice", "assetBase"]);
    expect(DECISIONS.priceRise.charts).toEqual(["averagePrice", "averagePriceReal"]);
  });

  it("puts each setting in words and each option in its own colour (covers UI-NAV-006)", () => {
    expect(parameterWords("WACC", "0.0735")).toBe("WACC 7.35%");
    expect(parameterWords("Tilt", "0.02")).toBe("tilt +2.00% a year");
    expect(parameterWords("Tilt: Landing", "-0.01")).toBe("tilt on Landing -1.00% a year");
    expect(parameterWords("WIP return", "1")).toBe("WIP return on");
    expect(parameterWords("Revalue", "0")).toBe("not revalued");
    expect(parameterWords("Asset profile: Tilted", "1")).toBe("Tilted profile");
    const params = results["input:parameters"];
    expect(settingWords(params, "Base", "wipReturn")).toBe("WIP return off (default)");
    expect(settingWords(params, "Base", "revaluation")).toBe("revalued by CPI (default)");
    expect(settingWords(params, "Base", "priceRise")).toBe("no tilt (default)");
    expect(settingWords(params, "Base", "tilt")).toBe("Straight profile (default)");
    expect(settingWords(params, "Tilt -2%", "priceRise")).toBe("tilt -2.00% a year");
    expect(settingWords(params, "Board", "wacc")).toBe("WACC 7.15%");
    const only = [{ version: "Base", setting: "none set" }];
    expect(alternativeRuns("wacc", params, only).map((a) => a.label)).toEqual(["WACC 6.42%", "WACC 8.42%"]);
    const data = decisionChartData("averagePrice", results, ["Base", "Board"])!;
    const own = ownColours(data);
    expect(own.versions ?? null).toBeNull();
    expect(own.series.every((s) => s.version === undefined && s.group === undefined)).toBe(true);
    expect(own.series.map((s) => s.name).sort()).toEqual(data.series.map((s) => s.name).sort());
  });

  it("re-prices a version with only one switch changed (covers CALC-SWITCH-001)", () => {
    const fresh = () => new Engine(modelNodes(state.datasets));
    const params = (run: { results: Record<string, Table> }) =>
      run.results["input:parameters"]!.rows.map((r) => `${String(r.Parameter)}|${String(r.FY)}|${new Decimal(String(r.Value)).toString()}`).sort();
    const plain = runMix(fresh(), state, { base: "Base" }, mixState);
    // WACC from Board, everything else Base's own.
    const fromBoard = runMix(fresh(), state, { base: "Base", label: "Base with Board WACC", switch: { names: ["WACC"], from: "Board" } }, mixState);
    expect(fromBoard.label).toBe("Base with Board WACC");
    const boardWacc = results["input:parameters"]!.rows.find((r) => r.Version === "Board" && r.Parameter === "WACC")!.Value;
    expect(params(fromBoard)).toEqual(params(plain).map((p) => (p.startsWith("WACC|") ? `WACC|All years|${new Decimal(String(boardWacc)).toString()}` : p)).sort());
    // A value set on its own: Base with Tilt -0.02 prices exactly as "Tilt -2%", which is Base with that tilt.
    const tilted = runMix(fresh(), state, { base: "Base", switch: { names: ["Tilt"], values: { Tilt: "-0.02" } } }, mixState);
    expect(tilted.label).toBe("Base + Tilt -0.02");
    expect(tilted.errors).toEqual({});
    const prices = (t: Table, v: string) => t.rows.filter((r) => r.Version === v).map((r) => `${String(r.FY)} ${new Decimal(String(r["Average price"])).toString()}`);
    expect(prices(tilted.results.average_price!, "Base + Tilt -0.02")).toEqual(prices(averagePrice, "Tilt -2%"));
    // Rows of the switch, dated or named "<name>: ...", are taken out first.
    const cleared = runMix(fresh(), state, { base: "Tilt -2%", label: "No tilt", switch: { names: ["Tilt"] } }, mixState);
    expect(params(cleared).some((p) => p.startsWith("Tilt"))).toBe(false);
    expect(prices(cleared.results.average_price!, "No tilt")).toEqual(prices(averagePrice, "Base"));
    expect(() => runMix(fresh(), state, { base: "Base", switch: { names: ["WACC"], from: "Nope" } }, mixState)).toThrow(/Unknown version "Nope"/);
  });

  it("tries the alternative with only the switch changed (covers GRA-DEC-004)", () => {
    const params = results["input:parameters"];
    // Another version sets the switch: take that version's setting alone.
    const wacc = alternativeRuns("wacc", params, decisionOptions(params, priced, pick, DECISIONS.wacc.switches));
    expect(wacc.map((a) => a.mix.switch)).toEqual([{ names: ["WACC"], from: "Board" }]);
    expect(wacc[0]!.label).toBe("WACC 7.15%");
    // No other version sets it: the decision's own alternatives.
    const only = [{ version: "Base", setting: "none set" }];
    expect(alternativeRuns("wipReturn", params, only).map((a) => a.mix.switch!.values)).toEqual([{ "WIP return": "1" }]);
    expect(alternativeRuns("revaluation", params, only).map((a) => a.mix.switch!.values)).toEqual([{ Revalue: "0" }]);
    expect(alternativeRuns("wacc", params, only).map((a) => a.mix.switch!.values)).toEqual([{ WACC: "0.0642" }, { WACC: "0.0842" }]);
    expect(alternativeRuns("priceRise", params, only).map((a) => a.mix.switch!.values)).toEqual([{ Tilt: "-0.02" }, { Tilt: "0.02" }]);
    expect(alternativeRuns("priceRise", params, [{ version: "Tilt -2%", setting: "Tilt -0.02" }]).map((a) => a.mix.switch!.values)).toEqual([{}]);
    expect(alternativeRuns("tilt", params, only).map((a) => a.setting)).toEqual([
      "Asset profile: Tilted 1, Asset profile growth 0.02",
      "Asset profile: Level 1",
      "Asset profile: Indexed 1, Asset profile index: CPI 1",
    ]);
    expect(alternativeRuns("wacc", params, [])).toEqual([]);
    // Each run adds one line to the decision charts.
    const alt = alternativeRuns("priceRise", params, only)[0]!;
    const run = runMix(new Engine(modelNodes(state.datasets)), state, alt.mix, mixState);
    const shown = withRuns(results, [{ results: Object.fromEntries(DECISION_NODES.map((n) => [n, run.results[n]!])) }]);
    const chart = decisionChartData("averagePrice", shown, ["Base", alt.label])!;
    expect(chart.series.map((s) => s.name).sort()).toEqual(["Base", alt.label].sort());
    expect(decisionChartData("averagePriceReal", shown, ["Base", alt.label])!.series).toHaveLength(2);
  });

  it("offers Try the alternative on a decision step (covers UI-DEC-ALT-001)", () => {
    const html = renderToStaticMarkup(createElement(DecisionStep, { id: "wipReturn", results, pick, runMixes: async () => ({ channel: "decision", runs: [] }) as never }));
    expect(html).toContain("<button>Try the alternative</button>");
    // Not drawn yet: the runs start only when asked for.
    expect(html).not.toContain("not saved");
    expect(renderToStaticMarkup(createElement(DecisionStep, { id: "wipReturn", results, pick }))).not.toContain("<button>Try the alternative</button>");
  });
});
