/** The Wash-ups tab's charts (spec UI-WASHUP). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Decimal } from "../src/calc/decimal.js";
import { modelNodes } from "../src/calc/registry.js";
import { pageCharts } from "../src/app/chartPage.js";
import { topic } from "../src/app/story.js";
import type { ModelState } from "../src/contracts/state.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { SETTINGS_CAPEX, SETTINGS_VOLUMES, washupPaymentData, washupPeriodData, washupPriceData, washupYearData } from "../src/graphing/washupViews.js";
import { southlakeState } from "./southlake.js";
import { airportState } from "./airports.js";
import { applyPricings } from "../src/calc/pricings.js";

const COLUMNS = ["Wash-up", "Input", "Paid", "Trigger"];

function results(file: Record<string, string>[] | null, settings: Record<string, string> = {}): Record<string, Table> {
  const state: ModelState = southlakeState();
  state.settings = { ...state.settings, ...settings };
  if (file) state.datasets.washups = { name: "washups", columns: COLUMNS.map((name) => ({ name, role: "attribute", type: "string" })), rows: file.map((r) => Object.fromEntries(COLUMNS.map((c) => [c, r[c] ?? null]))) };
  return resultsOf(state);
}

function resultsOf(state: ModelState): Record<string, Table> {
  const nodes = modelNodes(state.datasets);
  const engine = new Engine(nodes);
  engine.run(state);
  return Object.fromEntries(nodes.map((n) => n.id).filter((id) => engine.has(id)).map((id) => [id, engine.result(id)]));
}

const d = (v: unknown) => new Decimal(String(v ?? 0));
const total = (data: { series: { values: (string | null)[] }[] } | null) => data!.series.reduce((s, x) => s.plus(x.values.reduce((t, v) => t.plus(d(v)), new Decimal(0))), new Decimal(0));
const close = (a: Decimal, b: Decimal) => a.minus(b).abs().lte("1e-9");

const withFile = results([
  { "Wash-up": "Passengers", Input: "Passengers", Paid: "Over next period" },
  { "Wash-up": "Capex", Input: "Capex timing and amount", Trigger: "10%" },
]);
const settingsOnly = results(null, { volumeWashupTrigger: "Full" });

describe("Wash-ups by period and by year (covers UI-WASHUP-001)", () => {
  it("is an Index tab listing the wash-up results", () => {
    expect(topic("washups").name).toBe("Wash-ups");
    expect(topic("washups").datasets).toEqual(["washups", "washup_payments", "washup", "volume_washup"]);
  });

  it("draws one series per wash-up from the washups file, by period due and by year earned", () => {
    // Board puts terminal stage 2 up 11.5% on Base's passengers.
    const period = washupPeriodData(withFile, "Board")!;
    expect(period.series.map((s) => s.name)).toEqual(["Passengers", "Capex"]);
    expect(period.categories).toEqual(["BDL1 (due FY2033)", "PSE4 (due FY2033)"]); // a charge priced on its own period
    const rows = withFile.washups!.rows.filter((r) => r.Version === "Board");
    expect(close(total(period), rows.reduce((s, r) => s.plus(d(r["Carried to next period"])), new Decimal(0)))).toBe(true);
    expect(total(period).isZero()).toBe(false);
    const year = washupYearData(withFile, "Board")!;
    expect(close(total(year), rows.reduce((s, r) => s.plus(d(r["Washed up"])), new Decimal(0)))).toBe(true);
  });

  it("falls back to the settings' wash-ups without a file", () => {
    const period = washupPeriodData(settingsOnly, "Washup")!;
    expect(period.series.map((s) => s.name)).toEqual([SETTINGS_CAPEX, SETTINGS_VOLUMES]);
    const together = settingsOnly.washup!.rows.filter((r) => r.Version === "Washup" && r.Attribution === "Together");
    expect(close(d(period.series[0]!.values.reduce((s, v) => s.plus(d(v)), new Decimal(0))), together.reduce((s, r) => s.plus(d(r["Carried to next period"])), new Decimal(0)))).toBe(true);
  });
});

describe("Payments (covers UI-WASHUP-002)", () => {
  it("draws the payments by year paid, and without a file each period's total in the year it is due", () => {
    const paid = washupPaymentData(withFile, "High pax")!;
    const rows = withFile.washup_payments!.rows.filter((r) => r.Version === "High pax");
    expect(close(total(paid), rows.reduce((s, r) => s.plus(d(r.Payment)), new Decimal(0)))).toBe(true);
    const fallback = washupPaymentData(settingsOnly, "Washup")!;
    expect(close(total(fallback), total(washupPeriodData(settingsOnly, "Washup")))).toBe(true);
    for (const c of fallback.categories) expect(washupPeriodData(settingsOnly, "Washup")!.categories.some((p) => p.includes(`due ${c}`))).toBe(true);
  });
});

describe("Price change (covers UI-WASHUP-003)", () => {
  it("sums every wash-up's price change by charge and year paid, leaving out years with no volume", () => {
    // Ridgeway's washups file: payments due inside the forecast have a volume.
    const ridgeway = resultsOf(applyPricings(airportState("ridgeway")));
    const data = washupPriceData(ridgeway, "Minimal high growth")!;
    const rows = ridgeway.washup_payments!.rows.filter((r) => r.Version === "Minimal high growth" && r["Price change"] !== null);
    expect(ridgeway.washup_payments!.rows.some((r) => r["Price change"] === null)).toBe(true);
    expect(data.categories).toEqual([...new Set(rows.map((r) => String(r.FY)))].sort());
    const charge = data.series[0]!.name;
    const fy = data.categories[0]!;
    const want = rows.filter((r) => r.Charge === charge && r.FY === fy).reduce((s, r) => s.plus(d(r["Price change"])), new Decimal(0));
    expect(close(d(data.series[0]!.values[0]), want)).toBe(true);
    expect(washupPriceData(settingsOnly, "Washup")).toBeNull();
  });
});

describe("Wash-ups page charts (covers UI-WASHUP-004)", () => {
  it("lists the steps then the charts by charge, project, direction and payments by charge", () => {
    const names = pageCharts("washups", withFile).map((c) => c.name);
    expect(names).toEqual(["Wash-ups by period", "Wash-ups by year", "Payments", "Price change", "Washed up by charge", "Capex washed up by project", "Refunds and recoveries", "Payments by charge"]);
  });
});

describe("Wash-up settings (covers UI-WASHUP-005)", () => {
  it("says the settings drive the Wash-ups tab only without a washups file", () => {
    const app = readFileSync(new URL("../src/app/App.tsx", import.meta.url), "utf8");
    expect(app).toMatch(/drive Index &gt; Wash-ups when the model has no washups input file/);
  });
});
