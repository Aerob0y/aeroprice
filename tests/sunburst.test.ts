/** Opex breakdown: a pricing period's opex as rings (GRA-SUN-001 to 005, UI-SUN-001, 002), on Ridgeway and small tables. */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { applyPricings } from "../src/calc/pricings.js";
import { applyProjects, withProjectTables } from "../src/calc/projects.js";
import DecimalBase from "decimal.js";
import { modelNodes } from "../src/calc/registry.js";
import { withVersionPeriods } from "../src/calc/versions.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { mainCharts, pageCharts } from "../src/app/chartPage.js";
import { OpexSunburst } from "../src/app/components/OpexSunburst.js";
import { arcLabel, nodeAt, spreadLabels, sunArcs, sunCredits, sunData, sunLayout, sunTree, type SunNode } from "../src/graphing/sunburst.js";
import { pricedEndPoints, pricingPeriodYears } from "../src/graphing/views.js";
import { airportState } from "./airports.js";

// Wide enough that a sum of the engine's 34-digit amounts is never rounded.
const Decimal = DecimalBase.clone({ precision: 80 });
const model = withVersionPeriods(withProjectTables(applyProjects(applyPricings(airportState("ridgeway")))));
const engine = new Engine(modelNodes(model.datasets));
engine.run(model);
const results: Record<string, Table> = Object.fromEntries(engine.order.filter((id) => engine.has(id)).map((id) => [id, engine.result(id)]));
const version = "Major redevelopment";
const period = pricingPeriodYears(results.average_price, version)[1]!;
const total = (node: string, keep: (r: Table["rows"][number]) => boolean) =>
  results[node]!.rows.filter((r) => r.Version === version && period.fys.includes(String(r.FY)) && keep(r)).reduce((a, r) => a.plus(String(r.Amount ?? 0)), new Decimal(0)).toString();
const draw = (options: Record<string, string>) => renderToStaticMarkup(createElement(OpexSunburst, { results, pick: { version, baseline: null }, options, onOptions: () => {} }));

const small = (rows: [string | null, string | null, string | null, number][]): Table => ({
  name: "opex",
  columns: [{ name: "Version", role: "dimension", type: "string" }, { name: "FY", role: "date", type: "string" }, ...["Division", "Department", "Cost centre"].map((name) => ({ name, role: "dimension" as const, type: "string" as const })), { name: "Amount", role: "fact", type: "decimal", unit: "NZD000" }],
  hierarchies: [{ name: "Cost structure", levels: ["Division", "Department", "Cost centre"] }],
  rows: rows.map(([a, b, c, v]) => ({ Version: "Base", FY: "FY2027", Division: a, Department: b, "Cost centre": c, Amount: String(v) })),
});
const measure = (t: string, size: number) => t.length * size * 0.55;

