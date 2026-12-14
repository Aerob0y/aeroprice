/**
 * How prices are set (docs/modules/ui/spec.md UI-FLOW-001 to 004): the chain as data, checked against the engine's
 * own dependencies on Southlake Regional.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { modelNodes } from "../src/calc/registry.js";
import { Engine } from "../src/engine/engine.js";
import { BOX_H, BOX_W, connected, FLOW_BOXES, FLOW_EDGES, FLOW_STAGES, flowLayout, flowMermaid, flowTab, neighbours } from "../src/app/flow.js";
import { exploreDatasets, parseStoryTab, TOPICS, upgradeTab } from "../src/app/story.js";
import { southlakeState } from "./southlake.js";

const state = southlakeState();
const nodes = modelNodes(state.datasets);
const ids = new Set(nodes.map((n) => n.id));
const reads = new Map(nodes.map((n) => [n.id, n.reads.nodes]));
const stageIndex = (id: string) => FLOW_STAGES.findIndex((s) => s.id === FLOW_BOXES.find((b) => b.id === id)!.stage);

/** Every node `id` reads, directly or through other nodes, itself included. */
function upstream(id: string, seen = new Set<string>()): Set<string> {
  if (seen.has(id)) return seen;
  seen.add(id);
  for (const r of reads.get(id) ?? []) upstream(r, seen);
  return seen;
}

describe("the chain as data", () => {
  it("names engine nodes and columns the engine builds, with arrows that follow the engine (covers UI-FLOW-001)", () => {
    expect(FLOW_STAGES.map((s) => s.id)).toEqual(["inputs", "base", "allocation", "blocks", "requirement", "prices", "results"]);
    expect(new Set(FLOW_BOXES.map((b) => b.id)).size).toBe(FLOW_BOXES.length);
    for (const b of FLOW_BOXES) {
      expect(FLOW_STAGES.some((s) => s.id === b.stage)).toBe(true);
      expect(b.nodes.length).toBeGreaterThan(0);
      for (const n of b.nodes) expect(ids.has(n), `${b.id}: ${n}`).toBe(true);
      // Inputs are what the airport types in; nothing else is.
      expect(!!b.input).toBe(b.stage === "inputs");
    }
    const engine = new Engine(nodes);
    expect(engine.run(state).errors).toEqual({});
    for (const b of FLOW_BOXES.filter((x) => x.column)) {
      expect(b.nodes).toHaveLength(1);
      expect(engine.result(b.nodes[0]!).columns.map((c) => c.name), b.id).toContain(b.column);
    }
    for (const e of FLOW_EDGES) {
      expect(stageIndex(e.from), `${e.from} -> ${e.to}`).toBeLessThan(stageIndex(e.to));
      const from = FLOW_BOXES.find((b) => b.id === e.from)!;
      const to = FLOW_BOXES.find((b) => b.id === e.to)!;
      const feeds = to.nodes.some((n) => from.nodes.some((f) => upstream(n).has(f)));
      expect(feeds, `${e.from} -> ${e.to}`).toBe(true);
    }
    // Every box but the inputs is fed, and every box but the last results feeds something: no loose ends.
    for (const b of FLOW_BOXES) {
      if (b.stage !== "inputs") expect(neighbours(b.id).from.length, b.id).toBeGreaterThan(0);
      if (b.stage !== "results") expect(neighbours(b.id).feeds.length, b.id).toBeGreaterThan(0);
    }
  });

  it("opens a story step or dataset that exists, reaching every story tab (covers UI-FLOW-002)", () => {
    const datasets = Object.values(exploreDatasets([...ids])).flat();
    for (const b of FLOW_BOXES) {
      const tab = flowTab(b.opens);
      if (tab.startsWith("ds:")) expect(datasets, b.id).toContain(tab.slice(3));
      else {
        const p = parseStoryTab(tab);
        expect(p, b.id).not.toBeNull();
        // The step is the one named, not clamped to the tab's last.
        expect(tab).toBe(`st:${p!.topic}:${p!.step}`);
      }
    }
    const reached = new Set(FLOW_BOXES.map((b) => parseStoryTab(flowTab(b.opens))?.topic).filter(Boolean));
    expect([...reached].sort()).toEqual(TOPICS.map((t) => t.id).filter((id) => !["projects", "pricingPeriods", "escalators", "revaluation", "depreciation", "disposals", "usefulLives", "remainingLives", "washups"].includes(id)).sort());
    expect(flowTab({ topic: "prices", step: 1 })).toBe("st:prices:1");
    expect(parseStoryTab("st:capexAllocation:2")).toEqual({ topic: "capexAllocation", step: 2 });
    expect(flowTab({ dataset: "confirmation" })).toBe("ds:confirmation");
  });
});

