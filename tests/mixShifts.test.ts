/** Mix shifts and switches (CALC-VER-012, CALC-SWITCH-001), kept from the removed sensitivity and decision charts. */
import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { modelNodes } from "../src/calc/registry.js";
import { mixState, shiftInputs } from "../src/calc/versions.js";
import { mixLabel } from "../src/contracts/run.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { runMix } from "../src/engine/mix.js";
import { southlakeState } from "./southlake.js";

const t = (name: string, cols: string[], rows: Record<string, unknown>[]): Table =>
  ({ name, columns: cols.map((c) => ({ name: c, role: "fact", type: "decimal" })), rows }) as unknown as Table;

describe("sensitivity shifts on a mixed state", () => {
  it("adds to WACC and CPI rows, scales traffic, and labels the mix (covers CALC-VER-012)", () => {
    const params = t("parameters", ["Parameter", "FY", "Value"], [
      { Parameter: "WACC", FY: null, Value: 0.0742 },
      { Parameter: "CPI", FY: "FY2027", Value: "0.02" },
      { Parameter: "Revaluation rate", FY: "FY2027", Value: 0.03 },
      { Parameter: "Tax rate", FY: null, Value: 0.28 },
    ]);
    const traffic = t("traffic", ["Passengers", "Movements", "MCTOW"], [{ Passengers: 1005, Movements: 15, MCTOW: 2.5 }]);
    const out = shiftInputs({ parameters: params, traffic }, { wacc: "0.01", cpi: "-0.01", traffic: "-0.1" });
    expect(out.parameters!.rows.map((r) => r.Value)).toEqual([0.0842, "0.01", 0.03, 0.28]);
    // 904.5 rounds half up to 905, 13.5 to 14; a part volume stays exact.
    expect(out.traffic!.rows[0]).toEqual({ Passengers: 905, Movements: 14, MCTOW: 2.25 });
    expect(params.rows[0]!.Value).toBe(0.0742);
    expect(() => shiftInputs({ traffic }, { traffic: "-1.5" })).toThrow(/negative/);
    expect(mixLabel({ base: "Board", shift: { wacc: "0.01", traffic: "-0.1" } })).toBe("Board + wacc +0.01 + traffic -0.1");

    // On the real model: Board's WACC rows move by one point, traffic by 10%.
    const state = southlakeState();
    const plain = mixState(state, { base: "Board" }, "Board");
    const moved = mixState(state, { base: "Board", shift: { wacc: "0.01", traffic: "0.1" } }, "x");
    const wacc = (s: typeof plain) => s.datasets.parameters!.rows.filter((r) => r.Parameter === "WACC").map((r) => Number(r.Value));
    expect(wacc(moved)).toEqual(wacc(plain).map((v) => Number((v + 0.01).toFixed(6))));
    const pax = (s: typeof plain) => s.datasets.traffic!.rows.reduce((n, r) => n + Number(r.Passengers ?? 0), 0);
    expect(pax(moved) / pax(plain)).toBeCloseTo(1.1, 4);
  });
});

describe("switches on a mixed state", () => {
  const state = southlakeState();
  const engine = new Engine(modelNodes(state.datasets));
  engine.run(state);
  const results: Record<string, Table> = { "input:parameters": engine.result("input:parameters") };
  const averagePrice = engine.result("average_price");

  it("re-prices a version with only one switch changed (covers CALC-SWITCH-001)", () => {
    const fresh = () => new Engine(modelNodes(state.datasets));
    const params = (run: { results: Record<string, Table> }) =>
      run.results["input:parameters"]!.rows.map((r) => `${String(r.Parameter)}|${String(r.FY)}|${new Decimal(String(r.Value)).toString()}`).sort();
    const plain = runMix(fresh(), state, { base: "Base" }, mixState);
    // WACC from Board, everything else Base's own.
    const fromBoard = runMix(fresh(), state, { base: "Base", label: "Base with Board WACC", switch: { names: ["WACC"], from: "Board" } }, mixState);
    expect(fromBoard.label).toBe("Base with Board WACC");
    const boardWacc = results["input:parameters"]!.rows.find((r) => r.Version === "Board" && r.Parameter === "WACC")!.Value;
    expect(params(fromBoard)).toEqual(params(plain).map((p) => (p.startsWith("WACC|") ? `WACC|All years|${new Decimal(String(boardWacc)).toString()}` : p)).sort());
    // A value set on its own: Base with Tilt -0.02 prices exactly as "Tilt -2%", which is Base with that tilt.
    const tilted = runMix(fresh(), state, { base: "Base", switch: { names: ["Tilt"], values: { Tilt: "-0.02" } } }, mixState);
    expect(tilted.label).toBe("Base + Tilt -0.02");
    expect(tilted.errors).toEqual({});
    const prices = (t: Table, v: string) => t.rows.filter((r) => r.Version === v).map((r) => `${String(r.FY)} ${new Decimal(String(r["Average price"])).toString()}`);
    expect(prices(tilted.results.average_price!, "Base + Tilt -0.02")).toEqual(prices(averagePrice, "Tilt -2%"));
    // Rows of the switch, dated or named "<name>: ...", are taken out first.
    const cleared = runMix(fresh(), state, { base: "Tilt -2%", label: "No tilt", switch: { names: ["Tilt"] } }, mixState);
    expect(params(cleared).some((p) => p.startsWith("Tilt"))).toBe(false);
    expect(prices(cleared.results.average_price!, "No tilt")).toEqual(prices(averagePrice, "Base"));
    expect(() => runMix(fresh(), state, { base: "Base", switch: { names: ["WACC"], from: "Nope" } }, mixState)).toThrow(/Unknown version "Nope"/);
  });
});
