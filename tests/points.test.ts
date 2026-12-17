/**
 * Bullet points and text slides on Key charts (docs/modules/graphing/spec.md GRA-POINT-001, 002, GRA-PACK-006;
 * docs/modules/ui/spec.md UI-KEY-005; docs/modules/storage/spec.md STO-010).
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChartSpec, isFreeChart, isText, KeyChart, type ChartData, type KeyText } from "../src/contracts/chart.js";
import { chartOption } from "../src/app/components/Chart.js";
import { viewDecorate } from "../src/app/components/ChartOptions.js";
import { KeyChartsPage } from "../src/app/components/KeyCharts.js";
import { keyGroups } from "../src/app/keyCharts.js";
import { exhibitBox, PACK_CHART_BOX, PACK_SIDE, packSlides, packTable, pointsBox } from "../src/graphing/pack.js";
import { buildPdf } from "../src/graphing/pdf.js";
import { MARKER_SERIES, numberedPoints, parsePoints, pointsText, withMarkers } from "../src/graphing/points.js";
import { buildPptx } from "../src/graphing/pptx.js";
import { AppState, applyEdit, emptyState, openAppState } from "../src/state/app.js";
import { FORMAT_VERSION, saveAero } from "../src/storage/aero.js";

const T = "2026-12-17T00:00:00Z";
const free = (id: string, extra: Partial<ChartSpec> = {}): ChartSpec => ({ id, title: `Chart ${id}`, node: "x", measure: "m", x: "FY", series: null, filters: {}, drill: null, type: "stacked", ...extra });
const typed = "- The terminal opens in two stages\n\n[FY2028] Stage one opens\n• Costs are shared by passengers\n[FY2030]  Stage two opens\n[] not a place";
const points = parsePoints(typed, true);
const text = (b: Uint8Array) => new TextDecoder("latin1").decode(b);

/** The slide XML files of a stored (uncompressed) pptx, in order. */
function slidesOf(bytes: Uint8Array): string[] {
  const all = new TextDecoder().decode(bytes);
  return [...all.matchAll(/<p:sld [\s\S]*?<\/p:sld>/g)].map((m) => m[0]);
}

