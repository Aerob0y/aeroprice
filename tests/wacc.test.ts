/** WACC calculator: risk-free rate from Reserve Bank bond yields, the Commission's build-up, and using it in the forecast. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Decimal } from "../src/calc/decimal.js";
import { buildingBlocksNode } from "../src/calc/nodes/buildingBlocks.js";
import { inputNode } from "../src/calc/nodes/inputs.js";
import { parameterLookup } from "../src/calc/parameters.js";
import { annualise, COMCOM_AIRPORTS, impliedRiskFree, interpolatedYield, isoBefore, riskFreeRate, waccBuildUp, waccChange, type WaccInputs } from "../src/calc/wacc.js";
import type { Table } from "../src/contracts/table.js";
import { parseCsv } from "../src/inputs/csv.js";
import { readRbnzB2 } from "../src/inputs/rbnz.js";
import { bundledAppState } from "../src/app/southlake.js";
import { topic } from "../src/app/story.js";
import { fyStart, RECORD, waccEdits, waccFromEdits } from "../src/app/wacc.js";
import { pricingPeriods, startingInputs } from "../src/app/components/WaccCalculator.js";
import { applyEdit, toModelState } from "../src/state/app.js";

/** Public Reserve Bank B2 data (nominal bonds only): October to December 2023 and April to June 2026. */
const sample = () => readRbnzB2(parseCsv(readFileSync(new URL("fixtures/rbnz-b2-sample.csv", import.meta.url), "utf8")));
const d = (s: string | Decimal) => new Decimal(s);

