/** The Projects page (UI-PG-PROJ-002 to 016), run on Ridgeway Alpine. */
import { readFileSync } from "node:fs";
import { renderToStaticMarkup as html } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProjectsPage } from "../src/app/components/pages/ProjectsPage.js";
import { ALLOCATED, effectMixes, projectEffect, arranged, changeWords, countWords, differsWords, formOf, isSmaller, keptRegister, opensWords, otherRows, projectFacts, projectRows, projectYears, readTest, SAME, statusesOf, testChoices, testsFrom, totalsOf, withChange, withProjects, withRows, YOURS, type TestForm } from "../src/app/pages/projects.js";
import { aloneMix, answerRows, emptyTrial, pricedPeriods, pricesAlone, priceStep, setProject, trialChips, trialMix, type Trial } from "../src/app/pages/trial.js";
import type { Workspace } from "../src/app/pages/workspace.js";
import { bundledAppState } from "../src/app/southlake.js";
import { TRIAL } from "../src/app/tryIt.js";
import { modelNodes } from "../src/calc/registry.js";
import { mixState } from "../src/calc/versions.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { runMix } from "../src/engine/mix.js";
import { filterRegister, projectRegister } from "../src/graphing/projectRegister.js";
import { applyEdit, KeptOptionSchema, toModelState } from "../src/state/app.js";

const A = "Minimal capex", B = "Last plan", MAJOR = "Major redevelopment", RUNWAY = "2.1.01 Runway and taxiway strengthening", BAGS = "2.2.01 Baggage hall and screening upgrade";
const { model, raw } = toModelState(bundledAppState("ridgeway"));
const engine = new Engine(modelNodes(model.datasets));
engine.run(model);
const results: Record<string, Table> = Object.fromEntries(["project_impacts", "input:capex", "input:asset_classes", "allocation", "average_price", "prices", "input:opex"].map((id) => [id, engine.result(id)]));
const register = (version: string) => projectRegister(results.project_impacts, results["input:capex"], results["input:asset_classes"], version, results.allocation)!;
const mine = register(A), theirs = register(B), periods = mine.periods;
const run = (trial: Trial) => runMix(engine, model, trialMix(model, A, trial)!, mixState).results;
const workspace = (over: Partial<Workspace> = {}): Workspace => {
  const shown = over.shown ?? A, against = over.against === undefined ? B : over.against;
  return {
    results, model, raw, shown, against, nameOf: (s) => s, periods: pricedPeriods(results.average_price, shown), trial: emptyTrial, setTrial: () => undefined, tried: { results: null, busy: false, error: null }, want: () => () => undefined,
    answer: answerRows(results.average_price, shown, null, against), keep: null, keeping: null, suggestName: () => "", apply: () => undefined, applyAll: () => null, undo: null, go: () => undefined, pack: () => undefined, ctx: {} as Workspace["ctx"], phone: false, readOnly: false, presenting: false, busy: false, source: "", step: 0, barred: null, period: null, pickPeriod: () => undefined, hold: null, setHold: () => undefined, ...over,
  };
};
const draw = (over: Partial<Workspace> = {}) => html(<ProjectsPage ws={workspace(over)} />);

