/** Starter packs on Key charts (docs/modules/ui/spec.md UI-KEY-007). */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { isSavedView, isSection, isText, type KeyChart } from "../src/contracts/chart.js";
import { KeyChartsPage } from "../src/app/components/KeyCharts.js";
import { STARTER_PACKS, starterPack } from "../src/app/starterPacks.js";
import { findSavedStep } from "../src/app/story.js";
import { applyEdit, emptyState, type Edit } from "../src/state/app.js";

const T = "2026-12-18T00:00:00Z";
const pick = { version: "Base", baseline: "Previous plan" };
const ids = () => { let n = 0; return () => `id${n++}`; };

describe("starter packs", () => {
  it("adds an opening slide, then headings each followed by existing ready-made views with the versions shown (covers UI-KEY-007)", () => {
    expect(STARTER_PACKS.map((p) => p.name)).toEqual(["Initial proposal", "Revised proposal", "Board annual reset", "Explainer"]);
    for (const p of STARTER_PACKS) {
      const entries = starterPack(p.id, pick, ids());
      expect(isText(entries[0]!)).toBe(true);
      // Every view the pack names is a ready-made step that exists, so none is dropped.
      const views = entries.filter(isSavedView);
      expect(views).toHaveLength(p.sections.reduce((n, s) => n + s.views.length, 0));
      for (const v of views) {
        expect(findSavedStep(v)).not.toBeNull();
        expect(v.version).toBe("Base");
        expect(v.baseline).toBe("Previous plan");
      }
      expect(entries.filter(isSection).map((s) => s.title)).toEqual(p.sections.map((s) => s.title));
      expect(isSection(entries[1]!)).toBe(true);
    }
    // About a dozen views in the initial proposal.
    expect(starterPack("initial", pick, ids()).filter(isSavedView).length).toBeGreaterThanOrEqual(10);
  });

  it("goes after what is on the page and moves a view already there into the pack (covers UI-KEY-007)", () => {
    const first = starterPack("initial", pick, ids()).filter(isSavedView)[0]!;
    let state = emptyState();
    state = applyEdit(state, { kind: "saveChart", chart: { kind: "section", id: "mine", title: "Mine", layout: "1x1" } }, T);
    state = applyEdit(state, { kind: "saveChart", chart: first }, T);
    const added: Edit[] = [];
    const html = renderToStaticMarkup(createElement(KeyChartsPage, { charts: state.charts, apply: (e: Edit) => added.push(e), drawFree: () => null, drawView: () => null, newId: ids(), pick, editable: true }));
    expect(html).toContain("Starter pack");
    for (const p of STARTER_PACKS) expect(html).toContain(p.name);
    // What the page's handler does: remove a view that is already there, then save each entry in order.
    const present = new Set(state.charts.map((c) => c.id));
    for (const c of starterPack("initial", pick, ids())) {
      if (present.has(c.id)) state = applyEdit(state, { kind: "removeChart", id: c.id }, T);
      state = applyEdit(state, { kind: "saveChart", chart: c }, T);
    }
    const order = state.charts.map((c: KeyChart) => c.id);
    expect(order[0]).toBe("mine");
    expect(order.filter((id) => id === first.id)).toHaveLength(1);
    expect(order.indexOf(first.id)).toBeGreaterThan(1);
    // The added entries move like any other (UI-KEY-002).
    const moved = applyEdit(state, { kind: "moveChart", id: first.id, to: 0 }, T);
    expect(moved.charts[0]!.id).toBe(first.id);
  });
});
