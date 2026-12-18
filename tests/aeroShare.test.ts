/** Aeronautical share of the asset base and opex, and what each charge carries (#37), on Southlake and both demonstration airports. */
import { describe, expect, it } from "vitest";
import { Decimal } from "../src/calc/decimal.js";
import { modelNodes } from "../src/calc/registry.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { aggregate } from "../src/graphing/aggregate.js";
import { AERO_MEASURES, aeroSeriesName, aeroShareData, chargeCostsSpec, NOT_PRICED_PART, PRICED_PART } from "../src/graphing/views.js";
import { topic } from "../src/app/story.js";
import { airportState } from "./airports.js";
import { southlakeState } from "./southlake.js";

const run = (state: ReturnType<typeof southlakeState>) => {
  const e = new Engine(modelNodes(state.datasets));
  const report = e.run(state);
  if (Object.keys(report.errors).length) throw new Error(JSON.stringify(report.errors));
  return { result: (n: string): Table => e.result(n), charges: state.datasets.charges! };
};
const models = { southlake: run(southlakeState()), ridgeway: run(airportState("ridgeway")), portcalder: run(airportState("portcalder")) };
const d = (v: unknown) => new Decimal(v === null || v === undefined || String(v) === "" ? "0" : String(v));
const near = (a: Decimal, b: Decimal) => a.minus(b).abs().lte("1e-20");
const sumOf = (rows: Table["rows"], col: string) => rows.reduce((t, r) => t.plus(d(r[col])), new Decimal(0));

describe("aero_share and charge_costs", () => {
  for (const [name, { result, charges }] of Object.entries(models)) {
    const priced = new Set(charges.rows.map((r) => String(r.Recovers)));
    const totals = result("asset_totals").rows;
    const opex = result("allocated:opex").rows;

    it(`${name}: priced and not priced asset base and opex by version and year (covers CALC-AERO-001)`, () => {
      const share = result("aero_share").rows;
      expect(share.length).toBeGreaterThan(0);
      for (const r of share) {
        const source = r.Measure === "Asset base" ? totals : opex;
        const col = r.Measure === "Asset base" ? "Closing" : "Amount";
        const rows = source.filter((x) => x.Version === r.Version && x.FY === r.FY);
        expect(near(d(r.Priced), sumOf(rows.filter((x) => priced.has(String(x["End point"]))), col)), `${r.Version} ${r.FY} ${r.Measure}`).toBe(true);
        expect(near(d(r["Not priced"]), sumOf(rows.filter((x) => !priced.has(String(x["End point"]))), col))).toBe(true);
        expect(d(r.Total).equals(d(r.Priced).plus(d(r["Not priced"])))).toBe(true);
        if (d(r.Total).isZero()) expect(r["Priced share"]).toBeNull();
        else expect(d(r["Priced share"]).equals(d(r.Priced).dividedBy(d(r.Total)))).toBe(true);
      }
    });

    it(`${name}: each charge carries its share of its end point, adding to the end point's totals (covers CALC-AERO-002)`, () => {
      const costs = result("charge_costs").rows;
      expect(costs.length).toBeGreaterThan(0);
      const byEnd = new Map<string, Table["rows"]>();
      for (const r of costs) {
        const k = JSON.stringify([r.Version, r.FY, r.Recovers]);
        byEnd.set(k, [...(byEnd.get(k) ?? []), r]);
      }
      for (const [k, rows] of byEnd) {
        const [version, fy, end] = JSON.parse(k) as [string, string, string];
        const at = (t: Table["rows"]) => t.filter((x) => x.Version === version && x.FY === fy && x["End point"] === end);
        expect(sumOf(rows, "Asset base").minus(sumOf(at(totals), "Closing")).abs().lte("1e-20"), k).toBe(true);
        expect(sumOf(rows, "Opex").minus(sumOf(at(opex), "Amount")).abs().lte("1e-20"), k).toBe(true);
      }
    });

    it(`${name}: two 100% bars per year, asset base and opex, priced and not priced (covers GRA-AERO-001)`, () => {
      const table = result("aero_share");
      const version = String(table.rows[0]!.Version);
      const data = aeroShareData(table, version);
      expect(data.series.map((s) => s.name)).toEqual(AERO_MEASURES.flatMap((m) => [aeroSeriesName(m, PRICED_PART), aeroSeriesName(m, NOT_PRICED_PART)]));
      for (const m of AERO_MEASURES) {
        const [p, n] = [aeroSeriesName(m, PRICED_PART), aeroSeriesName(m, NOT_PRICED_PART)].map((s) => data.series.find((x) => x.name === s)!);
        data.categories.forEach((fy, i) => {
          const row = table.rows.find((r) => r.Version === version && r.FY === fy && r.Measure === m)!;
          if (d(row.Total).isZero()) return;
          expect(d(p!.values[i]).plus(d(n!.values[i])).minus(1).abs().lte("1e-20")).toBe(true);
          expect(data.amounts.get(JSON.stringify([p!.name, fy]))).toBe(String(row.Priced));
        });
      }
    });

    it(`${name}: asset base or opex stacked by charge (covers GRA-AERO-002)`, () => {
      const table = result("charge_costs");
      const version = String(table.rows[0]!.Version);
      for (const measure of AERO_MEASURES) {
        const data = aggregate(table, chargeCostsSpec({ version, baseline: null }, measure));
        const charges = new Set(table.rows.filter((r) => r.Version === version).map((r) => String(r.Charge)));
        expect(new Set(data.series.map((s) => s.name))).toEqual(charges);
        const fy = data.categories[0]!;
        const sum = data.series.reduce((t, s) => t.plus(d(s.values[0])), new Decimal(0));
        expect(sum.minus(sumOf(table.rows.filter((r) => r.Version === version && r.FY === fy), measure)).abs().lte("1e-12")).toBe(true);
      }
    });
  }

  it("Allocation opens on the aeronautical share and ends with what each charge carries (covers UI-STORY-010)", () => {
    const t = topic("allocation");
    expect(t.steps[0]).toMatchObject({ short: "Aeronautical share", question: "How much of opex is aeronautical?", chart: { kind: "view", name: "aeroShare" } });
    expect(t.steps.at(-1)).toMatchObject({ short: "Change table", chart: { kind: "view", name: "changeAllocation" } });
    expect(t.steps.at(-2)).toMatchObject({ short: "By charge", question: "How much opex does each charge carry?", chart: { kind: "view", name: "chargeCosts" } });
    const c = topic("capexAllocation");
    expect(c.steps[0]).toMatchObject({ short: "Aeronautical share", question: "How much of the asset base is aeronautical?", chart: { kind: "view", name: "aeroShareAssets" } });
    expect(c.steps.at(-1)).toMatchObject({ short: "By charge", question: "How much of the asset base does each charge carry?", chart: { kind: "view", name: "assetsByCharge" } });
    expect(c.datasets).toEqual(["allocated:capex", "allocated:asset_roll", "asset_totals"]);
    const one = aeroShareData(models.southlake.result("aero_share"), "Base", ["Opex"]);
    expect(one.series.map((s) => s.name)).toEqual(["Opex · priced", "Opex · not priced"]);
    expect(t.steps.at(-3)!.short).toBe("Pool size");
    expect(t.steps.length).toBeLessThanOrEqual(7);
    expect(t.datasets).toEqual(expect.arrayContaining(["aero_share", "charge_costs"]));
  });
});
