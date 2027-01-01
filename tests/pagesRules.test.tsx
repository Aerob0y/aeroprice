/** The Rules page (UI-PG-RULE-001 to 009), run on Ridgeway Alpine. */
import { renderToStaticMarkup as html } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RulesPage } from "../src/app/components/pages/RulesPage.js";
import { ownPath, pathChoices, pathNow, pricesOver, returnTiles, ruleWords, settledWords, washupPrices, washupsOf, withPath, type Washups } from "../src/app/pages/rules.js";
import { answerRows, emptyTrial, pricedPeriods, trialMix, type Trial } from "../src/app/pages/trial.js";
import type { Workspace } from "../src/app/pages/workspace.js";
import { bundledAppState } from "../src/app/southlake.js";
import { TRIAL } from "../src/app/tryIt.js";
import { modelNodes } from "../src/calc/registry.js";
import { mixState } from "../src/calc/versions.js";
import { washupRules } from "../src/calc/washups.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { runMix } from "../src/engine/mix.js";
import { toModelState } from "../src/state/app.js";

const A = "Minimal capex", B = "Last plan";
const { model, raw } = toModelState(bundledAppState("ridgeway"));
const engine = new Engine(modelNodes(model.datasets));
engine.run(model);
const results: Record<string, Table> = Object.fromEntries(["average_price", "prices", "washups", "washup_payments", "carried_amount", "input:parameters", "input:capex"].map((id) => [id, engine.result(id)]));
const periods = pricedPeriods(results.average_price, A), file = model.datasets.washups!;
const params = (...rows: [string, string][]): Table => ({ ...results["input:parameters"]!, rows: rows.map(([Parameter, Value]) => ({ Version: A, FY: "All years", Parameter, Value, Unit: null })) });
const workspace = (over: Partial<Workspace> = {}): Workspace => {
  const shown = over.shown ?? A, against = over.against === undefined ? B : over.against;
  return {
    results, model, raw, shown, against, nameOf: (s) => s, periods: pricedPeriods(results.average_price, shown), trial: emptyTrial, setTrial: () => undefined, tried: { results: null, busy: false, error: null }, want: () => () => undefined,
    answer: answerRows(results.average_price, shown, null, against), keep: null, keeping: null, suggestName: () => "", apply: () => undefined, applyAll: () => null, undo: null, go: () => undefined, pack: () => undefined, ctx: {} as Workspace["ctx"], phone: false, readOnly: false, presenting: false, ...over,
  };
};
const draw = (over: Partial<Workspace> = {}) => html(<RulesPage ws={workspace(over)} />);
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const ruled = (w: Washups) => { if (w.kind !== "rules") throw new Error(w.kind); return w; };
const found = ruled(washupsOf(results, file, A, 6)), rule = (name: string) => found.rules.find((r) => r.name === name)!;

describe("how the price moves over time", () => {
  it("offers the scenario's own way first and nothing twice (covers UI-PG-RULE-001)", () => {
    const own = ownPath(results["input:parameters"], A);
    expect(own).toEqual({ kind: "none" });
    expect(pathChoices(own, A).map((c) => [c.name, c.now])).toEqual([["Follow costs each period", true], ["Smooth over all periods", false], ["Smooth asset by asset", false]]);
    const tilted = ownPath(params(["Asset tilt: Revenue", "1"]), A);
    expect(tilted).toEqual({ kind: "asset", steady: "Revenue" });
    expect(pathChoices(tilted, A).map((c) => c.id)).toEqual(["asset", "none", "overall"]);
    // A way none of the answers describes goes by the scenario's name.
    const mixed = ownPath(params(["Asset tilt: Revenue", "1"], ["Tilt", "0.5"]), A);
    expect(mixed).toBeNull();
    expect(pathChoices(mixed, A).map((c) => c.name)).toEqual(["As Minimal capex has it", "Follow costs each period", "Smooth over all periods", "Smooth asset by asset"]);
    expect(text(draw())).toContain("How should the price move over time? Price path Follow costs each period (as now) Smooth over all periods Smooth asset by asset The price each year");
    expect(draw()).not.toContain("Keep level");
  });

  it("puts the answer in the trial, clears it for the scenario's own, and draws it (covers UI-PG-RULE-002)", () => {
    const own = { kind: "none" } as const, smooth = withPath(emptyTrial, own, "overall");
    expect(smooth.path).toEqual({ kind: "overall", steady: "Real price" });
    expect(withPath(smooth, own, "overall", "Revenue").path).toEqual({ kind: "overall", steady: "Revenue" });
    // What is kept level stays when the other smooth answer is picked.
    expect(withPath(withPath(smooth, own, "overall", "Revenue"), own, "asset").path).toEqual({ kind: "asset", steady: "Revenue" });
    expect(withPath(smooth, own, "none").path).toBeNull();
    const tilted = { kind: "asset", steady: "Revenue" } as const;
    expect(pathNow(emptyTrial, tilted)).toEqual({ id: "asset", steady: "Revenue" });
    expect(withPath(emptyTrial, tilted, "none").path).toEqual({ kind: "none" });
    expect(withPath(emptyTrial, tilted, "asset", "Price").path).toEqual({ kind: "asset", steady: "Price" });
    expect(withPath(withPath(emptyTrial, tilted, "asset", "Price"), tilted, "asset", "Revenue").path).toBeNull();
    expect(withPath(smooth, null, "own").path).toBeNull();
    const tried = runMix(engine, model, trialMix(model, A, smooth)!, mixState).results, years = periods.flatMap((p) => p.years);
    expect(pricesOver(tried.average_price, TRIAL, years)).not.toEqual(pricesOver(results.average_price, A, years));
    const view = (trial: Trial) => draw({ trial, tried: { results: tried, busy: false, error: null } });
    expect(view(smooth)).toMatch(/Keep level.*Real price \(after inflation\).*Dollar price.*Revenue/);
    expect(view(smooth)).toMatch(/pg-key.*Minimal capex.*Last plan.*Smooth over all periods/);
    expect(view({ ...smooth, costs: 5 })).toMatch(/pg-key.*Your changes/);
  });
});

