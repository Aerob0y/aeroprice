// @vitest-environment jsdom
/**
 * Rules added after a second independent review of the pages UI (UI-PG-058, 064 to 068, UI-PG-MOVED-007, 008, UI-PG-PROJ-003,
 * 018, 019, UI-PG-COST-009, UI-PRICING-001), each tried on the reviewer's own case: figures against a fresh run of the whole
 * model on Ridgeway Alpine, and presses, waits and late answers in a browser's document with the clock held. Nothing here
 * reads the source as text.
 */
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Answer, ANSWER, ANSWER_TRIED, canKeep } from "../src/app/components/pages/Answer.js";
import { CostsPage } from "../src/app/components/pages/CostsPage.js";
import { MovedPage } from "../src/app/components/pages/MovedPage.js";
import { PricePage } from "../src/app/components/pages/PricePage.js";
import { ProjectsPage } from "../src/app/components/pages/ProjectsPage.js";
import { Sheet } from "../src/app/components/pages/Sheet.js";
import { TRIAL_WAIT, useTrial, WAIT_TO_KEEP, type TrialArgs, type TrialState } from "../src/app/components/pages/useTrial.js";
import { centsOf, stepsTable, tableCsv } from "../src/app/pages/figure.js";
import { apartFrom, differsWords, effectMixes, figureYears, keptRegister, projectRows, readTest, SAME, testChoices, testsFrom, totalsOf, withChange, type TestForm } from "../src/app/pages/projects.js";
import { aloneMix, answerRows, barredFrom, cannotStep, cannotTry, dependsOn, emptyTrial, exactPrice, isEmpty, isOut, pricedPeriods, pricesAlone, setDivision, setOut, setProject, trialChips, trialMix, type Trial } from "../src/app/pages/trial.js";
import { scenarioGroups, type Workspace } from "../src/app/pages/workspace.js";
import { pricingGroups } from "../src/app/pricings.js";
import { bundledAppState } from "../src/app/southlake.js";
import { TRIAL } from "../src/app/tryIt.js";
import type { RunMixes } from "../src/app/useEngine.js";
import { pricingList } from "../src/app/versionList.js";
import { modelNodes } from "../src/calc/registry.js";
import { mixState } from "../src/calc/versions.js";
import type { MixedRun, RunMix } from "../src/contracts/run.js";
import type { ModelState } from "../src/contracts/state.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { runMix } from "../src/engine/mix.js";
import { bridgeMixes, bridgeSteps } from "../src/graphing/pricingBridge.js";
import { projectRegister } from "../src/graphing/projectRegister.js";
import { applyEdit, KeptOptionSchema, toModelState, type AppState } from "../src/state/app.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
class Watch { observe() {} unobserve() {} disconnect() {} }
(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= Watch;

const A = "Minimal capex", B = "Last plan", MAJOR = "Major redevelopment", HIGH = "Major high growth";
const IDS = ["average_price", "prices", "input:parameters", "input:capex", "project_impacts", "input:asset_classes", "allocation", "input:opex", "opex_forecast", "opex_per_passenger", "input:traffic"];
function priced(app: AppState) {
  const { model, raw } = toModelState(app), engine = new Engine(modelNodes(model.datasets));
  expect(engine.run(model).errors).toEqual({});
  const results: Record<string, Table> = Object.fromEntries(IDS.filter((id) => engine.has(id)).map((id) => [id, engine.result(id)]));
  const mixed = (mix: RunMix) => { const run = runMix(engine, model, mix, mixState); expect(run.errors).toEqual({}); return run.results; };
  return { model, raw, engine, results, average: results.average_price!, mixed };
}
const stock = priced(bundledAppState("ridgeway")), { model, raw, results, average } = stock;

/**
 * Ridgeway with "Major high growth" charged the prices of the scenario it is compared with up to FY2033, and given that
 * scenario's passengers: the two then start from the same prices, so a run of it alone cannot tell that it depends on the other.
 */
function chargedApp(): AppState {
  const app = bundledAppState("ridgeway"), source = app.sources.pricings!, [header, ...rows] = source.raw as unknown as (string | null)[][];
  const col = header!.indexOf("Show");
  header![col] = "Charged to";
  (source.marking as unknown as { columns: { name: string }[] }).columns[col]!.name = "Charged to";
  for (const r of rows) { r[col] = r[0] === HIGH ? "FY2033" : ""; if (r[0] === HIGH) r[header!.indexOf("Traffic")] = A; }
  return app;
}
const setStatus = (app: AppState, pricing: string, status: string): AppState => { const rawRows = app.sources.pricings!.raw, row = rawRows.findIndex((r) => r[0] === pricing); return applyEdit(app, { kind: "setCell", dataset: "pricings", row, col: rawRows[0]!.indexOf("Status"), value: status }, "2027-01-02T00:00:00Z"); };

let root: Root | null = null, host: HTMLElement | null = null;
const mount = (node: ReactNode): HTMLElement => { host = document.createElement("div"); document.body.append(host); root = createRoot(host); act(() => root!.render(node)); return host; };
const again = (node: ReactNode) => act(() => root!.render(node));
const unmount = () => { if (root) act(() => root!.unmount()); root = null; host?.remove(); host = null; };
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const press = (el: Element) => act(() => { (el as HTMLElement).click(); });
const words = (box: Element | null) => (box?.textContent ?? "").replace(/\s+/g, " ").trim();
/** Words as a page writes them: a year in a sentence is written short ("FY33"). */
const written = (text: string | null) => (text ?? "").replace(/FY20(\d\d)/g, "FY$1");
const type = (input: HTMLInputElement, text: string) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
  input.dispatchEvent(new Event("input", { bubbles: true }));
});
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { unmount(); vi.useRealTimers(); vi.unstubAllGlobals(); });

