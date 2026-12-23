/** Input versions that are really different (UI-VER-001 to 004), on Ridgeway, whose "Major high growth" repeats the passengers of "Minimal high growth". */
import { describe, expect, it } from "vitest";
import { unpricedInputRows } from "../src/app/actuals.js";
import { inputName, mergeRepeatsEdits, renameInputVersionEdits, specOnLines, versionLines } from "../src/app/inputVersions.js";
import { inputChoices, madeOf, owners, swapEdits } from "../src/app/pricings.js";
import { bundledAppState } from "../src/app/southlake.js";
import { inputVersions, ownInputVersion } from "../src/app/whatIf.js";
import { modelNodes } from "../src/calc/registry.js";
import type { ChartSpec } from "../src/contracts/chart.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { applyEdit, toModelState, type AppState, type Edit } from "../src/state/app.js";

const run = (s: AppState, edits: readonly Edit[]) => edits.reduce((x, e) => applyEdit(x, e, "2026-12-22T00:00:00Z"), s);
const ridgeway = bundledAppState("ridgeway");
const { model, raw } = toModelState(ridgeway);
const priced = model.datasets.versions!.rows.map((r) => String(r.Version));
const pick = (s: AppState, pricing: string, column: string) => {
  const [head, ...rows] = s.sources.pricings!.raw;
  return rows.find((r) => r[0] === pricing)![head!.indexOf(column)];
};
const results = (s: AppState) => {
  const m = toModelState(s);
  expect(m.status.pricings!.issues).toEqual([]);
  const e = new Engine(modelNodes(m.model.datasets));
  expect(e.run(m.model).errors).toEqual({});
  return (node: string) => e.result(node).rows.map((r) => JSON.stringify(r)).sort();
};
const versionsIn = (t: Table) => [...new Set(t.rows.map((r) => String(r.Version)))];

