/** The method as views a pack can take (UI-DIAG-001 to 003, GRA-PACK-010), on Ridgeway. */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { applyPricings } from "../src/calc/pricings.js";
import { applyProjects, withProjectTables } from "../src/calc/projects.js";
import { modelNodes } from "../src/calc/registry.js";
import { withVersionPeriods } from "../src/calc/versions.js";
import { Decimal } from "../src/calc/decimal.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { packSlides } from "../src/graphing/pack.js";
import { topic } from "../src/app/story.js";
import { waccBuildUpLines } from "../src/app/wacc.js";
import { inlineStyle, PACK_PICTURE } from "../src/app/svgPicture.js";
import { AirportDrawingView, ModelRowsView, WaccBuildUpView } from "../src/app/components/MethodViews.js";
import { airportState } from "./airports.js";

const model = withVersionPeriods(withProjectTables(applyProjects(applyPricings(airportState("ridgeway")))));
const engine = new Engine(modelNodes(model.datasets));
engine.run(model);
const results: Record<string, Table> = Object.fromEntries(engine.order.filter((id) => engine.has(id)).map((id) => [id, engine.result(id)]));
const pick = { version: "Major redevelopment", baseline: null };
const steps = (id: Parameters<typeof topic>[0]) => topic(id).steps.map((s) => (s.chart.kind === "view" ? s.chart.name : ""));

describe("the method as views", () => {
  it("draws the airport as a picture the pack takes (covers UI-DIAG-001)", () => {
    expect(steps("capexAllocation")[1]).toBe("airportDrawing");
    const html = renderToStaticMarkup(createElement(AirportDrawingView));
    expect(html).toContain('data-pack-picture="airport"');
    expect(html).toContain("coloured by the kind of pool".replace("coloured", "Coloured"));
  });

  it("tables How it works' model rows for the pricing (covers UI-DIAG-002)", () => {
    expect(steps("revenue")).toContain("modelRows");
    expect(steps("revenue").at(-1)).toBe("yearByCharge");
    const html = renderToStaticMarkup(createElement(ModelRowsView, { results, pick }));
    expect(html).toContain("How the price is built, Major redevelopment");
    expect(html).toContain("<table");
    expect((html.match(/<tr/g) ?? []).length).toBeGreaterThan(10);
  });

  it("builds the WACC from the cost of debt and the cost of equity (covers UI-DIAG-003)", () => {
    expect(steps("wacc").at(-1)).toBe("waccBuildUp");
    const b = waccBuildUpLines(results["input:parameters"], pick.version)!;
    expect(b.implied).toBe(true);
    const v = (name: string) => new Decimal(b.lines.find((l) => l.name === name || l.name.startsWith(name))!.value);
    // The build-up rounds each rate to the Commission's four places, so the parts add up to within that.
    expect(v("Risk-free rate").plus(v("Debt premium")).plus(v("Debt issuance costs")).toNumber()).toBeCloseTo(v("Cost of debt").toNumber(), 4);
    expect(v("Risk-free rate after investor tax").plus(v("Equity beta")).toNumber()).toBeCloseTo(v("Cost of equity").toNumber(), 4);
    expect(v("Cost of debt after tax").plus(v("Cost of equity ×")).toNumber()).toBeCloseTo(v("Post-tax WACC (mid-point)").toNumber(), 4);
    // With no risk-free rate recorded, the build-up gives back the version's own WACC.
    const wacc = results["input:parameters"]!.rows.find((r) => r.Version === pick.version && r.Parameter === "WACC")!;
    expect(v("Post-tax WACC (mid-point)").toNumber()).toBeCloseTo(Number(wacc.Value), 10);
    const html = renderToStaticMarkup(createElement(WaccBuildUpView, { results, pick }));
    expect(html).toContain("implies");
    expect(waccBuildUpLines(undefined, "x")).toBeNull();
  });

  it("puts a drawing marked for the pack on a picture slide, its look copied (covers GRA-PACK-010)", () => {
    const view = { kind: "view" as const, id: "v1", title: "The airport", topic: "revenue", step: { kind: "view" as const, name: "airportDrawing" }, version: "Major redevelopment", baseline: null };
    const { slides, leftOut } = packSlides([view], (id) => id === "v1");
    expect([slides[0]!.kind, leftOut]).toEqual(["chart", []]);
    expect(inlineStyle((p) => ({ fill: "rgb(1, 2, 3)", "font-size": "12px", "font-style": "normal" })[p] ?? "")).toBe("fill:rgb(1, 2, 3);font-size:12px");
    const keyCharts = readFileSync("src/app/components/KeyCharts.tsx", "utf8");
    expect(keyCharts).toContain("PACK_PICTURE");
    expect(keyCharts.match(/svgPicture\(svg\)/g)?.length).toBe(2);
    expect(PACK_PICTURE).toBe("svg[data-pack-picture]");
  });
});
