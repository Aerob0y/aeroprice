/** Airline agreements: prices agreed below the published price (CALC-AGREE-001 to 003, GRA-AGREE-001, UI-AIR-002), on Ridgeway. */
import { readFileSync } from "node:fs";
import DecimalBase from "decimal.js";
import { describe, expect, it } from "vitest";
import { agreementsOf } from "../src/calc/nodes/airlineAgreements.js";
import { modelNodes } from "../src/calc/registry.js";
import type { ModelState } from "../src/contracts/state.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { agreementPeriods } from "../src/graphing/agreements.js";
import { pageCharts } from "../src/app/chartPage.js";
import { airportState } from "./airports.js";

const Exact = DecimalBase.clone({ precision: 80 });
const run = (state: ModelState) => {
  const e = new Engine(modelNodes(state.datasets));
  const report = e.run(state);
  if (Object.keys(report.errors).length) throw new Error(JSON.stringify(report.errors));
  return (n: string): Table | undefined => {
    try {
      return e.result(n);
    } catch {
      return undefined;
    }
  };
};
const state = airportState("ridgeway");
const ridgeway = run(state);
const withoutFile = (() => {
  const { airline_agreements: _a, ...datasets } = state.datasets;
  return run({ ...state, datasets });
})();
const table = (rows: Record<string, string>[]): Table => ({
  name: "airline_agreements",
  columns: ["Airline", "Charge", "From", "To", "Agreed price", "Discount"].map((name) => ({ name, role: name === "Airline" || name === "Charge" ? "dimension" : "attribute", type: "string" })),
  rows: rows.map((r) => ({ Airline: null, Charge: null, From: null, To: null, "Agreed price": null, Discount: null, ...r })),
});