describe("opex breakdown", () => {
  it("adds a period's opex up the hierarchy exactly, all of it or the airlines' share (covers GRA-SUN-001)", () => {
    const tree = sunTree(results.opex_forecast!, version, period.fys)!;
    expect(tree.value).toBe(total("opex_forecast", () => true));
    for (const d of tree.children) {
      expect(d.value).toBe(total("opex_forecast", (r) => r.Division === d.name));
      expect(d.children.reduce((a, c) => a.plus(c.value), new Decimal(0)).toString()).toBe(d.value);
    }
    const priced = pricedEndPoints(results.prices);
    const charged = sunTree(results["allocated:opex"]!, version, period.fys, priced)!;
    expect(charged.value).toBe(total("allocated:opex", (r) => priced.includes(String(r["End point"]))));
    expect(Number(charged.value)).toBeLessThan(Number(tree.value));
    // A blank level and a repeated name add no ring.
    const t = sunTree(small([["A", null, "x", 5], ["B", "B", "B", 3]]), "Base", ["FY2027"])!;
    expect(t.children.map((c) => [c.name, c.children.map((k) => k.name)])).toEqual([["A", ["x"]], ["B", []]]);
    expect(sunTree(small([]), "Base", ["FY2027"])).toBeNull();
  });

  it("gives each slice its share of the slice inside it, credits taken off their group (covers GRA-SUN-002)", () => {
    const turn = 2 * Math.PI;
    const arcs = sunArcs(sunTree(small([["A", "a", null, 80], ["A", "b", null, 40], ["A", "credit", null, -60], ["B", "c", null, 20], ["B", null, null, 20]]), "Base", ["FY2027"])!);
    const at = (name: string) => arcs.find((a) => a.node.name === name)!;
    const size = (name: string) => (at(name).to - at(name).from) / turn;
    expect([at("A").ring, at("a").ring]).toEqual([0, 1]);
    expect(size("A")).toBeCloseTo(0.6, 9);
    expect(size("B")).toBeCloseTo(0.4, 9);
    expect(size("a")).toBeCloseTo(0.4, 9);
    expect(size("b")).toBeCloseTo(0.2, 9);
    // Half of B is on no line below, which stays a gap.
    expect(size("c")).toBeCloseTo(0.2, 9);
    expect(at("credit")).toBeUndefined();
    expect(at("A").from).toBe(0);
    for (const a of sunArcs(sunTree(results.opex_forecast!, version, period.fys)!)) expect(a.to).toBeGreaterThan(a.from);
  });

  it("names the credits it has no slice for (covers GRA-SUN-003)", () => {
    const tree = sunTree(results.opex_forecast!, version, period.fys)!;
    expect(sunCredits(tree).map((c) => c.name)).toEqual(["Utilities recharge"]);
    expect(draw({ opexPeriod: period.period })).toMatch(/Taken off: Utilities recharge -\$/);
    const both = sunTree(small([["A", "a", null, 50], ["R", "r", "s", -10]]), "Base", ["FY2027"])!;
    expect(sunCredits(both).map((c) => c.name)).toEqual(["R"]);
  });

  it("tables every lowest line by year with a total that adds exactly (covers GRA-SUN-004)", () => {
    const tree = sunTree(results.opex_forecast!, version, period.fys)!, data = sunData(tree, period.fys, "NZD000");
    expect(data.categories).toEqual([...period.fys, "Total"]);
    const sum = (i: number) => data.series.reduce((a, s) => a.plus(s.values[i]!), new Decimal(0)).toString();
    expect(sum(period.fys.length)).toBe(tree.value);
    period.fys.forEach((_, i) => expect(sum(i)).toBe(tree.years[i]));
    expect(data.series.map((s) => s.name)).toContain("Operations › Terminal › Utilities recharge");
    const part = sunData(sunTree(small([["B", "c", null, 20], ["B", null, null, 5]]), "Base", ["FY2027"])!, ["FY2027"], null);
    expect(part.series.map((s) => [s.name, s.values[1]])).toEqual([["B › c", "20"], ["B (on no line below)", "5"]]);
  });

  it("writes names whole and inside their slice, or beside the rings without overlap (covers GRA-SUN-005)", () => {
    expect(arcLabel({ from: 0, to: 0.02 }, 50, 100, "Rescue fire service", null, 12, measure)).toBeNull();
    const fits = arcLabel({ from: 0, to: 1.5 }, 60, 130, "Rescue fire service", "30%", 12, measure)!;
    expect(fits.lines.join(" ")).toBe("Rescue fire service 30%");
    expect(Math.hypot(fits.x, fits.y)).toBeCloseTo(95, 6);
    const arcs = sunArcs(sunTree(results.opex_forecast!, version, period.fys)!);
    const words = { side: (a: { node: SunNode }) => a.node.name, share: () => "10%" };
    const wide = sunLayout(arcs, 900, 330, words, 12, measure);
    expect(wide.side.length).toBeGreaterThan(8);
    for (const right of [true, false]) {
      const ys = wide.side.filter((s) => s.right === right).map((s) => s.y);
      for (let i = 1; i < ys.length; i++) expect(ys[i]! - ys[i - 1]!).toBeGreaterThanOrEqual(16 - 1e-9);
      expect(Math.max(...ys.map(Math.abs))).toBeLessThanOrEqual(157 + 1e-9);
    }
    for (const s of wide.side) expect(wide.radius + 24 + measure(s.text, 12)).toBeLessThanOrEqual(450);
    expect(sunLayout(arcs, 380, 260, words, 11, measure).side).toEqual([]);
    expect(spreadLabels([0, 1, 100], 10, -50, 50)).toEqual([0, 10, 50]);
    const html = draw({ opexPeriod: period.period });
    for (const d of sunTree(results.opex_forecast!, version, period.fys)!.children) expect(html).toMatch(new RegExp(`${d.name} <tspan font-weight="600">\\d`));
  });

  it("is second on Operating costs' bar, with its choices, and opens a slice (covers UI-SUN-001)", () => {
    expect(mainCharts("opex", pageCharts("opex", results), undefined).map((c) => c.name)).toEqual(["Total Opex", "Opex Breakdown", "Opex Allocations", "Opex Per Unit", "Opex Versions"]);
    const html = draw({});
    for (const p of pricingPeriodYears(results.average_price, version)) expect(html).toContain(`<option value="${p.period}"`);
    for (const o of ["All years", "All opex", "Airlines&#x27; share"]) expect(html).toContain(`>${o}</option>`);
    expect(html).toContain('aria-label="Open Operations, ');
    expect(html).not.toContain("Back out one ring");
    // The compared scenario beside it takes the same choices, and the drawing says which scenario it is.
    expect(readFileSync("src/app/components/ChartPage.tsx", "utf8")).toContain("{ ...pickTo(ctx.pick.baseline), viewOptions: viewOpts, onViewOptions: setViewOpts }");
    expect(html).toContain(` · ${version}</tspan>`);
    const tree = sunTree(results.opex_forecast!, version, period.fys)!;
    expect(nodeAt(tree, ["Operations", "Terminal"]).name).toBe("Terminal");
    // A path that is no longer there opens as far as it goes.
    expect(nodeAt(tree, ["Operations", "Gone"]).name).toBe("Operations");
  });

  it("keeps the period, opex and slice with a view, as a picture for the pack (covers UI-SUN-002)", () => {
    const html = draw({ opexPeriod: period.period, opexScope: "charged", opexInto: '["Operations","Terminal"]' });
    expect(html).toContain(`Opex breakdown, ${period.period}: Operations › Terminal`);
    expect(html).toContain("airlines&#x27; share");
    expect(html).toContain("Back out one ring");
    expect(html).toContain('data-pack-picture="opex-breakdown"');
  });
});