describe("risk-free rate from the Reserve Bank's B2 table", () => {
  it("reads only nominal government bonds, maturing on the 15th, and skips blanks (covers INP-RBNZ-001)", () => {
    const rows = [
      ["", "Cash rate", "Secondary market government bond closing yields", "Secondary market government bond closing yields", "Secondary market government bond closing yields", "Inflation indexed bond", "Swap rates close"],
      ["", "Official Cash Rate (OCR)", "5 year", "May 2030", "April 2031", "20 September 2030", "5 year"],
      ["Unit", "%pa", "%pa", "%", "%", "%", "%pa"],
      ["2026-06-29", "2.25", "3.9", "3.88", "", "1.6", "3.7"],
      ["2026-06-30", "2.25", "3.9", "3.90", "4.01", "1.6", "3.7"],
    ];
    const r = readRbnzB2(rows);
    expect(r.bonds).toEqual([{ label: "May 2030", maturity: "2030-05-15" }, { label: "April 2031", maturity: "2031-04-15" }]);
    expect(r.days).toEqual([
      { date: "2026-06-29", bonds: [{ maturity: "2030-05-15", yield: "3.88" }] },
      { date: "2026-06-30", bonds: [{ maturity: "2030-05-15", yield: "3.90" }, { maturity: "2031-04-15", yield: "4.01" }] },
    ]);
    expect(() => readRbnzB2([["Group", "Cash rate"], ["", "OCR"]])).toThrow(/not the Reserve Bank B2/);
    const s = sample();
    expect(s.bonds.length).toBeGreaterThan(10);
    expect(s.first).toBe("2023-10-02");
  });

  it("interpolates in days to exactly the term left (covers CALC-WACC-001)", () => {
    const bonds = [{ maturity: "2030-05-15", yield: "4" }, { maturity: "2031-05-15", yield: "5" }, { maturity: "2035-05-15", yield: "9" }];
    // 1 Jan 2031 is 231 of the 365 days from 15 May 2030 to 15 May 2031.
    expect(interpolatedYield("2026-01-01", 5, bonds)!.eq(d("4").plus(d("231").dividedBy(365)))).toBe(true);
    expect(interpolatedYield("2026-05-15", 5, bonds)!.eq(5)).toBe(true);
    expect(interpolatedYield("2024-01-01", 5, bonds)).toBeNull();
    expect(interpolatedYield("2031-01-01", 5, bonds)).toBeNull();
  });

  it("annualises each day and averages, rounded to 0.01% (covers CALC-WACC-002)", () => {
    expect(annualise(d("0.04")).eq("0.0404")).toBe(true);
    const days = [{ date: "2026-06-01", bonds: [{ maturity: "2031-06-01", yield: "4" }] }, { date: "2026-06-02", bonds: [{ maturity: "2031-06-02", yield: "5" }] }];
    const r = riskFreeRate(days, { waccDate: "2026-07-01", months: 3, termYears: 5 });
    // (0.0404 + 0.050625) / 2 = 0.0455125
    expect(r.exact.eq("0.0455125")).toBe(true);
    expect(r.rate.toString()).toBe("0.0455");
  });

  it("averages the whole months before the WACC date, and is close to the Commission's own (covers CALC-WACC-003)", () => {
    const s = sample();
    const jul26 = riskFreeRate(s.days, { waccDate: "2026-07-01", months: 3, termYears: 5 });
    expect([jul26.from, jul26.to, jul26.firstDay, jul26.lastDay]).toEqual(["2026-04-01", "2026-06-30", "2026-04-01", "2026-06-30"]);
    expect(jul26.provisional).toBe(false);
    // [2026] NZCC 30 has 4.16% and [2024] NZCC 6 has 5.03% from Bloomberg bid yields; the Reserve Bank's closing yields run 2 to 3 basis points lower.
    expect(jul26.rate.toString()).toBe("0.0414");
    expect(riskFreeRate(s.days, { waccDate: "2024-01-01", months: 3, termYears: 5 }).rate.toString()).toBe("0.05");
    const one = riskFreeRate(s.days, { waccDate: "2026-07-01", months: 1, termYears: 5 });
    expect(one.firstDay).toBe("2026-06-02"); // 1 June 2026 was a public holiday
    // A window past the data is provisional; one with no data is an error.
    const ahead = riskFreeRate(s.days, { waccDate: "2027-07-01", months: 3, termYears: 5 });
    expect([ahead.provisional, ahead.from, ahead.to, ahead.firstDay, ahead.lastDay, ahead.rate.toString()]).toEqual([true, "2026-03-31", "2026-06-30", "2026-04-01", "2026-06-30", "0.0414"]);
    expect(() => riskFreeRate(s.days, { waccDate: "2020-01-01", months: 3, termYears: 5 })).toThrow(/No bond yields/);
    expect(() => riskFreeRate([], { waccDate: "2020-01-01", months: 3, termYears: 5 })).toThrow(/no bond yields/);
    expect(isoBefore("2024-03-01")).toBe("2024-02-29");
    expect(isoBefore("2027-01-01")).toBe("2026-12-31");
  });
});

describe("the Commission's cost of capital build-up", () => {
  it("reproduces [2026] NZCC 30 and [2024] NZCC 6 (covers CALC-WACC-004)", () => {
    const a = waccBuildUp({ ...COMCOM_AIRPORTS, riskFree: "0.0416" });
    expect([a.equityBeta, a.costOfDebt, a.costOfEquity, a.vanilla, a.postTax].map(String)).toEqual(["0.87", "0.0522", "0.0909", "0.082", "0.0786"]);
    const wial = waccBuildUp({ ...COMCOM_AIRPORTS, riskFree: "0.0503", debtPremium: "0.0118" });
    expect([wial.costOfDebt, wial.costOfEquity, wial.vanilla, wial.postTax].map(String)).toEqual(["0.0641", "0.0971", "0.0895", "0.0854"]);
    // The draft 2026 amendment keeps the equity beta at 0.87.
    expect(waccBuildUp({ ...COMCOM_AIRPORTS, riskFree: "0.0416", assetBeta: "0.62", leverage: "0.29" }).equityBeta.toString()).toBe("0.87");
    expect(() => waccBuildUp({ ...COMCOM_AIRPORTS, riskFree: "0.0416", leverage: "1" })).toThrow(/Leverage/);
  });

  it("moves to a percentile by z x the standard error (covers CALC-WACC-005)", () => {
    const at75 = waccBuildUp({ ...COMCOM_AIRPORTS, riskFree: "0.0416", percentile: 75 });
    // 0.07860036 + 0.674 x 0.0169 = 0.08999096
    expect(at75.postTaxAt.toString()).toBe("0.09");
    expect(at75.postTax.toString()).toBe("0.0786");
    expect(waccBuildUp({ ...COMCOM_AIRPORTS, riskFree: "0.0416", percentile: 25 }).postTaxAt.toString()).toBe("0.0672");
    expect(() => waccBuildUp({ ...COMCOM_AIRPORTS, riskFree: "0.0416", percentile: 60 })).toThrow(/Percentile/);
  });
});

