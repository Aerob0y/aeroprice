import { readFileSync } from "node:fs";
/** Nodes built on demand in the app (UI-DEMAND-001) and the slowest steps on the Audit tab (UI-AUDIT-001). */
import { describe, expect, it } from "vitest";
import { demandable, isOnDemand, slowestSteps } from "../src/app/demand.js";
import { exploreDatasets } from "../src/app/story.js";

describe("nodes built on demand in the app", () => {
  it("lists the asset roll-forward and assets allocated once the asset totals are in, each under its tab (covers UI-DEMAND-001)", () => {
    expect(isOnDemand("allocated:asset_roll")).toBe(true);
    expect(isOnDemand("asset_roll")).toBe(true);
    expect(isOnDemand("prices")).toBe(false);
    expect(isOnDemand(null)).toBe(false);
    expect(demandable({ allocation: 1 })).toEqual([]);
    expect(demandable({ allocation: 1, asset_totals: 1 }).sort()).toEqual(["allocated:asset_roll", "asset_roll"]);
    expect(demandable({ asset_totals: 1, asset_roll: 1 })).toEqual(["allocated:asset_roll"]);
    const lists = exploreDatasets(["allocation", "asset_totals", ...demandable({ allocation: 1, asset_totals: 1 })]);
    expect(lists.allocation).toEqual(["allocation"]);
    expect(lists.capexAllocation).toEqual(["allocated:asset_roll", "asset_totals"]);
    expect(lists.assets).toEqual(["asset_roll"]);
    // Asked for before the worker exists, the nodes are kept and sent once it starts.
    const host = readFileSync("src/app/useEngine.ts", "utf8");
    expect(host).toContain('if (asked.current.size) w.postMessage({ type: "demand", nodes: [...asked.current] }');
    expect(host.indexOf("for (const n of fresh) asked.current.add(n);")).toBeLessThan(host.indexOf("if (!fresh.length || !worker.current) return;"));
  });
});

describe("slowest steps", () => {
  it("lists the ten slowest steps, slowest first, with the rows of each result (covers UI-AUDIT-001)", () => {
    const timings = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`n${i}`, i * 10]));
    const steps = slowestSteps(timings, { n11: { rows: [1, 2, 3] } });
    expect(steps).toHaveLength(10);
    expect(steps[0]).toEqual({ node: "n11", ms: 110, rows: 3 });
    expect(steps[1]).toEqual({ node: "n10", ms: 100, rows: null });
    expect(steps.at(-1)!.node).toBe("n2");
  });
});
