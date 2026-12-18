/** Aero-share capex (#165): the priced share scope and capex totals by pricing period. */
import { readFileSync } from "node:fs";
import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { modelNodes } from "../src/calc/registry.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { ALL_CAPEX, capexPeriodTotals, PRICED_CAPEX, scopedCapex } from "../src/graphing/capexScope.js";
import { capexProjectsData, capexTimingTable, pricedEndPoints, pricingPeriodYears } from "../src/graphing/views.js";
import { airportState } from "./airports.js";

const state = airportState("ridgeway");
const engine = new Engine(modelNodes(state.datasets));
engine.run(state);
const r = (n: string): Table => engine.result(n);
const sum = (rows: Table["rows"]) => rows.reduce((t, x) => t.plus(String(x.Amount ?? 0)), new Decimal(0));

describe("aero-share capex", () => {
  it("the priced share is the allocated capex whose end point a charge recovers, and What's being built draws it exactly (covers GRA-CAPEX-008)", () => {
    const input = r("input:capex"), allocated = r("allocated:capex"), priced = pricedEndPoints(r("prices"));
    expect(scopedCapex(input, allocated, priced, ALL_CAPEX)).toBe(input);
    expect(scopedCapex(input, undefined, priced, PRICED_CAPEX)).toBe(input);
    const share = scopedCapex(input, allocated, priced, PRICED_CAPEX)!;
    expect(share.rows.length).toBeGreaterThan(0);
    expect(share.rows.every((x) => priced.includes(String(x["End point"])))).toBe(true);
    expect(sum(share.rows).lt(sum(allocated.rows))).toBe(true);
    const version = String(input.rows[0]!.Version);
    const timed = capexTimingTable(share, "commissioning", 6);
    const { data } = capexProjectsData(timed, version);
    data.categories.forEach((fy, i) => {
      const drawn = data.series.reduce((t, s) => t.plus(s.values[i] ?? "0"), new Decimal(0));
      expect(drawn.eq(sum(timed.rows.filter((x) => x.Version === version && x.FY === fy)))).toBe(true);
    });
    const src = readFileSync("src/app/components/Views.tsx", "utf8");
    expect(src.match(/options=\{allocated \? \["All", PRICED_CAPEX\]/)).not.toBeNull();
    expect(src.match(/\[ALL_CAPEX, PRICED_CAPEX\]/g)!.length).toBe(2);
  });

  it("totals capex by pricing period for the version, the baseline and their difference (covers GRA-CAPEX-009)", () => {
    const allocated = r("allocated:capex"), priced = pricedEndPoints(r("prices"));
    const versions = [...new Set(allocated.rows.map((x) => String(x.Version)))];
    const [version, baseline] = [versions[0]!, versions[1]!];
    const table = capexTimingTable(scopedCapex(r("input:capex"), allocated, priced, PRICED_CAPEX)!, "commissioning", 6);
    const periods = pricingPeriodYears(r("average_price"), version);
    expect(periods.length).toBeGreaterThan(1);
    const t = capexPeriodTotals(table, periods, version, baseline);
    expect(t.periods.map((p) => p.period)).toEqual(periods.map((p) => p.period));
    expect(t.lines.map((l) => l.name)).toEqual([version, baseline, `${version} less ${baseline}`]);
    periods.forEach((p, i) => {
      for (const [k, v] of [[0, version], [1, baseline]] as const) {
        expect(t.lines[k]!.values[i]).toBe(sum(table.rows.filter((x) => x.Version === v && p.fys.includes(String(x.FY)))).toString());
      }
      expect(new Decimal(t.lines[2]!.values[i]!).eq(new Decimal(t.lines[0]!.values[i]!).minus(t.lines[1]!.values[i]!))).toBe(true);
    });
    for (const l of t.lines) expect(new Decimal(l.total).eq(l.values.reduce((s, v) => s.plus(v), new Decimal(0)))).toBe(true);
    expect(capexPeriodTotals(table, periods, version, null).lines).toHaveLength(1);
    expect(readFileSync("src/app/components/Views.tsx", "utf8")).toContain("extra={totals && <PeriodTotals");
  });
});