describe("the return", () => {
  it("gives the rate in each period and what it becomes (covers UI-PG-RULE-003)", () => {
    expect(returnTiles(results["input:parameters"], A, periods, 0).map((t) => [t.period, t.years, t.now, t.tried])).toEqual([["PSE4", "FY2026 to FY2028", "7.50%", null], ["PSE5", "FY2029 to FY2033", "7.50%", null], ["PSE6", "FY2034 to FY2038", "7.50%", null]]);
    expect(returnTiles(results["input:parameters"], A, periods, -0.25)[0]!.tried).toBe("7.25%");
    const dated: Table = { ...results["input:parameters"]!, rows: [["FY2026", "0.07"], ["All years", "0.08"]].map(([FY, Value]) => ({ Version: A, FY: FY!, Parameter: "WACC", Value: Value!, Unit: null })) };
    expect(returnTiles(dated, A, periods, 0.5).slice(0, 2).map((t) => [t.now, t.tried])).toEqual([["7.00% to 8.00%", "7.50% to 8.50%"], ["8.00%", "8.50%"]]);
    expect(returnTiles(params(["CPI", "0.02"]), A, periods, 0)).toEqual([]);
    const out = text(draw({ trial: { ...emptyTrial, wacc: 0.25 } }));
    expect(out).toContain("What return may the airport earn on what it has invested? Return on investment (WACC)");
    expect(out).toMatch(/PSE5 FY29 to FY33 7\.75% From 7\.50%/);
  });
});

