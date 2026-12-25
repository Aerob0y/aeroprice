/** Short chart names for scenarios and input versions (UI-CNAME-001 to 003), on Ridgeway. */
import { describe, expect, it } from "vitest";
import { autoNames, CHART_NAME_CHARS, chartNameEdits, chartNameLines, chartNamesOf, chartWords, FULL_NAMES, withChartNames } from "../src/app/chartNames.js";
import { chartOption } from "../src/app/components/Chart.js";
import { renderImage } from "../src/app/components/imageExport.js";
import { copyEdits } from "../src/app/pricings.js";
import { bundledAppState } from "../src/app/southlake.js";
import type { ChartData } from "../src/contracts/chart.js";
import { phoneOption } from "../src/graphing/phone.js";
import { nativeChartOf } from "../src/graphing/pptxChart.js";
import { applyEdit, toModelState, type AppState, type Edit } from "../src/state/app.js";

const run = (s: AppState, edits: readonly Edit[]) => edits.reduce((x, e) => applyEdit(x, e, "2026-12-25T00:00:00Z"), s);
const ridgeway = bundledAppState("ridgeway");
const name = (s: AppState, n: string, to: string) => run(s, chartNameEdits(s, toModelState(s).raw, n, to));
const line = (s: AppState, n: string) => chartNameLines(toModelState(s).raw).find((l) => l.name === n)!;

describe("chart names typed for scenarios and versions (covers UI-CNAME-001)", () => {
  it("lists every scenario, then every version not called the same as one", () => {
    const lines = chartNameLines(toModelState(ridgeway).raw);
    expect(lines.filter((l) => l.kind === "scenario").map((l) => l.name)).toEqual(["Minimal capex", "Major redevelopment", "Major high growth", "Major negative growth", "Last plan"]);
    expect(lines.filter((l) => l.kind === "version").map((l) => l.name)).toContain("Minimal high growth");
    expect(new Set(lines.map((l) => l.name)).size).toBe(lines.length);
    expect(lines.every((l) => l.typed === "")).toBe(true);
  });

  it("keeps a name in the file, changing nothing the model is priced on, and clears it again", () => {
    let s = name(ridgeway, "Major redevelopment", " Major ");
    s = name(s, "Minimal high growth", "High pax");
    expect(line(s, "Major redevelopment").typed).toBe("Major");
    expect(line(s, "Minimal high growth").typed).toBe("High pax");
    const { model, status } = toModelState(s);
    expect(status.pricings!.issues).toEqual([]);
    expect(status.versions!.issues).toEqual([]);
    // Only the pricings file itself differs: what each scenario is priced on is the same.
    const priced = (m: typeof model) => ({ ...m, datasets: Object.fromEntries(Object.entries(m.datasets).filter(([d]) => d !== "pricings")) });
    expect(priced(model)).toEqual(priced(toModelState(ridgeway).model));
    expect(line(name(s, "Major redevelopment", ""), "Major redevelopment").typed).toBe("");
    // A copy does not take its original's chart name.
    expect(line(run(s, copyEdits(s, "Major redevelopment").edits), "Major redevelopment option").typed).toBe("");
  });

  it("refuses a name another scenario has", () => {
    const s = name(ridgeway, "Major redevelopment", "Major");
    expect(() => name(s, "Last plan", "Major")).toThrow(/already the name of Major redevelopment/);
    expect(() => name(s, "Major redevelopment", "Last plan")).toThrow(/already/);
    expect(chartNameEdits(s, toModelState(s).raw, "Major redevelopment", "Major")).toEqual([]);
  });
});

