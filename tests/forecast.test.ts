/** Opex forecast after the input years, CPI held after its last rate, and horizon warnings. */
import { describe, expect, it } from "vitest";
import type { ModelState } from "../src/contracts/state.js";
import type { Table } from "../src/contracts/table.js";
import { Decimal } from "../src/calc/decimal.js";
import { ASSET_ROLL } from "../src/calc/nodes/assetRoll.js";
import { HORIZON_CHECKS, horizonChecksNode } from "../src/calc/nodes/horizonChecks.js";
import { inputNodeId } from "../src/calc/nodes/inputs.js";
import { OPEX_FORECAST } from "../src/calc/nodes/opexForecast.js";
import { PRICES } from "../src/calc/nodes/prices.js";
import { parameterLookup } from "../src/calc/parameters.js";
import { modelNodes } from "../src/calc/registry.js";
import { Engine } from "../src/engine/engine.js";
import { southlakeState } from "./southlake.js";

const d = (v: unknown) => new Decimal(String(v));

/** Southlake without Base opex for FY2031-FY2032, forecast from FY2031 with the given method per pool. */
function forecastState(methods: Record<string, string>, from = "FY2031"): ModelState {
  const s = southlakeState();
  const opex = s.datasets.opex!;
  s.datasets.opex = { ...opex, rows: opex.rows.filter((r) => !(r.Version === "Base" && (r.Date === "2030-07-01" || r.Date === "2031-07-01"))) };
  s.datasets.opex_forecast = { ...s.datasets.opex_forecast!, rows: Object.entries(methods).map(([Pool, Method]) => ({ Pool, From: from, Method })) };
  return s;
}
const run = (s: ModelState) => {
  const e = new Engine(modelNodes(s.datasets));
  return { e, report: e.run(s) };
};
const line = (e: Engine, centre: string, fy: string, version = "Base") =>
  e.result(OPEX_FORECAST).rows.find((r) => r.Version === version && r["Cost centre"] === centre && r.FY === fy);

