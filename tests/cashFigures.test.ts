/** Revenue billed and cash figures for the airport's own funding model (#62), on Southlake and both demonstration airports. */
import { describe, expect, it } from "vitest";
import { Decimal } from "../src/calc/decimal.js";
import { modelNodes } from "../src/calc/registry.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { aggregate } from "../src/graphing/aggregate.js";
import { CASH_NET, cashFiguresCsv, cashFiguresData, revenueBilledSpec } from "../src/graphing/views.js";
import { topic } from "../src/app/story.js";
import { airportState } from "./airports.js";
import { southlakeState } from "./southlake.js";

const run = (state: ReturnType<typeof southlakeState>) => {
  const e = new Engine(modelNodes(state.datasets));
  const report = e.run(state);
  if (Object.keys(report.errors).length) throw new Error(JSON.stringify(report.errors));
  return (n: string): Table => e.result(n);
};
const models = { southlake: run(southlakeState()), ridgeway: run(airportState("ridgeway")), portcalder: run(airportState("portcalder")) };
const d = (v: unknown) => new Decimal(v === null || v === undefined ? "0" : String(v));
const sumOf = (rows: Table["rows"], col: string) => rows.reduce((t, r) => t.plus(d(r[col])), new Decimal(0));

describe("cash_figures", () => {
  for (const [name, result] of Object.entries(models)) {
    it(`${name}: revenue billed, priced opex, capex and tax per version and year, and cash before financing (covers CALC-CASH-001)`, () => {
      const cash = result("cash_figures");
      const prices = result("prices").rows;
      const blocks = result("building_blocks").rows;
      const capex = result("allocated:capex").rows;
      expect(cash.columns.map((c) => c.name)).toEqual(["Version", "FY", "Revenue billed", "Other revenue", "Opex", "Capex", "Tax", "Cash before financing"]);
      expect(cash.columns.some((c) => /debt|interest|gearing/i.test(c.name))).toBe(false);
      const keys = new Set(prices.map((r) => `${r.Version}|${r.FY}`));
      expect(cash.rows.map((r) => `${r.Version}|${r.FY}`).sort()).toEqual([...keys].sort());
      for (const r of cash.rows) {
        const priced = new Set(prices.filter((p) => p.Version === r.Version).map((p) => String(p.Recovers)));
        const at = <T extends Table["rows"][number]>(rows: T[]) => rows.filter((x) => x.Version === r.Version && x.FY === r.FY);
        const bb = at(blocks).filter((x) => priced.has(String(x["End point"])));
        expect(d(r["Revenue billed"]).eq(sumOf(at(prices), "Revenue"))).toBe(true);
        expect(d(r.Opex).eq(sumOf(bb, "Opex"))).toBe(true);
        expect(d(r.Tax).eq(sumOf(bb, "Tax"))).toBe(true);
        expect(d(r["Other revenue"]).eq(sumOf(bb, "Other revenue").negated())).toBe(true);
        expect(d(r.Capex).eq(sumOf(at(capex).filter((x) => priced.has(String(x["End point"]))), "Amount"))).toBe(true);
        const net = d(r["Revenue billed"]).plus(d(r["Other revenue"])).minus(d(r.Opex)).minus(d(r.Capex)).minus(d(r.Tax));
        expect(d(r["Cash before financing"]).eq(net)).toBe(true);
      }
      // Capex is in its spend year: some priced capex is spent somewhere in the model.
      expect(cash.rows.some((r) => !d(r.Capex).isZero())).toBe(true);
    });
  }
});

describe("revenue billed and cash figures views", () => {
  for (const [name, result] of Object.entries(models)) {
    it(`${name}: revenue billed stacks by charge; cash out below zero, net line is the bars' sum; CSV has every version (covers GRA-CASH-001)`, () => {
      const cash = result("cash_figures");
      const version = String(cash.rows[0]!.Version);
      const pick = { version, baseline: null };
      const billed = aggregate(result("prices"), revenueBilledSpec(pick));
      const charges = new Set(result("prices").rows.filter((r) => r.Version === version).map((r) => String(r.Charge)));
      expect(new Set(billed.series.map((s) => s.name))).toEqual(charges);
      const data = cashFiguresData(cash, pick);
      expect(data.series.map((s) => s.name)).toEqual(["Revenue billed", "Other revenue", "Opex", "Capex", "Tax", CASH_NET]);
      data.categories.forEach((fy, i) => {
        const row = cash.rows.find((r) => r.Version === version && r.FY === fy)!;
        expect(d(data.series[3]!.values[i]).eq(d(row.Capex).negated())).toBe(true);
        const bars = data.series.slice(0, 5).reduce((t, s) => t.plus(d(s.values[i])), new Decimal(0));
        expect(bars.eq(d(data.series[5]!.values[i]))).toBe(true);
      });
      const csv = cashFiguresCsv(cash).trim().split("\n");
      expect(csv[0]).toBe("Version,FY,Revenue billed ($000),Other revenue ($000),Opex ($000),Capex ($000),Tax ($000),Cash before financing ($000)");
      expect(csv).toHaveLength(cash.rows.length + 1);
      expect(new Set(csv.slice(1).map((l) => l.split(",")[0]))).toEqual(new Set(cash.rows.map((r) => String(r.Version))));
    });
  }
});

describe("Revenue story", () => {
  it("has Revenue billed and Cash figures just before Opex, existing, new, and explores cash_figures (covers UI-STORY-006)", () => {
    const t = topic("revenue");
    expect(t.steps.slice(-4, -2).map((s) => [s.short, s.chart])).toEqual([
      ["Revenue billed", { kind: "view", name: "revenueBilled" }],
      ["Cash figures", { kind: "view", name: "cashFigures" }],
    ]);
    expect(t.datasets).toContain("cash_figures");
  });
});
