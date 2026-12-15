/** Escalators: named indices that grow opex, extend traffic and other revenue, and revalue assets (CALC-ESC, CALC-EXT). */
import { describe, expect, it } from "vitest";
import type { ModelState } from "../src/contracts/state.js";
import type { Column, Table } from "../src/contracts/table.js";
import { Decimal } from "../src/calc/decimal.js";
import { escalatorLookup } from "../src/calc/escalators.js";
import { ASSET_ROLL } from "../src/calc/nodes/assetRoll.js";
import { ESCALATOR_RATES } from "../src/calc/nodes/escalatorRates.js";
import { extendEscalator } from "../src/calc/nodes/extend.js";
import { HORIZON_CHECKS } from "../src/calc/nodes/horizonChecks.js";
import { inputNodeId } from "../src/calc/nodes/inputs.js";
import { OPEX_FORECAST } from "../src/calc/nodes/opexForecast.js";
import { PRICES } from "../src/calc/nodes/prices.js";
import { parameterLookup } from "../src/calc/parameters.js";
import { modelNodes } from "../src/calc/registry.js";
import { Engine } from "../src/engine/engine.js";
import { southlakeState } from "./southlake.js";

const d = (v: unknown) => new Decimal(String(v));
const col = (name: string, role: Column["role"] = "dimension", type: Column["type"] = "string"): Column => ({ name, role, type });

const params: Table = {
  name: "input:parameters",
  columns: [col("Version"), col("FY"), col("Parameter"), col("Value", "fact", "decimal")],
  rows: [
    { Version: "Base", FY: "All years", Parameter: "WACC", Value: "0.07" },
    { Version: "Base", FY: "FY2027", Parameter: "CPI", Value: "0.03" },
    { Version: "Base", FY: "FY2028", Parameter: "CPI", Value: "0.025" },
  ],
};
const traffic: Table = {
  name: "input:traffic",
  columns: [col("Version"), col("FY"), col("Market"), col("Passengers", "fact", "integer"), col("Movements", "fact", "integer")],
  rows: [
    { Version: "Base", FY: "FY2026", Market: "Domestic", Passengers: 800, Movements: 10 },
    { Version: "Base", FY: "FY2026", Market: "International", Passengers: 200, Movements: 4 },
    { Version: "Base", FY: "FY2027", Market: "Domestic", Passengers: 840, Movements: 10 },
    { Version: "Base", FY: "FY2027", Market: "International", Passengers: 250, Movements: 5 },
  ],
};
const file = (rows: Table["rows"]): Table => ({ name: "input:escalators", columns: [col("FY"), col("Escalator"), col("Rate", "fact", "decimal"), ...(rows.some((r) => "Version" in r) ? [col("Version")] : [])], rows });

