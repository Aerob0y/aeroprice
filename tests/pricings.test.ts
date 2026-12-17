/** Pricings: mixing input versions into named pricings (CALC-PRICING-*). */
import { describe, expect, it } from "vitest";
import { applyPricings, readPricings } from "../src/calc/pricings.js";
import { comparisonBases } from "../src/calc/nodes/comparison.js";
import { modelNodes } from "../src/calc/registry.js";
import { mixState, withVersionPeriods } from "../src/calc/versions.js";
import type { ModelState } from "../src/contracts/state.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { runMix } from "../src/engine/mix.js";
import { emptyState, toModelState } from "../src/state/app.js";
import { bundledAppState } from "../src/app/southlake.js";
import { southlakeState } from "./southlake.js";

const COLS = ["Pricing", "Status", "Set on", "Compare with", "Other inputs", "Traffic", "Parameters"];
const pricingsTable = (rows: (string | null)[][], cols = COLS): Table => ({
  name: "pricings",
  columns: cols.map((name) => ({ name, role: name === "Pricing" ? "dimension" : "attribute", type: "string" })),
  rows: rows.map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i] ?? null]))),
});
const ROWS = [
  ["Current", "Base case", null, "Old", "Base", null, null],
  ["Board on high pax", "Option", null, "Current", "Board", "High pax", null],
  ["Old", "Set", "2024-01-01", null, "Washup", null, "Base"],
];
const withPricings = (rows = ROWS, cols = COLS): ModelState => {
  const s = southlakeState();
  return { ...s, datasets: { ...s.datasets, pricings: pricingsTable(rows, cols) } };
};

