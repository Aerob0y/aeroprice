/** Actuals beside the forecast (UI-ACT-001, UI-ACT-002) on the Ridgeway demonstration airport. */
import { describe, expect, it } from "vitest";
import { actualYears, historyVersions, unpricedInputRows } from "../src/app/actuals.js";
import { withActuals, withBoldSeries } from "../src/app/components/ChartOptions.js";
import { airportState } from "./airports.js";

const raw = airportState("ridgeway");

describe("actuals beside the forecast", () => {
  it("finds the history version and the years it holds (covers UI-ACT-001)", () => {
    expect(historyVersions(raw)).toEqual(["Actuals"]);
    const years = actualYears(raw);
    expect(years["input:traffic"]?.length).toBeGreaterThan(0);
    expect(years["input:traffic"]).toEqual(["FY2025"]);
    expect(years["input:opex"]).toEqual(["FY2025"]);
  });

  it("gives the rows of input versions no pricing uses (covers UI-ACT-002)", () => {
    const rows = unpricedInputRows(raw, ["Minimal capex", "Last plan", "Major redevelopment"]);
    const versions = new Set(rows["input:traffic"]!.rows.map((r) => String(r.Version)));
    expect(versions.has("Actuals")).toBe(true);
    expect(versions.has("Minimal capex")).toBe(false);
  });
});

describe("marks on a chart", () => {
  const series = [{ name: "Actuals", type: "line", data: [1, 2] }, { name: "Minimal capex", type: "line", data: [1, 2, 3, 4] }];

  it("shades the actual years and labels the forecast after them (covers UI-ACT-001)", () => {
    const out = withActuals(series, ["FY2024", "FY2025", "FY2026", "FY2027"], ["FY2024", "FY2025"]);
    const area = (out[0]!.markArea as { data: [{ name?: string; xAxis: string }, { xAxis: string }][] }).data;
    expect(area.map(([a, b]) => [a.name, a.xAxis, b.xAxis])).toEqual([["Actuals", "FY2024", "FY2025"], ["Forecast", "FY2026", "FY2027"]]);
    expect(out[1]!.markArea).toBeUndefined();
    // A chart that draws none of the actual years is left as it was.
    expect(withActuals(series, ["FY2030"], ["FY2025"])).toEqual(series);
  });

  it("draws the shown version bold and the others thinner (covers GRA-BOLD-001)", () => {
    const out = withBoldSeries(series, "Minimal capex");
    expect((out[1]!.lineStyle as { width: number }).width).toBeGreaterThan((out[0]!.lineStyle as { width: number }).width);
    expect((out[0]!.lineStyle as { opacity: number }).opacity).toBeLessThan(1);
  });
});
