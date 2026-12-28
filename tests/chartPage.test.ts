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
import { renderPage, southlakeResults } from "./pages.js";
import { TOPICS } from "../src/app/story.js";
import { EDITABLE_VIEWS, entryChart, hasPage } from "../src/app/chartPage.js";
import { assetLivesData } from "../src/graphing/indexViews.js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { applyEdit, openAppState, toModelState } from "../src/state/app.js";
import { saveAero } from "../src/storage/aero.js";
import { bundledAppState } from "../src/app/southlake.js";
import { inputChoices, madeOf, pricingGroups, pricingsOf } from "../src/app/pricings.js";
import { differingPicks, inputVersionList, pricingList } from "../src/app/versionList.js";
import { customChart, customCharts, everyVersionSpec, keptKey, keyChartTag, MAIN_DEFAULT, mainCharts, openingStep, searchCharts, togglePin, viewName } from "../src/app/chartPage.js";
import { VersionListView } from "../src/app/components/ChartPage.js";
import { MadeOf } from "../src/app/components/Pricings.js";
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
      "Selected charts: Change table",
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
    expect(page).toMatch(/\[rightOpen, setRightOpen\] = useState\(!next && !!props\.otherTab\)/); // folded unless a tab was sent (UI-NEXT-015); the new look keeps its own second chart (UI-NEXT-015)
    const order = ["<summary>Views</summary>", "<summary>{props.versionList?.heading ?? \"Versions\"}</summary>", "<summary>Charts</summary>", "<summary>Change this chart</summary>"].map((h) => page.indexOf(h));
    expect(order.every((i, k) => i > 0 && (k === 0 || i > order[k - 1]!))).toBe(true);
    // Every section folds on its own (no accordion name); Views, the list and Charts start open.
    expect(page).not.toContain('name="lab-sections"');
    const sections = [...page.matchAll(/<details className="lab-section (lab-[a-z]+)"( open)?>/g)].map((m) => [m[1], !!m[2]]);
    expect(sections).toEqual([["lab-key", true], ["lab-list", true], ["lab-isolate", false], ["lab-main", true], ["lab-change", false]]);
    // No heading over a chart: only an open view's slide title (UI-LAB-004).
    expect(page).toContain('{activeEntry?.note && <h2 className="story-question">{activeEntry.note}</h2>}');
    for (const c of ["lab-key", "lab-list", "lab-main", "lab-change"]) expect(css).toMatch(new RegExp(`\\.lab-section\\.${c} \\{ --lab-bg:`));
    // The numbers are an Options choice; the even-ruled switches; no Explore the data section.
    // Options sit at the foot of Edit; no Download section (each chart's toolbar downloads it).
    expect(page.indexOf("Fit the axis to the data")).toBeGreaterThan(page.indexOf("<FilterBar"));
    expect(page.indexOf("Show the numbers under the charts")).toBeGreaterThan(page.indexOf("<summary>Change this chart</summary>"));
    expect(page).not.toContain("<summary>Options</summary>");
    expect(page).not.toContain("<summary>Download</summary>");
    expect(css).toContain(".lab-field .segmented { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 1px; background: var(--edge);");
    // The comparison is chosen with None, Side by side or Difference; no separate show or hide link.
    expect(page).toMatch(/>None<\/button>[\s\S]*>Side by side<\/button>[\s\S]*>Difference<\/button>/);
    expect(page).not.toContain("Hide the comparison");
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
    expect(page).toMatch(/props\.keyCharts\.editable && viewForm && \(\s*<form className="lab-story-form"/);
    expect(page).toMatch(/props\.keyCharts\.editable && !viewForm && <button className="lab-story-add"[\s\S]*?>\+ Create view<\/button>/);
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
    // Charts don't take a typed title or subtitle; Change this chart ends with Keep changes, Revert and Add to charts (UI-LAB-006).
    const change = page.slice(page.indexOf("<summary>Change this chart</summary>"));
    expect(change).not.toContain("<span>Title</span>");
    expect(change).not.toContain("<span>Subtitle</span>");
    expect(change.indexOf(">Keep changes</button>")).toBeGreaterThan(change.indexOf("Show the numbers under the charts"));
    expect(change.indexOf(">Revert</button>")).toBeGreaterThan(change.indexOf(">Keep changes</button>"));
    expect(change.indexOf("+ Add to charts")).toBeGreaterThan(change.indexOf(">Revert</button>"));
    // Create view asks for a view name, slide title, chart name and subtitle (UI-LAB-005).
    expect(page).toMatch(/<span>View name<\/span>[\s\S]*<span>Slide title<\/span>[\s\S]*<span>Chart name<\/span>[\s\S]*<span>Subtitle<\/span>/);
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
  it("opens on the step's chart with the list grouped by fact (covers UI-LAB-001, UI-LAB-004, UI-LAB-005, UI-LAB-007)", () => {
    const html = renderPage("traffic", 1, results);
    expect(html).toContain("<strong>Traffic</strong>");
    expect(html).toContain('aria-current="true">Passengers by Market</button>');
    // Every chart, grouped, sits under View all (UI-LAB-007), its group names glossed.
    expect(html).toMatch(/aria-expanded="false">View all \(\d+\)<\/button><div class="lab-all-list" hidden="">/);
    expect(html).toContain('<h4 class="lab-group-name">Selected charts</h4>');
    expect(readFileSync("src/app/components/ChartPage.tsx", "utf8")).toContain('<h4 className="lab-group-name"><Glossed text={g} /></h4>');
    for (const gone of ["click a bar to drill down", "Set up a chart", "Pin charts under"]) expect(html).not.toContain(gone);
    expect(html).not.toContain("Explore the data");
    const movements = renderPage("traffic", 4, results);
    expect(movements).toContain('aria-current="true">Movements</button>');
    // Charts starts on the page's first hand-picked charts, each with a pin (UI-LAB-007).
    // The pinned part: up to View all, under which every chart sits (hidden until opened).
    const part = (h: string) => h.slice(h.indexOf("<summary>Charts</summary>"), h.indexOf(">View all ("));
    expect(part(html)).toContain('aria-pressed="true" aria-label="Unpin Passengers by Market"');
    const pinnedOwn = renderPage("traffic", 1, results, undefined, [], { mainCharts: ["Movements|Market"] });
    expect(part(pinnedOwn)).toContain('aria-label="Unpin Movements by Market"');
    expect(part(pinnedOwn)).not.toContain("Passengers by Market");
    // Custom charts are listed with the others, under Custom (UI-LAB-006).
    const custom = { ...startOf("pax"), id: "custom:1", title: "My passengers" };
    const withCustom = renderPage("traffic", 1, results, undefined, [], { mainCharts: ["custom:1"], customCharts: [custom] });
    expect(part(withCustom)).toContain('aria-label="Unpin My passengers"');
    // Views carry the pricing they speak for, and are listed by their view name (UI-LAB-005).
    const kept = renderPage("traffic", 1, results, undefined, [{ ...savedViewOf("traffic", 4, { version: "Base", baseline: "High pax" }), view: "Movements story" }]);
    expect(kept).toMatch(/class="lab-story-open"[^>]*>Movements story<\/button><span class="lab-tag"[^>]*>Base vs High pax<\/span>/);
    expect(kept).toContain('aria-label="Edit Movements story"');
    expect(kept).toContain("+ Create view");
    // A ready-made chart keeps the same sections, each saying where its own controls are (UI-LAB-004).
    for (const h of ["Change this chart"]) expect(movements).toContain(`<summary>${h}</summary>`);
    expect(movements).toContain("This chart is drawn its own way");
  });
});