describe("wash-ups", () => {
  it("says which scenario is the plan and which is now expected (covers UI-PG-RULE-004)", () => {
    expect(found.base).toBe(B);
    expect(text(draw())).toContain("Prices were set on Last plan . Minimal capex is what is now expected.");
    expect(washupsOf(results, file, B, 6)).toEqual({ kind: "unmeasured" });
    expect(text(draw({ shown: B, against: A }))).toContain("Last plan is not measured against an earlier plan, so there is nothing to settle.");
    expect(draw({ shown: B, against: A })).not.toContain("pg-rules-rule");
  });

  it("writes each rule as a sentence from its settings (covers UI-PG-RULE-005)", () => {
    expect(found.rules.map((r) => r.words)).toEqual([
      "Passengers: only the part more than 5% either side of the plan, all of it, paid back over the next period.",
      "Passengers paying Airfield international, Airfield domestic jet and Airfield turboprop: any difference in any year, half of it, at most $1.0m a period, paid back the year after.",
      "When projects open and what they cost, leaving out Renewals & Sustaining: a move of a year or more, or a cost more than 10% from the plan, for projects of $1.0m or more, all of it, only when airlines are owed, paid back at the start of the next period.",
      "What projects cost, leaving out Renewals & Sustaining: a total cost for each group more than 10% from the plan, for totals of $1.0m or more, all of it, nothing up to $0.5m a period, paid back at the start of the next period, with interest at 4%.",
    ]);
    const say = (row: Table["rows"][number]) => ruleWords(washupRules({ name: "washups", columns: [], rows: [{ "Wash-up": "x", ...row }] } as Table)[0]!, row);
    expect(say({ Input: "Volumes", Trigger: "50000", Share: "70%", "Share when below": "30%", Direction: "Both" })).toBe("Passengers and everything else charged for: the whole difference once it is more than 50,000 either side of the plan in any year, 70% of what airlines are owed and 30% of what the airport is owed, paid back at the start of the next period.");
    expect(say({ Input: "Capex timing", "Minimum move": "2", "Capex groups": "Terminal", Direction: "Recoveries only" })).toBe("When projects open, in Terminal: a move of 2 years or more, all of it, only when the airport is owed, paid back at the start of the next period.");
    expect(say({ Input: "Capex amount", "Compare by": "Whole plan" })).toContain("any change in total cost");
    // One for another scenario only is left out.
    expect(ruled(washupsOf(results, file, "Major redevelopment", 6)).rules.map((r) => r.name)).toEqual(["Passengers beyond 5%", "Airfield volumes shared", "Capex delivery refund"]);
  });

  it("gives the plan, what is now expected, and which way the money goes (covers UI-PG-RULE-006)", () => {
    const pax = (v: string, p: number) => results.average_price!.rows.filter((r) => r.Version === v && periods[p]!.years.includes(String(r.FY))).reduce((a, r) => a + Number(r.Passengers), 0) / 1e6;
    // Each passenger is counted once, though an airfield and a terminal charge both count them.
    rule("Passengers beyond 5%").periods.forEach((p, i) => { expect(p.measures).toHaveLength(1); expect(p.measures[0]!.planned).toBeCloseTo(pax(B, i), 9); expect(p.measures[0]!.now).toBeCloseTo(pax(A, i), 9); });
    const said = (name: string) => rule(name).periods.map((p) => [settledWords(p.settled), p.due, p.why]);
    expect(said("Passengers beyond 5%")).toEqual([["Nothing to settle", null, "Within 5% of the plan"], ["$34.2m back to airlines", "FY2034 to FY2038, $8.2m a year with interest", null], ["$96.0m back to airlines", "FY2039 to FY2043, $22.9m a year with interest", null]]);
    expect(said("Airfield volumes shared")[0]).toEqual(["$1.0m back to airlines", "Each year, FY2027 to FY2029", "Held to the $1.0m limit"]);
    expect(said("Capex delivery refund")[1]).toEqual(["Nothing to settle", null, "The airport bears it"]);
    expect(said("Capex envelope by group")).toEqual([["Nothing to settle", null, "Not over $0.5m"], ["$5.8m owed to the airport", "At the start of FY2034", null], ["$5.0m owed to the airport", "At the start of FY2039", null]]);
    expect([settledWords(1200), settledWords(-400), settledWords(40), settledWords(0.2)]).toEqual(["$1.2m back to airlines", "$0.4m owed to the airport", "$40k back to airlines", "Nothing to settle"]);
    for (const phone of [false, true]) expect(text(draw({ phone }))).toMatch(/13\.75.*15\.78.*14\.7%/);
  });

  it("counts a rule's projects by what has opened by the end of each period (covers UI-PG-RULE-007)", () => {
    const capex = results["input:capex"]!.rows.filter((r) => r.Plan !== "Renewals & Sustaining"), total = (v: string) => capex.filter((r) => r.Version === v).reduce((a, r) => a + Number(r.Amount), 0) / 1000;
    const last = rule("Capex delivery refund").periods[2]!.measures[0]!;
    expect([last.planned, last.now].map((v) => v.toFixed(3))).toEqual([total(B), total(A)].map((v) => v.toFixed(3)));
    expect(rule("Capex delivery refund").periods.map((p) => p.measures[0]!.planned.toFixed(1))).toEqual(["49.0", "56.4", "56.4"]);
    expect(text(draw())).toContain("+8.7 (+17.6%)");
  });

  it("says what the payments do to the price, and whether it holds them already (covers UI-PG-RULE-008)", () => {
    const { inPrice, rows } = washupPrices(results, A, periods);
    expect(inPrice).toBe(false);
    expect(rows.map((r) => [r.period, r.change, r.without.toFixed(2), r.with.toFixed(2)])).toEqual([["PSE4", -0.06, "15.83", "15.77"], ["PSE5", -0.08, "19.46", "19.38"], ["PSE6", -1.96, "16.82", "14.86"]]);
    expect(text(draw())).toContain("$ per passenger when the payments are made, not in the price shown");
    // Paid into the scenario's price already: the same change, back from the price it has.
    const paid: Table = { ...results.carried_amount!, rows: results.washup_payments!.rows.filter((r) => r.Version === A).map((r) => ({ Version: A, FY: r.FY!, Charge: r.Charge!, Paid: r.Payment! })) }, held = washupPrices({ ...results, carried_amount: paid }, A, periods);
    expect(held.inPrice).toBe(true);
    expect(held.rows.map((r) => r.with.toFixed(2))).toEqual(rows.map((r) => r.without.toFixed(2)));
  });

  it("says so in one line with no rules, and never throws (covers UI-PG-RULE-009)", () => {
    const { washups: _, ...datasets } = model.datasets, bare = { ...model, datasets };
    expect(text(draw({ model: bare }))).toContain("Nothing is settled: the airport bears any difference.");
    expect(washupsOf(results, { ...file, rows: [{ "Wash-up": "x", Input: "Weather" }] }, A, 6).kind).toBe("wrong");
    const empty = text(draw({ results: {}, periods: [], against: null }));
    expect(empty).toContain("Minimal capex has no prices yet.");
    expect(empty).toContain("Minimal capex has no return set.");
    expect(text(draw({ against: null }))).not.toContain(`${A} against`);
    expect(text(draw({ trial: { ...emptyTrial, costs: 5 } }))).toContain("Wash-ups, Minimal capex without your changes");
  });
});
