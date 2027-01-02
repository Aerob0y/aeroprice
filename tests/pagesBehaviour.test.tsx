// @vitest-environment jsdom
/**
 * What the pages do when they are used (UI-PG-009, 013, 028, 055, 057 to 059, 062, 063, UI-PG-RULE-020, UI-PG-PROJ-017), tried in a browser's
 * document with the clock held: presses, waits, answers that come late, and a page left and come back to. Nothing here reads
 * the source as text.
 */
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PagesApp } from "../src/app/components/pages/PagesApp.js";
import { PageContext, ShareMenu, Stepper, type PageState } from "../src/app/components/pages/parts.js";
import { PICTURE } from "../src/app/components/pages/picture.js";
import { ProjectsPage } from "../src/app/components/pages/ProjectsPage.js";
import { RulesPage } from "../src/app/components/pages/RulesPage.js";
import { Sheet, tabWithin } from "../src/app/components/pages/Sheet.js";
import { TRIAL_WAIT, useTrial, type TrialArgs, type TrialState } from "../src/app/components/pages/useTrial.js";
import { tableCsv } from "../src/app/pages/figure.js";
import { PAGES } from "../src/app/pages/pages.js";
import { withProjects } from "../src/app/pages/projects.js";
import { aloneMix, answerRows, cannotTry, emptyTrial, isEmpty, pricedPeriods, trialMix, type Trial } from "../src/app/pages/trial.js";
import type { Workspace } from "../src/app/pages/workspace.js";
import { bundledAppState } from "../src/app/southlake.js";
import { TRIAL } from "../src/app/tryIt.js";
import { useEngine, type RunMixes } from "../src/app/useEngine.js";
import { modelNodes } from "../src/calc/registry.js";
import type { MixedRun, RunMix } from "../src/contracts/run.js";
import type { ModelState } from "../src/contracts/state.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { applyEdit, toModelState, type AppState, type Edit } from "../src/state/app.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
class Watch { observe() {} unobserve() {} disconnect() {} }
(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= Watch;

// Ridgeway Alpine, priced once.
const A = "Minimal capex", B = "Last plan";
const app = bundledAppState("ridgeway"), { model, raw } = toModelState(app);
const IDS = ["average_price", "prices", "washups", "washup_payments", "carried_amount", "input:parameters", "input:capex", "project_impacts", "input:asset_classes", "allocation", "input:opex"];
const priced = (m: ModelState): Record<string, Table> => { const e = new Engine(modelNodes(m.datasets)); e.run(m); return Object.fromEntries(IDS.filter((id) => e.has(id)).map((id) => [id, e.result(id)])); };
const results = priced(model), average = results.average_price!;

let root: Root | null = null, host: HTMLElement | null = null;
const mount = (node: ReactNode): HTMLElement => { host = document.createElement("div"); document.body.append(host); root = createRoot(host); act(() => root!.render(node)); return host; };
const again = (node: ReactNode) => act(() => root!.render(node));
const unmount = () => { if (root) act(() => root!.unmount()); root = null; host?.remove(); host = null; };
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const press = (el: Element) => act(() => { (el as HTMLElement).click(); });
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { unmount(); vi.useRealTimers(); vi.unstubAllGlobals(); });

