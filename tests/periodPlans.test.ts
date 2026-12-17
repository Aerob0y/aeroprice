/** The Edit pricing periods page: named plans, the strip of years always open, and the edits behind it (UI-OPT-002). */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { modelNodes } from "../src/calc/registry.js";
import { Engine } from "../src/engine/engine.js";
import { PeriodPlansPage, type PeriodPlansProps } from "../src/app/components/PeriodPlans.js";
import { flagsFrom, flagsText, modelYears, toggleFlag } from "../src/app/periodFlags.js";
import { addPlanEdits, deletePlanEdits, planLines, planNameFor, planSummary, renamePlanEdits, setPlanEdits, startPlansEdits } from "../src/app/periodPlans.js";
import { planEdits, pricingsOf } from "../src/app/pricings.js";
import { bundledAppState } from "../src/app/southlake.js";
import { applyEdit, toModelState, type AppState, type Edit } from "../src/state/app.js";

const AT = "2026-12-16T00:00:00Z";
const run = (s: AppState, edits: Edit[]) => edits.reduce((x, e) => applyEdit(x, e, AT), s);
const none = () => null;

describe("Edit pricing periods (covers UI-OPT-002)", () => {
  const ridgeway = bundledAppState("ridgeway");
  const base = String(toModelState(ridgeway).model.settings.pricingPeriods);
  // Ridgeway's periods: a three-year period already set, then two five-year periods
  const BASE_PLAN = "3, 5 then 5-year periods";

  it("names plans by their lengths and says how long each period runs", () => {
    expect(planNameFor(base)).toBe(BASE_PLAN);
    expect(planNameFor("PSE4: FY2028-FY2030; PSE5: FY2031-FY2035")).toBe("3 then 5-year periods");
    expect(planSummary("PSE4: FY2028-FY2030; PSE5: FY2031-FY2031")).toBe("PSE4 3 years, PSE5 1 year");
  });

  it("starts plans from the pricings' periods without moving a number, then adds, copies, renames and deletes", () => {
    const { model, raw } = toModelState(ridgeway);
    const periodsOf = (p: string) => String(model.scenarios?.[p]?.pricing.pricingPeriods ?? model.settings.pricingPeriods ?? "");
    let s = run(ridgeway, startPlansEdits(ridgeway, pricingsOf(raw)!, periodsOf));
    let after = toModelState(s);
    const lines = planLines(after.raw, pricingsOf(after.raw));
    expect(lines.map((l) => l.name)).toEqual([BASE_PLAN]);
    expect(lines[0]!.usedBy).toEqual(pricingsOf(raw)!.map((p) => p.name));
    for (const p of pricingsOf(raw)!) expect(after.model.scenarios?.[p.name]?.pricing.pricingPeriods ?? after.model.settings.pricingPeriods).toBe(periodsOf(p.name));
    // A new plan, a click on FY2032 giving a three-year second period, and an option priced over it.
    const added = addPlanEdits(s, base, "Short first");
    s = run(s, added.edits);
    const clicked = flagsText(toggleFlag(flagsFrom(base), 2032));
    expect(clicked.startsWith("PSE4: FY2026-FY2028; PSE5: FY2029-FY2031; ")).toBe(true);
    s = run(s, setPlanEdits(s, "Short first", clicked));
    s = run(s, planEdits(s, "Minimal high growth", "Short first").edits);
    after = toModelState(s);
    const e = new Engine(modelNodes(after.model.datasets));
    e.run(after.model);
    const nextPeriod = (v: string) => e.result("periods").rows.filter((r) => r.Version === v && r.Period === "PSE5").map((r) => String(r.FY));
    expect(nextPeriod("Minimal high growth")).toEqual(["FY2029", "FY2030", "FY2031"]);
    expect(nextPeriod("Minimal capex")).toEqual(["FY2029", "FY2030", "FY2031", "FY2032", "FY2033"]);
    // Copy, rename (the pricing follows), and delete only a plan no pricing uses.
    s = run(s, addPlanEdits(s, clicked, "Short first copy").edits);
    s = run(s, renamePlanEdits(s, "Short first", "Three then five"));
    after = toModelState(s);
    const named = planLines(after.raw, pricingsOf(after.raw));
    expect(named.map((l) => [l.name, l.usedBy])).toEqual([[BASE_PLAN, pricingsOf(raw)!.map((p) => p.name).filter((p) => p !== "Minimal high growth")], ["Three then five", ["Minimal high growth"]], ["Short first copy", []]]);
    expect(() => renamePlanEdits(s, "Three then five", BASE_PLAN)).toThrow(/already a plan/);
    expect(() => deletePlanEdits(s, "Three then five", named[1]!.usedBy)).toThrow(/used by Minimal high growth/);
    s = run(s, deletePlanEdits(s, "Short first copy", []));
    expect(planLines(toModelState(s).raw, null).map((l) => l.name)).toEqual([BASE_PLAN, "Three then five"]);
    expect(() => setPlanEdits(s, "Three then five", "five years")).toThrow(/should look like/);
  }, 120_000);

  it("adds the first plan as a new file when there is none", () => {
    const made = addPlanEdits(ridgeway, base);
    expect(made.name).toBe(BASE_PLAN);
    expect(made.edits[0]).toMatchObject({ kind: "addSource", dataset: "period_plans" });
  });

  it("shows every plan with its strip of years open, no Close button, and the pricings that use it", () => {
    const props: PeriodPlansProps = {
      plans: [{ name: "Short first", periods: "PSE4: FY2028-FY2030; PSE5: FY2031-FY2035", description: null, usedBy: ["Major redevelopment"] }, { name: "Five", periods: base, description: null, usedBy: [] }],
      years: modelYears(toModelState(ridgeway).model.settings), editable: true, hasPricings: true,
      onAdd: none, onSet: none, onRename: none, onDelete: none, onStart: none, openPricings: () => {},
    };
    const html = renderToStaticMarkup(createElement(PeriodPlansPage, props));
    expect(html.match(/class="period-strip"/g)?.length).toBe(2);
    expect(html).not.toContain("Close");
    expect(html).toContain("+ New plan");
    expect(html).toContain("Used by <span class=\"badge\">Major redevelopment</span>");
    expect(html).toContain("PSE4 3 years, PSE5 5 years");
    expect(html).toContain("Start a new pricing period in FY2026");
    // Start is offered only while there are no plans.
    expect(html).not.toContain("Start plans from the pricings");
    expect(renderToStaticMarkup(createElement(PeriodPlansPage, { ...props, plans: [] }))).toContain("Start plans from the pricings");
  });
});
