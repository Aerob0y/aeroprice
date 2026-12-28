/** The site map, and that no page or chart sits in two places (docs/modules/ui/spec.md UI-SITE-001 to 003). */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { modelNodes } from "../src/calc/registry.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { drawingOf, LISTED_ELSEWHERE, listedCharts, pageCharts, partCharts, type PageChart } from "../src/app/chartPage.js";
import { SiteMap } from "../src/app/components/next/SiteMap.js";
import { HOME_BOXES } from "../src/app/home.js";
import { GEAR_PAGES, itemTab, PLACES } from "../src/app/next.js";
import { siteMap } from "../src/app/siteMap.js";
import { bundledAppState } from "../src/app/southlake.js";
import { TOPICS, type TopicId } from "../src/app/story.js";
import { toModelState } from "../src/state/app.js";
import { renderPage, southlakeResults } from "./pages.js";

function demo(id: "ridgeway" | "portcalder"): Record<string, Table> {
  const { model } = toModelState(bundledAppState(id));
  const engine = new Engine(modelNodes(model.datasets)), report = engine.run(model);
  const out: Record<string, Table> = {};
  for (const n of [...report.ran, ...report.reused]) { try { out[n] = engine.result(n); } catch { /* built on demand */ } }
  return out;
}
const airports = { southlake: southlakeResults(), ridgeway: demo("ridgeway"), portcalder: demo("portcalder") };
const repeats = (list: readonly string[]) => list.filter((x, i) => list.indexOf(x) !== i);
const items = [...PLACES.flatMap((p) => p.items), ...GEAR_PAGES];

describe("site map", () => {
  it("lists every page under its place, and its charts when asked (covers UI-SITE-001)", () => {
    const map = siteMap(airports.ridgeway);
    expect(PLACES[0]!.items.map((i) => i.name)).toEqual(["Home", "Site map"]);
    expect(map.map((p) => p.name)).toEqual(PLACES.map((p) => p.name));
    const html = renderToStaticMarkup(createElement(SiteMap, { results: airports.ridgeway, gear: GEAR_PAGES, shown: (t: string) => t !== "airports", go: () => {} }));
    for (const i of items) if (i.name !== "Other airports") expect(html).toContain(`class="site-map-page">${i.name}<`);
    expect(html).not.toContain("Other airports");
    expect(html).toMatch(/<input type="checkbox"\/> Charts/);
    expect(html).not.toContain("site-map-chart\"");
    // A page's charts are the ones its own bar and All charts count.
    const costs = map.find((p) => p.name === "Costs")!.pages[0]!;
    expect(costs.charts.map((c) => c.name)).toContain("Total Opex");
    expect(renderPage("opex", 1, airports.ridgeway, { version: "Minimal capex", baseline: null })).toContain(`All charts (${costs.charts.length})`);
    // A chart picked there is the one its page opens on.
    expect(renderPage("opex", 1, airports.ridgeway, { version: "Minimal capex", baseline: null }, [], { openOn: "view:opexShare" })).toMatch(/class="tab active" aria-current="true">Opex Allocations</);
  });
});

describe("no overlaps", () => {
  it("gives each page one place and one name, and each box on Home its own page (covers UI-SITE-002)", () => {
    expect(repeats(items.map((i) => i.name.toLowerCase()))).toEqual([]);
    expect(repeats(items.map(itemTab))).toEqual([]);
    const topics = items.flatMap((i) => (i.kind === "topic" && !i.part ? [i.id] : []));
    expect(repeats(topics)).toEqual([]);
    expect(repeats(HOME_BOXES.map((b) => b.tab))).toEqual([]);
    expect(repeats(HOME_BOXES.map((b) => b.label.toLowerCase()))).toEqual([]);
  });

  it("lists each chart on one page only, on every demonstration airport (covers UI-SITE-003)", () => {
    for (const [airport, results] of Object.entries(airports)) {
      const drawn: string[] = [];
      for (const i of items) {
        if (i.kind !== "topic") continue;
        const all = listedCharts(i.id, pageCharts(i.id, results), results), own: PageChart[] = i.part ? partCharts(all, i.part) : all;
        expect(repeats(own.map((c) => c.name)), `${airport}: ${i.name}`).toEqual([]);
        drawn.push(...own.map((c) => drawingOf(c, results)));
      }
      expect(drawn.length).toBeGreaterThan(100);
      expect(repeats(drawn), airport).toEqual([]);
    }
  });

  it("leaves a chart off a page only where another page lists it, and still opens it there (covers UI-SITE-003)", () => {
    const results = airports.ridgeway;
    const listed = (id: TopicId) => listedCharts(id, pageCharts(id, results), results).map((c) => c.id);
    for (const t of TOPICS) for (const [chart, at] of Object.entries(LISTED_ELSEWHERE[t.id] ?? {})) {
      expect(pageCharts(t.id, results).map((c) => c.id), chart).toContain(chart);
      expect(listed(t.id)).not.toContain(chart);
      if ("topic" in at) expect(listed(at.topic), chart).toContain(at.id);
      else expect(items.map(itemTab), chart).toContain(at.page);
    }
    // A link to a chart now listed elsewhere still draws it.
    const step = TOPICS.find((t) => t.id === "capexAllocation")!.steps.findIndex((s) => s.chart.kind === "view" && s.chart.name === "poolSplit") + 1;
    expect(step).toBeGreaterThan(0);
    expect(renderPage("capexAllocation", step, results, { version: "Minimal capex", baseline: null })).not.toContain('aria-current="true"');
  });
});