// ---- The engine, stood in for: every run asked for waits here until the test answers it.
interface Asked { mixes: RunMix[]; nodes: string[]; answer: (...by: number[]) => Promise<void> }
/** A scenario's own prices under the trial's name, each moved by so many dollars. */
const moved = (of: string, by: number, from: Table = average): Table => ({ ...from, rows: from.rows.filter((r) => r.Version === of).map((r) => ({ ...r, Version: TRIAL, "Average price": r["Average price"] === null || r["Average price"] === "" ? r["Average price"] : String(Number(r["Average price"]) + by), Revenue: null })) });
function engineStandIn(of: (mix: RunMix) => string = () => A, from: Table = average) {
  const asked: Asked[] = [];
  const runMixes: RunMixes = (channel, mixes, nodes) => new Promise((resolve) => {
    const id = asked.length + 1;
    asked.push({ mixes, nodes, answer: (...by) => act(async () => { resolve({ type: "mixes", id, channel, ms: 0, runs: mixes.map((mix, i) => ({ label: TRIAL, mix, results: { average_price: moved(of(mix), by[i] ?? 0, from) }, errors: {} }) as unknown as MixedRun) }); }) });
  });
  return { asked, runMixes };
}
const workspace = (over: Partial<Workspace> = {}): Workspace => {
  const shown = over.shown ?? A, against = over.against === undefined ? B : over.against, all = over.results ?? results;
  return {
    results, model, raw, shown, against, nameOf: (s) => s, periods: pricedPeriods(all.average_price, shown), trial: emptyTrial, setTrial: () => undefined, tried: { results: null, busy: false, error: null }, want: () => () => undefined,
    answer: answerRows(all.average_price, shown, null, against), keep: null, keeping: null, suggestName: () => "Kept", apply: () => undefined, applyAll: () => null, undo: null, go: () => undefined, pack: () => undefined, ctx: {} as Workspace["ctx"],
    phone: false, readOnly: false, presenting: false, busy: false, source: "", step: 0, barred: null, period: null, pickPeriod: () => undefined, hold: null, setHold: () => undefined, ...over,
  };
};
function Probe({ args, out }: { args: TrialArgs; out: { now: TrialState | null } }) { out.now = useTrial(args); return null; }
function trialOf(over: Partial<TrialArgs> = {}) {
  const engine = engineStandIn(), out: { now: TrialState | null } = { now: null };
  const base: TrialArgs = { on: true, model, shown: A, against: B, results, priced: [A, B], settled: true, ready: true, runMixes: engine.runMixes, taken: () => [A, B], save: () => null, show: () => undefined, failed: () => undefined, ...over };
  mount(<Probe args={base} out={out} />);
  return { ...engine, now: () => out.now!, set: (costs: number) => act(() => out.now!.setTrial({ ...emptyTrial, costs })) };
}

// ---- 1. A scenario whose prices depend on another's

