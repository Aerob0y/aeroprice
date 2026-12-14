/**
 * Other airports (GRA-REF-001 to 004, UI-REF-001, 002). The reference file holds real public figures, so these tests
 * check its shape only and test the sums on invented rows for fictional airports "AAA" and "BBB" (AGENTS.md rule 8).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { modelNodes } from "../src/calc/registry.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import {
  modelFigures, MODEL_SERIES, parseReference, REFERENCE_MEASURES, referenceSplit, referenceTrend, referenceYears, type ReferenceRow,
} from "../src/graphing/referenceAirports.js";
import { ReferenceAirportsPage } from "../src/app/components/ReferenceAirports.js";
import { southlakeState } from "./southlake.js";

const measure = (id: string) => REFERENCE_MEASURES.find((m) => m.id === id)!;
const row = (airport: string, fy: string, m: string, part: string, value: string, unit = "$000"): ReferenceRow => ({ airport, fy, periodEnd: "", measure: m, part, value, unit });
const FAKE: ReferenceRow[] = [
  row("AAA", "FY2024", "Passengers", "Domestic", "800000", "passengers"),
  row("AAA", "FY2024", "Passengers", "International", "200000", "passengers"),
  row("AAA", "FY2024", "Opex", "Airfield", "3000"),
  row("AAA", "FY2024", "Opex", "Terminal", "5000"),
  row("AAA", "FY2024", "Landings", "International", "1000", "landings"),
  row("AAA", "FY2024", "Landings", "Domestic 30t and over", "4000", "landings"),
  row("AAA", "FY2024", "Landings", "Domestic 3t to 30t", "4000", "landings"),
  row("BBB", "FY2024", "Passengers", "Domestic", "500000", "passengers"),
  row("BBB", "FY2024", "Opex", "Airfield", "1000"),
  row("BBB", "FY2025", "Opex", "Airfield", "1200"),
];

describe("reference airports file", () => {
  const csv = readFileSync(new URL("../docs/reference/comcom/reference-airports.csv", import.meta.url), "utf8");
  it("reads the bundled extract, holding only Auckland, Wellington and Christchurch, and refuses a malformed file (covers GRA-REF-001)", () => {
    const rows = parseReference(csv);
    expect([...new Set(rows.map((r) => r.airport))].sort()).toEqual(["AKL", "CHC", "WLG"]);
    for (const m of REFERENCE_MEASURES) expect(rows.some((r) => r.measure === m.measure)).toBe(true);
    expect(() => parseReference("Airport,FY\nAAA,FY2024")).toThrow(/header/);
    expect(() => parseReference("Airport,FY,Period end,Measure,Part,Value,Unit\nAAA,FY2024,,Opex,Airfield,abc,$000")).toThrow(/not a number/);
  });
  it("is read by no calculation node, so it never reaches the model's numbers (covers GRA-REF-001)", () => {
    const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
    const readers = walk("src").filter((f) => /reference-airports|referenceAirports/.test(readFileSync(f, "utf8")));
    expect(readers.every((f) => !f.startsWith(join("src", "calc")) && !f.startsWith(join("src", "engine")))).toBe(true);
  });
});

describe("other airports charts", () => {
  it("adds every part of an airport's year and divides by its passengers, a missing denominator leaving a gap (covers GRA-REF-003)", () => {
    const d = referenceTrend(FAKE, measure("opex"), null, ["AAA", "BBB"]);
    expect(d.categories).toEqual(["FY2024", "FY2025"]);
    expect(d.series.map((s) => s.name)).toEqual(["AAA", "BBB"]);
    expect(d.series[0]!.values).toEqual(["8", null]);
    expect(d.series[1]!.values).toEqual(["2", null]);
    expect(d.aggregation).toEqual({ kind: "ratio", acrossCategories: false, acrossSeries: false });
  });
  it("splits a year by part per passenger, parts adding to the whole, and passengers per landing by market (covers GRA-REF-004)", () => {
    const d = referenceSplit(FAKE, measure("opex"), "FY2024", null, null, ["AAA"]);
    expect(d.categories).toEqual(["AAA FY2024"]);
    expect(d.series.map((s) => [s.name, s.values[0]])).toEqual([["Airfield", "3"], ["Terminal", "5"]]);
    expect(d.aggregation?.acrossSeries).toBe(true);
    const pax = referenceSplit(FAKE, measure("paxPerLanding"), "FY2024", null, null, ["AAA"]);
    expect(pax.series.map((s) => [s.name, s.values[0]])).toEqual([["Domestic", "100"], ["International", "200"]]);
    expect(pax.aggregation?.acrossSeries).toBe(false);
    expect(referenceTrend(FAKE, measure("paxPerLanding"), null, ["AAA"]).series[0]!.values).toEqual(["111.1111"]);
    expect(referenceYears(FAKE, measure("opex"))).toEqual(["FY2024", "FY2025"]);
  });

  const state = southlakeState();
  const engine = new Engine(modelNodes(state.datasets));
  engine.run(state);
  const results: Record<string, Table> = Object.fromEntries(["average_price", "building_blocks", "prices"].map((n) => [n, engine.result(n)]));
  const version = String(results.average_price!.rows[0]!.Version);

  it("takes the model's own figure from its results: priced end points' opex over the passengers priced (covers GRA-REF-002)", () => {
    const own = modelFigures(results, version, measure("opex"))!;
    const fy = String(results.average_price!.rows.find((r) => String(r.Version) === version)!.FY);
    expect(own.passengers.get(fy)!.toString()).toBe(String(results.average_price!.rows.find((r) => String(r.Version) === version && String(r.FY) === fy)!.Passengers).replace(/\.0+$/, ""));
    const d = referenceTrend([], measure("opex"), own, []);
    expect(d.series.map((s) => s.name)).toEqual([MODEL_SERIES]);
    expect(d.categories).toContain(fy);
    expect(modelFigures(results, version, measure("income"))).toBeNull();
    // Opex by cost type: the model has no such split, so one total.
    const types = modelFigures(results, version, measure("opexType"))!;
    expect(new Set([...types.values.keys()].map((k) => (JSON.parse(k) as string[])[1]))).toEqual(new Set([MODEL_SERIES]));
  });

  it("draws the Other airports page with the chosen version beside the reference airports (covers UI-REF-001, UI-REF-002)", () => {
    const html = renderToStaticMarkup(createElement(ReferenceAirportsPage, { results, pick: { version, baseline: null }, bar: null }));
    expect(html).toContain("Other airports");
    expect(html).toContain("comparison only");
    for (const name of ["Auckland", "Wellington", "Christchurch"]) expect(html).toContain(name);
    for (const m of REFERENCE_MEASURES) expect(html).toContain(`>${m.name}</option>`);
    expect(html).toContain(`${MODEL_SERIES} (${version})`);
  });
});
