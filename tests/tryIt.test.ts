/** Try it on Passengers (UI-TRY-001 to 004). */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { actualYears } from "../src/app/actuals.js";
import { TryActions, TryIt } from "../src/app/components/next/TryIt.js";
import { bundledAppState } from "../src/app/southlake.js";
import { itemTab, PLACES } from "../src/app/next.js";
import { canTryIt, growthOf, periodChanges, pricedYears, readGrowth, setGrowth, shiftGrowth, trialBase, trialMix, trialName, trialPassengers } from "../src/app/tryIt.js";
import { modelNodes } from "../src/calc/registry.js";
import { mixState } from "../src/calc/versions.js";
import { Engine } from "../src/engine/engine.js";
import { runMix } from "../src/engine/mix.js";
import { applyEdit, KeptOptionSchema, toModelState } from "../src/state/app.js";

const VERSION = "Minimal capex";
const app = bundledAppState("ridgeway");
const { model, raw } = toModelState(app);
const engine = new Engine(modelNodes(model.datasets));
engine.run(model);
const average = engine.result("average_price");
const actuals = actualYears(raw)["input:traffic"]!;
const base = trialBase(model, VERSION, average, actuals)!;
const TYPED = { 2027: 5, 2028: 4, 2029: 3, 2030: 3, 2031: 3 };

