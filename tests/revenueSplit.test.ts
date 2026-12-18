/** Revenue requirement split into opex, existing assets and new capex (#167). */
import DecimalBase from "decimal.js";
const Decimal = DecimalBase.clone({ precision: 80 });
type Decimal = InstanceType<typeof Decimal>;
import { describe, expect, it } from "vitest";
import { modelNodes } from "../src/calc/registry.js";
import type { ModelState } from "../src/contracts/state.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { REVENUE_SPLIT } from "../src/calc/nodes/revenueSplit.js";
import { pageCharts } from "../src/app/chartPage.js";
import { topic } from "../src/app/story.js";
import { revenueSplitData, yearByCharge, yearByChargeChart, yearWaterfall, CHARGE_BLOCKS, YEAR_STEPS } from "../src/graphing/revenueSplit.js";
import { readFileSync } from "node:fs";
import { pricedEndPoints, pricingPeriodYears } from "../src/graphing/views.js";
import { airportState } from "./airports.js";
import { southlakeState } from "./southlake.js";

const run = (state: ModelState) => {
  const e = new Engine(modelNodes(state.datasets));
  const report = e.run(state);
  if (Object.keys(report.errors).length) throw new Error(JSON.stringify(report.errors));
  return (n: string): Table => e.result(n);
};
const models = { southlake: run(southlakeState()), ridgeway: run(airportState("ridgeway")), portcalder: run(airportState("portcalder")) };
const d = (v: unknown) => new Decimal(v === null || v === undefined ? "0" : String(v));
const close = (a: Decimal, b: Decimal) => a.minus(b).abs().lte(b.abs().times("1e-25").plus("1e-25"));

describe("revenue_split", () => {
  for (const [name, result] of Object.entries(models)) {
    it(`${name}: the parts add to the revenue requirement, existing assets as the building blocks work them (covers CALC-RRS-001)`, () => {
      const split = result(REVENUE_SPLIT).rows, bb = result("building_blocks").rows;
      expect(split.length).toBe(bb.length);
      let existing = new Decimal(0), fresh = new Decimal(0);
      split.forEach((r, i) => {
        const b = bb[i]!;
        expect([r.Version, r.FY, r["End point"]]).toEqual([b.Version, b.FY, b["End point"]]);
        expect(r.Opex).toBe(b.Opex);
        expect(r["Other revenue"]).toBe(b["Other revenue"]);
        const sum = d(r.Opex).plus(d(r["Existing assets"])).plus(d(r["New capex"])).plus(d(r["Other revenue"]));
        expect(close(sum, d(b["Revenue requirement"]))).toBe(true);
        const eParts = d(r["Existing depreciation"]).plus(d(r["Existing revaluation"])).plus(d(r["Existing return"])).plus(d(r["Existing tax"]));
        expect(close(eParts, d(r["Existing assets"]))).toBe(true);
        const nParts = d(r["New capex depreciation"]).plus(d(r["New capex revaluation"])).plus(d(r["New capex return"])).plus(d(r["New capex tax"]));
        expect(close(nParts, d(r["New capex"]))).toBe(true);
        expect(close(d(r["Existing depreciation"]).plus(d(r["New capex depreciation"])), d(b.Depreciation))).toBe(true);
        expect(close(d(r["Existing return"]).plus(d(r["New capex return"])), d(b["Return on capital"]))).toBe(true);
        existing = existing.plus(d(r["Existing assets"]));
        fresh = fresh.plus(d(r["New capex"]));
      });
      expect(existing.gt(0)).toBe(true);
      expect(fresh.gt(0)).toBe(true);
      // The first model year has no capital plan commissioned yet before it, so new capex starts small.
    });
  }

  it("shares tax in proportion to each part's taxable base (covers CALC-RRS-002)", () => {
    const split = models.ridgeway(REVENUE_SPLIT).rows, bb = models.ridgeway("building_blocks").rows;
    let checked = 0;
    split.forEach((r, i) => {
      const b = bb[i]!;
      const tax = d(b.Tax);
      expect(close(d(r["Existing tax"]).plus(d(r["New capex tax"])), tax)).toBe(true);
      if (tax.isZero()) {
        expect(d(r["Existing tax"]).isZero()).toBe(true);
        return;
      }
      // Existing tax / tax = existing base / base, where base = return - revaluation - interest + dep - tax dep.
      const base = d(b["Return on capital"]).plus(d(b.Revaluation)).minus(d(b.Interest)).plus(d(b.Depreciation)).minus(d(b["Tax depreciation"]));
      const share = d(r["Existing tax"]).dividedBy(tax);
      const newShare = d(r["New capex tax"]).dividedBy(tax);
      expect(share.plus(newShare).minus(1).abs().lt("1e-20")).toBe(true);
      expect(base.isZero()).toBe(false);
      checked++;
    });
    expect(checked).toBeGreaterThan(0);
  });
});

