/** The Projects page (UI-PG-PROJ-001 to 007), run on Ridgeway Alpine. */
import { readFileSync } from "node:fs";
import { renderToStaticMarkup as html } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProjectsPage } from "../src/app/components/pages/ProjectsPage.js";
import { changeWords, differsWords, isSmaller, opensWords, projectFact, projectFacts, projectRows, projectYears, statusesOf, totalsOf, withProjects } from "../src/app/pages/projects.js";
import { answerRows, emptyTrial, pricedPeriods, setProject, trialChips, trialMix, type Trial } from "../src/app/pages/trial.js";
import type { Workspace } from "../src/app/pages/workspace.js";
import { bundledAppState } from "../src/app/southlake.js";
import { TRIAL } from "../src/app/tryIt.js";
import { modelNodes } from "../src/calc/registry.js";
import { mixState } from "../src/calc/versions.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { runMix } from "../src/engine/mix.js";
import { filterRegister, projectRegister } from "../src/graphing/projectRegister.js";
import { toModelState } from "../src/state/app.js";

const A = "Minimal capex", B = "Last plan", MAJOR = "Major redevelopment", RUNWAY = "2.1.01 Runway and taxiway strengthening", BAGS = "2.2.01 Baggage hall and screening upgrade";
const { model, raw } = toModelState(bundledAppState("ridgeway"));
const engine = new Engine(modelNodes(model.datasets));
engine.run(model);
const results: Record<string, Table> = Object.fromEntries(["project_impacts", "input:capex", "input:asset_classes", "allocation", "average_price"].map((id) => [id, engine.result(id)]));
const register = (version: string) => projectRegister(results.project_impacts, results["input:capex"], results["input:asset_classes"], version, results.allocation)!;
const mine = register(A), theirs = register(B), periods = mine.periods;
const run = (trial: Trial) => runMix(engine, model, trialMix(model, A, trial)!, mixState).results;
const workspace = (over: Partial<Workspace> = {}): Workspace => {
  const shown = over.shown ?? A, against = over.against === undefined ? B : over.against;
  return {
    results, model, raw, shown, against, nameOf: (s) => s, periods: pricedPeriods(results.average_price, shown), trial: emptyTrial, setTrial: () => undefined, tried: { results: null, busy: false, error: null }, want: () => () => undefined,
    answer: answerRows(results.average_price, shown, null, against), keep: null, keeping: null, suggestName: () => "", apply: () => undefined, applyAll: () => null, undo: null, go: () => undefined, pack: () => undefined, ctx: {} as Workspace["ctx"], phone: false, readOnly: false, presenting: false, ...over,
  };
};
const draw = (over: Partial<Workspace> = {}) => html(<ProjectsPage ws={workspace(over)} />);

