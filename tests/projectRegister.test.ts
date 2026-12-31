/** The capital plan table (GRA-CAPEX-010, UI-CAPPLAN-001), checked on Ridgeway against Capex by group's period totals. */
import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { applyPricings } from "../src/calc/pricings.js";
import { applyProjects, withProjectTables } from "../src/calc/projects.js";
import { modelNodes } from "../src/calc/registry.js";
import { withVersionPeriods } from "../src/calc/versions.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { capexPeriodTotals, capitalPlan, PRICED_CAPEX, scopedCapex } from "../src/graphing/capexScope.js";
import { capexTimingTable, pricedEndPoints, pricingPeriodYears } from "../src/graphing/views.js";
import { findSavedStep, topic } from "../src/app/story.js";
import { airportState } from "./airports.js";

const model = withVersionPeriods(withProjectTables(applyProjects(applyPricings(airportState("ridgeway")))));
const engine = new Engine(modelNodes(model.datasets));
engine.run(model);
const results: Record<string, Table> = Object.fromEntries(engine.order.filter((id) => engine.has(id)).map((id) => [id, engine.result(id)]));
const V = "Major redevelopment";
const capex = results["input:capex"]!;
const periods = pricingPeriodYears(results.average_price, V);
const priced = pricedEndPoints(results.prices);
const timed = (t: Table, timing: "spend" | "commissioning") => capexTimingTable(t, timing, 6);

describe("capital plan table", () => {
  it("adds up to Capex by group's period totals, by group and Misc (covers GRA-CAPEX-010)", () => {
    expect(periods.length).toBeGreaterThan(1);
    for (const timing of ["spend", "commissioning"] as const) {
      const all = timed(capex, timing);
      const share = timed(scopedCapex(capex, results["allocated:capex"], priced, PRICED_CAPEX)!, timing);
      const totals = capexPeriodTotals(all, periods, V, null);
      for (const p of periods) {
        const plan = capitalPlan(all, share, V, p, 1000);
        const grand = plan.lines.at(-1)!;
        expect(grand.kind).toBe("total");
        const i = totals.periods.findIndex((x) => x.period === p.period);
        expect(grand.inside).toBe(totals.lines[0]!.values[i]);
        expect(new Decimal(grand.total).toString()).toBe(all.rows.filter((r) => r.Version === V).reduce((t, r) => t.plus(String(r.Amount ?? 0)), new Decimal(0)).toString());
        expect(new Decimal(grand.inside).plus(grand.outside).toString()).toBe(grand.total);
        expect(grand.values.reduce((t, v) => t.plus(v), new Decimal(0)).toString()).toBe(grand.inside);
        // Each group's lines add to its total line; the group totals add to the grand total.
        const groups = plan.lines.filter((l) => l.kind === "group");
        for (const g of groups) {
          const mine = plan.lines.filter((l) => l.group === g.group && (l.kind === "project" || l.kind === "misc"));
          expect(mine.reduce((t, l) => t.plus(l.total), new Decimal(0)).toString()).toBe(g.total);
          expect(mine.reduce((t, l) => t.plus(l.inside), new Decimal(0)).toString()).toBe(g.inside);
          expect(mine.filter((l) => l.kind === "project").every((l) => new Decimal(l.total).abs().gte(1000))).toBe(true);
        }
        expect(groups.reduce((t, l) => t.plus(l.total), new Decimal(0)).toString()).toBe(grand.total);
        for (let k = 1; k < groups.length; k++) expect(new Decimal(groups[k - 1]!.total).gte(groups[k]!.total)).toBe(true);
      }
    }
  });

  it("gives the priced share and puts small projects in Misc", () => {
    const all = timed(capex, "spend");
    const share = timed(scopedCapex(capex, results["allocated:capex"], priced, PRICED_CAPEX)!, "spend");
    const every = capitalPlan(all, share, V, periods[0]!, 0);
    expect(every.lines.some((l) => l.kind === "misc")).toBe(false);
    const some = capitalPlan(all, share, V, periods[0]!, 1000);
    const misc = some.lines.filter((l) => l.kind === "misc");
    expect(misc.length).toBeGreaterThan(0);
    expect(misc[0]!.name).toMatch(/^Misc \(\d+ projects? under \$1,000k\)$/);
    const counted = some.lines.filter((l) => l.kind === "project" || l.kind === "misc").reduce((t, l) => t + l.projects, 0);
    expect(counted).toBe(every.lines.filter((l) => l.kind === "project").length);
    const grand = some.lines.at(-1)!;
    expect(Number(grand.pricedShare)).toBeGreaterThan(0);
    expect(Number(grand.pricedShare)).toBeLessThanOrEqual(1);
    expect(capitalPlan(all, undefined, V, periods[0]!, 0).lines.every((l) => l.pricedShare === null)).toBe(true);
  });

  it("is on the Capex story, where a view kept from Projects finds it (covers UI-CAPPLAN-001)", () => {
    const chart = { kind: "view", name: "capitalPlan" } as const, steps = topic("capex").steps;
    const at = steps.findIndex((s) => s.short === "Year by year");
    expect(steps[at]!.chart).toEqual(chart);
    expect(topic("projects").steps.map((s) => s.chart)).not.toContainEqual(chart);
    const kept = { kind: "view", id: "v", title: "Capital plan", topic: "projects", step: chart, version: V, baseline: null } as const;
    expect(findSavedStep(kept)).toEqual({ topic: "capex", step: at + 1, storyStep: steps[at] });
  });
});