describe("escalator names (covers CALC-ESC-001)", () => {
  const esc = escalatorLookup(parameterLookup(params), undefined, traffic);
  it("reads Flat, a rate, CPI and traffic measures, filtered by any column's value, and compounds parts joined by x", () => {
    expect(esc.factor("Flat", "Base", 2027).toString()).toBe("1");
    expect(esc.rate("2%", "Base", 2027).toString()).toBe("0.02");
    expect(esc.rate("-1.5%", "Base", 2027).toString()).toBe("-0.015");
    expect(esc.rate("CPI", "Base", 2027).toString()).toBe("0.03");
    // CPI holds its last dated rate (CALC-PAR-002).
    expect(esc.rate("CPI", "Base", 2030).toString()).toBe("0.025");
    expect(esc.factor("Passengers", "Base", 2027).toString()).toBe("1.09");
    expect(esc.rate("Passengers: International", "Base", 2027).toString()).toBe("0.25");
    expect(esc.rate("movements: domestic", "Base", 2027).toString()).toBe("0");
    expect(esc.factor("Passengers x CPI", "Base", 2027).equals(d("1.09").times("1.03"))).toBe(true);
    expect(esc.factor("Passengers: International x 2%", "Base", 2027).equals(d("1.25").times("1.02"))).toBe(true);
    expect(esc.rate("Passengers x CPI", "Base", 2027).equals(d("1.09").times("1.03").minus(1))).toBe(true);
    // The opex forecast's older methods are escalators.
    expect(esc.factor("pax_cpi", "Base", 2027).toString()).toBe(esc.factor("Passengers x CPI", "Base", 2027).toString());
    expect(esc.factor("cpi", "Base", 2027).toString()).toBe("1.03");
    expect(esc.factor("flat", "Base", 2027).toString()).toBe("1");
    // Constant is another name for Flat: an index that stays at 1.
    expect(esc.factor("Constant", "Base", 2027).toString()).toBe("1");
    expect(esc.rate("constant x CPI", "Base", 2027).toString()).toBe("0.03");
    expect(esc.usesTraffic("Passengers x CPI")).toBe(true);
    expect(esc.usesTraffic("CPI x 1%")).toBe(false);
  });
  it("refuses an unknown name, and traffic where it cannot be used or has no years", () => {
    expect(() => esc.factor("Floorspace", "Base", 2027)).toThrow(/"Floorspace" is not an escalator/);
    expect(() => esc.factor("Passengers", "Base", 2028)).toThrow(/escalator "Passengers": Base has no Passengers in FY2028/);
    const noTraffic = escalatorLookup(parameterLookup(params), undefined, undefined, ["Passengers"]);
    expect(noTraffic.usesTraffic("Passengers")).toBe(true);
    expect(() => noTraffic.factor("Passengers", "Base", 2027)).toThrow(/grows with traffic, which cannot be used here/);
  });
});

describe("the escalators file (covers CALC-ESC-002)", () => {
  it("gives a dated rate for its year, else the undated rate, else holds the last dated rate", () => {
    const esc = escalatorLookup(parameterLookup(params), file([
      { FY: "FY2027", Escalator: "Floorspace", Rate: "0.05" },
      { FY: "FY2029", Escalator: "Floorspace", Rate: "0.01" },
      { FY: "All years", Escalator: "Insurance", Rate: "0.04" },
      { FY: "FY2028", Escalator: "Insurance", Rate: "0.1" },
    ]), undefined);
    expect(esc.defined).toEqual(["Floorspace", "Insurance"]);
    expect(esc.rate("Floorspace", "Base", 2027).toString()).toBe("0.05");
    expect(esc.rate("Floorspace", "Base", 2028).toString()).toBe("0.05");
    expect(esc.rate("Floorspace", "Base", 2031).toString()).toBe("0.01");
    expect(esc.rate("Insurance", "Base", 2028).toString()).toBe("0.1");
    expect(esc.rate("Insurance", "Base", 2030).toString()).toBe("0.04");
    expect(esc.factor("Floorspace x CPI", "Base", 2027).equals(d("1.05").times("1.03"))).toBe(true);
    expect(() => esc.rate("Floorspace", "Base", 2026)).toThrow(/Floorspace has no rate for Base in FY2026 or before/);
  });
  it("keeps a version's own rates to that version, and refuses built-in names, names with x, and rows without a rate", () => {
    const esc = escalatorLookup(parameterLookup(params), file([
      { Version: "Base", FY: "All years", Escalator: "Floorspace", Rate: "0.02" },
      { Version: "High", FY: "All years", Escalator: "Floorspace", Rate: "0.06" },
    ]), undefined);
    expect(esc.rate("Floorspace", "Base", 2027).toString()).toBe("0.02");
    expect(esc.rate("Floorspace", "High", 2027).toString()).toBe("0.06");
    const bad = (rows: Table["rows"]) => () => escalatorLookup(parameterLookup(params), file(rows), traffic);
    expect(bad([{ FY: "All years", Escalator: "CPI", Rate: "0.02" }])).toThrow(/built-in escalator name/);
    expect(bad([{ FY: "All years", Escalator: "Passengers", Rate: "0.02" }])).toThrow(/built-in escalator name/);
    expect(bad([{ FY: "All years", Escalator: "A x B", Rate: "0.02" }])).toThrow(/" x "/);
    expect(bad([{ FY: "All years", Escalator: "Floorspace", Rate: null }])).toThrow(/Floorspace has a row with no Rate/);
    expect(bad([{ FY: "All years", Escalator: "", Rate: "0.1" }])).toThrow(/needs an Escalator name/);
  });
});