// ---- The engine, stood in for: every run asked for waits here until the test answers it.
interface Asked { mixes: RunMix[]; nodes: string[]; answer: (by: number, alone?: number, third?: number) => Promise<void> }
/** The scenario's own prices under the trial's name, each moved by so many dollars. */
const moved = (by: number): Table => ({ ...average, rows: average.rows.filter((r) => r.Version === A).map((r) => ({ ...r, Version: TRIAL, "Average price": r["Average price"] === null || r["Average price"] === "" ? r["Average price"] : String(Number(r["Average price"]) + by), Revenue: null })) });
function engineStandIn() {
  const asked: Asked[] = [];
  const runMixes: RunMixes = (channel, mixes, nodes) => new Promise((resolve) => {
    const id = asked.length + 1;
    asked.push({ mixes, nodes, answer: (by, alone = 0, third = 0) => act(async () => { resolve({ type: "mixes", id, channel, ms: 0, runs: mixes.map((mix, i) => ({ label: TRIAL, mix, results: { average_price: moved(i === 0 ? by : i === 1 ? alone : third) }, errors: {} }) as unknown as MixedRun) }); }) });
  });
  return { asked, runMixes };
}
function Probe({ args, out }: { args: TrialArgs; out: { now: TrialState | null } }) { out.now = useTrial(args); return null; }
function trialOf(over: Partial<TrialArgs> = {}) {
  const engine = engineStandIn(), out: { now: TrialState | null } = { now: null };
  const base: TrialArgs = { on: true, model, shown: A, against: B, results, priced: [A, B], settled: true, ready: true, runMixes: engine.runMixes, taken: () => [A, B], save: () => null, show: () => undefined, failed: () => undefined, ...over };
  mount(<Probe args={base} out={out} />);
  return { ...engine, now: () => out.now!, set: (costs: number) => act(() => out.now!.setTrial({ ...emptyTrial, costs })), with: (more: Partial<TrialArgs>) => again(<Probe args={{ ...base, ...more }} out={out} />) };
}
const firstPrice = answerRows(average, A, null, B)[0]!.shown;

