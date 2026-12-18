/** Past pricings: the reproduce check of a set pricing, and copy and change (CALC-SET-001, STO-SET-001, UI-PAST-001, UI-PAST-002). */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { VersionsPage } from "../src/app/components/Pricings.js";
import { copyEdits, pricingsOf } from "../src/app/pricings.js";
import { recordSet, reproduceCheck } from "../src/app/reproduce.js";
import { bundledAppState } from "../src/app/southlake.js";
import { modelNodes } from "../src/calc/registry.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { applyEdit, openAppState, toModelState, type AppState } from "../src/state/app.js";
import { saveAero } from "../src/storage/aero.js";

const AT = "2026-12-15T00:00:00Z";
const SET = "Last plan";

function priced(app: AppState) {
  const { model, raw } = toModelState(app);
  const e = new Engine(modelNodes(model.datasets));
  const report = e.run(model);
  expect(report.errors).toEqual({});
  return { model, raw, prices: e.result("prices") as Table };
}

/** Ridgeway with one Last plan traffic row's passengers raised by 10%. */
function editTraffic(app: AppState, version: string): AppState {
  const raw = app.sources.traffic!.raw;
  const v = raw[0]!.indexOf("Version");
  const p = raw[0]!.indexOf("Passengers");
  const row = raw.findIndex((r, i) => i > 0 && r[v] === version && r[1]! >= "2028");
  return applyEdit(app, { kind: "setCell", dataset: "traffic", row, col: p, value: String(Math.round(Number(raw[row]![p]) * 1.1)) }, AT);
}

describe("reproduce check for a set pricing (covers CALC-SET-001, UI-PAST-001)", () => {
  it("reproduces its recorded prices, and names the input edited since when it does not", () => {
    const app = bundledAppState("ridgeway");
    const first = priced(app);
    const record = recordSet(first.model, first.prices, SET, "2026-12-15");
    expect(record.prices.length).toBeGreaterThan(0);
    expect(Object.keys(record.inputs)).toContain("traffic");
    const same = reproduceCheck(record, first.model, first.prices);
    expect(same).toMatchObject({ reproduces: true, moved: [], edited: [], settingsChanged: false });

    // Editing another pricing's traffic leaves it reproducing; editing its own names the input.
    const other = priced(editTraffic(app, "Minimal high growth"));
    expect(reproduceCheck(record, other.model, other.prices)).toMatchObject({ reproduces: true, edited: [] });
    const edited = priced(editTraffic(app, SET));
    const r = reproduceCheck(record, edited.model, edited.prices);
    expect(r.reproduces).toBe(false);
    expect(r.edited).toEqual(["traffic"]);
    expect(r.moved.length).toBeGreaterThan(0);
    const gap = (m: (typeof r.moved)[number]) => Math.abs((m.now ?? 0) - m.recorded);
    for (let i = 1; i < r.moved.length; i++) expect(gap(r.moved[i - 1]!)).toBeGreaterThanOrEqual(gap(r.moved[i]!));

    // The Options page lists past pricings with their check and the buttons.
    const page = (check: typeof r | null) =>
      renderToStaticMarkup(createElement(VersionsPage, { raw: first.raw, pricings: pricingsOf(first.raw), error: null, editable: true, onShow: () => {}, onStart: () => null, setCheck: () => check, onRecord: () => {}, onCopy: () => {} }));
    expect(page(same)).toContain("Reproduces its set prices (recorded 2026-12-15)");
    const moved = page(r);
    expect(moved).toContain("Doesn&#x27;t reproduce its set prices");
    expect(moved).toContain("Edited since it was set: Traffic (Last plan)");
    expect(moved).toContain("Record today&#x27;s prices as set");
    const none = page(null);
    expect(none).toContain("No set prices recorded yet");
    expect(none).toContain("Record set prices now");
    expect(none).toContain("Copy and change");
  }, 240_000);
});

describe("set records in the save file (covers STO-SET-001)", () => {
  it("keeps each set pricing's record, a new record replacing the old", async () => {
    const app = bundledAppState("ridgeway");
    const record = { pricing: SET, on: "2026-12-15", prices: [{ fy: "FY2025", charge: "Domestic passenger", price: "10.5" }], inputs: { traffic: "abc" }, settings: "def" };
    const once = applyEdit(app, { kind: "recordSet", record }, AT);
    const twice = applyEdit(once, { kind: "recordSet", record: { ...record, on: "2026-12-16" } }, AT);
    expect(twice.setRecords).toEqual([{ ...record, on: "2026-12-16" }]);
    const reopened = (await openAppState(await saveAero(twice, "password1", "test", 1000), "password1", AT)).state;
    expect(reopened.setRecords).toEqual(twice.setRecords);
    expect(app.setRecords).toBeUndefined();
  });
});

describe("copy and change a past pricing (covers UI-PAST-002)", () => {
  it("adds a copy as an option compared with the original, which is left as it was", () => {
    const app = bundledAppState("ridgeway");
    const { edits, show } = copyEdits(app, SET);
    expect(show).toBe("Last plan option");
    let next = app;
    for (const e of edits) next = applyEdit(next, e, AT);
    const list = pricingsOf(toModelState(next).raw)!;
    const copy = list.find((p) => p.name === show)!;
    const original = list.find((p) => p.name === SET)!;
    expect(copy).toMatchObject({ status: "Option", compareWith: SET, from: original.from, other: original.other });
    expect(original).toEqual(pricingsOf(toModelState(app).raw)!.find((p) => p.name === SET));
  });
});