describe("the chart side panel", () => {
  const AT = "2026-12-16T00:00:00Z";
  const ridgeway = bundledAppState("ridgeway");
  const { model, raw } = toModelState(ridgeway);
  const shown = model.datasets.versions!.rows.map((r) => String(r.Version));

  it("lists an input's versions with the pricings that use them, and the pricings with their picks (covers UI-LAB-009, UI-PRICING-001, UI-PRICING-005)", () => {
    const choices = inputChoices(raw, model.datasets.versions, shown, "traffic")!;
    const traffic = inputVersionList(raw, "traffic", choices, "Minimal capex", { version: "Major redevelopment", baseline: "Last plan" });
    expect(traffic.heading).toBe("Passenger forecasts");
    expect(traffic.items.find((i) => i.label === "Minimal capex")).toEqual({ label: "Minimal capex", show: "Minimal capex", tags: ["Minimal capex", "Major redevelopment"], base: true, note: null });
    // The shown pricing picks out its input version; the compared-with one too.
    expect([traffic.shown, traffic.compared]).toEqual(["Minimal capex", "Last plan"]);
    // Two pricings on the same forecast compare nothing.
    expect(inputVersionList(raw, "traffic", choices, "Minimal capex", { version: "Major redevelopment", baseline: "Minimal capex" }).compared).toBeNull();
    expect(inputVersionList(raw, "capex", inputChoices(raw, model.datasets.versions, shown, "capex")!, null, { version: "Minimal capex", baseline: null }).heading).toBe("Capital plans");
    // An input version no pricing uses is listed, but can't be shown.
    const unused = inputVersionList(raw, "traffic", choices.slice(1), null, { version: "Minimal capex", baseline: null });
    expect(unused.items.find((i) => i.label === "Minimal capex")).toMatchObject({ show: null, note: "not in a pricing", tags: [] });
    expect(unused.items.map((i) => i.label)).toEqual(traffic.items.map((i) => i.label));

    // Results pages: the pricings, grouped, a past pricing with its set date.
    const pricings = pricingList(pricingGroups(model.datasets.versions, shown), shown, model.datasets.versions, { version: "Major redevelopment", baseline: "Minimal capex" });
    expect([pricings.kind, pricings.heading, pricings.shown, pricings.compared]).toEqual(["pricing", "Pricings", "Major redevelopment", "Minimal capex"]);
    expect(pricings.items[0]).toMatchObject({ label: "Minimal capex", base: true, note: null });
    expect(pricings.items[1]).toMatchObject({ label: "Major redevelopment", base: false, note: "option" });
    expect(pricings.items.at(-1)!.note).toMatch(/^set |^past pricing$/);
    expect(pricingList(null, ["Base", "High pax"], undefined, { version: "Base", baseline: null })).toMatchObject({ kind: "version", heading: "Versions" });

    // The picks that differ from the compared-with pricing.
    expect([...differingPicks(raw, "Major high growth", "Major redevelopment")]).toEqual(["Traffic", "Parameters"].filter((c) => madeOf(raw, "Major redevelopment").find((l) => l.column === c)!.version !== madeOf(raw, "Major high growth").find((l) => l.column === c)!.version));
    expect(differingPicks(raw, "Major high growth", "Major high growth").size).toBe(0);
    expect(differingPicks(raw, "Major high growth", null).size).toBe(0);

    // Drawn: a Show radio and a vs tick per line, and the pricings alone (no picks under the shown one).
    const draw = (l: typeof traffic) => renderToStaticMarkup(createElement(VersionListView, { list: { ...l, choose: () => {}, compare: () => {} } }));
    const html = draw(traffic);
    expect(html).toContain('<div class="lab-versions-head"><span>Show</span><span>vs</span></div>');
    expect(html).toMatch(/<input type="radio" name="show-Passenger forecasts" checked=""\/><span class="lab-version-name">Minimal capex<\/span>/);
    // What each version is used in sits behind a small icon, shown on hover, not as tags on the line.
    expect(html).not.toContain("lab-tag");
    expect(html).toMatch(/class="lab-use used" tabindex="0" role="img" aria-label="In [^"]*Minimal capex[^"]*"/);
    expect(html).toMatch(/aria-label="[^"]*Base case"/);
    expect(html).toContain('aria-label="Not in a pricing"');
    expect(html).toMatch(/<span class="lab-use-pop" aria-hidden="true"><b>Used in<\/b>(<span>[^<]+<\/span>)+<span class="base">Base case<\/span><\/span>/);
    expect(html).toContain('<span class="lab-use-pop" aria-hidden="true"><span class="hint">Not in a pricing</span></span>');
    expect(html).toMatch(/aria-label="Compare with Last plan"[^>]*checked=""/);
    expect(draw(pricings)).toContain("Major redevelopment</span></label>");
    expect(draw(pricings)).not.toContain("lab-version-picks");
    // Made of marks the picks that differ.
    const lines = madeOf(raw, "Major high growth");
    const made = renderToStaticMarkup(createElement(MadeOf, { pricing: pricingsOf(raw)!.find((p) => p.name === "Major high growth")!, lines, editable: false, onSwap: () => {}, onRename: () => null, onMakeBase: () => {}, openVersions: () => {}, differs: new Set(["Traffic"]) }));
    expect(made).toMatch(/Traffic<span class="made-of-differs"[^>]*>differs<\/span><\/span><span>Minimal high growth<\/span>/);
  });

  it("pins Main charts per page and finds any chart by search (covers UI-LAB-007, STO-MAIN-001)", async () => {
    // The page's own: the charts its steps open on, then its other hand-picked charts, no tables, up to four.
    const own = mainCharts("traffic", list, undefined);
    expect(own[0]!.id).toBe("Passengers|Market");
    expect(own.length).toBeLessThanOrEqual(MAIN_DEFAULT);
    expect(own.some((c) => c.kind === "table")).toBe(false);
    // Pins: a new one goes last, an old one comes off; charts the page no longer lists are dropped.
    const pins = togglePin("traffic", list, undefined, "Passengers|Airline");
    expect(pins).toEqual([...own.map((c) => c.id), "Passengers|Airline"]);
    expect(togglePin("traffic", list, pins, "Passengers|Market")).not.toContain("Passengers|Market");
    expect(mainCharts("traffic", list, ["Gone|Chart", "Passengers|Airline"]).map((c) => c.id)).toEqual(["Passengers|Airline"]);
    expect(mainCharts("traffic", list, [])).toEqual([]);
    // Prices leads with each charge, then each category of passenger's price, then the average (UI-LAB-007).
    const prices = mainCharts("prices", pageCharts("prices", southlakeResults()), undefined).map((c) => c.id);
    expect(prices.indexOf("view:categoryPrices")).toBe(0);
    expect(openingStep("prices")).toBe(7);
    expect(openingStep("traffic")).toBe(1);

    // Search keeps the charts holding every word, case ignored.
    expect(searchCharts(list, "").length).toBe(list.length);
    expect(searchCharts(list, "passengers AIRLINE").map((c) => c.id)).toContain("Passengers|Airline");
    expect(searchCharts(list, "passengers airline").every((c) => /passengers/i.test(`${c.name} ${c.group} ${c.question}`))).toBe(true);
    expect(searchCharts(list, "no such chart anywhere")).toEqual([]);

    // Kept in the save file, one edit each; null goes back to the page's own.
    expect(ridgeway.mainCharts).toBeUndefined();
    const pinned = applyEdit(ridgeway, { kind: "setMainCharts", topic: "traffic", ids: ["Passengers|Airline", "Passengers|Airline"] }, AT);
    expect(pinned.mainCharts).toEqual({ traffic: ["Passengers|Airline"] });
    expect(pinned.log.at(-1)!.edit.kind).toBe("setMainCharts");
    const reopened = (await openAppState(await saveAero(pinned, "password1", "test", 1000), "password1", AT)).state;
    expect(reopened.mainCharts).toEqual(pinned.mainCharts);
    expect(applyEdit(reopened, { kind: "setMainCharts", topic: "traffic", ids: null }, AT).mainCharts).toBeUndefined();
  });

  it("keeps the pricing a Key chart speaks for as its tag (covers UI-LAB-005)", () => {
    const pax = startOf("pax");
    expect(keyChartTag(labKeyChart(pax, labChart("pax"), pick, "none", true, "1"), list)).toBe("High pax");
    expect(keyChartTag(labKeyChart(pax, labChart("pax"), pick, "forecast", true, "2"), list)).toBe("High pax vs Base");
    expect(keyChartTag(labKeyChart({ ...startOf("aircraft") }, labChart("aircraft"), pick, "difference", true, "3"), list)).toBe("High pax vs Base");
    expect(keyChartTag(savedViewOf("traffic", 4, { version: "Base", baseline: null }), list)).toBe("Base");
    expect(keyChartTag(labKeyChart(startOf("forecasts"), labChart("forecasts"), pick, "none", true, "4"), list)).toBeNull();
  });
  it("draws every version on one chart, one line each (covers UI-LAB-011)", () => {
    const spec = { id: "x", title: "Capex", measure: "Amount", series: "Group", drill: { hierarchy: "Plan", path: [] }, type: "stacked" as const, filters: { Group: ["Airfield"] }, baseline: "B" } as unknown as Parameters<typeof everyVersionSpec>[0];
    const every = everyVersionSpec(spec);
    expect(every).toMatchObject({ series: "Version", drill: null, type: "line", filters: { Group: ["Airfield"] } });
    expect("baseline" in every).toBe(false);
    expect(everyVersionSpec({ ...spec, type: "bar" }).type).toBe("bar");
  });
  it("keeps an Every version view with the versions ticked and the shown one bold (covers UI-LAB-012)", () => {
    const pax = { ...startOf("pax"), filters: { ...startOf("pax").filters, Version: ["Base", "High pax", "Low pax", "Actuals"] } };
    const kept = labKeyChart(pax, labChart("pax"), pick, "every", true, "9");
    expect(kept.id).toContain(":every:9");
    expect(kept.filters.Version).toEqual(["Base", "High pax", "Low pax", "Actuals"]);
    expect(kept.options?.boldSeries).toBe("High pax");
    expect(kept.series).toBe("Version");
    const back = openLabKeyChart(kept, { version: "Base", baseline: null }, list);
    expect(back.compare).toBe("every");
    expect(back.pick.version).toBe("High pax");
    expect(back.spec?.filters.Version).toEqual(["Base", "High pax", "Low pax", "Actuals"]);
    expect(back.spec?.options?.boldSeries).toBeUndefined();
    // The page offers the ticks, draws the shown version bold and the input versions no pricing uses.
    const page = readFileSync("src/app/components/ChartPage.tsx", "utf8");
    expect(page).toContain("<legend>Versions drawn</legend>");
    expect(page).toContain("const MAX_EVERY = 7;");
    expect(page).toContain("boldSeries: boldVersion");
    expect(page).toContain("ctx.extraRows?.[chart.node]");
  });
});