describe("a scenario charged another's prices", () => {
  const charged = priced(chargedApp()), versions = charged.model.datasets.versions;
  const whole = (dataset: "opex" | "capex", change: (r: Table["rows"][number]) => Table["rows"]) => {
    const t = charged.model.datasets[dataset]!, rows = t.rows.flatMap((r) => (r.Version === HIGH ? change(r) : [r]));
    // The whole model priced again with the change made in its own input.
    const m: ModelState = { ...charged.model, datasets: { ...charged.model.datasets, [dataset]: { ...t, rows } } }, e = new Engine(modelNodes(m.datasets));
    expect(e.run(m).errors).toEqual({});
    return answerRows(e.result("average_price"), HIGH, null, null);
  };

  it("cannot be told by running it alone where the two start from the same prices, so what the model says of it decides (covers UI-PG-058)", () => {
    // The check of the first review passes: alone, it gives its own prices.
    expect(pricesAlone(charged.average, HIGH, charged.mixed(aloneMix(HIGH)).average_price)).toBe(true);
    // Yet a change tried in a run of it alone loses the prices it is charged. Both of the reviewer's cases, against the whole model run again:
    const preview = (trial: Partial<Trial>) => answerRows(charged.average, HIGH, charged.mixed(trialMix(charged.model, HIGH, { ...emptyTrial, ...trial })!).average_price, null);
    const cases: [Partial<Trial>, ReturnType<typeof whole>][] = [
      [{ divisions: { Operations: -100 } }, whole("opex", (r) => [r.Division === "Operations" ? { ...r, Amount: "0" } : r])],
      [{ projects: { "4.2.02 Terminal extension": { off: true } } }, whole("capex", (r) => (r.Project === "4.2.02 Terminal extension" ? [] : [r]))],
    ];
    for (const [trial, full] of cases) {
      const tried = preview(trial), at = tried.findIndex((r) => r.period === "PSE5");
      // The whole model leaves the charged period's price where it is; the run alone moves it by more than a dollar.
      expect(centsOf(full[at]!.shown)).toBe(centsOf(tried[at]!.shown));
      expect(Math.abs(centsOf(tried[at]!.tried!) - centsOf(full[at]!.shown))).toBeGreaterThan(100);
    }
    // So it is refused from what the model says of it, before anything is run, in words that name the other scenario.
    expect(dependsOn(versions, HIGH)).toEqual({ on: MAJOR, how: "charged", to: "FY2033" });
    expect(barredFrom(versions, HIGH)).toBe(`A change cannot be tried on ${HIGH} here yet. It is charged the prices of ${MAJOR} up to FY2033.`);
    // A scenario priced on its own inputs is not.
    for (const v of [A, B, MAJOR]) expect([dependsOn(versions, v), barredFrom(versions, v)], v).toEqual([null, null]);
    for (const v of [A, B, MAJOR, HIGH]) expect(barredFrom(model.datasets.versions, v), v).toBeNull();
  }, 240000);

  it("is refused as an outturn too, and the steps between two scenarios are withheld where either end is one (covers UI-PG-058, UI-PG-MOVED-007)", () => {
    const outturn = toModelState(setStatus(bundledAppState("ridgeway"), HIGH, "Outturn")).model.datasets.versions;
    expect(dependsOn(outturn, HIGH)).toEqual({ on: MAJOR, how: "outturn", to: "" });
    expect(barredFrom(outturn, HIGH)).toBe(`A change cannot be tried on ${HIGH} here yet. It is what happened against ${MAJOR}: it is charged that scenario's prices at first, and the difference is settled between the two.`);
    expect(cannotTry(outturn, HIGH)).toBe(barredFrom(outturn, HIGH));
    // Whichever way round the two are compared, no step is given: none could be put down to an input that is the same in both.
    const said = `The steps between these cannot be worked out here yet. ${HIGH} is charged the prices of ${MAJOR} up to FY2033.`;
    expect([cannotStep(versions, MAJOR, HIGH), cannotStep(versions, HIGH, MAJOR), cannotStep(versions, A, HIGH)]).toEqual([said, said, said]);
    expect(cannotStep(outturn, HIGH, A)).toBe(`The steps between these cannot be worked out here yet. ${HIGH} is what happened against ${MAJOR}, and is charged that scenario's prices at first.`);
    expect([cannotStep(versions, A, B), cannotStep(versions, MAJOR, A), cannotStep(model.datasets.versions, HIGH, MAJOR)]).toEqual([null, null, null]);
  }, 120000);

  it("takes no change, asks for no run and keeps nothing (covers UI-PG-058)", () => {
    const save = vi.fn(() => null), t = trialOf({ model: charged.model, results: charged.results, shown: HIGH, against: MAJOR, priced: [A, B, MAJOR, HIGH], save });
    expect(t.now().barred).toBe(barredFrom(versions, HIGH));
    t.set(5);
    wait(TRIAL_WAIT * 4);
    expect([isEmpty(t.now().trial), t.asked.length, t.now().tried]).toEqual([true, 0, { results: null, busy: false, error: null }]);
    expect(t.now().keep!("Anything")).toBe(barredFrom(versions, HIGH));
    expect(save).not.toHaveBeenCalled();
  });

  it("says why in the panel before anything is pressed, and prices no project in and out of it (covers UI-PG-058, UI-PG-PROJ-017)", () => {
    const barred = barredFrom(versions, HIGH)!, ws = (over: Partial<Workspace> = {}) => workspace({ model: charged.model, results: charged.results, shown: HIGH, against: MAJOR, barred, ...over });
    const panel = mount(<Answer ws={ws()} />);
    expect(words(panel.querySelector(".pg-barred"))).toBe(written(barred));
    expect(words(panel.querySelector("h2"))).toBe(ANSWER);
    unmount();
    // A project opened: the same words stand where its price with and without would, and nothing is asked of the engine.
    const engine = engineStandIn(() => HIGH, charged.average), box = mount(<ProjectsPage ws={ws({ ctx: { runMixes: engine.runMixes } as Workspace["ctx"] })} />);
    press([...box.querySelectorAll("button.pg-row-name")].find((b) => (b.textContent ?? "").includes("Terminal extension"))!);
    expect(words(box.querySelector(".pg-projects-effect [role=status]"))).toBe(written(barred));
    expect(engine.asked.length).toBe(0);
    // And no tick, stepper or new project takes a change.
    expect([...box.querySelectorAll<HTMLInputElement>("input[type=checkbox]")].every((c) => c.disabled)).toBe(true);
    expect(box.querySelector<HTMLButtonElement>(".pg-projects-new")!.disabled).toBe(true);
    expect([...box.querySelectorAll<HTMLButtonElement>(".pg-projects-steps button")].every((b) => b.disabled)).toBe(true);
  });
});

// ---- 2. What moved it