describe("notional interest in tax", () => {
  const run = (notional: string | null) => {
    const params: Table = {
      name: "input:parameters",
      columns: [
        { name: "Version", role: "dimension", type: "string" },
        { name: "FY", role: "dimension", type: "string" },
        { name: "Parameter", role: "dimension", type: "string" },
        { name: "Value", role: "fact", type: "decimal" },
      ],
      rows: [
        { Version: "Base", FY: "All years", Parameter: "WACC", Value: "0.08" },
        { Version: "Base", FY: "All years", Parameter: "Tax rate", Value: "0.28" },
        { Version: "Base", FY: "All years", Parameter: "Leverage", Value: "0.23" },
        { Version: "Base", FY: "All years", Parameter: "Cost of debt", Value: "0.05" },
        ...(notional === null ? [] : [{ Version: "Base", FY: "FY2028", Parameter: "Notional interest", Value: notional }]),
      ],
    };
    const roll = { Version: "Base", "End point": "Terminal", Opening: "1000", Depreciation: "50", Revaluation: "20", Closing: "970", "Opening gross": "1000", "Tax depreciation": "50" };
    return buildingBlocksNode.run({
      datasets: {},
      settings: {},
      nodes: {
        "allocated:opex": { name: "allocated:opex", columns: [], rows: [] },
        asset_totals: { name: "asset_totals", columns: [], rows: [{ ...roll, FY: "FY2028" }, { ...roll, FY: "FY2029" }] },
        "input:parameters": params,
        timegrid: { name: "timegrid", columns: [], rows: [{ fy: "FY2028" }, { fy: "FY2029" }] },
      },
    } as never);
  };

  it("leaves interest out of tax at 0, keeps it at 1 or with no row, and refuses other values (covers CALC-BB-004)", () => {
    const off = run("0").rows;
    expect(off.find((r) => r.FY === "FY2028")!.Interest).toBe("0");
    expect(off.find((r) => r.FY === "FY2029")!.Interest).toBe("11.5");
    // Tax at 0: 0.28 / 0.72 x (80 - 20) exactly.
    expect(d(String(off.find((r) => r.FY === "FY2028")!.Tax)).eq(d("0.28").dividedBy("0.72").times(60))).toBe(true);
    expect(run("1").rows.find((r) => r.FY === "FY2028")!.Interest).toBe("11.5");
    expect(run(null).rows.find((r) => r.FY === "FY2028")!.Interest).toBe("11.5");
    expect(() => run("2")).toThrow(/Notional interest must be 0 or 1/);
  });
});