describe("ready-made charts rebuilt as editable charts", () => {
  it("lists plain-data story views as ordinary charts, drawing what the view drew (covers UI-LAB-010)", () => {
    const all = southlakeResults();
    const seen: string[] = [];
    for (const t of TOPICS) {
      if (!hasPage(t.id)) continue;
      const charts = pageCharts(t.id, all);
      t.steps.forEach((s) => {
        if (s.chart.kind !== "view") return;
        const fixed = EDITABLE_VIEWS[s.chart.name];
        const c = charts.find((x) => x.id === `view:${s.chart.kind === "view" ? s.chart.name : ""}`);
        if (!fixed || !all[fixed.node]) { if (c) expect(c.kind).not.toBe("spec"); return; }
        seen.push(s.chart.name);
        expect(c?.kind).toBe("spec");
        const sc = c as SpecChart;
        const table = all[sc.node]!;
        // The measure is a fact, the split a column and the drill a hierarchy of the result.
        expect(table.columns.find((x) => x.name === fixed.measure)?.role).toBe("fact");
        if (fixed.series) expect(table.columns.some((x) => x.name === fixed.series)).toBe(true);
        if (fixed.drill) expect(table.hierarchies?.some((h) => h.name === fixed.drill)).toBe(true);
        const start = labStartSpec(sc, defaultSpec(table, sc.node, sc.name), table.columns.filter((x) => x.role === "fact").map((x) => x.name));
        expect([start.measure, start.type]).toEqual([fixed.measure, fixed.type]);
        const d = aggregate(table, mainSpec(start, sc, "Base", true), { yearEndMonth: 6 });
        expect(d.series.length).toBeGreaterThan(0);
        // A view kept from the step still opens the chart.
        expect(entryChart(savedViewOf(t.id, t.steps.indexOf(s) + 1, { version: "Base", baseline: null }), t.id, charts)?.id).toBe(sc.id);
      });
    }
    expect(seen).toEqual(expect.arrayContaining(["opexByDivision", "capexByGroup", "pricePath", "averagePrice", "revenueBilled", "chargeCosts"]));
    // Drawn exactly as the Index views drew them.
    const lives = all.asset_lives;
    if (lives) {
      const d = aggregate(lives, { id: "x", title: "x", node: "asset_lives", measure: "Depreciation", x: "FY", series: "Class group", filters: { Version: ["Base"] }, drill: null, type: "stacked" });
      expect(d).toEqual(assetLivesData(lives, "Base", "Depreciation", "Class group"));
    }
    // The ones drawn their own way stay ready-made.
    for (const v of ["movements", "opexBridge", "capexMoved", "waccCalculator", "comcomChecks"] as const) expect(EDITABLE_VIEWS[v]).toBeUndefined();
  });
});

