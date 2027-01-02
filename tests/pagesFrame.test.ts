/** The pages UI's frame, answer panel and More detail (UI-PG-001 to 006, 009, 011 to 014). */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Answer, AnswerStrip, PeriodAnswer, TrialRow } from "../src/app/components/pages/Answer.js";
import { ClassicRow, FrameBar, ScenarioList, type FrameBarProps, type ScenarioPicks } from "../src/app/components/pages/Frame.js";
import { MoreDetail } from "../src/app/components/pages/MoreDetail.js";
import { PagesApp } from "../src/app/components/pages/PagesApp.js";
import { TRIAL_WAIT } from "../src/app/components/pages/useTrial.js";
import { GEAR_PAGES, itemTab, PLACES } from "../src/app/next.js";
import { detailIndex, searchDetail } from "../src/app/pages/detail.js";
import { LOOK_KEY, readLook, writeLook } from "../src/app/pages/look.js";
import { MORE_DETAIL, openingPage, pageOf, PAGES, pageTab, SHOWN_AS_PRICE, shownTab } from "../src/app/pages/pages.js";
import { emptyTrial, type AnswerRow, type Trial } from "../src/app/pages/trial.js";
import { scenarioGroups, type Workspace } from "../src/app/pages/workspace.js";
import { fromAddress, toAddress } from "../src/graphing/options.js";
import { southlakeResults } from "./pages.js";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const source = (f: string) => readFileSync(f, "utf8");
const app = source("src/app/App.tsx"), css = source("src/app/components/pages/frame.css");

const ROWS: AnswerRow[] = [
  { period: "PSE4", years: "FY2026 to FY2028", shown: 15.828, tried: 15.829, against: 15.82 },
  { period: "PSE5", years: "FY2029 to FY2033", shown: 19.46, tried: 20.01, against: 20.96 },
  { period: "PSE6", years: "FY2034 to FY2038", shown: 16.82, tried: 15.08, against: null },
];
const TRIED: Trial = { ...emptyTrial, costs: 5, wacc: -0.5 };
const workspace = (w: Partial<Workspace> = {}): Workspace => ({
  results: {}, model: { datasets: {}, settings: {} }, raw: { datasets: {}, settings: {} }, shown: "Minimal capex", against: "Last plan", nameOf: (n: string) => n, periods: [],
  trial: emptyTrial, setTrial: () => {}, tried: { results: null, busy: false, error: null }, want: () => () => {}, answer: ROWS.map((r) => ({ ...r, tried: null })),
  keep: () => null, keeping: null, suggestName: () => "x", apply: () => {}, applyAll: () => null, undo: null, go: () => {}, pack: () => {}, ctx: {} as never, phone: false, readOnly: false, presenting: false, busy: false, source: "", step: 0, barred: null, period: null, pickPeriod: () => undefined, hold: null, setHold: () => undefined, ...w,
});
const trying = (w: Partial<Workspace> = {}) => workspace({ trial: TRIED, answer: ROWS, ...w });

const picks: ScenarioPicks = {
  groups: scenarioGroups([
    { label: "Minimal capex", show: "Minimal capex", tags: [], base: true, note: null },
    { label: "Major redevelopment", show: "Major redevelopment", tags: [], base: false, note: "option" },
    { label: "Mine", show: "Mine", tags: [], base: false, note: "option" },
    { label: "Last plan", show: "Last plan", tags: [], base: false, note: "set 2025-05-01" },
  ], ["Mine"]), shown: "Minimal capex", against: "Last plan", nameOf: (n) => n, show: () => {}, compare: () => {}, remove: () => {},
};
const bar = (p: Partial<FrameBarProps> = {}) => renderToStaticMarkup(createElement(FrameBar, { tab: "pg:costs", loaded: true, name: "aeroprice", nameTitle: "Start page", onName: () => {}, go: () => {}, picks, more: [], exit: null, phone: false, ...p }));

