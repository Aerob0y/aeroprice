/**
 * Rules added after an independent review of the pages UI (UI-PG-056, 058, 060 to 062, UI-PG-RULE-020): figures that must agree
 * with each other whatever the scenario is or is called. Run on Ridgeway Alpine.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PeriodAnswer } from "../src/app/components/pages/Answer.js";
import { CAUSE, centsOf, colours, dollars, drawFigure, figureKey, figureTable, readAt, seriesNames, tableCsv, toCent, type FigureData } from "../src/app/pages/figure.js";
import { projectRows, withChange } from "../src/app/pages/projects.js";
import { nextVisit, stillBehind, stillLast, visitBack } from "../src/app/pages/rules.js";
import { aloneMix, cannotTry, COULD_NOT_PRICE, emptyTrial, plainError, priceGap, priceStep, pricesAlone, setProject, trialMix } from "../src/app/pages/trial.js";
import { bundledAppState } from "../src/app/southlake.js";
import { modelNodes } from "../src/calc/registry.js";
import { mixState } from "../src/calc/versions.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { runMix } from "../src/engine/mix.js";
import { projectRegister } from "../src/graphing/projectRegister.js";
import { applyEdit, toModelState, type AppState } from "../src/state/app.js";

const A = "Minimal capex", OUT = "Major high growth", RUNWAY = "2.1.01 Runway and taxiway strengthening";
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
function priced(app: AppState) {
  const { model } = toModelState(app), engine = new Engine(modelNodes(model.datasets));
  expect(engine.run(model).errors).toEqual({});
  return { model, engine, average: engine.result("average_price") as Table, alone: (version: string) => runMix(engine, model, aloneMix(version), mixState).results.average_price };
}

describe("a price as it is written", () => {
  it("goes through one conversion, so a change is the difference of the two prices written (covers UI-PG-060)", () => {
    // A half goes away from nothing, from the figure as it is written in decimal: 1.005 is $1.01 in every browser.
    expect([15.834968, 15.836003, 1.005, -1.005, 0.285, 2.675, 0.004, -0.004].map(centsOf)).toEqual([1583, 1584, 101, -101, 29, 268, 0, 0]);
    expect([1.005, -0.004, -1234.5, 0.285].map(dollars(2))).toEqual(["$1.01", "$0.00", "−$1,234.50", "$0.29"]);
    expect([dollars(0)(1234567.5), dollars(1)(-0.04), toCent(2.675)]).toEqual(["$1,234,568", "$0.0", 2.68]);
    // A cent's move is a cent, however little moved it: the price does not say "No change" and then show another price.
    expect([priceStep(15.834968, 15.836003), priceStep(15.831, 15.834), priceStep(19.463, 20.006), priceGap(20.96, 19.46)]).toEqual([0.01, 0, 0.55, -1.5]);
    const written = (v: number) => Math.round(Number(dollars(2)(v).replace(/[$,]/g, "").replace("−", "-")) * 100);
    for (let i = 0; i < 4000; i++) {
      const from = 15 + i * 0.001237, to = from + ((i % 41) - 20) * 0.00049;
      expect(Math.round(priceStep(from, to) * 100), `${from} to ${to}`).toBe(written(to) - written(from));
    }
    // The panel says what the two prices it shows say.
    const row = { period: "PSE4", years: "FY2026 to FY2028", shown: 15.834968, tried: 15.836003, against: null };
    const panel = text(renderToStaticMarkup(createElement(PeriodAnswer, { row, against: null, trial: true })));
    expect(panel).toContain("+$0.01");
    expect(panel).toMatch(/\$15\.83.*\$15\.84/);
    expect(panel).not.toContain("No change");
    expect(text(renderToStaticMarkup(createElement(PeriodAnswer, { row: { ...row, tried: 15.834 }, against: null, trial: true })))).toContain("No change");
  });
});

describe("a figure's series", () => {
  const fig: FigureData = {
    title: "The price each year", unit: "$ per passenger", x: ["FY2028", "FY2029"], fmt: dollars(2),
    series: [{ name: "Your changes", role: "shown", kind: "line", values: [10, 11] }, { name: "Your changes", role: "trial", values: [12, 13] }, { name: "Last plan", role: "against", values: [9, 9.5] }],
  };
  it("are told apart by what they are, never by name: a scenario may be called what the trial is (covers UI-PG-061)", () => {
    expect(seriesNames(fig)).toEqual(["Your changes", "Your changes (being tried)", "Last plan"]);
    // Where no two share a name, nothing is added to any.
    expect(seriesNames({ series: [{ name: "Minimal capex", values: [] }, { name: "Your changes", role: "trial", values: [] }] })).toEqual(["Minimal capex", "Your changes"]);
    // Each reads its own figure at a year: before, both read the first of that name.
    const read = Object.fromEntries(readAt(fig, 1).map((k) => [k.name, k.value]));
    expect(read).toEqual({ "Your changes": 11, "Your changes (being tried)": 13, "Last plan": 9.5 });
    expect(Object.fromEntries(figureKey(fig).items.map((k) => [k.name, k.value]))).toEqual(read);
    // And each has its own colour, in the key and in the drawing.
    const colour = colours(fig), [shown, trial] = fig.series;
    expect([colour.get(trial!), colour.get(shown!) === colour.get(trial!)]).toEqual([CAUSE, false]);
    const lines = drawFigure(fig, 900, 400).marks.flatMap((m) => (m.k === "path" && m.series === "Your changes" ? [m.stroke] : []));
    expect([lines.length, new Set(lines).size, lines.includes(CAUSE)]).toEqual([2, 2, true]);
    expect(new Set(figureKey(fig).items.map((k) => k.color)).size).toBe(3);
    // The table and the numbers downloaded name them apart too.
    expect(figureTable(fig).rows.map((r) => [r.name, ...r.values])).toEqual([["Your changes", 10, 11], ["Your changes (being tried)", 12, 13], ["Last plan", 9, 9.5]]);
    expect(tableCsv(figureTable(fig))).toContain("Your changes,10,11\nYour changes (being tried),12,13\n");
  });
});

describe("what is taken away from a page", () => {
  it("says over the numbers what they are and where they came from (covers UI-PG-056)", () => {
    const table = { title: "The price each year", sub: "Minimal capex against Last plan", unit: "$ per passenger", head: ["FY2028", "FY2029"], rows: [{ name: "Minimal capex", values: [15.83, null] }] };
    expect(tableCsv(table, "aeroprice, Ridgeway Alpine, engine 1.4.0").split("\n")).toEqual([
      "The price each year", '"$ per passenger, Minimal capex against Last plan"', '"aeroprice, Ridgeway Alpine, engine 1.4.0"', "", "$ per passenger,FY2028,FY2029", "Minimal capex,15.83,", "",
    ]);
    // With no source known, the title and what is compared still stand over them.
    expect(tableCsv(table).split("\n").slice(0, 4)).toEqual(["The price each year", '"$ per passenger, Minimal capex against Last plan"', "", "$ per passenger,FY2028,FY2029"]);
  });
});

describe("a scenario whose prices depend on another", () => {
  const AT = "2027-01-02T00:00:00Z", plain = bundledAppState("ridgeway");
  /** Ridgeway with "Major high growth" marked as an outturn, of the scenario it is compared with (CALC-OUT-001). */
  const outturn = (() => { const raw = plain.sources.pricings!.raw, row = raw.findIndex((r) => r[0] === OUT); return applyEdit(plain, { kind: "setCell", dataset: "pricings", row, col: raw[0]!.indexOf("Status"), value: "Outturn" }, AT); })();

  it("is known by running it alone: only a scenario that then gives its own prices can have a change tried on it (covers UI-PG-058)", () => {
    const own = priced(plain);
    // As the file comes, every scenario run alone is itself.
    for (const v of [A, OUT, "Last plan", "Major redevelopment"]) expect(pricesAlone(own.average, v, own.alone(v)), v).toBe(true);
    // Marked as an outturn, it is charged the plan's prices at first and carries what is settled: alone, it is another scenario.
    const settled = priced(outturn);
    expect(pricesAlone(settled.average, OUT, settled.alone(OUT))).toBe(false);
    expect(pricesAlone(settled.average, A, settled.alone(A))).toBe(true);
    // So a change that does nothing would have been shown as moving its price: the move is the settlement, not the change.
    const price = (t: Table | undefined, version: string) => t!.rows.filter((r) => r.Version === version).map((r) => Number(r["Average price"]));
    const full = price(settled.average, OUT), bare = price(settled.alone(OUT), "Your trial");
    expect(Math.max(...full.map((p, i) => Math.abs(p - bare[i]!)))).toBeGreaterThan(0.05);
    expect(cannotTry(settled.model.datasets.versions, OUT)).toBe(`A change cannot be tried on ${OUT} here yet. It is what happened against Major redevelopment: it is charged that scenario's prices at first, and the difference is settled between the two.`);
    // Where the model does not say why, the words are the general ones.
    expect(cannotTry(own.model.datasets.versions, A)).toBe(`A change cannot be tried on ${A} here yet. Its prices also depend on Last plan: prices already charged, or amounts settled between the two.`);
    // Prices missing, or for other years, are not the scenario either.
    expect([pricesAlone(own.average, A, undefined), pricesAlone(own.average, A, { ...own.alone(A)!, rows: own.alone(A)!.rows.slice(1) }), pricesAlone(undefined, A, own.alone(A))]).toEqual([false, false, false]);
  }, 120000);
});