describe("keeping, reverting and adding charts", () => {
  it("keeps a chart as changed, reverts it and adds it to Custom, all in the save file (covers UI-LAB-006, STO-MAIN-001)", async () => {
    const AT = "2026-12-16T00:00:00Z";
    const base = bundledAppState("ridgeway");
    const pax = startOf("pax");
    const c = labChart("pax");
    // Keep changes puts the chart into the model under "<tab>|<chart>"; Revert (null) drops it.
    const changed = { ...pax, type: "line" as const };
    const kept = applyEdit(base, { kind: "keepChart", key: keptKey("traffic", c.id), spec: changed }, AT);
    expect(kept.keptCharts).toEqual({ "traffic|Passengers|Market": changed });
    expect(applyEdit(kept, { kind: "keepChart", key: keptKey("traffic", c.id), spec: null }, AT).keptCharts).toBeUndefined();
    // Add to charts: the chart as changed, under its own name and a fresh id, without the page's version.
    const own = customChart({ ...changed, filters: { ...changed.filters, Version: ["High pax"] }, baseline: "Base" }, c, "7", "  International growth ");
    expect([own.id, own.title, own.type, own.filters.Version, own.baseline]).toEqual(["custom:7", "International growth", "line", undefined, undefined]);
    expect(customChart(pax, c, "8", "").title).toBe("Passengers by Market");
    const added = applyEdit(kept, { kind: "addCustomChart", topic: "traffic", chart: own }, AT);
    expect(() => applyEdit(added, { kind: "addCustomChart", topic: "traffic", chart: own }, AT)).toThrow();
    // Listed under Custom, starting as it was added.
    const listed = customCharts(added.customCharts!.traffic, results);
    expect(listed.map((x) => [x.id, x.name, x.group])).toEqual([["custom:7", "International growth", "Custom"]]);
    const t = results[listed[0]!.node]!;
    expect(labStartSpec(listed[0]!, defaultSpec(t, listed[0]!.node, "x"), []).type).toBe("line");
    const reopened = (await openAppState(await saveAero(added, "password1", "test", 1000), "password1", AT)).state;
    expect([reopened.keptCharts, reopened.customCharts]).toEqual([added.keptCharts, added.customCharts]);
    expect(applyEdit(reopened, { kind: "removeCustomChart", topic: "traffic", id: "custom:7" }, AT).customCharts).toBeUndefined();
    // A view's own name shows in the list, else its chart name.
    expect(viewName({ ...pax, view: " Growth story " })).toBe("Growth story");
    expect(viewName(pax)).toBe(pax.title);
  });
});
