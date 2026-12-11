/**
 * The explorer's filter bar (GRA-FLT): which control suits each filter, pill summaries, grouped trees with search,
 * the merged "compared with" choice and the phone panel summaries. Southlake Regional and a small made-up table.
 */
import { describe, expect, it } from "vitest";
import { modelNodes } from "../src/calc/registry.js";
import type { ChartSpec } from "../src/contracts/chart.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { columnValues } from "../src/graphing/aggregate.js";
import {
  buildTree, chartSummary, compareChoice, filterDefs, filtersSummary, filterSummary, searchTree, setTicked, tickState,
  treeValues, withCompareChoice, yearRange,
} from "../src/graphing/filters.js";
import { southlakeState } from "./southlake.js";

const engine = (() => {
  const state = southlakeState();
  const e = new Engine(modelNodes(state.datasets));
  e.run(state);
  return e;
})();
const result = (n: string): Table => engine.result(n);
const defsOf = (t: Table) => filterDefs(t, (c) => columnValues(t, c));
const kinds = (t: Table) => Object.fromEntries(defsOf(t).map((d) => [d.column, d.kind]));

// 20 coded assets in two class groups, for the tree and the code grouping.
const assets: Table = {
  name: "assets",
  columns: [
    { name: "Version", role: "dimension", type: "string" },
    { name: "Asset", role: "dimension", type: "string" },
    { name: "Class group", role: "dimension", type: "string" },
    { name: "Asset class", role: "dimension", type: "string" },
    { name: "Closing", role: "fact", type: "decimal" },
  ],
  hierarchies: [{ name: "Asset classes", levels: ["Class group", "Asset class"] }],
  rows: Array.from({ length: 20 }, (_, i) => {
    const n = i + 1;
    const reseal = n % 4 === 1;
    return {
      Version: "Base",
      Asset: `${n <= 12 ? "1.1" : "1.2"}.${String(n).padStart(2, "0")} ${reseal ? "Runway reseal" : "Lighting"} ${n}`,
      "Class group": n <= 12 ? "Airfield" : "Buildings",
      "Asset class": reseal ? "Reseals" : n <= 12 ? "Lighting" : "Fitout",
      Closing: "1",
    };
  }),
};

describe("a control to suit each filter (covers GRA-FLT-001)", () => {
  it("capex: the capital plan is one tree on Project, named after the hierarchy, its upper levels have no filter", () => {
    const t = result("input:capex");
    const defs = defsOf(t);
    const project = defs.find((d) => d.column === "Project")!;
    expect(project.kind).toBe("tree");
    expect(project.label).toBe("Capital plan");
    expect(project.groupings[0]).toEqual({ name: "Plan › Group › Stream", levels: ["Plan", "Group", "Stream"] });
    for (const upper of ["Plan", "Group", "Stream", "Class group"]) expect(defs.some((d) => d.column === upper)).toBe(false);
    expect(defs.find((d) => d.column === "Asset class")?.label).toBe("Asset classes");
    expect(kinds(t).FY).toBe("years");
    expect(kinds(t).Version).toBe("list");
  });
  it("few short values are chips, a long list without groups is a tick list, one value is hidden", () => {
    // Market is the top of the Charge unit hierarchy, so traffic filters by Aircraft (its lowest level) instead.
    const k = kinds(result("input:traffic"));
    expect(k.Market).toBeUndefined();
    expect(["chips", "tree"]).toContain(k.Aircraft);
    const t = result("allocation");
    expect(kinds(t).Pool).toBe("chips");
    const many: Table = { name: "m", columns: [{ name: "Line", role: "dimension", type: "string" }, { name: "V", role: "fact", type: "decimal" }], rows: Array.from({ length: 15 }, (_, i) => ({ Line: `Line ${i}`, V: "1" })) };
    expect(kinds(many).Line).toBe("list");
    const one: Table = { ...many, rows: [{ Line: "Only", V: "1" }] };
    expect(kinds(one).Line).toBe("hidden");
  });
  it("a long list outside any hierarchy is a tree grouped by the table's hierarchy or by its codes", () => {
    const asset = defsOf(assets).find((d) => d.column === "Asset")!;
    expect(asset.kind).toBe("tree");
    expect(asset.groupings.map((g) => g.name)).toEqual(["Asset classes", "Code"]);
  });
  it("year range: every year is no filter, else the years from and to", () => {
    const ys = ["FY2026", "FY2027", "FY2028", "FY2029"];
    expect(yearRange(ys, "FY2026", "FY2029")).toBeNull();
    expect(yearRange(ys, "FY2029", "FY2027")).toEqual(["FY2027", "FY2028", "FY2029"]);
  });
});

