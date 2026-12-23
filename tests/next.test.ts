import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { modelNodes } from "../src/calc/registry.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { runMix } from "../src/engine/mix.js";
import { mixState } from "../src/calc/versions.js";
import type { RunMix } from "../src/contracts/run.js";
import { LookButton, PlaceHead, PlacesNav } from "../src/app/components/next/Shell.js";
import { NextHome } from "../src/app/components/next/NextHome.js";
import { HOME_BOXES, homeTab } from "../src/app/home.js";
import { byYear, effectMix, GEAR_PAGES, HOME_PILLS, hasOwnTilt, homeCharts, itemTab, LOOK_KEY, placeOf, PLACES, priceEffect, readLook, tabForLook, tiltMixes, washupEffect, writeLook } from "../src/app/next.js";
import { pricingsOf } from "../src/app/pricings.js";
import { bundledAppState } from "../src/app/southlake.js";
import { SCREENS, storyTab } from "../src/app/story.js";
import { toModelState } from "../src/state/app.js";
import { chartSize } from "../src/graphing/chartSize.js";
import { renderPage, southlakeResults } from "./pages.js";

const app = toModelState(bundledAppState("ridgeway"));
const engine = new Engine(modelNodes(app.model.datasets));
const report = engine.run(app.model);
const results: Record<string, Table> = {};
for (const id of [...report.ran, ...report.reused]) { try { results[id] = engine.result(id); } catch { /* built on demand */ } }
const mixRun = (mix: RunMix) => runMix(new Engine(modelNodes(app.model.datasets)), app.model, mix, mixState);
const pick = { version: "Minimal capex", baseline: "Last plan" };
const prices = (t: Table | undefined, v: string) => byYear(t, v, "Average price");

describe("the new look", () => {
  it("keeps the look in the browser and starts on the current one (covers UI-NEXT-001)", () => {
    const kept = new Map<string, string>();
    const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
    expect(readLook(store)).toBe("current");
    writeLook(store, "new");
    expect(kept.get(LOOK_KEY)).toBe("new");
    expect(readLook(store)).toBe("new");
    expect(readLook(undefined)).toBe("current");
    expect(readLook({ getItem: () => { throw new Error("blocked"); }, setItem: () => {} })).toBe("current");
    expect(tabForLook("tilt", "current")).toBe(storyTab("prices", 1));
    expect(tabForLook("tiltdep", "current")).toBe(storyTab("depreciation", 1));
    expect(tabForLook("whatif", "current")).toBe("whatif");
    expect(tabForLook(storyTab("opex", 2), "new")).toBe(storyTab("opex", 2));
    expect(renderToStaticMarkup(createElement(LookButton, { look: "new", set: () => {} }))).toContain("Current look");
    expect(renderToStaticMarkup(createElement(LookButton, { look: "current", set: () => {} }))).toContain("New look");
  });

  it("reaches every page of the current look from nine places and the settings menu (covers UI-NEXT-002)", () => {
    expect(PLACES.map((p) => p.name)).toEqual(["Home", "Passengers", "Costs", "Assets", "Capital plan", "Revenue", "Prices", "Compare", "Pack"]);
    const reached = new Set([...PLACES.flatMap((p) => p.items), ...GEAR_PAGES].map((i) => (i.kind === "topic" ? `topic:${i.id}` : i.page)));
    for (const s of SCREENS) for (const i of s.items) if (i.kind !== "downloads") expect(reached).toContain(i.kind === "topic" ? `topic:${i.id}` : i.page);
    for (const p of PLACES) for (const i of p.items) expect(placeOf(itemTab(i))).toEqual({ place: p, item: i });
    expect(placeOf("ds:opex_forecast")?.place.id).toBe("costs");
    expect(placeOf("settings")).toBeNull();
    const nav = renderToStaticMarkup(createElement(PlacesNav, { tab: storyTab("wacc", 1), open: () => {} }));
    expect(nav).toMatch(/aria-current="page"[^>]*>Revenue</);
    expect(nav).not.toContain("aria-haspopup");
    const head = renderToStaticMarkup(createElement(PlaceHead, { tab: storyTab("disposals", 1), open: () => {} }));
    for (const name of ["Asset base", "Depreciation", "Tilted depreciation", "Revaluation", "Disposals", "Useful lives", "Remaining lives"]) expect(head).toContain(`>${name}<`);
  });

  it("draws the model as a flow of live charts (covers UI-NEXT-003)", () => {
    const c = homeCharts(results, pick)!;
    const i = c.years.indexOf("FY2030");
    expect(c.passengers.map((s) => s.name)).toEqual(["Minimal capex", "Last plan"]);
    expect(c.passengers[0]!.values[i]).toBeCloseTo(byYear(results["input:traffic"], pick.version, "Passengers").get("FY2030")! / 1e6, 9);
    expect(c.costs[0]!.values[i]).toBeCloseTo(byYear(results.opex_forecast, pick.version, "Amount").get("FY2030")! / 1000, 9);
    expect(c.average[0]!.values[i]).toBeCloseTo(prices(results.average_price, pick.version).get("FY2030")!, 9);
    expect(c.prices.length).toBeGreaterThan(1);
    expect(c.comparedPrices.map((s) => s.name)).toEqual(c.prices.map((s) => s.name));
    const html = renderToStaticMarkup(createElement(NextHome, { name: "Ridgeway", results, pick, go: () => {}, shown: (t: string) => t !== "airports" }));
    for (const n of ["Passengers", "Costs", "Assets", "Capital plan", "Revenue needed", "Prices", "Scenarios", "What changed", "What if", "Pack"]) expect(html).toContain(`>${n}<`);
    // Every small pill of the current Home is under its chart, with the same name and page.
    const pills = Object.values(HOME_PILLS).flat();
    for (const b of HOME_BOXES.filter((x) => x.kind === "pill")) {
      expect(pills).toContainEqual({ name: b.label, tab: homeTab(b.opens), icon: b.icon });
      expect(html).toContain(`<span>${b.label}</span>`);
    }
    for (const x of pills) expect(placeOf(x.tab)).not.toBeNull();
    expect(html).not.toContain("Other airports");
    expect(html).toContain("stroke-dasharray");
    expect(html).not.toContain("NaN");
    expect(homeCharts({}, pick)).toBeNull();
  });

  it("gives a topic one chart with thumbnails, and leaves the current page as it was (covers UI-NEXT-004)", () => {
    const south = southlakeResults();
    const next = { card: createElement("p", null, "the card"), editData: () => {} };
    const html = renderPage("traffic", 1, south, undefined, [], { next });
    expect(html).toContain("the card");
    for (const word of [">Table<", ">Edit data<", ">Change<", ">Add to pack<", "All charts", ">Dashed line<", ">Side by side<", ">Difference<", ">Every scenario<"]) expect(html).toContain(word);
    expect(html).toContain("next-thumb on");
    expect(html).not.toContain("lab-strip");
    const current = renderPage("traffic", 1, south);
    expect(current).not.toContain("next-");
    expect(current).toContain("Change this chart");
    // The chart leaves room for the row under it.
    expect(chartSize(1000, 800, { share: 0.56 }).height).toBeLessThan(chartSize(1000, 800).height);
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
});
