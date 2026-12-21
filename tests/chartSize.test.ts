/** How big a chart is drawn on the page: the screen ratio, the window cap, the widest ratio and row-sized charts. */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { chartSize, DEFAULT_SCREEN, drawingHeight, PHONE_HEIGHT } from "../src/graphing/chartSize.js";
import { readChartStyle } from "../src/graphing/chartStyle.js";
import { HOUSE_COLOURS } from "../src/app/chartStyle.js";

const rows = (...r: string[][]) => [["Setting", "Name", "Value"], ...r];
const TALL_WINDOW = 2000;

describe("chart size on the page", () => {
  it("draws charts along years at 16:9, or the file's Screen ratio, never under 240 px (covers GRA-SIZE-001)", () => {
    expect(DEFAULT_SCREEN.chart).toEqual({ width: 16, height: 9 });
    expect(chartSize(960, TALL_WINDOW)).toEqual({ width: 960, height: 540 });
    expect(chartSize(1000, TALL_WINDOW)).toEqual({ width: 1000, height: 563 });
    // A narrow panel still has room for its axes and legend.
    expect(chartSize(300, TALL_WINDOW)).toEqual({ width: 300, height: 240 });
    const style = readChartStyle(rows(["Screen", "Charts", "3:2"]), HOUSE_COLOURS);
    expect(style.screen.chart).toEqual({ width: 3, height: 2 });
    expect(style.problems).toEqual([]);
    expect(chartSize(900, TALL_WINDOW, { screen: style.screen })).toEqual({ width: 900, height: 600 });
    // With no file the house ratios stay; the shipped files say the same out loud.
    expect(readChartStyle(undefined, HOUSE_COLOURS).screen).toEqual(DEFAULT_SCREEN);
    for (const airport of ["southlake", "ridgeway", "portcalder"]) {
      const raw = readFileSync(`data/${airport}/chart_style.csv`, "utf8").trim().split(/\r?\n/).map((l) => l.split(","));
      expect(readChartStyle(raw, HOUSE_COLOURS).screen).toEqual(DEFAULT_SCREEN);
    }
  });

  it("caps the height at 70% of the window and narrows, centred, anything wider than 2:1 (covers GRA-SIZE-002)", () => {
    // The wide screen of the traffic page: 1660 px across in a 1065 px window. 16:9 would be 934 px tall; the cap is
    // 746 px, and 1660 across 746 is wider than 2:1, so the chart is drawn 1492 px wide.
    expect(chartSize(1660, 1065)).toEqual({ width: 1492, height: 746 });
    // A short window never caps under 320 px.
    expect(chartSize(1200, 300)).toEqual({ width: 640, height: 320 });
    // The file can let charts run wider.
    const wide = readChartStyle(rows(["Screen", "Widest", "21:9"]), HOUSE_COLOURS);
    expect(chartSize(1660, 1065, { screen: wide.screen })).toEqual({ width: 1660, height: 746 });
    // A widest ratio narrower than the chart ratio is a problem; charts then keep the chart ratio.
    const odd = readChartStyle(rows(["Screen", "Charts", "16:9"], ["Screen", "Widest", "4:3"]), HOUSE_COLOURS);
    expect(odd.screen.widest).toEqual({ width: 16, height: 9 });
    expect(odd.problems[0]).toMatch(/Widest ratio 4:3 is narrower than the Charts ratio 16:9/);
    const bad = readChartStyle(rows(["Screen", "Tall", "1:1"], ["Screen", "Charts", "wide"]), HOUSE_COLOURS);
    expect(bad.screen).toEqual(DEFAULT_SCREEN);
    expect(bad.problems).toEqual(['Row 2: a Screen row is named Charts or Widest, not "Tall".', 'Row 3: "wide" is not a ratio such as 16:9.']);
    // The chart is centred in its space.
    const css = readFileSync("src/app/styles.css", "utf8");
    expect(css).toMatch(/\.chart \{ width: 100%; margin: 0 auto; \}/);
  });

  it("keeps a height set by rows and fills the width; phones draw 340 px; no chart sets a fixed height (covers GRA-SIZE-003)", () => {
    expect(chartSize(1660, 1065, { rows: 460 })).toEqual({ width: 1660, height: 460 });
    expect(chartSize(380, 800, { phone: true })).toEqual({ width: 380, height: PHONE_HEIGHT });
    expect(chartSize(380, 800, { phone: true, rows: 900 })).toEqual({ width: 380, height: 340 });
    expect(chartSize(380, 800, { phone: true, rows: 260 })).toEqual({ width: 380, height: 260 });
    // Every <Chart> and ViewCard on the page is sized by the ratio or by its rows, never by a height in pixels.
    const dir = "src/app/components";
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".tsx"))) {
      const text = readFileSync(`${dir}/${f}`, "utf8");
      for (const m of text.matchAll(/<(Chart|ViewCard)\b[\s\S]*?\/>/g)) expect(m[0], `${f}: ${m[0].slice(0, 80)}`).not.toMatch(/\bheight=\{/);
    }
  });

  it("draws the Overview's charts at the screen ratio on a desk screen (covers GRA-SIZE-004)", () => {
    expect(drawingHeight(620)).toBe(349);
    expect(drawingHeight(420)).toBe(236);
    expect(drawingHeight(620, { chart: { width: 3, height: 2 }, widest: { width: 2, height: 1 } })).toBe(413);
    const page = readFileSync("src/app/components/Overview.tsx", "utf8");
    expect(page).toMatch(/drawingHeight\(w, style\.screen\)/);
    expect(page).not.toMatch(/ H=\{\d+\}/);
  });
});