describe("airline agreements", () => {
  it("reads and checks the agreements file (covers CALC-AGREE-001)", () => {
    const charges = new Set(["A", "B"]);
    expect(agreementsOf(table([{ Airline: "X", Charge: "A", From: "FY2027", To: "2029", Discount: "10%" }]), charges)).toEqual([
      { airline: "X", charge: "A", from: 2027, to: 2029, price: null, discount: new Exact("0.1") },
    ].map((a) => ({ ...a, discount: expect.anything() })));
    const bad = (r: Record<string, string>[], msg: RegExp) => expect(() => agreementsOf(table(r), charges)).toThrow(msg);
    bad([{ Airline: "X", Charge: "C", Discount: "10%" }], /not a charge/);
    bad([{ Airline: "X", Charge: "A", From: "FY2029", To: "FY2027", Discount: "10%" }], /before From/);
    bad([{ Airline: "X", Charge: "A", Discount: "120%" }], /more than 100%/);
    bad([{ Airline: "X", Charge: "A" }], /either an Agreed price or a Discount/);
    bad([{ Airline: "X", Charge: "A", "Agreed price": "5", Discount: "10%" }], /either an Agreed price or a Discount/);
    bad([{ Airline: "X", Charge: "A", To: "FY2028", Discount: "10%" }, { Airline: "X", Charge: "A", From: "FY2028", Discount: "5%" }], /already has an agreement/);
    // Back to back is fine.
    expect(agreementsOf(table([{ Airline: "X", Charge: "A", To: "FY2027", Discount: "10%" }, { Airline: "X", Charge: "A", From: "FY2028", "Agreed price": "4" }]), charges)).toHaveLength(2);
  });

  it("gives published and agreed revenue and the gap, and moves no price (covers CALC-AGREE-002)", () => {
    const rows = ridgeway("airline_agreements")!.rows;
    expect(rows.length).toBeGreaterThan(0);
    const traffic = state.datasets.traffic!;
    for (const r of rows) {
      const published = new Exact(String(r["Published price"])).times(String(r.Volume)).dividedBy(1000);
      expect(new Exact(String(r["Published revenue"])).equals(published)).toBe(true);
      expect(new Exact(String(r.Gap)).equals(published.minus(String(r["Agreed revenue"])))).toBe(true);
      const fy = Number(String(r.FY).slice(2));
      if (r.Airline === "Alpine Air") {
        expect(fy).toBeGreaterThanOrEqual(2026);
        expect(fy).toBeLessThanOrEqual(2028);
        expect(new Exact(String(r["Agreed price"])).equals(new Exact(String(r["Published price"])).times("0.9"))).toBe(true);
      } else expect(r["Agreed price"]).toBe("6.5");
    }
    expect(traffic.columns.some((c) => c.name === "Airline")).toBe(true);
    // The volume is the airline's own, as in airline_charges.
    const paid = ridgeway("airline_charges")!.rows;
    const first = rows[0]!;
    expect(paid.find((p) => p.Version === first.Version && p.FY === first.FY && p.Airline === first.Airline && p.Charge === first.Charge)?.Volume).toBe(first.Volume);
    // Without the file there is no node, and no price moves.
    expect(withoutFile("airline_agreements")).toBeUndefined();
    for (const n of ["model_prices", "prices", "washups"]) expect(withoutFile(n)?.rows).toEqual(ridgeway(n)?.rows);
  });

  it("washes up the gap only when a wash-up row asks for it (covers CALC-AGREE-003)", () => {
    const w = state.datasets.washups!;
    const row = Object.fromEntries(w.columns.map((c) => [c.name, null])) as Record<string, string | null>;
    const asked = run({ ...state, datasets: { ...state.datasets, washups: { ...w, rows: [...w.rows, { ...row, "Wash-up": "Agreements recovered", Input: "Airline agreements", Direction: "Both", Paid: "Start of next period" }] } } });
    const lines = asked("washups")!.rows.filter((r) => r["Wash-up"] === "Agreements recovered");
    expect(lines.length).toBeGreaterThan(0);
    const gap = ridgeway("airline_agreements")!.rows;
    for (const l of lines) {
      const own = gap.filter((g) => g.Version === l.Version && g.FY === l.FY && g.Charge === l.Charge).reduce((t, g) => t.plus(String(g.Gap)), new Exact(0));
      expect(new Exact(String(l.Difference)).equals(own.negated())).toBe(true);
      expect(new Exact(String(l.Difference)).isNegative()).toBe(true);
    }
    expect(lines.some((l) => l.Direction === "Recover")).toBe(true);
    // The other wash-ups do not move.
    const others = (t: Table | undefined) => t!.rows.filter((r) => r["Wash-up"] !== "Agreements recovered");
    expect(others(asked("washups"))).toEqual(others(ridgeway("washups")));
  });

  it("tables each period's agreements with exact totals and the share of passengers (covers GRA-AGREE-001)", () => {
    const version = String(ridgeway("airline_agreements")!.rows[0]!.Version);
    const periods = agreementPeriods(ridgeway("airline_agreements"), ridgeway("airline_charges"), version);
    expect(periods.length).toBeGreaterThan(0);
    for (const p of periods) {
      const sum = (f: (l: (typeof p.lines)[number]) => string) => p.lines.reduce((t, l) => t.plus(f(l)), new Exact(0));
      expect(sum((l) => l.gap).equals(p.gap)).toBe(true);
      expect(new Exact(p.publishedRevenue).minus(p.agreedRevenue).equals(p.gap)).toBe(true);
      const share = Number(p.passengerShare);
      expect(share).toBeGreaterThan(0);
      expect(share).toBeLessThan(1);
    }
    expect(periods[0]!.lines.map((l) => l.airline)).toContain("Alpine Air");
    expect(agreementPeriods(undefined, undefined, version)).toEqual([]);
  });

  it("lists the gap chart and the agreements table on the Prices page (covers UI-AIR-002)", () => {
    const results = Object.fromEntries(["prices", "airline_charges", "airline_agreements"].map((n) => [n, ridgeway(n)!]));
    const ids = pageCharts("prices", results).map((c) => c.id);
    expect(ids).toContain("air:gap");
    expect(ids).toContain("table:airlineAgreements");
    // Without the file neither is listed.
    const none = pageCharts("prices", { prices: ridgeway("prices")!, airline_charges: ridgeway("airline_charges")! }).map((c) => c.id);
    expect(none).not.toContain("air:gap");
    expect(none).not.toContain("table:airlineAgreements");
    const src = readFileSync("src/app/components/ChartPage.tsx", "utf8");
    expect(src).toContain("Prices are solved as before: what is given up is under-recovery.");
  });
});
