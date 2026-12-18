/** Asset tilt limited to chosen projects (CALC-TILT-005). */
import { describe, expect, it } from "vitest";
import { bundledAppState } from "../src/app/southlake.js";
import { readProjects } from "../src/calc/projects.js";
import { modelNodes } from "../src/calc/registry.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { suggestMarking } from "../src/inputs/suggest.js";
import { applyEdit, toModelState, type AppState } from "../src/state/app.js";

const AT = "2026-12-15T00:00:00Z";
const TILTED = "Major tilted per asset";
const PLAIN = "Major redevelopment";
const CHOSEN = "4.2.02 Terminal extension";

function roll(app: AppState): Table {
  const { model } = toModelState(app);
  const e = new Engine(modelNodes(model.datasets));
  const report = e.run(model);
  expect(report.errors).toEqual({});
  return e.result("asset_roll") as Table;
}

/** Ridgeway's pricings plus the major redevelopment on the per-asset tilt parameters (the demo no longer lists it). */
function withTilted(app: AppState): AppState {
  const src = app.sources.pricings!;
  const h = src.raw[0]!;
  const major = src.raw.find((r) => r[h.indexOf("Pricing")] === PLAIN)!;
  const row = h.map((c, i) => (c === "Pricing" ? TILTED : c === "Show" ? "" : c === "Compare with" ? PLAIN : c === "Parameters" ? "Tilted per asset to real price" : major[i] ?? ""));
  const gone = applyEdit(app, { kind: "removeSource", dataset: "pricings" }, AT);
  return applyEdit(gone, { kind: "addSource", dataset: "pricings", source: { ...src, raw: [...src.raw, row] } }, AT);
}

function choose(app: AppState, project: string): AppState {
  const raw = app.sources.projects!.raw.map((r, i) => [...r, i === 0 ? "Tilt" : r[0] === project ? "Yes" : ""]);
  const gone = applyEdit(app, { kind: "removeSource", dataset: "projects" }, AT);
  return applyEdit(gone, { kind: "addSource", dataset: "projects", source: { fileName: "projects.csv", raw, marking: suggestMarking(raw, "projects") } }, AT);
}

describe("asset tilt limited to chosen projects (covers CALC-TILT-005)", () => {
  it("tilts only the projects with Tilt Yes, leaving other projects and existing assets straight", () => {
    const app = withTilted(bundledAppState("ridgeway"));
    const all = roll(app);
    const picked = roll(choose(app, CHOSEN));
    const dep = (t: Table, v: string, pick: (r: Table["rows"][number]) => boolean) =>
      t.rows.filter((r) => r.Version === v && pick(r)).map((r) => `${String(r.FY)} ${String(r.Asset)} ${Number(String(r.Depreciation)).toFixed(6)}`).sort();
    const chosen = (r: Table["rows"][number]) => r.Asset === CHOSEN;
    const other = (r: Table["rows"][number]) => r.Source === "Capital plan" && r.Asset !== CHOSEN;
    const existing = (r: Table["rows"][number]) => r.Source !== "Capital plan";
    // The chosen project tilts as before; the rest now roll as the untilted pricing does.
    expect(dep(picked, TILTED, chosen)).toEqual(dep(all, TILTED, chosen));
    expect(dep(picked, TILTED, chosen)).not.toEqual(dep(all, PLAIN, chosen));
    expect(dep(picked, TILTED, other)).toEqual(dep(all, PLAIN, other));
    expect(dep(picked, TILTED, existing)).toEqual(dep(all, PLAIN, existing));
    expect(dep(picked, TILTED, other)).not.toEqual(dep(all, TILTED, other));
    // Tilt takes Yes, No or blank.
    expect(() => readProjects({ name: "projects", columns: [{ name: "Project", role: "dimension", type: "string" }, { name: "Tilt", role: "attribute", type: "string" }], rows: [{ Project: "A", Tilt: "Maybe" }] }, { name: "capex", columns: [{ name: "Project", role: "dimension", type: "string" }], rows: [{ Project: "A" }] })).toThrow(/Tilt Maybe/);
  }, 300_000);
});
