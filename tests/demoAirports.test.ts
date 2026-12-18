/** The two demonstration airports: size, shape, scenarios, and a clean run of the full pricing chain. */
import { beforeAll, describe, expect, it } from "vitest";
import { modelNodes } from "../src/calc/registry.js";
import { PRICES } from "../src/calc/nodes/prices.js";
import { PERIOD_STEPS } from "../src/calc/nodes/periodSteps.js";
import { defaultVersionPick } from "../src/app/story.js";
import { resolveVersion } from "../src/calc/versions.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { BUNDLED_AIRPORTS, bundledAppState } from "../src/app/southlake.js";
import { toModelState } from "../src/state/app.js";
import { airportState } from "./airports.js";
import { checksFor } from "../src/app/checks.js";
import { COMCOM_CHECKS } from "../src/calc/nodes/comcomChecks.js";
import { CONFIRMATION } from "../src/calc/nodes/confirmation.js";

const DEMOS = ["ridgeway", "portcalder"] as const;
const PRICED = ["Minimal capex", "Minimal high growth", "Minimal negative growth", "Major redevelopment", "Major high growth", "Major negative growth", "Last plan"];
/** The pricing periods in an airport's settings, as [name, first FY, last FY]. */
const periodsOf = (id: string) =>
  String(airportState(id).settings.pricingPeriods).split(";").map((p) => {
    const [name, years] = p.split(":").map((x) => x.trim());
    const [a, b] = years!.split("-").map((y) => Number(y.replace("FY", "")));
    return [name!, a!, b!] as const;
  });
const passengers = (rows: Table["rows"], fy: string) => rows.filter((r) => r.Date === fy).reduce((s, r) => s + Number(r.Passengers), 0);

describe.each(DEMOS)("demonstration airport %s (covers DATA-003)", (id) => {
  const ds = airportState(id).datasets;
  const resolve = (name: string, v: string) => resolveVersion(ds[name]!, ds.versions!, v).rows;

  it("loads with no errors and has at least 400 existing assets", () => {
    expect(ds.assets!.rows.length).toBeGreaterThanOrEqual(400);
    expect(new Set(ds.assets!.rows.map((r) => r["Asset ID"])).size).toBe(ds.assets!.rows.length);
  });

  it("has two capital plans, the minimal one with at least 100 projects and the major one adding more", () => {
    const projects = (v: string) => new Set(resolve("capex", v).filter((r) => r.Amount !== "0").map((r) => r.Project));
    expect(projects("Minimal capex").size).toBeGreaterThanOrEqual(100);
    const total = (v: string) => resolve("capex", v).reduce((s, r) => s + Number(r.Amount), 0);
    expect(total("Major redevelopment")).toBeGreaterThan(total("Minimal capex") * 2);
    // Ridgeway also has two parameter versions that only tilt prices (CALC-TILT-001, CALC-TILT-004).
    const tilts = id === "ridgeway" ? ["Tilted overall to real price", "Tilted per asset to real price"] : [];
    expect(ds.versions!.rows.map((r) => r.Version).sort()).toEqual(["Actuals", ...PRICED, ...tilts].sort());
  });

  it("has slow, high and negative passenger growth under both capital plans", () => {
    for (const plan of ["Minimal", "Major"]) {
      const base = plan === "Minimal" ? "Minimal capex" : "Major redevelopment";
      const last = (v: string) => passengers(resolve("traffic", v), "2036-07-01");
      const first = passengers(resolve("traffic", base), "2025-07-01");
      expect(last(base)).toBeGreaterThan(first);
      expect(last(`${plan} high growth`)).toBeGreaterThan(last(base));
      expect(last(`${plan} negative growth`)).toBeLessThan(first);
    }
    // the major plans carry the same passengers as the minimal ones
    expect(resolve("traffic", "Major high growth")).toEqual(resolve("traffic", "Minimal high growth"));
  });
});