describe("the trial while it is used", () => {
  it("asks once, 300 ms after the last change, and passes over an answer that comes late (covers UI-PG-009)", async () => {
    const t = trialOf();
    t.set(5);
    wait(200);
    t.set(10);
    wait(TRIAL_WAIT - 1);
    expect([t.asked.length, t.now().tried.busy]).toEqual([0, true]);
    wait(1);
    expect(t.asked.length).toBe(1);
    expect(t.asked[0]!.mixes[0]).toEqual(trialMix(model, A, { ...emptyTrial, costs: 10 }));
    expect(t.asked[0]!.nodes).toContain("average_price");
    await t.asked[0]!.answer(0.5);
    expect(t.now().tried.busy).toBe(false);
    expect(t.now().answer[0]!.tried).toBeCloseTo(firstPrice + 0.5, 9);
    // Two more changes, the second made while the first is still being priced.
    t.set(15);
    wait(TRIAL_WAIT);
    t.set(20);
    wait(TRIAL_WAIT);
    expect(t.asked.length).toBe(3);
    // The answer to the change before last comes in after it was changed again: it is not shown, and the last one stays, behind.
    await t.asked[1]!.answer(9);
    expect([t.now().tried.busy, t.now().answer[0]!.tried]).toEqual([true, expect.closeTo(firstPrice + 0.5, 9)]);
    await t.asked[2]!.answer(2);
    expect([t.now().tried.busy, t.now().answer[0]!.tried]).toEqual([false, expect.closeTo(firstPrice + 2, 9)]);
    // The model was never changed: nothing was saved.
    expect(t.now().keeping).toBeNull();
  });

  it("asks for nothing until the model's own prices are in (covers UI-PG-055)", () => {
    const t = trialOf({ ready: false });
    t.set(5);
    wait(5000);
    expect(t.asked.length).toBe(0);
    t.with({ ready: true });
    wait(TRIAL_WAIT);
    expect(t.asked.length).toBe(1);
  });

  it("checks the first answer against the scenario run alone, and shows no answer where that is not the scenario (covers UI-PG-058)", async () => {
    const save = vi.fn(() => null), t = trialOf({ save });
    t.set(5);
    wait(TRIAL_WAIT);
    // The first run for a scenario comes with the scenario alone, unchanged.
    expect(t.asked[0]!.mixes).toEqual([trialMix(model, A, { ...emptyTrial, costs: 5 }), aloneMix(A)]);
    // Alone, it does not give its own prices: what a settlement or prices already charged would do.
    await t.asked[0]!.answer(1.88, 0.06);
    const words = cannotTry(model.datasets.versions, A);
    expect(words).toContain(`A change cannot be tried on ${A} here yet`);
    expect(t.now().tried).toEqual({ results: null, busy: false, error: words });
    expect(t.now().answer.every((r) => r.tried === null)).toBe(true);
    // Nor can it be kept, and another change is refused without a run.
    expect(t.now().keep!("Anything")).toBe(words);
    expect(save).not.toHaveBeenCalled();
    t.set(7);
    wait(TRIAL_WAIT * 3);
    expect([t.asked.length, t.now().tried.error]).toEqual([1, words]);
  });

  it("asks for the scenario alone once only, where it is the scenario (covers UI-PG-058)", async () => {
    const t = trialOf();
    t.set(5);
    wait(TRIAL_WAIT);
    await t.asked[0]!.answer(0.25, 0);
    expect(t.now().tried.error).toBeNull();
    t.set(6);
    wait(TRIAL_WAIT);
    expect(t.asked[1]!.mixes).toEqual([trialMix(model, A, { ...emptyTrial, costs: 6 })]);
  });

  it("takes nothing into a trial while it is being kept, and gives it back whole if the keep is undone (covers UI-PG-059)", async () => {
    const names = [A, B], failed = vi.fn(), save = vi.fn((name: string) => { names.push(name); return null; });
    const t = trialOf({ save, failed, taken: () => names });
    t.set(5);
    wait(TRIAL_WAIT);
    await t.asked[0]!.answer(0.5);
    let said: string | null = "";
    act(() => { said = t.now().keep!("Dearer to run"); });
    expect([said, t.now().keeping, save.mock.calls[0]![0]]).toEqual([null, "Dearer to run", "Dearer to run"]);
    // A change made while it is being saved is not taken: it would be thrown away when the scenario arrives.
    t.set(50);
    expect(t.now().trial.costs).toBe(5);
    // The model is priced again, and the keep is undone before its scenario arrives.
    t.with({ taken: () => names, save, failed, settled: false });
    names.pop();
    t.with({ taken: () => names, save, failed, settled: true });
    expect([t.now().keeping, t.now().trial.costs, failed.mock.calls.length]).toEqual([null, 5, 0]);
    t.set(50);
    expect(t.now().trial.costs).toBe(50);
  });

  it("shows a kept scenario against the one it came from once it is priced, and clears the trial (covers UI-PG-013)", async () => {
    const names = [A, B], show = vi.fn(), failed = vi.fn(), save = vi.fn((name: string) => { names.push(name); return null; });
    const t = trialOf({ save, show, failed, taken: () => names });
    expect(t.now().keep!(A)).toBe(`There is already a scenario called "${A}".`);
    expect(t.now().keep!("  ")).toBe("Give the scenario a name.");
    expect(t.now().keep!("Nothing yet")).toBe("There are no changes to keep.");
    t.set(5);
    wait(TRIAL_WAIT);
    await t.asked[0]!.answer(0.5);
    act(() => { t.now().keep!("Dearer to run"); });
    const more = { taken: () => names, save, show, failed };
    t.with({ ...more, settled: false });
    expect(show).not.toHaveBeenCalled();
    const kept = { ...results, average_price: { ...average, rows: [...average.rows, ...average.rows.filter((r) => r.Version === A).map((r) => ({ ...r, Version: "Dearer to run" }))] } };
    t.with({ ...more, settled: true, results: kept, priced: [A, B, "Dearer to run"] });
    expect(show.mock.calls).toEqual([["Dearer to run", A]]);
    expect([t.now().keeping, isEmpty(t.now().trial), failed.mock.calls.length]).toEqual([null, true, 0]);
  });

  it("says so where a kept scenario cannot be priced (covers UI-PG-013)", async () => {
    const names = [A, B], failed = vi.fn(), save = vi.fn((name: string) => { names.push(name); return null; });
    const t = trialOf({ save, failed, taken: () => names });
    t.set(5);
    wait(TRIAL_WAIT);
    await t.asked[0]!.answer(0.5);
    act(() => { t.now().keep!("Dearer to run"); });
    t.with({ taken: () => names, save, failed, settled: false });
    t.with({ taken: () => names, save, failed, settled: true });
    expect(failed.mock.calls).toEqual([['"Dearer to run" was kept but could not be priced.']]);
    expect([t.now().keeping, t.now().trial.costs]).toEqual([null, 5]);
  });
});