describe("the steps between two scenarios", () => {
  const steps = bridgeSteps(["traffic", "opex", "capex", "parameters"]), bridge = bridgeMixes(B, A, steps);
  const page = (over: Partial<Workspace> = {}) => {
    const engine = engineStandIn((mix) => (mix === undefined ? A : mix.label === TRIAL ? mix.base : A)), ws = workspace({ ctx: { runMixes: engine.runMixes, versioned: ["traffic", "opex", "capex", "parameters", "pricings"] } as unknown as Workspace["ctx"], ...over });
    return { ...engine, ws, box: mount(<MovedPage ws={ws} />) };
  };
  const share = (box: HTMLElement) => box.querySelector<HTMLButtonElement>(".pg-share > button")!;
  /** The steps' picture in words: the two ends, and between them each step with its sign. */
  const drawing = (box: HTMLElement) => box.querySelector('svg.pg-drawing[aria-label^="From"]')?.getAttribute("aria-label") ?? "";

  it("are asked for with each end run alone, and given only where each end is then itself (covers UI-PG-MOVED-007)", async () => {
    const p = page();
    expect(p.asked.map((a) => a.mixes)).toEqual([[...bridge, aloneMix(B), aloneMix(A)]]);
    // The steps in, and each end alone as the model has it: the steps are given.
    await p.asked[0]!.answer(...bridge.map((_, i) => 0.1 * (i + 1)), 0, 0);
    expect(p.box.querySelector(".pg-moved-say")).toBeNull();
    expect(drawing(p.box)).toMatch(/Last plan \$\d+\.\d\d, .*[+−]\$\d+\.\d\d.*, Minimal capex \$\d+\.\d\d/);
    unmount();
    // The compared scenario, run alone, is not itself: no step is given, and the two prices stand with why between them.
    const q = page();
    await q.asked[0]!.answer(...bridge.map(() => 0.2), 0.75, 0);
    expect(words(q.box.querySelector(".pg-moved-withheld"))).toBe("The steps between these cannot be worked out here yet. The price of one of them also depends on another scenario.");
    expect(drawing(q.box)).toMatch(/^From Last plan to Minimal capex: Last plan \$\d+\.\d\d, Minimal capex \$\d+\.\d\d$/);
    unmount();
    // Nor where the shown one is not.
    const r = page();
    await r.asked[0]!.answer(...bridge.map(() => 0.2), 0, -0.4);
    expect(r.box.querySelector(".pg-moved-withheld")).not.toBeNull();
    expect(drawing(r.box)).not.toMatch(/[+−]\$/);
  });

  it("are not asked for at all where the model says an end depends on another scenario (covers UI-PG-MOVED-007)", () => {
    const charged = priced(chargedApp());
    const engine = engineStandIn(() => HIGH, charged.average);
    const box = mount(<MovedPage ws={workspace({ model: charged.model, results: charged.results, shown: MAJOR, against: HIGH, ctx: { runMixes: engine.runMixes, versioned: ["traffic", "opex", "capex", "parameters", "pricings"] } as unknown as Workspace["ctx"] })} />);
    expect(engine.asked.length).toBe(0);
    expect(words(box.querySelector(".pg-moved-withheld"))).toBe(written(cannotStep(charged.model.datasets.versions, HIGH, MAJOR)));
    // The two prices still stand: both are the model's own.
    expect(words(box.querySelector(".pg-tiles"))).toContain("$");
  }, 120000);

  it("let nothing of the card be taken away until they are in, and head the numbers' first column (covers UI-PG-MOVED-008)", async () => {
    const p = page();
    // Working out the steps: the card says so, and its Share is off, so no numbers go out with the two ends alone.
    expect(words(p.box.querySelector(".pg-moved-say"))).toBe("Working out the steps…");
    expect(share(p.box).disabled).toBe(true);
    await p.asked[0]!.answer(...bridge.map((_, i) => 0.1 * (i + 1)), 0, 0);
    expect(share(p.box).disabled).toBe(false);
    // The numbers name what each row is: the first column is headed for what it holds, not for the unit.
    const table = stepsTable({ title: "From Last plan to Minimal capex", unit: "$ per passenger", sub: "PSE5", fmt: String, from: { name: B, value: 20.96 }, to: { name: A, value: 19.46 }, steps: [{ name: "Passengers", value: -1.5 }] });
    expect(tableCsv(table).split("\n").slice(3, 7)).toEqual(["Item,$ per passenger", "Last plan,20.96", "Passengers,-1.5", "Minimal capex,19.46"]);
  });
});

// ---- 3. Keep

