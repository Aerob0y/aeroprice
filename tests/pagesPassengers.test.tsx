/** The Passengers page (UI-PG-PAX-001 to 008), on Ridgeway Alpine run through the engine. */
import { readFileSync } from "node:fs";
import { renderToStaticMarkup as html } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { actualYears } from "../src/app/actuals.js";
import { PassengersPage } from "../src/app/components/pages/PassengersPage.js";
import { drawnYears, grown, growthRates, packChart, passengerFact, passengerSeries, triedRates, yearSums, YOURS } from "../src/app/pages/passengers.js";
import { emptyTrial, pricedPeriods, trialMix, type Trial } from "../src/app/pages/trial.js";
import type { Workspace } from "../src/app/pages/workspace.js";
import { bundledAppState } from "../src/app/southlake.js";
import { pricedYears, shiftGrowth, TRIAL, trialBase } from "../src/app/tryIt.js";
import { modelNodes } from "../src/calc/registry.js";
import { mixState } from "../src/calc/versions.js";
import { ChartSpec } from "../src/contracts/chart.js";
import { Engine } from "../src/engine/engine.js";
import { runMix } from "../src/engine/mix.js";
import { toModelState } from "../src/state/app.js";

const SHOWN = "Minimal capex", OTHER = "Last plan", DOWN = "Major negative growth";
const { model, raw } = toModelState(bundledAppState("ridgeway")), engine = new Engine(modelNodes(model.datasets));
engine.run(model);
const traffic = engine.result("input:traffic"), average = engine.result("average_price"), actuals = actualYears(raw)["input:traffic"]!;
const base = trialBase(model, SHOWN, average, actuals)!, periods = pricedPeriods(average, SHOWN), years = drawnYears(periods, traffic, SHOWN);
const pick = { shown: SHOWN, against: OTHER, names: { shown: SHOWN, against: OTHER } }, sums = (v: string) => yearSums(traffic, v, "Passengers", years);
const near = (a: readonly (number | null)[], b: readonly (number | null)[]) => a.forEach((v, i) => expect(v!).toBeCloseTo(b[i]!, 6));
const ws = (over: Partial<Workspace> = {}): Workspace => ({ results: { "input:traffic": traffic, average_price: average }, model, raw, shown: SHOWN, against: OTHER, nameOf: (s: string) => s, periods, trial: emptyTrial, setTrial: () => undefined, tried: { results: null, busy: false, error: null }, ctx: { actualYears: { "input:traffic": actuals } }, readOnly: false, presenting: false, ...over }) as unknown as Workspace;
const page = (over?: Partial<Workspace>) => html(<PassengersPage ws={ws(over)} />), text = (s: string) => s.replace(/<[^>]+>/g, "").replace(/\u00a0/g, " ");
const css = readFileSync("src/app/components/pages/passengers.css", "utf8"), source = readFileSync("src/app/components/pages/PassengersPage.tsx", "utf8");

