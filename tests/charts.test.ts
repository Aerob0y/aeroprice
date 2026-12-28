/** Chart house rules, units, totals and cumulative views (graphing module). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { inputNodeId } from "../src/calc/nodes/inputs.js";
import { Engine } from "../src/engine/engine.js";
import { aggregate, columnValues, financialYearLabel, runningTotal, toCsv } from "../src/graphing/aggregate.js";
import { ChartSpec as ChartSpecSchema } from "../src/contracts/chart.js";
import { axisScale, moneyBasis, rowUnit, splitUnit, unitWords } from "../src/graphing/units.js";
import { sum, totals } from "../src/graphing/totals.js";
import { moveYearHandle } from "../src/graphing/filters.js";
import { defaultSpec, pct } from "../src/app/components/Explorer.js";
import { datedParameters, parameterRows } from "../src/app/components/ParametersView.js";
import type { ChartData, ChartSpec } from "../src/contracts/chart.js";
import { BAR_GAP, repaint, largestFirst, scaled, chartOption, chartScale, retotal, FIXED_COLOURS, foldOther, OTHER_COLOUR, SERIES_COLOURS, seriesStyles } from "../src/app/components/Chart.js";
import { modelNodes } from "../src/calc/registry.js";
import { chartContext, exportFileName } from "../src/graphing/context.js";
import { fontScale, IMAGE_SIZES, imageOption, pngWithDensity, renderImage, SLIDE_PPI, wrapParts } from "../src/app/components/imageExport.js";
import { crc32 as zlibCrc32 } from "node:zlib";
import { southlakeState } from "./southlake.js";

function results() {
  const state = southlakeState();
  const engine = new Engine(modelNodes(state.datasets));
  engine.run(state);
  return engine;
}
const engine = results();
const capexTable = engine.result(inputNodeId("capex"));

const capex = (over: Partial<ChartSpec> = {}): ChartSpec => ({
  id: "c", title: "Capex", node: inputNodeId("capex"), measure: "Amount", x: "FY", series: "Group",
  filters: { Version: ["Base"] }, drill: null, type: "stacked", ...over,
});

/** The drawn series of a chart option, loosely typed for checks. */
type Drawn = { name: string; data: unknown[]; stack?: string; lineStyle: { type: unknown; width: number }; itemStyle: { color: string } };
const seriesOf = (o: ReturnType<typeof chartOption>) => o.series as unknown as Drawn[];

/** The colour each named series is drawn in. */
function colours(data: ChartData, type: ChartSpec["type"] = "stacked") {
  const styles = seriesStyles(data, type);
  return Object.fromEntries(data.series.map((s, i) => [s.name, styles[i]!.colour]));
}

