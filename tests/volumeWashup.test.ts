/** Draft volume (passenger) wash-up (spec CALC-VWASH; options in docs/plans/washup-options.md). */
import { describe, expect, it } from "vitest";
import { Decimal } from "../src/calc/decimal.js";
import { PRICES } from "../src/calc/nodes/prices.js";
import { VOLUME_WASHUP } from "../src/calc/nodes/volumeWashup.js";
import { modelNodes } from "../src/calc/registry.js";
import type { ModelState } from "../src/contracts/state.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { southlakeState } from "./southlake.js";

const d = (v: unknown) => new Decimal(String(v));
const close = (a: Decimal, b: Decimal, tol = "1e-12") => a.minus(b).abs().lte(tol);
const JET = "Domestic jet passenger";

function runWith(settings: Record<string, string>) {
  const state: ModelState = southlakeState();
  state.settings = { ...state.settings, ...settings };
  const engine = new Engine(modelNodes(state.datasets));
  const report = engine.run(state);
  return { report, rows: engine.has(VOLUME_WASHUP) ? engine.result(VOLUME_WASHUP).rows : [], prices: engine.result(PRICES).rows };
}

// High pax (2 points more domestic jet growth) stands for the real numbers against Base, the priced version.
const full = runWith({ volumeWashupTrigger: "Full" });
const five = runWith({ volumeWashupTrigger: "5%" });
const pax = (rows: Table["rows"], charge = JET) => rows.filter((r) => r.Version === "High pax" && r.Charge === charge);
const total = (rows: Table["rows"], col = "Carried to next period") => rows.reduce((s, r) => s.plus(d(r[col])), new Decimal(0));

describe("draft volume wash-up on Southlake", () => {
  it("is off unless a trigger is set, and tests each year and charge against it (covers CALC-VWASH-001)", () => {
    expect(full.report.errors).toEqual({});
    expect(runWith({}).rows).toEqual([]);
    expect(runWith({ volumeWashupTrigger: "" }).rows).toEqual([]);
    expect(Object.keys(runWith({ volumeWashupTrigger: "a lot" }).report.errors)).toContain(VOLUME_WASHUP);
    expect([...new Set(full.rows.map((r) => `${String(r.Version)} vs ${String(r["Base version"])}`))].sort()).toEqual(["Board vs Base", "High pax vs Base", "Tilt -2% vs Base", "Washup vs Board"]);
    // Full: every year with a different volume; 5%: only where High pax is more than 5% above Base.
    expect(pax(full.rows).map((r) => r.Triggered)).toEqual(["Yes", "Yes", "Yes", "Yes", "Yes"]);
    for (const r of pax(five.rows)) expect(r.Triggered).toBe(d(r["Outturn volume"]).minus(d(r["Priced volume"])).gt(d(r["Priced volume"]).times("0.05")) ? "Yes" : "No");
    expect(pax(five.rows).map((r) => r.Triggered)).toContain("No");
    expect(pax(five.rows).map((r) => r.Triggered)).toContain("Yes");
    // An absolute trigger in passengers.
    const abs = runWith({ volumeWashupTrigger: "150000" });
    for (const r of pax(abs.rows)) expect(r.Triggered).toBe(d(r["Outturn volume"]).minus(d(r["Priced volume"])).gt(150000) ? "Yes" : "No");
    // The same volumes give nothing.
    expect(full.rows.filter((r) => r.Version === "Board").every((r) => r.Triggered === "No" && d(r["Carried to next period"]).isZero())).toBe(true);
  });

  it("washes up the whole difference or only the part beyond the trigger, in the chosen direction (covers CALC-VWASH-002)", () => {
    for (const r of pax(five.rows)) expect(r["Washed-up volume"]).toBe(r.Triggered === "Yes" ? r["Outturn volume"] : r["Priced volume"]);
    const beyond = runWith({ volumeWashupTrigger: "5%", volumeWashupShare: "Beyond trigger" });
    for (const r of pax(beyond.rows)) {
      const p = d(r["Priced volume"]);
      const a = d(r["Outturn volume"]);
      expect(d(r["Washed-up volume"]).equals(r.Triggered === "Yes" ? a.minus(p.times("0.05")) : p)).toBe(true);
    }
    expect(total(pax(beyond.rows)).lt(total(pax(five.rows)))).toBe(true);
    // High pax is only ever higher: "Lower only" washes nothing up, "Higher only" the same as "Both".
    expect(runWith({ volumeWashupTrigger: "Full", volumeWashupDirection: "Lower only" }).rows.every((r) => r.Triggered === "No")).toBe(true);
    expect(runWith({ volumeWashupTrigger: "Full", volumeWashupDirection: "Higher only" }).rows).toEqual(full.rows);
  });

  it("re-solves the price on the washed-up volumes and gives the extra revenue collected, the same in present value (covers CALC-VWASH-003)", () => {
    const rows = pax(full.rows);
    for (const r of rows) {
      expect(close(d(r.Difference), d(r["Priced price"]).times(d(r["Washed-up volume"]).minus(d(r["Priced volume"]))).dividedBy(1000))).toBe(true);
      expect(d(r["Washed-up price"]).lt(d(r["Priced price"]))).toBe(true); // more passengers, lower price
    }
    // Present value over the period, at the base's discount factors: difference = (priced - washed-up price) x volume.
    const df = (r: Table["rows"][number]) => d(full.prices.find((p) => p.Version === "Base" && p.FY === r.FY && p.Charge === r.Charge)!["Discount factor"]);
    for (const charge of [JET, "Landing 30t and over", "Peak movement surcharge"]) {
      const t = pax(full.rows, charge);
      const pvDiff = t.reduce((s, r) => s.plus(d(r.Difference).times(df(r))), new Decimal(0));
      const pvPrice = t.reduce((s, r) => s.plus(d(r["Priced price"]).minus(d(r["Washed-up price"])).times(d(r["Washed-up volume"])).dividedBy(1000).times(df(r))), new Decimal(0));
      expect(pvDiff.isZero()).toBe(false);
      expect(close(pvDiff, pvPrice, "1e-9")).toBe(true);
    }
    // Untriggered years add nothing.
    expect(pax(five.rows).filter((r) => r.Triggered === "No").every((r) => d(r.Difference).isZero())).toBe(true);
  });

  it("carries each difference to the next period's start like the capex wash-up (covers CALC-VWASH-004)", () => {
    const wacc = d("0.0742"); // Base WACC, every year
    for (const r of pax(full.rows)) {
      const fy = Number(String(r.FY).slice(2));
      expect(close(d(r["Carry factor"]), new Decimal(1).plus(wacc).pow(new Decimal(2032 - fy).plus("0.5")), "1e-30")).toBe(true);
      expect(close(d(r["Carried to next period"]), d(r.Difference).times(d(r["Carry factor"])))).toBe(true);
      expect(r["Due from"]).toBe("FY2033");
      expect(r.Direction).toBe("Refund");
    }
    expect(total(pax(full.rows)).gt(0)).toBe(true);
  });
});
