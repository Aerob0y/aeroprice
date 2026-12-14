/** Tilted pricing: an overall tilt across the horizon with its balance, and asset tilts per asset (CALC-TILT). */
import { describe, expect, it } from "vitest";
import { Decimal } from "../src/calc/decimal.js";
import { profileOptions } from "../src/calc/assetProfiles.js";
import { assetRollNode } from "../src/calc/nodes/assetRoll.js";
import { BUILDING_BLOCKS } from "../src/calc/nodes/buildingBlocks.js";
import { inputNodeId } from "../src/calc/nodes/inputs.js";
import { overallTilt, pricesNode } from "../src/calc/nodes/prices.js";
import { parameterLookup } from "../src/calc/parameters.js";
import type { Column, Table } from "../src/contracts/table.js";

type Row = Record<string, string | number | null>;
function table(name: string, rows: Row[], facts: string[] = []): Table {
  const names = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const columns: Column[] = names.map((n) => (facts.includes(n) ? { name: n, role: "fact", type: "decimal" } : { name: n, role: "dimension", type: "string" }));
  return { name, columns, rows };
}
const d = (v: unknown) => new Decimal(String(v));
const P = (name: string, value: string, version = "Base"): Row => ({ Version: version, FY: "All years", Parameter: name, Value: value });
const YEARS = [2028, 2029, 2030, 2031];
const CPI = ["0.02", "0.03", "0.04", "0.02"];
const params = (extra: Row[] = []) =>
  table("p", [P("WACC", "0.08"), ...YEARS.map((y, i) => ({ Version: "Base", FY: `FY${y}`, Parameter: "CPI", Value: CPI[i]! })), ...extra], ["Value"]);

/** Two pricing periods back to back (or with a gap), mid-year timing; a requirement that rises then falls, passengers growing 5%. */
function price(extra: Row[], opts: { gap?: boolean; charges?: Row[] } = {}) {
  const years = opts.gap ? [2028, 2029, 2031, 2032] : YEARS;
  const periods = years.map((y, i) => ({ FY: `FY${y}`, Period: i < 2 ? "P1" : "P2", "Year in period": (i % 2) + 1, "Discount years": i % 2 ? "1.5" : "0.5", "Closing years": i % 2 ? "2" : "1", "Opening years": i % 2 ? "1" : "0", "Expenditure years": i % 2 ? "1.5" : "0.5" }));
  const req = ["100", "160", "140", "90"];
  const charges = opts.charges ?? [{ Charge: "A", Recovers: "X", Basis: "Passengers", Share: null, Periods: null }];
  return pricesNode.run({
    datasets: { charges: table("charges", charges) },
    settings: { priceEscalation: "CPI", cashFlowTiming: "mid-year", firstFY: 2028, lastFY: 2032, yearEndMonth: 6, revenueDaysBeforeYearEnd: 148, expenditureDaysBeforeYearEnd: 182 },
    nodes: {
      [BUILDING_BLOCKS]: table("bb", years.map((y, i) => ({ Version: "Base", FY: `FY${y}`, "End point": "X", "Revenue requirement": req[i]! })), ["Revenue requirement"]),
      charge_volumes: table("cv", years.flatMap((y, i) => charges.map((c) => ({ Version: "Base", FY: `FY${y}`, Charge: String(c.Charge), Volume: String(Math.round(1000000 * 1.05 ** i)) }))), ["Volume"]),
      periods: table("per", periods, ["Year in period", "Discount years", "Closing years", "Opening years", "Expenditure years"]),
      [inputNodeId("parameters")]: params(opts.gap ? [...extra, { Version: "Base", FY: "FY2032", Parameter: "CPI", Value: "0.02" }] : extra),
    },
  }).rows.filter((r) => r.Charge === "A");
}
/** PV at the horizon's start of requirement less revenue: each period at its WACC, the second discounted over the first's 2 years. */
const horizonGap = (rows: Table["rows"]) =>
  rows.reduce((s, r, i) => s.plus(d(r["Revenue requirement"]).minus(d(r.Revenue)).dividedBy(d("1.08").pow(i < 2 ? i + 0.5 : i - 2 + 0.5)).dividedBy(i < 2 ? 1 : d("1.08").pow(2))), new Decimal(0));