describe("Passengers", () => {
  it("opens with the forecast in one sentence (covers UI-PG-PAX-001)", () => {
    expect(text(page())).toContain("2.40 million passengers in FY26, rising to 3.88 million by FY38, 1.12 million more than Last plan.");
    expect(text(page({ against: null }))).toContain("rising to 3.88 million by FY38.");
    expect(passengerFact(years, sums(DOWN), sums(SHOWN))).toMatchObject({ to: { how: "falling to" }, gap: { way: "fewer" } });
    expect(passengerFact(["FY2026", "FY2027"], [80_000, 90_400], [80_000, null])).toEqual({ from: { year: "FY2026", value: "80.0" }, to: { year: "FY2027", value: "90.4", how: "rising to" }, unit: "thousand", gap: null });
    // The gap is that of the figures as they are written: 3.00 less 2.00.
    expect(passengerFact(["FY2026"], [3_004_999], [1_995_001])).toMatchObject({ to: null, gap: { value: "1.00", way: "more" } });
    expect(passengerFact(years, [null], null)).toBeNull();
  });

  it("draws the engine's passengers, and the trial's once a growth is changed (covers UI-PG-PAX-002)", () => {
    const own = pricedYears(average, SHOWN).map((p) => p.passengers);
    expect(years).toHaveLength(13);
    near(sums(SHOWN), own);
    const trial: Trial = { ...emptyTrial, growth: { ...shiftGrowth(base, {}, 1), 2030: -3.5 } }, mine = grown(base, trial.growth, years)!;
    const run = runMix(engine, model, trialMix(model, SHOWN, trial)!, mixState).results.average_price!, tried = pricedYears(run, TRIAL).map((p) => p.passengers);
    // The engine rounds no passenger away: a person or so apart at most.
    mine.forEach((v, i) => expect(Math.abs(v! - tried[i]!)).toBeLessThan(2));
    expect(passengerSeries(traffic, pick, years, "total", mine, 1e6).map((s) => [s.name, s.role])).toEqual([[SHOWN, "shown"], [OTHER, "against"], [YOURS, "trial"]]);
    expect(grown(base, {}, years)).toBeNull();
    expect(page({ trial: { ...emptyTrial, costs: 5 } })).not.toContain(YOURS);
    expect(page({ trial })).toContain(YOURS);
  });

  it("cuts by market and airline, the parts adding up (covers UI-PG-PAX-003)", () => {
    for (const cut of ["market", "airline"] as const) {
      const series = passengerSeries(traffic, pick, years, cut, sums(SHOWN), 1e6), parts = series.filter((s) => s.role === "part");
      expect(parts.length).toBeGreaterThan(1);
      near(years.map((_, i) => parts.reduce((a, s) => a + (s.values[i] ?? 0), 0)), sums(SHOWN).map((v) => v! / 1e6));
      expect(series.slice(-2).map((s) => s.role)).toEqual(["against", "trial"]);
    }
    expect(text(page())).toMatch(/Total.*Market.*Airline/);
  });

  it("has a box under each year, standing out once changed with the scenario's own under it (covers UI-PG-PAX-004)", () => {
    const out = page(), changed = page({ trial: { ...emptyTrial, growth: { 2030: 12 } } });
    expect(out.match(/aria-label="Passenger growth in FY\d\d, %"/g)).toHaveLength(base.open.length);
    expect(out).toContain('value="5.3%"');
    expect(out).not.toContain("pg-pax-changed");
    expect(changed.match(/pg-pax-changed/g)).toHaveLength(1);
    expect(changed).toMatch(/class="pg-pax-changed"[^>]*value="12\.0%".*?class="pg-pax-was"><span class="pg-unseen">was <\/span>4\.5%/);
    for (const key of ["ArrowUp", "ArrowDown", "Escape", "up half a point", "down half a point"]) expect(source).toContain(key);
    // The plus and minus are a phone's.
    expect(css).toMatch(/\.pg-pax-step \{ display: none; \}[\s\S]*max-width: 699px[\s\S]*\.pg-pax-step[^{]*\{ display: block;[^}]*height: 44px/);
    // The table in the chart's place keeps the boxes: they are the figure's own rows.
    expect(source).toMatch(/under=\{boxes\}/);
    expect(changed).toMatch(/class="pg-under-row"><span>Growth<\/span>.*class="pg-under-row"><span>Was<\/span>/);
  });

  it("moves every year by a point (covers UI-PG-PAX-005)", () => {
    const up = shiftGrowth(base, {}, 1);
    expect(Object.keys(up)).toHaveLength(base.open.length);
    expect(shiftGrowth(base, up, -1)).toEqual({});
    expect(page()).toMatch(/aria-label="Growth every year".*>−1%<.*>\+1%</);
    expect(source).toMatch(/shiftGrowth\(base, growth, -1\)[\s\S]*shiftGrowth\(base, growth, 1\)/);
  });

  it("has growth and flights small, growth the same as in the boxes (covers UI-PG-PAX-006)", () => {
    const rates = growthRates(traffic, SHOWN, years);
    near(rates, base.own);
    expect(triedRates(rates, { 2030: 12 }, years, base)[years.indexOf("FY2030")]).toBe(12);
    expect(growthRates(traffic, SHOWN, ["FY1990"])).toEqual([null]);
    for (const t of ["Growth each year", "Flights"]) expect(page()).toContain(`aria-label="Show ${t} large"`);
    // One function draws each figure of the page, so the boxes come with whichever is large.
    expect(source.match(/under=\{boxes\}/g)).toHaveLength(1);
    expect(source.match(/render: \(small\) => figure\(/g)).toHaveLength(3);
  });

  it("is as tall as the page's area, and its years slide inside the card (covers UI-PG-PAX-007)", () => {
    expect(css).toMatch(/\.pg-pax \{[^}]*height: calc\(var\(--pg-h, 100vh\) - 40px\)/);
    // Thirteen years at 38px fit a computer's card; at a thumb's 54px they slide in the figure's own box.
    expect(page()).not.toContain("pg-slides");
    expect(page({ phone: true })).toContain('class="pg-slide pg-slides"');
    expect(source).toMatch(/startAt=\{canType \? Math\.max\(0, years\.indexOf\(`FY\$\{base\.open\[0\]\}`\)\)/);
  });

  it("draws with nothing compared, no prices or no traffic, and packs the standard chart (covers UI-PG-PAX-008)", () => {
    expect(page({ against: null })).not.toContain("against");
    const unpriced = page({ results: { "input:traffic": traffic }, periods: [] });
    expect(unpriced).toContain("Passengers");
    expect(unpriced).not.toContain("pg-pax-year");
    expect(text(page({ results: {}, periods: [], shown: "Nobody", against: null }))).toContain("No figures");
    const chart = packChart("x", "Passengers", { node: "input:traffic", measure: "Passengers", series: "Market" }, pick, years);
    expect(ChartSpec.parse(chart)).toMatchObject({ node: "input:traffic", x: "FY", series: "Market", baseline: OTHER, filters: { Version: [SHOWN], FY: years } });
    expect(packChart("x", "P", { node: "input:traffic", measure: "Passengers", series: null }, { ...pick, against: null }, years).baseline).toBeUndefined();
    expect(source).toContain("!ws.readOnly && !ws.presenting");
  });
});
