/** "How the price is solved" (GRA-SOLVE-001, 002, UI-SOLVE-001), checked on Southlake against `prices`. */
import { Decimal } from "../src/calc/decimal.js";
import { describe, expect, it } from "vitest";
import { modelNodes } from "../src/calc/registry.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { ALL_CHARGES, priceSolve, solveCharges } from "../src/graphing/priceSolve.js";
import { pageCharts } from "../src/app/chartPage.js";
import { airportState } from "./airports.js";

const model = airportState("southlake");
const engine = new Engine(modelNodes(model.datasets));
engine.run(model);
const prices = engine.result("prices") as Table;
const version = String(prices.rows[0]!.Version);

describe("how the price is solved", () => {
  it("gives the model's price exactly from the discounted totals (covers GRA-SOLVE-001)", () => {
    const charges = solveCharges(prices, version);
    expect(charges.length).toBeGreaterThan(1);
    let plain = 0;
    for (const c of charges) {
      const s = priceSolve(prices, version, c)!;
      for (const p of s.periods) {
        const unitsPV = p.years.reduce((t, y) => t.plus(y.unitsPV!), new Decimal(0));
        expect(p.unitsPV).toBe(unitsPV.toString());
        if (!p.plain) continue;
        plain++;
        for (const y of p.years) {
          const row = prices.rows.find((r) => r.Version === version && r.Charge === c && r.FY === y.fy)!;
          expect(new Decimal(p.firstPrice!).times(y.index!).toString()).toBe(new Decimal(String(row.Price)).toString());
          expect(y.neededPV).toBe(new Decimal(String(row["Revenue requirement"])).times(String(row["Discount factor"])).toString());
        }
        // CALC-PRC-002: revenue collected and revenue needed have the same present value.
        expect(Number(p.revenuePV)).toBeCloseTo(Number(p.neededPV), 6);
      }
    }
    expect(plain).toBeGreaterThan(0);
  });

  it("adds every charge together without a price (covers GRA-SOLVE-002)", () => {
    const s = priceSolve(prices, version, ALL_CHARGES)!;
    const p = s.periods[0]!;
    const y = p.years[0]!;
    const mine = prices.rows.filter((r) => r.Version === version && r.FY === y.fy);
    expect(y.needed).toBe(mine.reduce((t, r) => t.plus(String(r["Revenue requirement"])), new Decimal(0)).toString());
    expect(y.revenue).toBe(mine.reduce((t, r) => t.plus(String(r.Revenue)), new Decimal(0)).toString());
    expect([y.volume, y.price, p.firstPrice]).toEqual([null, null, null]);
    expect(priceSolve(prices, "No such pricing", ALL_CHARGES)).toBeNull();
  });

  it("is listed under the Prices page's tables (covers UI-SOLVE-001)", () => {
    const item = pageCharts("prices", { prices } as Record<string, Table>).find((c) => c.id === "table:priceSolve");
    expect(item).toMatchObject({ kind: "table", name: "How the price is solved", node: "prices", view: "priceSolve" });
  });
});
