/** Value labels on charts (docs/modules/graphing/spec.md GRA-LABEL-001 to 003). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ChartSpec, ChartView, type ChartData } from "../src/contracts/chart.js";
import { chartOption } from "../src/app/components/Chart.js";
import { viewDecorate } from "../src/app/components/ChartOptions.js";
import { withPeriodLabels } from "../src/app/components/Views.js";
import { LABEL_MODES, labelIndexes, labelledSeries, labelSide, withValueLabels } from "../src/graphing/labels.js";

const years = ["FY2026", "FY2027", "FY2028", "FY2029", "FY2030"];
const data: ChartData = {
  categories: years,
  series: [
    { name: "Domestic", values: [null, "10", "11", "12", "13"] },
    { name: "International", values: ["20", "19", "5", "4", null] },
  ],
  seriesColumn: "Market",
  unit: "$ per passenger",
  aggregation: { kind: "none", acrossCategories: false, acrossSeries: false },
};
type Point = number | null | { value: number; label: { show: boolean; position: string; formatter: () => string; textBorderColor?: string } };
const points = (o: { series?: unknown }, i: number) => (o.series as { data: Point[] }[])[i]!.data;
const labelled = (o: { series?: unknown }, i: number) =>
  points(o, i)
    .map((p, j) => (p !== null && typeof p === "object" ? `${years[j]}:${p.label.position}:${p.label.formatter()}` : null))
    .filter(Boolean);

describe("value labels", () => {
  it("offers none, every value, first and last, or period starts, kept with the chart (covers GRA-LABEL-001)", () => {
    expect(LABEL_MODES.map((m) => m.value)).toEqual(["none", "all", "ends", "periods"]);
    const values = data.series[0]!.values;
    expect(labelIndexes("all", years, values)).toEqual([1, 2, 3, 4]);
    expect(labelIndexes("ends", years, values)).toEqual([1, 4]);
    expect(labelIndexes("ends", years, [null, "3", null])).toEqual([1]);
    expect(labelIndexes("ends", years, [null, null])).toEqual([]);
    expect(labelIndexes("periods", years, values, ["FY2026", "FY2028"])).toEqual([2]);
    expect(labelIndexes("periods", years, values)).toEqual([]);
    // Kept in the chart's options; left out means none, so older charts load unchanged.
    expect(ChartView.parse({ labels: "ends" }).labels).toBe("ends");
    expect(ChartView.parse({}).labels).toBeUndefined();
    expect(() => ChartView.parse({ labels: "some" })).toThrow();
    const spec = ChartSpec.parse({ id: "c", title: "t", node: "n", measure: "m", x: "FY", series: null, options: { labels: "periods" } });
    expect(spec.options?.labels).toBe("periods");
    // Only the chosen version's series are labelled when several versions are drawn.
    const versions: ChartData = { ...data, series: [{ ...data.series[0]!, version: "Base" }, { ...data.series[1]!, version: "Board" }], versions: { list: ["Base", "Board"], primary: "Base" } };
    expect(labelledSeries(versions)).toEqual([true, false]);
    expect(labelledSeries(data)).toEqual([true, true]);
    const page = readFileSync("src/app/components/ChartPage.tsx", "utf8");
    expect(page).toContain('<LabelsPick className="lab-check" value={view.labels}');
    expect(readFileSync("src/app/components/ChartOptions.tsx", "utf8")).toContain("<LabelsPick value={view.labels}");
  });

  it("labels the upper lines above and the lower lines below their points (covers GRA-LABEL-002)", () => {
    expect(labelSide(0, [5])).toBe("top");
    expect(labelSide(0, [5, 9])).toBe("bottom");
    expect(labelSide(1, [5, 9])).toBe("top");
    expect([0, 1, 2].map((i) => labelSide(i, [1, 3, 2]))).toEqual(["bottom", "top", "top"]);
    expect([0, 1].map((i) => labelSide(i, [4, 4]))).toEqual(["top", "bottom"]);
    expect(labelSide(1, [5, null])).toBe("top");
    const o = withValueLabels(chartOption(data, "line", "t", undefined, false), data, "all", (v) => v.toFixed(1));
    // Domestic runs under International to FY2027, then over it.
    expect(labelled(o, 0)).toEqual(["FY2027:bottom:10.0", "FY2028:top:11.0", "FY2029:top:12.0", "FY2030:top:13.0"]);
    expect(labelled(o, 1)).toEqual(["FY2026:top:20.0", "FY2027:top:19.0", "FY2028:bottom:5.0", "FY2029:bottom:4.0"]);
    // The period-start price labels follow the same rule: the chosen version under the other one is labelled below.
    const versions: ChartData = { ...data, series: [{ ...data.series[0]!, version: "Base" }, { ...data.series[1]!, version: "Board" }], versions: { list: ["Base", "Board"], primary: "Base" } };
    const marked = withPeriodLabels([{ period: "P1", at: "FY2027" }, { period: "P2", at: "FY2029" }], (v) => `$${v.toFixed(2)}`)(
      { series: versions.series.map((s) => ({ name: s.name, type: "line", data: s.values.map((v) => (v === null ? null : Number(v))) })) },
      versions,
    );
    expect(labelled(marked, 0)).toEqual(["FY2027:bottom:$10.00", "FY2029:top:$12.00"]);
    expect(labelled(marked, 1)).toEqual([]);
    expect((marked.series as { labelLayout?: unknown }[])[0]!.labelLayout).toEqual({ hideOverlap: true });
  });

  it("writes labels in the chart's scale, placed by chart type, never over each other (covers GRA-LABEL-003)", () => {
    const money: ChartData = { ...data, unit: "$", series: [{ name: "Opex", values: ["1200000", "-300000", null, "2500000", "0"] }, { name: "Capex", values: ["400000", "500000", "600000", null, null] }] };
    const bars = viewDecorate({ labels: "all" })!(chartOption(money, "bar", "t", undefined, false) as never, money);
    // The axis is in $m, so the labels are too; a negative bar is labelled under it.
    expect(labelled(bars, 0)).toEqual(["FY2026:top:1.2", "FY2027:bottom:-0.3", "FY2029:top:2.5", "FY2030:top:0.0"]);
    expect((bars.series as { labelLayout?: unknown }[])[0]!.labelLayout).toEqual({ hideOverlap: true });
    expect((points(bars, 0)[0] as { label: { textBorderColor?: string } }).label.textBorderColor).toBe("#ffffff");
    const stacked = viewDecorate({ labels: "ends" })!(chartOption(money, "stacked", "t", undefined, false) as never, money);
    expect(labelled(stacked, 0)).toEqual(["FY2026:inside:1.2", "FY2030:inside:0.0"]);
    expect(labelled(stacked, 1)).toEqual(["FY2026:inside:0.4", "FY2028:inside:0.6"]);
    // The stack totals stay as they were.
    expect((stacked.series as { name: string }[]).map((s) => s.name)).toEqual(["Opex", "Capex", "Total"]);
    const starts = viewDecorate({ labels: "periods" }, { periodStarts: [{ period: "P1", at: "FY2027" }, { period: "P2", at: "FY2029" }] })!(chartOption(money, "line", "t", undefined, false) as never, money);
    expect(labelled(starts, 0)).toEqual(["FY2027:bottom:-0.3", "FY2029:top:2.5"]);
    expect(labelled(starts, 1)).toEqual(["FY2027:top:0.5"]);
    // A point with its own label keeps it; default options change nothing.
    const own = withValueLabels({ series: [{ type: "line", data: [{ value: 1, label: { show: true, position: "left", formatter: () => "kept" } }, 2] }] }, { ...data, categories: ["a", "b"], series: [{ name: "x", values: ["1", "2"] }] }, "all", String);
    expect(points(own, 0).map((p) => (p !== null && typeof p === "object" ? `${p.label.position}:${p.label.formatter()}` : null))).toEqual(["left:kept", "top:2"]);
    expect(viewDecorate({})).toBeUndefined();
  });
});