// ---- The engine's own results, when another file is opened.
class StandInWorker {
  static made: StandInWorker[] = [];
  onmessage: ((e: MessageEvent) => void) | null = null;
  sent: { id?: number; model?: ModelState }[] = [];
  constructor() { StandInWorker.made.push(this); }
  postMessage(m: { id?: number; model?: ModelState }) { this.sent.push(m); }
  terminate() {}
  tell(data: unknown) { act(() => { this.onmessage?.({ data } as MessageEvent); }); }
}
const REPORT = { ran: [], reused: [], outputHashes: {}, errors: {}, skipped: [], timings: {} };
function EngineProbe({ of, out }: { of: ModelState; out: { now: ReturnType<typeof useEngine> | null } }) { out.now = useEngine(of); return null; }

describe("another file opened", () => {
  it("keeps nothing worked out from the last file on screen (covers UI-PG-055)", () => {
    StandInWorker.made = [];
    vi.stubGlobal("Worker", StandInWorker);
    const out: { now: ReturnType<typeof useEngine> | null } = { now: null }, other: ModelState = { ...model, settings: { ...model.settings } };
    mount(<EngineProbe of={model} out={out} />);
    const worker = StandInWorker.made[0]!, first = worker.sent.at(-1)!.id!;
    worker.tell({ type: "node", id: first, node: "average_price", status: "ran", table: average });
    worker.tell({ type: "done", id: first, report: REPORT, ms: 1 });
    worker.tell({ type: "settled", id: first });
    expect([out.now!.result?.results.average_price, out.now!.busy, out.now!.settled]).toEqual([average, false, true]);
    // The next file is on its way: the last one's results go at once, before anything of the new one is in.
    act(() => out.now!.clear());
    expect([out.now!.result, out.now!.settled]).toEqual([null, false]);
    again(<EngineProbe of={other} out={out} />);
    const second = worker.sent.at(-1)!;
    expect([second.model, second.id! > first, out.now!.busy]).toEqual([other, true, true]);
    // What the last file's run still sends is passed over.
    worker.tell({ type: "node", id: first, node: "prices", status: "ran", table: results.prices });
    worker.tell({ type: "done", id: first, report: REPORT, ms: 1 });
    wait(1000);
    expect([out.now!.result, out.now!.busy]).toEqual([null, true]);
    worker.tell({ type: "node", id: second.id, node: "prices", status: "ran", table: results.prices });
    worker.tell({ type: "done", id: second.id, report: REPORT, ms: 1 });
    expect([Object.keys(out.now!.result!.results), out.now!.busy]).toEqual([["prices"], false]);
  });
});

// ---- Share
const TABLE = { title: "Passengers", sub: "", unit: "million", head: ["FY2028"], rows: [{ name: A, values: [2.4] }] };
const share = (state: Partial<PageState> = {}, onPack: (() => void) | null = () => undefined) => (
  <PageContext.Provider value={{ busy: false, source: "aeroprice, Ridgeway Alpine", trying: false, canPack: true, ...state }}>
    <ShareMenu title="Passengers" numbers={() => TABLE} picture={() => ({ title: "Passengers", w: 10, h: 10, marks: [] })} onPack={onPack ?? undefined} />
  </PageContext.Provider>
);
const items = (box: HTMLElement) => [...box.querySelectorAll("[role=menuitem]")].map((b) => b.textContent);

describe("Share while it is used", () => {
  it("is one button that opens what can be done, in words (covers UI-PG-028)", () => {
    const box = mount(share()), button = box.querySelector("button")!;
    expect([button.textContent, button.getAttribute("aria-expanded"), items(box)]).toEqual(["Share", "false", []]);
    press(button);
    expect([button.getAttribute("aria-expanded"), items(box)]).toEqual(["true", ["Download picture", "Copy picture", "Download numbers", "Add to pack"]]);
    // A page that cannot add to the pack does not offer it.
    unmount();
    const none = mount(share({}, null));
    press(none.querySelector("button")!);
    expect(items(none)).toEqual(["Download picture", "Copy picture", "Download numbers"]);
  });

  it("is off, and shut, while what is on screen is behind (covers UI-PG-055)", () => {
    const box = mount(share()), button = box.querySelector("button")!;
    press(button);
    expect(items(box).length).toBe(4);
    again(share({ busy: true }));
    expect([button.disabled, button.getAttribute("aria-expanded"), items(box)]).toEqual([true, "false", []]);
    press(button);
    expect(items(box)).toEqual([]);
    again(share());
    expect(button.disabled).toBe(false);
  });

  it("says the pack leaves out the changes being tried, and offers no pack where nothing may be added (covers UI-PG-057)", () => {
    const onPack = vi.fn(), box = mount(share({ trying: true }, onPack));
    press(box.querySelector("button")!);
    expect(items(box).at(-1)).toBe("Add to pack, without your changes");
    press(box.querySelectorAll("[role=menuitem]")[3]!);
    expect(onPack).toHaveBeenCalledTimes(1);
    unmount();
    // A read-only file or a presentation: the pack cannot be added to, so it is not offered and nothing says "Added".
    const shut = mount(share({ canPack: false }, onPack));
    press(shut.querySelector("button")!);
    expect(items(shut)).toEqual(["Download picture", "Copy picture", "Download numbers"]);
    expect(onPack).toHaveBeenCalledTimes(1);
  });
});