describe("the diagram", () => {
  it("lays out one column per stage, boxes apart, arrows that skip stages clear of other boxes, and lights up a box's chain, with no Old chain tab (covers UI-FLOW-003)", () => {
    const l = flowLayout();
    expect(l.stages.map((s) => s.x)).toEqual([...l.stages.map((s) => s.x)].sort((a, b) => a - b));
    for (const b of l.boxes) {
      expect(b.x).toBe(l.stages.find((s) => s.id === b.stage)!.x);
      expect(b.y).toBeGreaterThan(20);
      expect(b.row).toBeGreaterThanOrEqual(0);
      expect(b.y + BOX_H).toBeLessThan(l.height);
      expect(b.x + BOX_W).toBeLessThanOrEqual(l.width);
    }
    for (const a of l.boxes) for (const b of l.boxes) {
      if (a.id === b.id) continue;
      const apart = a.x + BOX_W <= b.x || b.x + BOX_W <= a.x || a.y + BOX_H <= b.y || b.y + BOX_H <= a.y;
      expect(apart, `${a.id} / ${b.id}`).toBe(true);
    }
    expect(l.edges).toHaveLength(FLOW_EDGES.length);
    for (const e of l.edges) {
      const a = l.boxes.find((b) => b.id === e.from)!;
      const y = a.y + BOX_H / 2;
      const run = /^M([\d.]+),[\d.]+ (?:H([\d.]+) )?C/.exec(e.path)!;
      expect(run, `${e.from} -> ${e.to}`).not.toBeNull();
      if (stageIndex(e.to) - stageIndex(e.from) <= 1) { expect(run[2]).toBeUndefined(); continue; }
      // An arrow that skips stages runs straight along its row, through no other box.
      const [x1, x2] = [Number(run[1]), Number(run[2])];
      for (const b of l.boxes) {
        const hits = b.x < x2 && b.x + BOX_W > x1 && b.y < y && b.y + BOX_H > y;
        expect(hits, `${e.from} -> ${e.to} crosses ${b.id}`).toBe(false);
      }
    }
    // Lighting up the asset base: what feeds it and everything it goes on to, but not traffic or volumes.
    const lit = connected("asset_base");
    for (const id of ["assets", "capex", "asset_base", "allocation", "bb_return", "requirement", "prices", "options"]) expect(lit.has(id), id).toBe(true);
    expect(lit.has("traffic")).toBe(false);
    expect(lit.has("volumes")).toBe(false);
    expect(neighbours("traffic").feeds.map((b) => b.id)).toEqual(["volumes"]);
    // The tab comes first while Overview is parked (UI-NAV-001), and Overview links to it.
    const app = readFileSync("src/app/App.tsx", "utf8");
    expect(app).not.toContain('tab="overview"');
    // How it works sits at the right of the bar, after the section tabs (UI-HEAD-001).
    expect(app.indexOf('onClick={() => open("flow")}>How it works</button>')).toBeGreaterThan(app.indexOf("</nav>}"));
    expect(app).toContain("overview|flow|keycharts");
    // The Old chain tab is gone; its address opens How it works.
    expect(app).not.toContain("Old chain");
    expect(upgradeTab("chain")).toBe("flow");
    expect(readFileSync("src/app/components/Story.tsx", "utf8")).toContain('props.go("flow")');
  });

  it("is written into the UI overview as a Mermaid flowchart from the same data (covers UI-FLOW-004)", () => {
    const m = flowMermaid();
    expect(m.split("\n")[0]).toBe("flowchart LR");
    expect(m.match(/subgraph /g)).toHaveLength(FLOW_STAGES.length);
    for (const e of FLOW_EDGES) expect(m).toContain(`${e.from} --> ${e.to}`);
    const doc = readFileSync("docs/modules/ui/overview.md", "utf8");
    expect(doc).toContain("```mermaid\n" + m + "\n```");
  });
});