describe("automatic chart names (covers UI-CNAME-002)", () => {
  it("shortens long names by whole words, each still telling itself apart", () => {
    const names = [
      "FY26-28 Pricing",
      "FY27 Reforecast (consultant's forecast, November)",
      "Board pack Nov 2026: Terminal Programme with original allocation",
      "Board pack Nov 2026: Terminal Programme with new allocation and tilt",
      "Staged terminal delivery programme high growth",
      "Staged terminal delivery programme low growth",
    ];
    const auto = autoNames(names);
    expect(Object.fromEntries(auto)).toEqual({
      [names[0]!]: "FY26-28 Pricing",
      [names[1]!]: "FY27 Reforecast",
      [names[2]!]: "original allocation",
      [names[3]!]: "new allocation and tilt",
      [names[4]!]: "high growth",
      [names[5]!]: "low growth",
    });
    for (const s of auto.values()) expect(s.length).toBeLessThanOrEqual(CHART_NAME_CHARS);
  });

  it("keeps the full name where nothing shorter tells it apart, and leaves short names alone", () => {
    const long = "Incomprehensibilitiesandmore";
    expect(autoNames([long]).get(long)).toBe(long);
    expect(autoNames(["Low", "High"])).toEqual(new Map([["Low", "Low"], ["High", "High"]]));
    expect(autoNames(["FY27 Reforecast (new)"], ["FY27 Reforecast"]).get("FY27 Reforecast (new)")).toBe("FY27 Reforecast (new)");
    // Names as short as Ridgeway's are drawn as they are.
    expect(chartNamesOf(chartNameLines(toModelState(ridgeway).raw)).of("Major redevelopment")).toBe("Major redevelopment");
  });
});

describe("charts drawn with chart names (covers UI-CNAME-003)", () => {
  const names = chartNamesOf([
    { name: "Major redevelopment", kind: "scenario", typed: "Major", auto: "Major redevelopment" },
    { name: "Major redevelopment high growth", kind: "scenario", typed: "High pax", auto: "" },
    { name: "Terminal", kind: "version", typed: "T1", auto: "Terminal" },
  ]);
  const data: ChartData = {
    categories: ["FY2028", "FY2029"],
    seriesColumn: "Pool",
    versions: { list: ["Major redevelopment", "Major redevelopment high growth"], primary: "Major redevelopment" },
    series: ["Major redevelopment", "Major redevelopment high growth"].map((v, i) => ({ name: `Terminal (${v})`, group: "Terminal", version: v, values: [String(1 + i), "2"] })),
  };
  const option = chartOption(data, "line", "Prices: Major redevelopment", "$ per passenger", false);
  type Legend = { formatter: (n: string) => string; tooltip: { show: boolean } };

  it("names the legend and subtitle short and keeps the series whole for tooltips and downloads", () => {
    const drawn = withChartNames(option, names);
    const legend = drawn.legend as unknown as Legend;
    expect(drawn.title.text).toBe("Prices: Major");
    expect(drawn.title.subtext).toContain("Solid: Major;");
    expect(legend.tooltip.show).toBe(true);
    expect(drawn.series.map((s) => s.name)).toEqual(option.series.map((s) => s.name));
    expect(legend.formatter("Total (Major redevelopment high growth)")).toBe("Total (High pax)");
    expect((phoneOption(withChartNames(option, names, new Set(["Terminal"])), 2).legend as unknown as Legend).formatter("Terminal")).toBe("Terminal");
    const svg = renderImage(drawn, { width: 800, height: 450, titles: true, clean: true, source: "s", zoom: null } as never, "svg", 1, true);
    expect(svg).toContain("(High pax)");
    expect(svg).not.toContain("redevelopment");
    expect(nativeChartOf(drawn, undefined, chartWords(option, names))!.series[1]!.name).toBe("T1 (High pax)");
  });

  it("leaves a typed sentence alone, and full names where two would read the same", () => {
    expect(names.title("Major redevelopment lifts the price")).toBe("Major redevelopment lifts the price");
    expect(names.title("Capex: Major redevelopment less Terminal")).toBe("Capex: Major less T1");
    const same = chartNamesOf([{ name: "Base plan", kind: "scenario", typed: "Base", auto: "" }, { name: "Base 2026", kind: "version", typed: "Base", auto: "" }]);
    const o = withChartNames({ legend: {}, series: [{ name: "Base plan" }, { name: "Base 2026" }], xAxis: { type: "category", data: ["Base plan"] } }, same) as unknown as { legend: Legend; xAxis: { axisLabel: { formatter: (v: string) => string } } };
    expect(o.legend.formatter("Base plan")).toBe("Base plan");
    expect(o.xAxis.axisLabel.formatter("Base plan")).toBe("Base");
    expect(withChartNames(option, FULL_NAMES)).toBe(option);
  });
});
