import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { modelNodes } from "../src/calc/registry.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { packDownloads, pageAllowed } from "../src/app/fileMenu.js";
import { runMix } from "../src/engine/mix.js";
import { mixState } from "../src/calc/versions.js";
import type { RunMix } from "../src/contracts/run.js";
import { PagesBar, PlacesNav, ScenarioSwitch, TableButton } from "../src/app/components/next/Shell.js";
import { HomeGraph, HomeKey, NextHome } from "../src/app/components/next/NextHome.js";
import { linesOf, pairTitle, sharedLines, sharedNeeds, sharedStep } from "../src/app/components/next/pair.js";
import { pageCharts, partCharts, partMains } from "../src/app/chartPage.js";
import { MiniChart } from "../src/app/components/next/MiniChart.js";
import { HOME_BANDS, HOME_BOXES, HOME_GRAPH, HOME_GRID } from "../src/app/home.js";
import { byYear, effectMix, GEAR_PAGES, hasOwnTilt, homeCharts, itemTab, onYears, placeOf, PLACES, priceEffect, tiltMixes, washupEffect } from "../src/app/next.js";
import { pricingsOf } from "../src/app/pricings.js";
import { bundledAppState } from "../src/app/southlake.js";
import { storyTab, TOPICS } from "../src/app/story.js";
import { toModelState } from "../src/state/app.js";
import { chartOption, evenLeft, evenPlot, homeStyle, lowOption, pairOption, plainSubtitle, stepNames } from "../src/app/components/Chart.js";
import { PeriodsPick } from "../src/app/components/ChartOptions.js";
import { PeriodsContext } from "../src/app/periodShade.js";
import { VersionsPage } from "../src/app/components/Pricings.js";
import { PricesNow, PriceTable } from "../src/app/components/next/PriceGraph.js";
import { shortNames } from "../src/app/shortNames.js";
import { categoryFirstYears, periodFirstYears, periodSpans } from "../src/graphing/categoryPrices.js";
import { BAND_SERIES, periodBands, withDefaultBands, type PeriodShading } from "../src/graphing/periodBands.js";
import { chartSize, deskPairHeight, MIN_PAIR_CARD, MIN_PAIR_CHART, PHONE_AROUND_PAIR, PHONE_SETTINGS_ROW, phoneCardHeight, phonePairHeight } from "../src/graphing/chartSize.js";
import { renderPage, southlakeResults } from "./pages.js";

const app = toModelState(bundledAppState("ridgeway"));
const engine = new Engine(modelNodes(app.model.datasets));
const report = engine.run(app.model);
const results: Record<string, Table> = {};
for (const id of [...report.ran, ...report.reused]) { try { results[id] = engine.result(id); } catch { /* built on demand */ } }
const mixRun = (mix: RunMix) => runMix(new Engine(modelNodes(app.model.datasets)), app.model, mix, mixState);
const pick = { version: "Minimal capex", baseline: "Last plan" };
const prices = (t: Table | undefined, v: string) => byYear(t, v, "Average price");

