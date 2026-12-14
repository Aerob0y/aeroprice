/**
 * The WACC page's scenario table and chart (docs/modules/ui/spec.md UI-WACC-003 to 006): this model, the Commission's
 * two columns, then the scenarios file; borrowed inputs; export rows; the monthly risk-free rate and WACC.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Decimal } from "../src/calc/decimal.js";
import { annualise, COMCOM_AIRPORTS, interpolatedYield, waccBuildUp } from "../src/calc/wacc.js";
import { parseCsv } from "../src/inputs/csv.js";
import { readRbnzB2 } from "../src/inputs/rbnz.js";
import { bundledAppState } from "../src/app/southlake.js";
import { toModelState } from "../src/state/app.js";
import { modelNodes } from "../src/calc/registry.js";
import { COMCOM_SCENARIOS, INPUT_ROWS, monthlyWacc, readScenarios, scenarioColumns, scenarioTable, showResult, WACC_SCENARIOS, type InputKey } from "../src/app/waccScenarios.js";

const model: Record<InputKey, string> = { ...COMCOM_AIRPORTS, riskFree: "0.0414", percentile: "50" };
const csv = (text: string) => parseCsv(text);

describe("WACC scenario table (covers UI-WACC-003)", () => {
  it("puts this model first, then the Commission's IMs and draft amendment, then the file's scenarios", () => {
    const file = readScenarios(csv("Scenario,Parameter,Value\nPeer,Asset beta,0.70\nPeer,Leverage,0.25\n"));
    const cols = scenarioColumns(model, file);
    expect(cols.map((c) => c.scenario.name)).toEqual(["This model", "ComCom IMs (2023)", "ComCom draft amendment (2026)", "Peer"]);
    expect(COMCOM_SCENARIOS[1]!.inputs).toMatchObject({ assetBeta: "0.62", leverage: "0.29", standardError: "0.0202" });
    // The Commission's columns and the peer take this model's risk-free rate; the peer borrows everything it leaves out.
    expect(cols[1]!.borrowed).toEqual(["riskFree"]);
    expect(cols[3]!.borrowed).toEqual(INPUT_ROWS.map((r) => r.key).filter((k) => k !== "assetBeta" && k !== "leverage"));
    expect(cols[3]!.inputs.assetBeta).toBe("0.7");
    expect(cols[0]!.result!.postTax.toString()).toBe(waccBuildUp({ ...COMCOM_AIRPORTS, riskFree: "0.0414" }).postTax.toString());
    expect(showResult("postTax", cols[3]!)).toBe(`${waccBuildUp({ ...COMCOM_AIRPORTS, riskFree: "0.0414", assetBeta: "0.7", leverage: "0.25" }).postTax.times(100).toFixed(2)}%`);
  });

  it("shows a dash where a column cannot be worked out", () => {
    const cols = scenarioColumns({ ...model, riskFree: "" }, []);
    expect(cols.every((c) => c.result === null)).toBe(true);
    expect(showResult("vanilla", cols[0]!)).toBe("–");
  });

  it("gives the published AKL, CHC and WLG WACCs from their own inputs", () => {
    const cols = scenarioColumns(model, readScenarios(bundledAppState("ridgeway").sources[WACC_SCENARIOS]!.raw));
    const at = (name: string) => cols.find((c) => c.scenario.name === name)!;
    for (const [name, wacc] of [["AKL PSE4 (2022)", "8.73%"], ["WLG PSE5 (2024)", "8.61%"]] as const) {
      expect(showResult("postTax", at(name))).toBe(wacc);
      expect(showResult("stated", at(name))).toBe(wacc);
    }
    // CHC's published 6.65% rounds its cost of equity up (7.48%); the build-up from its inputs gives 6.64%.
    expect(showResult("postTax", at("CHC PSE4 (2022)"))).toBe("6.64%");
    expect(showResult("stated", at("CHC PSE4 (2022)"))).toBe("6.65%");
  });
});

describe("wacc_scenarios input file (covers UI-WACC-004)", () => {
  it("reads scenarios in file order, any case, rates as decimals, and the published WACC", () => {
    const list = readScenarios(csv("scenario,parameter,value\nB,risk-free rate,0.05\nA,TAMRP,0.075\nB,Published WACC,0.0861\nB,Percentile,67\n"));
    expect(list.map((s) => s.name)).toEqual(["B", "A"]);
    expect(list[0]).toEqual({ name: "B", source: "file", inputs: { riskFree: "0.05", percentile: "67" }, stated: "0.0861" });
  });

  it("names the row of an error", () => {
    expect(() => readScenarios(csv("Scenario,Parameter,Value\nA,Beta,1\n"))).toThrow(/row 2: "Beta" is not a WACC input/);
    expect(() => readScenarios(csv("Scenario,Parameter,Value\nA,TAMRP,7%\n"))).toThrow(/row 2: "7%" is not a number/);
    expect(() => readScenarios(csv("Scenario,Parameter,Value\n,TAMRP,0.07\n"))).toThrow(/row 2: no Scenario/);
    expect(() => readScenarios(csv("Scenario,Parameter,Value\nA,Percentile,60\n"))).toThrow(/Percentile must be one of/);
    expect(() => readScenarios(csv("Name,Value\nA,1\n"))).toThrow(/Scenario, Parameter and Value/);
  });

  it("never reaches the engine, and every bundled airport carries the reference scenarios", () => {
    for (const id of ["southlake", "ridgeway", "portcalder"] as const) {
      const state = bundledAppState(id);
      expect(readScenarios(state.sources[WACC_SCENARIOS]!.raw).map((s) => s.name)).toEqual(["Last pricing (illustrative)", "AKL PSE4 (2022)", "CHC PSE4 (2022)", "WLG PSE5 (2024)"]);
      expect(modelNodes(toModelState(state).model.datasets).map((n) => n.id)).not.toContain(`input:${WACC_SCENARIOS}`);
    }
  });
});

describe("WACC scenario export (covers UI-WACC-005)", () => {
  it("gives Item then each scenario, the inputs then the results, borrowed inputs marked", () => {
    const rows = scenarioTable(scenarioColumns(model, readScenarios(csv("Scenario,Parameter,Value\nPeer,Asset beta,0.7\nPeer,Published WACC,0.08\n"))));
    expect(rows[0]).toEqual(["Item", "This model", "ComCom IMs (2023)", "ComCom draft amendment (2026)", "Peer"]);
    expect(rows[1]).toEqual(["Risk-free rate", "4.14%", "4.14% (this model)", "4.14% (this model)", "4.14% (this model)"]);
    expect(rows.slice(1).map((r) => r[0])).toEqual([...INPUT_ROWS.map((r) => r.name), "Equity beta", "Cost of debt", "Cost of equity", "Vanilla WACC (mid-point)", "Post-tax WACC (mid-point)", "Vanilla WACC at the percentile", "Post-tax WACC at the percentile", "WACC as published"]);
    expect(rows.at(-1)).toEqual(["WACC as published", "–", "–", "–", "8.00%"]);
  });
});

describe("risk-free rate and WACC by month (covers UI-WACC-006)", () => {
  it("averages each month's annualised interpolated yield and prices the scenario's WACC on it", () => {
    const b2 = readRbnzB2(parseCsv(readFileSync(new URL("fixtures/rbnz-b2-sample.csv", import.meta.url), "utf8")));
    const points = monthlyWacc(b2.days, 5, model);
    expect(points.length).toBeGreaterThan(1);
    const first = points[0]!;
    const days = b2.days.filter((d) => d.date.startsWith(first.month)).map((d) => interpolatedYield(d.date, 5, d.bonds)).filter((y): y is Decimal => y !== null);
    const mean = days.reduce((s, y) => s.plus(annualise(y.dividedBy(100))), new Decimal(0)).dividedBy(days.length);
    expect(first.riskFree.toString()).toBe(mean.toString());
    expect(first.postTax!.toString()).toBe(waccBuildUp({ ...COMCOM_AIRPORTS, riskFree: mean.toString() }).postTaxAt.toString());
    expect(points.map((p) => p.month)).toEqual([...points.map((p) => p.month)].sort());
  });
});
