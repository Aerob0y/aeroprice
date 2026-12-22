import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Table } from "../src/contracts/table.js";
import { OverviewPage } from "../src/app/components/Overview.js";
import { commissionedFY, HISTORY_YEARS, overviewCharts, periodTotal, shownPricings } from "../src/app/overview.js";
import { SCREENS, storyTab, topic } from "../src/app/story.js";
import { SERIES, WARM_GREY } from "../src/app/theme.js";
import { southlakeResults } from "./pages.js";

const results = southlakeResults();
const num = (v: unknown) => Number(String(v));
const versionsTable = (rows: Record<string, string | null>[]): Table => ({
  name: "versions",
  columns: Object.keys(rows[0]!).map((name) => ({ name, role: "attribute" as const, type: "string" as const })),
  rows,
});
const render = (props: Record<string, unknown>) => renderToStaticMarkup(createElement(OverviewPage, { results, go: () => {}, ...props } as Parameters<typeof OverviewPage>[0]));

describe("Overview tab", () => {
  it("is the tab after Home and reads pricing in three charts, each opening the page behind it, with no text boxes (covers UI-OVER-001)", () => {
    const app = readFileSync("src/app/App.tsx", "utf8");
    const nav = app.slice(app.indexOf('<nav className="tabs"'));
    expect(nav).toContain("SCREENS.map");
    expect(SCREENS[1]!.id).toBe("overview");
    const html = render({});
    expect(html).toContain("Passengers");
    expect(html).toContain("Infrastructure commissioned");
    expect(html).toContain("Price path per passenger");
    expect((html.match(/class="ov-svg"/g) ?? []).length).toBeGreaterThanOrEqual(3);
    // The old cards, prices table and points to note are gone.
    for (const gone of ["Points to note", "Prices by charge", "ov-figure"]) expect(html).not.toContain(gone);
    // Each chart's link opens its page: Traffic, Capex, Prices at By category.
    const source = readFileSync("src/app/components/Overview.tsx", "utf8");
    expect(source).toContain('storyTab("traffic", 1)');
    expect(source).toContain('storyTab("capex", 1)');
    const byCategory = topic("prices").steps.findIndex((s) => s.short === "By category") + 1;
    expect(byCategory).toBeGreaterThan(0);
    expect(storyTab("prices", byCategory)).toMatch(/^st:prices:/);
    expect((html.match(/Open the charts →/g) ?? []).length).toBe(3);
    expect(render({ results: {} })).toContain("No pricing has prices yet");
  });

  it("shows the primary pricings, ordered and coloured by kind, and the secondary ones on request (covers UI-OVER-002)", () => {
    const pricings = versionsTable([
      { Version: "Old", Status: "Set", Role: "Previous plan", Show: "Primary" },
      { Version: "Major", Status: "Option", Role: null, Show: "primary" },
      { Version: "Growth", Status: "Option", Role: null, Show: null },
      { Version: "Current", Status: "Base case", Role: "Base case", Show: null },
      { Version: "Hidden set", Status: "Set", Role: null, Show: "Secondary" },
    ]);
    const shown = shownPricings(pricings, ["Old", "Major", "Growth", "Current", "Hidden set", "Unlisted"]);
    expect(shown.map((p) => [p.name, p.kind, p.primary])).toEqual([
      ["Current", "base", true], ["Major", "option", true], ["Old", "set", true],
      ["Growth", "option", false], ["Hidden set", "set", false], ["Unlisted", "option", false],
    ]);
    expect(shown[0]!.color).toBe(SERIES.navy);
    expect(shown[1]!.color).toBe(SERIES.ochre);
    expect([shown[2]!.color, shown[2]!.dash]).toEqual([WARM_GREY, "6 4"]);
    expect(shown.slice(3).every((p) => p.dash === "3 3" && p.width < 2)).toBe(true);
    // Without a pricings file: Role decides (Base case, Previous plan as Set); no Show, options are secondary.
    const southlake = shownPricings(versionsTable([{ Version: "Base", Role: "Base case" }, { Version: "High pax", Role: null }]), ["Base", "High pax"]);
    expect(southlake.map((p) => [p.name, p.primary])).toEqual([["Base", true], ["High pax", false]]);
    // With none primary, the first priced version is.
    expect(shownPricings(undefined, ["A", "B"]).map((p) => p.primary)).toEqual([true, false]);
    // The page: chips for the primary pricings and a button naming how many secondary scenarios there are.
    const versions = versionsTable([{ Version: "Base", Role: "Base case" }, { Version: "High pax", Role: null }, { Version: "Board", Role: null }]);
    const html = render({ model: { datasets: { versions }, settings: {} } });
    expect(html).toContain("Base case");
    expect(html).toMatch(/Show \d+ secondary scenarios?/);
    expect(html).toContain('aria-pressed="false"');
    const baseOnly = { ...results, prices: { ...results.prices!, rows: results.prices!.rows.filter((r) => r.Version === "Base") } };
    expect(render({ results: baseOnly, model: { datasets: { versions: versionsTable([{ Version: "Base", Show: "Primary" }]) }, settings: {} } })).not.toContain("secondary scenario");
  });

  it("shares one run of years with period bands; passengers and additions summed by year (covers UI-OVER-003)", () => {
    const c = overviewCharts(results, ["Base", "High pax"])!;
    const priced = results.prices!.rows.filter((r) => r.Version === "Base").map((r) => Number(String(r.FY).slice(2)));
    const first = Math.min(...priced), last = Math.max(...priced);
    expect(c.years.at(-1)).toBe(`FY${last}`);
    const from = Number(c.years[0]!.slice(2));
    expect(from).toBeLessThanOrEqual(first);
    expect(first - from).toBeLessThanOrEqual(HISTORY_YEARS);
    expect(c.years.length).toBe(last - from + 1);
    expect(c.periods.map((p) => p.name)).toEqual(["PSE4", "PSE5"].filter((p) => results.prices!.rows.some((r) => r.Version === "Base" && r.Period === p)));
    const avgFirst = results.average_price!.rows.filter((r) => r.Version === "Base" && r.Period).map((r) => String(r.FY)).sort()[0];
    expect(c.periods[0]!.first).toBe(avgFirst);
    const fy = c.years.find((y) => results["input:traffic"]!.rows.some((r) => r.Version === "Base" && r.FY === y))!;
    const pax = results["input:traffic"]!.rows.filter((r) => r.Version === "Base" && r.FY === fy).reduce((s, r) => s + num(r.Passengers), 0);
    expect(c.passengers.find((s) => s.name === "Base")!.values[c.years.indexOf(fy)]).toBeCloseTo(pax, 3);
    const base = c.commissioned.find((s) => s.name === "Base")!;
    const p = c.periods[0]!;
    const adds = results.asset_totals!.rows.filter((r) => r.Version === "Base" && String(r.FY) >= p.first && String(r.FY) <= p.last).reduce((s, r) => s + num(r.Additions), 0);
    expect(periodTotal(c, base, p)).toBeCloseTo(adds, 3);
    expect(overviewCharts(results, ["No such pricing"])).toBeNull();
    // Kept for the Any years report: a project's commissioning year.
    expect(commissionedFY({ "Commissioning date": "2029-06-30", FY: "FY2027" }, 6)).toBe("FY2029");
    expect(commissionedFY({ "Commissioning date": "2029-07-01", FY: "FY2027" }, 6)).toBe("FY2030");
    expect(commissionedFY({ "Commissioning date": null, FY: "FY2027" }, 6)).toBe("FY2027");
  });

  it("draws each passenger category, the locked years as one charged line and each pricing from there (covers UI-OVER-004)", () => {
    const c = overviewCharts(results, ["Base", "High pax"])!;
    expect(c.prices.length).toBeGreaterThan(0);
    expect(c.locked).toEqual([]);
    // Lock the first priced year in every pricing, as past_prices does (CALC-PAST-001).
    const firstFY = c.periods[0]!.first;
    const prices = { ...results.prices!, rows: results.prices!.rows.map((r) => (r.FY === firstFY ? { ...r, Locked: "Yes" } : r)) };
    const locked = overviewCharts({ ...results, prices }, ["Base", "High pax"])!;
    expect(locked.locked).toEqual([firstFY]);
    const i = locked.years.indexOf(firstFY);
    for (const panel of locked.prices) {
      expect(panel.charged[i]).not.toBeNull();
      expect(panel.charged.filter((v) => v !== null).length).toBe(1);
      // Each pricing joins at the last locked year and carries on after it.
      // (A real lock gives every pricing the same price; here only the lead's is the charged one.)
      expect(panel.series.find((s) => s.name === "Base")!.values[i]).toBe(panel.charged[i]);
      for (const s of panel.series) {
        expect(s.values[i]).not.toBeNull();
        expect(s.values[i + 1]).not.toBeNull();
      }
    }
    // Two locked years: the charged line covers both and each pricing starts at the second.
    const second = locked.years[i + 1]!;
    const two = { ...results.prices!, rows: results.prices!.rows.map((r) => (r.FY === firstFY || r.FY === second ? { ...r, Locked: "Yes" } : r)) };
    const both = overviewCharts({ ...results, prices: two }, ["Base", "High pax"])!;
    expect(both.locked).toEqual([firstFY, second]);
    for (const panel of both.prices) {
      expect(panel.charged.filter((v) => v !== null).length).toBe(2);
      for (const s of panel.series) expect([s.values[i], s.values[i + 1] !== null]).toEqual([null, true]);
    }
    // One charge unlocked in a year leaves the year unlocked.
    const partly = { ...prices, rows: prices.rows.map((r, k) => (k === prices.rows.findIndex((x) => x.FY === firstFY && x.Version === "Base") ? { ...r, Locked: "No" } : r)) };
    expect(overviewCharts({ ...results, prices: partly }, ["Base"])!.locked).toEqual([]);
    const html = render({ results: { ...results, prices } });
    expect(html).toContain("Grey years are locked at the prices charged");
    expect(html).toContain("ov-charged");
  });
});