describe("keeping a trial", () => {
  it("waits for the answer to the changes as they now are, priced and checked (covers UI-PG-064)", async () => {
    const save = vi.fn(() => null), t = trialOf({ save });
    t.set(5);
    // Before the run is even asked for, and while it is on its way: nothing is kept.
    expect(t.now().keep!("Too soon")).toBe(WAIT_TO_KEEP);
    wait(TRIAL_WAIT);
    expect([t.asked.length, t.now().keep!("Too soon")]).toEqual([1, WAIT_TO_KEEP]);
    expect(save).not.toHaveBeenCalled();
    await t.asked[0]!.answer(0.5, 0);
    // Changed again after the answer: what is on screen is the answer to the change before.
    t.set(6);
    expect(t.now().keep!("Too soon")).toBe(WAIT_TO_KEEP);
    wait(TRIAL_WAIT);
    await t.asked[1]!.answer(0.6);
    let said: string | null = "";
    act(() => { said = t.now().keep!("Dearer to run"); });
    expect([said, save.mock.calls.length, (save.mock.calls[0] as unknown as [string, RunMix])[1]]).toEqual([null, 1, trialMix(model, A, { ...emptyTrial, costs: 6 }, "Dearer to run")]);
  });

  it("is refused where the check came back wrong, however fast Save was pressed (covers UI-PG-064)", async () => {
    const save = vi.fn(() => null), t = trialOf({ save });
    t.set(5);
    wait(TRIAL_WAIT);
    // Save pressed while the first answer, and the check with it, is still on its way.
    expect(t.now().keep!("Slipped through")).toBe(WAIT_TO_KEEP);
    await t.asked[0]!.answer(1.88, 0.06);
    expect(t.now().keep!("Slipped through")).toBe(cannotTry(model.datasets.versions, A));
    expect(save).not.toHaveBeenCalled();
  });

  it("is off in the panel, and in its name box, until the answer is in (covers UI-PG-064, UI-PG-066)", () => {
    const keep = vi.fn(() => null), trial: Trial = { ...emptyTrial, costs: 5 }, done = { results: { average_price: moved(A, 0.5) }, busy: false, error: null };
    const pending = { results: null, busy: true, error: null };
    expect([canKeep(workspace({ trial, tried: done })), canKeep(workspace({ trial, tried: pending })), canKeep(workspace({ trial, tried: { ...done, busy: true } })), canKeep(workspace({ trial, tried: done, hold: "Update it first." })), canKeep(workspace({ trial, tried: { results: null, busy: false, error: "No" } }))]).toEqual([true, false, false, false, false]);
    const box = mount(<Answer ws={workspace({ trial, tried: pending, keep })} />), button = () => [...box.querySelectorAll<HTMLButtonElement>("button")].find((b) => /Keep as a scenario|Save|Working it out/.test(b.textContent ?? ""))!;
    expect(words(box.querySelector("h2"))).toBe(ANSWER_TRIED);
    expect(button().disabled).toBe(true);
    again(<Answer ws={workspace({ trial, tried: done, keep })} />);
    expect(button().disabled).toBe(false);
    press(button());
    // The name box is open; another change is made, so the answer on screen is behind again: Save is off, and Enter saves nothing.
    again(<Answer ws={workspace({ trial: { ...trial, costs: 6 }, tried: { ...done, busy: true }, keep })} />);
    expect([button().textContent, button().disabled]).toEqual(["Working it out…", true]);
    act(() => { box.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    expect(keep).not.toHaveBeenCalled();
    // Something typed on the page and not yet in the trial: said over Save, which stays off.
    again(<Answer ws={workspace({ trial, tried: done, keep, hold: "Update the edits to New pier, or discard them, first." })} />);
    expect([button().disabled, words(box.querySelector(".pg-waits"))]).toEqual([true, "Update the edits to New pier, or discard them, first."]);
    again(<Answer ws={workspace({ trial, tried: done, keep })} />);
    act(() => { box.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    expect(keep).toHaveBeenCalledTimes(1);
  });
});

// ---- 4. The projects table

describe("a project kept in parts", () => {
  const NAME = "4.2.04 Terminal refurbishment", KEPT = "With the refurbishment";
  it("is all its parts while changes are tried on the kept scenario: its cost and what it is allocated stay whole (covers UI-PG-PROJ-018)", () => {
    const register = (of: typeof stock, version: string) => projectRegister(of.results.project_impacts, of.results["input:capex"], of.results["input:asset_classes"], version, of.results.allocation)!;
    const line = register(stock, MAJOR).lines.find((l) => l.project === NAME)!, tests = testsFrom(results["input:capex"], MAJOR, line, A, model)!;
    expect(tests.length).toBe(3);
    const option = KeptOptionSchema.parse({ name: KEPT, base: A, mix: trialMix(model, A, { ...emptyTrial, brought: { [NAME]: { from: MAJOR, tests } } }, KEPT)! });
    const kept = priced(applyEdit(bundledAppState("ridgeway"), { kind: "keepOption", option }, "2027-01-02T00:00:00Z")), capex = kept.results["input:capex"];
    const reg = keptRegister(register(kept, KEPT), capex)!, before = projectRows(reg, null, null, emptyTrial), was = before.find((r) => r.name === NAME)!;
    expect([was.names.length, was.spend, line.spend]).toEqual([3, "70000", "70000"]);
    // Passenger growth alone is tried: the project is not touched.
    const trial: Trial = { ...emptyTrial, growth: { 2030: 12 } }, ran = kept.mixed(trialMix(kept.model, KEPT, trial)!), tried = projectRegister(ran.project_impacts, undefined, undefined, TRIAL)!;
    const parts = tried.lines.filter((l) => was.names.includes(l.project));
    expect(parts.map((l) => Number(l.spend)).sort((a, b) => a - b)).toEqual([5000, 10000, 55000]);
    const after = projectRows(reg, tried, null, trial), now = after.find((r) => r.name === NAME)!;
    // Before the fix the row took the first part alone: $55.0m, and a lower allocation.
    expect(now.spend).toBe("70000");
    for (const p of reg.periods) expect(Number(now.adds[p] ?? 0), p).toBeCloseTo(parts.reduce((t, l) => t + Number(l.perPassenger[p] ?? 0), 0), 9);
    expect(Number(now.adds.PSE6)).toBeGreaterThan(Number(parts.find((l) => Number(l.spend) === 55000)!.perPassenger.PSE6));
    // Every project is still there, and the total cost is what it was.
    expect([after.length, totalsOf(after, reg.periods).spend]).toEqual([before.length, totalsOf(before, reg.periods).spend]);
    // Moved as one, it is moved in all its parts.
    expect(Object.keys(withChange(emptyTrial, now, { later: 1 }).projects).sort()).toEqual([...was.names].sort());
  }, 240000);
});

describe("what a project reads as in the compared scenario", () => {
  it("is from its cost itself, never the rounded figure: a difference the millions hide is said (covers UI-PG-PROJ-003)", () => {
    const mine = { spend: "120", commissioned: "FY2030" };
    expect(differsWords(mine, { spend: "132", commissioned: "FY2030" })).toBe("Costs $12k more");
    expect(differsWords({ spend: "132", commissioned: "FY2030" }, mine)).toBe("Costs $12k less");
    expect(differsWords(mine, { spend: "120.4", commissioned: "FY2031" })).toBe("Costs $400 more, opens FY2031");
    expect(differsWords(mine, { spend: "120.0000", commissioned: "FY2030" })).toBe(SAME);
    // A difference the table does show is still written as the table writes it.
    expect(differsWords({ spend: "1000", commissioned: "FY2030" }, { spend: "32000", commissioned: "FY2030" })).toBe("Costs $32.0m");
  });
});

describe("the years an opened project is drawn over", () => {
  it("take in every year the trial has moved its money to (covers UI-PG-PROJ-019)", () => {
    const NAME = "1.2.32 Baggage system renewal E", priced = pricedPeriods(average, A).flatMap((p) => p.years), impacts = results.project_impacts;
    const own = figureYears(priced, [NAME], impacts, [A, B], undefined, TRIAL);
    expect(own).toEqual(priced);
    // Moved a year later, its money is spent after the last priced year.
    const ran = stock.mixed(trialMix(model, A, setProject(emptyTrial, NAME, { later: 1 }))!).project_impacts!;
    const spent = ran.rows.filter((r) => r.Project === NAME && Number(r.Spend)).map((r) => String(r.FY)), last = priced[priced.length - 1]!;
    expect(spent.some((fy) => fy > last)).toBe(true);
    const drawn = figureYears(priced, [NAME], impacts, [A, B], ran, TRIAL);
    for (const fy of spent) expect(drawn).toContain(fy);
    // Every year from the first to the last, none left out between.
    expect(drawn).toEqual(Array.from({ length: drawn.length }, (_, i) => `FY${Number(drawn[0]!.slice(2)) + i}`));
    expect(drawn.slice(0, priced.length)).toEqual(priced);
  }, 120000);
});

describe("a test project's form", () => {
  const choices = testChoices(results, model, A, pricedPeriods(average, A)), blank: TestForm = { ...choices.blank(emptyTrial), name: "New pier", cost: "10" };
  const pier = readTest(blank, choices).project!;
  it("puts what is typed into the trial when the form is left, and Keep waits until it has (covers UI-PG-066)", () => {
    const setTrial = vi.fn(), setHold = vi.fn(), trial: Trial = { ...emptyTrial, tests: [pier] };
    const box = mount(<ProjectsPage ws={workspace({ trial, setTrial, setHold })} />);
    press([...box.querySelectorAll("button.pg-row-name")].find((b) => (b.textContent ?? "").includes("New pier"))!);
    const form = box.querySelector<HTMLFormElement>('form[aria-label="New pier"]')!, cost = [...form.querySelectorAll<HTMLInputElement>("input")].find((i) => i.value === "10")!;
    expect(setHold.mock.calls.every(([why]) => why === null)).toBe(true);
    type(cost, "100");
    // Typed, and not in the trial: Keep is told to wait, in words, and what the price effect shows is marked as before the edit.
    expect(setHold.mock.calls.at(-1)).toEqual(["Update the edits to New pier, or discard them, first."]);
    expect(setTrial).not.toHaveBeenCalled();
    expect([...form.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Update", "Discard edits", "Remove"]);
    // Leaving the form puts the edit into the trial: what is kept next is what was typed.
    act(() => { cost.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: document.body })); });
    expect(setTrial).toHaveBeenCalledTimes(1);
    const next = (setTrial.mock.calls[0] as [Trial])[0];
    expect(next.tests.map((t) => [t.project, t.spend.reduce((a, s) => a + Number(s.amount), 0)])).toEqual([["New pier", 100000]]);
    // With the trial holding it, nothing waits: the row stays open on what was typed.
    again(<ProjectsPage ws={workspace({ trial: next, setTrial, setHold })} />);
    expect([setHold.mock.calls.at(-1), cost.value, [...form.querySelectorAll("button")].map((b) => b.textContent)]).toEqual([[null], "100", ["Update", "Remove"]]);
  });

  it("does not put in what cannot be read, and gives the edit back on Discard (covers UI-PG-066)", () => {
    const setTrial = vi.fn(), setHold = vi.fn(), box = mount(<ProjectsPage ws={workspace({ trial: { ...emptyTrial, tests: [pier] }, setTrial, setHold })} />);
    press([...box.querySelectorAll("button.pg-row-name")].find((b) => (b.textContent ?? "").includes("New pier"))!);
    const form = box.querySelector<HTMLFormElement>('form[aria-label="New pier"]')!, cost = [...form.querySelectorAll<HTMLInputElement>("input")].find((i) => i.value === "10")!;
    type(cost, "ten");
    act(() => { cost.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: document.body })); });
    // Not a cost: nothing goes into the trial, and Keep still waits.
    expect(setTrial).not.toHaveBeenCalled();
    expect(setHold.mock.calls.at(-1)![0]).toContain("New pier");
    press([...form.querySelectorAll("button")].find((b) => b.textContent === "Discard edits")!);
    expect([cost.value, setHold.mock.calls.at(-1)![0]]).toEqual(["10", null]);
    // Moving from one field of the form to the next is not leaving it.
    type(cost, "20");
    act(() => { cost.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: form.querySelector("select") })); });
    expect(setTrial).not.toHaveBeenCalled();
    // The page left with an edit in the form: nothing is left waiting on it.
    unmount();
    expect(setHold.mock.calls.at(-1)).toEqual([null]);
  });

  it("says 'your other changes kept' only where there are other changes (covers UI-PG-PROJ-017)", () => {
    const reg = projectRegister(results.project_impacts, results["input:capex"], results["input:asset_classes"], A, results.allocation)!, rows = projectRows(reg, null, null, emptyTrial);
    const runway = rows.find((r) => r.name.includes("Runway"))!, out = setProject(emptyTrial, runway.name, { off: true }), later = withChange(emptyTrial, runway, { later: 1 });
    // The project's own tick, move or size are not other changes; growth, or another project, is.
    expect([emptyTrial, out, later].map((t) => isEmpty(apartFrom(t, runway)))).toEqual([true, true, true]);
    expect([{ ...emptyTrial, costs: 5 }, { ...out, growth: { 2030: 4 } }, setProject(later, rows[1]!.name, { off: true })].map((t) => isEmpty(apartFrom(t, runway)))).toEqual([false, false, false]);
    // And no pair of runs is shown unchecked: where neither is the scenario as it is, the scenario alone is asked for with them.
    expect(effectMixes(model, A, emptyTrial, runway)).toEqual({ mixes: [aloneMix(A), trialMix(model, A, out)], alone: 0 });
    const both = effectMixes(model, A, { ...emptyTrial, costs: 5 }, runway)!;
    expect([both.mixes.length, both.alone, both.mixes[2]]).toEqual([3, 2, aloneMix(A)]);
  });
});