describe("Try it on Passengers", () => {
  it("is on Passengers alone, with a box for each forecast year (covers UI-TRY-001)", () => {
    const pages = PLACES.flatMap((p) => p.items.map((i) => [i.name, canTryIt(itemTab(i))] as const));
    expect(pages.filter(([, on]) => on).map(([name]) => name)).toEqual(["Passengers"]);
    expect(base.years[0]).toBe(2026);
    expect(base.open).toEqual(base.years);
    // With FY2027 an actual year, the boxes start after it.
    const later = trialBase(model, VERSION, average, [...actuals, "FY2026", "FY2027"])!;
    expect(later.years[0]).toBe(2027);
    expect(later.open[0]).toBe(2028);
    expect(trialBase(model, "No such scenario", average, actuals)).toBeNull();
  });

  it("stacks up over the figure and down under it on a phone, in narrow years (covers UI-TRY-001)", () => {
    const source = readFileSync("src/app/components/next/TryIt.tsx", "utf8"), css = readFileSync("src/app/components/next/tryIt.css", "utf8");
    const up = source.indexOf("up half a point"), box = source.indexOf("<input", up), down = source.indexOf("down half a point");
    expect(up).toBeGreaterThan(0);
    expect(box).toBeGreaterThan(up);
    expect(down).toBeGreaterThan(box);
    const phone = css.slice(css.indexOf("@media (max-width: 899px)"));
    expect(phone).toMatch(/\.try-year \{[^}]*width: 50px/);
    expect(phone).not.toContain("grid-template-columns");
  });

  it("puts the years' boxes in one strip on a computer, the % on the row's name (covers UI-TRY-001)", () => {
    const source = readFileSync("src/app/components/next/TryIt.tsx", "utf8"), css = readFileSync("src/app/components/next/tryIt.css", "utf8");
    expect(source).toContain("Growth %");
    expect(source).toContain("width: each + 1 }");
    expect(css).toMatch(/\n\.try-year input \{[^}]*padding: 0;[^}]*border-radius: 0;/);
  });

  it("reads a typed %, keeps it in range and drops a year put back to its own (covers UI-TRY-001)", () => {
    expect(["5", "4.5%", " -2 % ", "−1", "3,5"].map(readGrowth)).toEqual([5, 4.5, -2, -1, 3.5]);
    expect(["", "-", "lots", "5%%", "1e3"].map(readGrowth)).toEqual([null, null, null, null, null]);
    expect(growthOf(base, {}, 2027)).toBe(5.1);
    expect(setGrowth(base, {}, 2027, 5.1)).toEqual({});
    expect(setGrowth(base, { 2027: 3 }, 2027, 5.1)).toEqual({});
    expect(setGrowth(base, {}, 2027, 900)).toEqual({ 2027: 100 });
    const up = shiftGrowth(base, { 2028: 2 }, 1);
    expect(Object.keys(up).length).toBe(base.open.length);
    expect([up[2027], up[2028]]).toEqual([6.1, 3]);
    expect(shiftGrowth(base, shiftGrowth(base, {}, 1), -1)).toEqual({});
  });

  it("runs as What if does, the passengers drawn being the engine's, and leaves the model alone (covers UI-TRY-002)", () => {
    expect(trialMix(VERSION, {})).toBeNull();
    const before = JSON.stringify(model.datasets.traffic);
    const mix = trialMix(VERSION, TYPED)!;
    const run = runMix(engine, model, mix, mixState), tried = pricedYears(run.results.average_price, run.label);
    expect(JSON.stringify(model.datasets.traffic)).toBe(before);
    trialPassengers(base, TYPED).forEach((v, i) => expect(Math.abs(v / tried.find((p) => p.fy === base.years[i])!.passengers - 1)).toBeLessThan(1e-4));
    const saved = pricedYears(average, VERSION), changes = periodChanges(saved, tried, "price");
    expect(changes.map((c) => c.period)).toEqual(["PSE4", "PSE5", "PSE6"]);
    // PSE4's prices are set, so only the later ones rise with fewer passengers.
    expect(changes.map((c) => Math.round((c.to! - c.from) * 100) / 100 + 0)).toEqual([0, 1.19, 0.96]);
    expect(periodChanges(saved, null, "revenue")[0]!.to).toBeNull();
  }, 60_000);

  it("draws the cause then the effect, on the same years, grey as saved (covers UI-TRY-003)", () => {
    const html = renderToStaticMarkup(createElement(TryIt, { model, version: VERSION, average, actuals, growth: TYPED, setGrowth: () => {}, runMixes: (async () => ({ runs: [] })) as never }));
    expect(html.indexOf("What you change")).toBeLessThan(html.indexOf("try-arrow"));
    expect(html.indexOf("try-arrow")).toBeLessThan(html.indexOf("What it does"));
    expect(html.match(/class="try-year"/g)!.length).toBe(base.open.length);
    expect(html.match(/class="changed"/g)!.length).toBe(5);
    const css = readFileSync("src/app/components/next/tryIt.css", "utf8");
    expect(css).toMatch(/\.try-it \{[^}]*grid-template-columns: minmax\(0, 1fr\) 34px minmax\(0, 1fr\)/);
    expect(css).toMatch(/max-width: 899px[\s\S]*\.try-it \{ display: flex; flex-direction: column; \}/);
  });

  it("keeps the trial as a scenario of its own, priced as tried (covers UI-TRY-004)", () => {
    expect(trialName(VERSION, [`${VERSION}, my passengers`])).toBe(`${VERSION}, my passengers 2`);
    const name = "Slower growth", mix = trialMix(VERSION, TYPED, name)!;
    const kept = applyEdit(app, { kind: "keepOption", option: KeptOptionSchema.parse({ name, base: VERSION, mix }) }, "2026-12-31T00:00:00Z");
    const again = toModelState(kept).model, e = new Engine(modelNodes(again.datasets));
    e.run(again);
    const tried = runMix(engine, model, mix, mixState);
    expect(pricedYears(e.result("average_price"), name)).toEqual(pricedYears(tried.results.average_price, tried.label));
    const buttons = (keep: null | (() => null)) => renderToStaticMarkup(createElement(TryActions, { on: true, changed: true, toggle: () => {}, reset: () => {}, keep, suggest: () => "x" }));
    expect(buttons(() => null)).toContain("Keep");
    expect(buttons(null)).not.toContain("Keep");
  }, 120_000);
});
