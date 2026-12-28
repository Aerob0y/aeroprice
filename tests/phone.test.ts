/** Phone chart rules: easy to read over full detail under 700 px (GRA-PHONE-001 to 004). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ChartData } from "../src/contracts/chart.js";
import { chartOption, foldOther, keyMarks, PHONE_KEY, slideKey } from "../src/app/components/Chart.js";
import { isPhone, phoneFold, phoneOption, PHONE_FONT, tickInterval } from "../src/graphing/phone.js";

const years = Array.from({ length: 10 }, (_, i) => `FY${2028 + i}`);
const flat = (v: number) => years.map(() => String(v));
const many: ChartData = {
  categories: years,
  seriesColumn: null,
  series: [
    { name: "Small", values: flat(1) },
    { name: "Biggest", values: flat(50) },
    { name: "Middle", values: flat(10) },
    { name: "Tiny", values: flat(0.5) },
    { name: "Large", values: flat(30) },
    { name: "Wee", values: flat(-2) },
  ],
};

describe("phone charts keep the largest series and Other (covers GRA-PHONE-001)", () => {
  it("keeps the three largest series and adds the rest into Other", () => {
    expect(isPhone(390)).toBe(true);
    expect(isPhone(700)).toBe(false);
    const f = phoneFold(many);
    expect(f.series.map((s) => s.name)).toEqual(["Biggest", "Middle", "Large", "Other (3)"]);
    expect(f.series[3]!.values[0]).toBe("-0.5");
    expect(phoneFold({ ...many, series: many.series.slice(0, 4) })).toEqual({ ...many, series: many.series.slice(0, 4) });
  });
  it("folds each version on its own, so versions are never added together", () => {
    const v = (version: string, k: number): ChartData["series"] => many.series.map((s) => ({ ...s, name: `${s.name} (${version})`, group: s.name, version, values: s.values.map((x) => String(Number(x) * k)) }));
    const data: ChartData = { categories: years, seriesColumn: "Pool", series: [...v("Base", 1), ...v("High", 2)], versions: { primary: "Base", list: ["Base", "High"] } };
    const others = phoneFold(data).series.filter((s) => s.group === "Other (3)");
    expect(others.map((s) => [s.name, s.version, s.values[0]])).toEqual([["Other (3) (Base)", "Base", "-0.5"], ["Other (3) (High)", "High", "-1"]]);
  });
});

describe("only series that add up are folded into Other (covers GRA-FOLD-001)", () => {
  const pools: ChartData = { categories: years, seriesColumn: "Pool", unit: "share", series: Array.from({ length: 12 }, (_, i) => ({ name: `Pool ${i + 1}`, values: flat(0.9) })) };
  const other = (d: ChartData) => d.series.filter((s) => s.name.startsWith("Other"));
  it("draws every pool's share, on a phone too, so nothing passes 100%", () => {
    expect(foldOther(pools, "line")).toBe(pools);
    expect(phoneFold(pools, undefined, "line")).toBe(pools);
  });
  it("keeps prices and ratios apart too", () => {
    for (const kind of ["none", "ratio"] as const) {
      const prices: ChartData = { ...pools, unit: "$ per passenger", aggregation: { kind, acrossCategories: false, acrossSeries: kind === "ratio" } };
      expect(foldOther(prices, "bar")).toBe(prices);
    }
  });
  it("gives Other the share of the rest together when the parts are known, for each version", () => {
    // Three large divisions, then one of 100 at 90% and one of 300 at 50%: together 240 of 400, 60%.
    const line = (name: string, version: string, priced: number, total: number) => ({ name: `${name} (${version})`, group: name, version, values: flat(priced / total), ratioParts: { numerator: flat(priced), denominator: flat(total), scale: 1 } });
    const share: ChartData = {
      categories: years, seriesColumn: "Division", unit: "share", versions: { primary: "Base", list: ["Base", "High"] },
      aggregation: { kind: "ratio", acrossCategories: true, acrossSeries: true },
      series: ["Base", "High"].flatMap((v) => [line("A", v, 10, 10), line("B", v, 95, 100), line("C", v, 92, 100), line("D", v, 90, 100), line("E", v, v === "Base" ? 150 : 270, 300)]),
    };
    const others = phoneFold(share, undefined, "line").series.filter((s) => s.group === "Other (2)");
    expect(others.map((s) => [s.version, s.values[0]])).toEqual([["Base", "0.6"], ["High", "0.9"]]);
  });
  it("still folds amounts, and shares the chart stacks", () => {
    expect(other(foldOther({ ...pools, unit: "$000" }, "line"))).toHaveLength(1);
    expect(other(foldOther(pools, "stacked"))).toHaveLength(1);
  });
});

describe("phone charts use larger text and no data labels (covers GRA-PHONE-003)", () => {
  it("enlarges the title and labels, cuts the subtitle to its unit, drops totals and every data label", () => {
    const desk = chartOption(many, "stacked", "Opex", "$000 · priced end points", false, ["Base"]);
    expect((desk.series as { name: string }[]).some((s) => /^Total/.test(s.name))).toBe(true);
    const o = phoneOption({ ...desk, series: [...(desk.series as object[]), { name: "Price", type: "line", data: [1, { value: 2, label: { show: true } }] }] }, years.length) as unknown as Record<string, any>;
    expect(o.title.textStyle.fontSize).toBe(PHONE_FONT.title);
    expect(o.title.subtext).toBe(String(desk.title.subtext).split(" · ")[0]);
    expect(o.xAxis.axisLabel.fontSize).toBe(PHONE_FONT.label);
    expect(o.yAxis.axisLabel.fontSize).toBe(PHONE_FONT.label);
    expect(o.series.some((s: { name: string }) => /^Total/.test(s.name))).toBe(false);
    expect(o.series.every((s: { label: { show: boolean } }) => s.label.show === false)).toBe(true);
    expect(o.series.at(-1).data[1].label).toEqual({ show: false });
    expect(o.toolbox.show).toBe(false);
  });
});

describe("phone charts show few year labels and a short legend below (covers GRA-PHONE-004)", () => {
  it("shows at most five year labels, four gridlines and the legend at the foot", () => {
    expect(tickInterval(5)).toBe(0);
    expect(tickInterval(10)).toBe(1);
    expect(tickInterval(25)).toBe(4);
    for (const n of [3, 7, 10, 13, 30]) expect(Math.ceil(n / (tickInterval(n) + 1))).toBeLessThanOrEqual(5);
    const o = phoneOption(chartOption(many, "stacked", "Opex", "$000", false), years.length) as unknown as Record<string, any>;
    expect(o.xAxis.axisLabel.interval).toBe(1);
    expect(o.yAxis.splitNumber).toBe(4);
    expect(o.legend.bottom).toBe(0);
    expect(o.legend.type).toBe("plain");
    // Names are whole, never cut with "…".
    expect(o.legend.formatter).toBeUndefined();
    // A horizontal bar chart keeps its value axis as a value axis.
    const flipped = phoneOption({ xAxis: { type: "value" }, yAxis: { type: "category" }, series: [] }, 12) as unknown as Record<string, any>;
    expect(flipped.xAxis.splitNumber).toBe(4);
    // Its names each have a row, so every one shows (UI-SITE-004).
    expect(flipped.yAxis.axisLabel).toMatchObject({ interval: 0, hideOverlap: true });
  });

  it("draws the legend as one line that slides, whatever the names, and its marks as the series are drawn", () => {
    const o = phoneOption(chartOption(many, "stacked", "Opex", "$000", false), years.length);
    const slid = slideKey(o) as unknown as { legend: { show: boolean; data: string[] }; grid: { bottom: number } };
    // The picture leaves one row, and the page draws the names there.
    expect(slid.legend.show).toBe(false);
    expect(slid.grid.bottom).toBe(PHONE_KEY + 2);
    const long = { ...many, series: many.series.map((x) => ({ ...x, name: `${x.name} with a very long name indeed` })) };
    expect((slideKey(phoneOption(chartOption(long, "stacked", "Opex", "$000", false), years.length)) as unknown as typeof slid).grid.bottom).toBe(slid.grid.bottom);
    expect(keyMarks(o, (n) => `c-${n}`).map((k) => k.name)).toEqual(slid.legend.data);
    const marks = keyMarks({ legend: { data: ["Bar", "Line", "Compared"] }, series: [{ name: "Bar", type: "bar" }, { name: "Line", type: "line" }, { name: "Compared", type: "line", lineStyle: { type: "dashed" } }] }, () => "#000");
    expect(marks.map((k) => k.mark)).toEqual(["box", "line", "dash"]);
    const css = readFileSync("src/app/styles.css", "utf8");
    expect(css).toMatch(new RegExp(`\\.slide-key \\{[^}]*flex-wrap: nowrap;[^}]*height: ${PHONE_KEY}px;[^}]*overflow-x: auto;`));
    // One series needs no key and takes no room for one.
    expect((slideKey({ legend: { show: false }, grid: {} }) as unknown as typeof slid).grid.bottom).toBeLessThan(10);
  });
});

describe("no headline over a chart (covers GRA-PHONE-002)", () => {
  it("draws no latest value or change in words", () => {
    const chart = readFileSync("src/app/components/Chart.tsx", "utf8");
    expect(chart).not.toMatch(/headline|▲|▼|since \{/i);
    expect(readFileSync("src/graphing/phone.ts", "utf8")).not.toMatch(/headline/i);
  });
});
