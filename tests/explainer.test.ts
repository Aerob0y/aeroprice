/** The worked example (UI-EXPLAIN-001 to 003): every step a whole engine run, each adding one idea. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { applyPricings } from "../src/calc/pricings.js";
import { applyProjects, withProjectTables } from "../src/calc/projects.js";
import { modelNodes } from "../src/calc/registry.js";
import { withVersionPeriods } from "../src/calc/versions.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { EXPLAINER_STEPS, explainerPanels, explainerYears, runExplainer } from "../src/app/explainer.js";
import { ExplainerView } from "../src/app/components/Explainer.js";
import { PLACES } from "../src/app/next.js";
import { topic } from "../src/app/story.js";
import { airportState } from "./airports.js";

const runs = EXPLAINER_STEPS.map((_, i) => runExplainer(i + 1));
const years = runs.map((r) => explainerYears(r));
const at = (step: number, fy: string) => years[step - 1]!.find((y) => y.fy === fy)!;
const num = (v: string) => Number(v);

describe("the worked example", () => {
  it("adds one idea a step, every step a whole engine run (covers UI-EXPLAIN-001)", () => {
    expect(EXPLAINER_STEPS.map((s) => s.name)).toEqual(["Return", "Depreciation", "Asset life", "Opex and tax", "Sustaining capex", "Pricing periods", "Timing", "Revaluation", "Disposal", "Tilted pricing", "Carried balance"]);
    for (const y of years) expect(y.map((x) => x.fy)).toEqual(Array.from({ length: 10 }, (_, i) => `FY${2027 + i}`));
    // 1: 7% of $120m from a million passengers.
    expect([num(at(1, "FY2027").ret), num(at(1, "FY2027").price)]).toEqual([8400, 8.4]);
    // 2 and 3: straight-line depreciation over 50 then 25 years for the runway, 20 for the terminal.
    expect([num(at(2, "FY2027").depreciation), num(at(3, "FY2027").depreciation)]).toEqual([3000, 5000]);
    // 4: opex passed through and tax added.
    expect(num(at(4, "FY2027").opex)).toBe(3000);
    expect(num(at(4, "FY2027").tax)).toBeGreaterThan(0);
    // 5: sustaining capex grows the asset base above step 4's.
    expect(num(at(5, "FY2030").opening)).toBeGreaterThan(num(at(4, "FY2030").opening));
    // 6: one price for each five-year period.
    expect(new Set(years[5]!.slice(0, 5).map((y) => y.price)).size).toBe(1);
    expect(at(6, "FY2031").price).not.toBe(at(5, "FY2031").price);
    // 7: the Commission's timing moves the price.
    expect(at(7, "FY2027").price).not.toBe(at(6, "FY2027").price);
    // 8: revaluation is income: below zero in the blocks.
    expect(num(at(8, "FY2027").revaluation)).toBeLessThan(0);
    // 9: the terminal leaves the base after FY2031.
    expect(num(at(9, "FY2032").opening)).toBeLessThan(num(at(8, "FY2032").opening));
    // 10: a 2% tilt within each period.
    expect(num(at(10, "FY2028").price) / num(at(10, "FY2027").price)).toBeCloseTo(1.02, 10);
    // 11: $5m carried back to airlines in the first year.
    expect(num(at(11, "FY2027").price)).toBeLessThan(num(at(10, "FY2027").price));
    const panels = explainerPanels(years[10]!);
    expect(panels.map((p) => p.title)).toEqual(["Asset values", "Revenue needed", "Price per passenger", "Passengers"]);
    const html = renderToStaticMarkup(createElement(ExplainerView, { results: {}, pick: { version: "x", baseline: null }, options: { step: 3 } }));
    expect(html).toContain('data-pack-picture="explainer"');
    expect(html).toContain("Worked example, step 3: Asset life");
  });

  it("tables the engine's own figures (covers UI-EXPLAIN-002)", () => {
    runs.forEach((r, i) => {
      for (const y of years[i]!) {
        const b = r.building_blocks!.rows.find((x) => x.FY === y.fy)!;
        const p = r.prices!.rows.find((x) => x.FY === y.fy)!;
        expect(num(y.needed)).toBeCloseTo(Number(b["Revenue requirement"]), 9);
        expect(num(y.ret)).toBeCloseTo(Number(b["Return on capital"]), 9);
        expect(y.price).toBe(String(p.Price));
        expect(num(y.revenue)).toBeCloseTo(Number(p.Revenue), 9);
        // The blocks add to the revenue needed.
        expect(num(y.ret) + num(y.depreciation) + num(y.revaluation) + num(y.opex) + num(y.tax)).toBeCloseTo(num(y.needed), 6);
      }
    });
    // An airport with several charges takes the average price per passenger.
    const model = withVersionPeriods(withProjectTables(applyProjects(applyPricings(airportState("ridgeway")))));
    const engine = new Engine(modelNodes(model.datasets));
    engine.run(model);
    const results: Record<string, Table> = Object.fromEntries(engine.order.filter((id) => engine.has(id)).map((id) => [id, engine.result(id)]));
    const ys = explainerYears(results, "Major redevelopment");
    const avg = results.average_price!.rows.find((r) => r.Version === "Major redevelopment" && r.FY === ys[0]!.fy)!;
    expect(ys[0]!.price).toBe(String(avg["Average price"]));
  });

  it("is a Results page and a Revenue step that keeps its step (covers UI-EXPLAIN-003)", () => {
    const items = PLACES.find((p) => p.id === "results")!.items;
    const flow = items.findIndex((i) => i.kind === "page" && i.page === "flow");
    expect(items[flow + 1]).toEqual({ kind: "page", page: "explainer", name: "Worked example" });
    expect(topic("revenue").steps.some((s) => s.chart.kind === "view" && s.chart.name === "explainer")).toBe(true);
    let kept: Record<string, unknown> = {};
    const html = renderToStaticMarkup(createElement(ExplainerView, { results: {}, pick: { version: "x", baseline: null }, options: { step: 11, source: "example" }, onOptions: (o) => { kept = o; }, onKeep: () => {} }));
    expect(html).toContain("Add to Key charts");
    expect(html).toContain("Carried balance");
    expect(kept).toEqual({});
  });
});
