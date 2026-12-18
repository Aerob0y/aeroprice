/** Drill-through from a chart value to its rows, then to the rows it was built from (UI-DRILL-001 to 003). */
import { beforeAll, describe, expect, it } from "vitest";
import { modelNodes } from "../src/calc/registry.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { DRILL_NODE, matchRows, nodeReads, pointLabel, shortCell, sourceRows, sourcesOf } from "../src/app/drill.js";
import { OVERVIEW, PRESET_NODE, topic } from "../src/app/story.js";
import { airportState } from "./airports.js";

const t: Table = {
  name: "bb",
  columns: [
    { name: "Version", role: "dimension", type: "string" },
    { name: "FY", role: "date", type: "string" },
    { name: "Pool", role: "dimension", type: "string" },
    { name: "Opex", role: "fact", type: "decimal" },
  ],
  rows: [
    { Version: "Base", FY: "FY2030", Pool: "Terminal", Opex: "1.5" },
    { Version: "Base", FY: "FY2030", Pool: "Airfield", Opex: "2" },
    { Version: "Base", FY: "FY2031", Pool: "Terminal", Opex: "3" },
    { Version: "High", FY: "FY2030", Pool: "Terminal", Opex: "4" },
  ],
};

describe("rows behind a chart value (covers UI-DRILL-001)", () => {
  it("picks rows by version, then the category's column, then the series' column", () => {
    const m = matchRows(t, { version: "Base", category: "FY2030", series: "Terminal" });
    expect(m.rows).toEqual([t.rows[0]]);
    expect(m.by).toEqual([{ column: "Version", value: "Base" }, { column: "FY", value: "FY2030" }, { column: "Pool", value: "Terminal" }]);
    expect(m.unused).toEqual([]);
  });
  it("treats a series named after a version as that version, and one named after a fact column as that measure", () => {
    expect(matchRows(t, { version: "Base", category: "FY2030", series: "High" }).rows).toEqual([t.rows[3]]);
    const m = matchRows(t, { version: "Base", category: "FY2030", series: "Opex" });
    expect(m.measure).toBe("Opex");
    expect(m.rows).toHaveLength(2);
  });
  it("lists parts no column holds as unused, without narrowing the rows", () => {
    const m = matchRows(t, { version: "Base", category: "Capex effect", series: "Other" });
    expect(m.rows).toHaveLength(3);
    expect(m.unused).toEqual(["Capex effect", "Other"]);
    expect(pointLabel({ category: "FY2030", version: "Base", series: "Terminal" })).toBe("FY2030 · Base · Terminal");
    expect(shortCell("1.234567891", "decimal")).toBe("1.2346");
    expect(shortCell("FY2030", "string")).toBe("FY2030");
  });
});

describe("rows a result was built from (covers UI-DRILL-002)", () => {
  it("follows the engine's reads, leaving out the financial years grid, and picks source rows by version and year", () => {
    const reads = { building_blocks: ["allocated:opex", "timegrid", "input:parameters"] };
    expect(sourcesOf("building_blocks", reads)).toEqual(["allocated:opex", "input:parameters"]);
    expect(sourcesOf("input:assets", reads)).toEqual([]);
    const src: Table = { ...t, columns: t.columns.filter((c) => c.name !== "Pool"), rows: t.rows.map(({ Pool: _p, ...r }) => r) };
    expect(sourceRows(src, { version: "Base", category: "FY2030", series: "Terminal" }).rows).toHaveLength(2);
    expect(sourceRows(t, { version: "Base", category: "FY2030", series: "Terminal" }).rows).toHaveLength(1);
  });
});

describe("drill-through on the Overview charts of the demos (covers UI-DRILL-003)", () => {
  let results: Record<string, Table>;
  let reads: Record<string, readonly string[]>;
  beforeAll(() => {
    const state = airportState("ridgeway");
    const engine = new Engine(modelNodes(state.datasets));
    expect(engine.run(state).errors).toEqual({});
    for (const n of engine.onDemand) engine.demand(n);
    results = Object.fromEntries(engine.order.filter((n) => engine.has(n)).map((n) => [n, engine.result(n)]));
    reads = nodeReads(state.datasets);
    // Ridgeway prices every version, on-demand nodes included: allow for a slower runner.
  }, 90000);

  it("knows the result behind every Overview chart, and each is a result the demo has", () => {
    for (const o of OVERVIEW) {
      const c = topic(o.topic).steps[o.step - 1]!.chart;
      const name = c.kind === "preset" ? c.preset : c.kind === "view" ? c.name : "";
      const node = DRILL_NODE[name];
      expect(node, name).toBeDefined();
      expect(results[node!], node).toBeDefined();
      if (c.kind === "preset") expect(node).toBe(PRESET_NODE[c.preset]);
    }
  });

  it("walks from a revenue block to the building blocks, the asset totals, the roll-forward and the asset register", () => {
    const point = { version: "Minimal capex", category: "FY2030", series: "Depreciation" };
    const top = matchRows(results.building_blocks!, point);
    expect(top.rows.length).toBeGreaterThan(0);
    expect(top.by.map((b) => b.column)).toEqual(["Version", "FY"]);
    let node = "building_blocks";
    const path = [node];
    for (const next of ["asset_totals", "asset_roll", "input:assets"]) {
      expect(sourcesOf(node, reads)).toContain(next);
      const rows = sourceRows(results[next]!, point).rows;
      expect(rows.length, next).toBeGreaterThan(0);
      node = next;
      path.push(node);
    }
    expect(sourcesOf("input:assets", reads)).toEqual([]);
    expect(path).toEqual(["building_blocks", "asset_totals", "asset_roll", "input:assets"]);
  });
});
