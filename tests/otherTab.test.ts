/**
 * Another tab on the chart page's Compare panel, sent from the header (docs/modules/ui/spec.md UI-NAV-003).
 */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ChartData } from "../src/contracts/chart.js";
import { alignYears, type OtherTab } from "../src/app/chartPage.js";
import { ChartPage } from "../src/app/components/ChartPage.js";
import type { StoryContext } from "../src/app/components/Story.js";
import { TOPICS } from "../src/app/story.js";
import { southlakeResults } from "./pages.js";

const results = southlakeResults();

function page(otherTab: OtherTab | null): string {
  const ctx: StoryContext = { results, pick: { version: "Base", baseline: null }, versioned: [], sourceNote: "", yearEndMonth: 6, onExplore: () => {}, onSave: () => {} };
  return renderToStaticMarkup(createElement(ChartPage, { topic: "traffic", step: 1, ctx, bar: null, setPick: () => {}, keyCharts: { list: [], apply: () => {}, editable: true }, datasets: TOPICS[0]!.datasets, go: () => {}, otherTab, setOtherTab: () => {} }));
}

describe("another tab on the Compare panel (covers UI-NAV-003)", () => {
  it("opens the panel on the sent tab with its tab, chart and version controls", () => {
    const html = page({ topic: "opex", chartId: null, version: null });
    expect(html).toContain('aria-label="Another tab"');
    expect(html).toContain('aria-label="Tab on the right"');
    expect(html).toContain('<option value="opex" selected="">Opex</option>');
    expect(html).toContain('<option value="view:opexByDivision" selected="">Total Opex</option>');
    expect(html).toContain("Hold version");
    expect(html).toContain(">Unpin</button>");
    expect(html).toMatch(/>Difference<\/button><button class="on" aria-pressed="true" title="Show Opex on the right">Opex<\/button>/);
    // A held version is named; a generated chart is drawn for it.
    const held = page({ topic: "traffic", chartId: "Movements|Market", version: "High pax" });
    expect(held).toContain("🔒 High pax");
    // Nothing sent: the panel starts folded, with no tab button.
    const none = page(null);
    expect(none).not.toContain('aria-label="Another tab"');
    expect(none).toContain(">Compare</span>");
  });

  it("puts the same year in the same place on both charts", () => {
    const d = (cats: string[], vals: string[]): ChartData => ({ categories: cats, series: [{ name: "s", values: vals }], seriesColumn: null });
    const [a, b] = alignYears(d(["FY2026", "FY2027"], ["1", "2"]), d(["FY2027", "FY2028"], ["3", "4"]));
    expect(a.categories).toEqual(["FY2026", "FY2027", "FY2028"]);
    expect(a.series[0]!.values).toEqual(["1", "2", null]);
    expect(b.series[0]!.values).toEqual([null, "3", "4"]);
    const other = d(["Domestic", "International"], ["1", "2"]);
    expect(alignYears(other, b)).toEqual([other, b]);
  });

  it("splits the header's tab choices on chart pages, with no right third on phones", () => {
    const app = readFileSync("src/app/App.tsx", "utf8");
    expect(app).toContain("side: onPage && hasPage(id) ? { label: \"⇥\"");
    expect(app).toContain("otherTab={otherTab} setOtherTab={setOtherTab}");
    const menu = readFileSync("src/app/components/Menu.tsx", "utf8");
    expect(menu).toContain('className="menu-side"');
    const css = readFileSync("src/app/styles.css", "utf8");
    expect(css).toContain(".menu-split { display: grid; grid-template-columns: 2fr 1fr;");
    expect(css).toMatch(/@media \(max-width: 699px\) \{ \.menu-split \{ grid-template-columns: 1fr; \} \.menu-list button\.menu-side \{ display: none; \} \}/);
  });
});
