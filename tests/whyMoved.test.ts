/** "Why did the price move" (GRA-WHY-001, UI-WHY-001), on Ridgeway Alpine. */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { applyPricings } from "../src/calc/pricings.js";
import { applyProjects, withProjectTables } from "../src/calc/projects.js";
import { withVersionPeriods } from "../src/calc/versions.js";
import { modelNodes } from "../src/calc/registry.js";
import { Engine } from "../src/engine/engine.js";
import type { Table } from "../src/contracts/table.js";
import { whyMovedPanels } from "../src/graphing/whyMoved.js";
import { WHY_LINKS, WhyMoved } from "../src/app/components/WhyMoved.js";
import { stepOf } from "../src/app/story.js";
import { airportState } from "./airports.js";

const model = withVersionPeriods(withProjectTables(applyProjects(applyPricings(airportState("ridgeway")))));
const e = new Engine(modelNodes(model.datasets));
e.run(model);
const results: Record<string, Table> = Object.fromEntries(e.order.map((id) => [id, e.result(id)]));

describe("why did the price move", () => {
  it("draws passengers, opex, capex commissioned, WACC, aeronautical share and price for both pricings (covers GRA-WHY-001)", () => {
    const p = whyMovedPanels(results, "Major redevelopment", "Minimal capex");
    expect(p.map((x) => x.id)).toEqual(["passengers", "opex", "capex", "wacc", "aeroShare", "price"]);
    for (const x of p) {
      expect(x.data, x.id).not.toBeNull();
      expect(x.data!.series.map((s) => s.name)).toEqual(["Major redevelopment", "Minimal capex"]);
    }
    // Major redevelopment builds more and costs more; same traffic and WACC.
    const sums = (id: string) => p.find((x) => x.id === id)!.data!.series.map((s) => s.values.reduce((a, v) => a + Number(v ?? 0), 0));
    const change = (id: string) => sums(id)[0]! - sums(id)[1]!;
    expect(change("capex")).toBeGreaterThan(100000);
    expect(change("price")).toBeGreaterThan(0);
    expect(change("passengers")).toBe(0);
    expect(change("wacc")).toBe(0);
    // Alone without a compared pricing.
    expect(whyMovedPanels(results, "Major redevelopment", null)[0]!.data!.series).toHaveLength(1);
  });

  it("is the first step of What changed, each panel opening a page that exists, then on to the bridge (covers UI-WHY-001)", () => {
    for (const link of Object.values(WHY_LINKS)) expect(stepOf(link)).not.toBeNull();
    const html = renderToStaticMarkup(createElement(WhyMoved, { results, pick: { version: "Major redevelopment", baseline: "Minimal capex" }, go: () => {} }));
    expect(html).toContain("Aeronautical share of opex");
    expect(html).toContain("Next: the bridge from Minimal capex to Major redevelopment");
    expect(html).not.toMatch(/dark line|over the years shown|in the last year/);
    expect((html.match(/>Open</g) ?? []).length).toBe(6);
  });
});