describe("pricings", () => {
  it("reads and checks the pricings file (covers CALC-PRICING-001)", () => {
    expect(readPricings(southlakeState())).toBeNull();
    const p = readPricings(withPricings())!;
    expect(p.map((x) => [x.name, x.status, x.other, x.from])).toEqual([
      ["Current", "Base case", "Base", {}],
      ["Board on high pax", "Option", "Board", { traffic: "High pax" }],
      ["Old", "Set", "Washup", { parameters: "Base" }],
    ]);
    expect(() => readPricings(withPricings([...ROWS, ["Current"]]))).toThrow(/listed twice/);
    expect(() => readPricings(withPricings([["A", "Final"]]))).toThrow(/status "Final"/);
    expect(() => readPricings(withPricings([["A", "Base case"], ["B", "Base case"]]))).toThrow(/more than one/);
    expect(() => readPricings(withPricings([["A", null, null, "Nope"]]))).toThrow(/not a pricing/);
    expect(() => readPricings(withPricings([["A"]], ["Pricing", "Trafic"]))).toThrow(/"Trafic" is not an input/);
    // A blank status is an option.
    expect(readPricings(withPricings([["A", null, null, null, "Base"]]))![0]!.status).toBe("Option");
  });

  it("an invalid pricings file is left out with its error (covers CALC-PRICING-001)", () => {
    const app = bundledAppState("ridgeway");
    const header = app.sources.pricings!.raw[0]!;
    app.sources.pricings!.raw[1]![header.indexOf("Traffic")] = "No such version";
    const { model, status } = toModelState(app);
    expect(status.pricings!.issues.some((i) => i.level === "error" && /No such version/.test(i.message))).toBe(true);
    expect(model.datasets.pricings).toBeUndefined();
    expect(model.datasets.versions!.rows.map((r) => r.Version)).toContain("Actuals");
    expect(toModelState(emptyState()).model.datasets).toEqual({});
  });

  it("makes the pricings the model's versions, each input from the version it names (covers CALC-PRICING-002)", () => {
    const s = southlakeState();
    expect(applyPricings(s)).toBe(s);
    const m = applyPricings(withPricings());
    expect(m.datasets.versions!.rows.map((r) => [r.Version, r.Parent, r["Compare with"], r.Role, r.Status, r["Set on"]])).toEqual([
      ["Current", null, "Old", "Base case", "Base case", null],
      ["Board on high pax", null, "Current", null, "Option", null],
      ["Old", null, null, "Previous plan", "Set", "2024-01-01"],
    ]);
    const traffic = m.datasets.traffic!;
    expect([...new Set(traffic.rows.map((r) => r.Version))].sort()).toEqual(["Board on high pax", "Current", "Old"]);
    // Each pricing's traffic is the named version's, resolved with inheritance.
    const mix = mixState(s, { base: "Base", from: { traffic: "High pax" } }, "Board on high pax").datasets.traffic!;
    const key = (r: Table["rows"][number]) => JSON.stringify(r);
    expect(traffic.rows.filter((r) => r.Version === "Board on high pax").map(key).sort()).toEqual(mix.rows.map(key).sort());
    // A version the pricing names that is not listed is an error.
    expect(() => applyPricings(withPricings([["A", null, null, null, "Nope"]]))).toThrow(/Unknown version "Nope"/);
    expect(() => applyPricings(withPricings([["A", null, null, null, null, "High pax"]]))).toThrow(/names no version for allocators/);
  });

  it("prices a pricing exactly as the mix of the versions it names (covers CALC-PRICING-003)", () => {
    const priced = applyPricings(withPricings());
    const engine = new Engine(modelNodes(priced.datasets));
    expect(engine.run(priced).errors).toEqual({});
    const s = southlakeState();
    const mixed = runMix(new Engine(modelNodes(s.datasets)), s, { base: "Board", from: { traffic: "High pax" }, label: "Board on high pax" }, mixState);
    const rows = (t: Table) => t.rows.map((r) => JSON.stringify(r)).sort();
    const prices = engine.result("prices");
    expect(rows({ ...prices, rows: prices.rows.filter((r) => r.Version === "Board on high pax") })).toEqual(rows(mixed.results.prices!));
    expect(prices.rows.length).toBeGreaterThan(0);
  }, 60_000);

  it("takes saved pricing settings from the parameters version and points the traffic selector at a pricing (covers CALC-PRICING-004)", () => {
    const s = { ...withPricings(), scenarios: { Base: { pricing: { priceEscalation: "Flat" as const } }, Board: { pricing: { cashFlowTiming: "end-year" as const } } } };
    const m = applyPricings({ ...s, settings: { ...s.settings, trafficVersion: "Base" } });
    // "Current" and "Old" take parameters from Base; "Board on high pax" from Board, through its parent Base.
    expect(m.scenarios).toEqual({
      Current: { pricing: { priceEscalation: "Flat" } },
      "Board on high pax": { pricing: { priceEscalation: "Flat", cashFlowTiming: "end-year" } },
      Old: { pricing: { priceEscalation: "Flat" } },
    });
    expect(m.settings.trafficVersion).toBe("Current");
  });

  it("lets a pricing keep its own saved settings, after its parameters version's (covers CALC-PRICING-006)", () => {
    const own = "PSE4: FY2028-FY2030; PSE5: FY2031-FY2032";
    const s = { ...withPricings(), scenarios: { Base: { pricing: { priceEscalation: "Flat" as const } }, "Board on high pax": { pricing: { pricingPeriods: own } } } };
    const m = applyPricings(s);
    expect(m.scenarios!["Board on high pax"]).toEqual({ pricing: { priceEscalation: "Flat", pricingPeriods: own } });
    expect(m.scenarios!.Current).toEqual({ pricing: { priceEscalation: "Flat" } });
    // The main run prices the option over its own periods (CALC-PER-006).
    const priced = withVersionPeriods(m);
    const e = new Engine(modelNodes(priced.datasets));
    e.run(priced);
    const last = (v: string, period: string) => e.result("periods").rows.filter((r) => r.Version === v && r.Period === period).map((r) => String(r.FY)).at(-1);
    expect(last("Board on high pax", "PSE4")).toBe("FY2030");
    expect(last("Current", "PSE4")).not.toBe("FY2030");
  }, 60_000);

  it("gives a pricing its own price path from the Price path column (covers CALC-PRICING-007)", () => {
    const cols = [...COLS, "Price path"];
    const m = applyPricings(withPricings([[...ROWS[0]!, "Price_Real"], [...ROWS[1]!, ""], [...ROWS[2]!, null]], cols));
    expect(m.datasets.price_paths!.rows.map((r) => [r.Version, r.Target])).toEqual([["Current", "price_real"]]);
    const e = new Engine(modelNodes(m.datasets));
    e.run(m);
    const path = e.result("price_path").rows.filter((r) => r.Version === "Current");
    expect(path.length).toBeGreaterThan(0);
    expect(e.result("price_path").rows.some((r) => r.Version === "Board on high pax" && r.Target === "price_real")).toBe(false);
    expect(() => applyPricings(withPricings([[...ROWS[0]!, "zigzag"], [...ROWS[1]!, ""], [...ROWS[2]!, ""]], cols))).toThrow(/price path "zigzag"/);
  }, 60_000);

  it("prices a pricing over the named periods plan in its Pricing periods column (covers CALC-PRICING-008)", () => {
    const short = "PSE4: FY2028-FY2030; PSE5: FY2031-FY2032";
    const own = "PSE4: FY2028-FY2029; PSE5: FY2030-FY2032";
    const plans = (rows: (string | null)[][]): Table => ({
      name: "period_plans",
      columns: ["Plan", "Periods", "Description"].map((name) => ({ name, role: name === "Plan" ? "dimension" : "attribute", type: "string" })),
      rows: rows.map((r) => ({ Plan: r[0] ?? null, Periods: r[1] ?? null, Description: r[2] ?? null })),
    });
    const cols = [...COLS, "Pricing periods"];
    const make = (planRows: (string | null)[][], cells = ["", "Three-year", ""]): ModelState => {
      const s = withPricings(ROWS.map((r, i) => [...r, cells[i] ?? ""]), cols);
      // The plan wins over the pricing's own saved periods.
      return { ...s, datasets: { ...s.datasets, period_plans: plans(planRows) }, scenarios: { "Board on high pax": { pricing: { pricingPeriods: own } } } };
    };
    const m = applyPricings(make([["Three-year", short, "Short first period"]]));
    expect(m.scenarios!["Board on high pax"]!.pricing.pricingPeriods).toBe(short);
    expect(m.scenarios?.Current?.pricing.pricingPeriods).toBeUndefined();
    const priced = withVersionPeriods(m);
    const e = new Engine(modelNodes(priced.datasets));
    e.run(priced);
    const last = (v: string) => e.result("periods").rows.filter((r) => r.Version === v && r.Period === "PSE4").map((r) => String(r.FY)).at(-1);
    expect(last("Board on high pax")).toBe("FY2030");
    expect(last("Current")).not.toBe("FY2030");
    expect(() => applyPricings(make([["Three-year", short], ["Three-year", short]]))).toThrow(/"Three-year" is listed twice/);
    expect(() => applyPricings(make([["Three-year", null]]))).toThrow(/"Three-year" has no Periods/);
    expect(() => applyPricings(make([[null, short]]))).toThrow(/no Plan name/);
    expect(() => applyPricings(make([["Five-year", short]]))).toThrow(/"Board on high pax" is priced over the periods plan "Three-year"/);
  }, 60_000);

  it("marks each pricing Primary or Secondary, blank by its status, changing no result (covers CALC-PRICING-009)", () => {
    const cols = [...COLS, "Show"];
    const p = readPricings(withPricings([[...ROWS[0]!, null], [...ROWS[1]!, "primary"], [...ROWS[2]!, "Secondary"]], cols))!;
    expect(p.map((x) => x.show)).toEqual(["Primary", "Primary", "Secondary"]);
    // Blank: base case and set pricings primary, options secondary.
    expect(readPricings(withPricings())!.map((x) => x.show)).toEqual(["Primary", "Secondary", "Primary"]);
    expect(() => readPricings(withPricings([[...ROWS[0]!, "Maybe"]], cols))).toThrow(/Show "Maybe"/);
    // The versions list carries it; nothing else changes.
    const marked = applyPricings(withPricings([[...ROWS[0]!, ""], [...ROWS[1]!, "Primary"], [...ROWS[2]!, ""]], cols));
    const plain = applyPricings(withPricings());
    expect(marked.datasets.versions!.rows.map((r) => [r.Version, r.Show])).toEqual([["Current", "Primary"], ["Board on high pax", "Primary"], ["Old", "Primary"]]);
    for (const name of Object.keys(plain.datasets).filter((d) => d !== "versions" && d !== "pricings")) expect(marked.datasets[name]).toEqual(plain.datasets[name]);
    expect(marked.settings).toEqual(plain.settings);
    // A copy starts with Show blank, so a new option is secondary.
    const app = bundledAppState("ridgeway");
    const header = app.sources.pricings!.raw[0]!;
    const major = app.sources.pricings!.raw.find((r) => r[0] === "Major redevelopment")!;
    expect(major[header.indexOf("Show")]).toBe("Primary");
  });

  it("compares each pricing with the pricing named in Compare with (covers CALC-PRICING-005)", () => {
    const m = applyPricings(withPricings());
    expect(comparisonBases(m.datasets.versions!, ["Current", "Board on high pax", "Old"])).toEqual([
      ["Board on high pax", "Current"],
      ["Current", "Old"],
    ]);
    // Not compared when the pricing named is not priced.
    expect(comparisonBases(m.datasets.versions!, ["Current", "Board on high pax"])).toEqual([["Board on high pax", "Current"]]);
  });

  it("prices Ridgeway's pricings under their own names", () => {
    const { model, status } = toModelState(bundledAppState("ridgeway"));
    expect(status.pricings!.issues.filter((i) => i.level === "error")).toEqual([]);
    expect(model.datasets.versions!.rows.find((r) => r.Role === "Base case")!.Version).toBe("Minimal capex");
    expect(model.datasets.versions!.rows.find((r) => r.Role === "Previous plan")!.Version).toBe("Last plan");
  });
});