// ---- 5. The lists of scenarios

describe("an outturn", () => {
  it("is in both pickers, under its own heading, and a status no group is for goes last (covers UI-PRICING-001, UI-PG-006)", () => {
    const versions = toModelState(setStatus(bundledAppState("ridgeway"), HIGH, "Outturn")).model.datasets.versions, shown = [A, B, MAJOR, HIGH];
    const groups = pricingGroups(versions, shown)!;
    expect(groups.find((g) => g.label === "Outturns")!.options).toEqual([HIGH]);
    expect(groups.flatMap((g) => g.options).sort()).toEqual([...shown].sort());
    const list = pricingList(groups, shown, versions, { version: A, baseline: B });
    expect(list.items.find((i) => i.label === HIGH)!.note).toBe("outturn");
    const picker = scenarioGroups(list.items, []);
    expect(picker.find((g) => g.heading === "Set and past")!.items).toContainEqual({ name: HIGH, note: "Outturn", kept: false });
    expect(picker.flatMap((g) => g.items.map((i) => i.name)).sort()).toEqual([...shown].sort());
    // A status the groups do not know is still listed.
    const odd = { ...versions!, rows: versions!.rows.map((r) => (r.Version === MAJOR ? { ...r, Status: "Draft" } : r)) };
    expect(pricingGroups(odd, shown)!.find((g) => g.label === "Other")!.options).toEqual([MAJOR]);
  });
});