describe("the real versions of an input", () => {
  it("puts versions with the same numbers under one name everywhere (covers UI-VER-001)", () => {
    expect(inputName(raw, "traffic", "Major high growth")).toBe("Minimal high growth");
    // Inherited, not changed.
    expect(inputName(raw, "traffic", "Major redevelopment")).toBe("Minimal capex");
    expect(inputName(raw, "opex", "Last plan")).toBe("Minimal capex");
    expect(inputName(raw, "capex", "Major redevelopment")).toBe("Major redevelopment");
    expect(owners(raw, "traffic")).toEqual(["Actuals", "Minimal capex", "Minimal high growth", "Minimal negative growth", "Last plan"]);
    expect(inputVersions(raw, "traffic")).toEqual(owners(raw, "traffic"));
    // Parameters versions carry saved settings by name.
    expect(inputName(raw, "parameters", "Major redevelopment")).toBe("Major redevelopment");
    // A pricing naming the repeat, or a version that only inherits, reads as the real one.
    let s = run(ridgeway, swapEdits(ridgeway, "Major high growth", "Traffic", "Major high growth").edits);
    s = run(s, swapEdits(s, "Major redevelopment", "Traffic", "Major redevelopment").edits);
    const m = toModelState(s);
    expect(madeOf(m.raw, "Major high growth").find((l) => l.column === "Traffic")!.version).toBe("Minimal high growth");
    expect(ownInputVersion(m.raw, "Major redevelopment", "traffic")).toBe("Minimal capex");
    expect(inputChoices(m.raw, m.model.datasets.versions, priced, "traffic")!.map((c) => c.label)).toEqual(["Minimal capex", "Minimal high growth", "Minimal negative growth", "Last plan"]);
    // Without a pricings file, the nearest version with rows, not the top of the chain.
    const pc = toModelState(bundledAppState("portcalder"));
    expect(ownInputVersion(pc.raw, "Major high growth", "traffic")).toBe("Minimal high growth");
    // Changing one number of the repeat makes it a version of its own.
    const src = ridgeway.sources.traffic!;
    const col = src.raw[0]!.indexOf("Passengers");
    const row = src.raw.findIndex((r) => r[0] === "Major high growth" && Number(r[col]) > 0);
    const edited = toModelState(run(ridgeway, [{ kind: "setCell", dataset: "traffic", row, col, value: String(Number(src.raw[row]![col]) + 1) }])).raw;
    expect(owners(edited, "traffic")).toContain("Major high growth");
  });

  it("draws one line per real version on a chart by version (covers UI-VER-002, UI-ACT-002)", () => {
    const e = new Engine(modelNodes(model.datasets));
    e.run(model);
    const table = e.result("input:traffic");
    expect(versionsIn(table)).toHaveLength(5);
    const choices = inputChoices(raw, model.datasets.versions, priced, "traffic")!;
    const label = (v: string) => choices.find((c) => c.members.includes(v))?.label ?? v;
    const spare = unpricedInputRows(raw, priced);
    expect(versionsIn(spare["input:traffic"]!)).toEqual(["Actuals"]);
    const lines = versionLines(table, label, spare["input:traffic"]);
    expect(versionsIn(lines.table).sort()).toEqual(["Actuals", "Last plan", "Minimal capex", "Minimal high growth", "Minimal negative growth"]);
    expect(lines.nameOf("Major redevelopment")).toBe("Minimal capex");
    expect(lines.nameOf("Major high growth")).toBe("Minimal high growth");
    // A view kept under pricing names opens on the lines they are.
    const kept = { id: "x", title: "x", node: "input:traffic", measure: "Passengers", x: "FY", series: "Version", type: "line", drill: null, filters: { Version: ["Major high growth", "Minimal capex", "Major redevelopment"] }, options: { boldSeries: "Major high growth" } } as ChartSpec;
    const spec = specOnLines(kept, lines);
    expect(spec.filters.Version).toEqual(["Minimal high growth", "Minimal capex"]);
    expect(spec.options!.boldSeries).toBe("Minimal high growth");
    // The same input version but different results stay apart.
    const t: Table = { name: "opex_forecast", columns: table.columns, rows: ["A", "B", "C"].map((v) => ({ ...table.rows[0]!, Version: v, Passengers: v === "C" ? "2" : "1" })) };
    expect(versionsIn(versionLines(t, () => "One").table)).toEqual(["One", "One (C)"]);
  });

  it("names one input's version without touching the others or any price (covers UI-VER-003)", () => {
    const before = results(ridgeway);
    // Minimal capex holds opex, capex and traffic, and other versions build on it: only its passengers are renamed.
    const s = run(ridgeway, renameInputVersionEdits(ridgeway, raw, "traffic", "Minimal capex", "June forecast"));
    const after = toModelState(s).raw;
    expect(owners(after, "traffic")).toEqual(["Actuals", "June forecast", "Minimal high growth", "Minimal negative growth", "Last plan"]);
    expect(owners(after, "capex")).toEqual(owners(raw, "capex"));
    expect([pick(s, "Minimal capex", "Traffic"), pick(s, "Major redevelopment", "Traffic"), pick(s, "Minimal capex", "Capex")]).toEqual(["June forecast", "June forecast", "Minimal capex"]);
    // Capital plans build on one another: the major plan still inherits the renamed one.
    const both = run(s, renameInputVersionEdits(s, after, "capex", "Minimal capex", "Renewals plan"));
    expect(owners(toModelState(both).raw, "capex")).toEqual(["Renewals plan", "Major redevelopment", "Last plan"]);
    const now = results(both);
    for (const node of ["prices", "building_blocks", "input:capex", "input:traffic"]) expect(now(node)).toEqual(before(node));
    expect(() => renameInputVersionEdits(ridgeway, raw, "traffic", "Minimal capex", " ")).toThrow(/name/);
    expect(() => renameInputVersionEdits(ridgeway, raw, "traffic", "Minimal capex", "Last plan")).toThrow(/already/);
  }, 60_000);

  it("merges repeated versions with every result the same (covers UI-VER-004)", () => {
    const messy = run(ridgeway, swapEdits(ridgeway, "Major high growth", "Traffic", "Major high growth").edits);
    const before = results(messy);
    const s = run(messy, mergeRepeatsEdits(messy, toModelState(messy).raw));
    expect(pick(s, "Major high growth", "Traffic")).toBe("Minimal high growth");
    const held = new Set(s.sources.traffic!.raw.slice(1).map((r) => r[0]));
    expect([...held].sort()).toEqual(["Actuals", "Last plan", "Minimal capex", "Minimal high growth", "Minimal negative growth"]);
    const now = results(s);
    for (const node of ["prices", "building_blocks", "input:traffic"]) expect(now(node)).toEqual(before(node));
    expect(mergeRepeatsEdits(s, toModelState(s).raw)).toEqual([]);
  }, 60_000);
});