describe("what is taken away from a page", () => {
  it("carries what it is and where it came from: over the numbers, and at the foot of the picture (covers UI-PG-056)", async () => {
    let saved = "";
    const written: string[] = [], heights: number[] = [];
    vi.stubGlobal("Blob", class { parts: string[]; constructor(parts: string[]) { this.parts = parts; } });
    Object.assign(URL, { createObjectURL: (b: { parts: string[] }) => { saved = b.parts.join(""); return "blob:numbers"; }, revokeObjectURL: () => undefined });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    // A canvas that only notes the words written on it.
    const canvas = new Proxy({}, { get: (_t, k) => (k === "measureText" ? (t: string) => ({ width: t.length * 6 }) : k === "fillText" ? (t: string) => { written.push(t); } : () => undefined), set: () => true });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(canvas as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(function (this: HTMLCanvasElement) { heights.push(this.height); return "data:image/png;base64,"; });
    const pick = async (box: HTMLElement, name: string) => { press(box.querySelector("button")!); await act(async () => { [...box.querySelectorAll<HTMLElement>("[role=menuitem]")].find((b) => b.textContent === name)!.click(); }); };
    const box = mount(share());
    await pick(box, "Download numbers");
    expect(saved).toBe(`\uFEFF${tableCsv(TABLE, "aeroprice, Ridgeway Alpine")}`);
    expect(saved.split("\n").slice(0, 4)).toEqual(["\uFEFFPassengers", "million", '"aeroprice, Ridgeway Alpine"', ""]);
    await pick(box, "Download picture");
    expect(written).toContain("aeroprice, Ridgeway Alpine");
    unmount();
    // With no source there is nothing at the foot, and the picture is that much shorter.
    written.length = 0;
    const bare = mount(share({ source: "" }));
    await pick(bare, "Download picture");
    expect(written).not.toContain("aeroprice, Ridgeway Alpine");
    expect(heights[0]! - heights[1]!).toBe(24 * PICTURE.scale);
  });
});

describe("a page while something is on its way", () => {
  const page = (over: Partial<Workspace>) => <PagesApp page={PAGES[0]!} ws={workspace(over)} detail={{ gear: [], shown: () => true }} />;
  it("lets nothing be taken away while its figures are behind, and nothing be changed while a trial is kept (covers UI-PG-055, UI-PG-059)", () => {
    const box = mount(page({})), shares = () => [...box.querySelectorAll<HTMLButtonElement>(".pg-share > button")], main = () => box.querySelector(".pg-main-col")!;
    expect(shares().length).toBeGreaterThan(0);
    expect([shares().some((b) => b.disabled), main().hasAttribute("inert")]).toEqual([false, false]);
    // The model is being priced again.
    again(page({ busy: true }));
    expect(shares().every((b) => b.disabled)).toBe(true);
    // The changes tried are being priced.
    again(page({ trial: { ...emptyTrial, costs: 5 }, tried: { results: null, busy: true, error: null } }));
    expect(shares().every((b) => b.disabled)).toBe(true);
    // A trial is being kept: what is on the page is what was kept, so its controls take nothing.
    again(page({ trial: { ...emptyTrial, costs: 5 }, keeping: "Dearer to run" }));
    expect([shares().every((b) => b.disabled), main().hasAttribute("inert")]).toEqual([true, true]);
    again(page({}));
    expect([shares().some((b) => b.disabled), main().hasAttribute("inert")]).toEqual([false, false]);
  });
});

// ---- A field of whole years
const type = (input: HTMLInputElement, text: string) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
  input.dispatchEvent(new Event("input", { bubbles: true }));
});
const leave = (input: HTMLInputElement) => act(() => { input.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });

