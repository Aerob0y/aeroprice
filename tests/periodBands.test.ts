/** Pricing periods shaded on charts by year (docs/modules/graphing/spec.md GRA-BAND-001, 002; ui/spec.md UI-BAND-001). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ChartView, type ChartData } from "../src/contracts/chart.js";
import { chartOption } from "../src/app/components/Chart.js";
import { viewDecorate } from "../src/app/components/ChartOptions.js";
import { BAND_FILL, BAND_SERIES, bandAreas, OUTSIDE_FILL, periodBands, withPeriodBands } from "../src/graphing/periodBands.js";

const years = ["FY2025", "FY2026", "FY2027", "FY2028", "FY2029", "FY2030", "FY2031"];
const starts = [{ period: "PSE5", at: "FY2029" }, { period: "PSE4", at: "FY2026" }, { period: "PSE6", at: "FY2034" }];
const data: ChartData = { categories: years, series: [{ name: "Airfield", values: years.map(() => "10") }, { name: "Terminal", values: years.map(() => "5") }], seriesColumn: "Group", unit: "$000" };
type Area = [{ xAxis: number; name: string; itemStyle: { color: string } }, { xAxis: number }];
const bandOf = (o: { series?: unknown }) => (o.series as { name: string; markArea?: { data: Area[] } }[]).find((s) => s.name === BAND_SERIES);

describe("pricing periods shaded", () => {
  it("shades each period from its first year to the year before the next, named, kept with the chart (covers GRA-BAND-001)", () => {
    // PSE6 starts off the axis; years before PSE4 are in no band.
    expect(periodBands(starts, years)).toEqual([{ period: "PSE4", from: 1, to: 3 }, { period: "PSE5", from: 4, to: 6 }]);
    expect(periodBands([{ period: "A", at: "FY2026" }, { period: "B", at: "FY2026" }], years)).toEqual([{ period: "A", from: 1, to: 6 }]);
    const areas = bandAreas(periodBands(starts, years), years, { mode: "each" });
    expect(areas).toEqual([
      { from: 0.5, to: 3.5, name: "PSE4", fill: BAND_FILL },
      { from: 3.5, to: 6.5, name: "PSE5", fill: "rgba(0, 0, 0, 0)" },
    ]);
    const base = chartOption(data, "stacked", "Capex", undefined, false);
    const shaded = withPeriodBands(base, years, starts, { mode: "each" });
    const names = (shaded.series as { name: string }[]).map((s) => s.name);
    // Added last, so every data series keeps its place; the legend lists only the data.
    expect(names).toEqual([...(base.series as { name: string }[]).map((s) => s.name), BAND_SERIES]);
    expect((shaded as unknown as { legend: { data: string[] } }).legend.data).toEqual(["Airfield", "Terminal"]);
    const band = bandOf(shaded)!;
    expect(band).toMatchObject({ type: "line", data: [], silent: true, tooltip: { show: false } });
    expect(band.markArea!.data.map(([a, b]) => [a.xAxis, b.xAxis, a.name])).toEqual([[0.5, 3.5, "PSE4"], [3.5, 6.5, "PSE5"]]);
    expect((shaded.grid as { top: number }).top).toBeGreaterThanOrEqual(80);
    // On a hidden value axis exactly under the years, zoomed with them.
    expect(band).toMatchObject({ xAxisIndex: 1 });
    expect((shaded as unknown as { xAxis: unknown[] }).xAxis[1]).toMatchObject({ type: "value", show: false, min: -0.5, max: 6.5 });
    expect((shaded as unknown as { dataZoom: { xAxisIndex: number[] }[] }).dataZoom[0]!.xAxisIndex).toEqual([0, 1]);
    expect(withPeriodBands(base, years, [], { mode: "each" })).toBe(base);
    // Kept with the chart's options; drawn by the chart's own decoration wherever it is drawn.
    expect(ChartView.parse({ periods: { mode: "each" } }).periods).toEqual({ mode: "each" });
    expect(ChartView.parse({ periods: { mode: "outside", period: "PSE5" } }).periods).toEqual({ mode: "outside", period: "PSE5" });
    expect(() => ChartView.parse({ periods: { mode: "outside" } })).toThrow();
    const drawn = viewDecorate({ periods: { mode: "each" } }, { periodStarts: starts })!(base as never, data);
    expect(bandOf(drawn)).toBeDefined();
    expect(viewDecorate({ periods: { mode: "each" } }, {})).toBeUndefined();
    // With labels too, the labels still land on the data series.
    const both = viewDecorate({ periods: { mode: "each" }, labels: "ends" }, { periodStarts: starts })!(base as never, data);
    expect(((both.series as { data: unknown[] }[])[0]!.data[0] as { label?: unknown }).label).toBeDefined();
  });

  it("shades the years outside the chosen period grey (covers GRA-BAND-002)", () => {
    const bands = periodBands(starts, years);
    expect(bandAreas(bands, years, { mode: "outside", period: "PSE4" })).toEqual([
      { from: -0.5, to: 0.5, name: "", fill: OUTSIDE_FILL },
      { from: 0.5, to: 3.5, name: "PSE4", fill: "rgba(0, 0, 0, 0)" },
      { from: 3.5, to: 6.5, name: "", fill: OUTSIDE_FILL },
    ]);
    expect(bandAreas(bands, years, { mode: "outside", period: "PSE5" })).toEqual([
      { from: -0.5, to: 3.5, name: "", fill: OUTSIDE_FILL },
      { from: 3.5, to: 6.5, name: "PSE5", fill: "rgba(0, 0, 0, 0)" },
    ]);
    expect(bandAreas(bands, years, { mode: "outside", period: "PSE9" })).toEqual([]);
    const base = chartOption(data, "bar", "Capex", undefined, false);
    expect(withPeriodBands(base, years, starts, { mode: "outside", period: "PSE9" })).toBe(base);
  });

  it("offers Pricing periods where a chart runs by year and its version has periods (covers UI-BAND-001)", () => {
    const page = readFileSync("src/app/components/ChartPage.tsx", "utf8");
    expect(page).toContain('{spec.x === "FY" && periodStarts.length > 0 && <PeriodsPick className="lab-check" value={view.periods}');
    const options = readFileSync("src/app/components/ChartOptions.tsx", "utf8");
    expect(options).toContain("{isYears && !!props.periodStarts?.length && <PeriodsPick value={view.periods}");
    for (const words of ["Not shaded", "Shade each period", "Shade all but {p}"]) expect(options).toContain(words);
    const app = readFileSync("src/app/App.tsx", "utf8");
    expect(app.match(/<Explorer table=\{table\} spec=\{(spec|c)\} prices=\{results\.prices\}/g)).toHaveLength(2);
  });
});
