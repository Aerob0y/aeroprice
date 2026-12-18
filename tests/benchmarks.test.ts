/** Benchmarks across airports (GRA-BENCH-001 to 004, UI-REF-003). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { allBenchmarks, auBenchmarks, BENCHMARK_MEASURES, benchmarkMeasures, benchmarkSources, benchmarkYear, modelBenchmark, nzBenchmarks, readBenchmarks } from "../src/graphing/benchmarks.js";
import { MODEL_SERIES, parseReference } from "../src/graphing/referenceAirports.js";
import type { Table } from "../src/contracts/table.js";
import { modelNodes } from "../src/calc/registry.js";
import { Engine } from "../src/engine/engine.js";
import { applyPricings } from "../src/calc/pricings.js";
import { applyProjects, withProjectTables } from "../src/calc/projects.js";
import { withVersionPeriods } from "../src/calc/versions.js";
import { airportState } from "./airports.js";

const nz = nzBenchmarks(parseReference(readFileSync(new URL("../docs/reference/comcom/reference-airports.csv", import.meta.url), "utf8")));
const au = auBenchmarks(readFileSync(new URL("../docs/reference/accc/accc-airports.csv", import.meta.url), "utf8"));
const shipped = [...nz, ...au];
const REV = BENCHMARK_MEASURES[0].name;

/** A fictional benchmarks file (made-up airports and figures). */
const file = (rows: (string | null)[][]): Table => {
  const cols = ["Airport", "Year", "Measure", "Part", "Value", "Unit"];
  return { name: "benchmarks", columns: cols.map((name) => ({ name, role: "attribute", type: "string" })), rows: rows.map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i] ?? null]))) };
};

describe("benchmarks across airports", () => {
  it("ships the New Zealand and Australian airports and reads a loaded file (covers GRA-BENCH-001)", () => {
    expect([...new Set(shipped.map((r) => r.airport))].sort()).toEqual(["AKL", "BNE", "CHC", "MEL", "PER", "SYD", "WLG"]);
    // Sydney's 2024-25 aeronautical revenue per passenger, as the ACCC reports it ($29.43).
    const syd = au.find((r) => r.airport === "SYD" && r.year === "FY2025" && r.measure === REV)!;
    expect(Number(syd.value)).toBeCloseTo(29.43, 2);
    expect(syd.unit).toBe("A$ per passenger");
    expect(nz.find((r) => r.airport === "AKL" && r.measure === REV)!.unit).toBe("NZ$ per passenger");
    const loaded = readBenchmarks(file([["Harbourside Regional", "2025", REV, "Airfield", "7.5", "NZ$ per passenger"], ["SYD", "FY2025", REV, "Aeronautical", "30", "A$ per passenger"]]));
    expect(loaded[0]!.year).toBe("FY2025");
    const all = allBenchmarks(shipped, loaded);
    expect(all.filter((r) => r.airport === "SYD" && r.year === "FY2025" && r.measure === REV).map((r) => r.value)).toEqual(["30"]);
    expect(() => readBenchmarks(file([["X", "soon", REV, "", "1"]]))).toThrow(/row 1/);
    expect(() => readBenchmarks(file([["X", "FY2025", REV, "", "lots"]]))).toThrow(/not a number/);
    expect(benchmarkMeasures(all)[0]).toBe(REV);
    // No calculation node reads it.
    const s = airportState("ridgeway");
    expect(modelNodes({ ...s.datasets, benchmarks: file([]) }).some((n) => n.reads.datasets.includes("benchmarks"))).toBe(false);
  });

  it("draws one bar per airport for a year, largest first, and the model in its own colour (covers GRA-BENCH-002, GRA-BENCH-003, GRA-BENCH-004, UI-REF-003)", () => {
    const model = withVersionPeriods(withProjectTables(applyProjects(applyPricings(airportState("ridgeway")))));
    const e = new Engine(modelNodes(model.datasets));
    e.run(model);
    const results = Object.fromEntries(e.order.map((id) => [id, e.result(id)]));
    const own = modelBenchmark(results, "Minimal capex", REV)!;
    expect(own.get("FY2030")!.size).toBeGreaterThan(0);
    expect(modelBenchmark(results, "Minimal capex", BENCHMARK_MEASURES[6].name)).toBeNull();
    const data = benchmarkYear(shipped, REV, "FY2025", own, "FY2030");
    expect(data.categories[0]).toBe("Sydney (A$)");
    expect(data.categories).toContain("Auckland (NZ$)");
    expect(data.categories.at(-1)).toBe(`${MODEL_SERIES} FY2030`);
    const mine = data.series.find((s) => s.name === MODEL_SERIES)!;
    expect(mine.values.filter((v) => v !== null)).toHaveLength(1);
    expect(data.series.filter((s) => s.name !== MODEL_SERIES).every((s) => s.values.at(-1) === null)).toBe(true);
    const total = (cat: string) => data.series.reduce((t, s) => t + Number(s.values[data.categories.indexOf(cat)] ?? 0), 0);
    for (let i = 1; i < data.categories.length - 1; i++) expect(total(data.categories[i - 1]!)).toBeGreaterThanOrEqual(total(data.categories[i]!));
    expect(benchmarkSources(shipped, REV, "FY2025")).toEqual(["Commerce Commission information disclosure database", "ACCC airport monitoring report 2024-25"]);
  }, 120_000);
});