describe("a stepper of whole years", () => {
  it("takes a part of a year as the nearest whole one once the field is left (covers UI-PG-062)", () => {
    const onChange = vi.fn(), input = mount(<Stepper label="Later by" value={0} onChange={onChange} unit="years" min={-3} max={5} whole />).querySelector("input")!;
    type(input, "1.5");
    // Half a year is not taken while it is typed: it may be on its way to something else.
    expect(onChange).not.toHaveBeenCalled();
    leave(input);
    expect(onChange.mock.calls).toEqual([[2]]);
    type(input, "3");
    expect(onChange.mock.calls).toEqual([[2], [3]]);
    type(input, "9.4");
    leave(input);
    expect(onChange.mock.calls.at(-1)).toEqual([5]);
    unmount();
    // Any other stepper takes what is typed.
    const free = vi.fn(), any = mount(<Stepper label="Higher or lower" value={0} onChange={free} unit="points" step={0.25} min={-3} max={3} />).querySelector("input")!;
    type(any, "1.5");
    expect(free.mock.calls).toEqual([[1.5]]);
  });
});

// ---- A sheet on a phone
describe("a sheet", () => {
  it("keeps Tab and Shift+Tab inside it, and closes on Escape (covers UI-PG-063)", () => {
    const close = vi.fn(), before = document.createElement("button");
    document.body.append(before);
    const box = mount(<Sheet title="What it does to the price" close={close}><button>One</button><button disabled>Off</button><button>Two</button></Sheet>);
    const sheet = box.querySelector<HTMLElement>("[role=dialog]")!, [one, two, done] = [...sheet.querySelectorAll<HTMLButtonElement>("button:not([disabled])")];
    expect(document.activeElement).toBe(sheet);
    const key = (k: string, shiftKey = false) => { const e = new KeyboardEvent("keydown", { key: k, shiftKey, bubbles: true, cancelable: true }); act(() => { window.dispatchEvent(e); }); return e.defaultPrevented; };
    // From the sheet itself Shift+Tab would leave it: it goes to the last thing in it.
    expect([key("Tab", true), document.activeElement]).toEqual([true, done]);
    expect([key("Tab"), document.activeElement]).toEqual([true, one]);
    // Between two things inside it, Tab is left to the browser.
    expect([key("Tab"), document.activeElement]).toEqual([false, one]);
    expect([key("Tab", true), document.activeElement]).toEqual([true, done]);
    // Focus that got out is brought back in.
    before.focus();
    expect([key("Tab"), document.activeElement]).toEqual([true, one]);
    expect([tabWithin(sheet, two!, false), tabWithin(sheet, two!, true), tabWithin(document.createElement("div"), null, false)?.tagName]).toEqual([null, null, "DIV"]);
    key("Escape");
    expect(close).toHaveBeenCalledTimes(1);
    before.remove();
  });
});

// ---- A wash-up rule changed as the Rules page is left
const P = "Passengers beyond 5%";
const apply = (edits: readonly Edit[], from: AppState) => edits.reduce<AppState>((s, e) => applyEdit(s, e, "2027-01-01T00:00:00Z"), from);
const workspace = (over: Partial<Workspace>): Workspace => ({
  results, model, raw, shown: A, against: B, nameOf: (s) => s, periods: pricedPeriods(average, A), trial: emptyTrial, setTrial: () => undefined, tried: { results: null, busy: false, error: null }, want: () => () => undefined,
  answer: answerRows(average, A, null, B), keep: null, keeping: null, suggestName: () => "", apply: () => undefined, applyAll: () => null, undo: () => undefined, go: () => undefined, pack: () => undefined, ctx: {} as Workspace["ctx"],
  phone: false, readOnly: false, presenting: false, busy: false, source: "", step: 0, barred: null, period: null, pickPeriod: () => undefined, hold: null, setHold: () => undefined, ...over,
});
const words = (box: HTMLElement) => (box.textContent ?? "").replace(/\s+/g, " ");
/** Opens the rule and presses one of its steppers once, leaving the change waiting on the stepper. */
function pressRule(box: HTMLElement) {
  const rule = box.querySelector(`section[aria-label="${P}"]`)!;
  press(rule.querySelector("h3 button")!);
  const up = [...rule.querySelectorAll<HTMLButtonElement>(".pg-rules-settings button.pg-hold")].find((b) => /: up /.test(b.getAttribute("aria-label") ?? "") && !b.disabled)!;
  press(up);
}

