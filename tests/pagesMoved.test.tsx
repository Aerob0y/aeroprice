/** The What moved it page (UI-PG-MOVED-001 to 006, UI-PG-PRICE-008), on Ridgeway Alpine. */
import { renderToStaticMarkup as html } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MovedPage } from "../src/app/components/pages/MovedPage.js";
import { mostMoved, periodPairs, periodPrice, periodSteps, scenarioSteps, wentIn } from "../src/app/pages/moved.js";
import { priceParts, receiptLines } from "../src/app/pages/price.js";
import { answerRows, emptyTrial, priceGap, pricedPeriods } from "../src/app/pages/trial.js";
import { bridgeName } from "../src/app/pages/words.js";
import type { Workspace } from "../src/app/pages/workspace.js";
import { bundledAppState } from "../src/app/southlake.js";
import { modelNodes } from "../src/calc/registry.js";
import { mixState } from "../src/calc/versions.js";
import { Engine } from "../src/engine/engine.js";
import { runMix } from "../src/engine/mix.js";
import { versionedDatasets } from "../src/graphing/bridge.js";
import { bridgeMixes, bridgeSteps, bridgeValue } from "../src/graphing/pricingBridge.js";
import { toModelState } from "../src/state/app.js";

const SHOWN = "Major redevelopment", OTHER = "Last plan";
const { model, raw } = toModelState(bundledAppState("ridgeway")), engine = new Engine(modelNodes(model.datasets));
engine.run(model);
const results = Object.fromEntries(["average_price", "prices", "price_build_up", "opex_forecast", "input:capex", "timegrid"].flatMap((id) => { const t = engine.result(id); return t ? [[id, t]] : []; }));
const average = results.average_price, periods = pricedPeriods(average, SHOWN), answer = answerRows(average, SHOWN, null, OTHER);
const versioned = versionedDatasets(model.datasets), steps = bridgeSteps(versioned.filter((d) => d !== "pricings"));
const runs = bridgeMixes(OTHER, SHOWN, steps).map((m) => runMix(engine, model, m, mixState));
const workspace = (w: Partial<Workspace> = {}): Workspace => ({
  results, model, raw, shown: SHOWN, against: OTHER, nameOf: (n: string) => n, periods, trial: emptyTrial, setTrial: () => {}, tried: { results: null, busy: false, error: null }, want: () => () => {}, answer,
  keep: null, keeping: null, suggestName: () => "x", apply: () => {}, applyAll: () => null, undo: null, go: () => {}, pack: () => {}, ctx: { versioned, runMixes: () => new Promise(() => {}) } as never, phone: false, readOnly: false, presenting: false, busy: false, source: "", step: 0, barred: null, period: null, pickPeriod: () => undefined, hold: null, setHold: () => undefined, ...w,
});
const words = (s: string) => s.replace(/<svg.*?<\/svg>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const cents = (v: number) => Math.round(v * 100), gapOf = (a: number, b: number) => cents(priceGap(a, b));

describe("What moved it", () => {
  it("compares the scenarios, or the periods alone with nothing compared (covers UI-PG-MOVED-001)", () => {
    const both = html(<MovedPage ws={workspace()} />), alone = html(<MovedPage ws={workspace({ against: null })} />);
    expect(both).toMatch(/aria-pressed="true">From Last plan to Major redevelopment<.*aria-pressed="false">One period and the next</);
    expect(words(both)).toContain("From Last plan to Major redevelopment");
    expect(alone).not.toContain('aria-label="Compare"');
    expect(words(alone)).toMatch(/PSE4 to PSE5.*From PSE\d to PSE\d \$ per passenger, Major redevelopment/);
  });

  it("has a tile for each move and opens on the largest (covers UI-PG-MOVED-002)", () => {
    expect(mostMoved([1, -3, 3, 2], (v) => v)).toBe(-3);
    expect(mostMoved([], () => 0)).toBeUndefined();
    const page = words(html(<MovedPage ws={workspace()} />));
    for (const r of answer) { const g = priceGap(r.against!, r.shown); expect(page).toContain(`${g > 0 ? "+" : "−"}$${Math.abs(g).toFixed(2)} $${r.against!.toFixed(2)} to $${r.shown.toFixed(2)}`); }
    const most = mostMoved(answer, (r) => priceGap(r.against!, r.shown))!;
    expect(html(<MovedPage ws={workspace()} />)).toMatch(new RegExp(`data-picked="true"[^>]*><span[^>]*><b>${most.period}`));
    expect(periodPairs(answer).map((p) => p.key)).toEqual(["PSE4 to PSE5", "PSE5 to PSE6"]);
  });

  it("steps with the classic bridge's runs, each priced over the period (covers UI-PG-MOVED-003)", () => {
    for (const r of answer) {
      const years = periods.find((p) => p.period === r.period)!.years;
      expect(Number(periodPrice(average, SHOWN, years))).toBeCloseTo(r.shown, 9);
      const list = scenarioSteps(average, runs, steps, OTHER, SHOWN, years)!, mid = runs.map((x) => Number(periodPrice(x.results.average_price, null, years)));
      // The first input swapped is passengers, by the first run alone.
      expect(Math.abs((list.find((s) => s.id === "traffic")?.value ?? 0) - (mid[0]! - r.against!))).toBeLessThan(0.0151);
    }
    // For one year it is the classic bridge's own figure.
    expect(Number(periodPrice(runs[0]!.results.average_price, null, ["FY2029"]))).toBeCloseTo(Number(bridgeValue(runs[0]!.results, { kind: "average", fy: "FY2029" }, null)), 9);
    expect(periodPrice(average, SHOWN, ["FY2029", "FY1999"])).toBeNull();
    expect(periodPrice(undefined, SHOWN, ["FY2029"])).toBeNull();
    expect(scenarioSteps(average, runs.map(() => ({ results: {} })), steps, OTHER, SHOWN, ["FY2029"])).toBeNull();
  });

  it("adds from one price to the other to the cent, and says when it cannot yet (covers UI-PG-MOVED-004)", () => {
    for (const r of answer) {
      const list = scenarioSteps(average, runs, steps, OTHER, SHOWN, periods.find((p) => p.period === r.period)!.years)!;
      expect(list.reduce((a, s) => a + cents(s.value), 0)).toBe(gapOf(r.against!, r.shown));
      expect(list.every((s) => cents(s.value) !== 0)).toBe(true);
    }
    const list = scenarioSteps(average, runs, steps, OTHER, SHOWN, periods[1]!.years)!;
    expect(list.find((s) => s.id === "traffic")).toMatchObject({ name: "Passengers", page: "pg:passengers" });
    expect(list.find((s) => s.id === "capex")).toMatchObject({ name: "Projects (capex)", page: "pg:projects" });
    expect(words(html(<MovedPage ws={workspace()} />))).toContain("Working out the steps…");
    expect(html(<MovedPage ws={workspace()} />)).toMatch(/aria-label="From Last plan to Major redevelopment: Last plan \$[\d.]+, Major redevelopment \$/);
    expect(words(html(<MovedPage ws={workspace({ ctx: {} as never })} />))).toContain("The steps could not be worked out");
  });

  it("names the step of every other input by what it swaps (covers UI-PG-MOVED-003)", () => {
    expect(bridgeName({ id: "other", datasets: ["other_revenue"] }).name).toBe("Other income");
    expect(bridgeName({ id: "other", datasets: ["other_revenue", "parameters"] }).name).toBe("Other inputs");
    expect(bridgeName({ id: "opex", datasets: ["opex"] })).toMatchObject({ name: "Running costs", term: "opex" });
  });

  it("steps between periods by the receipt's parts (covers UI-PG-MOVED-005)", () => {
    const parts = priceParts(results, SHOWN, "kind")!, years = (p: string) => periods.find((x) => x.period === p)!.years;
    for (const { from, to } of periodPairs(answer)) {
      const list = periodSteps(parts, from, years(from.period), to, years(to.period))!;
      expect(list.reduce((a, s) => a + cents(s.value), 0)).toBe(gapOf(from.shown, to.shown));
      const line = (r: typeof from) => receiptLines(parts, { shown: r.shown, against: null }, null, years(r.period), "kind")!.find((l) => l.id === "Opex")!.value;
      expect(cents(list.find((s) => s.id === "Opex")!.value)).toBe(gapOf(line(from), line(to)));
      expect(list[0]).toMatchObject({ name: "Running costs (opex)", page: "pg:costs" });
    }
    expect(periodSteps(null, answer[0]!, [], answer[1]!, [])).toBeNull();
  });

  it("stands what went in beside it (covers UI-PG-MOVED-006)", () => {
    const list = wentIn(results, SHOWN, OTHER);
    expect(list.map((f) => f.title)).toEqual(["Passengers", "Running costs (opex)", "Projects (capex)"]);
    for (const f of list) expect(f.series.map((s) => [s.name, s.role])).toEqual([[SHOWN, "shown"], [OTHER, "against"]]);
    const at = (rows: readonly Record<string, unknown>[], col: string) => rows.filter((r) => r.Version === SHOWN && r.FY === "FY2029").reduce((a, r) => a + Number(r[col]), 0);
    const i = list[0]!.x.indexOf("FY2029");
    expect(list[0]!.series[0]!.values[i]).toBeCloseTo(at(average!.rows, "Passengers") / 1e6, 9);
    expect(list[1]!.series[0]!.values[i]).toBeCloseTo(at(results.opex_forecast!.rows, "Amount") / 1e3, 9);
    expect(html(<MovedPage ws={workspace()} />)).toContain('aria-label="Show Projects (capex) large"');
    expect(html(<MovedPage ws={workspace({ against: null })} />)).not.toContain("Show Projects");
  });

  it("still draws with no prices, or one period (covers UI-PG-PRICE-008)", () => {
    const none = { results: {}, periods: [], answer: [] };
    for (const against of [OTHER, null]) expect(words(html(<MovedPage ws={workspace({ ...none, against })} />))).toContain("Major redevelopment has no prices yet.");
    expect(words(html(<MovedPage ws={workspace({ against: "Gone", answer: answerRows(average, SHOWN, null, "Gone") })} />))).toContain("Gone has no price for these years.");
    expect(words(html(<MovedPage ws={workspace({ against: null, answer: answer.slice(0, 1), periods: periods.slice(0, 1) })} />))).toContain("Major redevelopment has one pricing period.");
  });
});
