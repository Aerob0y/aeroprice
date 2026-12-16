/**
 * The chart page (docs/modules/ui/spec.md UI-LAB-001 to 006) and the generated chart list (graphing GRA-GEN-001 to
 * 004), on Southlake Regional.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ChartData, KeyChart } from "../src/contracts/chart.js";
import type { Table } from "../src/contracts/table.js";
import { modelNodes } from "../src/calc/registry.js";
import { Engine } from "../src/engine/engine.js";
import { aggregate } from "../src/graphing/aggregate.js";
import { subtitleWords } from "../src/graphing/context.js";
import { ChartSpec } from "../src/contracts/chart.js";
import { defaultSpec } from "../src/app/components/Explorer.js";
import { chartForStep, compareGap, compareSpec, extent, generatedId, labStartSpec, mainSpec, openLabKeyChart, pageChart, pageCharts, panelTitles, keyTitle, parseKeyId, roundUp, sameColours, sharedAxis, storyMove, labKeyChart, labStory, type PageChart, type SpecChart } from "../src/app/chartPage.js";
import { generatedCharts, primaryDimensions, MAX_SPLIT } from "../src/graphing/generated.js";
import { savedViewOf } from "../src/app/story.js";
import { renderPage } from "./pages.js";
import { southlakeState } from "./southlake.js";

const state = southlakeState();
const engine = new Engine(modelNodes(state.datasets));
engine.run(state);
const results: Record<string, Table> = {};
for (const id of ["input:traffic", "charge_volumes"]) results[id] = engine.result(id);
const traffic = results["input:traffic"]!;
const ym = 6;

const list: PageChart[] = pageCharts("traffic", results);
/** A page chart by its trial-page name, as the old tests knew them. */
const OLD: Record<string, string> = { pax: "Passengers|Market", airline: "Passengers|Airline", aircraft: "Movements|Market", volumes: "preset:chargeVolumes", forecasts: "Passengers|Version" };
const labChart = (id: string) => pageChart(list, OLD[id] ?? id) as SpecChart;
const startOf = (id: string) => {
  const c = labChart(id);
  const t = results[c.node]!;
  return labStartSpec(c, defaultSpec(t, c.node, c.name), t.columns.filter((x) => x.role === "fact").map((x) => x.name));
};
const pick = { version: "High pax", baseline: "Base" };

