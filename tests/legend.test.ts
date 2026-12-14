/** Legends wrap onto rows and never page (GRA-LEGEND-001). */
import { describe, expect, it } from "vitest";
import { chartOption, fitLegend, legendRows } from "../src/app/components/Chart.js";
import type { ChartData } from "../src/contracts/chart.js";

const names = Array.from({ length: 12 }, (_, i) => `Cost centre number ${i + 1}`);
const data: ChartData = { categories: ["FY2027", "FY2028"], series: names.map((name, i) => ({ name, values: [String(i + 1), String(i + 2)] })), unit: "$000", seriesColumn: "Cost centre" };

describe("wrapping legend (covers GRA-LEGEND-001)", () => {
  it("counts the rows a legend needs at a width", () => {
    expect(legendRows([], 500)).toBe(0);
    expect(legendRows(["A", "B"], 500)).toBe(1);
    expect(legendRows(names, 2000)).toBeLessThan(legendRows(names, 400));
    expect(legendRows(names, 400)).toBeGreaterThan(2);
  });

  it("draws a plain legend and leaves the plot room for every row", () => {
    const o = chartOption(data, "stacked", "Opex", "$000", false) as unknown as { legend: { type: string }; grid: { bottom: number } };
    expect(o.legend.type).toBe("plain");
    const wide = fitLegend(o, 1600) as typeof o;
    const narrow = fitLegend(o, 420) as typeof o;
    expect(wide.legend.type).toBe("plain");
    expect(narrow.grid.bottom).toBe(12 + legendRows(names, 420 - 16) * 22);
    expect(narrow.grid.bottom).toBeGreaterThan(wide.grid.bottom);
    // A hidden legend, or one series, changes nothing.
    const one = chartOption({ ...data, series: data.series.slice(0, 1) }, "bar", "Opex", "$000", false);
    expect(fitLegend(one, 420)).toEqual(one);
  });
});
