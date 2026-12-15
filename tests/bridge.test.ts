/** Price bridge (C05) and capex against passengers (C06) on mixed runs of Southlake Regional. */
import DecimalBase from "decimal.js";
import { describe, expect, it } from "vitest";
import { modelNodes } from "../src/calc/registry.js";
import { mixState } from "../src/calc/versions.js";
import type { ChartData } from "../src/contracts/chart.js";
import type { RunMix } from "../src/contracts/run.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { runMix } from "../src/engine/mix.js";
import { averagePriceMeasure, BRIDGE_FALL, BRIDGE_RISE, BRIDGE_TOTAL, CAPEX_EFFECT, capexPaxData, capexPaxRuns, PASSENGER_EFFECT, versionedDatasets } from "../src/graphing/bridge.js";
import { waterfallDecorate } from "../src/app/components/Views.js";
import { southlakeState } from "./southlake.js";

const state = southlakeState();
const normal = (() => {
  const e = new Engine(modelNodes(state.datasets));
  e.run(state);
  return (id: string) => e.result(id);
})();
const run = (mix: RunMix): Record<string, Table> => runMix(new Engine(modelNodes(state.datasets)), state, mix, mixState).results;
const Exact = DecimalBase.clone({ precision: 80 });
const valueAt = (d: ChartData, series: string, i: number) => d.series.find((s) => s.name === series)!.values[i];
const avg = (version: string, fy: string) => String(normal("average_price").rows.find((r) => r.Version === version && r.FY === fy)!["Average price"]);

describe("waterfall drawing", () => {
  it("draws totals from zero and each step floating from the level before it to the level after it (covers GRA-WATERFALL-001)", () => {
    const toy: ChartData = { categories: ["A", "s1", "s2", "B"], seriesColumn: "Step", versions: null, series: [
      { name: BRIDGE_TOTAL, values: ["10", null, null, "9"] },
      { name: BRIDGE_RISE, values: [null, "2", null, null] },
      { name: BRIDGE_FALL, values: [null, null, "-3", null] },
    ] };
    const decorate = waterfallDecorate(String, String);
    const option = decorate({ xAxis: {}, yAxis: {}, series: toy.series.map((s) => ({ name: s.name, type: "bar", data: [] })) }, toy) as { series: { name: string; data: (number | null)[] }[]; legend: { show: boolean } };
    const drawn = Object.fromEntries(option.series.map((s) => [s.name, s.data]));
    expect(drawn.base).toEqual([0, 10, 9, 0]);
    expect(drawn[BRIDGE_TOTAL]).toEqual([10, null, null, 9]);
    expect(drawn[BRIDGE_RISE]).toEqual([null, 2, null, null]);
    expect(drawn[BRIDGE_FALL]).toEqual([null, null, 3, null]);
    expect(option.legend.show).toBe(false);
  });
});

describe("capex against passengers (C06)", () => {
  it("prices the four capex x traffic runs and splits the change into a passenger and a capex effect (covers GRA-PRICE-006)", () => {
    const runs = capexPaxRuns("Board", "High pax");
    expect(runs.map((r) => r.mix)).toEqual([
      { base: "Board", from: {} },
      { base: "Board", from: { traffic: "High pax" } },
      { base: "Board", from: { capex: "High pax" } },
      { base: "Board", from: { capex: "High pax", traffic: "High pax" } },
    ]);
    const { lines, effects } = capexPaxData(runs, runs.map((r) => run(r.mix)));
    expect(lines.series.map((s) => s.name)).toEqual(["Board capex, Board traffic", "Board capex, High pax traffic", "High pax capex, Board traffic", "High pax capex, High pax traffic"]);
    const at = (d: ChartData, s: string, fy: string) => d.series.find((x) => x.name === s)!.values[d.categories.indexOf(fy)]!;
    for (const fy of lines.categories) {
      // This capex and traffic is the version itself.
      expect(at(lines, "Board capex, Board traffic", fy)).toBe(new Exact(avg("Board", fy)).toString());
      const own = new Exact(at(lines, "Board capex, Board traffic", fy));
      expect(at(effects, PASSENGER_EFFECT, fy)).toBe(own.minus(at(lines, "Board capex, High pax traffic", fy)).toString());
      expect(at(effects, CAPEX_EFFECT, fy)).toBe(own.minus(at(lines, "High pax capex, Board traffic", fy)).toString());
    }
    // Board has more capex than High pax (Base's plan): a positive capex effect; High pax has more passengers: Board's lower traffic raises its price.
    const fy = "FY2032";
    expect(new Exact(at(effects, CAPEX_EFFECT, fy)).gt(0)).toBe(true);
    expect(new Exact(at(effects, PASSENGER_EFFECT, fy)).gt(0)).toBe(true);
  }, 120_000);
});
