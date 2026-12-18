/** Price per passenger by category across runs (#166): panels, the first-year table and the Prices step. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { modelNodes } from "../src/calc/registry.js";
import type { ModelState } from "../src/contracts/state.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { pageCharts } from "../src/app/chartPage.js";
import { topic } from "../src/app/story.js";
import { categoryBars, categoryFirstYears, categoryPriceData, periodFirstYears } from "../src/graphing/categoryPrices.js";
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
    expect(html).toContain("Price per passenger in the first year of each pricing period");
    for (const p of categoryPriceData(results.prices, results.published_charges, versions)!.panels) expect(html).toContain(p.category);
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
    expect(src).toContain('options={["Lines by year", "Bars"]}');
    expect(src).toContain('withValueLabels(o, d, "all", dollars)');
  });
});
