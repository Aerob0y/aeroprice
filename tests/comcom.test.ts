/** ComCom alignment checks and earlier treatments (spec CALC-SPLIT, CALC-CC). Southlake Regional only. */
import { describe, expect, it } from "vitest";
import { Decimal } from "../src/calc/decimal.js";
import { COMCOM_CHECKS, xirr } from "../src/calc/nodes/comcomChecks.js";
import { ASSET_ROLL } from "../src/calc/nodes/assetRoll.js";
import { PERIODS } from "../src/calc/nodes/periods.js";
import { PRICES } from "../src/calc/nodes/prices.js";
import { modelNodes } from "../src/calc/registry.js";
import { parseEarlier, settingAt } from "../src/calc/settings.js";
import type { ModelState, SettingValue } from "../src/contracts/state.js";
import { Engine } from "../src/engine/engine.js";
import { southlakeState } from "./southlake.js";

const TWO_PERIODS = "P1: FY2027-FY2028; P2: FY2029-FY2032";

function run(settings: Record<string, SettingValue> = {}, edit?: (s: ModelState) => void) {
  const base = southlakeState();
  const state = { ...base, settings: { ...base.settings, ...settings } };
  edit?.(state);
  const engine = new Engine(modelNodes(state.datasets));
  const report = engine.run(state);
  return { engine, report };
}
const checks = (engine: Engine, version = "Base") => engine.result(COMCOM_CHECKS).rows.filter((r) => r.Version === version);
const check = (engine: Engine, period: string, id: string, version = "Base") => checks(engine, version).find((r) => r.Period === period && r.Check === id)!;
const addParam = (state: ModelState, parameter: string, value: string, date: string | null = null) => {
  const wacc = state.datasets.parameters!.rows.find((r) => r.Version === "Base" && r.Parameter === "WACC")!;
  state.datasets.parameters!.rows.push({ ...wacc, Date: date, Parameter: parameter, Value: value });
};

