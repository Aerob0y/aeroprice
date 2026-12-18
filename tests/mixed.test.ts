/** Charts that mix bars and lines (docs/modules/graphing/spec.md GRA-MIX-001..003; ui/spec.md UI-MIX-001). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ChartView, type ChartData } from "../src/contracts/chart.js";
import { chartOption, retotal } from "../src/app/components/Chart.js";
import { viewDecorate } from "../src/app/components/ChartOptions.js";
import { comparedLineName, dollarsPerUnit, PER_PASSENGER, perPassengerValues, withComparedLine, withDrawnSeries, withLines, withPerPassenger, withRightAxis } from "../src/graphing/mixed.js";
import { nativeChartOf } from "../src/graphing/pptxChart.js";
import { withPeriodBands } from "../src/graphing/periodBands.js";

const years = ["FY2026", "FY2027", "FY2028"];
const data: ChartData = {
  categories: years,
  series: [{ name: "Domestic", values: ["100", "110", "120"] }, { name: "International", values: ["50", "60", "70"] }, { name: "Per passenger", values: ["2", "2.5", "3"] }],
  seriesColumn: "Market",
  unit: "pax",
};
type S = { name: string; type: string; stack?: unknown; yAxisIndex?: number; silent?: boolean; data: (number | null)[]; lineStyle?: { type?: string } };
const seriesOf = (o: { series?: unknown }) => o.series as S[];

describe("charts that mix bars and lines", () => {
  it("draws named bars as lines out of their stack, and the totals add up only the bars left (covers GRA-MIX-001)", () => {
    const base = chartOption(data, "stacked", "Passengers", undefined, false);
    const mixed = withLines(base, ["Per passenger"]);
    const line = seriesOf(mixed).find((s) => s.name === "Per passenger")!;
    expect(line.type).toBe("line");
    expect(line.stack).toBeUndefined();
    expect(seriesOf(mixed).find((s) => s.name === "Domestic")!.type).toBe("bar");
    const totals = seriesOf(retotal(mixed, data, "stacked", undefined)).filter((s) => s.silent && /^Total/.test(s.name));
    expect(totals).toHaveLength(1);
    // 150 in FY2026, not 152: the line is not part of the stack any more.
    const label = (totals[0] as unknown as { label: { formatter: (p: { dataIndex: number }) => string } }).label.formatter({ dataIndex: 0 });
    expect(label).toBe("150");
    expect(withLines(base, [])).toBe(base);
  });

  it("reads named series against a right-hand axis with no gridlines (covers GRA-MIX-002)", () => {
    const base = chartOption(data, "stacked", "Passengers", undefined, false);
    const right = withRightAxis(withLines(base, ["Per passenger"]), ["Per passenger"]);
    const axes = right.yAxis as unknown as { position?: string; splitLine?: { show?: boolean }; axisLabel?: unknown }[];
    expect(axes).toHaveLength(2);
    expect(axes[1]!.position).toBe("right");
    expect(axes[1]!.splitLine?.show).toBe(false);
    expect(axes[1]!.axisLabel).toBe(axes[0]!.axisLabel);
    expect(seriesOf(right).find((s) => s.name === "Per passenger")!.yAxisIndex).toBe(1);
    expect(seriesOf(right).find((s) => s.name === "Domestic")!.yAxisIndex).toBeUndefined();
    expect(withRightAxis(base, ["Not drawn"])).toBe(base);
  });

  it("draws the compared pricing's total as a dashed line, blank where it has no category (covers GRA-MIX-003)", () => {
    const base = chartOption(data, "stacked", "Passengers", undefined, false);
    const compared: ChartData = { categories: ["FY2027", "FY2028", "FY2029"], series: [{ name: "Domestic", values: ["90", "95", "99"] }, { name: "International", values: ["40", "45", "49"] }], seriesColumn: "Market", unit: "pax" };
    const out = withComparedLine(base, years, compared, "Last proposal");
    const line = seriesOf(out).find((s) => s.name === comparedLineName("Last proposal"))!;
    expect(line.name).toBe("Last proposal (total)");
    expect(line.data).toEqual([null, 130, 140]);
    expect(line.lineStyle?.type).toBe("dashed");
    expect((out as unknown as { legend: { data: string[] } }).legend.data).toContain("Last proposal (total)");
    expect(withComparedLine(base, years, null, "x")).toBe(base);
  });

  it("offers the choices as chart options kept with the view (covers UI-MIX-001)", () => {
    const view = ChartView.parse({ lines: ["Per passenger"], right: ["Per passenger"], comparedLine: true });
    const decorate = viewDecorate(view, { compared: { data, name: "Last proposal" } })!;
    const out = decorate(chartOption(data, "stacked", "Passengers", undefined, false) as never, data);
    expect(seriesOf(out).find((s) => s.name === "Per passenger")).toMatchObject({ type: "line", yAxisIndex: 1 });
    expect(seriesOf(out).some((s) => s.name === "Last proposal (total)")).toBe(true);
    const page = readFileSync("src/app/components/ChartPage.tsx", "utf8");
    const pane = readFileSync("src/app/components/ChartOptions.tsx", "utf8");
    for (const src of [page, pane]) {
      expect(src).toContain('label="Draw as lines"');
      expect(src).toContain('label="Right-hand axis"');
    }
    expect(page).toContain("total as a line");
  });

  it("puts the compared line in the chart's downloads, leaving totals and marks out (covers GRA-MIX-004)", () => {
    const compared: ChartData = { categories: years, series: [{ name: "Domestic", values: ["90", "95", "99"] }], seriesColumn: "Market", unit: "pax" };
    const drawn = withPeriodBands(retotal(withComparedLine(chartOption(data, "stacked", "Passengers", undefined, false), years, compared, "Last proposal"), data, "stacked", undefined), years, [{ period: "P1", at: "FY2026" }], { mode: "each" });
    const out = withDrawnSeries(data, drawn);
    expect(out.series.map((s) => s.name)).toEqual(["Domestic", "International", "Per passenger", "Last proposal (total)"]);
    expect(out.series[3]!.values).toEqual(["90", "95", "99"]);
    const plain = chartOption(data, "stacked", "Passengers", undefined, false);
    expect(withDrawnSeries(data, retotal(plain, data, "stacked", undefined))).toBe(data);
    for (const f of ["src/app/components/Chart.tsx", "src/app/components/KeyCharts.tsx"]) expect(readFileSync(f, "utf8")).toContain("withDrawnSeries(src.data(), src.option())");
  });

  it("draws the total per passenger in dollars on its own right-hand axis (covers GRA-MIX-005)", () => {
    const money: ChartData = { categories: years, series: [{ name: "Airfield", values: ["300", "100", null] }, { name: "Terminal", values: ["200", "100", null] }], seriesColumn: "Group", unit: "$000" };
    const pax = new Map([["FY2026", "250000"], ["FY2027", "0"]]);
    expect(dollarsPerUnit("$000")).toBe(1000);
    expect(dollarsPerUnit("$m, nominal")).toBe(1_000_000);
    expect(dollarsPerUnit("$000 in 2026 dollars")).toBe(1000);
    expect(dollarsPerUnit("NZD000")).toBe(1000);
    expect(dollarsPerUnit("AUD000")).toBeNull();
    expect(dollarsPerUnit("passengers")).toBeNull();
    // $500,000 over 250,000 passengers is $2.00; no passengers and no total are blank.
    expect(perPassengerValues(money, pax, 1000)).toEqual(["2", null, null]);
    const base = chartOption(money, "stacked", "Opex", undefined, false);
    const out = withPerPassenger(base, ["2", "2.5", null]);
    const axes = out.yAxis as unknown as { position?: string; axisLabel: { formatter: (v: number) => string } }[];
    expect(axes).toHaveLength(2);
    expect(axes[1]!.axisLabel.formatter(2.5)).toBe("$2.50");
    expect(seriesOf(out).find((s) => s.name === PER_PASSENGER)).toMatchObject({ type: "line", yAxisIndex: 1, data: [2, 2.5, null] });
    // With a right axis already there, the line gets a third.
    const both = withPerPassenger(withRightAxis(base, ["Terminal"]), ["2", "2.5", null]);
    expect((both.yAxis as unknown as unknown[]).length).toBe(3);
    expect(seriesOf(both).find((s) => s.name === PER_PASSENGER)!.yAxisIndex).toBe(2);
    // The real PowerPoint chart keeps the dollars as they are (its own axis, not the left one's $m scale).
    expect(nativeChartOf(both, { factor: 0.001, decimals: 1 })!.series.find((s) => s.name === PER_PASSENGER)!.values).toEqual([2, 2.5, null]);
    expect(withPerPassenger(base, [null, null, null])).toBe(base);
    const decorate = viewDecorate(ChartView.parse({ perPassenger: true }), { passengers: pax })!;
    expect(seriesOf(decorate(base as never, money)).some((s) => s.name === PER_PASSENGER)).toBe(true);
    // A chart that is not money (passengers) gets no line and no extra axis.
    expect(Array.isArray(decorate(chartOption(data, "stacked", "Passengers", undefined, false) as never, data).yAxis)).toBe(false);
    expect(readFileSync("src/app/components/ChartPage.tsx", "utf8")).toContain("Per passenger line");
  });
});
