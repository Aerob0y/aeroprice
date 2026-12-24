/** Chart style from the input files: export ratios, colours, and Download image on every chart. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ChartData } from "../src/contracts/chart.js";
import { parseCsv } from "../src/inputs/csv.js";
import { chartOption, fitTitle, onCategories, withAxes, withDownload, withLock } from "../src/app/components/Chart.js";
import { chartStyleOf, HOUSE_COLOURS, inStyle } from "../src/app/chartStyle.js";
import { DEFAULT_RATIOS, hexColour, parseRatio, readChartStyle, recolour, sizeForRatio, tintOf } from "../src/graphing/chartStyle.js";
import { DEFAULT_WIDTH, IMAGE_SIZES, imageOption } from "../src/app/components/imageExport.js";
import { SERIES, TINTS, WARM_GREY } from "../src/app/theme.js";

const house = HOUSE_COLOURS;
const rows = (...r: string[][]) => [["Setting", "Name", "Value"], ...r];

const data: ChartData = {
  categories: ["FY2027", "FY2028"],
  series: [
    { name: "Terminal", values: ["1", "2"] },
    { name: "Airfield", values: ["3", "4"] },
    { name: "Fuel farm", values: ["5", "6"] },
  ],
  unit: "$000",
} as ChartData;

describe("chart style input file", () => {
  it("offers the file's ratios in order, else the common ratios (covers GRA-STYLE-001)", () => {
    expect(readChartStyle(undefined, house).ratios).toEqual(DEFAULT_RATIOS);
    expect(DEFAULT_RATIOS.map((r) => `${r.width}:${r.height}`)).toEqual(["16:9", "4:3", "3:2", "1:1", "21:9", "9:16"]);
    const style = readChartStyle(rows(["Ratio", "Board pack", "16x9"], ["ratio", "", "1.91:1"], ["Ratio", "Tall 2:3", "2 : 3"]), house);
    expect(style.ratios).toEqual([
      { label: "Board pack 16:9", width: 16, height: 9 },
      { label: "1.91:1", width: 1.91, height: 1 },
      { label: "Tall 2:3", width: 2, height: 3 },
    ]);
    expect(parseRatio("16:0")).toBeNull();
    expect(parseRatio("wide")).toBeNull();
    // Only bad ratio rows: the defaults stay and the row is named.
    const bad = readChartStyle(rows(["Ratio", "Odd", "wide"]), house);
    expect(bad.ratios).toEqual(DEFAULT_RATIOS);
    expect(bad.problems).toEqual(['Row 2: "wide" is not a ratio such as 16:9.']);
    // Columns are found by name in any order and case.
    expect(readChartStyle([["value", "SETTING", "Name"], ["5:4", "Ratio", "Print"]], house).ratios).toEqual([{ label: "Print 5:4", width: 5, height: 4 }]);
    expect(readChartStyle([["A", "B"]], house).problems[0]).toMatch(/Setting, Name and Value/);
    // The height follows the ratio at the chosen width.
    expect(sizeForRatio({ width: 16, height: 9 }, 1600)).toEqual({ width: 1600, height: 900 });
    expect(sizeForRatio({ width: 1.91, height: 1 }, 1200)).toEqual({ width: 1200, height: 628 });
  });

  it("reads Series n, Other and named colours, keeping the house colours where none is set (covers GRA-STYLE-002)", () => {
    expect(readChartStyle(undefined, house).colours).toBeNull();
    expect(readChartStyle(rows(["Ratio", "Wide", "16:9"]), house).colours).toBeNull();
    const style = readChartStyle(rows(["Colour", "Series 1", "#ff0000"], ["Colour", "Series 3", "0f0"], ["Color", "Other", "#999999"], ["Colour", "Terminal", "#123456"], ["Colour", "Series 2", "red"], ["Size", "Big", "1"], ["Colour", "", "#000000"]), house);
    expect(style.colours).toEqual({ series: ["#FF0000", SERIES.teal, "#00FF00"], other: "#999999", named: { Terminal: "#123456" } });
    expect(style.problems).toEqual([
      'Row 6: "red" is not a colour such as #12243D.',
      'Row 7: setting "Size" is not Ratio, Colour or Screen.',
      "Row 8: a colour needs a Name (Series 1, Other or a series name).",
    ]);
    expect(hexColour("#abc")).toBe("#AABBCC");
    expect(hexColour("#12345")).toBeNull();
    // The bundled airports carry a chart_style file with the house ratios and colours.
    for (const airport of ["southlake", "ridgeway", "portcalder"]) {
      const s = chartStyleOf({ chart_style: { raw: parseCsv(readFileSync(`data/${airport}/chart_style.csv`, "utf8")) } });
      expect(s.problems).toEqual([]);
      expect(s.ratios.map((r) => [r.width, r.height])).toEqual(DEFAULT_RATIOS.map((r) => [r.width, r.height]));
      expect(s.colours).toEqual({ series: Object.values(SERIES), other: WARM_GREY, named: {} });
    }
  });

  it("draws every chart in the file's colours, leaving text and gridlines (covers GRA-STYLE-003)", () => {
    const base = chartOption(data, "stacked", "Capex", undefined, false);
    // The house colours (or a file that repeats them) leave the chart as it is.
    expect(inStyle(base, readChartStyle(undefined, house))).toBe(base);
    expect(recolour(base, { series: Object.values(SERIES), other: WARM_GREY, named: {} }, house)).toBe(base);
    const colours = { series: ["#111111", "#222222"], other: "#333333", named: { "Fuel farm": "#444444" } };
    const out = recolour(base, colours, house) as typeof base;
    const colourOf = (name: string) => (out.series as { name: string; itemStyle?: { color?: string } }[]).find((s) => s.name === name)!.itemStyle!.color;
    // Terminal is navy (1st house colour), Airfield teal (2nd): they take the 1st and 2nd scheme colours.
    expect(colourOf("Terminal")).toBe("#111111");
    expect(colourOf("Airfield")).toBe("#222222");
    expect(colourOf("Fuel farm")).toBe("#444444");
    // The palette cycles the scheme; the 3rd house colour takes the 1st scheme colour again.
    expect(out.color.slice(0, 3)).toEqual(["#111111", "#222222", "#111111"]);
    expect(out.textStyle.color).toBe(base.textStyle.color);
    expect(out.yAxis.splitLine.lineStyle.color).toBe(base.yAxis.splitLine.lineStyle.color);
    // Formatters stay working functions.
    expect(typeof out.tooltip.valueFormatter).toBe("function");
    // Other, tints and colours on single bars swap too; a version of a named series keeps the fixed colour.
    const marked = { series: [
      { name: "Other (3)", itemStyle: { color: WARM_GREY } },
      { name: "Band", areaStyle: { color: TINTS[SERIES.navy] }, data: [{ value: 1, itemStyle: { color: SERIES.teal } }] },
      { name: "Fuel farm (Board)", itemStyle: { color: SERIES.ochre }, lineStyle: { color: SERIES.ochre, type: [8, 4] } },
    ] };
    const re = recolour(marked, colours, house) as typeof marked;
    expect(re.series[0]!.itemStyle!.color).toBe("#333333");
    expect((re.series[1] as { areaStyle: { color: string } }).areaStyle.color).toBe(tintOf("#111111"));
    expect((re.series[1] as { data: { itemStyle: { color: string } }[] }).data[0]!.itemStyle.color).toBe("#222222");
    expect(re.series[2]!.lineStyle).toEqual({ color: "#444444", type: [8, 4] });
    expect(tintOf("#000000")).toBe("#CCCCCC");
    // The image drawn from the chart keeps its colours.
    expect(imageOption(out, { width: 800, height: 450, clean: true, source: "Source", zoom: null }).color).toEqual(out.color);
  });

  it("offers Download image from every chart's toolbar, as PNG or SVG in a ratio or a PowerPoint box (covers GRA-STYLE-004)", () => {
    const base = chartOption(data, "bar", "Capex", undefined, false);
    let clicked = 0;
    const withButton = withDownload(base, () => clicked++);
    const feature = withButton.toolbox.feature as unknown as Record<string, { title: string; onclick: () => void }>;
    expect(Object.keys(feature)).toEqual(["myDownload"]);
    expect(feature.myDownload!.title).toBe("Download image");
    feature.myDownload!.onclick();
    expect(clicked).toBe(1);
    // The chart's own option is unchanged, and a hidden toolbar (phones) gets no button.
    expect(Object.keys(base.toolbox.feature)).toEqual([]);
    const hidden = { toolbox: { show: false } };
    expect(withDownload(hidden, () => {})).toBe(hidden);
    // The images never show the toolbar.
    expect(imageOption(withButton, { width: 800, height: 450, clean: true, source: "Source", zoom: null }).toolbox.show).toBe(false);
    // Beside the ratios, the PowerPoint boxes; a ratio starts at 1600 px wide.
    expect(IMAGE_SIZES.every((s) => s.inches)).toBe(true);
    expect(DEFAULT_WIDTH).toBe(1600);
    // The form offers PNG and SVG, the ratios, a custom ratio and the boxes, and the width.
    const form = readFileSync("src/app/components/DownloadImage.tsx", "utf8");
    for (const text of ['value="png"', 'value="svg"', "style.ratios.map", 'value="custom"', "PowerPoint chart boxes", "Width (px)"]) expect(form).toContain(text);
  });

  it("runs a long title onto more lines, short of the toolbar's buttons (covers GRA-STYLE-005)", () => {
    const base = withDownload(chartOption(data, "bar", "A long title that would run under the buttons", undefined, false), () => {}, () => {}, () => {});
    const fitted = fitTitle(base, 400) as unknown as { title: { textStyle: { width: number; overflow: string } } };
    expect(fitted.title.textStyle).toMatchObject({ width: 400 - 3 * 26 - 16, overflow: "break" });
    // The plot moves down for the extra line, and not for a title that fits.
    const top = (o: unknown) => (o as { grid: { top: number } }).grid.top;
    expect(top(fitTitle(base, 300))).toBeGreaterThan(top(base));
    expect(top(fitTitle(base, 1200))).toBe(top(base));
    // No buttons (a phone), no change.
    const plain = chartOption(data, "bar", "Capex", undefined, false);
    expect(fitTitle({ ...plain, toolbox: { show: false } }, 400)).toEqual({ ...plain, toolbox: { show: false } });
  });
});

describe("locking a chart's axes", () => {
  it("puts a padlock left of Download image and keeps the axes and categories while locked (covers GRA-LOCK-001)", () => {
    const data = { categories: ["FY26", "FY27", "FY28"], series: [{ name: "A", values: ["1", "2", "3"] }], seriesColumn: null };
    const base = chartOption(data, "bar", "Chart", undefined, false);
    let clicks = 0;
    const tools = withDownload(withLock(base, false, () => clicks++), () => {}, () => {}, () => {}).toolbox!.feature as Record<string, { title: string; icon: string; onclick: () => void }>;
    expect(Object.keys(tools).slice(0, 2)).toEqual(["myLock", "myDownload"]);
    expect(tools.myLock!.title).toBe("Lock the axes as they are");
    tools.myLock!.onclick();
    expect(clicks).toBe(1);
    const shut = (withLock(base, true, () => {}).toolbox!.feature as Record<string, { title: string; icon: string }>).myLock!;
    expect(shut.title).toBe("Unlock the axes");
    expect(shut.icon).not.toBe(tools.myLock!.icon);
    // The value axes keep their locked range, and the zoom stays.
    const fixed = withAxes({ ...base, dataZoom: [{ type: "inside", start: 0, end: 100 }] }, { y: [{ min: 0, max: 10 }], categories: data.categories, zoom: { start: 20, end: 80 } });
    const y = (Array.isArray(fixed.yAxis) ? fixed.yAxis[0] : fixed.yAxis) as { min: number; max: number };
    expect([y.min, y.max]).toEqual([0, 10]);
    expect((fixed as { dataZoom: { start: number; end: number }[] }).dataZoom[0]).toMatchObject({ start: 20, end: 80 });
    // Categories stay as locked: others are left out, missing ones blank.
    const moved = onCategories({ ...data, categories: ["FY27", "FY28", "FY29"], series: [{ name: "A", values: ["2", "3", "4"] }] }, data.categories);
    expect([moved.categories, moved.series[0]!.values]).toEqual([["FY26", "FY27", "FY28"], [null, "2", "3"]]);
    expect(onCategories(data, data.categories)).toBe(data);
    // The chart draws through the lock.
    const chart = readFileSync("src/app/components/Chart.tsx", "utf8");
    expect(chart).toContain("const own = lock.current ? onCategories(props.data, lock.current.categories) : props.data;");
    expect(chart).toContain("const kept = lock.current ? withAxes(option, lock.current) : option;");
  });
});
