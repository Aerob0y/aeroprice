/** Annual reset as one step (CALC-PRICING-010, UI-RESET-001): Charged to keeps the prices charged so far. */
import { describe, expect, it } from "vitest";
import { applyPricings, readPricings } from "../src/calc/pricings.js";
import { applyProjects, withProjectTables } from "../src/calc/projects.js";
import { modelNodes } from "../src/calc/registry.js";
import { mixState, withVersionPeriods } from "../src/calc/versions.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { runMix } from "../src/engine/mix.js";
import { versionedDatasets } from "../src/graphing/bridge.js";
import { bridgeMixes, bridgeSteps, bridgeValue, pricingBridge, type BridgeMeasure } from "../src/graphing/pricingBridge.js";
import { resetEdits, waccIn } from "../src/app/reset.js";
import { bundledAppState } from "../src/app/southlake.js";
import { applyEdit, toModelState, type AppState } from "../src/state/app.js";

const AT = "2026-12-18T00:00:00Z";
const FROM = "Major redevelopment";
const n = (v: unknown) => Number(String(v));

function apply(app: AppState, edits: ReturnType<typeof resetEdits>["edits"]): AppState {
  return edits.reduce((s, e) => applyEdit(s, e, AT), app);
}

function run(app: AppState) {
  const { model } = toModelState(app);
  const e = new Engine(modelNodes(model.datasets));
  const report = e.run(model);
  expect(report.errors).toEqual({});
  return { model, e, result: (name: string) => e.result(name) as Table };
}

describe("annual reset (covers CALC-PRICING-010, UI-RESET-001)", () => {
  const app = bundledAppState("ridgeway");
  const raw = toModelState(app).raw;
  const made = resetEdits(app, raw, FROM, { chargedTo: 2029, traffic: "Minimal high growth", riskFree: "0.05" }, 2040, 6);
  const reset = apply(app, made.edits);
  const name = made.show;

  it("makes one option in one action: compared with the pricing, charged to the year, on the new traffic and WACC", () => {
    expect(name).toBe("Major redevelopment reset FY2030");
    const p = readPricings(toModelState(reset).raw)!.find((x) => x.name === name)!;
    expect(p.status).toBe("Option");
    expect(p.compareWith).toBe(FROM);
    expect(p.chargedTo).toBe("FY2029");
    expect(p.from.traffic).toBe("Minimal high growth");
    expect(p.from.parameters).toBe(name);
    // The pricing reset keeps its own WACC; the reset's moves from FY2030 only.
    const after = toModelState(reset).raw;
    expect(waccIn(after, "Minimal capex", 2030, 6)).toBe(waccIn(raw, "Minimal capex", 2030, 6));
    expect(waccIn(after, name, 2029, 6)).toBe(waccIn(raw, "Minimal capex", 2029, 6));
    expect(n(waccIn(after, name, 2030, 6))).not.toBe(n(waccIn(raw, "Minimal capex", 2030, 6)));
    expect(() => resetEdits(app, raw, FROM, { chargedTo: 2040 }, 2040, 6)).toThrow(/last year/);
  });

  it("keeps the compared pricing's prices up to Charged to and prices the rest of the period again", () => {
    const { result } = run(reset);
    const prices = result("model_prices").rows;
    const of = (v: string, fy: string) => prices.filter((r) => r.Version === v && r.FY === fy && r.Price !== null);
    for (const r of of(name, "FY2029")) {
      expect(r.Price).toBe(of(FROM, "FY2029").find((b) => b.Charge === r.Charge)!.Price);
      expect(r.Locked).toBe("Yes");
    }
    expect(of(name, "FY2029").length).toBeGreaterThan(0);
    const moved = of(name, "FY2030").filter((r) => r.Price !== of(FROM, "FY2030").find((b) => b.Charge === r.Charge)!.Price);
    expect(moved.length).toBeGreaterThan(0);
    // Every other pricing is priced as before.
    const plain = run(app).result("model_prices").rows;
    expect(prices.filter((r) => r.Version !== name)).toEqual(plain);
  }, 300_000);

  it("explains next year's price change as passengers, WACC and the catch-up of the years charged, adding up", () => {
    const model = withVersionPeriods(withProjectTables(applyProjects(applyPricings(toModelState(reset).raw))));
    const engine = new Engine(modelNodes(model.datasets));
    engine.run(model);
    const main = Object.fromEntries(engine.order.map((id) => [id, engine.result(id)]));
    const steps = bridgeSteps(versionedDatasets(model.datasets), ["traffic", "parameters"]);
    const m: BridgeMeasure = { kind: "average", fy: "FY2030" };
    const runs = bridgeMixes(FROM, name, steps).map((mix) => runMix(new Engine(modelNodes(model.datasets)), model, mix, mixState));
    const stages = [bridgeValue(main, m, FROM)!, ...runs.map((r) => bridgeValue(r.results, m, null)!), bridgeValue(main, m, name)!];
    const b = pricingBridge(FROM, name, steps, stages);
    const by = Object.fromEntries(b.steps.map((s) => [s.id, n(s.change)]));
    expect(by.traffic).not.toBe(0);
    expect(by.parameters).not.toBe(0);
    expect(by.settings).not.toBe(0); // the catch-up of FY2029, charged at the old prices
    expect(b.steps.reduce((t, s) => t + n(s.change), 0)).toBeCloseTo(n(b.end) - n(b.start), 9);
  }, 300_000);

  it("reads Charged to as a financial year and needs a Compare with", () => {
    const bad = (value: string, compare = FROM) => {
      const src = app.sources.pricings!;
      const raw2 = src.raw.map((r, i) => [...r, i === 0 ? "Charged to" : i === 4 ? value : ""]);
      const c = raw2[0]!.indexOf("Compare with");
      raw2[4]![c] = compare;
      const s2 = applyEdit(applyEdit(app, { kind: "removeSource", dataset: "pricings" }, AT), { kind: "addSource", dataset: "pricings", source: { ...src, raw: raw2, marking: { ...src.marking, columns: [...src.marking.columns, { name: "Charged to", role: "attribute", type: "string" }] } } }, AT);
      const out = toModelState(s2);
      const err = out.status.pricings!.issues.find((i) => i.level === "error")?.message;
      return () => { if (err) throw new Error(err); return readPricings(out.raw); };
    };
    expect(bad("2029")()!.find((p) => p.chargedTo)!.chargedTo).toBe("FY2029");
    expect(bad("soon")).toThrow(/Charged to "soon"/);
    expect(bad("FY2029", "")).toThrow(/no Compare with/);
  });
});