describe("chart house rules", () => {
  it("fills negative bars in the series' own colour (covers GRA-006)", () => {
    const data: ChartData = { categories: ["FY1", "FY2"], seriesColumn: "Group", series: [{ name: "Terminal", values: ["5", "-3"] }] };
    for (const type of ["bar", "stacked"] as const) {
      const s = chartOption(data, type, "t", undefined, false).series[0]!;
      expect(s.itemStyle.color).toBe(FIXED_COLOURS.Terminal);
      expect(s.data).toEqual([5, -3]);
      expect(s).not.toHaveProperty("invertIfNegative");
    }
  });

  it("keeps each series' colour when a filter removes others, with fixed class-group colours (covers GRA-007)", () => {
    const all = colours(aggregate(capexTable, capex()));
    expect(Object.keys(all)).toEqual(["Airfield", "Commercial", "Corporate", "Landside", "Terminal"]);
    // Untick one Group: the others keep their colours.
    const fewer = colours(aggregate(capexTable, capex({ filters: { Version: ["Base"], Group: ["Airfield", "Landside", "Terminal"] } })));
    for (const [name, c] of Object.entries(fewer)) expect(c).toBe(all[name]);
    for (const g of Object.keys(all)) expect(all[g]).toBe(FIXED_COLOURS[g]);
    // A non-class series keeps its colour too: Opex divisions with one removed.
    const opex = engine.result(inputNodeId("opex"));
    const spec = { ...capex(), node: inputNodeId("opex"), series: "Division" };
    const div = colours(aggregate(opex, spec));
    const less = colours(aggregate(opex, { ...spec, filters: { Version: ["Base"], Division: ["Operations"] } }));
    expect(less.Operations).toBe(div.Operations);
    // "Other" is grey.
    const many: ChartData = { categories: ["FY1"], seriesColumn: "P", series: Array.from({ length: 10 }, (_, i) => ({ name: `P${i}`, values: ["1"] })) };
    const folded = foldOther(many);
    expect(colours(folded)["Other (3)"]).toBe(OTHER_COLOUR);
  });

  it("follows the house style in docs/style.md (covers GRA-020)", () => {
    expect(SERIES_COLOURS).toEqual(["#12243D", "#0E6B6B", "#C8781E", "#6C8EBF", "#7E8C3A", "#9B5C7E", "#5FA19C", "#E4B984"]);
    expect(FIXED_COLOURS).toMatchObject({ Terminal: "#12243D", Airfield: "#0E6B6B", Commercial: "#C8781E" });
    const data: ChartData = { categories: ["FY1", "FY2"], seriesColumn: "Group", series: [{ name: "Terminal", values: ["5", "3"] }, { name: "Airfield", values: ["2", "1"] }] };
    const o = chartOption(data, "bar", "t", undefined, false);
    expect(o.textStyle.fontFamily).toMatch(/^Inter,/);
    expect(o.title.textStyle.fontFamily).toMatch(/^'Inter Tight'/);
    expect(o.yAxis.splitLine).toEqual({ show: true, lineStyle: { color: "#E6E3DD", width: 1 } });
    expect(o.yAxis.axisLine).toEqual({ show: false });
    expect(o.xAxis.splitLine).toEqual({ show: false });
    expect(o.tooltip).toMatchObject({ backgroundColor: "#FFFFFF", borderColor: "#DCD6CB" });
    const bar = o.series[0] as unknown as { itemStyle: { borderRadius: number; borderWidth: number } };
    expect(bar.itemStyle).toMatchObject({ borderRadius: 0, borderWidth: 0 });
    // Fonts are bundled, so the strict CSP (default-src 'self') still holds.
    const css = readFileSync(new URL("../src/app/styles.css", import.meta.url), "utf8");
    expect(css).toMatch(/@font-face \{ font-family: "Inter"; src: url\("\.\/fonts\/inter\.woff2"\)/);
    expect(css).not.toMatch(/https?:\/\//);
  });

  it("draws a baseline dashed and thinner in its series' colour, outside the legend (covers GRA-008)", () => {
    // Board chosen, Base as baseline: Base rows are kept although the version filter leaves them out.
    const data = foldOther(aggregate(capexTable, capex({ filters: { Version: ["Board"] }, baseline: "Base" })));
    expect(data.versions).toMatchObject({ primary: "Board", baseline: "Base" });
    const option = chartOption(data, "line", "Capex", undefined, false);
    const styles = seriesStyles(data, "line");
    const terminal = data.series.findIndex((s) => s.group === "Terminal" && s.version === "Board");
    const terminalBase = data.series.findIndex((s) => s.group === "Terminal" && s.version === "Base");
    expect(styles[terminalBase]!.colour).toBe(styles[terminal]!.colour);
    expect(seriesOf(option)[terminalBase]!.lineStyle.type).not.toBe("solid");
    expect(seriesOf(option)[terminalBase]!.lineStyle.width).toBeLessThan(seriesOf(option)[terminal]!.lineStyle.width);
    const legend = (option.legend as { data: string[] }).data;
    expect(legend).toContain("Terminal (Board)");
    expect(legend).not.toContain("Terminal (Base)");
    expect(option.title.subtext).toContain("Dashed: baseline");
  });
});

describe("units", () => {
  const subtitle = (node: string, over: Partial<ChartSpec> = {}) => {
    const table = engine.result(node);
    const spec = { ...defaultSpec(table, node, node), ...over };
    return chartOption(aggregate(table, spec), spec.type, spec.title, undefined, false).title.subtext;
  };

  it("shows units in words, scaled from the largest value (covers GRA-009)", () => {
    // Every fact of every Southlake result, in its tab's default chart: no raw unit codes.
    for (const node of engine.order) {
      const table = engine.result(node);
      for (const f of table.columns.filter((c) => c.role === "fact")) {
        // A measure in per-row units is charted on one unit at a time (GRA-010), here the first.
        const col = rowUnit(table, f.name).column;
        const spec = defaultSpec(table, node, node);
        const filters = col && !spec.filters[col] ? { ...spec.filters, [col]: [String(table.rows.find((r) => r[col] !== null && r[col] !== undefined)?.[col] ?? "")] } : spec.filters;
        expect(subtitle(node, { measure: f.name, filters }), `${node} ${f.name}`).not.toMatch(/NZD000|\$000|by basis|see Unit|unit of basis/i);
      }
    }
    expect(subtitle(inputNodeId("capex"))).toMatch(/^\$m|^\$k/);
    expect(subtitle("charge_volumes")).toMatch(/^(million |thousand )?passengers$/);
    expect(subtitle(inputNodeId("parameters"))).toBe("%");
    expect(subtitle("prices")).toMatch(/^(\$|cents) per passenger/);
    // Money: $m, then $k, then $. Prices: $ then cents. Rates: % with enough decimals.
    expect(axisScale("NZD000", 12_000, 1).label).toBe("$m");
    expect(axisScale("NZD000", 12_000, 1).factor).toBe(0.001);
    expect(axisScale("NZD000", 12, 1).label).toBe("$k");
    expect(axisScale("$000", 0.5, 0.5)).toMatchObject({ label: "$", factor: 1000 });
    expect(axisScale("$ per passenger", 14.2, 1).label).toBe("$ per passenger");
    expect(axisScale("$ per MCTOW tonne", 0.4, 0.1)).toMatchObject({ label: "cents per MCTOW tonne", factor: 100 });
    expect(axisScale("rate", 0.08, 0.0004)).toMatchObject({ label: "%", factor: 100, decimals: 2 });
    expect(axisScale("share", 0.6, 0.1).decimals).toBe(1);
    // The axis reaches the largest stack, not the largest segment.
    const data: ChartData = { categories: ["FY1"], seriesColumn: "G", unit: "NZD000", series: [{ name: "A", values: ["600"] }, { name: "B", values: ["500"] }] };
    expect(chartScale(data, "stacked", data.unit).label).toBe("$m");
    expect(chartScale(data, "bar", data.unit).label).toBe("$k");
  });

  it("takes each row's unit from the column it points at, and never stacks different units (covers GRA-010)", () => {
    const volumes = engine.result("charge_volumes");
    const spec = defaultSpec(volumes, "charge_volumes", "Charge volumes");
    expect(aggregate(volumes, { ...spec, filters: { ...spec.filters, Basis: ["Movements"] } }).unit).toBe("movements");
    expect(aggregate(volumes, { ...spec, filters: { ...spec.filters, Basis: ["MCTOW"] } }).unit).toBe("MCTOW tonnes");
    const mixed = { ...spec, filters: { Version: ["Base"] } };
    expect(() => aggregate(volumes, mixed)).toThrow(/different units .*cannot be added or stacked.*Pick one Basis/);
    expect(() => aggregate(volumes, { ...mixed, type: "line" })).toThrow(/different units/);
    // Split by Basis, side by side: allowed, each basis its own series.
    const split = aggregate(volumes, { ...mixed, series: "Basis", type: "bar" });
    expect(split.series.map((s) => s.name)).toEqual(["MCTOW", "Movements", "Passengers"]);
    expect(split.unit).toBe("MCTOW tonnes / movements / passengers");
    // Prices per unit of basis: the basis in words.
    const prices = engine.result("prices");
    const p = defaultSpec(prices, "prices", "Prices");
    expect(aggregate(prices, { ...p, filters: { ...p.filters, Basis: ["MCTOW"] } }).unit).toBe("$ per MCTOW tonne");
  });

  it("names the unit in the numbers table and CSV (covers GRA-011)", () => {
    const data = aggregate(capexTable, capex());
    expect(unitWords(data.unit)).toBe("NZD thousands");
    expect(toCsv(data, "FY").split("\n")[0]).toMatch(/^FY \(values in NZD thousands\),Airfield/);
    expect(unitWords("rate")).toContain("%");
  });
});

describe("totals", () => {
  it("labels each stack with its exact total and adds Total rows and columns (covers GRA-012)", () => {
    const data = aggregate(capexTable, capex());
    const option = chartOption(data, "stacked", "Capex", undefined, false);
    const label = option.series.find((s) => s.name === "Total")! as unknown as { data: number[]; stack: string; label: { formatter: (p: { dataIndex: number }) => string; color: string } };
    const fy = data.categories.indexOf("FY2028");
    const segments = data.series.map((s) => Number(s.values[fy] ?? 0));
    const scale = chartScale(data, "stacked", data.unit);
    expect(label.label.formatter({ dataIndex: fy })).toBe((segments.reduce((a, b) => a + b, 0) * scale.factor).toLocaleString("en-NZ", { maximumFractionDigits: scale.decimals }));
    expect(label.data.every((v) => v === 0)).toBe(true);
    expect(label.stack).toBe(option.series[0]!.stack);
    expect((option.legend as { data: string[] }).data).not.toContain("Total");
    expect(chartOption(data, "line", "Capex", undefined, false).series.some((s) => s.name === "Total")).toBe(false);
    // Exact totals: per series across FYs, per FY across series, kept apart for each version.
    const t = totals(data);
    expect(t.byCategory).toHaveLength(1);
    expect(t.byCategory[0]!.values[fy]).toBe(sum(data.series.map((s) => s.values[fy])));
    expect(t.bySeries[0]).toBe(sum(data.series[0]!.values));
    expect(sum([null, undefined])).toBeNull();
    const two = aggregate(capexTable, capex({ filters: { Version: ["Base", "Board"] } }));
    expect(totals(two).byCategory.map((x) => x.version)).toEqual(["Base", "Board"]);
    expect(chartOption(two, "stacked", "Capex", undefined, false).series.filter((s) => s.name.startsWith("Total"))).toHaveLength(2);
    // CSV: a last Total row with each series' total.
    const csv = toCsv(data, "FY").trim().split("\n");
    expect(csv.at(-1)).toBe(["Total", ...t.bySeries.map((v) => v ?? "")].join(","));
  });
});

describe("cumulative", () => {
  it("gives running totals whose last value is each series' total (covers GRA-013)", () => {
    const byProject = capex({ series: "Project" });
    const plain = aggregate(capexTable, byProject);
    const cum = aggregate(capexTable, { ...byProject, cumulative: true });
    expect(cum.cumulative).toBe(true);
    expect(plain.cumulative).toBeUndefined();
    const t = totals(plain);
    cum.series.forEach((s, i) => {
      expect(s.name).toBe(plain.series[i]!.name);
      // The last value is the total of the row with cumulative off.
      expect(s.values.at(-1)).toBe(t.bySeries[i]);
    });
    expect(totals(cum).bySeries).toEqual(t.bySeries);
    expect(runningTotal([null, "1.1", null, "2.2"])).toEqual([null, "1.1", "1.1", "3.3"]);
    expect(chartOption(cum, "stacked", "Capex", undefined, false).title.subtext).toContain("cumulative");
    expect(chartOption(plain, "stacked", "Capex", undefined, false).title.subtext).not.toContain("cumulative");
    // Saved with the chart, and older charts without it read as off.
    expect(ChartSpecSchema.parse({ ...byProject, cumulative: true }).cumulative).toBe(true);
    const { cumulative: _c, ...old } = ChartSpecSchema.parse(byProject);
    expect(aggregate(capexTable, old).cumulative).toBeUndefined();
  });
});

describe("date columns by financial year", () => {
  it("groups a date column used across, as the split or as a filter by financial year (covers GRA-014)", () => {
    const yem = { yearEndMonth: 6 };
    expect(financialYearLabel("2027-06-30", 6)).toBe("FY2027");
    expect(financialYearLabel("2027-07-01", 6)).toBe("FY2028");
    expect(financialYearLabel("2027-12-31", 12)).toBe("FY2027");
    // Capex across commissioning date, split by project: FY labels, not ISO dates.
    const spec = capex({ x: "Commissioning date", series: "Project" });
    const data = aggregate(capexTable, spec, yem);
    expect(data.categories.length).toBeGreaterThan(1);
    for (const c of data.categories) expect(c).toMatch(/^FY\d{4}$/);
    // Same total as the plain FY view: grouping never loses or adds money.
    const sumAll = (d: ChartData) => sum(d.series.flatMap((s) => s.values));
    expect(sumAll(data)).toBe(sumAll(aggregate(capexTable, capex(), yem)));
    // With cumulative on, the last running total per project equals its total.
    const cum = aggregate(capexTable, { ...spec, cumulative: true }, yem);
    expect(totals(cum).bySeries).toEqual(totals(data).bySeries);
    // As the split.
    const split = aggregate(capexTable, capex({ series: "Commissioning date" }), yem);
    for (const s of split.series) expect(s.name).toMatch(/^FY\d{4}$/);
    // Assets filter chips show financial years, and a filter on one keeps only that year's assets.
    const assets = engine.result(inputNodeId("assets"));
    const fys = columnValues(assets, "Commissioning date", yem);
    expect(fys.length).toBeGreaterThan(1);
    for (const v of fys) expect(v).toMatch(/^FY\d{4}$/);
    const one = aggregate(assets, { ...capex(), node: inputNodeId("assets"), measure: "Cost", x: "Asset class", series: null, filters: { "Commissioning date": [fys[0]!] } }, yem);
    const expected = assets.rows.filter((r) => financialYearLabel(String(r["Commissioning date"]), 6) === fys[0]).reduce((t, r) => t + Number(r.Cost), 0);
    expect(Number(sum(one.series[0]!.values))).toBe(expected);
    // Without a year-end month the exact dates stay.
    expect(columnValues(assets, "Commissioning date")[0]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("chart context and image download", () => {
  const drilled = capex({ series: null, drill: { hierarchy: "Capital plan", path: ["Aero Development Plan"] }, filters: { Version: ["Base"], Pool: ["Airfield"] } });
  const values = (col: string) => columnValues(capexTable, col);

  it("names unit, versions, drill path and filters in the subtitle and file names (covers GRA-015)", () => {
    const data = aggregate(capexTable, drilled);
    const context = chartContext(drilled, data, values);
    expect(context).toEqual(["Base", "Aero Development Plan by Group", "Pool: Airfield"]);
    const subtitle = chartOption(data, "stacked", "Capex", undefined, false, context).title.subtext;
    expect(subtitle).toMatch(/^\$(m|k), nominal · Base · Aero Development Plan by Group · Pool: Airfield$/);
    // Several versions are listed; a filter that keeps every value is not.
    const two = capex({ filters: { Version: ["Base", "Board"], Pool: values("Pool") } });
    expect(chartContext(two, aggregate(capexTable, two), values)).toEqual(["Base, Board", "by Group"]);
    // Many values are counted, not listed.
    const many = capex({ filters: { Version: ["Base"], Pool: values("Pool").slice(0, 4) } });
    expect(chartContext(many, aggregate(capexTable, many), values).at(-1)).toBe(`Pool: 4 of ${values("Pool").length} chosen`);
    expect(exportFileName("Capex", context, "2026-12-10", "png")).toBe("capex-base-aero-development-plan-by-group-pool-airfield-2026-12-10.png");
    // No unlabelled save icon in the chart toolbar: images come from the Download image form.
    expect(chartOption(data, "stacked", "Capex", undefined, false).toolbox.feature).not.toHaveProperty("saveAsImage");
  });

  it("draws the image from a hidden copy at the chosen size, on white, with title, subtitle, zoom and source (covers GRA-016)", () => {
    const data = aggregate(capexTable, drilled);
    const base = chartOption(foldOther(data), "stacked", "Capex", undefined, false, chartContext(drilled, data, values));
    const source = "Source: aeroprice, Southlake Regional, engine 0.3.0, 2026-12-10";
    const zoom = { start: 20, end: 80, from: "FY2028", to: "FY2031" };
    const svg = renderImage(base, { width: 800, height: 600, clean: true, source, zoom }, "svg", 2, true);
    expect(svg).toContain('width="800"');
    expect(svg).toContain('height="600"');
    for (const text of ["Capex", "Aero Development Plan by Group", "Pool: Airfield", "FY2028 to FY2031", source]) expect(svg).toContain(text.replace(/&/g, "&amp;"));
    const opt = imageOption(base, { width: 800, height: 600, clean: true, source, zoom });
    expect(opt.backgroundColor).toBe("#FFFFFF");
    expect(opt.toolbox.show).toBe(false);
    expect(opt.dataZoom).toHaveLength(1);
    expect(opt.dataZoom[0]).toMatchObject({ type: "inside", start: 20, end: 80 });
    expect(imageOption(base, { width: 800, height: 600, clean: false, source, zoom: null }).dataZoom).toHaveLength(2);
    // Fonts scale with the size, and stay readable when small.
    expect(fontScale(800, 600)).toBeGreaterThanOrEqual(0.9);
    expect(fontScale(1600, 900)).toBeGreaterThan(fontScale(1200, 750));
    expect(imageOption(base, { width: 1600, height: 900, clean: true, source, zoom: null }).title.textStyle.fontSize).toBeGreaterThan(opt.title.textStyle.fontSize);
    // A long subtitle wraps at its separators rather than running off the edge.
    const lines = wrapParts("$m · Base, Board · Aero Development Plan by Group · Pool: Airfield, Terminal Services", 40);
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(l.length).toBeLessThanOrEqual(40);
    // The chart on the page is untouched.
    expect(base.toolbox).toBeDefined();
    expect(base.dataZoom).toHaveLength(1);
  });

  it("offers PowerPoint chart-box sizes drawn at 96 px per inch, leaving the title to the slide, and PNGs that paste at that size (covers GRA-021)", () => {
    // The four slide boxes, in inches, at 96 px per inch.
    const slides = IMAGE_SIZES.filter((s) => s.inches);
    expect(slides.map((s) => [s.inches!.width, s.inches!.height])).toEqual([[12.5, 5.2], [8.3, 5.2], [6.1, 3.45], [4, 2.75]]);
    for (const s of slides) {
      expect(s.width).toBe(Math.round(s.inches!.width * SLIDE_PPI));
      expect(s.height).toBe(Math.round(s.inches!.height * SLIDE_PPI));
    }
    expect(IMAGE_SIZES.indexOf(slides[0]!)).toBe(0);
    // Without titles the image has no title or subtitle and the plot starts higher; text is its on-screen size.
    const data = aggregate(capexTable, drilled);
    const base = chartOption(foldOther(data), "stacked", "Capex", undefined, false, chartContext(drilled, data, values));
    const source = "Source: aeroprice, Southlake Regional, engine 0.3.0, 2026-12-11";
    const half = slides[2]!;
    const withTitles = imageOption(base, { width: half.width, height: half.height, clean: true, source, zoom: null, scale: 1 });
    const bare = imageOption(base, { width: half.width, height: half.height, clean: true, source, zoom: null, scale: 1, titles: false });
    expect(withTitles.title.show).toBe(true);
    expect(bare.title.show).toBe(false);
    expect(bare.grid.top).toBeLessThan(withTitles.grid.top);
    expect(bare.xAxis.axisLabel.fontSize).toBe(12);
    const svg = renderImage(base, { width: half.width, height: half.height, clean: true, source, zoom: null, scale: 1, titles: false }, "svg", 2, true);
    expect(svg).toContain(`width="${half.width}"`);
    expect(svg).not.toContain("Aero Development Plan by Group");
    expect(svg).toContain(source);
    // A PNG gets a pHYs chunk after IHDR (replacing any), with a valid CRC, so it inserts at width / ppi inches.
    const chunk = (type: string, data: number[]) => {
      const body = Uint8Array.from([...type].map((c) => c.charCodeAt(0)).concat(data));
      const out = new Uint8Array(12 + data.length);
      const v = new DataView(out.buffer);
      v.setUint32(0, data.length);
      out.set(body, 4);
      v.setUint32(8 + data.length, zlibCrc32(body));
      return [...out];
    };
    const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, ...chunk("IHDR", [0, 0, 0, 2, 0, 0, 0, 1, 8, 2, 0, 0, 0]), ...chunk("pHYs", [0, 0, 11, 19, 0, 0, 11, 19, 1]), ...chunk("IEND", [])]);
    const out = pngWithDensity(png, SLIDE_PPI * 2);
    const view = new DataView(out.buffer);
    const types: string[] = [];
    for (let at = 8; at < out.length; at += 12 + view.getUint32(at)) types.push(String.fromCharCode(...out.subarray(at + 4, at + 8)));
    expect(types).toEqual(["IHDR", "pHYs", "IEND"]);
    const phys = 8 + 25;
    expect(view.getUint32(phys + 8)).toBe(Math.round(192 / 0.0254));
    expect(view.getUint32(phys + 8 + 9)).toBe(zlibCrc32(out.subarray(phys + 4, phys + 8 + 9)));
    expect(() => pngWithDensity(Uint8Array.from([1, 2, 3]), 96)).toThrow("Not a PNG");
  });
});

describe("rates and shares", () => {
  it("never stacks or adds rates and shares by default, shows them as %, and keeps All years off the year axis (covers GRA-017)", () => {
    // No default chart of a rate or share stacks.
    for (const node of [inputNodeId("parameters"), inputNodeId("allocators")]) {
      const spec = defaultSpec(engine.result(node), node, "t");
      expect(["stacked", "area"]).not.toContain(spec.type);
    }
    // Allocators: one pool, by destination, one bar per year: no two rows in one bar.
    const alloc = engine.result(inputNodeId("allocators"));
    const aSpec = defaultSpec(alloc, inputNodeId("allocators"), "Allocators");
    expect(aSpec).toMatchObject({ x: "To", series: "FY", type: "bar" });
    expect(aSpec.filters.From).toHaveLength(1);
    const kept = alloc.rows.filter((r) => Object.entries(aSpec.filters).every(([c, keep]) => keep.includes(String(r[c]))));
    const cells = kept.map((r) => `${r.To}|${r.FY}`);
    expect(new Set(cells).size).toBe(cells.length);
    // Parameters: "All years" is kept off the FY axis and given on its own; no Total for rates.
    const params = engine.result(inputNodeId("parameters"));
    const pSpec = defaultSpec(params, inputNodeId("parameters"), "Parameters");
    expect(pSpec.type).toBe("line");
    const data = aggregate(params, pSpec);
    expect(data.categories).not.toContain("All years");
    const wacc = data.series.findIndex((s) => s.name === "WACC");
    expect(data.allYears?.[wacc]).toBe("0.0742");
    const csv = toCsv(data, "FY").trim().split("\n");
    expect(csv[1]!.startsWith("All years,")).toBe(true);
    expect(csv.some((l) => l.startsWith("Total"))).toBe(false);
    // Only years: nothing moves.
    expect(aggregate(capexTable, capex()).allYears).toBeUndefined();
    // Shown as %, e.g. 28.0%.
    expect(pct("0.28")).toBe("28.0%");
    expect(pct("0.0742")).toBe("7.42%");
    expect(scaled(0.28, axisScale("rate", 0.28, 0.28))).toBe("28.0%");
    // Each parameter in its own unit: one row per parameter and set of versions with the same values.
    const { rows } = parameterRows(params);
    expect(rows.filter((r) => r.parameter === "WACC").map((r) => r.values.get("All years"))).toEqual(["0.0742", "0.0715"]);
    expect(rows.find((r) => r.parameter === "Tax rate")).toMatchObject({ unit: "rate", label: "All versions" });
    expect(datedParameters(params)).toEqual(["CPI"]);
  });
});

describe("no zoom slider, one year slider (covers GRA-022)", () => {
  it("the page chart zooms by wheel or drag only, with no slider", () => {
    const data = aggregate(capexTable, capex());
    const base = chartOption(foldOther(data), "stacked", "Capex", undefined, false, []);
    expect(base.dataZoom).toEqual([{ type: "inside" }]);
    // No Zoom, Undo zoom or Reset buttons; a double-click resets the zoom.
    expect(base.toolbox.feature).toEqual({});
    expect(readFileSync("src/app/components/Chart.tsx", "utf8")).toContain('getZr().on("dblclick"');
  });
  it("one slider with two handles: a handle stops at the other", () => {
    const ys = ["FY2026", "FY2027", "FY2028", "FY2029", "FY2030"];
    expect(moveYearHandle(ys, "FY2026", "FY2030", "first", 2)).toEqual({ from: "FY2028", to: "FY2030" });
    expect(moveYearHandle(ys, "FY2028", "FY2029", "first", 4)).toEqual({ from: "FY2029", to: "FY2029" });
    expect(moveYearHandle(ys, "FY2028", "FY2030", "last", 0)).toEqual({ from: "FY2028", to: "FY2028" });
    expect(moveYearHandle(ys, "FY2026", "FY2028", "last", 9)).toEqual({ from: "FY2026", to: "FY2030" });
  });
});

describe("chart polish", () => {
  const blocks: ChartData = {
    categories: ["FY1", "FY2"],
    seriesColumn: "Block",
    unit: "NZD000",
    series: [
      { name: "Opex", values: ["500000", "600000"] },
      { name: "Other revenue", values: ["-20000", "-30000"] },
      { name: "Revenue requirement", values: ["480000", "570000"] },
      { name: "Freight", values: [null, "0"] },
    ],
  };

  it("states nominal or real and scales a view's unit written with words (covers GRA-023)", () => {
    expect(splitUnit("$000 · priced end points · revaluation below zero")).toEqual({ unit: "$000", words: "", rest: ["priced end points", "revaluation below zero"] });
    expect(splitUnit("$000 by year of spend · Base")).toEqual({ unit: "$000", words: "by year of spend", rest: ["Base"] });
    expect(splitUnit("$000 in FY2027 dollars").unit).toBe("FY2027 dollars $000");
    expect(moneyBasis("$000")).toBe("nominal");
    expect(moneyBasis("$ per passenger")).toBe("nominal");
    expect(moneyBasis("first-year $000")).toBe("real");
    expect(moneyBasis("FY2027 dollars $000")).toBe("real");
    expect(moneyBasis("passengers")).toBe("");
    expect(moneyBasis("rate")).toBe("");
    const o = chartOption(blocks, "stacked", "Required revenue", "$000 · priced end points", false);
    expect(o.title.subtext).toMatch(/^\$m, nominal · priced end points/);
    expect(o.yAxis.axisLabel.formatter(1_000_000)).toBe("1,000");
    expect(chartOption(blocks, "stacked", "t", "$000 in FY2027 dollars", false).title.subtext).toMatch(/^FY2027 dollars \$m, real/);
    expect(chartOption({ ...blocks, unit: "passengers" }, "stacked", "t", undefined, false).title.subtext).not.toMatch(/nominal|real/);
  });

  it("leaves series with no values out of the legend (covers GRA-024)", () => {
    const legend = chartOption(blocks, "stacked", "t", undefined, false).legend as { data: string[] };
    expect(legend.data).toEqual(["Opex", "Other revenue", "Revenue requirement"]);
    // A line at zero all along (e.g. a cost of debt of 0) is not drawn, so it never shows unlabelled.
    const rates: ChartData = { categories: ["FY2027", "FY2028"], seriesColumn: "Parameter", unit: "rate", series: [{ name: "WACC", values: ["0.074", "0.074"] }, { name: "Cost of debt", values: ["0", "0"] }] };
    const lines = chartOption(rates, "line", "t", undefined, false);
    expect((lines.legend as { data: string[] }).data).toEqual(["WACC"]);
    expect(lines.series.find((x) => x.name === "Cost of debt")!.data).toEqual([null, null]);
    expect(lines.series.find((x) => x.name === "WACC")!.data).toEqual([0.074, 0.074]);
  });

  it("totals only the bars still drawn, above the positive part, and none for shares (covers GRA-012)", () => {
    const base = chartOption(blocks, "stacked", "t", undefined, false);
    // A view redraws the requirement as a line over the bars.
    const lined = { ...base, series: base.series.map((s) => (s.name === "Revenue requirement" ? { ...s, type: "line", stack: undefined } : s)) } as typeof base;
    const total = retotal(lined, blocks, "stacked", undefined).series.find((s) => s.name === "Total") as unknown as { stackStrategy: string; labelLayout: unknown; label: { formatter: (p: { dataIndex: number }) => string } };
    expect(total.label.formatter({ dataIndex: 0 })).toBe(scaled(480000, chartScale(blocks, "stacked", "NZD000")));
    expect(total.stackStrategy).toBe("positive");
    expect(total.labelLayout).toEqual({ hideOverlap: true });
    const shares: ChartData = { categories: ["Pool"], seriesColumn: "End", unit: "share", series: [{ name: "A", values: ["0.4"] }, { name: "B", values: ["0.6"] }] };
    expect(chartOption(shares, "stacked", "t", undefined, false).series.some((s) => s.name === "Total")).toBe(false);
  });

  it("scales counts to millions to two decimals or thousands to one (covers GRA-009)", () => {
    const pax: ChartData = { categories: ["FY2027", "FY2028"], seriesColumn: "Market", unit: "passengers", series: [{ name: "Domestic", values: ["1800000", "1900000"] }, { name: "International", values: ["500000", "545678"] }] };
    const scale = chartScale(pax, "stacked", "passengers");
    expect(scale).toMatchObject({ label: "million passengers", factor: 1e-6, decimals: 2 });
    const total = chartOption(pax, "stacked", "t", undefined, false).series.find((s) => s.name === "Total") as unknown as { label: { formatter: (p: { dataIndex: number }) => string } };
    expect(total.label.formatter({ dataIndex: 0 })).toBe("2.30");
    expect(total.label.formatter({ dataIndex: 1 })).toBe("2.45");
    expect(chartOption(pax, "stacked", "t", undefined, false).title.subtext).toMatch(/^million passengers/);
    expect(axisScale("movements", 45_000, 1)).toMatchObject({ label: "thousand movements", factor: 1e-3, decimals: 1 });
    expect(axisScale("movements", 4_500, 1)).toMatchObject({ label: "movements", factor: 1 });
    expect(axisScale("passengers per movement", 2e6, 1).label).toBe("passengers per movement");
  });

  it("stacks bars largest to smallest, Other last, versions kept together (covers GRA-025)", () => {
    const data: ChartData = {
      categories: ["FY2027", "FY2028"], seriesColumn: "Group", versions: { primary: "Base", list: ["Base", "Low"] },
      series: [
        { name: "Small (Base)", group: "Small", version: "Base", values: ["1", "1"] },
        { name: "Small (Low)", group: "Small", version: "Low", values: ["90", "90"] },
        { name: "Big (Base)", group: "Big", version: "Base", values: ["10", "12"] },
        { name: "Other (3) (Base)", group: "Other (3)", version: "Base", values: ["50", "50"] },
        { name: "Mid (Base)", group: "Mid", version: "Base", values: ["5", "5"] },
      ],
    };
    expect(largestFirst(data, "stacked").series.map((s) => s.name)).toEqual(["Big (Base)", "Mid (Base)", "Small (Base)", "Small (Low)", "Other (3) (Base)"]);
    expect(largestFirst(data, "line")).toBe(data);
  });

  it("leaves a 20% gap between bars (covers GRA-026)", () => {
    expect(BAR_GAP).toBe("20%");
    const bar = chartOption(blocks, "stacked", "t", undefined, false).series[0] as unknown as Record<string, unknown>;
    expect(bar.barCategoryGap).toBe("20%");
    expect(bar.barGap).toBe("20%");
    expect(bar).not.toHaveProperty("barMaxWidth");
  });
});

describe("a chart the browser has blanked", () => {
  it("draws every layer again, changed or not (covers GRA-REDRAW-001)", () => {
    const asked: unknown[] = [];
    repaint({ getZr: () => ({ painter: { refresh: (o: unknown) => asked.push(o) } }) } as unknown as Parameters<typeof repaint>[0]);
    expect(asked).toEqual([{ paintAll: true }]);
    const source = readFileSync("src/app/components/Chart.tsx", "utf8");
    expect(source).toContain('addEventListener("contextrestored", redraw, true)');
    expect(source).toContain('addEventListener("visibilitychange", redraw)');
  });
});