// ---- 6. A price as it is written

describe("a period's average price", () => {
  it("is revenue over passengers in decimal, so a half cent is written as the model has it (covers UI-PG-067)", () => {
    const one = { columns: [], rows: [{ Version: A, FY: "FY2026", Period: "PSE4", Passengers: "1000018", "Average price": "15.005", Revenue: "15005.27009" }] } as unknown as Table;
    expect(centsOf(answerRows(one, A, null, null)[0]!.shown)).toBe(1501);
    // Without the table's revenue it is what each year's price and passengers make, still in decimal.
    const two = { columns: [], rows: [{ Version: A, FY: "FY2026", Period: "PSE4", Passengers: "3", "Average price": "15.005" }, { Version: A, FY: "FY2027", Period: "PSE4", Passengers: "1", "Average price": "15.005" }] } as unknown as Table;
    expect([exactPrice(two, A, ["FY2026", "FY2027"]), centsOf(answerRows(two, A, null, null)[0]!.shown)]).toEqual([15.005, 1501]);
    // A year of the period with no price: no figure, rather than one over the years there are.
    expect([exactPrice(two, A, ["FY2026", "FY2028"]), exactPrice(two, B, ["FY2026"]), exactPrice(undefined, A, ["FY2026"]), exactPrice(two, A, [])]).toEqual([null, null, null, null]);
    // On the model itself every period is the exact quotient of the table's own columns.
    for (const r of answerRows(average, A, null, B)) {
      const years = pricedPeriods(average, A).find((p) => p.period === r.period)!.years, rows = average.rows.filter((x) => x.Version === A && years.includes(String(x.FY)));
      expect(r.shown).toBeCloseTo(rows.reduce((t, x) => t + Number(x.Revenue), 0) * 1000 / rows.reduce((t, x) => t + Number(x.Passengers), 0), 9);
    }
  });
});