describe("earlier treatments", () => {
  it("reads an earlier treatment by year, earliest first, and rejects bad forms (covers CALC-SPLIT-001)", () => {
    const s = { cashFlowTiming: "days", cashFlowTimingEarlier: "end-year to FY2027; mid-year to FY2032", revenueDaysBeforeYearEnd: 148, revenueDaysBeforeYearEndEarlier: "120 to FY2030" };
    expect(settingAt(s, "cashFlowTiming", 2026)).toBe("end-year");
    expect(settingAt(s, "cashFlowTiming", 2027)).toBe("end-year");
    expect(settingAt(s, "cashFlowTiming", 2028)).toBe("mid-year");
    expect(settingAt(s, "cashFlowTiming", 2033)).toBe("days");
    expect(settingAt(s, "revenueDaysBeforeYearEnd", 2030)).toBe(120);
    expect(settingAt({ cashFlowTiming: "days", cashFlowTimingEarlier: "" }, "cashFlowTiming", 2000)).toBe("days");
    expect(() => parseEarlier({ cashFlowTimingEarlier: "mid-year until 2032" }, "cashFlowTiming")).toThrow(/should look like/);
    expect(() => parseEarlier({ cashFlowTimingEarlier: "mid-year to FY2032; end-year to FY2030" }, "cashFlowTiming")).toThrow(/earliest first/);
    expect(run({ cashFlowTimingEarlier: "weekly to FY2028" }).report.errors[PERIODS]).toMatch(/cashFlowTiming must be/);
    expect(run({ firstYearDepreciationEarlier: "sometimes to FY2028" }).report.errors[ASSET_ROLL]).toMatch(/firstYearDepreciation must be/);
  });

  it("prices each period on the timing in force in its first year (covers CALC-SPLIT-002)", () => {
    const split = run({ pricingPeriods: TWO_PERIODS, cashFlowTiming: "days", cashFlowTimingEarlier: "mid-year to FY2028" }).engine;
    const mid = run({ pricingPeriods: TWO_PERIODS, cashFlowTiming: "mid-year" }).engine;
    const days = run({ pricingPeriods: TWO_PERIODS, cashFlowTiming: "days" }).engine;
    const timing = Object.fromEntries(split.result(PERIODS).rows.filter((r) => r.Period).map((r) => [r.FY, r["Cash-flow timing"]]));
    expect(timing).toMatchObject({ FY2027: "mid-year", FY2028: "mid-year", FY2029: "days (148 revenue, 182 expenditure)" });
    const price = (e: Engine, period: string) => e.result(PRICES).rows.filter((r) => r.Period === period).map((r) => [r.Version, r.FY, r.Charge, r.Price]);
    expect(price(split, "P1")).toEqual(price(mid, "P1"));
    expect(price(split, "P2")).toEqual(price(days, "P2"));
    // A split to the same value changes nothing.
    const same = run({ pricingPeriods: TWO_PERIODS, cashFlowTiming: "days", cashFlowTimingEarlier: "days to FY2028" }).engine;
    expect(same.result(PRICES).rows).toEqual(days.result(PRICES).rows);
  });

  it("depreciates capex under the convention in force in its commissioning year (covers CALC-SPLIT-003)", () => {
    const roll = (s: Record<string, SettingValue>) => run(s).engine.result(ASSET_ROLL).rows.filter((r) => r.Source === "Capital plan");
    const next = roll({});
    const full = roll({ firstYearDepreciation: "full-year" });
    const split = roll({ firstYearDepreciationEarlier: "full-year to FY2028" });
    const key = (r: (typeof next)[number]) => JSON.stringify([r.Version, r.FY, r.Asset, r["Asset class"], r.Pool]);
    const dep = (rows: typeof next) => new Map(rows.map((r) => [key(r), String(r.Depreciation)]));
    const [n, f, s] = [dep(next), dep(full), dep(split)];
    // A line commissioned by FY2028 follows full-year; a later one follows next-year.
    const commissioned = new Map<string, number>();
    for (const r of next) {
      const line = JSON.stringify([r.Version, r.Asset, r["Asset class"], r.Pool]);
      if (new Decimal(String(r.Additions)).gt(0) && !commissioned.has(line)) commissioned.set(line, Number(String(r.FY).slice(2)));
    }
    let early = 0;
    let late = 0;
    for (const r of next) {
      const when = commissioned.get(JSON.stringify([r.Version, r.Asset, r["Asset class"], r.Pool]));
      if (when === undefined) continue;
      const k = key(r);
      if (when <= 2028) { expect(s.get(k)).toBe(f.get(k)); early++; } else { expect(s.get(k)).toBe(n.get(k)); late++; }
    }
    expect(early).toBeGreaterThan(0);
    expect(late).toBeGreaterThan(0);
  });
});

