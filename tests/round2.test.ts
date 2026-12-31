/** Round 2 of small UI fixes, 2026-12-30 (docs/modules/ui/spec.md UI-NEXT-028, 029; docs/modules/graphing/spec.md). */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ChartData } from "../src/contracts/chart.js";
import { legendRows, plainSubtitle } from "../src/app/components/Chart.js";
import { ExplainerPanels } from "../src/app/components/Explainer.js";
import { OverviewPage } from "../src/app/components/Overview.js";
import { sameTotals, waterfallDecorate } from "../src/app/components/Views.js";
import { explainerYears, runExplainer } from "../src/app/explainer.js";
import { SERIES } from "../src/app/theme.js";
import { BRIDGE_FALL, BRIDGE_RISE, BRIDGE_TOTAL } from "../src/graphing/bridge.js";
import { lineKeys, noLabels, phoneFold, phoneOption } from "../src/graphing/phone.js";
import { southlakeResults } from "./pages.js";

const read = (path: string) => readFileSync(path, "utf8");
const css = read("src/app/components/next/next.css");

describe("quiet charts (covers UI-NEXT-028)", () => {
  it("leaves what a mark means out of a subtitle on the page", () => {
    const said = (subtext: string) => plainSubtitle({ title: { text: "T", subtext } }, new Set(["Plan A"])).title.subtext;
    expect(said("$ per passenger · grey: Plan B capex · dashed: Plan B traffic")).toBe("$ per passenger");
    expect(said("$000 over all years · priced: allocated to end points a charge recovers")).toBe("$000 over all years");
    expect(said("$m · colours: project group · hatched: smaller projects · FY26 to FY28")).toBe("$m · FY26 to FY28");
    expect(said("$ per passenger · Charge: Airfield domestic jet passenger")).toBe("$ per passenger · Charge: Airfield domestic jet passenger");
  });

  it("draws an Overview's graphs with no values, one chart to a card, and marks a card cut short", () => {
    const option = { series: [
      { name: "A", type: "bar", label: { show: true }, data: [1, { value: 2, label: { show: true } }] },
      { name: "Total", silent: true, label: { show: true }, data: [3, 3] },
      { name: "Step", type: "bar", label: { show: true, onPhone: true }, data: [1] },
    ] };
    const plain = noLabels(option).series as { name: string; label: { show: boolean }; data: unknown[] }[];
    expect(plain.map((s) => s.name)).toEqual(["A", "Step"]);
    expect(plain[0]!.label.show).toBe(false);
    expect(plain[0]!.data[1]).toEqual({ value: 2, label: { show: false } });
    expect(plain[1]!.label.show).toBe(true);
    expect(read("src/app/components/Chart.tsx")).toContain("glance ? { ...noLabels(worded)");
    expect(css).toMatch(/\.next-glance > \.tall::before \{ content: "⌄";/);
    expect(css).toContain(".next-glance .chart-frame ~ .chart-frame, .next-glance .view ~ .view, .next-glance > .next-card:has(.no-change) { display: none; }");
    expect(css).toContain(".next-chart { border: 1px solid var(--line); border-radius: 14px; }");
  });

  it("starts a price graph's axis at zero", () => {
    expect(read("src/app/components/next/MiniChart.tsx")).toContain("const zero = (props.fromZero ?? !!props.axis) || bars.length > 0;");
    expect(read("src/app/components/next/TiltPage.tsx")).not.toContain("fromZero: false");
  });
});

describe("Pack's buttons and the other pages on a phone (covers UI-NEXT-029)", () => {
  it("holds the share files behind Share and the downloads behind Download", () => {
    expect(read("src/app/App.tsx")).toContain('<Menu className="next-share" label="Share" choices={packDownloads(!!readOnly).map(');
    expect(read("src/app/components/KeyCharts.tsx")).toContain('<Menu className="pack-downloads" label="Download" disabled={!charts.length}');
    // Its list opens over the page: the row it sits in does not slide.
    expect(read("src/app/components/next/Shell.tsx")).toContain('className="next-pages next-does"');
  });

  it("draws no box at the sides, the airport first on How it works, and names a small chart once", () => {
    const phone = css.slice(css.indexOf("/* No boxes on a phone on the other pages either"));
    expect(phone).toMatch(/main\.next-page \.panel, main\.next-page \.view-card, main\.next-page \.ov-card \{[^}]*border-left: 0; border-right: 0; border-radius: 0;/);
    expect(phone).toContain(".how .how-grid > .how-map { order: -3; }");
    expect(phone).toMatch(/\.how \.how-grid > \.how-pick \{ order: -1; flex-wrap: nowrap; overflow-x: auto;/);
    expect(read("src/app/components/WhyMoved.tsx")).toContain("{!p.data && <strong>{p.title}</strong>}");
  });
});

describe("the worked example's drawing (covers UI-EXPLAIN-004)", () => {
  it("is in the app's colours and fits its width", () => {
    const html = renderToStaticMarkup(createElement(ExplainerPanels, { years: explainerYears(runExplainer(2)) }));
    expect(html).toContain(`fill="${SERIES.navy}"`);
    expect(html).not.toMatch(/#1f5f8b|#e39b2d/);
    expect(html).toMatch(/^<svg class="explainer-panels" viewBox="0 0 620 430" data-pack-picture="explainer"/);
    expect(css).toContain(".explainer-panels { display: block; width: 100%; max-width: 760px; height: auto; }");
  });
});

describe("Scenarios side by side in the common style (covers UI-OVER-006)", () => {
  it("writes years as FY, puts values in a key and has no caption", () => {
    const html = renderToStaticMarkup(createElement(OverviewPage, { results: southlakeResults(), go: () => {} }));
    expect(html).toMatch(/>FY\d\d<\/text>/);
    expect(html).not.toMatch(/>&#x27;\d\d<\/text>|>'\d\d<\/text>/);
    expect(html).toContain('class="next-key ov-key"');
    expect(html).not.toContain("each period&#x27;s total at the top");
    expect(html).toContain("<div class=\"ov-card-sub\">$m a year</div>");
    // No value is written beside a line: the only bold words in a drawing are the periods' totals over the bars.
    for (const svg of html.match(/<svg viewBox[^>]*aria-label="(?!Infrastructure)[^"]*"[^]*?<\/svg>/g) ?? []) expect(svg).not.toContain('font-weight="600"');
  });
});

describe("the WACC table (covers UI-WACC-007)", () => {
  it("picks the charted scenario by its heading and shows the rate in use", () => {
    const src = read("src/app/components/WaccCalculator.tsx");
    expect(src).toContain('<button className={c === chartCol ? "chart-pick on" : "chart-pick"} aria-pressed={c === chartCol}');
    expect(src).not.toContain('type="radio" name="wacc-chart"');
    expect(src).toContain('placeholder={r.key === "riskFree" ? inUse : undefined}');
    expect(src).toContain('<label className="file-button">Load interest rates');
  });
});

describe("a key's marks and rows (covers GRA-LEGEND-002)", () => {
  it("draws a line for a line, a broken one for dashes and a box for bars", () => {
    const option = { legend: { data: ["Bars", "Line", "Dashed", "Area"] }, series: [
      { name: "Bars", type: "bar" }, { name: "Line", type: "line" }, { name: "Dashed", type: "line", lineStyle: { type: [6, 4] } }, { name: "Area", type: "line", areaStyle: {} },
    ] };
    const data = (lineKeys(option).legend as unknown as { itemWidth: number; data: { name: string; icon: string }[] });
    expect(data.itemWidth).toBe(18);
    const [bars, line, dashed, area] = data.data.map((d) => d.icon);
    expect(bars).toBe(area);
    expect(new Set([bars, line, dashed]).size).toBe(3);
    // All bars, a hidden key, or marks already set: unchanged.
    const all = { legend: { data: ["Bars"] }, series: [{ name: "Bars", type: "bar" }] };
    expect(lineKeys(all)).toBe(all);
    const hidden = { legend: { show: false, data: ["Line"] }, series: [{ name: "Line", type: "line" }] };
    expect(lineKeys(hidden)).toBe(hidden);
    expect(read("src/app/components/Chart.tsx")).toContain("fit.current = (o, w) => lineKeys(");
    expect(legendRows(["A", "B"], 500)).toBe(1);
    expect(read("src/app/components/Chart.tsx")).toContain("wordsWidth(n, fontSize) + 8");
  });
});

describe("a bridge's bars (covers GRA-WATERFALL-003)", () => {
  it("has navy totals, steps of at least 3px, and says so where nothing changed", () => {
    const toy: ChartData = { categories: ["A", "s1", "B"], seriesColumn: "Step", versions: null, series: [
      { name: BRIDGE_TOTAL, values: ["10", null, "10.01"] }, { name: BRIDGE_RISE, values: [null, "0.01", null] }, { name: BRIDGE_FALL, values: [null, null, null] },
    ] };
    const option = waterfallDecorate(String, String)({ xAxis: {}, yAxis: {}, series: toy.series.map((s) => ({ name: s.name, type: "bar", data: [] })) }, toy) as { series: { name: string; barMinHeight?: number; itemStyle: { color: string } }[] };
    const of = (name: string) => option.series.find((s) => s.name === name)!;
    expect(of(BRIDGE_TOTAL).itemStyle.color).toBe(SERIES.navy);
    expect(of(BRIDGE_TOTAL).barMinHeight).toBeUndefined();
    expect(of(BRIDGE_RISE).barMinHeight).toBe(3);
    expect(of(BRIDGE_FALL).barMinHeight).toBe(3);
    expect(sameTotals({ ...toy, categories: ["A", "B"] })).toBe(true);
    expect(sameTotals(toy)).toBe(false);
    expect(read("src/app/components/Views.tsx")).toContain('empty={same ? <p className="hint no-change">No change.</p> : undefined}');
  });
});

describe("versions on a phone (covers GRA-PHONE-005)", () => {
  it("never adds versions together and leaves Actuals and Forecast unsaid", () => {
    const years = ["FY2026", "FY2027"];
    const byVersion: ChartData = { categories: years, seriesColumn: "Version", series: ["Actuals", "Last plan", "Base", "High", "Low", "Lower"].map((name, i) => ({ name, values: years.map(() => String(i + 1)) })) };
    const f = phoneFold(byVersion, 4, "line");
    expect(f.series.map((s) => s.name)).toEqual(["Actuals", "Last plan", "Base", "High"]);
    expect(f.series.some((s) => /^Other/.test(s.name))).toBe(false);
    const option = { title: {}, legend: {}, xAxis: {}, yAxis: {}, grid: {}, series: [{ name: "A", type: "line", data: [1, 2], markArea: { silent: true, data: [[{ name: "Actuals", xAxis: "FY2026", label: { show: true } }, { xAxis: "FY2026" }]] } }] };
    const area = (phoneOption(option, 2).series as unknown as { markArea: { data: { name?: string; label?: { show: boolean } }[][] } }[])[0]!.markArea.data[0]!;
    expect(area[0]).toMatchObject({ name: "Actuals", xAxis: "FY2026", label: { show: false } });
    expect(area[1]).toEqual({ xAxis: "FY2026" });
  });
});