describe("a change that cannot be priced", () => {
  it("is kept to whole years, and says what went wrong in words (covers UI-PG-062)", () => {
    const { model, engine } = priced(bundledAppState("ridgeway"));
    const register = projectRegister(engine.result("project_impacts"), engine.result("input:capex"), engine.result("input:asset_classes"), A, engine.result("allocation"))!;
    const row = projectRows(register, null, null, emptyTrial).find((r) => r.name === RUNWAY)!;
    // Typed as a part of a year, a project moves by the nearest whole one; under half a year it does not move.
    expect(withChange(emptyTrial, row, { later: 1.5 })).toEqual(setProject(emptyTrial, RUNWAY, { later: 2 }));
    expect(withChange(emptyTrial, row, { later: -2.4 })).toEqual(setProject(emptyTrial, RUNWAY, { later: -2 }));
    expect(withChange(emptyTrial, row, { later: 0.4 })).toEqual(emptyTrial);
    // What the engine itself says of half a year is not for a reader: it is put in words.
    let said = "";
    try { const run = runMix(engine, model, trialMix(model, A, setProject(emptyTrial, RUNWAY, { later: 1.5 }))!, mixState); said = Object.values(run.errors)[0] ?? ""; } catch (e) { said = e instanceof Error ? e.message : String(e); }
    expect(said).not.toBe("");
    expect(plainError(said)).toBe(COULD_NOT_PRICE);
    expect(COULD_NOT_PRICE).not.toMatch(/[[{"]|invalid|expected/i);
    // Words already plain are left as they are.
    for (const plain of ["The price could not be worked out", cannotTry(model.datasets.versions, A), 'There is already a scenario called "x".']) expect(plainError(plain)).toBe(plain);
    expect(plainError(null)).toBeNull();
  }, 120000);
});

describe("a rule changed as the page was left", () => {
  it("keeps what it is taken back to only while it is the model's last change (covers UI-PG-RULE-020)", () => {
    const old = { columns: [], rows: [] } as unknown as Table, newer = { ...old }, fresh = { results: { average_price: old }, file: undefined };
    const first = nextVisit(undefined, null, old, fresh), move = { steps: 1, names: { New: "Old" } };
    expect([stillLast({ step: 3 }, 3), stillLast({ step: 3 }, 4), stillLast({ step: 3 }, 2), stillLast(null, 0)]).toEqual([true, false, false, false]);
    // Come back to once its results are in: the step to take back and the figures before it are kept, and nothing waits.
    const done = visitBack(first, move, old, false);
    expect([done.steps, done.names, done.opening, done.held, stillBehind(done, old, false)]).toEqual([1, { New: "Old" }, fresh, fresh, false]);
    // Come back to while the model is still being worked out: the figures wait until it is, or until new ones are in.
    const running = visitBack(first, move, old, true);
    expect([stillBehind(running, old, true), stillBehind(running, newer, true), stillBehind(running, old, false)]).toEqual([true, false, false]);
    // A change the page saw made waits for new figures whatever the engine says meanwhile.
    const seen = nextVisit(first, move, old, fresh);
    expect([stillBehind(seen, old, false), stillBehind(seen, old), stillBehind(seen, newer, false)]).toEqual([true, true, false]);
  });
});
