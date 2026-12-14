/**
 * The trial Traffic page (docs/modules/ui/spec.md UI-LAB-001 to 004), on Southlake Regional.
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
import { compareGap, compareSpec, extent, labChart, labStartSpec, LAB_CHARTS, mainSpec, openLabKeyChart, panelTitles, keyTitle, roundUp, sameColours, sharedAxis, storyMove, labKeyChart, labStory } from "../src/app/trafficLab.js";
import { southlakeState } from "./southlake.js";

const state = southlakeState();
const engine = new Engine(modelNodes(state.datasets));
engine.run(state);
const results: Record<string, Table> = {};
for (const id of ["input:traffic", "charge_volumes"]) results[id] = engine.result(id);
const traffic = results["input:traffic"]!;
const ym = 6;

const startOf = (id: string) => {
  const c = labChart(id);
  const t = results[c.node]!;
  return labStartSpec(c, defaultSpec(t, c.node, c.name), t.columns.filter((x) => x.role === "fact").map((x) => x.name));
};
const pick = { version: "High pax", baseline: "Base" };

describe("trial Traffic page", () => {
  it("lists its charts in order, each starting on its own measure and split with no version (covers UI-LAB-001)", () => {
    expect(LAB_CHARTS.map((c) => c.name)).toEqual(["Passengers by market", "Passengers by airline", "Movements by market", "Movements by aircraft type", "Landed weight", "Charge volumes", "All forecasts"]);
    const pax = startOf("pax");
    expect([pax.measure, pax.series, pax.type, pax.filters.Version, pax.baseline]).toEqual(["Passengers", "Market", "stacked", undefined, undefined]);
    const aircraft = startOf("aircraft");
    expect([aircraft.measure, aircraft.series]).toEqual(["Movements", "Aircraft"]);
    const volumes = startOf("volumes");
    expect(volumes.node).toBe("charge_volumes");
    expect(volumes.filters.Basis).toEqual(["Passengers"]);
    expect(volumes.filters.Version).toBeUndefined();
    // The page sits beside the Traffic story in the Inputs drop-down (UI-NAV-001), and the story stays.
    const app = readFileSync("src/app/App.tsx", "utf8");
    expect(app).toContain('id === "traffic" ? [{ key: "lab:traffic", label: "Traffic (trial)"');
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
    const css = readFileSync("src/app/components/trafficLab.css", "utf8");
    expect(css).toContain("main.lab-main { max-width: none;");
    expect(css).toContain(".lab.left-open.right-closed { grid-template-columns: 280px minmax(0, 1fr) 40px; }");
    expect(css).toContain(".lab.left-open.right-open { grid-template-columns: 280px minmax(0, 1fr) minmax(0, 1fr); }");
    expect(css).toContain(".lab.left-closed.right-open { grid-template-columns: 40px minmax(0, 1fr) minmax(0, 1fr); }");
    expect(css).toMatch(/@media \(max-width: 899px\)[\s\S]*grid-template-columns: minmax\(0, 1fr\)/);
    const page = readFileSync("src/app/components/TrafficLab.tsx", "utf8");
    expect(page).toContain("useState(true)"); // left open at first
    expect(page).toMatch(/\[rightOpen, setRightOpen\] = useState\(false\)/);
    const order = ["<summary>Versions</summary>", "<summary>Charts</summary>", "<summary>Key charts</summary>", "<summary>Change this chart</summary>", "<summary>Options</summary>", "<summary>Numbers</summary>", "<summary>Downloads</summary>"].map((h) => page.indexOf(h));
    expect(order.every((i, k) => i > 0 && (k === 0 || i > order[k - 1]!))).toBe(true);
    // Every section folds; only Versions and Charts start open.
    const sections = [...page.matchAll(/<details className="lab-section"( open)?>\s*<summary>([^<]+)<\/summary>/g)].map((m) => [m[2], !!m[1]]);
    expect(sections).toEqual([["Versions", true], ["Charts", true], ["Key charts", true], ["Change this chart", false], ["Options", false], ["Numbers", false], ["Downloads", false]]);
    // The comparison is chosen with None, Forecast or Difference; no separate show or hide link.
    expect(page).toMatch(/>None<\/button>[\s\S]*>Forecast<\/button>[\s\S]*>Difference<\/button>/);
    expect(page).not.toContain("Hide the comparison");
    expect(css).toMatch(/\.lab-section:nth-of-type\(1\) \{ --lab-bg:/);
  });

  it("keeps views as a storyline on Key charts and opens them as they were (covers UI-LAB-005)", () => {
    const pax = { ...startOf("pax"), type: "line" as const, filters: { ...startOf("pax").filters, Airline: ["Airline A"] } };
    const plain = labKeyChart(pax, labChart("pax"), pick, "none", true, "1");
    expect([plain.title, plain.filters.Version, plain.baseline, plain.compare]).toEqual(["Passengers by market: High pax", ["High pax"], undefined, undefined]);
    const forecast = labKeyChart(pax, labChart("pax"), pick, "forecast", true, "2");
    expect([forecast.title, forecast.baseline]).toEqual(["Passengers by market: High pax and Base", "Base"]);
    const diff = labKeyChart({ ...startOf("aircraft"), filters: pax.filters }, labChart("aircraft"), pick, "difference", true, "3");
    expect([diff.title, diff.compare]).toEqual(["Movements by aircraft type: High pax less Base", { baseline: "Base", mode: "difference" }]);
    // No compared-with version: kept without a comparison.
    expect(labKeyChart(pax, labChart("pax"), { version: "Base", baseline: null }, "forecast", true, "4").id).toContain(":none:");
    // The Key charts tab draws the difference as the page did.
    const d = aggregate(traffic, diff, { yearEndMonth: ym });
    expect(d.difference).toEqual({ version: "High pax", baseline: "Base" });

    // Opening one puts back the chart, settings, versions and comparison.
    const back = openLabKeyChart(forecast, { version: "Base", baseline: null });
    expect([back.chartId, back.compare, back.pick]).toEqual(["pax", "forecast", { version: "High pax", baseline: "Base" }]);
    expect([back.spec.type, back.spec.filters.Airline, back.spec.filters.Version, back.spec.baseline]).toEqual(["line", ["Airline A"], undefined, undefined]);
    const backDiff = openLabKeyChart(diff, { version: "Base", baseline: null });
    expect([backDiff.chartId, backDiff.compare, backDiff.pick]).toEqual(["aircraft", "difference", { version: "High pax", baseline: "Base" }]);
    // A view kept without a comparison leaves the compared-with choice as it is, folded away.
    expect(openLabKeyChart(plain, { version: "Base", baseline: "Last" }).pick).toEqual({ version: "High pax", baseline: "Last" });
    expect(openLabKeyChart(plain, { version: "Base", baseline: "Last" }).compare).toBe("none");

    // Only the page's own Key charts, in Key charts order; moving past a neighbour skips other entries.
    const other = { ...startOf("pax"), id: "input:opex:1" };
    const list: KeyChart[] = [plain, other, forecast, { kind: "section" as const, id: "s1", title: "Section", layout: "1x1" as const }, diff];
    expect(labStory(list).map((c) => c.id)).toEqual([plain.id, forecast.id, diff.id]);
    expect(storyMove(list, forecast.id, -1)).toBe(0);
    expect(storyMove(list, forecast.id, 1)).toBe(4);
    expect(storyMove(list, plain.id, -1)).toBeNull();
    expect(storyMove(list, diff.id, 1)).toBeNull();

    // Read-only readers see the list without the buttons that change it.
    const page = readFileSync("src/app/components/TrafficLab.tsx", "utf8");
    expect(page).toMatch(/props\.keyCharts\.editable && \(\s*<span className="lab-story-tools">/);
    expect(page).toMatch(/props\.keyCharts\.editable && \(\s*<form className="lab-story-form"/);
    expect(readFileSync("src/app/App.tsx", "utf8")).toContain("editable: !readOnly && !presenting");
  });

  it("takes the reader's own title and subtitle, and a name for a kept view (covers UI-LAB-006, GRA-SUB-001, UI-LAB-005)", () => {
    const pax = startOf("pax");
    const c = labChart("pax");
    // No title of their own: the chart's name with its versions.
    expect(panelTitles(pax, c, pick, "forecast", true)).toEqual({ main: "Passengers by market: High pax", other: "Passengers by market: Base" });
    expect(panelTitles(pax, c, pick, "difference", true).other).toBe("Passengers by market: High pax less Base");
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
    const back = openLabKeyChart(named, { version: "Base", baseline: null });
    expect([back.spec.title, back.spec.subtitle]).toEqual(["International leads", "Mid-case"]);
    expect(openLabKeyChart(made, { version: "Base", baseline: null }).spec.title).toBe("Passengers by market");

    const page = readFileSync("src/app/components/TrafficLab.tsx", "utf8");
    const change = page.slice(page.indexOf("<summary>Change this chart</summary>"));
    expect(change.indexOf("<span>Title</span>")).toBeGreaterThan(0);
    expect(change.indexOf("<span>Subtitle</span>")).toBeGreaterThan(change.indexOf("<span>Title</span>"));
    expect(change.indexOf("<span>Subtitle</span>")).toBeLessThan(change.indexOf("<span>Show</span>"));
    expect(page).toMatch(/<span>Name<\/span>[\s\S]*\+ Add this view/);
    const css = readFileSync("src/app/components/trafficLab.css", "utf8");
    expect(css).toContain(".lab-left { position: sticky; top: 0; height: calc(100vh - 49px - 28px);");
    expect(css).toContain("main.lab-main { max-width: none; margin: 0; padding: 0; }");
  });
});