describe("the shell and its pages", () => {
  it("reaches every page from eight places and the settings menu (covers UI-NEXT-002)", () => {
    expect(PLACES.map((p) => p.name)).toEqual(["Home", "Traffic", "Costs", "Assets", "Pricing", "Results", "Compare", "Pack"]);
    const firstTwo = (id: string) => PLACES.find((p) => p.id === id)!.items.slice(0, 2).map(itemTab);
    expect(firstTwo("assets")).toEqual([storyTab("capex", 1), storyTab("projects", 1)]);
    expect(firstTwo("results")).toEqual([storyTab("revenue", 1), storyTab("prices", 1)]);
    expect(PLACES.find((p) => p.id === "pricing")!.items.map((i) => i.name)).toEqual(["Pricing periods", "Edit pricing periods", "Return allowed", "Tilt and wash-ups", "Wash-up detail"]);
    const reached = new Set([...PLACES.flatMap((p) => p.items), ...GEAR_PAGES].map((i) => (i.kind === "topic" ? `topic:${i.id}` : i.page)));
    for (const t of TOPICS) expect(reached, t.id).toContain(`topic:${t.id}`);
    for (const page of ["home", "sitemap", "overview", "data", "versions", "settings", "periods", "flow", "explainer", "airports", "whatif", "keycharts", "window", "carried", "reference", "tilt", "tiltdep"]) expect(reached, page).toContain(page);
    expect(packDownloads().map((d) => d.label)).toEqual(["Export results to Excel…", "Share with an airline…", "Published prices file…", "Reviewer file (read-only)…"]);
    // A reviewer file shows no Input data or Settings pages (UI-SHARE-004).
    expect(pageAllowed("data", true) || pageAllowed("settings", true)).toBe(false);
    expect(pageAllowed("versions", true)).toBe(true);
    for (const p of PLACES) for (const i of p.items) expect(placeOf(itemTab(i))).toEqual({ place: p, item: i });
    expect(placeOf("ds:opex_forecast")?.place.id).toBe("costs");
    expect(placeOf("settings")).toBeNull();
    const nav = renderToStaticMarkup(createElement(PlacesNav, { tab: storyTab("wacc", 1), open: () => {} }));
    expect(nav).toMatch(/aria-current="page"[^>]*>Pricing</);
    expect(nav).not.toContain("aria-haspopup");
    expect(nav).not.toMatch(/›|&gt;/);
    // The base and what it is compared with, each in its own colour, along the foot.
    const foot = renderToStaticMarkup(createElement(ScenarioSwitch, { list: { items: [], choose: () => {} }, base: "Plan A", compared: "Plan B", groups: [], compare: () => {}, madeOf: [], openScenarios: () => {} }));
    expect(foot).toMatch(/next-shown" style="--c:([^"]+)".*<small>Base<\/small><b>Plan A<\/b>.*next-compared" style="--c:(?!\1)[^"]+".*<small>Compare<\/small><b>Plan B<\/b>/);
    expect(foot).toContain('aria-label="Compare: Plan B"');
    const head = renderToStaticMarkup(createElement(PagesBar, { tab: storyTab("disposals", 1), open: () => {} }));
    for (const name of ["Asset base", "Depreciation", "Tilted depreciation", "Revaluation", "Disposals", "Useful lives", "Remaining lives"]) expect(head).toContain(`>${name}<`);
  });

  it("packs Home together on a phone, its graph buttons in one sliding row (covers UI-NEXT-014)", () => {
    const css = readFileSync("src/app/components/next/next.css", "utf8");
    const phone = css.slice(css.indexOf("(UI-NEXT-014)"));
    expect(phone).toMatch(/^[^@]*@media \(max-width: 899px\)/);
    expect(phone).toMatch(/\.next-home \.home-box \{ min-height: 36px;/);
    expect(phone).toMatch(/\.next-graph-tabs \{ flex-wrap: nowrap; overflow-x: auto;/);
    // A main box spans as many rows as it has small ones; the most any has is three.
    let run = 0;
    for (const b of HOME_BOXES) { run = b.kind === "pill" ? run + 1 : 0; expect(run, b.id).toBeLessThanOrEqual(3); }
    expect(phone).toContain("grid-row: span 3");
    // Each main box's own small ones come right after it.
    const at = HOME_BOXES.findIndex((b) => b.id === "passengers");
    expect(HOME_BOXES.slice(at + 1, at + 3).map((b) => b.label)).toEqual(["Movements", "Pricing units"]);
  });

  it("shows the model as boxes with one graph beside them, prices at first (covers UI-NEXT-003)", () => {
    const c = homeCharts(results, pick)!;
    const i = c.years.indexOf("FY2030");
    expect(c.passengers.map((s) => s.name)).toEqual(["Minimal capex", "Last plan"]);
    expect(c.passengers[0]!.values[i]).toBeCloseTo(byYear(results["input:traffic"], pick.version, "Passengers").get("FY2030")! / 1e6, 9);
    expect(c.costs[0]!.values[i]).toBeCloseTo(byYear(results.opex_forecast, pick.version, "Amount").get("FY2030")! / 1000, 9);
    expect(c.average[0]!.values[i]).toBeCloseTo(prices(results.average_price, pick.version).get("FY2030")!, 9);
    expect(c.prices.length).toBeGreaterThan(1);
    expect(c.comparedPrices.map((s) => s.name)).toEqual(c.prices.map((s) => s.name));
    const html = renderToStaticMarkup(createElement(NextHome, { name: "Ridgeway", results, pick, go: () => {}, shown: (t: string) => t !== "airports" }));
    // Six big boxes, two rows of three, lead into prices; Pricing options holds its choices as pills.
    const rows = HOME_BOXES.filter((b) => b.kind === "card" && b.band !== "compare").sort((l, r) => l.y - r.y || l.x - r.x);
    expect(rows.map((b) => b.label)).toEqual(["Existing assets", "Operating costs", "Traffic", "Capital plan", "Asset base", "Pricing options"]);
    expect(new Set(rows.map((b) => b.y)).size).toBe(2);
    // The block of boxes starts and ends with the graph's card.
    const block = HOME_BOXES.filter((b) => b.x < rows[5]!.x + rows[5]!.w && b.band === "inputs");
    expect(Math.min(...block.map((b) => b.y))).toBe(HOME_GRAPH.y);
    expect(Math.max(...block.map((b) => b.y + b.h))).toBe(HOME_GRAPH.y + HOME_GRAPH.h);
    expect(HOME_BOXES.filter((b) => b.kind === "pill" && b.x === rows[5]!.x && b.y > rows[5]!.y).sort((l, r) => l.y - r.y).map((b) => b.label)).toEqual(["Pricing periods", "Tilt and wash-ups", "Return allowed"]);
    for (const b of HOME_BOXES) {
      if (b.id !== "airports") expect(html).toContain(`<span>${b.label}</span>`);
      expect(placeOf(b.tab) ?? b.tab, b.id).not.toBeNull();
      // Only the boxes that compare and share leave the graph as it is; none overlap each other or the graph.
      expect(b.chart === null, b.id).toBe(b.band === "compare");
      const a = HOME_BANDS.find((x) => x.id === b.band)!.area ?? { x: 0, y: 0, ...HOME_GRID };
      expect(b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h, b.id).toBe(true);
      for (const o of [...HOME_BOXES.filter((x) => x !== b), HOME_GRAPH]) expect(o.x >= b.x + b.w || b.x >= o.x + o.w || o.y >= b.y + b.h || b.y >= o.y + o.h, b.id).toBe(true);
    }
    expect(HOME_BOXES.filter((b) => b.band === "compare").map((b) => `${b.label} ${b.kind} ${b.tone}`).sort()).toEqual(["Other airports", "Pack", "What changed", "What if"].map((n) => `${n} card plain`));
    expect(html).not.toMatch(/tone-amber|tone-lilac|home-area|<h1>/);
    // One graph: prices until a box is pointed at.
    expect(html.match(/class="mini-chart"/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Prices, $ per passenger"');
    for (const id of new Set(HOME_BOXES.flatMap((b) => b.chart ?? []))) {
      const chart = renderToStaticMarkup(createElement(HomeGraph, { id, charts: c, version: pick.version, w: 460, h: 360 }));
      expect(chart, id).toMatch(/<rect[^>]*><title>|<path/);
      expect(chart, id).not.toMatch(/NaN|No figures/);
    }
    expect(html).not.toContain("Other airports");
    expect(html).toContain("stroke-dasharray");
    expect(html).not.toContain("NaN");
    expect(homeCharts({}, pick)).toBeNull();
  });

  it("gives a topic its chart with its others as buttons, (covers UI-NEXT-004)", () => {
    const south = southlakeResults();
    const next = { input: true, second: "price", setSecond: () => {}, effect: () => createElement("p", null, "the effect") };
    const html = renderPage("traffic", 1, south, undefined, [], { next });
    for (const word of ["All charts", ">Dashed line<", ">Side by side<", ">Difference<", ">Every scenario<"]) expect(html).toContain(word);
    // The buttons over the chart are icons, side by side, that say their name on hover and to a screen reader.
    for (const name of ["Change this chart", "Add to pack"]) expect(html).toMatch(new RegExp(`<button class="next-icon" title="${name}" aria-label="${name}"[^>]*><svg`));
    // One button flicks between the chart and its table, showing what a press gives.
    expect(html).toMatch(/<button class="next-icon" title="Show the table" aria-label="Show the table"><svg/);
    expect(html).not.toContain("Show the chart");
    expect(renderToStaticMarkup(createElement(TableButton, { table: true, flick: () => {} }))).toContain('title="Show the chart"');
    expect(html).toMatch(/<label class="next-icon next-compare( on)?" title="Compare"><svg.*?<\/svg><select aria-label="Compare">/);
    expect(html).not.toMatch(/>(Chart|Table|Compare|Change|Add to pack)</);
    expect(html).not.toContain("Edit data");
    expect(html).toMatch(/aria-label="Charts"><button class="tab">Overview<\/button><button class="tab active" aria-current="true">/);
    // No small pictures of the page's charts: the one drawn is the second chart's.
    expect(html.slice(0, html.indexOf('aria-label="Second chart"'))).not.toContain("mini-chart");
    expect(html).not.toContain("lab-strip");
    // The chart leaves room for the row under it.
    expect(chartSize(1000, 800, { share: 0.56 }).height).toBeLessThan(chartSize(1000, 800).height);
  });

  it("keeps space for a second chart, the prices at first (covers UI-NEXT-015)", () => {
    const south = southlakeResults();
    const page = (id: "traffic" | "prices", second: string, input = true) => renderPage(id, 1, south, undefined, [], { next: { input, second, setSecond: () => {}, effect: () => createElement("p", null, "the effect") } });
    const beside = (html: string) => html.slice(html.indexOf('aria-label="Second chart"'));
    const price = beside(page("traffic", "price"));
    expect(price).toContain('aria-label="Prices, $ per passenger"');
    expect(price).toMatch(/title="Prices" aria-label="Prices" aria-pressed="true"><svg.*title="Effect on the price".*<label [^>]*title="Another chart"><svg/);
    // Icons, named on hover and to a screen reader, with no words on them.
    expect(price).not.toMatch(/>(Prices|Effect on the price|Another chart ?)<\/?(button|span)/);
    expect(beside(page("traffic", "effect"))).toContain("the effect");
    expect(beside(page("traffic", "effect", false))).toContain('aria-label="Change in the price"');
    expect(beside(page("traffic", "other"))).toMatch(/<option value="revenue\|view:requiredRevenue" selected="">/);
    // Prices is the price already: what it is made from stands beside it.
    const own = beside(page("prices", "price", false));
    expect(own).toMatch(/<label class="next-icon next-compare on" title="Another chart: [^"]+">/);
    expect(own).toMatch(/<option value="revenue\|view:requiredRevenue" selected="">/);
    // The prices on the years of the chart beside them, and both plots with the same margins.
    const c = homeCharts(results, pick)!;
    const years = ["FY2020", ...c.years.slice(0, 5)];
    const fitted = onYears(c, years);
    expect(fitted.years).toEqual(years);
    expect(fitted.prices[0]!.values).toEqual([null, ...c.prices[0]!.values.slice(0, 5)]);
    for (const p of fitted.periods) expect(years).toEqual(expect.arrayContaining([p.first, p.last]));
    const plot = (categories: string[]) => (evenPlot(evenLeft(chartOption({ categories, series: [{ name: "A", values: categories.map(() => "1") }], seriesColumn: null }, "bar", "Chart", undefined, false))) as unknown as { grid: { left: number; right: number; containLabel: boolean } }).grid;
    expect(plot(["FY2028", "FY2029"])).toMatchObject({ left: 46, right: 10, containLabel: false });
    expect(plot(["Domestic", "International"]).containLabel).toBe(true);
    const css = readFileSync("src/app/components/next/next.css", "utf8");
    expect(css).toMatch(/\.next-pair \{ display: grid; grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\)/);
    expect(css).toMatch(/@media \(max-width: 899px\) \{[^@]*\.next-pair \{ grid-template-columns: minmax\(0, 1fr\); \}/);
  });

  it("names an open page once, its pages in one row under the menu (covers UI-NEXT-017)", () => {
    const pages = renderToStaticMarkup(createElement(PagesBar, { tab: storyTab("opex", 1), open: () => {} }));
    expect(pages).toMatch(/^<nav class="next-row next-pages" aria-label="Costs pages">/);
    expect(pages).toMatch(/class="tab active" aria-current="page">Operating costs</);
    expect(pages).not.toContain("<h1");
    // What a page does is a button, not a page; a row that runs on fades.
    expect(readFileSync("src/app/App.tsx", "utf8")).toContain('<Menu className="next-share" label="Share"');
    expect(readFileSync("src/app/components/next/next.css", "utf8")).toContain("mask-image: linear-gradient(to right");
    // A place of one page has no list of pages.
    expect(renderToStaticMarkup(createElement(PagesBar, { tab: "keycharts", open: () => {} }))).toBe("");
    // Menu, pages, charts, then the page; the scenarios along the foot.
    const app = readFileSync("src/app/App.tsx", "utf8");
    const at = ["<PlacesNav", 'className="next-sub"', "<PagesBar", "ref={setChartsBar}", 'className="statusbar"', "<ScenarioSwitch"].map((x) => app.indexOf(x));
    expect(at.every((n) => n > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    const css = readFileSync("src/app/components/next/next.css", "utf8");
    expect(css).toMatch(/\.next-sub \{ display: flex; flex-wrap: wrap;/);
    expect(css).toMatch(/\.next-row \{ display: flex; align-items: stretch; overflow-x: auto;/);
    expect(css).toMatch(/\.next-switch-list \{ position: absolute; left: 0; bottom: calc\(100% \+ 8px\)/);
  });

  it("lists a page's charts down the side, or in a row of their own (covers UI-NEXT-030)", () => {
    const app = readFileSync("src/app/App.tsx", "utf8"), css = readFileSync("src/app/components/next/next.css", "utf8");
    // The list is outside the pages' row, just before the page.
    expect(app).toMatch(/<div className="next-rail" ref=\{setChartsBar\} \/>\}\s*<main /);
    const wide = css.slice(css.indexOf("@media (min-width: 1200px) {\n  .next-pages"), css.indexOf("/* Pages */"));
    // Only a page with charts of its own gives up the width.
    expect(wide).toMatch(/\.next-body:has\(> \.next-rail > \.next-row\) \{[^}]*grid-template-columns: 204px minmax\(0, 1fr\)/);
    expect(wide).toMatch(/\.next-rail > \.next-charts \{ position: sticky; top: 0; flex-direction: column;/);
    // With the settings open too there is no width for two charts.
    expect(css).toMatch(/\(max-width: 1499px\) \{ \.with-side \.next-pair \{ grid-template-columns: minmax\(0, 1fr\); \} \}/);
    const page = renderPage("traffic", 1, southlakeResults(), undefined, [], { next: { input: true, second: "price", setSecond: () => {}, effect: () => null } });
    const list = page.slice(page.indexOf('aria-label="Charts"'), page.indexOf("All charts"));
    expect(list).toContain(">Overview<");
    expect(list).toContain(">Passengers by Market<");
  });

  it("colours what goes in and what comes out, and marks what is open, easy to read (covers UI-NEXT-018) (covers UI-NEXT-031)", () => {
    const css = readFileSync("src/app/components/next/next.css", "utf8");
    const light = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i]!, 0);
    const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };
    const found = (r: RegExp) => r.exec(css)![1]!;
    const navy = found(/--bar: (#[0-9A-F]{6})/), menu = found(/\.next-places \.tab \{ color: (#[0-9A-F]{6})/), charts = found(/\.next-charts \.tab \{[^}]*color: (#[0-9A-F]{6})/), teal = "#0E6B6B";
    expect(readFileSync("src/app/styles.css", "utf8")).toContain(`--accent: ${teal}`);
    const plain = found(/\.app \{ --row: (#[0-9A-F]{6})/), open = found(/\.next-places \.tab\.active \{ background: (#[0-9A-F]{6}); box-shadow: none; \}/);
    // The inputs, and Results: the ground shut and open, the rows below and the ink on them.
    const side = (s: string) => ({ shut: found(new RegExp(`\\.side-${s}, [^{]*\\.side-${s}:hover \\{ background: (#[0-9A-F]{6}); \\}`)), open: found(new RegExp(`\\.next-places \\.side-${s}\\.active \\{ background: (#[0-9A-F]{6}); \\}`)), row: found(new RegExp(`:has\\(\\.side-${s}\\.active\\) \\{ --row: (#[0-9A-F]{6})`)), ink: found(new RegExp(`:has\\(\\.side-${s}\\.active\\) \\{ --row: #[0-9A-F]{6}; --row-ink: (#[0-9A-F]{6})`)) });
    const goesIn = side("in"), comesOut = side("out");
    expect(new Set([navy, open, goesIn.shut, goesIn.open, comesOut.shut, comesOut.open]).size).toBe(6);
    expect(new Set([plain, goesIn.row, comesOut.row]).size).toBe(3);
    expect(PLACES.filter((p) => p.side).map((p) => `${p.name} ${p.side}`)).toEqual(["Traffic in", "Costs in", "Assets in", "Pricing in", "Results out"]);
    const pairs = [[menu, navy], ["#FFFFFF", navy], ["#FFFFFF", open], [teal, plain], [charts, plain], ...[goesIn, comesOut].flatMap((g) => [["#FFFFFF", g.shut], ["#FFFFFF", g.open], [g.ink, g.row], [g.ink, "#FFFFFF"], [charts, g.row]])] as [string, string][];
    for (const [words, bar] of pairs) expect(contrast(words, bar), `${words} on ${bar}`).toBeGreaterThanOrEqual(4.5);
    // The point into Results is the colour of the block it ends.
    expect(css).toMatch(new RegExp(`:has\\(\\.side-out\\)::before \\{[^}]*background: ${goesIn.shut}; clip-path: polygon`));
    expect(css).toMatch(new RegExp(`:has\\(\\.side-in\\.active\\) \\+ \\.next-place:has\\(\\.side-out\\)::before \\{ background: ${goesIn.open}; \\}`));
    // A line under what is open on the rows.
    expect(css).toMatch(/\.next-row \.tab\.active \{ color: var\(--row-ink\); box-shadow: inset 0 -2px var\(--row-ink\); \}/);
    expect([/\.next-places \.tab \{[^}]*font-size: (\d+)px/, /\.next-pages \.tab \{ font-size: (\d+)px/, /\.next-charts \.tab \{ font-size: (\d+)px/].map((r) => found(r))).toEqual(["15", "14", "13"]);
    expect(css).toContain(".app:not(.presenting) > .topbar:has(.next-places)");
  });

  it("splits Traffic into passengers, movements and pricing units (covers UI-NEXT-020)", () => {
    const items = PLACES.find((p) => p.id === "traffic")!.items;
    expect(items.map((i) => i.name)).toEqual(["Passengers", "Movements", "Pricing units"]);
    const list = pageCharts("traffic", southlakeResults());
    const parts = items.map((i) => (i.kind === "topic" ? i.part! : null)!);
    const lists = parts.map((p) => partCharts(list, p));
    // Every chart is on one page, and only one.
    expect(lists.flat().map((c) => c.id).sort()).toEqual(list.map((c) => c.id).sort());
    lists.forEach((own, i) => {
      expect(own.length, items[i]!.name).toBeGreaterThan(0);
      const mains = partMains("traffic", own, parts[i]!, undefined);
      expect(mains.length).toBeGreaterThan(0);
      for (const c of mains) expect(own).toContain(c);
      expect(placeOf(itemTab(items[i]!))?.item).toBe(items[i]);
    });
    const page = renderPage("traffic", 4, southlakeResults(), undefined, [], { next: { input: true, second: "price", setSecond: () => {}, effect: () => null, part: parts[1]! } });
    const bar = page.slice(page.indexOf('aria-label="Charts"'), page.indexOf("All charts"));
    expect(bar).toContain(">Movements by Market<");
    expect(bar).not.toContain(">Movements<");
    expect(bar).not.toContain(">Passengers by");
  });

  it("lines two charts up from top to bottom (covers UI-NEXT-021)", () => {
    const left = { years: ["FY2025", "FY2026", "FY2027"], top: 68, key: 44, span: { low: 0, high: 38 }, height: 400 }, right = { years: ["FY2026", "FY2027", "FY2028"], top: 84, key: 22, span: { low: 0, high: 25.2 } };
    const both = sharedNeeds([left, right]);
    expect(both).toMatchObject({ years: ["FY2025", "FY2026", "FY2027", "FY2028"], top: 84, key: 44, height: 400 });
    expect(sharedNeeds([left, right], ["FY2026"]).years).toEqual(["FY2026"]);
    // The same gridlines on both, zero among them, each on a round step that covers its values.
    for (const [a, b] of [[left.span, right.span], [{ low: -8, high: 70 }, right.span], [{ low: -5, high: 4 }, { low: -1, high: 9 }]] as const) {
      const lines = sharedLines([a, b])!;
      for (const s of [a, b]) {
        const own = linesOf(s.low, lines), step = sharedStep(s.low, s.high, own);
        // On the same gridlines, one with nothing below zero starts there.
        expect(own.up + own.down).toBe(lines.up + lines.down);
        if (s.low >= 0) expect(own.down).toBe(0);
        expect(step * own.up).toBeGreaterThanOrEqual(s.high);
        expect(step * own.down).toBeGreaterThanOrEqual(-s.low);
        expect((s.high - s.low) / (step * (lines.up + lines.down))).toBeGreaterThan(0.45);
      }
    }
    // Two charts with different titles and keys draw their plots at the same heights and label the same years.
    const drawn = (title: string, series: string[]) => pairOption(chartOption({ categories: both.years!, series: series.map((name) => ({ name, values: ["1", "2", "3", "4"] })), seriesColumn: null }, "bar", title, "$m", false), 420, 400, both).option as unknown as { grid: { top: number; bottom: number }; legend: { top: number }; xAxis: { axisLabel: { interval: number } } };
    const one = drawn("Investment", ["Airfield", "Terminal"]), two = drawn("Required revenue", ["Opex"]);
    expect(one.grid).toMatchObject({ top: 84, bottom: 44 });
    expect(two.grid).toMatchObject({ top: 84, bottom: 44 });
    expect(one.xAxis.axisLabel.interval).toBe(two.xAxis.axisLabel.interval);
    // A long title is made smaller before it is broken onto a second line.
    expect(pairTitle("Required revenue by building block", "$m", 290, 420).size).toBeLessThan(20);
    expect(readFileSync("src/app/components/next/next.css", "utf8")).toMatch(/\.next-look [^{]*\.view-actions[^{]*\{ display: none; \}/);
  });

  it("fits two whole charts on a phone's screen (covers UI-NEXT-019)", () => {
    // Two cards and all that is around them are no taller than the screen.
    for (const screen of [640, 664, 770, 850]) expect(2 * phoneCardHeight(screen) + PHONE_AROUND_PAIR).toBeLessThanOrEqual(screen);
    for (const screen of [664, 770, 850]) expect(2 * phoneCardHeight(screen, true) + PHONE_AROUND_PAIR + PHONE_SETTINGS_ROW).toBeLessThanOrEqual(screen);
    expect(phonePairHeight(770, 54, true)).toBe(phoneCardHeight(770, true) - 54);
    expect(phoneCardHeight(400)).toBe(MIN_PAIR_CARD);
    // The chart takes what its buttons leave, and beside a long table keeps a chart's height.
    expect(phonePairHeight(770, 54)).toBe(phoneCardHeight(770) - 54);
    expect(phonePairHeight(770, 5000)).toBeGreaterThanOrEqual(MIN_PAIR_CHART);
    const css = readFileSync("src/app/components/next/next.css", "utf8");
    const phone = css.slice(css.lastIndexOf("@media (max-width: 699px)"));
    expect(phone).toContain(`--card-h: max(${MIN_PAIR_CARD}px, calc((100svh - ${PHONE_AROUND_PAIR}px) / 2))`);
    expect(phone).toContain(`.next-topic.with-row .next-pair { --card-h: max(${MIN_PAIR_CARD}px, calc((100svh - ${PHONE_AROUND_PAIR + PHONE_SETTINGS_ROW}px) / 2)); }`);
    // Its settings, shut, are one row.
    expect(css).toContain(".next-more > .lab-section { flex: 1 1 0;");
    // Around them: the menu (38), two rows (28 each) and a line, the foot bar (42).
    expect(PHONE_AROUND_PAIR).toBeGreaterThanOrEqual(38 + 2 * 28 + 1 + 42);
    expect(phone).toContain(".topbar .next-places .tab { min-height: 38px;");
    expect(phone).toContain(".next-row .tab { min-height: 28px;");
    // Nothing under the cards takes no room, or the page would slide a few pixels under a finger.
    expect(css).toContain(".next-side:empty, .next-side:has(> .next-more:only-child:empty), .next-under:empty { display: none; }");
    expect(phone).toMatch(/\.topbar \.next-name \{ position: absolute; width: 1px;/);
    type Low = { title: { text: string; subtext: string }; grid: { top: number; bottom: number } };
    const low = (names: string[], subtext: string, width = 370) => lowOption({ title: { text: "Investment: Plan A", subtext }, legend: { data: names }, grid: {} }, width) as unknown as Low;
    const one = low(["Airfield", "Terminal"], "$m, nominal");
    expect(one.title).toMatchObject({ text: "{name|Investment: Plan A}  {unit|$m, nominal}", subtext: "" });
    const two = low(["Airfield", "Terminal"], "$m, nominal · FY26 to FY28 · Pool: Airfield");
    expect(two.title.subtext).toContain("Pool: Airfield");
    expect(two.grid.top).toBeGreaterThan(one.grid.top);
    // The key is one line that slides on every graph, so its names never take room from the plot.
    expect(readFileSync("src/app/components/next/MiniChart.tsx", "utf8")).toContain('className="next-key slide-key"');
    // Tilt's graphs shrink to their cards too, so neither runs over the other or its key.
    expect(phone).toContain(".next-tilt .next-pair .next-price .next-fit { min-height: 90px; }");
  });

  it("gives each chart a band of colour on a phone, not a box (covers UI-NEXT-022)", () => {
    const css = readFileSync("src/app/components/next/next.css", "utf8");
    const phone = css.slice(css.lastIndexOf("@media (max-width: 699px)"));
    expect(phone).toContain(".next-pair { margin: 0 -8px; }");
    expect(phone).toContain(".next-pair > .next-card { padding: 6px 8px; border: 0; border-radius: 0; background: var(--card); }");
    expect(phone).toMatch(/\.next-pair > \.next-card \+ \.next-card \{ background: #[0-9A-F]{6}; \}/);
    expect(phone).toMatch(/\.next-home \.next-graph \{ [^}]*border: 0;/);
    // A wider screen keeps its boxes.
    expect(css).toContain(".next-chart { border: 2px solid var(--accent); border-radius: 18px; }");
  });

  it("lets two charts side by side grow to the foot bar (covers UI-NEXT-023)", () => {
    // The chart, what its card holds and the bars fill the screen and no more.
    expect(deskPairHeight(900, 93, 110, 660, 370)).toBe(900 - 93 - 110 - 64);
    expect(deskPairHeight(900, 93, 110, 660, 370, true)).toBe(900 - 93 - 110 - 64 - 62);
    // Over a long table it keeps the height its width gives, and is never taller than wide.
    expect(deskPairHeight(900, 93, 700, 660, 370)).toBe(370);
    expect(deskPairHeight(2000, 93, 110, 660, 370)).toBe(660);
  });

  it("gives no file name and no run time on the foot bar (covers UI-NEXT-024)", () => {
    const app = readFileSync("src/app/App.tsx", "utf8");
    const foot = app.slice(app.indexOf('<footer className="statusbar">'), app.indexOf("</footer>"));
    expect(foot).not.toMatch(/state\.name\}<|result\?\.ms|Up to date/);
    expect(foot).toContain("statusLine(");
  });

  it("slides a wide table under its first column, fading while there is more (covers UI-NEXT-025)", () => {
    const css = readFileSync("src/app/components/next/next.css", "utf8");
    const everyWidth = css.slice(0, css.indexOf("@media (max-width: 699px)"));
    expect(everyWidth).toMatch(/\n\.next-page \.numbers :is\(th, td\):first-child \{ position: sticky; left: 0;[^}]*background: var\(--card\)/);
    expect(everyWidth).toMatch(/animation-timeline: scroll\(self inline\)/);
    expect(everyWidth).toMatch(/99%, 100% \{ mask: none; \}/);
    // The cards' height has a name of its own, so it never takes the place of their colour.
    expect(css).not.toMatch(/--card:/);
    expect(readFileSync("src/app/components/WaccCalculator.tsx", "utf8")).toContain('<label className="file-button">');
  });

  it("gives a table in place of a chart the whole width on a computer (covers UI-NEXT-032)", () => {
    const css = readFileSync("src/app/components/next/next.css", "utf8");
    expect(css).toMatch(/@media \(min-width: 900px\) \{\n  \.next-pair:has\(> \.next-chart:first-child \.table-wrap\):not\(:has\([^{]*\.chart-frame[^{]*\{ grid-template-columns: minmax\(0, 1fr\); \}/);
  });

  it("names every step of a bridge on a phone, a long title and key whole (covers UI-NEXT-019)", () => {
    const bridge = { toolbox: { show: false }, xAxis: { data: ["Last plan", "Traffic", "Capex and assets", "Minimal capex"], axisLabel: { interval: 3, width: 110, overflow: "break" } } };
    expect(stepNames(bridge, 396).xAxis.axisLabel).toMatchObject({ interval: 0, hideOverlap: false, width: 81 });
    expect(stepNames({ ...bridge, toolbox: { show: true } }, 396).xAxis.axisLabel.interval).toBe(3);
    const title = (text: string) => lowOption({ title: { text, subtext: "$ per passenger, nominal" }, grid: {} }, 390) as unknown as { title: { textStyle: { overflow: string } }; grid: { top: number } };
    // One line where a smaller size or fewer scenarios allow it (UI-SITE-004), else a second line, never cut.
    const long = title("Average price per passenger by charge and by market in FY29: Last plan to Minimal capex");
    expect(long.title.textStyle.overflow).toBe("break");
    expect(long.grid.top).toBeGreaterThan(title("Average price per passenger, FY29").grid.top);
  });

  it("leaves out of a subtitle what the page says already (covers UI-NEXT-016)", () => {
    const said = (subtext: string) => plainSubtitle({ title: { text: "T", subtext } }, new Set(["Plan A", "Plan B"])).title.subtext;
    expect(said("million passengers · Plan A · by Market")).toBe("million passengers");
    expect(said("$m, nominal · Plan A, Plan B · FY26 to FY28 · Pool: Airfield · cumulative")).toBe("$m, nominal · FY26 to FY28 · Pool: Airfield · cumulative");
    expect(said("$ per passenger, nominal · in this order: Traffic → Opex")).toBe("$ per passenger, nominal");
    // What a mark means is left to the key and the chart (UI-NEXT-028).
    expect(said("$m · hatched: not priced")).toBe("$m");
    expect(plainSubtitle({ title: { subtext: "$m · Other" } }).title.subtext).toBe("$m · Other");
  });

  it("prices the shown scenario with one input from the compared one (covers UI-NEXT-005)", () => {
    const mix = effectMix(app.raw, !!pricingsOf(app.raw)?.length, "traffic", pick)!;
    const run = mixRun(mix);
    const e = priceEffect(results.average_price, pick.version, run.results.average_price, run.label);
    const y = e.years.find((r) => r.fy === "FY2030")!;
    expect(y.value).toBeCloseTo(prices(results.average_price, pick.version).get("FY2030")! - prices(run.results.average_price, run.label).get("FY2030")!, 9);
    expect(y.value).toBeLessThan(0);
    const inPeriod = e.years.filter((r) => r.period === y.period).map((r) => r.value);
    const mean = e.periods.find((p) => p.period === y.period)!.value;
    expect(mean).toBeGreaterThanOrEqual(Math.min(...inPeriod));
    expect(mean).toBeLessThanOrEqual(Math.max(...inPeriod));
    // Both use the same operating costs, so there is nothing to run.
    expect(effectMix(app.raw, true, "opex", pick)).toBeNull();
    expect(effectMix(app.raw, true, "traffic", { version: "Minimal capex", baseline: null })).toBeNull();
  }, 60_000);

  it("opens Compare on the bridge between the two prices (covers UI-NEXT-006)", () => {
    expect(itemTab(PLACES.find((p) => p.id === "compare")!.items[0]!)).toBe(storyTab("changes", 2));
  });

  it("shows the price with no tilt, with tilt and with wash-ups (covers UI-NEXT-007)", () => {
    const [plain, overall] = tiltMixes(pick.version, "overall", "Real price").map((m) => mixRun(m));
    const [, asset] = tiltMixes(pick.version, "asset", "Real price").map((m) => mixRun(m));
    expect(hasOwnTilt(results["input:parameters"], pick.version)).toBe(false);
    expect(tiltMixes(pick.version, "own", "Price")).toHaveLength(1);
    // With no tilt of its own, taking the tilt out changes nothing.
    const own = prices(results.average_price, pick.version);
    for (const [fy, v] of prices(plain!.results.average_price, plain!.label)) expect(v).toBeCloseTo(own.get(fy)!, 9);
    expect(prices(overall!.results.average_price, overall!.label).get("FY2034")).not.toBeCloseTo(own.get("FY2034")!, 2);
    // Only the asset tilt moves depreciation.
    const dep = (r: { results: Record<string, Table>; label: string }) => byYear(r.results.asset_totals, r.label, "Depreciation").get("FY2030")!;
    expect(dep(overall!)).toBeCloseTo(dep(plain!), 6);
    expect(dep(asset!)).toBeLessThan(dep(plain!));
    const w = washupEffect(results, pick.version);
    const paid = (results.washup_payments!.rows).filter((r) => r.Version === pick.version && r.FY === "FY2034").reduce((s, r) => s + Number(r.Payment), 0);
    expect(w.inPrice).toBe(false);
    expect(paid).toBeGreaterThan(0);
    expect(w.byYear.get("FY2034")).toBeLessThan(0);
    expect(washupEffect(results, "Last plan").byYear.size).toBe(0);
  }, 60_000);

  it("shades the pricing periods behind every chart by year (covers UI-NEXT-008)", () => {
    const starts = periodFirstYears(results.prices, pick.version);
    const data = { categories: ["FY2028", "FY2029", "FY2030", "FY2034"], series: [{ name: "A", values: ["1", "2", "3", "4"] }], seriesColumn: null };
    const base = chartOption(data, "bar", "Chart", undefined, false);
    type Drawn = { series: { name: string; markArea?: { data: { name?: string }[][] } }[] };
    const names = (o: unknown) => (o as Drawn).series.find((s) => s.name === BAND_SERIES)?.markArea?.data.map((d) => d[0]!.name);
    const once = withDefaultBands(base, data.categories, starts);
    expect(names(once)).toEqual(["PSE5", "PSE6"]);
    expect((once as unknown as Drawn).series[0]!.name).toBe("A");
    expect(withDefaultBands(once, data.categories, starts)).toBe(once);
    // A chart that marks the periods itself keeps its own names.
    const named = { ...base, series: [{ ...base.series[0]!, markLine: { data: [{ name: "PSE5" }, { name: "PSE6" }] } }] };
    expect(names(withDefaultBands(named, data.categories, starts))).toEqual(["", ""]);
    expect(withDefaultBands(base, ["Land", "Airfield"], starts)).toBe(base);
    // The last period's shading stops with its last priced year.
    const spans = periodSpans(results.prices, pick.version);
    expect(spans.map(({ period, at }) => ({ period, at }))).toEqual(starts);
    expect(periodBands(spans, ["FY2034", "FY2038", "FY2039", "FY2040"])).toEqual([{ period: "PSE6", from: 0, to: 1 }]);
    // Shaded unless told not to.
    const choice = (value: PeriodShading | undefined) => renderToStaticMarkup(createElement(PeriodsPick, { value, periods: ["PSE5"], onChange: () => {} })).match(/value="([^"]+)" selected/)?.[1];
    expect([choice(undefined), choice({ mode: "none" })]).toEqual(["each", "none"]);
  });

  it("starts and ends the years at the same point on graphs of one width (covers UI-NEXT-009)", () => {
    const c = homeCharts(results, pick)!;
    const spans = (["prices", "passengers", "costs", "assets", "capital", "revenue"] as const).map((id) => renderToStaticMarkup(createElement(HomeGraph, { id, charts: c, version: pick.version, w: 460, h: 360 })).match(/<line x1="([\d.]+)" x2="([\d.]+)"/)!.slice(1, 3));
    expect(new Set(spans.map((s) => s.join()))).toEqual(new Set(["46,450"]));
    const width = (values: string[]) => (evenLeft(chartOption({ categories: ["FY2028"], series: [{ name: "A", values }], seriesColumn: null }, "bar", "Chart", undefined, false)) as unknown as { yAxis: { axisLabel: { width: number } } }).yAxis.axisLabel.width;
    expect(width(["1"])).toBe(width(["123456"]));
  });

  it("keeps names and values in the key, not beside the lines (covers UI-NEXT-013)", () => {
    const c = homeCharts(results, pick)!;
    const svg = renderToStaticMarkup(createElement(HomeGraph, { id: "prices", charts: c, version: pick.version, w: 330, h: 270 }));
    const words = [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]!);
    for (const s of c.prices) expect(words.some((w) => w.includes(s.name))).toBe(false);
    expect(words.some((w) => /\$\d+\.\d\d$/.test(w) && !/\.(25|50|75)$/.test(w))).toBe(false);
    const key = renderToStaticMarkup(createElement(HomeKey, { id: "prices", charts: c, pick }));
    for (const s of c.prices) expect(key).toContain(`${s.name}<b>$${s.values[c.years.length - 1]!.toFixed(2)}</b>`);
    // Seven periods, most a year long: the names left never run into each other.
    const years = Array.from({ length: 19 }, (_, i) => `FY${2021 + i}`);
    const periods = [[0, 0], [1, 1], [2, 2], [3, 3], [4, 8], [9, 17], [18, 18]].map(([a, b], i) => ({ name: `P${i + 1}`, first: years[a!]!, last: years[b!]! }));
    const tight = renderToStaticMarkup(createElement(MiniChart, { label: "Tight", years, periods, w: 250, h: 200, axis: true, lines: [{ name: "A", values: years.map((_, i) => i) }] }));
    const named = [...tight.matchAll(/<text x="([\d.]+)"[^>]*>(P\d)<\/text>/g)].map((m) => Number(m[1]));
    expect(named.length).toBeGreaterThan(2);
    named.forEach((x, i) => { if (i) expect(x - named[i - 1]!).toBeGreaterThanOrEqual(14); });
    expect(tight.match(/<rect/g)).toHaveLength(4);
  });

  it("shows names in full (covers UI-NEXT-010)", () => {
    const long = "Terminal programme with the second runway and the long name";
    const chips = renderToStaticMarkup(createElement(ScenarioSwitch, { list: { items: [], choose: () => {} }, base: long, compared: long, groups: [], compare: () => {}, madeOf: [], openScenarios: () => {} }));
    expect(chips.split(`<b>${long}</b>`)).toHaveLength(3);
    expect(readFileSync("src/app/components/next/next.css", "utf8")).not.toMatch(/ellipsis/);
    expect(readFileSync("src/app/components/Views.tsx", "utf8")).not.toMatch(/width: \d+, overflow: "truncate"/);
  });

  it("keeps the Scenarios page calm, with short names (covers UI-NEXT-011)", () => {
    const names = shortNames(["Pack 2026: New", "Pack 2026: Old", "Sent", "A: Same", "B: Same", "C: Sent"]);
    expect(["Pack 2026: New", "Pack 2026: Old", "Sent", "A: Same", "B: Same", "C: Sent"].map(names)).toEqual(["New", "Old", "Sent", "A: Same", "B: Same", "C: Sent"]);
    const page = (starts: { period: string; at: string }[] | null) => renderToStaticMarkup(createElement(PeriodsContext.Provider, { value: starts }, createElement(VersionsPage, {
      raw: app.raw, pricings: pricingsOf(app.raw), error: null, editable: true, onShow: () => {}, onStart: () => null, onSwap: () => {}, onRename: () => null, onMakeBase: () => {}, waccOf: () => "7%", periodsOf: () => ({ text: "PSE4: FY2027-FY2029", own: false }),
    })));
    const html = page([]);
    expect(html).toContain("<h2>Scenarios</h2>");
    expect(html).toContain('cell-pick-text">Same');
    // The WACC and the periods are the same everywhere, so they wait behind the button.
    expect(html).toMatch(/Show \d+ more, the same in every scenario/);
    expect(html).not.toContain("WACC");
    expect(html).not.toMatch(/What it is made of|one version of each input/);
    expect(html).toContain("<summary>Edit</summary>");
    expect(html).toContain("<summary>Input versions</summary>");
  });

  it("opens Prices on one graph in Home's style (covers UI-NEXT-012)", () => {
    const table = categoryFirstYears(results.prices, results.published_charges, [pick.version, pick.baseline])!;
    const graph = renderToStaticMarkup(createElement(PricesNow, { results, pick }));
    expect(graph.match(/class="mini-chart"/g)).toHaveLength(1);
    expect(graph).toContain("stroke-dasharray");
    expect(graph).not.toContain("NaN");
    const rows = renderToStaticMarkup(createElement(PriceTable, { table, pick }));
    const first = (v: string) => `$${Number(table.lines.find((l) => l.version === v)!.values[1]).toFixed(2)}`;
    expect(rows).toContain(`${first(pick.version)}<small`);
    expect(rows).toContain(`>${first(pick.baseline)}</small>`);
    const line = { categories: ["FY2028"], series: [{ name: "A", values: ["1"] }], seriesColumn: null };
    const styled = homeStyle(chartOption(line, "line", "Chart", undefined, false, ["Solid: A; dashed or faded: other versions", "by Market"])) as unknown as { title: { subtext: string }; series: { showSymbol: boolean }[] };
    expect(styled.title.subtext).toContain("by Market");
    expect(styled.title.subtext).not.toContain("Solid");
    expect(styled.series[0]!.showSymbol).toBe(false);
  });
});