describe("a rule changed as the page is left", () => {
  it("is made in the model, and can still be taken back when the page is come back to (covers UI-PG-RULE-020)", () => {
    const made: (readonly Edit[])[] = [], applyAll = (edits: readonly Edit[]) => { made.push(edits); return null; }, undo = vi.fn();
    const box = mount(<RulesPage ws={workspace({ applyAll, undo })} />);
    expect(words(box)).not.toContain("Undo last change");
    pressRule(box);
    // The press waits on the stepper: the model is not changed yet.
    expect(made.length).toBe(0);
    unmount();
    // Leaving made it, as one change.
    expect(made.length).toBe(1);
    const state = apply(made[0]!, app), next = toModelState(state), after = priced(next.model);
    expect(next.model.datasets.washups).not.toEqual(model.datasets.washups);
    const back = (step: number) => workspace({ applyAll, undo, model: next.model, raw: next.raw, results: after, periods: pricedPeriods(after.average_price, A), answer: answerRows(after.average_price, A, null, B), step });
    // Come back to with nothing else changed: the change is still the one to take back, with what was settled before it.
    const again_ = mount(<RulesPage ws={back(1)} />);
    expect(words(again_)).toContain("Undo last change");
    expect(words(again_)).not.toContain("Working it out");
    press([...again_.querySelectorAll("button")].find((b) => b.textContent === "Undo last change")!);
    expect(undo).toHaveBeenCalledTimes(1);
  }, 120000);

  it("starts afresh where the model has changed again since (covers UI-PG-RULE-020)", () => {
    const made: (readonly Edit[])[] = [], applyAll = (edits: readonly Edit[]) => { made.push(edits); return null; };
    const box = mount(<RulesPage ws={workspace({ applyAll })} />);
    pressRule(box);
    unmount();
    const next = toModelState(apply(made[0]!, app)), after = priced(next.model);
    // Two changes on: the one made on the way out, and one made somewhere else. Undo here would take back the wrong one.
    const later = mount(<RulesPage ws={workspace({ applyAll, model: next.model, raw: next.raw, results: after, periods: pricedPeriods(after.average_price, A), answer: answerRows(after.average_price, A, null, B), step: 2 })} />);
    expect(words(later)).not.toContain("Undo last change");
  }, 120000);
});

// ---- One project's own effect on the price