describe("the projects page", () => {
  it("says how many projects, their cost and what they add where that is most (covers UI-PG-PROJ-001)", () => {
    expect(projectFact(mine)).toEqual({ count: 108, cost: "115.7", adds: "2.70", period: "PSE5" });
    expect(projectFact(null)).toBeNull();
    expect(draw()).toContain("<b>108</b> projects costing <b>$115.7m</b> add up to <b>$2.70</b> a passenger, in PSE5.");
  });

  it("lists the projects under their plans, largest effect first, with exact totals (covers UI-PG-PROJ-002)", () => {
    const rows = projectRows(mine, null, theirs, emptyTrial), most = rows.map((r) => Math.max(...periods.map((p) => Math.abs(Number(r.adds[p] ?? 0)))));
    expect(rows.slice(0, 2).map((r) => [r.code, r.title, r.plan])).toEqual([["2.1.01", "Runway and taxiway strengthening", "Aero Development Plan"], ["2.2.01", "Baggage hall and screening upgrade", "Aero Development Plan"]]);
    expect(most).toEqual([...most].sort((a, b) => b - a));
    const all = totalsOf(rows, periods);
    expect(periods.map((p) => Number(all.adds[p]).toFixed(2))).toEqual(["0.66", "2.70", "2.62"]);
    // The smaller ones are those under a cent in every period, and only a few have a row.
    expect(rows.filter(isSmaller).length).toBe(rows.filter((r) => periods.every((p) => Math.abs(Number(r.adds[p] ?? 0)) < 0.01)).length);
    const out = draw();
    expect(out).toMatch(/Aero Development Plan <small>3 projects<\/small>.*Renewals &amp; Sustaining <small>104 projects<\/small>/);
    expect(out).toContain(`<span>${rows.filter((r) => r.plan === "Renewals & Sustaining" && isSmaller(r)).length} smaller projects</span>`);
    expect(out).toMatch(/<tfoot>.*All 108 projects.*115\.7.*0\.66.*2\.70.*2\.62/);
    expect(out).toMatch(/Cost<small>\$m<\/small>.*Opens.*PSE4<small>\$<\/small>.*PSE5.*PSE6.*In Last plan/);
    // On a phone what each adds comes before its cost.
    expect(draw({ phone: true })).toMatch(/PSE4<small>\$<\/small>.*PSE6<small>\$<\/small>.*Cost<small>/);
  });

  it("says the first thing that differs in the compared scenario (covers UI-PG-PROJ-003)", () => {
    const rows = projectRows(mine, null, theirs, emptyTrial);
    expect(rows.find((r) => r.name === RUNWAY)!.differs).toBe("Costs $32.0m");
    expect(rows.filter((r) => r.differs === "Same").length).toBeGreaterThan(90);
    const line = { spend: "1000", commissioned: "FY2028" };
    expect(differsWords(line, { spend: "1010", commissioned: "FY2029" })).toBe("Opens FY2029");
    expect(differsWords(line, { spend: "2000", commissioned: "FY2029" })).toBe("Costs $2.0m");
    expect(differsWords(line, undefined)).toBe("Not in it");
    expect(differsWords(line, line)).toBe("Same");
    expect(projectRows(register(MAJOR), null, mine, emptyTrial)[0]!.differs).toBe("Not in it");
    expect(projectRows(mine, null, null, emptyTrial)[0]!.differs).toBeNull();
    expect(draw({ against: null })).not.toMatch(/In Last plan|against/);
  });

  it("takes projects out, moves and resizes them in the trial, and shows what each then adds (covers UI-PG-PROJ-004)", () => {
    const plan = mine.lines.filter((l) => l.plan === "Aero Development Plan").map((l) => l.project);
    const off = withProjects(setProject(emptyTrial, BAGS, { later: 2 }), plan, false);
    expect(trialChips(off).length).toBe(3);
    // Ticked again, a project keeps its other changes.
    expect(withProjects(off, plan, true)).toEqual(setProject(emptyTrial, BAGS, { later: 2 }));
    const trial = setProject(setProject(emptyTrial, BAGS, { off: true }), RUNWAY, { later: 1, size: -20 }), results2 = run(trial), after = projectRegister(results2.project_impacts, undefined, undefined, TRIAL)!;
    const rows = projectRows(mine, after, theirs, trial), runway = rows.find((r) => r.name === RUNWAY)!, bags = rows.find((r) => r.name === BAGS)!;
    expect(runway).toMatchObject({ changed: "1 year later, 80% of its cost", opens: "FY2028" });
    expect(Number(runway.spend)).toBeCloseTo(37654 * 0.8, 6);
    expect(Number(runway.adds.PSE5)).toBeLessThan(Number(runway.own.perPassenger.PSE5));
    expect(bags.adds).toBe(bags.own.perPassenger);
    expect(rows.map((r) => r.name)).toEqual(projectRows(mine, null, theirs, emptyTrial).map((r) => r.name));
    const sum = totalsOf(rows, periods);
    expect(sum.count).toBe(107);
    expect(Number(sum.adds.PSE5)).toBeCloseTo(after.lines.reduce((a, l) => a + Number(l.perPassenger.PSE5), 0), 8);
    // With none of its cost left a project adds nothing.
    const none = setProject(emptyTrial, RUNWAY, { size: -100 });
    expect(projectRows(mine, after, theirs, none).find((r) => r.name === RUNWAY)).toMatchObject({ spend: "0", adds: {}, changed: "0% of its cost" });
    expect([changeWords({}), changeWords({ later: -2 }), changeWords({ later: 1 }), changeWords({ size: 5 })]).toEqual(["", "2 years earlier", "1 year later", "105% of its cost"]);
    const out = draw({ trial, tried: { results: results2, busy: false, error: null } });
    expect(out).toContain("Minimal capex with your changes against Last plan");
    expect(out).toMatch(/pg-faded[^>]*><td class="pg-lead"><label><input type="checkbox" aria-label="2\.2\.01 Baggage/);
    expect(out).toContain('aria-label="All of Aero Development Plan" aria-checked="mixed"');
    expect(out).toContain("107 of 108 projects");
  });

  it("offers a search, and a status where the data has one (covers UI-PG-PROJ-005)", () => {
    expect(statusesOf(mine)).toEqual([]);
    expect(statusesOf(register(MAJOR))).toEqual(["Committed", "Proposed"]);
    expect(filterRegister(mine, "runway strengthening", {}).lines.map((l) => l.project)).toEqual([RUNWAY]);
    expect(filterRegister(register(MAJOR), "", { Status: ["Proposed"] }).lines.every((l) => l.status === "Proposed")).toBe(true);
    expect(draw()).toMatch(/type="search" aria-label="Search projects"/);
    expect(draw()).not.toContain('aria-label="Status"');
    expect(draw({ shown: MAJOR, against: A })).toMatch(/aria-label="Status"><button aria-pressed="true">All<\/button><button aria-pressed="false">Committed<\/button><button aria-pressed="false">Proposed/);
  });

  it("opens a project on its facts and its years (covers UI-PG-PROJ-006)", () => {
    const line = register(MAJOR).lines.find((l) => l.project === "4.2.02 Terminal extension")!;
    expect(Object.fromEntries(projectFacts(line).map((f) => [f.name, f.value]))).toMatchObject({ Lasts: "10, 12, 20 or 50 years", "Who pays for it": "Floorplate, Terminal Services", Status: "Committed", "Money spent": "FY2030 to FY2032", "Costs to run": "$650k a year" });
    expect(projectFacts(mine.lines.find((l) => l.project === RUNWAY)!).map((f) => f.name)).toEqual(["Kind of asset", "Lasts", "Who pays for it", "Money spent"]);
    const years = ["FY2026", "FY2027", "FY2028", "FY2029"], own = projectYears(results.project_impacts, A, RUNWAY, years)!;
    expect(own.spend.reduce<number>((a, v) => a + (v ?? 0), 0)).toBeCloseTo(37.654, 6);
    expect(own.adds[3]!).toBeGreaterThan(1);
    expect(projectYears(results.project_impacts, A, "4.2.02 Terminal extension", years)).toBeNull();
    expect([opensWords("FY2030"), opensWords("FY2030, FY2034"), opensWords("")]).toEqual(["FY2030", "FY2030 to FY2034", ""]);
    const src = readFileSync("src/app/components/pages/ProjectsPage.tsx", "utf8");
    expect(src).toMatch(/label="Later by"[^\n]*min=\{-3\} max=\{5\}/);
    expect(src).toMatch(/label="Cost"[^\n]*step=\{5\} min=\{-100\} max=\{100\}/);
  });

  it("draws something sensible while it waits, and with no projects (covers UI-PG-PROJ-007)", () => {
    expect(draw({ results: { ...results, project_impacts: undefined as unknown as Table } })).toContain("Working out each project…");
    expect(draw({ shown: "Actuals", periods: [] })).toContain("Actuals has no priced projects.");
    expect(draw({ results: {} })).toContain("has no priced projects.");
    const css = readFileSync("src/app/components/pages/projects.css", "utf8");
    expect(css).toMatch(/\.pg-projects-page \{[^}]*height: calc\(var\(--pg-h, 100vh\) - 40px\)/);
  });
});
