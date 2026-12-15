/** Money carried between years (CALC-CARRY-001 to 003) and the opening position (CALC-OPEN-001). */
import { describe, expect, it } from "vitest";
import { bundledAppState } from "../src/app/southlake.js";
import { parameterLookup } from "../src/calc/parameters.js";
import { modelNodes } from "../src/calc/registry.js";
import { taxRateOf, washupPayments } from "../src/calc/nodes/washups.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { suggestMarking } from "../src/inputs/suggest.js";
import { applyEdit, toModelState, type AppState } from "../src/state/app.js";

const AT = "2026-12-15T00:00:00Z";
const V = "Minimal capex";
const n = (v: unknown) => (v === null || v === undefined || v === "" ? 0 : Number(String(v)));

function run(app: AppState) {
  const { model } = toModelState(app);
  const e = new Engine(modelNodes(model.datasets));
  const report = e.run(model);
  expect(report.errors).toEqual({});
  return (name: string) => e.result(name) as Table;
}

function withOpening(app: AppState, rows: string[][]): AppState {
  const raw = [["Version", "End point", "Charge", "Tax losses", "Carried amount"], ...rows];
  return applyEdit(app, { kind: "addSource", dataset: "opening_position", source: { fileName: "opening_position.csv", raw, marking: suggestMarking(raw, "opening_position") } }, AT);
}

describe("the carried amount (covers CALC-CARRY-002, CALC-CARRY-003)", () => {
  it("pays each wash-up into the year's revenue needed, moves the price, and adds up", () => {
    const result = run(bundledAppState("ridgeway"));
    const lines = result("carried_amount").rows;
    const payments = result("washup_payments").rows;
    const volumes = result("charge_volumes").rows;
    expect(payments.length).toBeGreaterThan(0);
    let checked = 0;
    for (const l of lines) {
      const paid = payments.filter((p) => p.Version === l.Version && p.Charge === l.Charge && p.FY === l.FY).reduce((s, p) => s + n(p.Payment), 0);
      expect(n(l.Paid)).toBeCloseTo(paid, 6);
      if (paid === 0) {
        expect(l["Price with carried amount"]).toBe(l.Price);
        continue;
      }
      const vol = n(volumes.find((v) => v.Version === l.Version && v.Charge === l.Charge && v.FY === l.FY)?.Volume);
      expect(n(l["Price with carried amount"])).toBeCloseTo(n(l.Price) - (paid * 1000) / vol, 6);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
    // Owed + interest = paid in the model years + paid after them, and every washed-up amount is counted once.
    const washed = result("washups").rows;
    for (const r of result("carried_reconciliation").rows) {
      expect(n(r["Opening position"]) + n(r["Washed up"]) + n(r.Interest)).toBeCloseTo(n(r["Paid in the model years"]) + n(r["Paid after the model years"]), 6);
      const total = washed.filter((w) => w.Version === r.Version && w.Charge === r.Charge).reduce((s, w) => s + n(w["Washed up"]), 0);
      expect(n(r["Washed up"])).toBeCloseTo(total, 6);
    }
  }, 240_000);
});

describe("the opening position (covers CALC-OPEN-001, CALC-CARRY-001)", () => {
  it("brings in tax losses and last period's carried amount, paid with interest in the first priced year", () => {
    const app = bundledAppState("ridgeway");
    const before = run(app);
    const bb = before("building_blocks").rows.filter((r) => r.Version === V);
    const taxed = bb.find((r) => n(r.Tax) > 0)!;
    const end = String(taxed["End point"]);
    const charge = String(before("prices").rows.find((r) => r.Version === V)!.Charge);
    const after = run(withOpening(app, [[V, end, "", "50000", ""], [V, "", charge, "", "1000"]]));
    // Tax losses: the end point's first taxed year uses them and pays less tax.
    const bb2 = after("building_blocks").rows.filter((r) => r.Version === V && r["End point"] === end);
    const first = bb2.find((r) => r.FY === taxed.FY)!;
    expect(n(first["Tax loss used"])).toBeGreaterThan(0);
    expect(n(first.Tax)).toBeLessThan(n(taxed.Tax));
    // Carried amount: owed at the start of the first model year, grown at each year's WACC, paid mid-way through the
    // first priced year of the charge.
    const lines = after("carried_amount").rows.filter((r) => r.Version === V && r.Charge === charge);
    const years = lines.map((r) => String(r.FY)).sort();
    expect(n(lines.find((r) => r.FY === years[0])!["Opening position"])).toBe(1000);
    const due = lines.filter((r) => r.Period !== null).map((r) => String(r.FY)).sort()[0]!;
    const params = parameterLookup(after("input:parameters"));
    const wacc = (fy: string) => params.need(V, fy, "WACC").toNumber();
    let grown = 1000;
    for (const fy of years.filter((y) => y < due)) grown *= 1 + wacc(fy);
    grown *= Math.sqrt(1 + wacc(due));
    const washPaid = after("washup_payments").rows.filter((p) => p.Version === V && p.Charge === charge && p.FY === due).reduce((s, p) => s + n(p.Payment), 0);
    expect(n(lines.find((r) => r.FY === due)!.Paid) - washPaid).toBeCloseTo(grown, 4);
    // Negative tax losses, or a carried amount for a charge not priced, are errors.
    const bad = toModelState(withOpening(app, [[V, "", "No such charge", "", "5"]])).model;
    const e = new Engine(modelNodes(bad.datasets));
    expect(Object.keys(e.run(bad).errors)).toContain("carried_amount");
  }, 240_000);
});

describe("carried amounts keep after-tax value (covers CALC-CARRY-001)", () => {
  it("grosses a wash-up up by the tax rate of the year it is paid, so after tax its value is unchanged", () => {
    const params = parameterLookup({
      name: "input:parameters",
      columns: [],
      rows: [
        { Version: "B", FY: "FY2028", Parameter: "Tax rate", Value: "0.28" },
        { Version: "B", FY: "FY2029", Parameter: "Tax rate", Value: "0.2" },
      ],
    });
    const row = { "Wash-up": "W", Input: "Volumes", Version: "B", "Base version": "A", Period: "P1", FY: "FY2028", Charge: "C", "Washed up": "100", Rate: "0.1", "Carried to next period": "0", "Due from": "FY2029", Paid: "Each year" };
    const out = washupPayments({ name: "washups", columns: [], rows: [row] }, { name: "v", columns: [], rows: [] }, { name: "p", columns: [], rows: [] }, params);
    const paid = n(out.rows[0]!.Payment);
    // 100 x 1.1, worth 72% after tax when it arose and paid where 80% is kept: 99.
    expect(paid).toBeCloseTo(99, 9);
    expect(paid * (1 - 0.2)).toBeCloseTo(100 * 1.1 * (1 - 0.28), 9);
    // A year past the parameters takes the last year's tax rate.
    expect(taxRateOf(params, "B", "FY2035").toString()).toBe("0.2");
  });
});