/** Southlake run to FY2034, with a second pricing period over the added years. */
function longState(settings: Record<string, string> = {}): ModelState {
  const s = southlakeState();
  s.settings = { ...s.settings, lastFY: 2034, pricingPeriods: "PSE4: FY2028-FY2032; PSE5: FY2033-FY2034", ...settings };
  return s;
}
const run = (s: ModelState) => {
  const e = new Engine(modelNodes(s.datasets));
  return { e, report: e.run(s) };
};
const pax = (e: Engine, fy: string, version = "Base") => e.result(inputNodeId("traffic")).rows.filter((r) => r.Version === version && r.FY === fy);

describe("extending traffic and other revenue past their last year (covers CALC-EXT-001)", () => {
  it("leaves traffic as it is with None, so opex growing with passengers stops the run", () => {
    const { e, report } = run(longState({ extendTraffic: "None" }));
    expect(pax(e, "FY2033")).toEqual([]);
    expect(String(report.errors[OPEX_FORECAST])).toMatch(/pool \w+ grows with (pax_cpi|Passengers x CPI), but escalator "(pax_cpi|Passengers x CPI)": Base has no Passengers in FY2033/);
  });

  it("grows each priced version's last-year traffic lines by the escalator, whole numbers each year, to lastFY", () => {
    const { e, report } = run(longState({ extendTraffic: "2%" }));
    expect(report.errors).toEqual({});
    const last = pax(e, "FY2032");
    expect(last.length).toBeGreaterThan(0);
    const next = pax(e, "FY2033");
    expect(next.length).toBe(last.length);
    for (const r of next) {
      const same = (x: Table["rows"][number]) => ["Airline", "Market", "Aircraft", "Weight band", "Time band"].every((c) => x[c] === r[c]);
      expect(last.filter(same).length).toBe(1);
      const before = last.find(same)!;
      for (const f of ["Passengers", "Movements", "MCTOW"]) {
        expect(r[f]).toBe(d(before[f]).times("1.02").toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber());
        expect(Number.isInteger(r[f])).toBe(true);
      }
    }
    expect(pax(e, "FY2034").length).toBe(last.length);
    expect(pax(e, "FY2035")).toEqual([]);
    // Only priced versions (with a WACC) are extended: Actuals keeps its own years.
    expect(pax(e, "FY2033", "Actuals")).toEqual([]);
    // Opex now grows with the extended passengers, and the model prices to FY2034.
    expect(e.result(OPEX_FORECAST).rows.some((r) => r.Version === "Base" && r.FY === "FY2034")).toBe(true);
    expect(e.result(PRICES).rows.some((r) => r.Version === "Base" && r.FY === "FY2034")).toBe(true);
    expect(report.warnings[HORIZON_CHECKS] ?? []).toEqual([]);
    // Years with traffic rows are never changed.
    const plain = run(southlakeState()).e;
    expect(pax(e, "FY2032")).toEqual(pax(plain, "FY2032"));
  });

  it("extends other revenue by any escalator, traffic ones included", () => {
    const { e, report } = run(longState({ extendTraffic: "CPI", extendOtherRevenue: "Passengers x CPI" }));
    expect(report.errors).toEqual({});
    const rev = e.result(inputNodeId("other_revenue")).rows.filter((r) => r.Version === "Base" && r.Line === "Airline leases");
    const at = (fy: string) => d(rev.find((r) => r.FY === fy)!.Amount);
    const total = (fy: string) => pax(e, fy).reduce((s, r) => s.plus(String(r.Passengers)), new Decimal(0));
    const cpi = parameterLookup(e.result(inputNodeId("parameters"))).need("Base", "FY2033", "CPI");
    expect(at("FY2033").equals(at("FY2032").times(total("FY2033").dividedBy(total("FY2032"))).times(cpi.plus(1)))).toBe(true);
  });

  it("changes nothing when the setting is blank (results as before)", () => {
    const plain = run(southlakeState()).e;
    const blank = southlakeState();
    blank.settings = { ...blank.settings, extendTraffic: "", extendOtherRevenue: "" };
    const e = run(blank).e;
    expect(e.result(inputNodeId("traffic")).rows).toEqual(plain.result(inputNodeId("traffic")).rows);
    expect(e.result(PRICES).rows).toEqual(plain.result(PRICES).rows);
  });
});