describe("the projects page", () => {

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

  it("says everything that differs in the compared scenario from the row as it is shown (covers UI-PG-PROJ-003)", () => {
    const rows = projectRows(mine, null, theirs, emptyTrial);
    expect(rows.find((r) => r.name === RUNWAY)!.differs).toBe("Costs $32.0m");
    expect(rows.filter((r) => r.differs === SAME).length).toBeGreaterThan(90);
    const line = { spend: "1000", commissioned: "FY2028" };
    expect(differsWords(line, { spend: "1010", commissioned: "FY2029" })).toBe("Costs $10k more, opens FY2029");
    expect(differsWords(line, { spend: "2000", commissioned: "FY2029" })).toBe("Costs $2.0m, opens FY2029");
    expect(differsWords(line, { spend: "2000", commissioned: "" })).toBe("Costs $2.0m, never opens");
    expect(differsWords(line, undefined)).toBe("Not in it");
    expect(differsWords(line, line)).toBe("No difference");
    // A row changed by what is being tried is compared as it then stands, not as the scenario has it behind the change.
    const same = rows.find((r) => r.differs === SAME && Number(r.spend) >= 1000)!, alike = (trial: typeof emptyTrial) => projectRows(mine, null, theirs, trial).find((r) => r.name === same.name)!;
    expect([alike(setProject(emptyTrial, same.name, { size: -100 })).spend, alike(setProject(emptyTrial, same.name, { size: -100 })).differs]).toEqual(["0", `Costs $${(Number(same.spend) / 1000).toFixed(1)}m`]);
    // Left out of what is tried, it is only in the compared scenario.
    expect(alike(setProject(emptyTrial, same.name, { off: true })).differs).toBe("In it");
    expect(draw({ against: B })).toContain(`<span class="pg-projects-same">${SAME}</span>`);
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
    expect(src).toMatch(/label="Cost" value=\{100 \+ [^\n]*size: of - 100[^\n]*step=\{5\} min=\{0\} max=\{200\} unsigned unchanged=\{100\}/);
  });

  it("draws something sensible while it waits, and with no projects (covers UI-PG-PROJ-007)", () => {
    expect(draw({ results: { ...results, project_impacts: undefined as unknown as Table } })).toContain("Working out each project…");
    expect(draw({ shown: "Actuals", periods: [] })).toContain("Actuals has no priced projects.");
    expect(draw({ results: {} })).toContain("has no priced projects.");
    const css = readFileSync("src/app/components/pages/projects.css", "utf8");
    expect(css).toMatch(/\.pg-projects-page \{[^}]*height: calc\(var\(--pg-h, 100vh\) - 40px\)/);
  });

  const choices = testChoices(results, model, A, pricedPeriods(results.average_price, A)), blank = choices.blank(emptyTrial);
  const typed = (over: Partial<TestForm> = {}) => readTest({ ...blank, ...over }, choices);
  const others = (trial: Trial, tried: Table | undefined, own = mine, shown = A, against: string | null = MAJOR) => otherRows({ trial, tried: projectRegister(tried, undefined, undefined, TRIAL), own, other: against ? register(against) : null, shown, against, capex: results["input:capex"], classes: results["input:asset_classes"], model });
  const moved = (r: Record<string, Table>) => answerRows(results.average_price, A, r.average_price, null).map((x) => x.tried! - x.shown);

  it("offers a new project in a form filled in with sensible values (covers UI-PG-PROJ-008)", () => {
    // PSE4's prices are set, so the first year still open is PSE5's first.
    expect(blank).toEqual({ name: "Test project", cost: "10", opens: "2029", built: "2", kind: "Airfield / Taxiways & Aprons", pool: "Airfield", poolChosen: false, running: "" });
    expect(choices.poolFor("Buildings / Buildings")).toBe("Floorplate");
    expect(choices.kinds.flatMap((k) => k.items).find((i) => i.id === "Buildings / Buildings")!.name).toBe("Buildings, 50 years");
    expect(choices.kinds.flatMap((k) => k.items).some((i) => i.name.includes("(50 years)"))).toBe(false);
    expect(choices.blank({ ...emptyTrial, tests: [typed().project!] }).name).toBe("Test project 2");
    expect(choices.blank(emptyTrial, ["Test project"]).name).toBe("Test project 2");
    expect(testChoices(results, model, A, pricedPeriods(results.average_price, A), ["FY2029"]).blank(emptyTrial).opens).toBe("2030");
    expect(typed({ cost: "$1,000.0001m", built: "3", running: "0.65" }).project).toEqual({
      project: "Test project", classGroup: "Airfield", assetClass: "Taxiways & Aprons", pool: "Airfield", commissioningFY: 2029, opexAYear: "650",
      spend: [{ fy: 2027, amount: "333333.366" }, { fy: 2028, amount: "333333.366" }, { fy: 2029, amount: "333333.368" }],
    });
    const out = draw(), src = readFileSync("src/app/components/pages/ProjectsPage.tsx", "utf8");
    expect(out).toMatch(/<header>.*aria-label="Search projects".*>Test a new project<\/button>.*<\/header>/);
    for (const label of ["Name", "Cost", "Opens", "Built over", "Kind of asset", "Who pays for it", "Cost to run"]) expect(src).toContain(`<Field label="${label}"`);
    expect(src).toContain("form.poolChosen ? {} : { pool: choices.poolFor(e.target.value) }");
  });

  it("says what is wrong with each field in plain words (covers UI-PG-PROJ-009)", () => {
    expect(typed().problems).toEqual({});
    expect([typed({ name: " " }), typed({ name: BAGS.toUpperCase() }), readTest(blank, choices, ["test PROJECT"])].map((r) => [r.project, r.problems.name])).toEqual([[null, "Give it a name."], [null, `There is already a project called ${BAGS.toUpperCase()}.`], [null, "There is already a project called Test project."]]);
    expect(["", "ten", "0", "-5", "12000000"].map((cost) => typed({ cost }).problems.cost)).toEqual(["Give its cost.", "Write a number, like 12.5.", "The cost must be more than zero.", "Write a number, like 12.5.", "That is $12,000,000 million. Write it in millions."]);
    expect(typed({ running: "some" }).problems.running).toBe("Write a number, or leave it empty.");
    expect(typed({ opens: "2026", built: "5" })).toEqual({ project: null, problems: { built: "Work would start in FY2022, but the model starts in FY2025." } });
    expect(readFileSync("src/app/components/pages/ProjectsPage.tsx", "utf8")).toContain("disabled={!project || props.busy}");
  });

  it("shows a test project as a row like any other (covers UI-PG-PROJ-010)", () => {
    const one = typed().project!, two = typed({ name: "New hangar", cost: "45", running: "0.8" }).project!, trial: Trial = { ...emptyTrial, tests: [one, two] }, ran = run({ ...emptyTrial, tests: [one] });
    const row = others({ ...emptyTrial, tests: [one] }, ran.project_impacts, mine, A, null)[0]!;
    expect(row).toMatchObject({ kind: "test", name: "Test project", plan: YOURS, spend: "10000", opens: "FY2029", off: false, differs: null });
    // What it adds is the engine's figure for it. The answer's change is a little less, as it is for any project taken out: the price is set on present values.
    const out = run(withProjects(emptyTrial, [BAGS], false)), bags = mine.lines.find((l) => l.project === BAGS)!;
    expect(periods.map((p) => Number(row.adds[p]).toFixed(2))).toEqual(["0.00", "0.29", "0.27"]);
    expect(answerRows(results.average_price, A, ran.average_price, null).map((x) => priceStep(x.shown, x.tried!).toFixed(2))).toEqual(["0.00", "0.26", "0.25"]);
    expect(-moved(out)[1]!).toBeLessThan(Number(bags.perPassenger.PSE5));
    expect(formOf(two)).toEqual({ ...blank, name: "New hangar", cost: "45", running: "0.8", poolChosen: true });
    const rows = others(trial, undefined, mine, A, B);
    expect(rows.map((r) => [r.name, r.differs])).toEqual([["Test project", "Not in it"], ["New hangar", "Not in it"]]);
    expect(withRows(trial, [rows[0]!], false).tests).toEqual([two]);
    expect(withRows(trial, rows, false)).toEqual(emptyTrial);
    const html2 = draw({ trial: { ...emptyTrial, tests: [one] }, tried: { results: ran, busy: false, error: null } });
    expect(html2).toMatch(/Your test projects <small>1 project<\/small>.*Test project.*10\.0.*FY29.*0\.29.*0\.27.*Aero Development Plan/);
    expect(html2).toContain("All 109 projects");
  });

  it("shows a kept scenario's test projects as its own (covers UI-PG-PROJ-011)", () => {
    const hallTests = testsFrom(results["input:capex"], MAJOR, register(MAJOR).lines.find((l) => l.project === "4.2.01 Check-in hall upgrade")!, A, model)!, name = "Kept";
    const trial: Trial = { ...emptyTrial, tests: [typed().project!], brought: { "4.2.01 Check-in hall upgrade": { from: MAJOR, tests: hallTests } } };
    const kept = toModelState(applyEdit(bundledAppState("ridgeway"), { kind: "keepOption", option: KeptOptionSchema.parse({ name, base: A, mix: trialMix(model, A, trial, name)! }) }, "2027-01-01T00:00:00Z")).model, e = new Engine(modelNodes(kept.datasets));
    e.run(kept);
    const capex = e.result("input:capex"), reg = keptRegister(projectRegister(e.result("project_impacts"), capex, e.result("input:asset_classes"), name, e.result("allocation")), capex)!;
    expect(reg.lines.length).toBe(110);
    expect(reg.lines.find((l) => l.project === "Test project")!.plan).toBe(YOURS);
    const hall = reg.lines.find((l) => l.project === "4.2.01 Check-in hall upgrade")!, was = register(MAJOR).lines.find((l) => l.project === hall.project)!;
    expect(hall).toMatchObject({ plan: "Terminal Programme", spend: was.spend, commissioned: was.commissioned, assetClass: was.assetClass, pool: was.pool, spent: was.spent });
    expect(Number(hall.perPassenger.PSE5)).toBeCloseTo(Number(was.perPassenger.PSE5), 8);
    const row = projectRows(reg, null, register(MAJOR), emptyTrial).find((r) => r.name === hall.project)!;
    expect([row.names.length, row.differs]).toEqual([3, SAME]);
    // Out, it is out in all its parts.
    expect(projectRows(reg, null, null, withRows(emptyTrial, [row], false)).find((r) => r.name === hall.project)!.off).toBe(true);
    // The kept scenario compared, its test project can be brought into the one it came from.
    const back = otherRows({ trial: emptyTrial, tried: null, own: mine, other: reg, shown: A, against: name, capex, classes: e.result("input:asset_classes"), model: kept });
    expect(back.map((r) => [r.name, r.plan, r.tests.length])).toEqual(expect.arrayContaining([["Test project", YOURS, 1], ["4.2.01 Check-in hall upgrade", "Terminal Programme", 3]]));
  });

  it("shows the projects only the compared scenario has, out until ticked (covers UI-PG-PROJ-012)", () => {
    const rows = others(emptyTrial, undefined), all = arranged(projectRows(mine, null, register(MAJOR), emptyTrial), rows, periods);
    expect(rows.length).toBe(6);
    expect(all[0]).toMatchObject({ name: "4.2.02 Terminal extension", kind: "other", off: true, plan: "Terminal Programme", differs: "Only in Major redevelopment", spend: "172000", opens: "FY2032" });
    expect(totalsOf(all, periods)).toEqual(totalsOf(projectRows(mine, null, null, emptyTrial), periods));
    expect(countWords(rows, MAJOR)).toBe("6 projects only in Major redevelopment");
    const trial = withRows(emptyTrial, [all[0]!], true), ran = run(trial), now = others(trial, ran.project_impacts);
    expect(now[0]).toMatchObject({ off: false, part: false, differs: SAME, spend: "172000" });
    for (const p of periods) expect(Number(now[0]!.adds[p])).toBeCloseTo(Number(all[0]!.adds[p]), 8);
    expect(countWords(now, MAJOR)).toBe("1 project, 5 more in Major redevelopment");
    expect(withRows(trial, [now[0]!], false)).toEqual(emptyTrial);
    // However many parts it is priced in, it is one project of the trial.
    expect(Object.keys(trial.brought)).toEqual(["4.2.02 Terminal extension"]);
    expect([trial.tests.length, trial.brought["4.2.02 Terminal extension"]!.tests.length, trialMix(model, A, trial)!.testProjects!.length]).toEqual([0, 5, 5]);
    // Still there when another scenario, or none, is compared.
    expect(others(trial, undefined, mine, A, null)).toMatchObject([{ name: "4.2.02 Terminal extension", plan: "Terminal Programme", off: false, differs: null }]);
    const out = draw({ against: MAJOR });
    expect(out).toMatch(/aria-label="All of Terminal Programme"\/>.*Terminal Programme <small>6 projects only in Major redevelopment<\/small>.*Only in Major redevelopment/);
    expect(out).toContain("All 108 projects");
    expect(draw({ shown: MAJOR, against: A })).toContain("<small>93 projects, 11 more in Minimal capex</small>");
    expect(draw({ against: MAJOR, trial, tried: { results: ran, busy: false, error: null } })).toContain("Brought in");
  });

  it("prices a project brought in as the compared scenario's own rows are (covers UI-PG-PROJ-013)", () => {
    const capex = model.datasets.capex!, rowsOf = (v: string, p?: string) => capex.rows.filter((r) => r.Version === v && (!p || r.Project === p));
    // Several kinds of asset and a running cost of its own; its own rise in value; its own life.
    for (const [project, parts] of [["4.2.02 Terminal extension", 5], ["4.2.03 Gate lounge expansion", 2], ["4.1.01 Apron and taxiway link", 2]] as const) {
      const tests = testsFrom(results["input:capex"], MAJOR, register(MAJOR).lines.find((l) => l.project === project)!, A, model)!;
      expect(tests.length).toBe(parts);
      expect(tests[0]!.project).toBe(project);
      const real = runMix(engine, model, { base: A, label: TRIAL, tables: { capex: { version: A, rows: [...rowsOf(A), ...rowsOf(MAJOR, project)] } } }, mixState);
      expect(real.errors).toEqual({});
      const copy = moved(run({ ...emptyTrial, brought: { [project]: { from: MAJOR, tests } } })), same = moved(real.results);
      copy.forEach((v, i) => expect(v).toBeCloseTo(same[i]!, 8));
    }
    // A name the shown scenario already has, for no money, is left to it.
    const roof = "1.2.08 Terminal roof renewal B", named = testsFrom(results["input:capex"], A, mine.lines.find((l) => l.project === roof)!, MAJOR, model)!;
    expect(named.map((t) => t.project)).toEqual([`${roof} \u00b7 Buildings`]);
    expect(runMix(engine, model, trialMix(model, MAJOR, { ...emptyTrial, brought: { [roof]: { from: A, tests: named } } })!, mixState).errors).toEqual({});
    expect(others({ ...emptyTrial, brought: { [roof]: { from: A, tests: named } } }, undefined, register(MAJOR), MAJOR, A).find((r) => r.name === roof)).toMatchObject({ off: false, part: false });
    const bad = { ...results["input:capex"]!, rows: results["input:capex"]!.rows.map((r) => (r.Project === roof ? { ...r, Amount: "-5" } : r)) };
    expect(testsFrom(bad, A, mine.lines.find((l) => l.project === roof)!, MAJOR, model)).toBeNull();
    expect(readFileSync("src/app/components/pages/ProjectsPage.tsx", "utf8")).toContain('rows.every((r) => r.off && r.kind === "other" && !r.tests.length)');
  });

  it("totals what is in as tried, with no sentence over the table (covers UI-PG-PROJ-014)", () => {
    const plan = mine.lines.filter((l) => l.plan === "Renewals & Sustaining").map((l) => l.project), trial = withProjects(emptyTrial, plan, false), ran = run(trial), out = draw({ trial, tried: { results: ran, busy: false, error: null } });
    expect(out).toMatch(/<tfoot>.*4 of 108 projects.*65\.7.*2\.28/);
    expect(draw()).toMatch(/<tfoot>.*All 108 projects.*115\.7.*2\.70/);
    for (const page of [out, draw()]) { expect(page).not.toContain("pg-fact"); expect(page).not.toContain("a passenger, in PSE5"); }
  });

  it("moves and resizes a project brought in as its own rows would be (covers UI-PG-PROJ-015)", () => {
    const project = "4.2.02 Terminal extension", capex = model.datasets.capex!, rowsOf = (v: string, p?: string) => capex.rows.filter((r) => r.Version === v && (!p || r.Project === p)), inIt = withRows(emptyTrial, [others(emptyTrial, undefined).find((r) => r.name === project)!], true);
    for (const [later, size] of [[1, -20], [-3, 50], [2, 0], [0, -100]] as const) {
      const trial = withChange(inIt, others(inIt, undefined).find((r) => r.name === project)!, { later, size }), ran = run(trial);
      const real = runMix(engine, model, { base: A, label: TRIAL, tables: { capex: { version: A, rows: [...rowsOf(A), ...rowsOf(MAJOR, project)] } }, capex: [{ column: "Project", name: project, ...(later ? { shiftYears: later } : {}), ...(size ? { scale: String(1 + size / 100) } : {}) }] }, mixState);
      expect(real.errors).toEqual({});
      moved(ran).forEach((v, i) => expect(v, `${later} ${size}`).toBeCloseTo(moved(real.results)[i]!, 8));
      if (later !== 1) continue;
      expect(others(trial, ran.project_impacts).find((r) => r.name === project)).toMatchObject({ spend: "137600", opens: "FY2033", changed: "1 year later, 80% of its cost", differs: "Costs $172.0m, opens FY2032", off: false });
      expect(draw({ against: MAJOR, trial, tried: { results: ran, busy: false, error: null } })).toContain("Brought in, 1 year later, 80% of its cost");
      expect(withChange(trial, others(trial, undefined).find((r) => r.name === project)!, { later: 0, size: 0 })).toEqual(inIt);
    }
    // The scenario's own are changed as before.
    expect(withChange(emptyTrial, projectRows(mine, null, null, emptyTrial)[0]!, { later: 1 })).toEqual(setProject(emptyTrial, RUNWAY, { later: 1 }));
  });

  it("prices one project in and out with everything else held, and calls the table's figure what it is (covers UI-PG-PROJ-017)", () => {
    const cents = (v: number) => Math.round(v * 100), price = (r: Record<string, Table>) => answerRows(results.average_price, A, r.average_price, null).map((x) => cents(Number(x.tried!.toFixed(2))));
    const ran = (mix: ReturnType<typeof aloneMix>) => { const r = runMix(engine, model, mix, mixState); expect(r.errors).toEqual({}); return r.results; };
    const effect = (trial: Trial, row: ReturnType<typeof projectRows>[number]) => { const asked = effectMixes(model, A, trial, row)!; const [a, b] = asked.mixes.map(ran); return { asked, rows: projectEffect(results.average_price, A, a!.average_price, b!.average_price), with: a!, without: b! }; };
    const own = (trial: Trial) => projectRows(mine, null, theirs, trial), runway = own(emptyTrial).find((r) => r.name === RUNWAY)!;

    // With nothing else tried: the scenario as it is, against the scenario without the runway.
    const alone = effect(emptyTrial, runway);
    expect(alone.asked).toEqual({ mixes: [aloneMix(A), trialMix(model, A, withProjects(emptyTrial, [RUNWAY], false))], alone: 0 });
    expect(pricesAlone(results.average_price, A, alone.with.average_price)).toBe(true);
    expect(alone.rows.map((e) => [e.period, e.years])).toEqual([["PSE4", "FY2026 to FY2028"], ["PSE5", "FY2029 to FY2033"], ["PSE6", "FY2034 to FY2038"]]);
    expect(alone.rows.map((e) => [e.with, e.without, e.adds].map(cents))).toEqual([[1583, 1583, 0], [1946, 1831, 115], [1682, 1596, 86]]);
    // What is written agrees with itself: the difference is of the two prices as written.
    for (const e of alone.rows) expect(cents(e.adds)).toBe(cents(Number(e.with.toFixed(2))) - cents(Number(e.without.toFixed(2))));
    // The table's figure is the project's allocated cost, which is not that: so it is not called what the project adds.
    expect(periods.map((p) => Number(runway.adds[p]).toFixed(2))).toEqual(["0.58", "1.29", "0.98"]);
    expect(ALLOCATED).toBe("Allocated cost per passenger");
    const out = draw();
    expect(out).toContain(`>${ALLOCATED}<`);
    expect(out.toLowerCase()).not.toContain("adds per passenger");

    // With another change being tried, both runs hold it: the two differ in the runway alone.
    const bagsOut = withProjects(emptyTrial, [BAGS], false), held = effect(bagsOut, own(bagsOut).find((r) => r.name === RUNWAY)!);
    expect(held.asked).toEqual({ mixes: [trialMix(model, A, bagsOut), trialMix(model, A, withProjects(bagsOut, [RUNWAY], false)), aloneMix(A)], alone: 2 });
    expect(price(held.with)).toEqual(price(run(bagsOut)));
    expect(held.rows.map((e) => cents(e.with))).toEqual(price(run(bagsOut)));
    expect(held.rows.map((e) => cents(e.without))).toEqual(price(run(withProjects(bagsOut, [RUNWAY], false))));

    // Left out, it is priced as put back: what the panel says taking it out did, the other way round.
    const out1 = withProjects(emptyTrial, [RUNWAY], false), back = effect(out1, own(out1).find((r) => r.name === RUNWAY)!);
    expect(back.asked).toEqual({ mixes: [aloneMix(A), trialMix(model, A, out1)], alone: 0 });
    expect(back.rows.map((e) => cents(e.adds))).toEqual(answerRows(results.average_price, A, run(out1).average_price, null).map((x) => 0 - cents(priceStep(x.shown, x.tried!))));

    // Moved or resized, it is priced as moved or resized.
    const later = setProject(emptyTrial, RUNWAY, { later: 2 }), shifted = effect(later, own(later).find((r) => r.name === RUNWAY)!);
    expect(shifted.asked.mixes[0]).toEqual(trialMix(model, A, later));
    // Neither run is the scenario as it is, so it is asked for with them, to check the pair against (UI-PG-058).
    expect([shifted.asked.alone, shifted.asked.mixes[2]]).toEqual([2, aloneMix(A)]);
    expect(shifted.rows.map((e) => cents(e.with))).toEqual(price(run(later)));
    expect(shifted.rows.map((e) => cents(e.without))).toEqual(alone.rows.map((e) => cents(e.without)));

    // One only the compared scenario has is priced as brought in; one that cannot be carried is not priced.
    const lounge = others(emptyTrial, undefined).find((r) => r.name === "4.2.03 Gate lounge expansion")!, brought = effectMixes(model, A, emptyTrial, lounge)!;
    expect(brought).toEqual({ mixes: [trialMix(model, A, withRows(emptyTrial, [lounge], true)), aloneMix(A)], alone: 1 });
    expect(effectMixes(model, A, emptyTrial, { ...lounge, tests: [] })).toBeNull();

    // A test project: with it is the trial as it stands.
    const added = { ...emptyTrial, tests: [typed().project!] }, row = others(added, undefined).find((r) => r.kind === "test")!;
    expect(row.name).toBe("Test project");
    expect(effectMixes(model, A, added, row)).toEqual({ mixes: [trialMix(model, A, added), aloneMix(A)], alone: 1 });

    // On a phone a period to a row; six or more take one line each, so all of them are in view with the controls under them.
    const css = readFileSync("src/app/components/pages/projects.css", "utf8"), phone = css.slice(css.indexOf("/* UI-PG-PROJ-017: a period to a row"));
    expect(phone).toMatch(/\.pg-projects-effect \.pg-tiles \{ grid-auto-flow: row/);
    expect(phone).toMatch(/\.pg-tiles-many > \.pg-tile\.pg-tile \{ grid-template-columns: minmax\(34px, max-content\) auto minmax\(0, 1fr\)/);
    expect(phone).toMatch(/\.pg-tiles-many \.pg-tile-name > span \{ display: none/);
  });

  it("keeps its columns still, and three periods in view on a phone (covers UI-PG-PROJ-016)", () => {
    const wide = draw(), phone = draw({ phone: true });
    expect(wide).toMatch(/pg-bars-fill.*table-layout:fixed.*<col style="width:clamp\(64px, 10cqw, 190px\)"\/>/);
    expect(phone).toMatch(/pg-bars-under.*<col style="width:clamp\(126px, calc\(100cqw - 222px\), 210px\)"\/><col style="width:56px"\/><col style="width:56px"\/><col style="width:56px"\/>/);
    expect(readFileSync("src/app/components/pages/ProjectsPage.tsx", "utf8")).toMatch(/many = n > 4, tight = many \|\| small \|\| narrow[^]*dense=\{tight\} bars=\{tight \? "under" : "fill"\}/);
  });
});