describe("the WACC calculator step", () => {
  it("opens the WACC tab, finds the periods and starts from the Commission's or the version's own inputs (covers UI-WACC-001)", () => {
    expect(topic("wacc").steps[0]!.short).toBe("WACC scenarios");
    const periods: Table = { name: "periods", columns: [], rows: [{ FY: "FY2027", Period: null }, { FY: "FY2028", Period: "P1" }, { FY: "FY2029", Period: "P1" }, { FY: "FY2030", Period: "P2" }] };
    expect(pricingPeriods(periods)).toEqual([{ name: "P1", fys: [2028, 2029] }, { name: "P2", fys: [2030] }]);
    const params: Table = {
      name: "input:parameters",
      columns: [],
      rows: [
        { Version: "Base", FY: "All years", Parameter: "Tax rate", Value: "0.28" },
        { Version: "Base", FY: "All years", Parameter: "Leverage", Value: "0.41" },
        { Version: "Board", FY: "FY2028", Parameter: RECORD.riskFree, Value: "0.0414" },
        { Version: "Board", FY: "FY2028", Parameter: RECORD.assetBeta, Value: "0.62" },
        { Version: "Board", FY: "FY2028", Parameter: "Leverage", Value: "0.29" },
      ],
    };
    const base = startingInputs(params, "Base", 2028);
    // No record rows: the Commission's parameters, the version's own tax rate, and no risk-free rate until one is loaded.
    expect(base).toMatchObject({ riskFree: "", leverage: "23", assetBeta: "0.67", debtPremium: "0.86", corporateTax: "28", percentile: "50" });
    expect(startingInputs(params, "Board", 2028)).toMatchObject({ riskFree: "4.14", leverage: "29", assetBeta: "0.62" });
  });

  it("writes the WACC into the version's period, in place, without moving other years or child versions (covers UI-WACC-002)", () => {
    const app = bundledAppState("southlake");
    const inputs: WaccInputs = { ...COMCOM_AIRPORTS, riskFree: "0.0414" };
    const result = waccBuildUp(inputs);
    const fys = [2028, 2029, 2030, 2031, 2032];
    const edits = waccEdits(app, "Base", fys, inputs, result, "post-tax", 6);
    const once = edits.reduce((s, e) => applyEdit(s, e, "2026-12-12T00:00:00Z"), app);
    const next = toModelState(once);
    expect(Object.values(next.status).flatMap((s) => s.issues.filter((i) => i.level === "error"))).toEqual([]);
    // As the engine sees it: Base's period at the new WACC, FY2027 and Board unchanged.
    const lookup = (state: typeof app) => {
      const { model } = toModelState(state);
      return parameterLookup(inputNode("parameters", true).run({ datasets: model.datasets, nodes: {}, settings: model.settings } as never) as Table);
    };
    const was = lookup(app), now = lookup(once);
    expect(now.need("Base", "FY2028", "WACC").toString()).toBe(result.postTaxAt.toString());
    expect(now.need("Base", "FY2032", "WACC").toString()).toBe(result.postTaxAt.toString());
    expect(now.need("High pax", "FY2030", "WACC").toString()).toBe(result.postTaxAt.toString());
    expect(now.need("Base", "FY2027", "WACC").toString()).toBe(was.need("Base", "FY2027", "WACC").toString());
    for (const fy of ["FY2027", "FY2028", "FY2032"]) {
      expect(now.need("Board", fy, "WACC").toString()).toBe(was.need("Board", fy, "WACC").toString());
      expect(now.need("Washup", fy, "WACC").toString()).toBe(was.need("Washup", fy, "WACC").toString());
    }
    const raw = once.sources.parameters!.raw;
    const rows = raw.slice(1).map((r) => ({ Version: r[0], Date: r[1], Parameter: r[2], Value: r[3] }));
    const at = (v: string, date: string, p: string) => rows.filter((r) => r.Version === v && r.Date === date && r.Parameter === p).map((r) => r.Value);
    for (const fy of fys) {
      expect(at("Base", fyStart(fy, 6), "WACC")).toEqual([result.postTaxAt.toString()]);
      expect(at("Base", fyStart(fy, 6), "Notional interest")).toEqual(["0"]);
      expect(at("Base", fyStart(fy, 6), "Leverage")).toEqual(["0.23"]);
      // Board sets its own WACC undated, so it keeps it as dated rows; it has no Leverage of its own, so it follows Base.
      expect(at("Board", fyStart(fy, 6), "WACC")).toEqual(["0.0715"]);
      expect(at("Board", fyStart(fy, 6), "Leverage")).toEqual([]);
    }
    expect(at("Base", "2027-07-01", RECORD.riskFree)).toEqual(["0.0414"]);
    expect(at("Base", "2028-07-01", RECORD.riskFree)).toEqual([]);
    expect(at("Base", "", "WACC")).toEqual(["0.0742"]);
    // Again with vanilla: the same rows change in place, nothing is added.
    const again = waccEdits(once, "Base", fys, inputs, result, "vanilla", 6);
    expect(again.every((e) => e.kind === "setCell")).toBe(true);
    const twice = again.reduce((s, e) => applyEdit(s, e, "2026-12-12T00:00:00Z"), once);
    expect(twice.sources.parameters!.raw.length).toBe(raw.length);
    const rows2 = twice.sources.parameters!.raw.slice(1);
    expect(rows2.filter((r) => r[0] === "Base" && r[1] === "2027-07-01" && r[2] === "WACC").map((r) => r[3])).toEqual([result.vanillaAt.toString()]);
    expect(rows2.filter((r) => r[0] === "Base" && r[1] === "2027-07-01" && r[2] === "Notional interest").map((r) => r[3])).toEqual(["1"]);
    expect(() => waccEdits(app, "Base", [], inputs, result, "post-tax", 6)).toThrow(/pricing period/);
  });

  it("sets a pricing's WACC from a chosen year to the last, leaving earlier years and own-WACC children (covers UI-OPT-004)", () => {
    const app = bundledAppState("southlake");
    const lookup = (state: typeof app) => {
      const { model } = toModelState(state);
      return parameterLookup(inputNode("parameters", true).run({ datasets: model.datasets, nodes: {}, settings: model.settings } as never) as Table);
    };
    const once = waccFromEdits(app, "Base", "0.0829", 2029, 2032, 6).reduce((s, e) => applyEdit(s, e, "2026-12-17T00:00:00Z"), app);
    const was = lookup(app), now = lookup(once);
    expect(now.need("Base", "FY2029", "WACC").toString()).toBe("0.0829");
    expect(now.need("Base", "FY2032", "WACC").toString()).toBe("0.0829");
    expect(now.need("Base", "FY2028", "WACC").toString()).toBe(was.need("Base", "FY2028", "WACC").toString());
    expect(now.need("Board", "FY2030", "WACC").toString()).toBe(was.need("Board", "FY2030", "WACC").toString());
    expect(() => waccFromEdits(app, "Base", "eight", 2029, 2032, 6)).toThrow(/not a rate/);
    expect(() => waccFromEdits(app, "Base", "0.08", 2033, 2032, 6)).toThrow(/last year/);
  });
});