describe("bullet points and text slides", () => {
  it("reads points typed one a line, numbering the ones marked on the chart (covers GRA-POINT-001)", () => {
    expect(points).toEqual([
      { text: "The terminal opens in two stages" },
      { text: "Stage one opens", at: "FY2028" },
      { text: "Costs are shared by passengers" },
      { text: "Stage two opens", at: "FY2030" },
      { text: "[] not a place" },
    ]);
    expect(numberedPoints(points).map((p) => p.n)).toEqual([null, 1, null, 2, null]);
    // The text to edit reads back the same points.
    expect(parsePoints(pointsText(points), true)).toEqual(points);
    expect(pointsText(undefined)).toBe("");
    // A ready-made view or a text slide marks nothing: the brackets stay in the text and nothing is numbered.
    const plain = parsePoints(typed, false);
    expect(plain[1]).toEqual({ text: "[FY2028] Stage one opens" });
    expect(numberedPoints(points, false).every((p) => p.n === null)).toBe(true);
    expect(parsePoints("  \n\n", true)).toEqual([]);
  });

  it("marks each numbered point on the chart above the data at its place (covers GRA-POINT-002)", () => {
    const data: ChartData = { categories: ["FY2027", "FY2028", "FY2029", "FY2030"], seriesColumn: "Pool", unit: "$000", series: [{ name: "Airfield", values: ["10", "20", "30", "40"] }, { name: "Terminal", values: ["5", "-5", "5", null] }] };
    const stacked = chartOption(data, "stacked", "Opex", undefined, false);
    const marked = withMarkers(stacked, data, [...points, { text: "Off the chart", at: "FY2040" }]);
    const series = marked.series as unknown as { name: string; type: string; silent?: boolean; data: unknown[]; label?: { formatter: (p: { dataIndex: number }) => string }; tooltip?: { show: boolean } }[];
    const marks = series[series.length - 1]!;
    expect(marks).toMatchObject({ name: MARKER_SERIES, type: "scatter", silent: true, tooltip: { show: false } });
    // The stack's positive total at FY2028 is 20 (the -5 hangs below); at FY2030 it is 40. FY2040 is not on the axis.
    expect(marks.data).toEqual([["FY2028", 20], ["FY2030", 40]]);
    expect([0, 1].map((i) => marks.label!.formatter({ dataIndex: i }))).toEqual(["1", "2"]);
    // Side by side bars and lines take the highest value there.
    const lines = withMarkers(chartOption(data, "line", "Opex", undefined, false), data, [{ text: "x", at: "FY2027" }]);
    expect((lines.series as unknown as { data: unknown[] }[]).at(-1)!.data).toEqual([["FY2027", 10]]);
    // Not in the legend, and nothing changes without a marked point.
    expect(((marked as unknown as { legend: { data: string[] } }).legend.data)).toEqual(["Airfield", "Terminal"]);
    expect(withMarkers(stacked, data, [{ text: "plain" }])).toBe(stacked);
    expect(withMarkers(stacked, data, undefined)).toBe(stacked);
    // Drawn wherever the chart is drawn from its saved settings, with its other options.
    const viaView = viewDecorate({ labels: "ends" }, { points })!(stacked as never, data);
    const names = (viaView.series as { name: string }[]).map((s) => s.name);
    expect(names).toContain(MARKER_SERIES);
    expect(viewDecorate({}, { points: [{ text: "plain" }] })).toBeUndefined();
    expect(viewDecorate({}, { points })).toBeDefined();
  });

  it("lays points beside the exhibit and gives a text slide its body, in PowerPoint and PDF (covers GRA-PACK-006)", () => {
    const charts: KeyChart[] = [
      free("a", { note: "Prices rise as the terminal opens", points }),
      { kind: "view", id: "v", title: "Project register", topic: "capex", step: { kind: "view", name: "projects" }, version: "Base", baseline: null, points: [{ text: "Two projects <carry> the plan" }, { text: "Marked?", at: "FY2028" }] },
      { kind: "text", id: "t", title: "What we are asking for", points: [{ text: "Agree the price path" }, { text: "Note the capital plan" }] },
      free("b"),
    ];
    const table = packTable(["Project", "Cost ($m)"], Array.from({ length: 16 }, (_, i) => [`Project ${i + 1}`, String(i + 1)]));
    const { slides, leftOut } = packSlides(charts, (id) => id === "a" || id === "b", undefined, (id) => (id === "v" ? table : undefined));
    expect(leftOut).toEqual([]);
    expect(slides.map((s) => [s.kind, s.title, s.points?.map((p) => p.n) ?? null])).toEqual([
      ["chart", "Prices rise as the terminal opens", [null, 1, null, 2, null]],
      // A ready-made view's points are plain; a long table carries them on its first slide only.
      ["table", "Project register", [null, null]],
      ["table", "Project register", null],
      ["text", "What we are asking for", [null, null]],
      ["chart", "Chart b", null],
    ]);
    expect(exhibitBox(slides[0]!)).toEqual(PACK_SIDE.exhibit);
    expect(exhibitBox(slides[2]!)).toEqual(PACK_CHART_BOX);
    expect(exhibitBox(slides[3]!)).toEqual(PACK_CHART_BOX);
    expect(pointsBox(slides[0]!)).toMatchObject({ x: PACK_SIDE.points.x, width: 3.9, size: 14 });
    expect(pointsBox(slides[3]!)).toMatchObject({ ...PACK_CHART_BOX, size: 20 });
    expect(PACK_SIDE.exhibit.width + 0.3 + PACK_SIDE.points.width).toBeCloseTo(PACK_CHART_BOX.width);

    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    const xml = slidesOf(buildPptx(slides, new Map([["a", { png, width: 1660, height: 1040 }]]), { title: "t", source: "Source: aeroprice" }));
    expect(xml).toHaveLength(5);
    // The picture is fitted into the left 8.3 in; the points are one editable text box on its right.
    expect(xml[0]).toContain(`<a:ext cx="${Math.round(8.3 * 914400)}" cy="${Math.round(5.2 * 914400)}"/>`);
    expect(xml[0]).toContain(`<p:cNvPr id="6" name="Points"/><p:cNvSpPr txBox="1"/>`);
    expect(xml[0]).toContain(`<a:off x="${Math.round((0.417 + 8.6) * 914400)}" y="${Math.round(1.6 * 914400)}"/><a:ext cx="${Math.round(3.9 * 914400)}"`);
    expect(xml[0]!.match(/<a:buChar char="&#8226;"\/>/g)).toHaveLength(3);
    expect(xml[0]).toMatch(/<a:buNone\/><\/a:pPr><a:r><a:rPr lang="en-NZ" sz="1400" b="1" dirty="0">.*?<a:t xml:space="preserve">1 {2}<\/a:t><\/a:r><a:r>.*?<a:t xml:space="preserve">Stage one opens<\/a:t>/);
    // The table shares the narrower box; its text is escaped in the points too.
    const widths = [...xml[1]!.matchAll(/<a:gridCol w="(\d+)"\/>/g)].map((m) => Number(m[1]));
    expect(Math.abs(widths.reduce((a, b) => a + b, 0) - 8.3 * 914400)).toBeLessThan(3);
    expect(xml[1]).toContain("Two projects &lt;carry&gt; the plan");
    expect(xml[2]).not.toContain('name="Points"');
    // The text slide: its title and its points across the whole box at 20 pt, no table or picture.
    expect(xml[3]).toContain("<a:t>What we are asking for</a:t>");
    expect(xml[3]).toContain(`<a:ext cx="${Math.round(12.5 * 914400)}" cy="${Math.round(5.2 * 914400)}"/>`);
    expect(xml[3]).toContain('sz="2000"');
    expect(xml[3]).not.toContain("<p:pic>");
    expect(xml[4]).not.toContain('name="Points"');

    const pdf = text(buildPdf(slides, new Map(), { title: "t", source: "" }));
    expect(pdf).toContain("/Count 5");
    expect(pdf).toMatch(/\/F2 14 Tf [\d. ]+ rg [\d.]+ [\d.]+ Td \(1\) Tj/);
    expect(pdf).toMatch(/\/F1 14 Tf [\d. ]+ rg [\d.]+ [\d.]+ Td \(Stage one opens\) Tj/);
    expect(pdf).toMatch(/\/F1 20 Tf [\d. ]+ rg [\d.]+ [\d.]+ Td \(Agree the price path\) Tj/);
    // The side column starts 8.6 in right of the chart box; plain points get a small square.
    const x = Number(/([\d.]+) [\d.]+ Td \(1\) Tj/.exec(pdf)![1]);
    expect(x).toBeCloseTo((0.417 + 8.6) * 72, 1);
    expect(pdf).toMatch(/ re f\n/);
    // A long point wraps inside its column.
    const long = packSlides([free("a", { points: [{ text: "A long point that has to wrap onto a second line in the narrow column beside the chart" }] })], () => true).slides;
    expect(text(buildPdf(long, new Map(), { title: "t", source: "" })).match(/\/F1 14 Tf/g)!.length).toBeGreaterThan(2);
  });

  it("types points under each entry and adds text slides on Key charts (covers UI-KEY-005)", () => {
    let s = applyEdit(emptyState(), { kind: "saveChart", chart: free("a") }, T);
    s = applyEdit(s, { kind: "saveChart", chart: { kind: "section", id: "s", title: "Capex", layout: "2x1" } }, T);
    s = applyEdit(s, { kind: "saveChart", chart: { kind: "text", id: "t", title: "New text slide", points: [] } }, T);
    s = applyEdit(s, { kind: "editKeyChart", id: "a", points }, T);
    s = applyEdit(s, { kind: "editKeyChart", id: "t", title: "What we ask", points: [{ text: "Agree the path" }] }, T);
    expect((s.charts[0] as ChartSpec).points).toEqual(points);
    expect(s.charts[2]).toEqual({ kind: "text", id: "t", title: "What we ask", points: [{ text: "Agree the path" }] });
    expect(() => applyEdit(s, { kind: "editKeyChart", id: "s", points }, T)).toThrow("A section heading has no points");
    // No points removes them from a chart; a text slide keeps an empty list.
    const cleared = applyEdit(applyEdit(s, { kind: "editKeyChart", id: "a", points: [] }, T), { kind: "editKeyChart", id: "t", points: [] }, T);
    expect("points" in cleared.charts[0]!).toBe(false);
    expect((cleared.charts[2] as KeyText).points).toEqual([]);
    // A text slide is its own kind: not a chart, and it takes a place on its section's slides, and moves like the rest.
    expect([isText(s.charts[2]!), isFreeChart(s.charts[2]!), isFreeChart(s.charts[0]!)]).toEqual([true, false, true]);
    expect(keyGroups(s.charts).map((g) => g.slides.map((sl) => sl.map((e) => e.id)))).toEqual([[["a"]], [["t"]]]);
    expect(applyEdit(s, { kind: "moveChart", id: "t", to: 0 }, T).charts.map((c) => c.id)).toEqual(["t", "a", "s"]);
    expect(applyEdit(s, { kind: "removeChart", id: "t" }, T).charts.map((c) => c.id)).toEqual(["a", "s"]);

    const page = (editable: boolean) => renderToStaticMarkup(createElement(KeyChartsPage, { charts: s.charts, apply: () => {}, drawFree: () => null, drawView: () => null, editable }));
    const edit = page(true);
    expect(edit).toContain("＋ Text slide");
    expect(edit.indexOf("＋ Section heading")).toBeLessThan(edit.indexOf("＋ Text slide"));
    expect(edit.match(/aria-label="Points"/g)).toHaveLength(2);
    expect(edit).toContain("[FY2028] Stage one opens");
    expect(edit).toContain("Start a line with [FY2028] to number it and mark that year on the chart.");
    expect(edit).toContain('<h2 class="story-question">What we ask</h2>');
    // Presentation mode lists the points, a marked one with its number, and offers no boxes or buttons.
    const shown = page(false);
    expect(shown).not.toContain("＋ Text slide");
    expect(shown).not.toContain("<textarea");
    expect(shown).toContain('<li class="numbered"><b>1</b>Stage one opens</li>');
    expect(shown).toContain("<li>Agree the path</li>");
  });

  it("keeps points and text slides in the save file, and opens older files unchanged (covers STO-010)", async () => {
    const saveAs = async (state: unknown, formatVersion: number) => {
      const env = JSON.parse(await saveAero(state, "password1", "0.2.0", 1000));
      env.formatVersion = formatVersion;
      return JSON.stringify(env);
    };
    expect(FORMAT_VERSION).toBeGreaterThanOrEqual(6);
    let s = applyEdit(emptyState(), { kind: "saveChart", chart: free("a", { points }) }, T);
    s = applyEdit(s, { kind: "saveChart", chart: { kind: "text", id: "t", title: "What we ask", points: [{ text: "Agree the path" }] } }, T);
    const opened = await openAppState(await saveAs(s, FORMAT_VERSION), "password1", T);
    expect(opened.state.charts).toEqual(s.charts);
    expect(AppState.parse(JSON.parse(JSON.stringify(s))).charts).toEqual(s.charts);
    // A version 5 file has neither: it opens with its Key charts as they were.
    let old = applyEdit(emptyState(), { kind: "saveChart", chart: free("a", { note: "Kept" }) }, T);
    old = applyEdit(old, { kind: "saveChart", chart: { kind: "section", id: "s", title: "Capex", layout: "2x1" } }, T);
    const fromV5 = await openAppState(await saveAs(old, 5), "password1", T);
    expect(fromV5.formatVersion).toBe(5);
    expect(fromV5.state.charts).toEqual(old.charts);
    expect(KeyChart.parse({ kind: "text", id: "t", title: "Empty" })).toEqual({ kind: "text", id: "t", title: "Empty", points: [] });
  });
});
