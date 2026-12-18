/** Ready charts for results already calculated (GRA-READY-001, 002, GRA-POOLSHARE-001), checked on Ridgeway. */
import { describe, expect, it } from "vitest";
import { applyPricings } from "../src/calc/pricings.js";
import { applyProjects, withProjectTables } from "../src/calc/projects.js";
import { modelNodes } from "../src/calc/registry.js";
import { withVersionPeriods } from "../src/calc/versions.js";
import type { ChartSpec } from "../src/contracts/chart.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { aggregate } from "../src/graphing/aggregate.js";
import { pricedEndPoints, pricedSharePoolYearSpec } from "../src/graphing/views.js";
import { pageCharts, type SpecChart } from "../src/app/chartPage.js";
import { airportState } from "./airports.js";

const model = withVersionPeriods(withProjectTables(applyProjects(applyPricings(airportState("ridgeway")))));
const engine = new Engine(modelNodes(model.datasets));
engine.run(model);
for (const n of ["asset_roll"]) if (engine.onDemand.includes(n) && !engine.has(n)) engine.demand(n);
const results: Record<string, Table> = Object.fromEntries(engine.order.filter((id) => engine.has(id)).map((id) => [id, engine.result(id)]));
const V = "Major redevelopment";
const num = (v: unknown) => (v === null || v === undefined || v === "" ? 0 : Number(String(v)));

/** A page's extra chart as the spec it starts with, for one version. */
function specOf(topic: Parameters<typeof pageCharts>[0], id: string): ChartSpec {
  const c = pageCharts(topic, results).find((x) => x.id === id) as SpecChart;
  expect(c, id).toBeDefined();
  if (c.start.kind !== "fixed") throw new Error("not fixed");
  return { title: c.name, node: c.node, measure: c.start.measure, x: c.start.x ?? "FY", series: c.start.series, type: c.start.type, filters: { ...(c.start.filters ?? {}), Version: [V] } } as unknown as ChartSpec;
}
const total = (t: Table, col: string, keep: (r: Table["rows"][number]) => boolean) => t.rows.filter(keep).reduce((s, r) => s + num(r[col]), 0);

describe("ready charts for results already calculated", () => {
  it("draws the asset base as existing assets and the capital plan, adding to the roll-forward (covers GRA-READY-001)", () => {
    const d = aggregate(results.asset_roll!, specOf("assets", "roll:source"));
    expect(d.series.map((s) => s.name).sort()).toEqual(["Capital plan", "Existing"]);
    for (const fy of ["FY2026", "FY2032", "FY2040"]) {
      const i = d.categories.indexOf(fy);
      const drawn = d.series.reduce((s, x) => s + num(x.values[i]), 0);
      expect(drawn).toBeCloseTo(total(results.asset_roll!, "Closing", (r) => r.Version === V && r.FY === fy), 3);
    }
  });

  it("draws commissioned capex by pool, adding to the capital plan's additions (covers GRA-READY-002)", () => {
    const d = aggregate(results.asset_roll!, specOf("capex", "capex:commissioned:pool"));
    const drawn = d.series.reduce((s, x) => s + x.values.reduce((t, v) => t + num(v), 0), 0);
    const capex = total(results["input:capex"]!, "Amount", (r) => r.Version === V);
    expect(drawn).toBeGreaterThan(0);
    // Every capital-plan line commissioned in the model years, so the bars add to the capital plan.
    expect(drawn).toBeCloseTo(total(results.asset_roll!, "Additions", (r) => r.Version === V && r.Source === "Capital plan"), 3);
    expect(Math.abs(drawn - capex) / capex).toBeLessThan(0.05);
    expect(new Set(d.series.map((s) => s.name)).size).toBeGreaterThan(1);
  });

  it("draws each pool's aeronautical share in one year, on both allocation pages (covers GRA-POOLSHARE-001)", () => {
    const priced = pricedEndPoints(results.prices);
    const d = aggregate(results.allocation!, pricedSharePoolYearSpec(V, "FY2030", priced));
    expect(d.categories.length).toBeGreaterThan(1);
    for (const [i, pool] of d.categories.entries()) {
      const want = total(results.allocation!, "Share", (r) => r.Version === V && r.FY === "FY2030" && r.Pool === pool && priced.includes(String(r["End point"])));
      expect(num(d.series[0]!.values[i])).toBeCloseTo(want, 9);
      expect(num(d.series[0]!.values[i])).toBeLessThanOrEqual(1 + 1e-9);
    }
    for (const t of ["allocation", "capexAllocation"] as const) expect(pageCharts(t, results).some((c) => c.id === "view:poolShareYear")).toBe(true);
  });
});
