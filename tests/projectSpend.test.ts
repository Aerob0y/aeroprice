/** Cashflow by project and Commissioned by project (docs/modules/ui/spec.md UI-CAPPLAN-002), checked on Ridgeway. */
import Decimal from "decimal.js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StoryView } from "../src/app/components/Views.js";
import { applyPricings } from "../src/calc/pricings.js";
import { applyProjects, withProjectTables } from "../src/calc/projects.js";
import { modelNodes } from "../src/calc/registry.js";
import { withVersionPeriods } from "../src/calc/versions.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { capitalPlan } from "../src/graphing/capexScope.js";
import { filterRegister } from "../src/graphing/projectRegister.js";
import { amountOf, NO_DATE, OTHER_YEARS, projectSpend, spendColumns } from "../src/graphing/projectSpend.js";
import { capexTimingTable, pricingPeriodYears } from "../src/graphing/views.js";
import { topic } from "../src/app/story.js";
import { airportState } from "./airports.js";

const model = withVersionPeriods(withProjectTables(applyProjects(applyPricings(airportState("ridgeway")))));
const engine = new Engine(modelNodes(model.datasets));
engine.run(model);
const results: Record<string, Table> = Object.fromEntries(engine.order.filter((id) => engine.has(id)).map((id) => [id, engine.result(id)]));
const V = "Major redevelopment";
const capex = results["input:capex"]!;
const periods = pricingPeriodYears(results.average_price, V);
const build = (timing: "spend" | "commissioning", table = capex) => projectSpend(table, results.project_impacts, results["input:asset_classes"], V, timing, 6, results.allocation)!;
const sum = (xs: string[]) => xs.reduce((s, x) => s.plus(x), new Decimal(0)).toString();

describe("capital plan by project", () => {
  it("matches the year by year table for every project, year and period, and adds up (covers UI-CAPPLAN-002)", () => {
    for (const timing of ["spend", "commissioning"] as const) {
      const spend = build(timing), { lines } = spend.register;
      const years = spendColumns(spend, "years", periods), inPeriods = spendColumns(spend, "periods", periods);
      for (const l of lines) for (const columns of [years, inPeriods]) expect(sum(columns.map((c) => amountOf(spend, [l], c)))).toBe(amountOf(spend, [l]));
      for (const p of periods) {
        const plan = capitalPlan(capexTimingTable(capex, timing, 6), undefined, V, p, 0).lines.filter((x) => x.kind === "project");
        expect(lines.map((l) => l.project).sort()).toEqual(plan.map((x) => x.name).sort());
        for (const x of plan) {
          const mine = lines.filter((l) => l.project === x.name);
          p.fys.forEach((fy, i) => { const c = years.find((y) => y.label === fy); expect(c ? amountOf(spend, mine, c) : "0").toBe(x.values[i]); });
          const c = inPeriods.find((y) => y.label === p.period);
          expect(c ? amountOf(spend, mine, c) : "0").toBe(x.inside);
        }
      }
    }
    expect(amountOf(build("spend"), build("spend").register.lines)).toBe(amountOf(build("commissioning"), build("commissioning").register.lines));
    expect(projectSpend(capex, undefined, undefined, "No such version", "spend", 6)).toBeNull();
  });

  it("keeps what is undated or in no pricing period in columns of its own (covers UI-CAPPLAN-002)", () => {
    const undated = { ...capex, rows: capex.rows.map((r) => (r.Project === "4.2.02 Terminal extension" ? { ...r, "Commissioning date": null } : r)) };
    const spend = build("commissioning", undated), line = spend.register.lines.filter((l) => l.project === "4.2.02 Terminal extension");
    for (const by of ["years", "periods"] as const) {
      const last = spendColumns(spend, by, periods).at(-1)!;
      expect(last.label).toBe(NO_DATE);
      expect(amountOf(spend, line, last)).toBe(amountOf(spend, line));
    }
    const some = build("spend"), columns = spendColumns(some, "periods", periods.slice(1));
    expect(columns.at(-1)!.label).toBe(OTHER_YEARS);
    expect(sum(columns.map((c) => amountOf(some, some.register.lines, c)))).toBe(amountOf(some, some.register.lines));
  });

  it("searches and filters as the register does, and is on Capital plan (covers UI-CAPPLAN-002)", () => {
    const { register } = build("spend");
    expect(filterRegister(register, "", { Status: ["Committed"] }).lines.map((l) => l.project).sort()).toEqual(["4.2.01 Check-in hall upgrade", "4.2.02 Terminal extension"]);
    expect(filterRegister(register, "4.2.02", {}).lines.map((l) => l.project)).toEqual(["4.2.02 Terminal extension"]);
    expect(topic("capex").steps.slice(-2).map((s) => s.short)).toEqual(["Cashflow by project", "Commissioned by project"]);
    const draw = (columns: string) => renderToStaticMarkup(createElement(StoryView, { name: "projectCashflow", results, pick: { version: V, baseline: null }, options: { columns } }));
    expect(draw("years")).toContain("<th>FY31</th>");
    expect(draw("periods")).toContain("<th>PSE5</th>");
    expect(draw("periods")).not.toContain("<th>FY31</th>");
  });
});