describe("extension errors (covers CALC-EXT-002)", () => {
  it("refuses to extend traffic by an escalator that grows with traffic, or by an unknown escalator", () => {
    expect(String(run(longState({ extendTraffic: "Passengers" })).report.errors[inputNodeId("traffic")])).toMatch(/traffic cannot be extended by "Passengers", which grows with traffic/);
    expect(String(run(longState({ extendTraffic: "Floorspace" })).report.errors[inputNodeId("traffic")])).toMatch(/"Floorspace" is not an escalator/);
  });
});

describe("opex pools grow by any escalator (covers CALC-ESC-003)", () => {
  it("takes an escalator as a pool's Method, and the opexEscalator setting for pools not listed", () => {
    const s = longState({ extendTraffic: "1%", opexEscalator: "CPI" });
    s.datasets.escalators = {
      name: "escalators",
      columns: [col("Date", "date", "date"), col("Escalator"), col("Rate", "fact", "decimal")],
      rows: [{ Date: null, Escalator: "Floorspace", Rate: "0.04" }],
    };
    s.datasets.opex_forecast = { ...s.datasets.opex_forecast!, rows: [{ Pool: "Airfield", From: "", Method: "Movements x CPI" }, { Pool: "Floorplate", From: "", Method: "Floorspace" }] };
    const { e, report } = run(s);
    expect(report.errors).toEqual({});
    const p = parameterLookup(e.result(inputNodeId("parameters")));
    const cpi = p.need("Base", "FY2033", "CPI").plus(1);
    const opex = (pool: string, fy: string) => e.result(OPEX_FORECAST).rows.filter((r) => r.Version === "Base" && r.Pool === pool && r.FY === fy).reduce((t, r) => t.plus(String(r.Amount)), new Decimal(0));
    const mov = (fy: string) => pax(e, fy).reduce((t, r) => t.plus(String(r.Movements)), new Decimal(0));
    expect(opex("Airfield", "FY2033").minus(opex("Airfield", "FY2032").times(mov("FY2033").dividedBy(mov("FY2032"))).times(cpi)).abs().lt("1e-20")).toBe(true);
    expect(opex("Floorplate", "FY2033").minus(opex("Floorplate", "FY2032").times("1.04")).abs().lt("1e-20")).toBe(true);
    // Corporate is not listed: it follows opexEscalator, CPI.
    expect(opex("Corporate", "FY2033").minus(opex("Corporate", "FY2032").times(cpi)).abs().lt("1e-20")).toBe(true);
  });
});

