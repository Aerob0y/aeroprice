/** Change tables between two pricings (GRA-CHANGE-001 to 003, UI-CHANGE-001). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyPricings } from "../src/calc/pricings.js";
import { applyProjects, withProjectTables } from "../src/calc/projects.js";
import { withVersionPeriods } from "../src/calc/versions.js";
import { modelNodes } from "../src/calc/registry.js";
import { Engine } from "../src/engine/engine.js";
import type { Table } from "../src/contracts/table.js";
import { beforeAfterLines, changeTable } from "../src/graphing/changeTables.js";
import { categoryBridgeData } from "../src/graphing/views.js";
import { topic } from "../src/app/story.js";
import { airportState } from "./airports.js";
import { southlakeState } from "./southlake.js";

const t = (rows: [string, string, string, number][]): Table => ({
  name: "capex",
  columns: [
    { name: "Version", role: "dimension", type: "string" },
    { name: "FY", role: "dimension", type: "string" },
    { name: "Project", role: "dimension", type: "string" },
    { name: "Amount", role: "fact", type: "decimal" },
  ],
  rows: rows.map(([Version, FY, Project, Amount]) => ({ Version, FY, Project, Amount })),
});

describe("change tables", () => {
  it("marks each row added, removed, moved, changed or same, and adds the total exactly (covers GRA-CHANGE-001)", () => {
    const table = t([
      ["A", "FY2026", "Runway", 10], ["B", "FY2027", "Runway", 10],
      ["A", "FY2026", "Terminal", 5], ["B", "FY2026", "Terminal", 8],
      ["B", "FY2027", "Apron", 4],
      ["A", "FY2027", "Lighting", 3],
      ["A", "FY2026", "Fence", 1], ["B", "FY2026", "Fence", 1],
    ]);
    const c = changeTable(table, { measure: "Amount", by: "Project", baseline: "A", version: "B" });
    expect(c.columns).toEqual(["FY2026", "FY2027"]);
    expect(c.rows.map((r) => [r.key, r.status])).toEqual([["Apron", "Added"], ["Lighting", "Removed"], ["Runway", "Moved"], ["Terminal", "Changed"], ["Fence", "Same"]]);
    expect(c.rows.find((r) => r.key === "Runway")!.change).toEqual(["-10", "10"]);
    expect(c.total!.totalBefore).toBe("19");
    expect(c.total!.totalAfter).toBe("23");
    expect(c.total!.totalChange).toBe("4");
    // Shares are not added: no totals, a row changed or the same.
    const s = changeTable(table, { measure: "Amount", by: "Project", baseline: "A", version: "B", additive: false });
    expect(s.total).toBeNull();
    expect(s.rows.find((r) => r.key === "Apron")!.status).toBe("Changed");
  });

  it("leaves each row's status to its column, with no sentence counting them (covers GRA-CHANGE-002)", () => {
    const same = changeTable(t([["A", "FY2026", "Fence", 1], ["B", "FY2026", "Fence", 1]]), { measure: "Amount", by: "Project", baseline: "A", version: "B" });
    expect(same.rows.map((r) => r.status)).toEqual(["Same"]);
    expect(readFileSync("src/app/components/ChangeTables.tsx", "utf8")).not.toContain("changeSummary");
  });

  it("shows each row as the compared pricing, the chosen one and the difference, with the total last (covers GRA-CHANGE-003)", () => {
    const c = changeTable(t([["A", "FY2026", "Runway", 10], ["B", "FY2026", "Runway", 12]]), { measure: "Amount", by: "Project", baseline: "A", version: "B" });
    expect(beforeAfterLines(c).map((l) => [l.key, l.line, l.values[0], l.total])).toEqual([
      ["Runway", "A", "10", "10"], ["Runway", "B", "12", "12"], ["Runway", "Difference", "2", "2"],
      ["Total", "A", "10", "10"], ["Total", "B", "12", "12"], ["Total", "Difference", "2", "2"],
    ]);
  });

  it("on Southlake, each table's total matches the version waterfall over the same years (covers GRA-CHANGE-001)", () => {
    const ds = southlakeState().datasets;
    for (const [name, by, measure] of [["capex", "Project", "Amount"], ["opex", "Division", "Amount"], ["traffic", "Market", "Passengers"]] as const) {
      const table = ds[name]!;
      const c = changeTable(table, { measure, by, baseline: "Board", version: "High pax" });
      const w = categoryBridgeData(table, measure, by, "Board", "High pax");
      const totals = w.series[0]!.values;
      expect(Number(c.total!.totalBefore)).toBeCloseTo(Number(totals[0]), 6);
      expect(Number(c.total!.totalAfter)).toBeCloseTo(Number(totals.at(-1)), 6);
    }
  });

  it("on Ridgeway, the capex table of Major redevelopment against Minimal capex adds to the capex waterfall's totals, and each input page has a Change table step (covers UI-CHANGE-001)", () => {
    const model = withVersionPeriods(withProjectTables(applyProjects(applyPricings(airportState("ridgeway")))));
    const e = new Engine(modelNodes(model.datasets));
    e.run(model);
    const capex = e.result("input:capex")!;
    const c = changeTable(capex, { measure: "Amount", by: "Project", baseline: "Minimal capex", version: "Major redevelopment" });
    const w = categoryBridgeData(capex, "Amount", "Project", "Minimal capex", "Major redevelopment");
    expect(c.total!.totalBefore).toBe(String(w.series[0]!.values[0]));
    expect(c.total!.totalAfter).toBe(String(w.series[0]!.values.at(-1)));
    expect(c.rows.some((r) => r.status === "Added")).toBe(true);
    for (const [id, name] of [["traffic", "changeTraffic"], ["opex", "changeOpex"], ["capex", "changeCapex"], ["allocation", "changeAllocation"]] as const) {
      expect(topic(id).steps.map((s) => s.chart)).toContainEqual({ kind: "view", name });
    }
  });
});