describe("demonstration airport shapes (covers DATA-004)", () => {
  it("Ridgeway Alpine is a tourist airport in a terminal programme: airfield and terminal charges per passenger category, a set first period with fixed prices", () => {
    const state = airportState("ridgeway");
    const ds = state.datasets;
    expect(new Set(ds.traffic!.rows.map((r) => r.Aircraft))).toEqual(new Set(["Narrowbody jet", "Turboprop", "Fixed wing", "Helicopter"]));
    const basis = Object.fromEntries(ds.charges!.rows.map((r) => [r.Charge, r.Basis]));
    const categories = ["international", "domestic jet", "turboprop"];
    for (const c of categories) for (const part of ["Airfield", "Terminal"]) expect(basis[`${part} ${c} passenger`]).toBe("Passengers");
    expect(basis).toMatchObject({ "Helicopter landing": "Movements", "GA fixed wing landing": "Movements" });
    const published = ds.published_charges!.rows;
    expect([...new Set(published.map((r) => r["Published charge"]))]).toEqual(["International passenger charge", "Domestic jet passenger charge", "Turboprop passenger charge"]);
    expect(published.length).toBe(6);
    // the first period's prices are fixed for every pricing (no Version column), then five-year periods
    expect(state.settings.pricingPeriods).toBe("PSE4: FY2026-FY2028; PSE5: FY2029-FY2033; PSE6: FY2034-FY2038");
    const past = ds.past_prices!;
    expect(past.columns.map((c) => c.name)).not.toContain("Version");
    expect(new Set(past.rows.map((r) => r.Charge))).toEqual(new Set(Object.keys(basis)));
    expect(new Set(past.rows.map((r) => String(r.Date).slice(0, 4)))).toEqual(new Set(["2025", "2026", "2027"]));
  });

  it("Port Calder International has many aircraft types and separate airfield and terminal charges", () => {
    const ds = airportState("portcalder").datasets;
    expect(new Set(ds.traffic!.rows.map((r) => r.Aircraft)).size).toBeGreaterThanOrEqual(15);
    const charges = ds.charges!.rows;
    const airfield = charges.filter((r) => String(r.Charge).startsWith("Airfield"));
    const terminal = charges.filter((r) => String(r.Charge).includes("terminal passenger"));
    expect(new Set(airfield.map((r) => r.Recovers))).toEqual(new Set(["Aircraft movement area"]));
    expect(airfield.filter((r) => r.Basis === "MCTOW").length).toBeGreaterThanOrEqual(4);
    expect(terminal.map((r) => r.Recovers).sort()).toEqual(["Domestic passengers", "International passengers", "Regional passengers"]);
    expect(terminal.every((r) => r.Basis === "Passengers")).toBe(true);
  });
});