describe("WACC what-ifs", () => {
  const base: WaccInputs = { ...COMCOM_AIRPORTS, riskFree: "0.0423" };
  it("finds the risk-free rate a WACC implies, both bases, which builds back up to that WACC (covers CALC-WACC-006)", () => {
    for (const basis of ["post-tax", "vanilla"] as const) {
      const r = waccBuildUp(base);
      const w = basis === "post-tax" ? r.postTaxAt : r.vanillaAt;
      const { riskFree: _rf, ...rest } = base;
      const rf = impliedRiskFree(rest, w.toString(), basis);
      expect(rf.minus("0.0423").abs().lt("0.0001")).toBe(true);
      const again = waccBuildUp({ ...base, riskFree: rf.toString() });
      expect((basis === "post-tax" ? again.postTaxAt : again.vanillaAt).toString()).toBe(w.toString());
    }
    expect(() => impliedRiskFree({ ...COMCOM_AIRPORTS, leverage: "1" }, "0.07", "post-tax")).toThrow(/Leverage/);
  });

  it("moves the WACC by what one build-up input changes, leverage moving the equity beta too (covers CALC-NAMED-002)", () => {
    const d = waccChange(base, "assetBeta", "0.60", "post-tax");
    const by = waccBuildUp({ ...base, assetBeta: "0.60" }).postTaxAt.minus(waccBuildUp(base).postTaxAt);
    expect(d.toString()).toBe(by.toString());
    expect(d.isNegative()).toBe(true);
    expect(waccChange(base, "assetBeta", base.assetBeta, "post-tax").isZero()).toBe(true);
    expect(waccChange(base, "leverage", "0.30", "vanilla").toString()).toBe(waccBuildUp({ ...base, leverage: "0.30" }).vanillaAt.minus(waccBuildUp(base).vanillaAt).toString());
  });
});