describe("assumed or missing (covers UI-OVER-005)", () => {
  it("lists forecasts carried on, blanks read as zero and optional files not given, each opening where to change it", async () => {
    const { southlakeState } = await import("./southlake.js");
    const { modelNodes } = await import("../src/calc/registry.js");
    const { Engine } = await import("../src/engine/engine.js");
    const { assumedLines, isAssumedWarning } = await import("../src/app/assumed.js");
    const s = southlakeState();
    s.settings = { ...s.settings, lastFY: 2034, pricingPeriods: "PSE4: FY2028-FY2032; PSE5: FY2033-FY2034" };
    s.datasets.parameters = { ...s.datasets.parameters!, rows: s.datasets.parameters!.rows.filter((r) => r.Parameter !== "Cost of debt") };
    const e = new Engine(modelNodes(s.datasets));
    e.run(s);
    const results = Object.fromEntries(e.order.map((n) => [n, e.result(n)]));
    const lines = assumedLines(s.datasets, s.settings, results, "Base");
    const texts = lines.map((l) => l.text);
    expect(texts).toContain("Traffic for Base after FY2032 is held flat (the default)");
    expect(texts.some((t) => /^Other revenue for Base after FY\d{4} grows by Passengers x CPI \(the default\)$/.test(t))).toBe(true);
    expect(texts.some((t) => t.startsWith("Cost of debt is blank for Base from FY") && isAssumedWarning(t))).toBe(true);
    expect(texts).toContain("No disposals file, so no asset leaves the base except by its register's disposal date");
    expect(texts.some((t) => t.startsWith("No other revenue file"))).toBe(false);
    expect(new Set(lines.map((l) => l.opens))).toEqual(new Set(["settings", "data"]));
    // On the Overview, in a closed section at its foot.
    const html = renderToStaticMarkup(createElement(OverviewPage, { results, go: () => {}, version: "Base", model: { datasets: s.datasets, settings: s.settings } }));
    expect(html).toMatch(/<details class="ov-assumed"><summary>Assumed or missing \(\d+\)<\/summary>/);
  }, 120_000);
});
