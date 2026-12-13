/**
 * Ready-made story views on Key charts (docs/modules/ui/spec.md UI-KEY-001) and their place in the save file
 * (docs/modules/storage/spec.md STO-009), with ordering, notes, sections and slides (UI-KEY-002, UI-KEY-003), on Southlake Regional.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ChartSpec, KeyChart, KeySection, SavedView } from "../src/contracts/chart.js";
import { isSavedView } from "../src/contracts/chart.js";
import type { Table } from "../src/contracts/table.js";
import { modelNodes } from "../src/calc/registry.js";
import { Engine } from "../src/engine/engine.js";
import { pricingOf } from "../src/app/engineHost.js";
import { SavedViewPanel, savedViewHeading, StoryPage, type StoryContext } from "../src/app/components/Story.js";
import { KeyChartsPage } from "../src/app/components/KeyCharts.js";
import { keyGroups, LAYOUTS, SLIDE, slideBoxes, slideFileName } from "../src/app/keyCharts.js";
import { SLIDE_PPI } from "../src/app/components/imageExport.js";
import { findSavedStep, isReadyMade, savedViewOf, TOPICS } from "../src/app/story.js";
import { AppState, applyEdit, emptyState, openAppState, type Source } from "../src/state/app.js";
import { saveAero, FORMAT_VERSION } from "../src/storage/aero.js";
import { southlakeState } from "./southlake.js";

const T = "2026-12-13T00:00:00Z";
const state = southlakeState();
const engine = new Engine(modelNodes(state.datasets));
engine.run(state);
const names = ["input:parameters", "input:traffic", "input:capex", "input:allocators", "average_price"];
const results: Record<string, Table> = Object.fromEntries(names.map((n) => [n, engine.result(n)]));

const ctx = (saved: SavedView[] = []): StoryContext => ({
  results,
  pick: { version: "Base", baseline: null },
  versioned: [],
  sourceNote: "",
  pricing: pricingOf(state),
  onExplore: () => {},
  onSave: () => {},
  onSaveView: (v) => saved.push(v),
});

const chart: ChartSpec = { id: "c1", title: "Opex", node: "input:opex", measure: "Amount", x: "FY", series: null, filters: {}, drill: null, type: "stacked" };

describe("ready-made views on Key charts", () => {
  it("saves a ready-made step with its versions, replacing the same step and versions, beside free charts in order (covers UI-KEY-001)", () => {
    // Every ready-made step can be saved, and is found again by its chart.
    for (const t of TOPICS) {
      t.steps.forEach((s, i) => {
        if (!isReadyMade(s)) return;
        const v = savedViewOf(t.id, i + 1, { version: "Base", baseline: "Board" });
        expect(v).toMatchObject({ kind: "view", title: s.short, topic: t.id, version: "Base", baseline: "Board" });
        expect(findSavedStep(v)).toEqual({ topic: t.id, step: i + 1, storyStep: s });
      });
    }
    // A preset step is a free chart, saved as a ChartSpec instead.
    const presetAt = TOPICS[0]!.steps.findIndex((s) => !isReadyMade(s));
    expect(() => savedViewOf("traffic", presetAt + 1, { version: "Base", baseline: null })).toThrow(/not a ready-made view/);
    // The same version as baseline counts as none.
    expect(savedViewOf("options", 1, { version: "Base", baseline: "Base" }).baseline).toBeNull();

    const board = savedViewOf("options", 1, { version: "Board", baseline: "Base" });
    let s = applyEdit(emptyState(), { kind: "saveChart", chart }, T);
    s = applyEdit(s, { kind: "saveChart", chart: board }, T);
    s = applyEdit(s, { kind: "saveChart", chart: savedViewOf("options", 1, { version: "Board", baseline: "Base" }) }, T);
    s = applyEdit(s, { kind: "saveChart", chart: savedViewOf("options", 1, { version: "Base", baseline: null }) }, T);
    expect(s.charts.map((c) => (isSavedView(c) ? `${c.version}/${c.baseline}` : c.id))).toEqual(["c1", "Board/Base", "Base/null"]);
    // Removing a dataset drops its free charts, never a saved view.
    const withOpex = { ...s, sources: { opex: {} as Source } };
    expect(applyEdit(withOpex, { kind: "removeSource", dataset: "opex" }, T).charts.map((c) => c.id)).toEqual(s.charts.slice(1).map((c) => c.id));
  });

  it("offers Add to Key charts on ready-made steps, (covers UI-KEY-001)", () => {
    const saved: SavedView[] = [];
    const html = renderToStaticMarkup(createElement(StoryPage, { topic: "options", step: 1, ctx: ctx(saved), go: () => {}, nav: null }));
    expect(html).toContain("Add to Key charts");
    expect(saved).toEqual([]);
    // A preset step keeps its own free-chart button only.
    const preset = renderToStaticMarkup(createElement(StoryPage, { topic: "traffic", step: 1, ctx: ctx(saved), go: () => {}, nav: null }));
    expect(preset.match(/Add to Key charts/g) ?? []).toHaveLength(1);
  });

  it("draws a saved view with its own versions, links back, and names a gone step or version (covers UI-KEY-001)", () => {
    const view = savedViewOf("options", 1, { version: "Board", baseline: "Base" });
    const known = ["Base", "Board"];
    // The version bar shows Base alone; the saved view still draws Board against Base.
    const html = renderToStaticMarkup(createElement(SavedViewPanel, { view, ctx: ctx(), known, go: () => {} }));
    expect(html).toContain("What did each decision change from the compared-with version?");
    expect(html).toContain("Board compared with Base");
    expect(html).toContain("<th>Board</th><th>Base</th>");
    expect(html).toContain("Open step");
    // Found by its chart even if the step moves.
    expect(findSavedStep({ ...view, title: "Old name" })?.step).toBe(1);

    const gone = renderToStaticMarkup(createElement(SavedViewPanel, { view: { ...view, step: { kind: "view", name: "noSuchView" } }, ctx: ctx(), known, go: () => {} }));
    expect(gone).toContain("is no longer in the stories");
    expect(gone).not.toContain("Open step");
    const noVersion = renderToStaticMarkup(createElement(SavedViewPanel, { view: { ...view, version: "Gone" }, ctx: ctx(), known, go: () => {} }));
    expect(noVersion).toContain("no version called &quot;Gone&quot;");
  });
});

describe("Key charts in the save file", () => {
  async function saveAs(s: unknown, formatVersion: number): Promise<string> {
    const env = JSON.parse(await saveAero(s, "password1", "0.2.0", 1000));
    env.formatVersion = formatVersion;
    return JSON.stringify(env);
  }

  it("keeps free charts and saved views in one ordered list, and opens older files' charts unchanged (covers STO-009)", async () => {
    expect(FORMAT_VERSION).toBeGreaterThanOrEqual(4);
    let s = applyEdit(emptyState(), { kind: "saveChart", chart: savedViewOf("capex", 1, { version: "Base", baseline: "Board" }) }, T);
    s = applyEdit(s, { kind: "saveChart", chart }, T);
    const opened = await openAppState(await saveAs(s, FORMAT_VERSION), "password1", T);
    expect(opened.state.charts).toEqual(s.charts);
    expect(opened.state.charts.map(isSavedView)).toEqual([true, false]);

    const old = applyEdit(emptyState(), { kind: "saveChart", chart }, T);
    const fromV3 = await openAppState(await saveAs(old, 3), "password1", T);
    expect(fromV3.formatVersion).toBe(3);
    expect(fromV3.state.charts).toEqual([chart]);
    expect(isSavedView(fromV3.state.charts[0]!)).toBe(false);
    expect(AppState.parse(JSON.parse(JSON.stringify(s))).charts).toEqual(s.charts);
  });
});

describe("Key charts order, notes, sections and slides", () => {
  const free = (id: string): ChartSpec => ({ ...chart, id, title: id });
  const section = (id: string, layout: KeySection["layout"] = "1x1"): KeySection => ({ kind: "section", id, title: id, layout });
  const build = (entries: KeyChart[]) => entries.reduce((s, c) => applyEdit(s, { kind: "saveChart", chart: c }, T), emptyState());

  it("moves, renames, notes and removes entries (covers UI-KEY-002)", () => {
    let s = build([free("a"), free("b"), free("c")]);
    s = applyEdit(s, { kind: "moveChart", id: "c", to: 0 }, T);
    expect(s.charts.map((c) => c.id)).toEqual(["c", "a", "b"]);
    s = applyEdit(s, { kind: "moveChart", id: "c", to: 9 }, T);
    expect(s.charts.map((c) => c.id)).toEqual(["a", "b", "c"]);
    s = applyEdit(s, { kind: "editKeyChart", id: "a", title: "  Opex by year ", note: " Costs flat in real terms " }, T);
    expect(s.charts[0]).toMatchObject({ title: "Opex by year", note: "Costs flat in real terms" });
    s = applyEdit(s, { kind: "editKeyChart", id: "a", note: "  " }, T);
    expect("note" in s.charts[0]!).toBe(false);
    expect(() => applyEdit(s, { kind: "editKeyChart", id: "a", title: " " }, T)).toThrow(/blank/);
    expect(() => applyEdit(s, { kind: "editKeyChart", id: "a", layout: "2x2" }, T)).toThrow(/Only a section/);
    expect(() => applyEdit(s, { kind: "moveChart", id: "zz", to: 0 }, T)).toThrow(/not on Key charts/);
    s = applyEdit(s, { kind: "removeChart", id: "b" }, T);
    expect(s.charts.map((c) => c.id)).toEqual(["a", "c"]);
    // A renamed ready-made view shows its name, not the step's question.
    const view = savedViewOf("options", 1, { version: "Board", baseline: "Base" });
    expect(savedViewHeading(view)).toBe("What did each decision change from the compared-with version?");
    expect(savedViewHeading({ ...view, title: "What the board changed" })).toBe("What the board changed");
    // The page offers the controls and a note box under every entry.
    const html = renderToStaticMarkup(createElement(KeyChartsPage, { charts: [section("Prices", "2x1"), free("a"), view], apply: () => {}, drawFree: () => null, drawView: (_v, controls) => createElement("div", null, controls) }));
    for (const label of ["Move up", "Move down", "Rename", "Remove", "＋ Section heading", "Download slides"]) expect(html).toContain(label);
    expect(html.match(/class="key-note"/g)).toHaveLength(2);
    expect(html).toContain("key-slide layout-2x1");
  });

  it("groups charts under headings and lays them on slides of the section's layout (covers UI-KEY-003)", () => {
    const groups = keyGroups([free("top"), section("A", "2x2"), free("a1"), free("a2"), free("a3"), free("a4"), free("a5"), section("Empty", "3x1"), section("B", "3x1"), free("b1")]);
    expect(groups.map((g) => [g.section?.id ?? null, g.layout, g.slides.map((sl) => sl.map((c) => c.id))])).toEqual([
      [null, "1x1", [["top"]]],
      ["A", "2x2", [["a1", "a2", "a3", "a4"], ["a5"]]],
      ["Empty", "3x1", []],
      ["B", "3x1", [["b1"]]],
    ]);
    expect(SLIDE.width / SLIDE.height).toBeCloseTo(16 / 9, 2);
    expect(SLIDE.width).toBe(Math.round(13.333 * SLIDE_PPI));
    // Boxes run left to right then down, inside the margins and below the heading band, and never overlap.
    for (const layout of Object.keys(LAYOUTS) as KeySection["layout"][]) {
      const boxes = slideBoxes(layout);
      expect(boxes).toHaveLength(LAYOUTS[layout].cols * LAYOUTS[layout].rows);
      for (const b of boxes) {
        expect(b.chart.x).toBeGreaterThanOrEqual(SLIDE.margin);
        expect(b.chart.y).toBeGreaterThanOrEqual(SLIDE.margin + SLIDE.title);
        expect(b.note.x + b.note.width).toBeLessThanOrEqual(SLIDE.width - SLIDE.margin + 1);
        expect(b.note.y + b.note.height).toBeLessThanOrEqual(SLIDE.height - SLIDE.margin + 1);
        expect(b.note.y).toBe(b.chart.y + b.chart.height);
      }
    }
    const two = slideBoxes("2x2");
    expect(two[1]!.chart.x).toBeGreaterThan(two[0]!.chart.x);
    expect(two[2]!.chart.y).toBeGreaterThan(two[0]!.note.y);
    expect(slideFileName(groups[1]!, 1)).toBe("A-2.png");
    expect(slideFileName(groups[0]!, 0)).toBe("Key-charts-1.png");
  });

  it("keeps headings, layouts and notes in the save file (covers STO-009)", async () => {
    const s = applyEdit(build([section("Prices", "3x1"), free("a")]), { kind: "editKeyChart", id: "a", note: "The point" }, T);
    const env = JSON.parse(await saveAero(s, "password1", "0.2.0", 1000));
    expect(env.formatVersion).toBe(5);
    const opened = await openAppState(JSON.stringify(env), "password1", T);
    expect(opened.state.charts).toEqual(s.charts);
  });
});