const RUNWAY = "2.1.01 Runway and taxiway strengthening";
describe("a project opened", () => {
  const openRunway = (box: HTMLElement) => press([...box.querySelectorAll("button.pg-row-name")].find((b) => (b.textContent ?? "").includes("Runway and taxiway strengthening"))!);
  const tiles = (box: HTMLElement) => [...box.querySelectorAll(".pg-projects-effect .pg-tile")].map((t) => (t.textContent ?? "").replace(/\s+/g, " "));
  const page = (over: Partial<Workspace> = {}) => { const engine = engineStandIn(), ws = workspace({ ctx: { runMixes: engine.runMixes } as Workspace["ctx"], ...over }); return { ...engine, ws, box: mount(<ProjectsPage ws={ws} />) }; };
  const without = (trial: Trial) => withProjects(trial, [RUNWAY], false);

  it("shows the price with it, without it and the difference, from two runs that differ in it alone (covers UI-PG-PROJ-017)", async () => {
    const p = page();
    expect([p.asked.length, p.box.querySelector(".pg-projects-effect")]).toEqual([0, null]);
    openRunway(p.box);
    // One ask, for the pair: the scenario as it is, and the scenario without the runway.
    expect(p.asked.map((a) => a.mixes)).toEqual([[aloneMix(A), trialMix(model, A, without(emptyTrial))]]);
    expect(words(p.box.querySelector(".pg-projects-effect")!)).toContain("What this project does to the price$ per passenger, with it against without it");
    // Until they are in, a tile for each period stands empty in its place.
    expect(tiles(p.box).length).toBe(answerRows(average, A, null, B).length);
    expect(tiles(p.box).every((t) => t.includes("Working it out"))).toBe(true);
    await p.asked[0]!.answer(0, -1.15);
    const own = answerRows(average, A, null, B).map((r) => r.shown), money = (v: number) => `$${v.toFixed(2)}`;
    expect(tiles(p.box).length).toBe(own.length);
    tiles(p.box).forEach((t, i) => expect(t).toContain(`+$1.15${money(own[i]!)} with it, ${money(Math.round(own[i]! * 100) / 100 - 1.15)} without`));
    expect(p.box.querySelector(".pg-projects-behind")).toBeNull();

    // Another change is tried: nothing is asked for until that change is priced, and the last figures stand, dimmed.
    const trial: Trial = { ...emptyTrial, costs: 5 };
    again(<ProjectsPage ws={{ ...p.ws, trial, tried: { results: null, busy: true, error: null } }} />);
    expect(p.asked.length).toBe(1);
    expect(p.box.querySelector(".pg-projects-behind")).not.toBeNull();
    expect(tiles(p.box)[0]).toContain("+$1.15");
    again(<ProjectsPage ws={{ ...p.ws, trial, tried: { results: null, busy: false, error: null } }} />);
    // Then both runs hold the other change: they differ in the runway alone.
    expect(p.asked.length).toBe(2);
    // Neither is the scenario as it is, so the scenario alone is asked for with them, to check the pair against (UI-PG-058).
    expect(p.asked[1]!.mixes).toEqual([trialMix(model, A, trial), trialMix(model, A, without(trial)), aloneMix(A)]);
    expect(words(p.box.querySelector(".pg-projects-effect")!)).toContain("with it against without it, your other changes kept");
    await p.asked[1]!.answer(0.5, -0.4);
    tiles(p.box).forEach((t) => expect(t).toContain("+$0.90"));
    expect(p.box.querySelector(".pg-projects-behind")).toBeNull();

    // Taken out, the runway is priced as put back: the same two runs, so nothing more is asked for and the figures stand.
    again(<ProjectsPage ws={{ ...p.ws, trial: without(trial), tried: { results: null, busy: false, error: null } }} />);
    expect(p.asked.length).toBe(2);
    tiles(p.box).forEach((t) => expect(t).toContain("+$0.90"));
    expect(p.box.querySelector(".pg-projects-behind")).toBeNull();
  });

  it("gives no figure where the scenario run alone is not the scenario, or the trial cannot be priced (covers UI-PG-PROJ-017)", async () => {
    // Alone, the scenario does not give its own prices: what a settlement or prices already charged would do.
    const p = page();
    openRunway(p.box);
    await p.asked[0]!.answer(1.88, 0.06);
    expect(tiles(p.box)).toEqual([]);
    expect(words(p.box.querySelector(".pg-projects-effect [role=status]")!)).toBe(cannotTry(model.datasets.versions, A));
    unmount();
    // The changes being tried could not be priced: the panel says so, and the row says nothing and asks for nothing.
    const q = page({ trial: { ...emptyTrial, costs: 5 }, tried: { results: null, busy: false, error: "That could not be priced." } });
    openRunway(q.box);
    expect([q.asked.length, q.box.querySelector(".pg-projects-effect")]).toEqual([0, null]);
    expect(q.box.querySelector(".pg-projects-open")).not.toBeNull();
    unmount();
    // Nor while the model itself is being priced, or a trial is being kept.
    const r = page({ busy: true });
    openRunway(r.box);
    expect(r.asked.length).toBe(0);
    again(<ProjectsPage ws={{ ...r.ws, busy: false }} />);
    expect(r.asked.length).toBe(1);
  });
});
