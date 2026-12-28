/** The bridge between two pricings (GRA-PBRIDGE-001 to 005, UI-PBRIDGE-001), on Ridgeway Alpine. */
import Base from "decimal.js";

const DecimalBase = Base.clone({ precision: 80 });
import { describe, expect, it } from "vitest";
import { modelNodes } from "../src/calc/registry.js";
import { applyPricings } from "../src/calc/pricings.js";
import { applyProjects, withProjectTables } from "../src/calc/projects.js";
import { mixState, withVersionPeriods } from "../src/calc/versions.js";
import { versionedDatasets } from "../src/graphing/bridge.js";
import { Engine } from "../src/engine/engine.js";
import { runMix } from "../src/engine/mix.js";
import type { ModelState } from "../src/contracts/state.js";
import type { Table } from "../src/contracts/table.js";
import { BRIDGE_ORDER, bridgeChart, bridgeMixes, bridgeRows, bridgeSteps, bridgeValue, moveStep, orderFrom, orderText, periodYears, pricingBridge, type BridgeMeasure } from "../src/graphing/pricingBridge.js";
import { PLACES } from "../src/app/next.js";
import { topic } from "../src/app/story.js";
import { PAGES } from "../src/app/chartPage.js";
import { airportState } from "./airports.js";

const model: ModelState = withVersionPeriods(withProjectTables(applyProjects(applyPricings(airportState("ridgeway")))));
const engine = new Engine(modelNodes(model.datasets));
engine.run(model);
const main: Record<string, Table> = Object.fromEntries(engine.order.map((id) => [id, engine.result(id)]));
const FROM = "Minimal capex";
const TO = "Major redevelopment";
const versioned = versionedDatasets(model.datasets);

/** The bridge's values at each stage for an order: both pricings' own results and one mixed run per step. */
function stagesFor(order: readonly string[], m: BridgeMeasure) {
  const steps = bridgeSteps(versioned, order);
  const runs = bridgeMixes(FROM, TO, steps).map((mix) => runMix(new Engine(modelNodes(model.datasets)), model, mix, mixState));
  for (const r of runs) expect(r.errors).toEqual({});
  return { steps, stages: [bridgeValue(main, m, FROM)!, ...runs.map((r) => bridgeValue(r.results, m, null)!), bridgeValue(main, m, TO)!] };
}

describe("bridge between two pricings", () => {
  it("groups the versioned inputs into steps, in the order asked, pricing periods and price path last (covers GRA-PBRIDGE-001)", () => {
    const steps = bridgeSteps(versioned);
    expect(steps.map((s) => s.id)).toEqual(["traffic", "opex", "capex", "allocation", "parameters", "other", "settings"]);
    expect(steps.find((s) => s.id === "capex")!.datasets).toEqual(["capex", "disposals"]);
    const moved = bridgeSteps(versioned, ["capex", "traffic"]);
    expect(moved.map((s) => s.id)).toEqual(["capex", "traffic", "opex", "allocation", "parameters", "other", "settings"]);
    expect(moveStep(moved, "traffic", -1)).toEqual(["traffic", "capex", "opex", "allocation", "parameters", "other"]);
    expect(moveStep(moved, "capex", -1)).toEqual(["capex", "traffic", "opex", "allocation", "parameters", "other"]);
    expect(orderFrom(orderText(moved))).toEqual(["capex", "traffic", "opex", "allocation", "parameters", "other"]);
    expect(orderFrom("")).toEqual([...BRIDGE_ORDER]);
  });

  it("asks for one mixed run per input step, each taking that step's inputs and every earlier one's from the chosen pricing (covers GRA-PBRIDGE-002)", () => {
    const mixes = bridgeMixes(FROM, TO, bridgeSteps(versioned));
    expect(mixes).toHaveLength(6);
    expect(mixes[0]!.from).toEqual({ traffic: TO });
    expect(mixes[2]!.from).toEqual({ traffic: TO, opex: TO, capex: TO, disposals: TO });
    expect(Object.keys(mixes[5]!.from!).sort()).toEqual(versioned.filter((d) => d !== "pricings").sort());
    for (const m of mixes) expect(m.base).toBe(FROM);
  });

  it("adds up exactly to the difference between the pricings in two different orders, steps moving with the order (covers GRA-PBRIDGE-003)", () => {
    const pse5 = periodYears(main.prices, TO).find((p) => p.period === "PSE5")!;
    const m: BridgeMeasure = { kind: "revenue", years: pse5.years };
    const a = stagesFor(BRIDGE_ORDER, m);
    const b = stagesFor(["capex", "opex", "traffic", "allocation", "parameters", "other"], m);
    const ba = pricingBridge(FROM, TO, a.steps, a.stages);
    const bb = pricingBridge(FROM, TO, b.steps, b.stages);
    const sum = (x: typeof ba) => x.steps.reduce((t, s) => t.plus(s.change), new DecimalBase(0));
    for (const x of [ba, bb]) expect(sum(x).toString()).toBe(new DecimalBase(x.end).minus(x.start).toString());
    expect(ba.start).toBe(bb.start);
    expect(ba.end).toBe(bb.end);
    // Major redevelopment's capex raises revenue; the opex step is not the same size in both orders.
    expect(Number(ba.steps.find((s) => s.id === "capex")!.change)).toBeGreaterThan(1000);
    expect(ba.steps.find((s) => s.id === "opex")!.change).not.toBe(bb.steps.find((s) => s.id === "opex")!.change);
    // The average price for one year adds up too.
    const avg = stagesFor(BRIDGE_ORDER, { kind: "average", fy: pse5.years[0]! });
    const bAvg = pricingBridge(FROM, TO, avg.steps, avg.stages);
    expect(sum(bAvg).toString()).toBe(new DecimalBase(bAvg.end).minus(bAvg.start).toString());
    expect(() => pricingBridge(FROM, TO, a.steps, a.stages.slice(1))).toThrow(/needs 8 values/);
  });

  it("draws a waterfall of the totals and the steps that change something, and a table of every step (covers GRA-PBRIDGE-004, GRA-PBRIDGE-005)", () => {
    const steps = bridgeSteps(["capex", "traffic"]);
    const b = pricingBridge("A", "B", steps, ["100", "100", "130", "125"]);
    expect(b.steps.map((s) => s.change)).toEqual(["0", "30", "-5"]);
    const d = bridgeChart(b, "$000");
    expect(d.categories).toEqual(["A", "Capex and assets", "Pricing periods and price path", "B"]);
    expect(d.series.map((s) => s.values)).toEqual([["100", null, null, "125"], [null, "30", null, null], [null, null, "-5", null]]);
    expect(bridgeRows(b)).toEqual([
      { name: "A", change: null, level: "100" },
      { name: "Traffic", change: "0", level: "100" },
      { name: "Capex and assets", change: "30", level: "130" },
      { name: "Pricing periods and price path", change: "-5", level: "125" },
      { name: "B", change: "25", level: "125" },
    ]);
  });

  it("is a step of its own Compare page, What changed (covers UI-PBRIDGE-001)", () => {
    expect(PLACES.find((p) => p.id === "compare")!.items).toContainEqual({ kind: "topic", id: "changes", name: "What changed" });
    expect(topic("changes").steps.map((s) => s.chart)).toEqual([{ kind: "view", name: "whyMoved" }, { kind: "view", name: "pricingBridge" }]);
    expect(PAGES.changes).toBeDefined();
  });
});