describe("ComCom checks on Southlake", () => {
  it("gives checks CC-01 to CC-09 per priced version and period, naming the earlier setting where it applies (covers CALC-CC-001)", () => {
    const { engine, report } = run({ pricingPeriods: TWO_PERIODS, cashFlowTiming: "days", cashFlowTimingEarlier: "mid-year to FY2028" });
    expect(report.errors).toEqual({});
    const rows = checks(engine);
    expect(rows.map((r) => `${r.Period} ${r.Check}`)).toEqual(["P1", "P2"].flatMap((p) => ["01", "02", "03", "04", "05", "06", "07", "08", "09"].map((n) => `${p} CC-${n}`)));
    for (const r of rows) {
      expect(["Aligned", "Differs", "Explain", "Info"]).toContain(r.Status);
      expect(String(r.Reference)).toMatch(/S1[89]/);
    }
    expect(check(engine, "P1", "CC-09").Setting).toBe("cashFlowTimingEarlier");
    expect(check(engine, "P2", "CC-09").Setting).toBe("cashFlowTiming");
    expect(new Set(engine.result(COMCOM_CHECKS).rows.map((r) => r.Version))).toEqual(new Set(engine.result(PRICES).rows.map((r) => r.Version)));
  });

  it("compares timing with the 148 and 182 day defaults: did mid-year before, days now (covers CALC-CC-002)", () => {
    const { engine } = run({ pricingPeriods: TWO_PERIODS, cashFlowTiming: "days", cashFlowTimingEarlier: "mid-year to FY2028" });
    for (const id of ["CC-01", "CC-02", "CC-09"]) {
      expect(check(engine, "P1", id).Status).toBe("Differs");
      expect(check(engine, "P2", id).Status).toBe("Aligned");
    }
    const own = run({ cashFlowTiming: "days", revenueDaysBeforeYearEnd: 120 }).engine;
    expect(check(own, "PSE4", "CC-01").Status).toBe("Explain");
    expect(check(own, "PSE4", "CC-02").Status).toBe("Aligned");
    expect(check(own, "PSE4", "CC-09").Status).toBe("Explain");
  });

  it("gives IRR = WACC at ComCom dates for days pricing, and the IRR the template would show for mid-year (covers CALC-CC-003)", () => {
    const days = check(run({ cashFlowTiming: "days" }).engine, "PSE4", "CC-03");
    expect(days.Status).toBe("Aligned");
    expect(new Decimal(String(days["Model value"])).minus(String(days["ComCom value"])).abs().lt("1e-12")).toBe(true);
    const mid = check(run({ cashFlowTiming: "mid-year" }).engine, "PSE4", "CC-03");
    expect(mid.Status).toBe("Differs");
    expect(new Decimal(String(mid["NPV at WACC"])).abs().gte("0.01")).toBe(true);
    expect(new Decimal(String(mid.Difference)).isZero()).toBe(false);
    // XIRR on a simple case: -100 now, 110 in a year gives 10%.
    expect(xirr([{ t: new Decimal(0), amount: new Decimal(-100) }, { t: new Decimal(1), amount: new Decimal(110) }], new Decimal("0.05"))!.minus("0.1").abs().lt("1e-20")).toBe(true);
  });

  it("checks the asset base rolls forward (covers CALC-CC-004)", () => {
    const { engine } = run();
    const r = check(engine, "PSE4", "CC-04");
    expect(r.Status).toBe("Aligned");
    expect(new Decimal(String(r["Model value"])).lte("1e-20")).toBe(true);
  });

  it("flags revaluation switched off or not at CPI (covers CALC-CC-005)", () => {
    expect(check(run().engine, "PSE4", "CC-05").Status).toBe("Aligned");
    const off = check(run({}, (s) => addParam(s, "Revalue", "0", "2029-06-30")).engine, "PSE4", "CC-05");
    expect(off.Status).toBe("Differs");
    expect(String(off["Model uses"])).toMatch(/Revalue off \(FY2029\)/);
    const rate = check(run({}, (s) => addParam(s, "Revaluation rate: Land", "0.05")).engine, "PSE4", "CC-05");
    expect(rate.Status).toBe("Differs");
    expect(String(rate["Model uses"])).toMatch(/Revaluation rate: Land 5%/);
  });

  it("asks for an explanation of a non-straight-line depreciation profile (covers CALC-CC-006)", () => {
    expect(check(run().engine, "PSE4", "CC-06").Status).toBe("Aligned");
    const tilted = check(run({}, (s) => addParam(s, "Asset profile: Tilted", "1")).engine, "PSE4", "CC-06");
    expect(tilted.Status).toBe("Explain");
    expect(tilted["Model uses"]).toBe("tilted profile");
  });

  it("asks for an explanation when the WACC varies in the period (covers CALC-CC-007)", () => {
    expect(check(run().engine, "PSE4", "CC-07").Status).toBe("Aligned");
    const varies = check(run({}, (s) => addParam(s, "WACC", "0.08", "2030-06-30")).engine, "PSE4", "CC-07");
    expect(varies.Status).toBe("Explain");
    expect(String(varies["Model uses"])).toMatch(/8%/);
  });

  it("lists the first-year depreciation conventions in force, with their setting (covers CALC-CC-008)", () => {
    const { engine } = run({ firstYearDepreciationEarlier: "full-year to FY2029" });
    const r = check(engine, "PSE4", "CC-08");
    expect(r.Status).toBe("Info");
    expect(r["Model uses"]).toBe("full-year, next-year");
    expect(r.Setting).toBe("firstYearDepreciationEarlier, firstYearDepreciation");
  });
});