describe("the look", () => {
  it("is the pages UI unless the classic one was chosen, with a way each way (covers UI-PG-001)", () => {
    const kept = new Map<string, string>(), store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
    expect([readLook(store), readLook(undefined)]).toEqual(["pages", "pages"]);
    writeLook(store, "classic");
    expect([kept.get(LOOK_KEY), readLook(store)]).toEqual(["classic", "classic"]);
    const refuses = { getItem: () => { throw new Error("private"); }, setItem: () => { throw new Error("private"); } };
    expect(readLook(refuses)).toBe("pages");
    expect(() => writeLook(refuses, "classic")).not.toThrow();
    expect([openingPage("pages"), openingPage("classic")]).toEqual(["pg:price", "home"]);
    expect(app).toContain('{loaded && !presenting && <button className="new-view"');
    expect(app.indexOf('className="new-view"')).toBeLessThan(app.indexOf('className="next-gear"'));
    // Classic view is the last of More, among what a presentation leaves out.
    const more = app.slice(app.indexOf("more={["), app.indexOf("exit={presenting"));
    expect(more.indexOf("show.dataMenu ?")).toBeLessThan(more.indexOf('label: "Classic view"'));
    expect(more.indexOf("dataMenuItems(")).toBeLessThan(more.indexOf('label: "Classic view"'));
  });
});

describe("the frame", () => {
  it("has the six pages in words, the scenarios and More (covers UI-PG-002)", () => {
    expect(text(bar())).toBe("aeroprice Price Passengers Costs Projects Rules What moved it Showing Minimal capex ▾ against Last plan ▾ More ▾");
    expect(bar()).toMatch(/aria-current="page">Costs</);
    expect(text(bar({ loaded: false, tab: "start" }))).toBe("aeroprice");
    const more = app.slice(app.indexOf("more={["), app.indexOf("exit={presenting"));
    const order = ['"More detail"', '"Pack"', "GEAR_PAGES", "dataMenuItems(true, !!readOnly)", '"Classic view"'].map((x) => more.indexOf(x));
    expect(order.every((x) => x >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(more).toContain("pageAllowed(itemTab(g), !!readOnly)");
    expect(source("src/app/components/pages/Frame.tsx")).toMatch(/e\.key === "Escape" && e\.currentTarget\.querySelector\('\[aria-expanded="true"\]'\)\) e\.stopPropagation\(\)/);
  });

  it("gives each page an address and keeps the classic pages inside the frame (covers UI-PG-003)", () => {
    for (const p of [...PAGES, MORE_DETAIL]) {
      const tab = pageTab(p.id);
      expect(fromAddress(toAddress(tab, null)).tab).toBe(tab);
      expect(pageOf(tab)).toBe(p);
      expect([shownTab("pages", tab), shownTab("classic", tab)]).toEqual([tab, "home"]);
    }
    expect(["home", "sitemap", "overview", "pg:gone"].map((t) => shownTab("pages", t))).toEqual(Array(4).fill("pg:price"));
    for (const t of ["st:opex:1", "keycharts", "versions", "data", "settings", "audit", "ds:prices", "home"]) expect(shownTab("classic", t)).toBe(t);
    expect(shownTab("pages", "st:opex:1")).toBe("st:opex:1");
    const row = (tab: string) => text(renderToStaticMarkup(createElement(ClassicRow, { tab, go: () => {}, shown: (t) => !SHOWN_AS_PRICE.includes(t) })));
    expect(row("st:opex:1")).toBe("← More detail Operating costs Airline share of costs Escalators");
    expect(row("st:changes:2")).not.toContain("side by side");
    expect(row("settings")).toBe("← More detail Scenarios Input data Settings Audit");
  });

  it("scrolls in one place, never sideways, and folds the scenarios into one button on a phone (covers UI-PG-004)", () => {
    expect(css).toMatch(/\.app\.pg-app \{[^}]*flex-direction: column;[^}]*height: 100dvh;[^}]*overflow: hidden/);
    expect(css).toMatch(/\.next-body\.pg-area \{[^}]*overflow: hidden auto/);
    const phone = bar({ phone: true });
    expect(text(phone)).toBe("aeroprice Price Passengers Costs Projects Rules What moved it Minimal capex against Last plan ▾ More ▾");
    expect(phone).toContain('aria-label="Showing Minimal capex against Last plan"');
    expect(css).toMatch(/\.pg-pages \{[^}]*overflow-x: auto/);
    for (const c of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/^\s*\.([a-z][\w-]*)/gm)) expect(c[1]).toMatch(/^(pg-|app$|topbar$)/);
  });

  it("gives every page one workspace (covers UI-PG-005)", () => {
    expect(app.match(/const ws: Workspace = /g)).toHaveLength(1);
    for (const p of PAGES) expect(renderToStaticMarkup(createElement(PagesApp, { page: p, ws: workspace(), detail: { gear: [], shown: () => true } })), p.name).toMatch(/<div class="pg-main-col"><[a-z]+ class="pg-/);
  });

  it("groups the scenarios, a kept one with Remove (covers UI-PG-006)", () => {
    expect(picks.groups.map((g) => [g.heading, g.items.map((i) => i.name)])).toEqual([["Base case", ["Minimal capex"]], ["Options", ["Major redevelopment"]], ["Your scenarios", ["Mine"]], ["Set and past", ["Last plan"]]]);
    const list = (side: "shown" | "against", p: Partial<ScenarioPicks> = {}) => text(renderToStaticMarkup(createElement(ScenarioList, { picks: { ...picks, ...p }, side })));
    expect(list("shown")).toBe("Base case Minimal capex Options Major redevelopment Your scenarios Mine Remove Set and past Last plan Set 1 May 2025");
    expect(list("against")).toBe("Nothing Options Major redevelopment Your scenarios Mine Remove Set and past Last plan Set 1 May 2025");
    expect(list("shown", { remove: null })).not.toContain("Remove");
    // A model with no pricings has its versions under one heading.
    expect(scenarioGroups([{ label: "Base", show: "Base", tags: [], base: false, note: null }], [])[0]!.heading).toBe("Scenarios");
  });
});