const near = (a: Decimal, b: Decimal | string | number, tol = "1e-15") => a.minus(d(b)).abs().lt(tol);

describe("overall tilt", () => {
  it("reads one undated Overall tilt flag per version, none by default (covers CALC-TILT-001)", () => {
    const t = (extra: Row[]) => overallTilt(parameterLookup(params(extra)), "Base");
    expect(t([])).toBeNull();
    expect(t([P("Overall tilt: Real price", "1"), P("Overall tilt: Revenue", "0")])).toBe("Real price");
    expect(() => t([P("Overall tilt: Price", "1"), P("Overall tilt: Revenue", "1")])).toThrow(/more than one overall tilt/);
    expect(() => t([P("Overall tilt: Price", "2")])).toThrow(/must be 1 or 0/);
  });

  it("keeps the price, the real price or the revenue steady across every period, recovering the requirement over the horizon (covers CALC-TILT-002)", () => {
    const plain = price([]);
    expect(plain.every((r) => r["Tilted to"] === "Period")).toBe(true);
    const flat = price([P("Overall tilt: Price", "1")]);
    expect(flat.every((r) => r["Tilted to"] === "Price" && r.Price === flat[0]!.Price)).toBe(true);
    const real = price([P("Overall tilt: Real price", "1")]);
    for (let i = 1; i < 4; i++) expect(near(d(real[i]!.Price).dividedBy(d(real[i - 1]!.Price)), d(1).plus(CPI[i]!)), `year ${i}`).toBe(true);
    const revenue = price([P("Overall tilt: Revenue", "1")]);
    for (const r of revenue) expect(near(d(r.Revenue), d(revenue[0]!.Revenue), "1e-12")).toBe(true);
    for (const rows of [flat, real, revenue]) expect(near(horizonGap(rows), 0, "1e-12")).toBe(true);
    // A tilt still multiplies in: prices kept steady then rise 1% a year.
    const tilted = price([P("Overall tilt: Price", "1"), P("Tilt", "0.01")]);
    expect(near(d(tilted[3]!.Price).dividedBy(d(tilted[0]!.Price)), d("1.01").pow(3))).toBe(true);
    // A charge with its own Periods stays priced period by period.
    const own = price([P("Overall tilt: Price", "1")], { charges: [{ Charge: "A", Recovers: "X", Basis: "Passengers", Share: null, Periods: "Q: FY2028-FY2031" }] });
    expect(own.every((r) => r["Tilted to"] === "Period")).toBe(true);
    expect(() => price([P("Overall tilt: Price", "1")], { gap: true })).toThrow(/back to back/);
  });

  it("carries a tilt balance at WACC that closes each period at nil, or with an overall tilt carries over and closes the horizon at nil (covers CALC-TILT-003)", () => {
    const plain = price([]);
    expect(near(d(plain[1]!["Tilt balance"]), 0, "1e-12")).toBe(true);
    expect(near(d(plain[3]!["Tilt balance"]), 0, "1e-12")).toBe(true);
    // First year: (requirement - revenue) earned half a year back to the year end.
    expect(near(d(plain[0]!["Tilt balance"]), d(plain[0]!["Revenue requirement"]).minus(d(plain[0]!.Revenue)).times(d("1.08").sqrt()))).toBe(true);
    const flat = price([P("Overall tilt: Price", "1")]);
    expect(d(flat[1]!["Tilt balance"]).abs().gt(1)).toBe(true);
    expect(near(d(flat[3]!["Tilt balance"]), 0, "1e-12")).toBe(true);
  });
});