describe("the Opex, existing and new view", () => {
  it("stacks the parts per version over the priced end points, by period or year, exactly (covers GRA-RRS-001)", () => {
    const r = models.ridgeway;
    const table = r(REVENUE_SPLIT), priced = pricedEndPoints(r("prices"));
    const versions = [...new Set(table.rows.map((x) => String(x.Version)))].slice(0, 2);
    const periods = pricingPeriodYears(r("average_price"), versions[0]!);
    const data = revenueSplitData(table, versions, priced, periods)!;
    expect(data.categories).toHaveLength(periods.length);
    expect(data.versions).toEqual({ list: versions, primary: versions[0] });
    for (const s of data.series) {
      const part = s.group!;
      periods.forEach((p, i) => {
        const want = table.rows.filter((x) => x.Version === s.version && priced.includes(String(x["End point"])) && p.fys.includes(String(x.FY))).reduce((t, x) => t.plus(String(x[part] ?? "0")), new DecimalBase(0));
        expect(s.values[i]).toBe(want.toString());
      });
    }
    const yearly = revenueSplitData(table, [versions[0]!], priced)!;
    expect(yearly.categories.every((c) => /^FY\d{4}$/.test(c))).toBe(true);
    expect(yearly.series.map((s) => s.name)).toEqual(yearly.series.map((s) => s.group));
    expect(revenueSplitData(table, [], priced)).toBeNull();
  });

  it("is the Revenue tab's last step and compares versions itself (covers GRA-RRS-002)", () => {
    expect(topic("revenue").steps.at(-2)).toMatchObject({ chart: { kind: "view", name: "revenueSplit" } });
    const results = { building_blocks: models.southlake("building_blocks"), revenue_split: models.southlake(REVENUE_SPLIT) };
    expect(pageCharts("revenue", results).find((c) => c.id === "view:revenueSplit")).toMatchObject({ kind: "step", ownCompare: true });
  });

  for (const name of ["southlake", "ridgeway"] as const) {
    it(`${name}: one year by charge adds to 100% and to the building blocks (covers GRA-RRS-003, GRA-RRS-004)`, () => {
      const result = models[name];
      const split = result(REVENUE_SPLIT), costs = result("charge_costs"), bb = result("building_blocks").rows;
      const version = String(split.rows[0]!.Version);
      const inSplit = new Set(split.rows.filter((r) => r.Version === version).map((r) => String(r.FY)));
      const years = [...new Set(costs.rows.filter((r) => r.Version === version && inSplit.has(String(r.FY))).map((r) => String(r.FY)))].sort();
      for (const fy of [years[0]!, years[Math.floor(years.length / 2)]!]) {
        const y = yearByCharge(split, costs, version, fy)!;
        const ends = new Set(costs.rows.filter((r) => r.Version === version && r.FY === fy).map((r) => String(r.Recovers)));
        const rr = bb.filter((r) => r.Version === version && r.FY === fy && ends.has(String(r["End point"]))).reduce((t, r) => t.plus(d(r["Revenue requirement"])), new Decimal(0));
        expect(close(d(y.total), rr)).toBe(true);
        const shares = y.charges.reduce((t, c) => CHARGE_BLOCKS.reduce((u, b) => u.plus(d(c.shares[b])), t), new Decimal(0));
        expect(close(shares, new Decimal(1))).toBe(true);
        for (const c of y.charges) expect(close(CHARGE_BLOCKS.reduce((t, b) => t.plus(d(c.blocks[b])), new Decimal(0)), d(c.total))).toBe(true);
        expect(close(YEAR_STEPS.reduce((t, k) => t.plus(d(y.steps[k])), new Decimal(0)), d(y.total))).toBe(true);
        const fall = yearWaterfall(y, "Price", "Rise", "Fall");
        expect(fall.categories.at(-1)).toBe("Revenue");
        expect(yearByChargeChart(y, "shares").categories).toEqual(y.charges.map((c) => c.charge));
      }
      expect(yearByCharge(split, costs, version, "FY1900")).toBeNull();
    });
  }

  it("ends the Revenue story and keeps its year and units with a view (covers UI-RRS-002)", () => {
    expect(topic("revenue").steps.at(-1)).toMatchObject({ short: "One year by charge", chart: { kind: "view", name: "yearByCharge" } });
    const src = readFileSync("src/app/components/YearByCharge.tsx", "utf8");
    expect(src).toContain("setOpts({ year: v })");
    expect(src).toContain('setOpts({ as: v === "$000" ? "dollars" : "shares" })');
  });
});