describe("the answer", () => {
  it("shows the price, or what the trial does to it, against the compared scenario (covers UI-PG-011)", () => {
    const row = (i: number, trial: boolean) => renderToStaticMarkup(createElement(PeriodAnswer, { row: ROWS[i]!, against: "Last plan", trial }));
    // The page's text has short years (UI-YEAR-001); the test build's own runtime leaves them whole or short alike.
    const say = (html: string) => text(html).replace(/FY20/g, "FY");
    expect(say(row(1, false))).toBe("PSE5 FY29 to FY33 $19.46 $1.50 less than Last plan ($20.96)");
    expect(say(row(1, true))).toBe("PSE5 FY29 to FY33 +$0.55 $19.46 to $20.01 $0.95 less than Last plan ($20.96)");
    expect(say(row(0, true))).toBe("PSE4 FY26 to FY28 No change $15.83 $0.01 more than Last plan ($15.82)");
    expect(say(row(2, true))).toBe("PSE6 FY34 to FY38 −$1.74 $16.82 to $15.08 Last plan has no price for these years");
    expect(row(1, true)).toContain("pg-ans-big pg-up");
    expect(row(2, true)).toContain("pg-ans-big pg-down");
    expect(css).toContain("--pg-up: #C8781E");
    const panel = text(renderToStaticMarkup(createElement(Answer, { ws: workspace() })));
    expect(panel).toMatch(/^What it does to the price \$ per passenger, Minimal capex against Last plan PSE4/);
    expect(panel).not.toContain("Your changes");
  });

  it("dims the last answer while the next is worked out (covers UI-PG-009)", () => {
    expect(TRIAL_WAIT).toBe(300);
    expect(renderToStaticMarkup(createElement(Answer, { ws: trying({ tried: { results: {}, busy: true, error: null } }) }))).toMatch(/aria-busy="true".*\+\$0\.55/);
    expect(css).toMatch(/\.pg-ans-rows\[aria-busy="true"\] \{ opacity: \.5/);
  });

  it("stands beside the pages that change something, as a strip on a phone and a row elsewhere (covers UI-PG-012)", () => {
    expect(PAGES.filter((p) => p.answer).map((p) => p.name)).toEqual(["Passengers", "Costs", "Projects", "Rules"]);
    for (const p of PAGES) expect(renderToStaticMarkup(createElement(PagesApp, { page: p, ws: workspace(), detail: { gear: [], shown: () => true } })).includes("pg-answer"), p.name).toBe(p.answer);
    const strip = (w: Workspace) => text(renderToStaticMarkup(createElement(AnswerStrip, { ws: w })));
    expect(strip(workspace())).toBe("What it does to the price See more PSE4 $15.83 PSE5 $19.46 PSE6 $16.82");
    expect(strip(trying())).toBe("What your changes do to the price See 2 changes PSE5 +$0.55 PSE6 −$1.74");
    expect(text(renderToStaticMarkup(createElement(TrialRow, { ws: trying() })))).toBe("Trying 2 changes PSE6 −$1.74 See changes Keep as a scenario Clear");
    expect(renderToStaticMarkup(createElement(TrialRow, { ws: workspace() }))).toBe("");
    expect(css).toMatch(/\.pg-aside \{ position: sticky/);
  });

  it("keeps every period in view with many periods and many changes (covers UI-PG-018)", () => {
    const seven = Array.from({ length: 7 }, (_, i) => ({ ...ROWS[1]!, period: `P${i + 1}` })), panel = (w: Partial<Workspace>) => renderToStaticMarkup(createElement(Answer, { ws: trying(w) }));
    expect(panel({ answer: seven })).toContain("pg-ans-most");
    expect(panel({ answer: seven.slice(0, 4) })).not.toContain("pg-ans-most");
    // The changes have a box of their own that scrolls; the periods and Keep do not move with it.
    expect(css).toMatch(/\.pg-changes > \.pg-chips \{[^}]*overflow-y: auto/);
    expect(css).toMatch(/\.pg-sheet-body:has\(> \.pg-answer\) \{ display: flex; overflow: hidden/);
    expect(css).toMatch(/max-height: 560px\) \{\s+\.pg-sheet-body:has\(> \.pg-answer\) \{ display: block; overflow-y: auto/);
    // Seven periods on a 360 by 675 phone and in a 900 by 675 window: the opened panel takes the screen, the panel beside a page tightens.
    expect(css).toMatch(/\.pg-sheet:has\(\.pg-ans-most\) \{ max-height: calc\(100dvh - 12px\)/);
    expect(css).toMatch(/max-height: 760px\) \{\s+\.pg-aside \.pg-answer:has\(\.pg-ans-most\) > header[^]*\.pg-aside \.pg-ans-most \.pg-ans-row \{ padding-block: 2px 3px/);
    // That tightening has to come after the rule it loosens, or it does nothing.
    expect(css.indexOf(".pg-aside .pg-ans-most .pg-ans-row")).toBeGreaterThan(css.indexOf(":is(.pg-answer, .pg-sheet) .pg-ans-most .pg-ans-row"));
    // A plan left out whole is one change here too (UI-PG-016).
    const capex = { columns: [], rows: ["a", "b"].map((Project) => ({ Version: "Minimal capex", Project, Plan: "Renewals" })) }, trial = { ...emptyTrial, projects: { a: { off: true as const }, b: { off: true as const } } };
    expect(text(renderToStaticMarkup(createElement(TrialRow, { ws: trying({ trial, results: { "input:capex": capex } as never }) })))).toMatch(/^Trying 1 change /);
  });

  it("lists the changes with Keep and Clear, and no Keep where nothing may be kept (covers UI-PG-013, UI-PG-008)", () => {
    const panel = (w: Partial<Workspace> = {}) => text(renderToStaticMarkup(createElement(Answer, { ws: trying(w) })));
    expect(panel()).toMatch(/Your changes Running costs \+5% Remove Return −0\.5 points Remove Keep as a scenario Clear$/);
    expect(panel({ keep: null })).not.toContain("Keep");
    expect(panel({ keeping: "Mine" })).toContain("Saving…");
    expect(app).toContain("save: readOnly || presenting ? null : keepMix");
    expect(source("src/app/components/pages/useTrial.ts")).toContain("There is already a scenario called");
  });
});

describe("More detail", () => {
  const index = detailIndex(southlakeResults(), undefined, GEAR_PAGES);
  it("lists every classic page with its question (covers UI-PG-014)", () => {
    const tabs = index.flatMap((p) => p.pages.map((g) => g.tab));
    expect(tabs).toEqual([...PLACES.flatMap((p) => p.items), ...GEAR_PAGES].map(itemTab).filter((t) => !SHOWN_AS_PRICE.includes(t)));
    expect(index.flatMap((p) => p.pages).filter((g) => !g.question.endsWith("?")).map((g) => g.name)).toEqual([]);
    expect(index.find((p) => p.name === "Costs")!.pages[0]).toMatchObject({ name: "Operating costs", tab: "st:opex:1", question: "What does it cost to run the airport?" });
  });
  it("narrows to the pages and charts that hold every word (covers UI-PG-014)", () => {
    const found = searchDetail(index, "opex breakdown");
    expect(found.map((p) => [p.name, p.pages.map((g) => [g.name, g.charts.map((c) => c.name)])])).toEqual([["Costs", [["Operating costs", ["Opex Breakdown"]]]]]);
    expect(searchDetail(index, "useful LIVES")[0]!.pages[0]!.name).toBe("Useful lives");
    expect(searchDetail(index, "zebra")).toEqual([]);
    expect(searchDetail(index, " ").flatMap((p) => p.pages.flatMap((g) => g.charts))).toEqual([]);
    const html = text(renderToStaticMarkup(createElement(MoreDetail, { results: {}, gear: [], shown: () => true, go: () => {} })));
    expect(html).toMatch(/^Search pages and charts Traffic Passengers What are passenger numbers/);
  });
});
