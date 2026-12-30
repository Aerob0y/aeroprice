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
import { millions, signedMillions, waterfallDecorate } from "../src/app/components/Views.js";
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

describe("a waterfall with no room for its amounts side by side (covers GRA-WATERFALL-002)", () => {
  // As on Michael's phone: two large totals and seven small steps.
  const steps = ["1600", "200", "-200", "66", "48", "77", "100"];
  const n = steps.length;
  const names = ["Last plan", "Utilities", "Security", "Staff", "Insurance", "Cleaning", "Administration & Other", "Rates", "New plan"];
  const pad = (f: (s: string) => boolean) => [null, ...steps.map((s) => (f(s) ? s : null)), null];
  const data: ChartData = { categories: names, seriesColumn: "Step", versions: null, series: [
    { name: BRIDGE_TOTAL, values: ["103900", ...steps.map(() => null), "105791"] },
    { name: BRIDGE_RISE, values: pad((s) => !s.startsWith("-")) },
    { name: BRIDGE_FALL, values: pad((s) => s.startsWith("-")) },
  ] };
  type Drawn = { xAxis: { type: string; axisLabel: { show?: boolean } }; yAxis: { type: string; data: string[]; inverse?: boolean; axisLabel: { interval: number } }; grid: { right: number }; series: { name: string; data: (number | null)[]; label?: { position: string; formatter: (p: { dataIndex: number }) => string } }[] };
  const draw = (height: number, width: number) => waterfallDecorate(millions, signedMillions)(
    { xAxis: { type: "category", data: names }, yAxis: { type: "value" }, grid: {}, series: data.series.map((s) => ({ name: s.name, type: "bar", data: [] })) }, data, height, width) as unknown as Drawn;

  it("is drawn across on a phone, every step named with its amount past its bar, and upright where there is room", () => {
    const o = draw(320, 380);
    expect(o.yAxis).toMatchObject({ type: "category", data: names, inverse: true, axisLabel: { interval: 0 } });
    expect(o.xAxis.type).toBe("value");
    const rise = o.series.find((s) => s.name === BRIDGE_RISE)!;
    expect(rise.label!.position).toBe("right");
    expect(rise.label!.formatter({ dataIndex: 1 })).toBe("+$1.6m");
    expect(rise.label!.formatter({ dataIndex: 3 })).toBe("");
    expect(o.grid.right).toBeGreaterThan(50);
    // Few steps whose amounts fit, but not a name's longest word, are drawn across too, so no word is broken.
    const few: ChartData = { ...data, categories: ["Opening FY26", "Additions", "Revaluation", "Depreciation", "Disposals", "Closing FY28"], series: [{ name: BRIDGE_TOTAL, values: ["1", null, null, null, null, "5"] }, { name: BRIDGE_RISE, values: [null, "1", "1", "1", "1", null] }] };
    const drawnFew = waterfallDecorate(String, String)({ xAxis: { type: "category" }, yAxis: { type: "value" }, series: [] }, few, 320, 380) as unknown as Drawn;
    expect(drawnFew.yAxis.type).toBe("category");
    const wide = draw(400, 1100);
    expect(wide.xAxis.type).toBe("category");
    expect(wide.series.find((s) => s.name === BRIDGE_RISE)!.label!.position).toBe("top");
  });

  it("adds the smallest steps together where the rows do not fit, still ending on the last total", () => {
    const o = draw(200, 380);
    expect(o.yAxis.data.length).toBeLessThan(n + 2);
    expect(o.yAxis.data[0]).toBe("Last plan");
    expect(o.yAxis.data.at(-1)).toBe("New plan");
    expect(o.yAxis.data.at(-2)).toMatch(/^Other \(\d+\)$/);
    expect(o.yAxis.data).toContain("Utilities");
    const of = (name: string) => o.series.find((s) => s.name === name)!.data.reduce<number>((t, v) => t + (v ?? 0), 0);
    expect(103900 + of(BRIDGE_RISE) - of(BRIDGE_FALL)).toBeCloseTo(105791, 6);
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
