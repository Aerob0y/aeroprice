/**
 * Ready-made story views on Key charts (docs/modules/ui/spec.md UI-KEY-001) and their place in the save file
 * (docs/modules/storage/spec.md STO-009), on Southlake Regional.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ChartSpec, SavedView } from "../src/contracts/chart.js";
import { isSavedView } from "../src/contracts/chart.js";
import type { Table } from "../src/contracts/table.js";
import { modelNodes } from "../src/calc/registry.js";
import { Engine } from "../src/engine/engine.js";
import { pricingOf } from "../src/app/engineHost.js";
import { SavedViewPanel, StoryPage, type StoryContext } from "../src/app/components/Story.js";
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
    const html = renderToStaticMarkup(createElement(SavedViewPanel, { view, ctx: ctx(), known, go: () => {}, onRemove: () => {} }));
    expect(html).toContain("What did each decision change from the compared-with version?");
    expect(html).toContain("Board compared with Base");
    expect(html).toContain("<th>Board</th><th>Base</th>");
    expect(html).toContain("Open step");
    // Found by its chart even if the step moves.
    expect(findSavedStep({ ...view, title: "Old name" })?.step).toBe(1);

    const gone = renderToStaticMarkup(createElement(SavedViewPanel, { view: { ...view, step: { kind: "view", name: "noSuchView" } }, ctx: ctx(), known, go: () => {}, onRemove: () => {} }));
    expect(gone).toContain("is no longer in the stories");
    expect(gone).not.toContain("Open step");
    const noVersion = renderToStaticMarkup(createElement(SavedViewPanel, { view: { ...view, version: "Gone" }, ctx: ctx(), known, go: () => {}, onRemove: () => {} }));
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
    expect(FORMAT_VERSION).toBe(4);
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
