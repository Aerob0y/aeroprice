/** Price per passenger by category across runs (#166): panels, the first-year table and the Prices step. */
import { comparedLineName, withComparedLine } from "../src/graphing/mixed.js";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { modelNodes } from "../src/calc/registry.js";
import type { ModelState } from "../src/contracts/state.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { pageCharts } from "../src/app/chartPage.js";
import { topic } from "../src/app/story.js";
import { categoryBars, categoryFirstYears, categoryPriceData, categoryStack, categoryStackChart, periodFirstYears } from "../src/graphing/categoryPrices.js";
import { airportState } from "./airports.js";
import { renderPage } from "./pages.js";
import { southlakeState } from "./southlake.js";

const run = (state: ModelState) => {
  const e = new Engine(modelNodes(state.datasets));
  const report = e.run(state);
  if (Object.keys(report.errors).length) throw new Error(JSON.stringify(report.errors));
  return (n: string): Table | undefined => { try { return e.result(n); } catch { return undefined; } };
};
const ridgeway = run(airportState("ridgeway"));
const southlake = run(southlakeState());
const versionsOf = (t: Table) => [...new Set(t.rows.map((r) => String(r.Version)))];

describe("Price per passenger by category", () => {
  it("draws a panel per published passenger charge, a line per version, exactly its price (covers GRA-CAT-001)", () => {
    const prices = ridgeway("prices")!, published = ridgeway("published_charges")!;
    const vs = versionsOf(prices).slice(0, 3);
    const out = categoryPriceData(prices, published, vs)!;
    expect(out.source).toBe("published");
    const pax = [...new Set(published.rows.filter((r) => r.Basis === "Passengers").map((r) => String(r["Published charge"])))].sort();
    expect(out.panels.map((p) => p.category)).toEqual(pax);
    for (const p of out.panels) {
      expect(p.data.versions?.primary).toBe(vs[0]);
      expect(p.data.series.map((s) => s.name)).toEqual(vs.filter((v) => published.rows.some((r) => r.Version === v && r["Published charge"] === p.category)));
      for (const s of p.data.series) {
        p.data.categories.forEach((fy, i) => {
          const r = published.rows.find((x) => x.Version === s.name && x.FY === fy && x["Published charge"] === p.category);
          expect(s.values[i]).toBe(r ? String(r.Price) : null);
        });
      }
    }
    // Without published charges, each passenger charge is its own category.
    const own = categoryPriceData(prices, undefined, vs)!;
    expect(own.source).toBe("charges");
    expect(own.panels.map((p) => p.category)).toEqual([...new Set(prices.rows.filter((r) => r.Basis === "Passengers").map((r) => String(r.Charge)))].sort());
    expect(categoryPriceData(prices, published, [])).toBeNull();
  });

  it("tables each category's price in the first year of the chosen version's periods (covers GRA-CAT-002)", () => {
    const prices = southlake("prices")!;
    const vs = versionsOf(prices);
    const starts = periodFirstYears(prices, vs[0]!);
    expect(starts.length).toBeGreaterThan(0);
    const t = categoryFirstYears(prices, southlake("published_charges"), vs)!;
    expect(t.periods).toEqual(starts);
    const data = categoryPriceData(prices, southlake("published_charges"), vs)!;
    expect(t.lines.length).toBe(data.panels.reduce((n, p) => n + p.data.series.length, 0));
    for (const l of t.lines) {
      const p = data.panels.find((x) => x.category === l.category)!;
      const s = p.data.series.find((x) => x.name === l.version)!;
      t.periods.forEach(({ at }, i) => expect(l.values[i]).toBe(p.data.categories.includes(at) ? s.values[p.data.categories.indexOf(at)] : null));
    }
  });

  it("is the last Prices step, compares versions itself, and offers every version (covers GRA-CAT-003, UI-CAT-001)", () => {
    const steps = topic("prices").steps;
    expect(steps.at(-1)).toMatchObject({ short: "By category", chart: { kind: "view", name: "categoryPrices" } });
    const results = Object.fromEntries(["prices", "published_charges"].map((n) => [n, ridgeway(n)!]));
    const item = pageCharts("prices", results).find((c) => c.id === "view:categoryPrices");
    expect(item).toMatchObject({ kind: "step", ownCompare: true });
    const versions = versionsOf(results.prices!);
    const html = renderPage("prices", steps.length, results, { version: versions[0]!, baseline: versions[1]! });
    expect(html).toContain('aria-label="Prices, $ per passenger"');
    for (const p of categoryPriceData(results.prices, results.published_charges, versions)!.panels) expect(html).toContain(p.category.replace(/ (passenger )?charge$/, ""));
    const src = readFileSync("src/app/components/Views.tsx", "utf8");
    expect(src).toContain('options={["Chosen and compared-with", "Every version"]}');
    expect(src).toContain("withPeriodLabels(starts, dollars)");
    expect(src).toContain('data.source === "published"');
  });

  it("draws one pricing period's prices as labelled bars, one per category and version (covers GRA-CAT-004)", () => {
    const prices = ridgeway("prices")!, published = ridgeway("published_charges")!;
    const vs = versionsOf(prices).slice(0, 2);
    const starts = periodFirstYears(prices, vs[0]!);
    const table = categoryFirstYears(prices, published, vs)!;
    const bars = categoryBars(prices, published, vs, starts[0]!.period)!;
    expect(bars.categories).toEqual([...new Set(table.lines.map((l) => l.category))]);
    expect(bars.series.map((s) => s.name)).toEqual(vs);
    for (const s of bars.series) bars.categories.forEach((c, i) => expect(s.values[i]).toBe(table.lines.find((l) => l.category === c && l.version === s.name)!.values[0]));
    expect(bars.series.every((s) => s.values.every((v) => v !== null))).toBe(true);
    expect(categoryBars(prices, published, vs, "No such period")).toBeNull();
    // The view offers Bars and labels every bar.
    const src = readFileSync("src/app/components/Views.tsx", "utf8");
    expect(src).toContain('[["one", "All prices"], ["lines", "A graph each"], ["bars", "Bars"], ["stack", "What each adds"]]');
    expect(src).toContain('withValueLabels(o, d, "all", dollars)');
  });

  it("draws the compared pricing as a dashed line over the chosen pricing's bars (covers GRA-CAT-006)", () => {
    const prices = ridgeway("prices")!, published = ridgeway("published_charges")!;
    const [mine, theirs] = versionsOf(prices).slice(0, 2) as [string, string];
    const period = periodFirstYears(prices, mine)[0]!.period;
    const bars = categoryBars(prices, published, [mine], period)!;
    const compared = categoryBars(prices, published, [theirs], period)!;
    const option = withComparedLine({ series: [{ name: mine, type: "bar", data: bars.series[0]!.values.map(Number) }], legend: { show: true, data: [mine] } }, bars.categories, compared, theirs) as { series: { name: string; type: string; data: (number | null)[]; lineStyle?: { type: string } }[] };
    const line = option.series[1]!;
    expect([line.type, line.lineStyle?.type, line.name]).toEqual(["line", "dashed", comparedLineName(theirs)]);
    expect(line.data).toEqual(bars.categories.map((c) => Number(compared.series[0]!.values[compared.categories.indexOf(c)])));
    const src = readFileSync("src/app/components/Views.tsx", "utf8");
    expect(src).toContain('options={["A line over the bars", "Bars beside"]}');
    expect(src).toContain("withComparedLine(labelled, d.categories, comparedBars, baseline)");
  });

  it("gives each charge its Group without moving any price or volume (covers CALC-GRP-001)", () => {
    const groups = ridgeway("charge_groups")!;
    expect(groups.rows.find((r) => r.Charge === "Terminal international passenger")?.Group).toBe("Terminal");
    expect(groups.rows.find((r) => r.Charge === "Airfield international passenger")?.Group).toBe("Airfield");
    // The same model without the Group column prices and levies exactly the same.
    const state = airportState("ridgeway");
    const charges = state.datasets.charges!;
    const without = run({ ...state, datasets: { ...state.datasets, charges: { ...charges, columns: charges.columns.filter((c) => c.name !== "Group"), rows: charges.rows.map(({ Group: _g, ...r }) => r) } } });
    expect(without("charge_groups")).toBeUndefined();
    for (const node of ["prices", "charge_volumes", "airline_charges", "average_price"]) expect(without(node)?.rows).toEqual(ridgeway(node)?.rows);
    // A blank Group is Ungrouped.
    const blank = run({ ...state, datasets: { ...state.datasets, charges: { ...charges, rows: charges.rows.map((r) => ({ ...r, Group: null })) } } });
    expect(new Set(blank("charge_groups")!.rows.map((r) => r.Group))).toEqual(new Set(["Ungrouped"]));
  });

  it("stacks each category's charges or groups to its price exactly, with a grouped summary (covers GRA-CAT-005)", () => {
    const prices = ridgeway("prices")!, published = ridgeway("published_charges")!;
    const version = versionsOf(prices)[0]!;
    const fy = periodFirstYears(prices, version)[0]!.at;
    const stack = categoryStack(prices, published, ridgeway("charge_groups"), version, fy)!;
    expect(stack.grouped).toBe(true);
    for (const c of stack.categories) {
      const pub = published.rows.find((r) => r.Version === version && r.FY === fy && r["Published charge"] === c.category)!;
      expect(c.total).toBe(String(pub.Price));
      expect(c.parts.map((p) => p.name)).toEqual(["Airfield", "Terminal"]);
    }
    const chart = categoryStackChart(stack);
    expect(chart.series.map((s) => s.name)).toEqual(["Airfield", "Terminal"]);
    chart.categories.forEach((c, i) => expect(chart.series.reduce((t, s) => t + Number(s.values[i]), 0)).toBeCloseTo(Number(stack.categories[i]!.total), 9));
    // Without groups each charge is its own part.
    const plain = categoryStack(prices, published, undefined, version, fy)!;
    expect(plain.grouped).toBe(false);
    expect(plain.categories[0]!.parts.every((p) => p.charges.length === 1 && p.name === p.charges[0]!.charge)).toBe(true);
    expect(categoryStack(prices, published, undefined, version, "FY1900")).toBeNull();
    // The view draws the stack with its total on top and the summary table under it.
    const src = readFileSync("src/app/components/Views.tsx", "utf8");
    expect(src).toContain('[["one", "All prices"], ["lines", "A graph each"], ["bars", "Bars"], ["stack", "What each adds"]]');
    expect(src).toContain("withStackTotals(withValueLabels(o, d, \"all\", dollars), d)");
    expect(src).toContain("<caption>Summary of charges per passenger, {version}, {year}</caption>");
  });

  it("keeps the Show choice and pricing period with a view (covers UI-CAT-003)", () => {
    const src = readFileSync("src/app/components/Views.tsx", "utf8");
    expect(src).toContain("setOpts({ categoryShow: v })");
    expect(src).toContain("setOpts({ categoryPeriod: v })");
    expect(src).toContain('case "categoryPrices": return <CategoryPrices {...p} options={options} onOptions={onOptions} />;');
  });
});