describe("asset tilt", () => {
  const classes = table("c", [{ "Class group": "Airfield", "Asset class": "Runway", "Life years": 4, Method: "Straight line", Revalued: "N" }], ["Life years"]);
  const capex = [{ Version: "Base", FY: "FY2028", Project: "Overlay", "Class group": "Airfield", "Asset class": "Runway", Pool: "Airfield", Amount: "400", "Commissioning date": "2028-06-30" }];
  const existing = [{ "Asset ID": "R1", "Class group": "Airfield", "Asset class": "Runway", Pool: "Airfield", "Opening book value": "300", "Remaining life years": 3, "Disposal date": null }];
  const years = [2028, 2029, 2030, 2031, 2032, 2033, 2034];
  const allocation = table("allocation", years.map((y) => ({ Version: null, FY: `FY${y}`, Pool: "Airfield", "End point": "Runway", Share: "1" })), ["Share"]);
  const volumes = table("cv", years.map((y, k) => ({ Version: null, FY: `FY${y}`, Charge: "Landing", Recovers: "Runway", Basis: "Passengers", Volume: String(Math.round(1000000 * 1.1 ** k)) })), ["Volume"]);
  const roll = (extra: Row[]) =>
    assetRollNode.run({
      datasets: {},
      settings: { firstFY: 2028, lastFY: 2034, yearEndMonth: 6, firstYearDepreciation: "next-year" },
      nodes: {
        [inputNodeId("assets")]: table("a", existing, ["Opening book value", "Remaining life years"]),
        [inputNodeId("asset_classes")]: classes,
        [inputNodeId("capex")]: table("x", capex, ["Amount"]),
        [inputNodeId("parameters")]: table("p", [P("WACC", "0.08"), ...years.map((y) => ({ Version: "Base", FY: `FY${y}`, Parameter: "CPI", Value: "0.02" })), ...extra], ["Value"]),
        allocation,
        charge_volumes: volumes,
      },
    }).rows;
  const r = d("0.08");
  const charges = (rows: Table["rows"], asset: string) =>
    rows.filter((x) => x.Asset === asset && !d(x.Opening).isZero()).map((x) => d(x.Opening).times(r.plus(1)).minus(d(x.Closing)).dividedBy(r.plus(1).sqrt()));

  it("names the profile by what it keeps steady per asset, existing assets included unless set to 0 (covers CALC-TILT-004)", () => {
    const opts = (extra: Row[]) => profileOptions(parameterLookup(params(extra)), "Base", "All years");
    expect(opts([P("Asset tilt: Revenue", "1")])).toMatchObject({ profile: "Level", existing: true });
    expect(opts([P("Asset tilt: Price", "1")])).toMatchObject({ profile: "Indexed", indexUnits: true, unitsCpi: false, existing: true });
    expect(opts([P("Asset tilt: Real price", "1"), P("Asset profile existing assets", "0")])).toMatchObject({ profile: "Indexed", indexUnits: true, unitsCpi: true, existing: false });
    expect(() => opts([P("Asset tilt: Revenue", "1"), P("Asset profile: Tilted", "1")])).toThrow(/use one/);
    expect(() => opts([P("Asset tilt: Revenue", "1"), P("Asset tilt: Price", "1")])).toThrow(/more than one asset tilt/);
    // The same roll-forward as the profile it names.
    expect(roll([P("Asset tilt: Revenue", "1")])).toEqual(roll([P("Asset profile: Level", "1"), P("Asset profile existing assets", "1")]));
    expect(roll([P("Asset tilt: Real price", "1")])).toEqual(roll([P("Asset profile: Indexed", "1"), P("Asset profile index: CPI x units", "1"), P("Asset profile existing assets", "1")]));
    // Revenue: each asset's charge is level; Price: it grows with passengers (10%) alone; Real price: by CPI as well.
    for (const [t, growth] of [["Revenue", "0"], ["Price", "0.1"], ["Real price", "0.122"]] as const) {
      const c = charges(roll([P("Asset tilt: " + t, "1")]), "Overlay");
      for (let k = 1; k < c.length; k++) expect(near(c[k]!.dividedBy(c[k - 1]!), d(1).plus(growth), "1e-6"), `${t} year ${k}`).toBe(true);
    }
    expect(roll([P("Asset tilt: Price", "1")])).toEqual(roll([P("Asset profile: Indexed", "1"), P("Asset profile index: units", "1"), P("Asset profile existing assets", "1")]));
  });
});