describe("trial Traffic page", () => {
  it("lists the tab's own charts, then the generated ones, each starting with no version (covers UI-LAB-001)", () => {
    expect(list.map((c) => `${c.group}: ${c.name}`)).toEqual([
      "Selected charts: Movements",
      "Selected charts: Charge volumes",
      "Passengers: Passengers by Airline",
      "Passengers: Passengers by Market",
      "Passengers: Passengers by Weight band",
      "Passengers: Passengers by Time band",
      "Passengers: Passengers by Version",
      "Movements: Movements by Airline",
      "Movements: Movements by Market",
      "Movements: Movements by Weight band",
      "Movements: Movements by Time band",
      "Movements: Movements by Version",
      "MCTOW: MCTOW by Airline",
      "MCTOW: MCTOW by Market",
      "MCTOW: MCTOW by Weight band",
      "MCTOW: MCTOW by Time band",
      "MCTOW: MCTOW by Version",
    ]);
    const pax = startOf("pax");
    expect([pax.measure, pax.series, pax.type, pax.filters.Version, pax.baseline, pax.drill]).toEqual(["Passengers", "Market", "stacked", undefined, undefined, { hierarchy: "Charge unit", path: [] }]);
    expect(pax.id).toBe("input:traffic:lab:Passengers|Market");
    const volumes = startOf("volumes");
    expect(volumes.node).toBe("charge_volumes");
    expect(volumes.filters.Basis).toEqual(["Passengers"]);
    expect(volumes.filters.Version).toBeUndefined();
    // Story steps open their chart, found by fact and dimension name; a step whose column has gone opens the first.
    expect(chartForStep("traffic", 1, list)).toBe("Passengers|Market");
    expect(chartForStep("traffic", 2, list)).toBe("Passengers|Version");
    expect(chartForStep("traffic", 4, list)).toBe("view:movements");
    // Aircraft sits under Market (Charge unit), so "Aircraft types" opens Movements by Market, which drills into it.
    expect(chartForStep("traffic", 5, list)).toBe("Movements|Market");
    const noMarket = pageCharts("traffic", { ...results, "input:traffic": { ...traffic, columns: traffic.columns.filter((c) => c.name !== "Market"), rows: traffic.rows.map(({ Market: _m, ...r }) => r), hierarchies: [] } });
    expect(chartForStep("traffic", 1, noMarket)).toBe(noMarket[0]!.id);
    expect(generatedId(list, "input:traffic", "Passengers", "Market")).toBe("Passengers|Market");
    // The old Traffic tab and the trial tab are gone: Traffic opens the page.
    const app = readFileSync("src/app/App.tsx", "utf8");
    expect(app).not.toContain("Traffic (trial)");
    expect(app).toContain("story && hasPage(story.topic) && <ChartPage");
    expect(app).toContain("pick: () => openTopic(id)");
  });

  it("draws the chosen version in the middle and the compared-with forecast or the difference on the right (covers UI-LAB-002)", () => {
    const pax = startOf("pax");
    const main = mainSpec(pax, labChart("pax"), pick.version, true);
    expect(main.filters.Version).toEqual(["High pax"]);
    const forecast = compareSpec(pax, labChart("pax"), pick, "forecast", true)!;
    expect(forecast.filters.Version).toEqual(["Base"]);
    expect(forecast.compare).toBeUndefined();
    const diff = compareSpec(pax, labChart("pax"), pick, "difference", true)!;
    expect(diff.compare).toEqual({ baseline: "Base", mode: "difference" });

    // The difference is the middle chart less the forecast chart, cell by cell.
    const a = aggregate(traffic, main, { yearEndMonth: ym });
    const b = aggregate(traffic, forecast, { yearEndMonth: ym });
    const d = aggregate(traffic, diff, { yearEndMonth: ym });
    const at = (x: ChartData, s: string, c: string) => Number(x.series.find((y) => y.name === s)?.values[x.categories.indexOf(c)] ?? 0);
    const fy = a.categories[a.categories.length - 1]!;
    for (const s of d.series) expect(at(d, s.name, fy)).toBeCloseTo(at(a, s.name, fy) - at(b, s.name, fy), 6);
    expect(d.series.some((s) => s.values.some((v) => v !== null && Number(v) !== 0))).toBe(true);

    expect(diff.type).toBe("bar");
    expect(compareSpec({ ...pax, type: "area" }, labChart("pax"), pick, "difference", true)!.type).toBe("bar");
    expect(compareSpec({ ...pax, type: "line" }, labChart("pax"), pick, "difference", true)!.type).toBe("line");
    // Each series keeps the middle chart's colour: the comparison takes the middle chart's series list.
    const coloured = sameColours(d, a);
    expect(coloured.domain!.groups.slice(0, a.series.length)).toEqual(a.domain?.groups ?? a.series.map((s) => s.name));
    // All forecasts keeps every version and has nothing to compare.
    const all = startOf("forecasts");
    expect(mainSpec(all, labChart("forecasts"), "Base", true).filters.Version).toBeUndefined();
    expect(compareSpec(all, labChart("forecasts"), pick, "forecast", true)).toBeNull();
    expect(compareGap(labChart("forecasts"), pick, true)).toBe("This chart already shows every forecast.");
    expect(compareGap(labChart("pax"), { version: "Base", baseline: null }, true)).toBe("Choose a version to compare with on the left.");
    expect(compareGap(labChart("pax"), { version: "Base", baseline: "Base" }, true)).toBe("Choose a version to compare with on the left.");
    expect(compareGap(labChart("pax"), pick, false)).toBe("This data has no versions to compare.");
    expect(compareGap(labChart("pax"), pick, true)).toBeNull();
  });

  it("puts both forecasts on one round value axis (covers UI-LAB-003)", () => {
    expect([roundUp(0), roundUp(7), roundUp(12), roundUp(21), roundUp(2400), roundUp(3_100_000), roundUp(-130), roundUp(1000), roundUp(2_840_000)]).toEqual([0, 8, 12, 25, 2500, 4_000_000, -150, 1000, 3_000_000]);
    const data = (values: (string | null)[][]): ChartData => ({ categories: ["FY26", "FY27"], series: values.map((v, i) => ({ name: `s${i}`, values: v })), seriesColumn: "s" });
    const a = data([["100", "120"], ["50", "-30"]]);
    expect(extent(a, "stacked")).toEqual({ min: -30, max: 150 });
    expect(extent(a, "line")).toEqual({ min: -30, max: 120 });
    const b = data([["300", null], ["10", "10"]]);
    expect(sharedAxis(a, b, "stacked")).toEqual({ min: -30, max: 400 });
    expect(sharedAxis(a, null, "stacked")).toBeNull();
  });

  it("lays out settings, chart and comparison across the full width (covers UI-LAB-004)", () => {
    const css = readFileSync("src/app/components/chartPage.css", "utf8");
    expect(css).toContain("main.lab-main { max-width: none;");
    expect(css).toContain(".lab.left-open.right-closed { grid-template-columns: 280px minmax(0, 1fr) 40px; }");
    expect(css).toContain(".lab.left-open.right-open { grid-template-columns: 280px minmax(0, 1fr) minmax(0, 1fr); }");
    expect(css).toContain(".lab.left-closed.right-open { grid-template-columns: 40px minmax(0, 1fr) minmax(0, 1fr); }");
    expect(css).toMatch(/@media \(max-width: 899px\)[\s\S]*grid-template-columns: minmax\(0, 1fr\)/);
    const page = readFileSync("src/app/components/ChartPage.tsx", "utf8");
    expect(page).toContain("useState(true)"); // left open at first
    expect(page).toMatch(/\[rightOpen, setRightOpen\] = useState\(!!props\.otherTab\)/); // folded unless a tab was sent (UI-NAV-003)
    const order = ["<summary>Versions</summary>", "<summary>Starred</summary>", "<summary>Charts</summary>", "<summary>Edit</summary>"].map((h) => page.indexOf(h));
    expect(order.every((i, k) => i > 0 && (k === 0 || i > order[k - 1]!))).toBe(true);
    // Every section folds, one open at a time (one accordion by name); Charts starts open.
    const sections = [...page.matchAll(/<details className="lab-section" name="lab-sections"( open)?>\s*<summary>([^<]+)<\/summary>/g)].map((m) => [m[2], !!m[1]]);
    expect(sections).toEqual([["Versions", false], ["Starred", false], ["Charts", true], ["Edit", false]]);
    // The numbers are an Options choice; the even-ruled switches; no Explore the data section.
    // Options sit at the foot of Edit; no Download section (each chart's toolbar downloads it).
    expect(page.indexOf("Fit the axis to the data")).toBeGreaterThan(page.indexOf("<FilterBar"));
    expect(page.indexOf("Show the numbers under the charts")).toBeGreaterThan(page.indexOf("<summary>Edit</summary>"));
    expect(page).not.toContain("<summary>Options</summary>");
    expect(page).not.toContain("<summary>Download</summary>");
    expect(css).toContain(".lab-field .segmented { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 1px; background: var(--edge);");
    // The comparison is chosen with None, Forecast or Difference; no separate show or hide link.
    expect(page).toMatch(/>None<\/button>[\s\S]*>Forecast<\/button>[\s\S]*>Difference<\/button>/);
    expect(page).not.toContain("Hide the comparison");
    expect(css).toMatch(/\.lab-section:nth-of-type\(1\) \{ --lab-bg:/);
    // Filter lists open in place inside the left panel, never over the chart.
    expect(css).toContain(".lab-left .pop, .lab-left .pop.wide { position: static; width: auto;");
  });

  it("lines up the first chart and the comparison chart (covers UI-LAB-008)", () => {
    const page = readFileSync("src/app/components/ChartPage.tsx", "utf8");
    // Both charts sit in slots the page lines up; the higher one is pushed down by the gap.
    expect(page.match(/ref=\{leftSlot\} className="lab-chart-slot"/g)).toHaveLength(1);
    expect(page.match(/ref=\{rightSlot\} className="lab-chart-slot"/g)).toHaveLength(2);
    expect(page).toContain("const gap = Math.round(ra.top - rb.top);");
    // Stacked panels are left alone.
    expect(page).toContain("if (ra.right > rb.left && rb.right > ra.left) return;");
  });

  it("keeps views as a storyline on Key charts and opens them as they were (covers UI-LAB-005)", () => {
    const pax = { ...startOf("pax"), type: "line" as const, filters: { ...startOf("pax").filters, Airline: ["Airline A"] } };
    const plain = labKeyChart(pax, labChart("pax"), pick, "none", true, "1");
    expect([plain.title, plain.filters.Version, plain.baseline, plain.compare]).toEqual(["Passengers by Market: High pax", ["High pax"], undefined, undefined]);
    const forecast = labKeyChart(pax, labChart("pax"), pick, "forecast", true, "2");
    expect([forecast.title, forecast.baseline]).toEqual(["Passengers by Market: High pax and Base", "Base"]);
    const diff = labKeyChart({ ...startOf("aircraft"), filters: pax.filters }, labChart("aircraft"), pick, "difference", true, "3");
    expect([diff.title, diff.compare]).toEqual(["Movements by Market: High pax less Base", { baseline: "Base", mode: "difference" }]);
    // No compared-with version: kept without a comparison.
    expect(labKeyChart(pax, labChart("pax"), { version: "Base", baseline: null }, "forecast", true, "4").id).toContain(":none:");
    // The Key charts tab draws the difference as the page did.
    const d = aggregate(traffic, diff, { yearEndMonth: ym });
    expect(d.difference).toEqual({ version: "High pax", baseline: "Base" });

    // Opening one puts back the chart, settings, versions and comparison.
    const back = openLabKeyChart(forecast, { version: "Base", baseline: null }, list);
    expect([back.chartId, back.compare, back.pick]).toEqual(["Passengers|Market", "forecast", { version: "High pax", baseline: "Base" }]);
    expect([back.spec!.type, back.spec!.filters.Airline, back.spec!.filters.Version, back.spec!.baseline]).toEqual(["line", ["Airline A"], undefined, undefined]);
    const backDiff = openLabKeyChart(diff, { version: "Base", baseline: null }, list);
    expect([backDiff.chartId, backDiff.compare, backDiff.pick]).toEqual(["Movements|Market", "difference", { version: "High pax", baseline: "Base" }]);
    // A view kept without a comparison leaves the compared-with choice as it is, folded away.
    expect(openLabKeyChart(plain, { version: "Base", baseline: "Last" }, list).pick).toEqual({ version: "High pax", baseline: "Last" });
    expect(openLabKeyChart(plain, { version: "Base", baseline: "Last" }, list).compare).toBe("none");

    // Only the page's own Key charts, in Key charts order; moving past a neighbour skips other entries.
    const other = { ...startOf("pax"), id: "input:opex:1" };
    const keyList: KeyChart[] = [plain, other, forecast, { kind: "section" as const, id: "s1", title: "Section", layout: "1x1" as const }, diff];
    expect(labStory(keyList, "traffic", list).map((c) => c.id)).toEqual([plain.id, forecast.id, diff.id]);
    expect(storyMove(keyList, labStory(keyList, "traffic", list), forecast.id, -1)).toBe(0);
    expect(storyMove(keyList, labStory(keyList, "traffic", list), forecast.id, 1)).toBe(4);
    expect(storyMove(keyList, labStory(keyList, "traffic", list), plain.id, -1)).toBeNull();
    expect(storyMove(keyList, labStory(keyList, "traffic", list), diff.id, 1)).toBeNull();

    // Read-only readers see the list without the buttons that change it.
    const page = readFileSync("src/app/components/ChartPage.tsx", "utf8");
    expect(page).toMatch(/props\.keyCharts\.editable && \(\s*<span className="lab-story-tools">/);
    expect(page).toMatch(/props\.keyCharts\.editable && \(\s*<form className="lab-story-form"/);
    expect(readFileSync("src/app/App.tsx", "utf8")).toContain("editable: !readOnly && !presenting");
  });

  it("takes the reader's own title and subtitle, and a name for a kept view (covers UI-LAB-006, GRA-SUB-001, UI-LAB-005)", () => {
    const pax = startOf("pax");
    const c = labChart("pax");
    // No title of their own: the chart's name with its versions.
    expect(panelTitles(pax, c, pick, "forecast", true)).toEqual({ main: "Passengers by Market: High pax", other: "Passengers by Market: Base" });
    expect(panelTitles(pax, c, pick, "difference", true).other).toBe("Passengers by Market: High pax less Base");
    const own = { ...pax, title: "Growth is international" };
    expect(panelTitles(own, c, pick, "forecast", true)).toEqual({ main: "Growth is international", other: "Growth is international: Base" });
    expect(panelTitles(own, c, pick, "difference", true).other).toBe("Growth is international: change from Base");

    // Subtitle: the reader's words in place of the built ones; blank keeps the built ones; older charts load unchanged.
    expect(subtitleWords({ subtitle: "Mid-case, NZ$" }, ["High pax", "by Market"])).toEqual(["Mid-case, NZ$"]);
    expect(subtitleWords({ subtitle: "  " }, ["High pax"])).toEqual(["High pax"]);
    expect(subtitleWords({}, ["High pax"])).toEqual(["High pax"]);
    expect(ChartSpec.parse({ ...pax, subtitle: "Mine" }).subtitle).toBe("Mine");
    expect(ChartSpec.parse(pax).subtitle).toBeUndefined();

    // A kept view takes the typed name, else the chart's own title, else the chart and its versions; all come back on opening.
    const withSub = { ...own, subtitle: "Mid-case" };
    const named = labKeyChart(withSub, c, pick, "forecast", true, "1", "  International leads  ");
    expect([named.title, named.subtitle]).toEqual(["International leads", "Mid-case"]);
    expect(labKeyChart(withSub, c, pick, "forecast", true, "2").title).toBe("Growth is international");
    const made = labKeyChart(pax, c, pick, "forecast", true, "3");
    expect(made.title).toBe(keyTitle(c, pick, "forecast", true));
    const back = openLabKeyChart(named, { version: "Base", baseline: null }, list);
    expect([back.spec!.title, back.spec!.subtitle]).toEqual(["International leads", "Mid-case"]);
    expect(openLabKeyChart(made, { version: "Base", baseline: null }, list).spec!.title).toBe("Passengers by Market");

    const page = readFileSync("src/app/components/ChartPage.tsx", "utf8");
    const change = page.slice(page.indexOf("<summary>Edit</summary>"));
    expect(change.indexOf("<span>Title</span>")).toBeGreaterThan(0);
    expect(change.indexOf("<span>Subtitle</span>")).toBeGreaterThan(change.indexOf("<span>Title</span>"));
    expect(change.indexOf("<span>Subtitle</span>")).toBeLessThan(change.indexOf("<span>Show</span>"));
    expect(page).toMatch(/<span>Name<\/span>[\s\S]*\+ Add this view/);
    const css = readFileSync("src/app/components/chartPage.css", "utf8");
    expect(css).toContain(".lab-left { position: sticky; top: 0; height: calc(100vh - 49px - 28px);");
    expect(css).toContain("main.lab-main { max-width: none; margin: 0; padding: 0; }");
  });
});

describe("charts generated from column roles", () => {
  it("makes each fact by each primary dimension, then by version, with sub-dimensions as drill-down (covers GRA-GEN-001)", () => {
    expect(primaryDimensions(traffic)).toEqual(["Airline", "Market", "Weight band", "Time band"]);
    const gen = generatedCharts(traffic, "input:traffic");
    expect(gen.filter((g) => g.fact === "Passengers").map((g) => g.key)).toEqual(["Passengers|Airline", "Passengers|Market", "Passengers|Weight band", "Passengers|Time band", "Passengers|Version"]);
    const market = gen.find((g) => g.key === "Passengers|Market")!;
    expect(market.spec.drill).toEqual({ hierarchy: "Charge unit", path: [] });
    expect(market.levels).toEqual(["Market", "Aircraft"]);
    // Drill inside the chart: one level down shows aircraft within a market.
    const down = aggregate(traffic, { ...market.spec, drill: { hierarchy: "Charge unit", path: ["International"] }, filters: { Version: ["Base"] } }, { yearEndMonth: ym });
    expect(down.seriesColumn).toBe("Aircraft");
    const byVersion = gen.find((g) => g.key === "Passengers|Version")!;
    expect([byVersion.spec.series, byVersion.spec.type]).toEqual(["Version", "line"]);
  });

  it("gives a new fact column its charts with no code change (covers GRA-GEN-002)", () => {
    const withFreight: Table = { ...traffic, columns: [...traffic.columns, { name: "Freight tonnes", role: "fact", type: "decimal", unit: "tonnes" }], rows: traffic.rows.map((r, i) => ({ ...r, "Freight tonnes": String(i % 7) })) };
    const page = pageCharts("traffic", { ...results, "input:traffic": withFreight });
    expect(page.filter((c) => c.group === "Freight tonnes").map((c) => c.name)).toEqual(["Freight tonnes by Airline", "Freight tonnes by Market", "Freight tonnes by Weight band", "Freight tonnes by Time band", "Freight tonnes by Version"]);
    const c = page.find((x) => x.name === "Freight tonnes by Market") as SpecChart;
    const spec = labStartSpec(c, defaultSpec(withFreight, "input:traffic", c.name), ["Freight tonnes"]);
    expect(aggregate(withFreight, { ...spec, filters: { Version: ["Base"] } }, { yearEndMonth: ym }).series.length).toBeGreaterThan(0);
  });

  it("never splits by the version, the year, an attribute or a register-sized dimension, and starts rates as lines (covers GRA-GEN-003)", () => {
    const rows = Array.from({ length: MAX_SPLIT + 1 }, (_, i) => ({ Version: "Base", FY: "2027", ID: `a${i}`, Kind: i % 2 ? "x" : "y", Note: "n", Amount: "1", Share: "0.5", Life: "10" }));
    const t: Table = {
      name: "t", rows,
      columns: [
        { name: "Version", role: "dimension", type: "string" }, { name: "FY", role: "dimension", type: "string" },
        { name: "ID", role: "dimension", type: "string" }, { name: "Kind", role: "dimension", type: "string" }, { name: "Note", role: "attribute", type: "string" },
        { name: "Amount", role: "fact", type: "decimal", unit: "$000" }, { name: "Share", role: "fact", type: "decimal", unit: "share" }, { name: "Life", role: "fact", type: "decimal", unit: "years" },
      ],
    };
    const gen = generatedCharts(t, "t");
    expect(gen.map((g) => `${g.key} ${g.spec.type}`)).toEqual(["Amount|Kind stacked", "Share|Kind line"]);
    // No years: the dimension runs along the axis, a bar per member.
    const noYears = generatedCharts({ ...t, columns: t.columns.filter((c) => c.name !== "FY"), rows: rows.map(({ FY: _f, ...r }) => r) }, "t");
    expect([noYears[0]!.spec.x, noYears[0]!.spec.series, noYears[0]!.spec.type]).toEqual(["Kind", null, "bar"]);
  });

  it("gives generated charts stable ids, so kept charts and trial-page charts reopen (covers GRA-GEN-004, UI-LAB-005)", () => {
    expect(startOf("pax").id).toBe("input:traffic:lab:Passengers|Market");
    expect(parseKeyId("input:traffic:lab:Passengers|Market:forecast:17")).toEqual({ node: "input:traffic", chartId: "Passengers|Market", compare: "forecast" });
    // Trial-page ids map to the generated charts.
    expect(parseKeyId("input:traffic:lab:pax:none:1")!.chartId).toBe("Passengers|Market");
    expect(parseKeyId("input:traffic:lab:forecasts:none:1")!.chartId).toBe("Passengers|Version");
    expect(parseKeyId("charge_volumes:lab:volumes:none:1")).toEqual({ node: "charge_volumes", chartId: "preset:chargeVolumes", compare: "none" });
    expect(parseKeyId("input:traffic:lab:volumes:none:1")!.chartId).toBe("preset:chargeVolumes");
    expect(parseKeyId("input:opex:1:Opex")).toBeNull();
    const trial: ChartSpec = { ...startOf("pax"), id: "input:traffic:lab:pax:difference:5", title: "Passengers by market: High pax less Base", filters: { Version: ["High pax", "Base"] }, compare: { baseline: "Base", mode: "difference" }, type: "bar" };
    const o = openLabKeyChart(trial, { version: "Base", baseline: null }, list);
    expect([o.chartId, o.compare, o.pick, o.spec!.type]).toEqual(["Passengers|Market", "difference", { version: "High pax", baseline: "Base" }, "stacked"]);
    expect(labStory([trial], "traffic", list).map((c) => c.id)).toEqual([trial.id]);
    // A kept chart whose column has gone opens the first chart and says so.
    const gone = openLabKeyChart({ ...trial, id: "input:traffic:lab:Freight|Market:none:9" }, { version: "Base", baseline: null }, list);
    expect([gone.missing, gone.chartId, gone.spec]).toEqual([true, list[0]!.id, null]);
    expect(readFileSync("src/app/components/ChartPage.tsx", "utf8")).toContain("draws a column this data no longer has");
  });

  it("draws hand-picked story views with the chosen version, the compared-with one on the right, and keeps them on Key charts (covers UI-LAB-002, UI-LAB-005)", () => {
    const movements = list.find((c) => c.id === "view:movements")!;
    expect(movements.kind).toBe("step");
    const saved = savedViewOf("traffic", (movements as { step: number }).step, pick);
    expect(labStory([saved], "traffic", list).map((c) => c.id)).toEqual([saved.id]);
    expect(labStory([saved], "opex", list)).toEqual([]);
    const page = readFileSync("src/app/components/ChartPage.tsx", "utf8");
    expect(page).toContain("ctx={pickTo(ctx.pick.baseline)}");
    expect(page).toContain('"This chart compares the versions itself."');
  });
});

describe("the Traffic page drawn", () => {
  it("opens on the step's chart with the list grouped by fact (covers UI-LAB-001, UI-LAB-004, UI-LAB-007)", () => {
    const html = renderPage("traffic", 1, results);
    expect(html).toContain("<strong>Traffic</strong>");
    expect(html).toContain('aria-current="true">Passengers by Market</button>');
    expect(html).toContain('<h4 class="lab-group-name">Selected charts</h4>');
    expect(html).toMatch(/<h4 class="lab-group-name"><span class="term"[^>]*data-term="MCTOW"[^>]*>MCTOW<\/span><\/h4>/);
    expect(html).toContain("click a bar to drill down");
    expect(html).not.toContain("Explore the data");
    const movements = renderPage("traffic", 4, results);
    expect(movements).toContain('aria-current="true">Movements</button>');
    // Each chart but a table has a star; one kept on Starred shows a full star (UI-LAB-007).
    expect(html).toContain('aria-label="Star Passengers by Market"');
    const starred = renderPage("traffic", 1, results, undefined, [savedViewOf("traffic", 4, { version: "Base", baseline: null })]);
    expect(starred).toContain('aria-pressed="true" aria-label="Unstar Movements" title="Take off Starred">★</button>');
    expect(starred).toContain('aria-label="Star Passengers by Market"');
    // A ready-made chart keeps the same sections, each saying where its own controls are (UI-LAB-004).
    for (const h of ["Edit"]) expect(movements).toContain(`<summary>${h}</summary>`);
    expect(movements).toContain("This is a ready-made chart");
  });
});
