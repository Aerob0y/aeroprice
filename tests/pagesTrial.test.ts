/** The pages UI's trial (UI-PG-007 to 010, 013, 015 to 017, 050, 051), run on Ridgeway Alpine. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { actualYears } from "../src/app/actuals.js";
import { tiltMixes } from "../src/app/next.js";
import { answerRows, broughtTests, chipContext, emptyTrial, isEmpty, ownPath, priceGap, priceStep, pricedPeriods, projectPlans, setBrought, setDivision, setProject, tidyTrial, trialChips, trialMix, trialName, type Trial } from "../src/app/pages/trial.js";
import { testMixes } from "../src/app/projectTest.js";
import { bundledAppState } from "../src/app/southlake.js";
import { pricedYears, shiftGrowth, TRIAL, trialBase, trialMix as growthMix } from "../src/app/tryIt.js";
import { modelNodes } from "../src/calc/registry.js";
import { mixState } from "../src/calc/versions.js";
import type { RunMix, TestProject } from "../src/contracts/run.js";
import { Engine } from "../src/engine/engine.js";
import { runMix } from "../src/engine/mix.js";
import { applyEdit, KeptOptionSchema, toModelState } from "../src/state/app.js";

const SHOWN = "Minimal capex", OTHER = "Last plan", PROJECT = "2.2.01 Baggage hall and screening upgrade";
const app = bundledAppState("ridgeway"), { model, raw } = toModelState(app);
const engine = new Engine(modelNodes(model.datasets));
engine.run(model);
const average = engine.result("average_price"), base = trialBase(model, SHOWN, average, actualYears(raw)["input:traffic"])!;
const HANGAR: TestProject = { project: "New hangar", classGroup: String(model.datasets.asset_classes!.rows[0]!["Class group"]), assetClass: String(model.datasets.asset_classes!.rows[0]!["Asset class"]), pool: "Airfield", commissioningFY: 2028, spend: [{ fy: 2027, amount: "20000" }] };
const run = (mix: RunMix | null) => { const r = runMix(engine, model, mix!, mixState); expect(r.errors).toEqual({}); return r.results.average_price!; };
const prices = (table: ReturnType<typeof run>, version = TRIAL) => pricedYears(table, version).map((p) => p.price);
const of = (change: Partial<Trial>): Trial => ({ ...emptyTrial, ...change });
const ALL: Trial = { growth: shiftGrowth(base, {}, 1), costs: 5, divisions: { Operations: -10 }, projects: { [PROJECT]: { off: true }, "2.1.02 Remote stand": { later: 1, size: 10 } }, tests: [HANGAR], brought: { Gate: { from: OTHER, tests: [{ ...HANGAR, project: "Gate" }], later: 1 } }, path: { kind: "overall", steady: "Real price" }, wacc: 0.25 };

describe("the trial", () => {
  it("drops a change of nothing (covers UI-PG-007)", () => {
    expect(isEmpty(emptyTrial)).toBe(true);
    expect(isEmpty(ALL)).toBe(false);
    expect(setDivision(setDivision(emptyTrial, "Operations", 4), "Operations", 0)).toEqual(emptyTrial);
    expect(setProject(setProject(emptyTrial, PROJECT, { later: 2 }), PROJECT, { later: 0, size: 0 })).toEqual(emptyTrial);
    expect(isEmpty(of({ divisions: { Operations: 0 }, projects: { [PROJECT]: {} } }))).toBe(true);
    expect(trialMix(model, SHOWN, emptyTrial)).toBeNull();
  });

  it("says each change in plain words and takes off that one alone (covers UI-PG-008)", () => {
    expect(trialChips(ALL).map((c) => c.label)).toEqual([
      `Passengers: your growth (${base.open.length} years)`, "Running costs +5%", "Operations -10%", `Without ${PROJECT}`, "2.1.02 Remote stand 1 year later, 110% of its cost",
      "Test: New hangar", `With Gate, from ${OTHER}, 1 year later`, "Price path: smooth over all periods", "Return +0.25 points",
    ]);
    for (const c of trialChips(ALL)) expect(trialChips(c.without).map((x) => x.key)).toEqual(trialChips(ALL).map((x) => x.key).filter((k) => k !== c.key));
    const one = (t: Partial<Trial>) => trialChips(of(t))[0]!.label;
    expect(one({ growth: { 2027: 3 } })).toBe("Passengers: your growth (1 year)");
    expect(one({ projects: { X: { later: -2 } } })).toBe("X 2 years earlier");
    expect(one({ path: { kind: "none" } })).toBe("Price path: following costs each period");
    expect(one({ path: { kind: "asset", steady: "Revenue" } })).toBe("Price path: smooth asset by asset, revenue level");
  });

  it("counts a whole plan left out as one change, and puts all of it back (covers UI-PG-016)", () => {
    const plans = projectPlans({ "input:capex": engine.result("input:capex")! }, SHOWN), PLAN = "Renewals & Sustaining", all = [...plans].filter(([, p]) => p === PLAN).map(([p]) => p);
    expect(all).toHaveLength(104);
    expect(projectPlans({ project_impacts: engine.result("project_impacts")! }, SHOWN)).toEqual(new Map([...plans].filter(([p]) => engine.result("project_impacts")!.rows.some((r) => r.Version === SHOWN && r.Project === p))));
    const none = all.reduce((t, p) => setProject(t, p, { off: true }), of({ costs: 5 })), but = setProject(none, all[0]!, {}), chips = trialChips(none, plans);
    expect(chips.map((c) => c.label)).toEqual(["Running costs +5%", `Without ${PLAN} (104 projects)`]);
    expect(chips[1]!.without).toEqual(of({ costs: 5 }));
    // One kept in, and it is a change a project again; so is the only project of a plan.
    expect(trialChips(but, plans)).toHaveLength(104);
    expect(trialChips(of({ projects: { X: { off: true } } }), new Map([["X", "Alone"]])).map((c) => c.label)).toEqual(["Without X"]);
    // Its name once kept leaves the count out.
    expect(trialName(SHOWN, chips[0]!.without, [], plans)).toBe(`${SHOWN}, without ${PLAN}`);
    // It is priced as every one of its projects out, whatever it is called.
    expect(trialMix(model, SHOWN, none)!.capex).toHaveLength(104);
  });

  const MAJOR = "Major redevelopment", part = (project: string, more: Partial<TestProject> = {}): TestProject => ({ ...HANGAR, project, ...more });
  const results = { "input:capex": engine.result("input:capex")!, project_impacts: engine.result("project_impacts")! }, plans = projectPlans(results, SHOWN), context = chipContext(results, SHOWN);
  it("says a project brought in, in however many parts, as one change (covers UI-PG-050)", () => {
    const X = "4.2.02 Terminal extension", two = setBrought(of({ costs: 5, tests: [HANGAR] }), X, { from: MAJOR, tests: [part(X), part(`${X} \u00b7 Buildings`)] }), chips = trialChips(two, plans, context);
    expect(chips.map((c) => c.label)).toEqual(["Running costs +5%", "Test: New hangar", `With ${X}, from ${MAJOR}`]);
    expect(chips[2]!.without).toEqual(of({ costs: 5, tests: [HANGAR] }));
    expect(trialMix(model, SHOWN, two)!.testProjects!.map((t) => t.project)).toEqual(["New hangar", X, `${X} \u00b7 Buildings`]);
    const later = setBrought(emptyTrial, X, { ...two.brought[X]!, later: 1, size: -20 });
    expect(trialChips(later).map((c) => c.label)).toEqual([`With ${X}, from ${MAJOR}, 1 year later, 80% of its cost`]);
    expect(broughtTests(later.brought[X]!)[1]).toMatchObject({ commissioningFY: 2029, spend: [{ fy: 2028, amount: "16000" }] });
    expect(setBrought(later, X, { ...later.brought[X]!, later: 0, size: 0 })).toEqual(setBrought(emptyTrial, X, two.brought[X]!));
    expect([isEmpty(later), setBrought(later, X, null)]).toEqual([false, emptyTrial]);
    expect(trialName(SHOWN, setBrought(emptyTrial, X, two.brought[X]!), [], plans, context)).toBe(`${SHOWN}, with ${X}`);
  });
  it("says a whole plan brought in as one change (covers UI-PG-050)", () => {
    const list = context.lacked!(MAJOR).get("Terminal Programme")!, all = list.reduce((t, p) => setBrought(t, p, { from: MAJOR, tests: [part(p)] }), of({ wacc: 1 })), say = (t: Trial) => trialChips(t, plans, context).map((c) => c.label);
    expect(list).toHaveLength(6);
    expect(say(all)).toEqual([`With Terminal Programme, from ${MAJOR} (6 projects)`, "Return +1 points"]);
    expect(trialChips(all, plans, context)[0]!.without).toEqual(of({ wacc: 1 }));
    expect(trialName(SHOWN, { ...all, wacc: 0 }, [], plans, context)).toBe(`${SHOWN}, with Terminal Programme`);
    // One of them moved is a change of its own, and taking that off leaves it in; one not in, and each is a change again.
    const moved = setBrought(all, list[1]!, { ...all.brought[list[1]!]!, later: 2 });
    expect(say(moved)).toEqual([`With Terminal Programme, from ${MAJOR} (6 projects)`, `${list[1]} 2 years later`, "Return +1 points"]);
    expect(trialChips(moved, plans, context)[1]!.without).toEqual(all);
    expect(say(setBrought(all, list[0]!, null))).toHaveLength(6);
    // A plan the shown scenario has too is only more of it.
    const back = chipContext(results, MAJOR), [plan, more] = [...back.lacked!(SHOWN)].find(([, l]) => l.length > 1)!;
    expect(trialChips(more.reduce((t, p) => setBrought(t, p, { from: SHOWN, tests: [part(p)] }), emptyTrial), projectPlans(results, MAJOR), back).map((c) => c.label)).toEqual([`With ${more.length} more of ${plan}, from ${SHOWN}`]);
  });
  const keep = (from: typeof app, name: string, trial: Trial, version = SHOWN) => applyEdit(from, { kind: "keepOption", option: KeptOptionSchema.parse({ name, base: version, mix: trialMix(toModelState(from).model, version, trial, name) }) }, "2027-01-01T00:00:00Z");
  it("says the parts of a project kept with a scenario as one change too (covers UI-PG-050)", () => {
    const X = "4.2.02 Terminal extension", Y = "4.2.03 Gate lounge expansion", parts = [X, `${X} \u00b7 Buildings`, Y], kept = toModelState(keep(app, "Kept", [X, Y].reduce((t, p) => setBrought(t, p, { from: MAJOR, tests: parts.filter((n) => n.startsWith(p)).map((n) => part(n)) }), emptyTrial))).model;
    const has = { "input:capex": kept.datasets.capex! }, out = (names: string[]) => names.reduce((t, n) => setProject(t, n, { off: true }), emptyTrial), say = (t: Trial) => trialChips(t, projectPlans(has, "Kept"), chipContext(has, "Kept"));
    expect(say(out(parts.slice(0, 2))).map((c) => [c.label, c.without])).toEqual([[`Without ${X}`, emptyTrial]]);
    expect(say(out(parts)).map((c) => c.label)).toEqual(["Without Terminal Programme (2 projects)"]);
  });

  it("refuses a name another scenario has taken, which would share its running cost (covers UI-PG-051)", () => {
    const named = (opexAYear?: string): Trial => of({ tests: [part("Test project", opexAYear ? { opexAYear } : {})] }), kept = toModelState(keep(app, "Kept", named("500"), MAJOR)).model, clash = "Another scenario already has a project called \u201cTest project\u201d, so this one needs another name.";
    // What it is refused for: the engine finds the name twice, or gives one project the other's running cost.
    const e = new Engine(modelNodes(kept.datasets)), raw = (t: TestProject) => runMix(e, kept, { base: SHOWN, label: TRIAL, testProjects: [t] }, mixState);
    e.run(kept);
    expect(Object.values(raw(named("500").tests[0]!).errors).join()).toMatch(/Test project is listed twice/);
    expect(prices(raw(named().tests[0]!).results.average_price!)).not.toEqual(prices(run(trialMix(model, SHOWN, named()))));
    expect(() => trialMix(kept, SHOWN, named("500"))).toThrow(clash);
    expect(() => trialMix(kept, SHOWN, named())).toThrow(clash);
    // A part brought in takes the running cost the model already has for it, once, and is refused where that is another.
    const brought = (opexAYear: string) => setBrought(emptyTrial, "Test project", { from: "Kept", tests: [part("Test project", { opexAYear })] }), mix = trialMix(kept, SHOWN, brought("500"))!;
    expect(mix.testProjects![0]).not.toHaveProperty("opexAYear");
    const r = runMix(e, kept, mix, mixState);
    expect(r.errors).toEqual({});
    expect(prices(r.results.average_price!)).toEqual(prices(run(trialMix(model, SHOWN, named("500")))));
    expect(() => trialMix(kept, SHOWN, brought("800"))).toThrow(clash);
    const src = readFileSync("src/app/components/pages/useTrial.ts", "utf8");
    expect(src).toContain("trialMix(keeping?.model ?? model, shown, trial)");
    expect(src).toMatch(/const elsewhere = [^\n]*v === shown \? \[\] : t\.tests\.map/);
    expect(readFileSync("src/app/components/pages/ProjectsPage.tsx", "utf8")).toMatch(/const named = [^\n]*ws\.elsewhere/);
  }, 120_000);

  it("takes the scenario's own price path as no change (covers UI-PG-017)", () => {
    const smooth: Trial["path"] = { kind: "overall", steady: "Real price" }, tidy = (path: Trial["path"], own: Trial["path"]) => tidyTrial(of({ path, costs: 5 }), own).path;
    expect(ownPath(engine.result("input:parameters"), SHOWN)).toEqual({ kind: "none" });
    expect([tidy({ kind: "none" }, { kind: "none" }), tidy(smooth, smooth)]).toEqual([null, null]);
    expect([tidy(smooth, { kind: "none" }), tidy(smooth, { kind: "asset", steady: "Real price" }), tidy(smooth, { kind: "overall", steady: "Price" })]).toEqual([smooth, smooth, smooth]);
    // A mix none of the answers describes is never taken for one of them.
    expect(tidy({ kind: "none" }, null)).toEqual({ kind: "none" });
    expect(isEmpty(tidyTrial(of({ path: { kind: "none" } }), { kind: "none" }))).toBe(true);
  });

  it("moves the price with each change alone as the classic pages do (covers UI-PG-009)", () => {
    const own = prices(average, SHOWN), label = TRIAL, mix = (m: Omit<RunMix, "base" | "label">): RunMix => ({ base: SHOWN, label, ...m });
    const pairs: [Partial<Trial>, RunMix][] = [
      [{ growth: ALL.growth }, growthMix(SHOWN, ALL.growth)!],
      [{ costs: 5 }, mix({ shift: { opex: "0.05" } })],
      // Every division up by 5% is all running costs up by 5%.
      [{ divisions: { Operations: 5, Corporate: 5, Commercial: 5 } }, mix({ shift: { opex: "0.05" } })],
      [{ projects: { [PROJECT]: { off: true } } }, mix({ capex: [{ column: "Project", name: PROJECT, remove: true }] })],
      [{ projects: { [PROJECT]: { later: 1, size: -50 } } }, mix({ capex: [{ column: "Project", name: PROJECT, shiftYears: 1, scale: "0.5" }] })],
      [{ tests: [HANGAR] }, { ...testMixes(SHOWN, HANGAR)[0]!, label }],
      [{ path: { kind: "overall", steady: "Real price" } }, { ...tiltMixes(SHOWN, "overall", "Real price")[1]!, label }],
      [{ path: { kind: "asset", steady: "Price" } }, { ...tiltMixes(SHOWN, "asset", "Price")[1]!, label }],
      [{ wacc: 0.25 }, mix({ shift: { wacc: "0.0025" } })],
    ];
    for (const [change, classic] of pairs) {
      const mine = prices(run(trialMix(model, SHOWN, of(change))));
      expect(mine, JSON.stringify(change)).toEqual(prices(run(classic)));
      expect(mine, JSON.stringify(change)).not.toEqual(own);
    }
    // This scenario follows costs already, so asking for that moves nothing.
    expect(prices(run(trialMix(model, SHOWN, of({ path: { kind: "none" } }))))).toEqual(own);
  });

  it("prices every change together in one run and leaves the model alone (covers UI-PG-009)", () => {
    const before = JSON.stringify(model.datasets);
    const mix = trialMix(model, SHOWN, ALL)!;
    expect(Object.keys(mix).sort()).toEqual(["base", "capex", "growth", "label", "shift", "switch", "tables", "testProjects"]);
    const all = prices(run(mix));
    for (const c of trialChips(ALL)) expect(prices(run(trialMix(model, SHOWN, c.without))), c.label).not.toEqual(all);
    expect(JSON.stringify(model.datasets)).toBe(before);
  });

  it("answers by pricing period over the same years (covers UI-PG-010)", () => {
    const tried = run(trialMix(model, SHOWN, of({ growth: ALL.growth })));
    const rows = answerRows(average, SHOWN, tried, OTHER), cents = (v: number | null) => v!.toFixed(2);
    expect(pricedPeriods(average, SHOWN)[1]).toEqual({ period: "PSE5", years: ["FY2029", "FY2030", "FY2031", "FY2032", "FY2033"] });
    expect(rows.map((r) => [r.period, r.years, cents(r.shown), cents(r.against)])).toEqual([["PSE4", "FY2026 to FY2028", "15.83", "15.82"], ["PSE5", "FY2029 to FY2033", "19.46", "20.96"], ["PSE6", "FY2034 to FY2038", "16.82", "19.68"]]);
    expect(rows[1]!.tried!).toBeLessThan(rows[1]!.shown);
    expect(answerRows(average, SHOWN, null, null).every((r) => r.tried === null && r.against === null)).toBe(true);
    // A compared scenario with a year missing has no average over the same years.
    const short = { ...average, rows: average.rows.filter((r) => !(r.Version === OTHER && r.FY === "FY2031")) };
    expect(answerRows(short, SHOWN, null, OTHER).map((r) => r.against === null)).toEqual([false, true, false]);
    expect(answerRows(undefined, SHOWN, null, OTHER)).toEqual([]);
    // A change is the difference of the two prices as written: a cent where the cent written moves, nothing where it does not.
    expect([priceStep(19.463, 20.006), priceStep(15.8249, 15.8251), priceStep(15.8251, 15.8349), priceGap(20.96, 19.46)]).toEqual([0.55, 0.01, 0, -1.5]);
  });

  it("carries one trial over the pages, two chips and one answer (covers UI-PG-015)", () => {
    const grown = of({ growth: shiftGrowth(base, {}, 1) }), both = setProject(grown, PROJECT, { off: true });
    expect(trialChips(both).map((c) => c.key)).toEqual(["growth", `project:${PROJECT}`]);
    const [a, b] = [grown, both].map((t) => answerRows(average, SHOWN, run(trialMix(model, SHOWN, t)), OTHER)[1]!.tried!);
    expect(b!).toBeLessThan(a!);
  });

  it("keeps every change as one scenario, priced as tried, under a free name (covers UI-PG-013)", () => {
    expect(trialName(SHOWN, ALL, [])).toBe(`${SHOWN}, my changes`);
    expect(trialName(SHOWN, ALL, [`${SHOWN}, My changes`])).toBe(`${SHOWN}, my changes 2`);
    expect(trialName(SHOWN, of({ costs: 5 }), [])).toBe(`${SHOWN}, running costs +5%`);
    expect(trialName(SHOWN, of({ growth: { 2027: 1 } }), [])).toBe(`${SHOWN}, my passengers`);
    const name = "Everything at once", mix = trialMix(model, SHOWN, ALL, name)!;
    const kept = applyEdit(app, { kind: "keepOption", option: KeptOptionSchema.parse({ name, base: SHOWN, mix }) }, "2027-01-01T00:00:00Z");
    const again = toModelState(kept).model, e = new Engine(modelNodes(again.datasets));
    e.run(again);
    expect(prices(e.result("average_price"), name)).toEqual(prices(run(trialMix(model, SHOWN, ALL))));
  }, 120_000);
});