describe("opex forecast on Southlake", () => {
  const all = (method: string) => ({ Airfield: method, "Terminal Services": method, Floorplate: method, Corporate: method, Commercial: method });

  it("fills blank years from the set year by passenger growth x CPI, CPI only, flat, or nothing for manual (covers CALC-OPX-001)", () => {
    const { e, report } = run(forecastState({ Airfield: "pax_cpi", "Terminal Services": "flat", Floorplate: "cpi", Corporate: "manual", Commercial: "cpi" }));
    expect(report.errors).toEqual({});
    const p = parameterLookup(e.result(inputNodeId("parameters")));
    const pax = (fy: string) => e.result(inputNodeId("traffic")).rows.filter((r) => r.Version === "Base" && r.FY === fy).reduce((s, r) => s.plus(String(r.Passengers)), new Decimal(0));
    const amt = (centre: string, fy: string) => d(line(e, centre, fy)!.Amount);
    for (const fy of ["FY2031", "FY2032"]) {
      const prev = `FY${Number(fy.slice(2)) - 1}`;
      const cpi = p.need("Base", fy, "CPI").plus(1);
      expect(amt("Airfield maintenance", fy).equals(amt("Airfield maintenance", prev).times(cpi.times(pax(fy).dividedBy(pax(prev))))), fy).toBe(true);
      expect(amt("Cleaning", fy).equals(amt("Cleaning", prev)), fy).toBe(true);
      expect(amt("Utilities", fy).equals(amt("Utilities", prev).times(cpi)), fy).toBe(true);
      expect(line(e, "Finance", fy), fy).toBeUndefined();
    }
    // Passengers change from FY2030 to FY2031 (turboprops stop), so pax_cpi differs from cpi.
    expect(pax("FY2031").equals(pax("FY2030"))).toBe(false);
    // Input years are untouched and the forecast reaches the prices.
    expect(line(e, "Airfield maintenance", "FY2030")!.Amount).toBe(line(run(southlakeState()).e, "Airfield maintenance", "FY2030")!.Amount);
    expect(e.has(PRICES)).toBe(true);
  });

  it("carries the priced share of opex through the forecast years (covers CALC-OPX-003)", () => {
    const { e } = run(forecastState(all("cpi")));
    const inputs = new Set(e.result(inputNodeId("opex")).rows.filter((r) => r.Version === "Base").map((r) => r.FY));
    expect(inputs.has("FY2032")).toBe(false);
    const rows = e.result("opex_share").rows.filter((r) => r.Version === "Base" && r.FY === "FY2032");
    expect(rows.length).toBeGreaterThan(1);
    for (const r of rows) {
      const total = e.result(OPEX_FORECAST).rows.filter((o) => o.Version === "Base" && o.FY === "FY2032" && o.Division === r.Division).reduce((t, o) => t.plus(String(o.Amount)), new Decimal(0));
      expect(d(r["Total opex"]).equals(total)).toBe(true);
      expect(Number(r["Priced share"])).toBeGreaterThanOrEqual(0);
      expect(Number(r["Priced share"])).toBeLessThanOrEqual(1);
    }
  });

  it("starts after the input years by default, never changes input rows, skips lines not yet started, and rejects bad methods (covers CALC-OPX-002)", () => {
    // Default (From blank): Base opex runs to FY2032 and lastFY is FY2032, so nothing is added and results are unchanged.
    const base = run(southlakeState()).e;
    expect(base.result(OPEX_FORECAST).rows).toEqual(base.result(inputNodeId("opex")).rows);
    // With FY2031-FY2032 removed and no From, the forecast starts after the last input year, FY2030.
    const s = forecastState({}, "");
    s.datasets.opex_forecast = { ...s.datasets.opex_forecast!, rows: [] };
    const { e } = run(s);
    expect(d(line(e, "Cleaning", "FY2032")!.Amount).gt(d(line(e, "Cleaning", "FY2030")!.Amount))).toBe(true);
    // A From inside the input years changes no input row: FY2029 lines stay as input.
    const early = run(forecastState(all("flat"), "FY2027")).e;
    expect(line(early, "Cleaning", "FY2029")!.Amount).toBe(line(base, "Cleaning", "FY2029")!.Amount);
    expect(line(early, "Cleaning", "FY2031")!.Amount).toBe(line(base, "Cleaning", "FY2030")!.Amount);
    // Stage 1 operating costs start in FY2030 in the input; nothing is made up before then.
    expect(line(early, "Stage 1 operating costs", "FY2029")).toBeUndefined();
    const bad = (rows: Record<string, string>[]) => {
      const t = forecastState({});
      t.datasets.opex_forecast = { ...t.datasets.opex_forecast!, rows };
      return String(run(t).report.errors[OPEX_FORECAST] ?? "");
    };
    expect(bad([{ Pool: "Airfield", From: "", Method: "growth" }])).toMatch(/Method must be manual or an escalator: "growth" is not an escalator/);
    expect(bad([{ Pool: "Airfield", From: "2031/32", Method: "cpi" }])).toMatch(/From "2031\/32" should look like FY2033/);
    expect(bad([{ Pool: "Runway", From: "", Method: "cpi" }])).toMatch(/pool Runway has no opex/);
    expect(bad([{ Pool: "Airfield", From: "", Method: "cpi" }, { Pool: "Airfield", From: "", Method: "flat" }])).toMatch(/listed twice/);
  });

  it("holds the last CPI rate after the CPI rows end, for opex and revaluation (covers CALC-PAR-002)", () => {
    const s = southlakeState();
    s.settings = { ...s.settings, lastFY: 2033 };
    s.datasets.opex_forecast = { ...s.datasets.opex_forecast!, rows: Object.entries(all("cpi")).map(([Pool, Method]) => ({ Pool, From: "", Method })) };
    const { e, report } = run(s);
    expect(report.errors).toEqual({});
    const p = parameterLookup(e.result(inputNodeId("parameters")));
    expect(p.need("Base", "FY2033", "CPI").toString()).toBe(p.need("Base", "FY2032", "CPI").toString());
    expect(p.get("Tilt -2%", "FY2040", "Tilt")!.toString()).toBe("-0.02");
    expect(d(line(e, "Cleaning", "FY2033")!.Amount).equals(d(line(e, "Cleaning", "FY2032")!.Amount).times("1.02"))).toBe(true);
    expect(e.result(ASSET_ROLL).rows.some((r) => r.FY === "FY2033" && !d(r.Revaluation).isZero())).toBe(true);
  });
});

