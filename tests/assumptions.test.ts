/** The airline assumptions page (GRA-ASSUME-001 to 003, UI-ASSUME-001), on both demonstration airports. */
import DecimalBase from "decimal.js";
import { describe, expect, it } from "vitest";
import type { Table } from "../src/contracts/table.js";
import { modelNodes } from "../src/calc/registry.js";
import { Engine } from "../src/engine/engine.js";
import { ASSUMPTION_TABLES, assumptionsPage, tablesFromShare } from "../src/graphing/assumptions.js";
import { buildShare } from "../src/storage/share.js";
import { ASSUMPTION_LINKS, stepOf, topic } from "../src/app/story.js";
import { airportState } from "./airports.js";

const SHARED = ["prices", "published_charges", "average_price", "building_blocks", "charge_volumes", "asset_roll", "opex_forecast", "input:parameters", "input:asset_classes"];

function results(id: string): Record<string, Table> {
  const state = airportState(id);
  const e = new Engine(modelNodes(state.datasets));
  const report = e.run(state);
  if (Object.keys(report.errors).length) throw new Error(JSON.stringify(report.errors));
  const out: Record<string, Table> = {};
  for (const n of SHARED) out[n] = e.result(n);
  return out;
}

const Decimal = DecimalBase.clone({ precision: 80 });
const VERSION = "Minimal capex";

describe.each(["ridgeway", "portcalder"])("assumptions page on %s", (id) => {
  const r = results(id);
  const page = assumptionsPage(r, VERSION);

  it("covers the priced years, with WACC and its parts first and CPI under revaluation (covers GRA-ASSUME-001)", () => {
    const priced = [...new Set(r.average_price!.rows.filter((x) => x.Version === VERSION && x.Period).map((x) => String(x.FY)))];
    expect(page.years).toEqual(priced);
    expect(page.returnLines.slice(0, 4).map((l) => l.parameter)).toEqual(["WACC", "Leverage", "Cost of debt", "Tax rate"]);
    expect(page.returnLines.some((l) => l.parameter === "CPI")).toBe(false);
    const wacc = page.returnLines[0]!;
    expect(wacc.spans[0]!.from).toBe(page.years[0]);
    expect(wacc.spans[wacc.spans.length - 1]!.to).toBe(page.years[page.years.length - 1]);
    const cpi = page.depreciation!.rates.find((l) => l.parameter === "CPI")!;
    expect(cpi.spans.length).toBeGreaterThan(0);
    // Runs of years: neighbouring runs never hold the same value.
    for (let i = 1; i < cpi.spans.length; i++) expect(new Decimal(cpi.spans[i]!.value).equals(cpi.spans[i - 1]!.value)).toBe(false);
    expect(page.depreciation!.classes.length).toBe(r["input:asset_classes"]!.rows.length);
    expect(page.depreciation!.classes.some((c) => c.revalued)).toBe(true);
  });

  it("adds the opening asset base exactly and gives opex and traffic growth (covers GRA-ASSUME-002)", () => {
    const base = page.assetBase!;
    expect(base.fy).toBe(page.years[0]);
    const opening = r.asset_roll!.rows.filter((x) => x.Version === VERSION && x.FY === base.fy).reduce((t, x) => t.plus(String(x.Opening)), new Decimal(0));
    expect(base.total).toBe(opening.toString());
    expect(base.rows.reduce((t, x) => t.plus(x.opening), new Decimal(0)).toString()).toBe(opening.toString());
    const pax = page.traffic!.years;
    expect(pax.map((y) => y.fy)).toEqual(page.years);
    const p1 = new Decimal(pax[1]!.value), p0 = new Decimal(pax[0]!.value);
    expect(pax[1]!.growth).toBe(p1.div(p0).minus(1).toString());
    expect(page.traffic!.average).not.toBeNull();
    expect(page.opex!.years.length).toBe(page.years.length);
    expect(page.opex!.years.every((y) => y.growth !== null)).toBe(true);
  });

  it("draws the same page from an airline share file (covers GRA-ASSUME-003)", () => {
    const { payload } = buildShare(r, { audience: "airline", airport: id, versions: [VERSION], engineVersion: "test", createdAt: "2026-12-13" });
    const fromFile = tablesFromShare(payload.tables);
    expect(Object.keys(fromFile).sort()).toEqual([...ASSUMPTION_TABLES].sort());
    expect(assumptionsPage(fromFile, VERSION)).toEqual(page);
  });
});

describe("assumptions step", () => {
  it("sits just after Return allowed and links each card to the step charting it (covers UI-ASSUME-001)", () => {
    const steps = topic("revenue").steps.map((s) => s.short);
    expect(steps.indexOf("Assumptions")).toBe(steps.indexOf("Return allowed") + 1);
    const names = Object.values(ASSUMPTION_LINKS).map((c) => {
      const at = stepOf(c)!;
      return topic(at.topic).steps[at.step - 1]!.short;
    });
    expect(names).toEqual(["Return allowed", "By class", "Total Opex", "Passenger forecast", "Roll-forward"]);
  });
});