describe("revaluation where no rate is given (covers CALC-ESC-004)", () => {
  it("follows the revaluationEscalator setting in place of CPI, where traffic escalators are not available", () => {
    const plain = run(southlakeState()).e;
    const s = southlakeState();
    s.settings = { ...s.settings, revaluationEscalator: "3%" };
    const { e, report } = run(s);
    expect(report.errors).toEqual({});
    const revalued = e.result(ASSET_ROLL).rows.filter((r) => r.Version === "Base" && r.FY === "FY2030" && !d(r.Revaluation).isZero());
    expect(revalued.length).toBeGreaterThan(0);
    for (const r of revalued) expect(d(r.Revaluation).equals(d(r.Opening ?? r["Opening value"]).times("0.03"))).toBe(true);
    expect(e.result(PRICES).rows).not.toEqual(plain.result(PRICES).rows);
    s.settings = { ...s.settings, revaluationEscalator: "Passengers" };
    expect(String(run(s).report.errors[ASSET_ROLL])).toMatch(/"Passengers" is not an escalator/);
  });
});

describe("escalator rates (covers CALC-ESC-005)", () => {
  it("lists Flat, CPI, each traffic measure, Passengers x CPI, the file's escalators and those in use, by priced version and year, blank where unknown", () => {
    const s = longState({ extendOtherRevenue: "5%", extendTraffic: "None" });
    const { e } = run(s);
    const rows = e.result(ESCALATOR_RATES).rows.filter((r) => r.Version === "Base");
    expect([...new Set(rows.map((r) => r.Escalator))]).toEqual(["Flat", "CPI", "Passengers", "Movements", "MCTOW", "Passengers x CPI", "5%"]);
    const at = (name: string, fy: string) => rows.find((r) => r.Escalator === name && r.FY === fy)!.Rate;
    expect(at("Flat", "FY2030")).toBe("0");
    expect(at("CPI", "FY2028")).toBe("0.023");
    expect(at("5%", "FY2030")).toBe("0.05");
    // No traffic after FY2032 here, so passenger growth is blank, not an error.
    expect(at("Passengers", "FY2033")).toBeNull();
    expect(rows.some((r) => r.FY === "FY2026")).toBe(false);
  });
});

describe("horizon warnings say how to extend (covers CALC-HOR-003)", () => {
  it("warns when a priced version's traffic stops before the last priced year, and says which setting extends it", () => {
    const s = longState({ opexEscalator: "CPI", extendTraffic: "None" });
    s.datasets.opex_forecast = { ...s.datasets.opex_forecast!, rows: [] };
    const w = run(s).report.warnings[HORIZON_CHECKS] ?? [];
    expect(w).toContain("The traffic for Base stops in FY2032, before the last priced year FY2034. Set Settings > Traffic past its last year grows with, e.g. CPI, 2% or an escalator from the escalators file");
    expect(w.some((x) => x.startsWith("The opex for Base"))).toBe(false);
  });
});

describe("forecasts reach the last model year by default (covers CALC-EXT-003)", () => {
  it("holds traffic flat and grows other revenue by passengers x CPI when no setting is given; None turns it off", () => {
    const { e, report } = run(longState());
    expect(report.errors).toEqual({});
    const facts = (rows: Table["rows"]) => rows.map((r) => [r.Airline, r.Market, r.Aircraft, r.Passengers, r.Movements, r.MCTOW]);
    expect(facts(pax(e, "FY2034"))).toEqual(facts(pax(e, "FY2032")));
    const other = (fy: string) => e.result(inputNodeId("other_revenue")).rows.filter((r) => r.Version === "Base" && r.FY === fy);
    expect(other("FY2034").length).toBe(other("FY2032").length);
    expect(other("FY2034").length).toBeGreaterThan(0);
    expect(extendEscalator("other_revenue", "", false)).toEqual({ escalator: "CPI", byDefault: true });
    expect(extendEscalator("traffic", " none ", true)).toEqual({ escalator: "", byDefault: false });
    expect(extendEscalator("traffic", "2%", true)).toEqual({ escalator: "2%", byDefault: false });
    const off = run(longState({ extendTraffic: "None", extendOtherRevenue: "None", opexEscalator: "CPI" })).e;
    expect(pax(off, "FY2033")).toEqual([]);
  });
});