describe("horizon warnings", () => {
  it("prices a pricing period that runs past lastFY on its years up to lastFY, without a warning (covers CALC-PER-004)", () => {
    const s = southlakeState();
    s.settings = { ...s.settings, pricingPeriods: "PSE4: FY2028-FY2030; PSE5: FY2031-FY2035" };
    const { e, report } = run(s);
    expect(report.errors).toEqual({});
    expect(report.warnings).toEqual({});
    expect([...new Set(e.result(PRICES).rows.filter((r) => r.Period === "PSE5").map((r) => r.FY))]).toEqual(["FY2031", "FY2032"]);
    // A levy's own period is treated the same way.
    const levy = southlakeState();
    Object.assign(levy.datasets.charges!.rows.find((r) => r.Charge === "Baggage development levy")!, { Periods: "BDL1: FY2027-FY2040" });
    expect(run(levy).report.warnings).toEqual({});
  });

  it("warns when the asset roll-forward or opex of a priced version stops before the last priced year (covers CALC-HOR-001)", () => {
    // Opex: manual everywhere from FY2031 leaves Base with no opex after FY2030.
    const { report } = run(forecastState({ Airfield: "manual", "Terminal Services": "manual", Floorplate: "manual", Corporate: "manual", Commercial: "manual" }));
    expect(report.warnings[HORIZON_CHECKS]).toContain("The opex for Base stops in FY2030, before the last priced year FY2032. Grow its pools with an escalator in the opex forecast file, or set Settings > Opex pools not listed grow with");
    // Assets: a roll-forward that ends in FY2028 (checked on the node directly).
    const t = (name: string, rows: Table["rows"]): Table => ({ name, columns: Object.keys(rows[0] ?? { Version: null }).map((n) => ({ name: n, role: "dimension" as const, type: "string" as const })), rows });
    const out = horizonChecksNode(OPEX_FORECAST).run({
      datasets: { charges: t("charges", [{ Charge: "A", Periods: null }]) },
      settings: { firstFY: 2026, lastFY: 2032, pricingPeriods: "P1: FY2028-FY2032" },
      nodes: {
        [ASSET_ROLL]: t("a", [{ Version: "Base", FY: "FY2028" }]),
        [OPEX_FORECAST]: t("o", [{ Version: "Base", FY: "FY2032" }]),
        [inputNodeId("parameters")]: t("p", [{ Version: "Base", FY: "All years", Parameter: "WACC", Value: "0.08" }, { Version: "Base", FY: "All years", Parameter: "Tax rate", Value: "0" }]),
      },
    });
    expect(out.rows.map((r) => r.Warning)).toEqual(["The asset roll-forward for Base stops in FY2028, before the last priced year FY2032"]);
  });

  it("handles a roll-forward far larger than the call stack (covers CALC-HOR-002)", () => {
    const t = (name: string, rows: Table["rows"]): Table => ({ name, columns: Object.keys(rows[0] ?? { Version: null }).map((n) => ({ name: n, role: "dimension" as const, type: "string" as const })), rows });
    // 300,000 rows: about what 2,000 asset lines over 19 years and several versions produce.
    const big: Table["rows"] = [];
    for (let i = 0; i < 300_000; i++) big.push({ Version: "Base", FY: `FY${2014 + (i % 19)}` });
    const out = horizonChecksNode(OPEX_FORECAST).run({
      datasets: { charges: t("charges", [{ Charge: "A", Periods: null }]) },
      settings: { firstFY: 2014, lastFY: 2032, pricingPeriods: "P1: FY2028-FY2032" },
      nodes: {
        [ASSET_ROLL]: t("a", big),
        [OPEX_FORECAST]: t("o", big),
        [inputNodeId("parameters")]: t("p", [{ Version: "Base", FY: "All years", Parameter: "WACC", Value: "0.08" }, { Version: "Base", FY: "All years", Parameter: "Tax rate", Value: "0" }]),
      },
    });
    expect(out.rows).toEqual([]);
  });
});

describe("blanks that count as zero (covers CALC-BLANK-001)", () => {
  it("warns once per version and parameter when tax rate, leverage or cost of debt is blank, and not when it does not matter", async () => {
    const { southlakeState } = await import("./southlake.js");
    const { modelNodes } = await import("../src/calc/registry.js");
    const { Engine } = await import("../src/engine/engine.js");
    const { HORIZON_CHECKS } = await import("../src/calc/nodes/horizonChecks.js");
    const blanks = (drop: string[]) => {
      const s = southlakeState();
      s.datasets.parameters = { ...s.datasets.parameters!, rows: s.datasets.parameters!.rows.filter((r) => !drop.includes(String(r.Parameter))) };
      const report = new Engine(modelNodes(s.datasets)).run(s);
      return (report.warnings[HORIZON_CHECKS] ?? []).filter((w) => / is blank for /.test(w));
    };
    expect(blanks([])).toEqual([]);
    const debt = blanks(["Cost of debt"]);
    expect(debt.some((w) => w.startsWith("Cost of debt is blank for Base from FY"))).toBe(true);
    expect(debt.every((w) => w.startsWith("Cost of debt"))).toBe(true);
    expect(new Set(debt).size).toBe(debt.length);
    // With no tax rate, leverage and cost of debt do not matter: only the tax rate is named.
    expect(blanks(["Tax rate", "Leverage", "Cost of debt"]).every((w) => w.startsWith("Tax rate is blank"))).toBe(true);
  }, 120_000);
});
