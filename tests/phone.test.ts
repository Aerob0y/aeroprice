/** Phone chart rules: easy to read over full detail under 700 px (GRA-PHONE-001 to 004). */
import { describe, expect, it } from "vitest";
import type { ChartData } from "../src/contracts/chart.js";
import { chartOption } from "../src/app/components/Chart.js";
import { headline, headlineText, isPhone, phoneFold, phoneOption, PHONE_FONT, shortName, tickInterval } from "../src/graphing/phone.js";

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

describe("phone charts lead with a headline number (covers GRA-PHONE-002)", () => {
  it("gives the stack total in the last year and its change since the first", () => {
    const h = headline({ ...many, series: [{ name: "A", values: ["2", ...flat(3).slice(1)] }, { name: "B", values: ["2", ...flat(1).slice(1)] }] }, "stacked")!;
    expect(h).toEqual({ at: "FY2037", value: 4, from: { at: "FY2028", change: 0 } });
  });
  it("follows the largest line for several lines, the chosen version only, and skips empty years", () => {
    const data: ChartData = {
      seriesColumn: "Charge",
      categories: years,
      series: [
        { name: "Domestic", values: [null, "8", ...flat(9).slice(2, 9), null], group: "Domestic", version: "Base" },
        { name: "International", values: [null, "10", ...flat(12).slice(2, 9), null], group: "International", version: "Base" },
        { name: "International (Old)", values: flat(99), group: "International", version: "Old" },
      ],
      versions: { primary: "Base", list: ["Base", "Old"], baseline: "Old" },
    };
    expect(headline(data, "line")).toEqual({ at: "FY2036", value: 12, from: { at: "FY2029", change: 0.2 } });
    expect(headline({ categories: [], series: [], seriesColumn: null }, "line")).toBeNull();
  });
  it("writes money with the dollar sign first and other units after the number", () => {
    expect(headlineText("9.09", "$ per passenger")).toBe("$9.09 per passenger");
    expect(headlineText("12.3", "$m")).toBe("$12.3m");
    expect(headlineText("2.35", "million passengers")).toBe("2.35 million passengers");
    expect(headlineText("28.0%", "%")).toBe("28.0%");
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
  it("shows at most five year labels, four gridlines and a short scrolling legend at the foot", () => {
    expect(tickInterval(5)).toBe(0);
    expect(tickInterval(10)).toBe(1);
    expect(tickInterval(25)).toBe(4);
    for (const n of [3, 7, 10, 13, 30]) expect(Math.ceil(n / (tickInterval(n) + 1))).toBeLessThanOrEqual(5);
    const o = phoneOption(chartOption(many, "stacked", "Opex", "$000", false), years.length) as unknown as Record<string, any>;
    expect(o.xAxis.axisLabel.interval).toBe(1);
    expect(o.yAxis.splitNumber).toBe(4);
    expect(o.legend.bottom).toBe(0);
    expect(o.legend.type).toBe("scroll");
    expect(o.legend.formatter("Specified terminal services and charges")).toBe("Specified termi…");
    expect(shortName("Airfield")).toBe("Airfield");
    // A horizontal bar chart keeps its value axis as a value axis.
    const flipped = phoneOption({ xAxis: { type: "value" }, yAxis: { type: "category" }, series: [] }, 12) as unknown as Record<string, any>;
    expect(flipped.xAxis.splitNumber).toBe(4);
    expect(flipped.yAxis.axisLabel.interval).toBe(2);
  });
});

describe("no headline off a year axis (covers GRA-PHONE-002)", () => {
  it("gives none for a chart along pools or steps", () => {
    expect(headline({ categories: ["Airfield", "Terminal"], series: [{ name: "A", values: ["1", "2"] }], seriesColumn: null }, "bar")).toBeNull();
  });
});
