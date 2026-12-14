/**
 * Column roles: the Version role and hierarchies edited as a Parent per dimension (issue #117).
 */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DatasetMarking } from "../src/contracts/marking.js";
import { applyMarking, versionColumnName } from "../src/inputs/marking.js";
import { dropNonDimensions, hierarchiesFromParents, hierarchyDimensions, parentChoices, parentsFromHierarchies, setParent } from "../src/inputs/hierarchy.js";
import { suggestMarking } from "../src/inputs/suggest.js";
import { MarkingEditor } from "../src/app/components/DataTab.js";

const raw = [
  ["Forecast", "Date", "Division", "Department", "Amount"],
  ["Base", "2027-07-01", "Ops", "Fire", "1.5"],
  ["High", "2027-07-01", "Ops", "Fire", "2"],
];

describe("version role (covers INP-VER-001)", () => {
  it("turns the version column into the table's Version dimension, whatever its name", () => {
    const m: DatasetMarking = {
      dataset: "opex",
      columns: [
        { name: "Forecast", role: "version", type: "string" },
        { name: "Date", role: "date", type: "date" },
        { name: "Division", role: "dimension", type: "string" },
        { name: "Department", role: "dimension", type: "string" },
        { name: "Amount", role: "fact", type: "decimal" },
      ],
      hierarchies: [],
    };
    const { table, issues } = applyMarking(raw, m);
    expect(issues.filter((i) => i.level === "error")).toEqual([]);
    expect(table!.columns[0]).toEqual({ name: "Version", role: "dimension", type: "string" });
    expect(table!.rows.map((r) => r.Version)).toEqual(["Base", "High"]);
    expect(versionColumnName(m)).toBe("Forecast");
  });
  it("refuses two version columns, or a version column beside a column named Version", () => {
    const two: DatasetMarking = { dataset: "x", columns: [{ name: "Forecast", role: "version", type: "string" }, { name: "Division", role: "version", type: "string" }], hierarchies: [] };
    expect(applyMarking(raw, two).table).toBeNull();
    const clash = [["Forecast", "Version"], ["a", "b"]];
    const m: DatasetMarking = { dataset: "x", columns: [{ name: "Forecast", role: "version", type: "string" }, { name: "Version", role: "dimension", type: "string" }], hierarchies: [] };
    expect(applyMarking(clash, m).issues.some((i) => /another column is named "Version"/.test(i.message))).toBe(true);
  });
  it("falls back to a column named Version in older markings", () => {
    expect(versionColumnName({ dataset: "x", columns: [{ name: "Version", role: "dimension", type: "string" }], hierarchies: [] })).toBe("Version");
    expect(versionColumnName({ dataset: "x", columns: [{ name: "Version", role: "ignore", type: "string" }], hierarchies: [] })).toBeUndefined();
  });
  it("is suggested for a column named Version (covers INP-SUG-001)", () => {
    expect(suggestMarking([["version", "A"], ["Base", "x"]], "t").columns[0]!.role).toBe("version");
  });
});

const demo = JSON.parse(readFileSync("data/ridgeway/marking.json", "utf8")) as Record<string, DatasetMarking>;

describe("parents make the hierarchies (covers INP-PARENT-001, INP-PARENT-002)", () => {
  it("reads parents from hierarchies and rebuilds the demonstration airports' hierarchies the same", () => {
    for (const a of ["ridgeway", "portcalder", "southlake"]) {
      const all = JSON.parse(readFileSync(`data/${a}/marking.json`, "utf8")) as Record<string, DatasetMarking>;
      for (const m of Object.values(all)) {
        const hs = m.hierarchies ?? [];
        const { parent, conflicts } = parentsFromHierarchies(hs);
        expect(conflicts).toEqual([]);
        expect(hierarchiesFromParents(hierarchyDimensions({ ...m, hierarchies: hs }), parent, hs)).toEqual(hs);
      }
    }
    expect(parentsFromHierarchies(demo.opex!.hierarchies).parent).toEqual({ Department: "Division", "Cost centre": "Department" });
  });
  it("lists a column in two hierarchies as a conflict and keeps both", () => {
    const hs = [{ name: "A", levels: ["Market", "Aircraft"] }, { name: "B", levels: ["Airline", "Aircraft"] }];
    const p = parentsFromHierarchies(hs);
    expect(p.conflicts).toEqual(["Aircraft"]);
    expect(p.parent.Aircraft).toBe("Market");
  });
  it("adds, moves and clears a parent, naming new hierarchies after their top column", () => {
    const traffic = demo.traffic!;
    const one = setParent(traffic, "Weight band", "Aircraft");
    expect(one.hierarchies).toEqual([{ name: "Charge unit", levels: ["Market", "Aircraft", "Weight band"] }]);
    const two = setParent(one, "Time band", "Airline");
    expect(two.hierarchies.map((h) => `${h.name}: ${h.levels.join(">")}`)).toEqual(["Airline: Airline>Time band", "Charge unit: Market>Aircraft>Weight band"]);
    const branched = setParent(traffic, "Weight band", "Market");
    expect(branched.hierarchies.map((h) => h.name)).toEqual(["Charge unit", "Market › Weight band"]);
    expect(setParent(traffic, "Aircraft", null).hierarchies).toEqual([]);
  });
});

describe("no loops (covers INP-PARENT-003)", () => {
  it("does not offer or accept a parent below the column", () => {
    const opex = demo.opex!;
    const { parent } = parentsFromHierarchies(opex.hierarchies);
    const dims = hierarchyDimensions(opex);
    expect(parentChoices(dims, parent, "Division")).toEqual([]);
    expect(parentChoices(dims, parent, "Cost centre")).toEqual(["Division", "Department"]);
    expect(setParent(opex, "Division", "Cost centre")).toBe(opex);
    expect(setParent(opex, "Division", "Division")).toBe(opex);
  });
  it("drops a column that stops being a dimension", () => {
    const opex = demo.opex!;
    const m = { ...opex, columns: opex.columns.map((c) => (c.name === "Department" ? { ...c, role: "attribute" as const } : c)) };
    expect(dropNonDimensions(m).hierarchies).toEqual([]);
  });
});

describe("Data tab columns (covers UI-DATA-001)", () => {
  it("offers the Version role and a Parent drop-down on dimensions, with no Hierarchies box", () => {
    const opexRaw = [demo.opex!.columns.map((c) => c.name), demo.opex!.columns.map(() => "x")];
    const html = renderToStaticMarkup(createElement(MarkingEditor, { raw: opexRaw, marking: demo.opex!, onChange: () => {} }));
    expect(html).toContain('<option value="version">Version</option>');
    expect(html).toContain('aria-label="Parent of Department"');
    expect(html).not.toContain('aria-label="Parent of Version"');
    expect(html).not.toContain("Hierarchies");
    const conflict = { ...demo.traffic!, hierarchies: [{ name: "A", levels: ["Market", "Aircraft"] }, { name: "B", levels: ["Airline", "Aircraft"] }] };
    const trafficRaw = [conflict.columns.map((c) => c.name), conflict.columns.map(() => "x")];
    expect(renderToStaticMarkup(createElement(MarkingEditor, { raw: trafficRaw, marking: conflict, onChange: () => {} }))).toContain("sits in more than one hierarchy");
  });
});