describe("pill summaries (covers GRA-FLT-002)", () => {
  const vs = ["Airfield", "Terminal", "Corporate", "Landside"];
  it("All, None, one, two by name, N of M", () => {
    expect(filterSummary(vs, null)).toBe("All");
    expect(filterSummary(vs, vs)).toBe("All");
    expect(filterSummary(vs, [])).toBe("None");
    expect(filterSummary(vs, ["Terminal"])).toBe("Terminal");
    expect(filterSummary(vs, ["Airfield", "Terminal"])).toBe("Airfield, Terminal");
    expect(filterSummary(vs, ["Airfield", "Terminal", "Landside"])).toBe("3 of 4");
  });
  it("ticking every value removes the filter", () => {
    expect(setTicked(["Airfield"], vs, ["Terminal", "Corporate", "Landside"], true)).toBeNull();
    expect(setTicked(null, vs, ["Terminal"], false)).toEqual(["Airfield", "Corporate", "Landside"]);
  });
});

describe("grouped trees and search (covers GRA-FLT-003)", () => {
  const values = columnValues(assets, "Asset");
  it("groups by the hierarchy, with tick states from the values below", () => {
    const tree = buildTree(assets, "Asset", { name: "Asset classes", levels: ["Class group", "Asset class"] }, values);
    expect(tree.map((n) => n.label)).toEqual(["Airfield", "Buildings"]);
    const airfield = tree[0]!;
    expect(airfield.children.map((n) => n.label)).toEqual(["Lighting", "Reseals"]);
    expect(airfield.values).toHaveLength(12);
    const reseals = airfield.children[1]!;
    expect(tickState(reseals, null)).toBe("on");
    expect(tickState(airfield, reseals.values)).toBe("part");
    expect(tickState(tree[1]!, reseals.values)).toBe("off");
    // Ticking a group ticks every value under it.
    expect(setTicked([], values, reseals.values, true)).toEqual(reseals.values);
  });
  it("groups by the dotted codes in the names", () => {
    const tree = buildTree(assets, "Asset", { name: "Code", levels: "code" }, values);
    expect(tree.map((n) => n.label)).toEqual(["1"]);
    expect(tree[0]!.children.map((n) => n.label)).toEqual(["1.1", "1.2"]);
    expect(tree[0]!.children[0]!.values).toHaveLength(12);
  });
  it("search keeps matching values with their groups, not every value of a matching group", () => {
    const tree = buildTree(assets, "Asset", { name: "Asset classes", levels: ["Class group", "Asset class"] }, values);
    const found = searchTree(tree, "RESEAL");
    const matches = treeValues(found);
    expect(matches).toEqual(values.filter((v) => v.includes("reseal")));
    expect(found.map((n) => n.label)).toEqual(["Airfield", "Buildings"]);
    // "Only matches" keeps those values, "Untick matches" removes them.
    expect(setTicked([], values, matches, true)).toEqual(matches);
    expect(setTicked(null, values, matches, false)).toHaveLength(values.length - matches.length);
    // A group name alone is not a match.
    expect(treeValues(searchTree(tree, "Airfield"))).toEqual([]);
  });
});

const spec: ChartSpec = { id: "c", title: "Capex", node: "input:capex", measure: "Amount", x: "FY", series: "Group", filters: { Version: ["Base"] }, drill: null, type: "stacked" };

describe("compared with (covers GRA-FLT-004)", () => {
  it("one choice: nothing, a dashed version, or the change from a version", () => {
    expect(compareChoice(spec)).toBe("");
    const line = withCompareChoice(spec, "line:Board");
    expect(line.baseline).toBe("Board");
    expect(line.compare ?? null).toBeNull();
    expect(compareChoice(line)).toBe("line:Board");
    const change = withCompareChoice(line, "change:Board");
    expect(change.baseline).toBeUndefined();
    expect(change.compare).toEqual({ baseline: "Board", mode: "difference" });
    expect(compareChoice(change)).toBe("change:Board");
    const none = withCompareChoice(change, "");
    expect(none.baseline).toBeUndefined();
    expect(none.compare ?? null).toBeNull();
  });
});

describe("phone panels (covers GRA-FLT-005)", () => {
  it("the Chart panel says what is drawn in one line", () => {
    expect(chartSummary(spec)).toBe("Amount by FY, split by Group, stacked bars");
    expect(chartSummary({ ...spec, series: null, drill: { hierarchy: "Capital plan", path: [] }, type: "line" })).toBe("Amount by FY, split by Capital plan, lines");
  });
  it("the Filters panel names the filters that narrow and counts them", () => {
    const t = result("input:capex");
    const defs = defsOf(t);
    const projects = columnValues(t, "Project");
    const s = { ...spec, filters: { Version: ["Base"], Project: projects.slice(0, 3) } };
    expect(filtersSummary(defs, s, "FY2027 to FY2030")).toEqual({ count: 3, text: `Base · FY2027 to FY2030 · Capital plan: 3 of ${projects.length}` });
    expect(filtersSummary(defs, { ...spec, filters: {} }, null)).toEqual({ count: 0, text: "None: everything shown" });
  });
});