describe.each(DEMOS)("full pricing chain for %s (covers DATA-005)", (id) => {
  let prices: Table["rows"] = [];
  let steps: Table["rows"] = [];
  let errors: Record<string, string> = {};
  let checks: Table | undefined;
  let confirmation: Table | undefined;
  beforeAll(() => {
    const state = airportState(id);
    const engine = new Engine(modelNodes(state.datasets));
    errors = engine.run(state).errors;
    prices = engine.has(PRICES) ? engine.result(PRICES).rows : [];
    checks = engine.has(COMCOM_CHECKS) ? engine.result(COMCOM_CHECKS) : undefined;
    confirmation = engine.has(CONFIRMATION) ? engine.result(CONFIRMATION) : undefined;
    steps = engine.has(PERIOD_STEPS) ? engine.result(PERIOD_STEPS).rows : [];
  }, 120_000);

  it("shows the Checks step for every priced version, with reasons on rows not aligned (covers UI-CHECKS-001)", () => {
    for (const v of PRICED) {
      const periods = checksFor(checks, confirmation, v);
      expect(periods).toHaveLength(periodsOf(id).length);
      for (const p of periods) {
        expect(p.rows).toHaveLength(10);
        for (const r of p.rows) expect(r.why === null).toBe(r.status === "Aligned");
      }
    }
  });

  it("gives the base case a price step as PSE5 starts, for the average and each charge (covers CALC-STEP-001)", () => {
    const pse5 = steps.filter((r) => r.Version === "Minimal capex" && r.Period === "PSE5");
    expect(pse5.length).toBe(airportState(id).datasets.charges!.rows.length + 1);
    const start = periodsOf(id).find(([name]) => name === "PSE5")![1];
    expect(pse5.every((r) => r.FY === `FY${start}`)).toBe(true);
  });

  it("runs with no errors and a positive price for every charge, version and priced year", () => {
    expect(errors).toEqual({});
    const charges = new Set(airportState(id).datasets.charges!.rows.map((r) => r.Charge));
    for (const v of PRICED) {
      const rows = prices.filter((r) => r.Version === v);
      expect(new Set(rows.map((r) => r.Charge))).toEqual(charges);
      expect(rows.length).toBe(charges.size * periodsOf(id).reduce((n, [, a, b]) => n + b - a + 1, 0)); // every priced year
      for (const r of rows) expect(Number(r.Price)).toBeGreaterThan(0);
    }
  });

  it("prices passengers lower with high growth than negative growth, and higher with the major redevelopment", () => {
    const pax = prices.filter((r) => r.FY === "FY2037" && /passenger/.test(String(r.Charge)) && !/surcharge/.test(String(r.Charge)));
    const price = (v: string, c: unknown) => Number(pax.find((r) => r.Version === v && r.Charge === c)!.Price);
    const volume = (v: string, c: unknown) => Number(pax.find((r) => r.Version === v && r.Charge === c)!.Volume);
    for (const c of new Set(pax.map((r) => r.Charge))) {
      // Ridgeway's turboprop passengers are flat in every forecast, so only its other charges differ by growth
      if (volume("Minimal high growth", c) > volume("Minimal negative growth", c)) expect(price("Minimal high growth", c)).toBeLessThan(price("Minimal negative growth", c));
      expect(price("Major redevelopment", c)).toBeGreaterThan(price("Minimal capex", c));
    }
  });
});

describe.each(DEMOS)("%s opens on its base case against the previous plan (covers UI-BASE-001)", (id) => {
  it("marks Minimal capex as the base case and Last plan, a child of it, as the previous plan", () => {
    const versions = airportState(id).datasets.versions!;
    expect(defaultVersionPick(versions, PRICED)).toEqual({ version: "Minimal capex", baseline: "Last plan" });
    expect(versions.rows.find((r) => r.Version === "Last plan")!.Parent).toBe("Minimal capex");
  });
});

describe("landing page and File menu airports (covers UI-002)", () => {
  it("offers Southlake Regional and both demonstration airports, each opening with every dataset built", () => {
    expect(BUNDLED_AIRPORTS.map((a) => a.id)).toEqual(["southlake", ...DEMOS]);
    for (const a of BUNDLED_AIRPORTS) {
      const state = bundledAppState(a.id);
      expect(state.settings.firstFY).toBe(a.id === "ridgeway" ? 2025 : 2026);
      const { model, status } = toModelState(state);
      expect(Object.values(status).flatMap((s) => s.issues.filter((i) => i.level === "error"))).toEqual([]);
      // Plus the empty projects and revaluations tables a model with capex projects always has (CALC-PROJ-007).
      expect(Object.keys(model.datasets).sort()).toEqual([...new Set([...Object.keys(state.sources), "projects", "revaluations"])].sort());
    }
  });
});

describe("Ridgeway's pricings (covers DATA-003)", () => {
  it("prices five of the versions, so the Pricings and versions page stays short", () => {
    const rows = airportState("ridgeway").datasets.pricings!.rows;
    expect(rows.map((r) => [r.Pricing, r.Status])).toEqual([
      ["Minimal capex", "Base case"], ["Major redevelopment", "Option"], ["Major high growth", "Option"], ["Major negative growth", "Option"], ["Last plan", "Set"],
    ]);
  });
});
