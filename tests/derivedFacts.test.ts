/**
 * Derived facts (issue #118): rates made from two facts, charted and totalled pooled.
 */
import Decimal from "decimal.js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ChartSpec } from "../src/contracts/chart.js";
import type { DatasetMarking } from "../src/contracts/marking.js";
import { applyMarking } from "../src/inputs/marking.js";
import { aggregate } from "../src/graphing/aggregate.js";
import { withDerivedFacts } from "../src/graphing/derived.js";
import { totals } from "../src/graphing/totals.js";
import { DerivedFacts } from "../src/app/components/DataTab.js";
import { withDerivedInputs } from "../src/app/derived.js";
import { airportDatasets, airportMarking } from "./airports.js";

const ppm = { name: "Passengers per movement", numerator: "Passengers", denominator: "Movements", scale: 1, unit: "passengers per movement" };
const traffic = airportDatasets("ridgeway").traffic!;

describe("derived facts in the marking (covers INP-DERIVED-001)", () => {
  it("warns about a bad derived fact but still builds the dataset", () => {
    const raw = [["Date", "Passengers", "Movements"], ["2027-07-01", "100", "4"]];
    const m: DatasetMarking = {
      dataset: "t",
      columns: [{ name: "Date", role: "date", type: "date" }, { name: "Passengers", role: "fact", type: "integer" }, { name: "Movements", role: "fact", type: "integer" }],
      hierarchies: [],
      derived: [ppm, { ...ppm, name: "Passengers" }, { ...ppm, name: "Odd", denominator: "Date" }],
    };
    const { table, issues } = applyMarking(raw, m);
    expect(table).not.toBeNull();
    expect(table!.columns.map((c) => c.name)).toEqual(["Date", "Passengers", "Movements"]);
    expect(issues.map((i) => `${i.level}: ${i.message}`)).toEqual([
      'warning: Derived fact "Passengers": the name is already used',
      'warning: Derived fact "Odd": "Date" is not a fact column',
    ]);
    // Older markings have no derived list and open unchanged.
    expect("derived" in airportMarking("ridgeway").traffic!).toBe(false);
  });
});

describe("derived facts on charts (covers GRA-DERIVED-001, GRA-DERIVED-002)", () => {
  const t = withDerivedFacts(traffic, [ppm]);
  it("adds a ratio fact with each row's rate and leaves the table otherwise alone", () => {
    const col = t.columns.find((c) => c.name === ppm.name)!;
    expect(col).toMatchObject({ role: "fact", type: "decimal", aggregation: { kind: "ratio", numerator: "Passengers", denominator: "Movements", scale: 1 } });
    const r = t.rows[0]!;
    expect(r[ppm.name]).toBe(new Decimal(String(r.Passengers)).div(String(r.Movements)).toString());
    expect(t.rows.length).toBe(traffic.rows.length);
    expect(traffic.columns.some((c) => c.name === ppm.name)).toBe(false);
    const zero = withDerivedFacts({ ...traffic, rows: [{ ...traffic.rows[0]!, Movements: 0 }] }, [ppm]);
    expect(zero.rows[0]![ppm.name]).toBeNull();
  });
  it("charts by market with every value and total a pooled ratio", () => {
    const spec: ChartSpec = { id: "x", title: "PPM", node: "input:traffic", measure: ppm.name, x: "Date", series: "Market", filters: { Version: ["Actuals"] }, drill: null, type: "line" };
    const data = aggregate(t, spec, { yearEndMonth: 6 });
    expect(data.series.map((s) => s.name)).toEqual(expect.arrayContaining(["Domestic", "International"]));
    const base = t.rows.filter((r) => r.Version === "Actuals");
    const pooled = (rows: typeof base) => new Decimal(rows.reduce((a, r) => a + Number(r.Passengers), 0)).div(rows.reduce((a, r) => a + Number(r.Movements), 0));
    const year = data.categories[0]!;
    const fy = (r: (typeof base)[number]) => Number(String(r.Date).slice(0, 4)) + (Number(String(r.Date).slice(5, 7)) > 6 ? 1 : 0);
    const inYear = base.filter((r) => `FY${fy(r)}` === year || String(fy(r)) === year);
    expect(inYear.length).toBeGreaterThan(0);
    const dom = data.series.find((s) => s.name === "Domestic")!;
    expect(new Decimal(dom.values[0]!).toFixed(10)).toBe(pooled(inYear.filter((r) => r.Market === "Domestic")).toFixed(10));
    const tot = totals(data);
    expect(new Decimal(tot.byCategory[0]!.values[0]!).toFixed(10)).toBe(pooled(inYear).toFixed(10));
    // Never the sum of the market rates.
    const sumOfRates = data.series.reduce((a, s) => a.plus(s.values[0]!), new Decimal(0));
    expect(new Decimal(tot.byCategory[0]!.values[0]!).lt(sumOfRates)).toBe(true);
  });
});

describe("derived facts on the Data tab and screen (covers UI-DERIVED-001, UI-DERIVED-002)", () => {
  it("offers Add a derived fact and lists the saved ones", () => {
    const marking = { dataset: "traffic", columns: traffic.columns.map((c) => ({ name: c.name, role: c.role, type: c.type })), hierarchies: [] } as DatasetMarking;
    expect(renderToStaticMarkup(createElement(DerivedFacts, { marking, onChange: () => {} }))).toContain("+ Add a derived fact");
    const html = renderToStaticMarkup(createElement(DerivedFacts, { marking: { ...marking, derived: [ppm] }, onChange: () => {} }));
    expect(html).toContain("Passengers per movement");
    expect(html).toContain("Passengers ÷ Movements");
  });
  it("adds derived facts to input tables only, leaving the engine's results untouched", () => {
    const results = { "input:traffic": traffic, other: traffic };
    const src = { fileName: "t.csv", raw: [], marking: { dataset: "traffic", columns: [{ name: "Version", role: "dimension" as const, type: "string" as const }], hierarchies: [], derived: [ppm] } };
    const out = withDerivedInputs(results, { traffic: src });
    expect(out["input:traffic"]!.columns.some((c) => c.name === ppm.name)).toBe(true);
    expect(out.other).toBe(traffic);
    expect(results["input:traffic"]).toBe(traffic);
    expect(withDerivedInputs(results, { traffic: { ...src, marking: { ...src.marking, derived: undefined } } })).toBe(results);
  });
});