// ---- 7. Costs

describe("a division taken out", () => {
  it("keeps what it was changed by, and has it again when it is put back (covers UI-PG-COST-009)", () => {
    const plus: Trial = setDivision(emptyTrial, "Operations", 10), out = setOut(plus, "Operations", true);
    expect([isOut(plus, "Operations"), isOut(out, "Operations"), out.divisions.Operations]).toEqual([false, true, 10]);
    // One change, in words; the +10% waits under it.
    expect(trialChips(out).map((c) => c.label)).toEqual(["Without Operations"]);
    // The run has none of its cost, whatever it was changed by.
    const amounts = (t: Trial) => (trialMix(model, A, t)!.tables!.opex!.rows as Table["rows"]).filter((r) => r.Division === "Operations").map((r) => Number(r.Amount));
    expect(amounts(out).every((v) => v === 0)).toBe(true);
    expect(amounts(plus).some((v) => v > 0)).toBe(true);
    // Put back, by the page or by the chip's Remove: the trial is what it was.
    expect([setOut(out, "Operations", false), trialChips(out)[0]!.without]).toEqual([plus, plus]);
    expect(setOut(setOut(emptyTrial, "Operations", true), "Operations", false)).toEqual(emptyTrial);
  });

  it("is taken out and put back by the page's own buttons (covers UI-PG-COST-009)", () => {
    const setTrial = vi.fn(), plus = setDivision(emptyTrial, "Operations", 10), box = mount(<CostsPage ws={workspace({ trial: plus, setTrial })} />);
    const button = (name: string) => box.querySelector<HTMLButtonElement>(`button[aria-label="${name} Operations"]`)!;
    press(button("Take out"));
    expect(setTrial.mock.calls.at(-1)).toEqual([setOut(plus, "Operations", true)]);
    again(<CostsPage ws={workspace({ trial: setOut(plus, "Operations", true), setTrial })} />);
    press(button("Put back"));
    expect(setTrial.mock.calls.at(-1)).toEqual([plus]);
  });
});

// ---- 8. The period picked

describe("the pricing period picked", () => {
  it("is the workspace's, so it is the same one on Price and on What moved it (covers UI-PG-065)", () => {
    const pickPeriod = vi.fn(), picked = (box: HTMLElement) => words(box.querySelector('.pg-tiles [aria-pressed="true"], .pg-tiles [aria-current="true"], .pg-tiles .on'));
    const price = mount(<PricePage ws={workspace({ period: "PSE6", pickPeriod })} />);
    expect(picked(price)).toContain("PSE6");
    press([...price.querySelectorAll(".pg-tiles button")].find((b) => (b.textContent ?? "").includes("PSE5"))!);
    expect(pickPeriod.mock.calls).toEqual([["PSE5"]]);
    unmount();
    // What moved it opens on the period picked, not on the largest move; with none picked, on the largest, and picks nothing itself.
    const engine = engineStandIn(), ctx = { runMixes: engine.runMixes, versioned: ["traffic", "pricings"] } as unknown as Workspace["ctx"];
    const moved_ = mount(<MovedPage ws={workspace({ period: "PSE4", pickPeriod, ctx })} />);
    expect(picked(moved_)).toContain("PSE4");
    unmount();
    const largest = mount(<MovedPage ws={workspace({ pickPeriod, ctx })} />);
    expect(picked(largest)).not.toBe("");
    expect(picked(largest)).not.toContain("PSE4");
    expect(pickPeriod).toHaveBeenCalledTimes(1);
    press([...largest.querySelectorAll(".pg-tiles button")].find((b) => (b.textContent ?? "").includes("PSE4"))!);
    expect(pickPeriod.mock.calls.at(-1)).toEqual(["PSE4"]);
  });
});

// ---- 9. Escape

describe("a sheet opened from the bar", () => {
  it("closes on Escape though the bar under it stops the key, and leaves Escape to a form inside that takes it (covers UI-PG-068)", () => {
    const close = vi.fn(), heard = vi.fn(), inner = vi.fn();
    window.addEventListener("keydown", heard);
    // The bar as the frame has it: it stops Escape while something of it is open.
    const box = mount(
      <header onKeyDown={(e) => { if (e.key === "Escape" && e.currentTarget.querySelector('[aria-expanded="true"]')) e.stopPropagation(); }}>
        <button aria-expanded="true">Scenarios</button>
        <Sheet title="Scenarios" close={close}><button className="in">One</button><form data-own-escape onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); inner(); } }}><input /></form></Sheet>
      </header>);
    const key = (at: Element) => act(() => { at.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); });
    key(box.querySelector(".in")!);
    expect([close.mock.calls.length, heard.mock.calls.length]).toEqual([1, 0]);
    // A form inside that closes itself on Escape does, and the sheet stays.
    key(box.querySelector("input")!);
    expect([close.mock.calls.length, inner.mock.calls.length]).toEqual([1, 1]);
    window.removeEventListener("keydown", heard);
  });
});
