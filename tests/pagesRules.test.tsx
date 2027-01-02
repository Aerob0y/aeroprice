/** The Rules page (UI-PG-RULE-001 to 019), run on Ridgeway Alpine. */
import { renderToStaticMarkup as html } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RulesPage } from "../src/app/components/pages/RulesPage.js";
import {
  addRule, changeRule, freeName, moveWords, NEW_RULES, nextVisit, ownPath, pathChoices, pathNow, planWords, pricesOver, readsAs, removeRule, renamed, returnTiles, ruleSettings, ruleWords, scopeWords, settledSums, settledTwice, settledWords, stillBehind, washupPrices, washupsOf, withPath,
  type Cells, type RuleChange, type Washups,
} from "../src/app/pages/rules.js";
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
import { applyEdit, KeptOptionSchema, toModelState, type AppState } from "../src/state/app.js";

const A = "Minimal capex", B = "Last plan";
const app = bundledAppState("ridgeway"), { model, raw } = toModelState(app);
const engine = new Engine(modelNodes(model.datasets));
engine.run(model);
const IDS = ["average_price", "prices", "washups", "washup_payments", "carried_amount", "input:parameters", "input:capex"];
const resultsOf = (e: Engine): Record<string, Table> => Object.fromEntries(IDS.filter((id) => e.has(id)).map((id) => [id, e.result(id)]));
const results = resultsOf(engine);
const periods = pricedPeriods(results.average_price, A), file = model.datasets.washups!;
const params = (...rows: [string, string][]): Table => ({ ...results["input:parameters"]!, rows: rows.map(([Parameter, Value]) => ({ Version: A, FY: "All years", Parameter, Value, Unit: null })) });
const workspace = (over: Partial<Workspace> = {}): Workspace => {
  const shown = over.shown ?? A, against = over.against === undefined ? B : over.against;
  return {
    results, model, raw, shown, against, nameOf: (s) => s, periods: pricedPeriods(results.average_price, shown), trial: emptyTrial, setTrial: () => undefined, tried: { results: null, busy: false, error: null }, want: () => () => undefined,
    answer: answerRows(results.average_price, shown, null, against), keep: null, keeping: null, suggestName: () => "", apply: () => undefined, applyAll: () => null, undo: null, go: () => undefined, pack: () => undefined, ctx: {} as Workspace["ctx"], phone: false, readOnly: false, presenting: false, busy: false, source: "", step: 0, barred: null, period: null, pickPeriod: () => undefined, hold: null, setHold: () => undefined, ...over,
  };
};
const draw = (over: Partial<Workspace> = {}) => html(<RulesPage ws={workspace(over)} />);
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const ruled = (w: Washups) => { if (w.kind !== "rules") throw new Error(w.kind); return w; };
const found = ruled(washupsOf(results, file, A, 6)), rule = (name: string) => found.rules.find((r) => r.name === name)!;

/** The model with edits made, as the app makes them, and its results. */
const apply = (edits: RuleChange["edits"], from: AppState = app) => edits.reduce<AppState>((s, e) => applyEdit(s, e, "2027-01-01T00:00:00Z"), from);
const made = (edits: RuleChange["edits"], from: AppState = app) => { const state = apply(edits, from), next = toModelState(state).model, e = new Engine(modelNodes(next.datasets)); const report = e.run(next); expect(report.errors).toEqual({}); return { state, model: next, file: next.datasets.washups, results: resultsOf(e) }; };
const at = (of: ReturnType<typeof made>, name: string, version = A) => ruled(washupsOf(of.results, of.file, version, 6)).rules.find((r) => r.name === name)?.periods.map((p) => settledWords(p.settled));
const versions = model.datasets.versions!;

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
    expect(washupsOf(results, file, B, 6, versions)).toEqual({ kind: "unmeasured" });
    // A rule that finds nothing to settle has no rows, and the plan is still known.
    expect(ruled(washupsOf({ ...results, washups: { ...results.washups!, rows: [] } }, file, A, 6, versions)).base).toBe(B);
    // Prices not yet set are spoken of as what would be.
    expect(planWords(versions, B, A).join("|")).toBe("Prices were set on |. | is what is now expected.");
    expect(planWords(versions, A, "Major redevelopment").join("|")).toBe("If prices were set on |, and | is what happens:");
    expect(planWords({ ...versions, rows: [...versions.rows, { Version: "Real", Status: "Outturn" }] }, A, "Real").join("|")).toBe("Prices were set on |. | is what happened.");
    expect(planWords(undefined, B, A)[0]).toBe("Prices were set on ");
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
    expect(text(draw())).not.toContain("13.75");
  });

  it("counts a rule's projects by what has opened by the end of each period (covers UI-PG-RULE-007)", () => {
    const capex = results["input:capex"]!.rows.filter((r) => r.Plan !== "Renewals & Sustaining"), total = (v: string) => capex.filter((r) => r.Version === v).reduce((a, r) => a + Number(r.Amount), 0) / 1000;
    const last = rule("Capex delivery refund").periods[2]!.measures[0]!;
    expect([last.planned, last.now].map((v) => v.toFixed(3))).toEqual([total(B), total(A)].map((v) => v.toFixed(3)));
    expect(rule("Capex delivery refund").periods.map((p) => p.measures[0]!.planned.toFixed(1))).toEqual(["49.0", "56.4", "56.4"]);
  });

  it("says what the payments do to the price, and whether it holds them already (covers UI-PG-RULE-008)", () => {
    const { inPrice, rows } = washupPrices(results, A, periods);
    expect(inPrice).toBe(false);
    expect(rows.map((r) => [r.period, r.change, r.without.toFixed(2), r.with.toFixed(2)])).toEqual([["PSE4", -0.06, "15.83", "15.77"], ["PSE5", -0.08, "19.46", "19.38"], ["PSE6", -1.96, "16.82", "14.86"]]);
    // What each period's settlement does adds up to what all of them do.
    const sums = settledSums(results, found.rules, A, periods);
    expect(sums.map((s) => settledWords(s.settled))).toEqual(["$1.0m back to airlines", "$29.3m back to airlines", "$91.9m back to airlines"]);
    expect(rows.map((r) => sums.flatMap((s) => s.moves).filter((m) => m.period === r.period).reduce((a, m) => a + m.change, 0).toFixed(6))).toEqual(rows.map((r) => (r.with - r.without).toFixed(6)));
    expect(moveWords(sums[1]!, false)).toEqual(["If paid:", "$0.04 less per passenger in PSE5,", "$1.93 less in PSE6"]);
    expect(moveWords(sums[1]!, true)[0]).toBe("Already in the price:");
    expect(moveWords(sums[2]!, false).at(-1)).toBe("the rest after the last year priced");
    expect(moveWords({ ...sums[1]!, moves: [] }, false)).toEqual(["Under a cent per passenger"]);
    const out = text(draw());
    expect(out).toMatch(/PSE5 FY29 to FY33 \$29\.3m back to airlines If paid: \$0\.04 less per passenger in PSE5, \$1\.93 less in PSE6/);
    expect(out).not.toContain("all of it is paid");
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

describe("changing a wash-up rule", () => {
  const rules = washupRules(file), capex = results["input:capex"]!.columns.map((c) => c.name), settingsOf = (name: string, of = file) => { const rule = washupRules(of).find((r) => r.name === name)!; return ruleSettings(rule, A, capex); };
  const answer = (name: string, id: string, said: string): Cells => settingsOf(name).find((s) => s.id === id)!.answers.find((a) => a.name === said)!.cells;
  const after = (name: string, cells: Cells) => made(changeRule(file, name, cells).edits);

  it("shows each rule closed with what it settles, and nothing to change where the model cannot be (covers UI-PG-RULE-011)", () => {
    const out = text(draw());
    expect(out).toContain("Passengers beyond 5% Change All scenarios Passengers: only the part more than 5% either side of the plan, all of it, paid back over the next period. PSE4 Nothing to settle PSE5 $34.2m back to airlines PSE6 $96.0m back to airlines");
    expect(out).toContain("Nothing to settle in any period: the airport bears it");
    expect(draw().match(/aria-expanded="false"[^>]*><span class="pg-rules-name"/g)).toHaveLength(4);
    for (const over of [{ readOnly: true }, { presenting: true }]) {
      const fixed = text(draw(over));
      expect(fixed).toContain("Passengers beyond 5% See more");
      expect(fixed).not.toMatch(/Add a rule|Undo| Change /);
    }
  });

  it("asks only what means something for the rule, with the answer it has (covers UI-PG-RULE-012)", () => {
    const asked = (name: string) => settingsOf(name).map((s) => `${s.label}: ${s.answers.find((a) => a.id === s.value)?.name}`);
    expect(asked("Passengers beyond 5%")).toEqual(["How big a difference counts: Over 5%", "Once it is over 5%: Settle the part over", "How much is passed on: All of it", "Which way: Both ways", "When it is paid: Over the next period", "Most a period can settle: No limit", "Smallest amount settled: Any amount", "Applies to: All scenarios"]);
    expect(asked("Airfield volumes shared")).toEqual(["How big a difference counts: Any", "How much is passed on: Half", "Which way: Both ways", "When it is paid: The year after", "Most a period can settle: $1m", "Smallest amount settled: Any amount", "Applies to: All scenarios"]);
    expect(asked("Capex envelope by group")).toEqual(["What counts: What they cost", "How big a change in cost counts: Over 10%", "How much is passed on: All of it", "Which way: Both ways", "When it is paid: Start of the next period", "Most a period can settle: No limit", "Smallest amount settled: $0.5m", "Compared with the plan: By group", "Smallest total counted: $1m", "Applies to: Minimal capex only"]);
    const one = (row: Table["rows"][number]) => ruleSettings(washupRules({ name: "washups", columns: [], rows: [{ "Wash-up": "x", ...row }] })[0]!, A, capex);
    expect(one({ Input: "Capex timing" }).map((s) => s.id)).toEqual(["counts", "share", "direction", "paid", "cap", "least", "smallest", "applies"]);
    expect(one({ Input: "Airline agreements" }).map((s) => s.id)).toEqual(["share", "direction", "paid", "cap", "least", "applies"]);
    // An amount none of the usual answers has is an answer of its own.
    const odd = one({ Input: "Volumes", Trigger: "50000", Share: "35%", Cap: "2500", "Applies to": "Last plan; Major redevelopment" });
    expect(odd.map((s) => s.answers.find((a) => a.id === s.value)?.name)).toEqual(["Over 50,000", "Settle all of it", "35%", "Both ways", "Start of the next period", "$2.5m", "Any amount", "Last plan and Major redevelopment"]);
    expect(one({ Input: "Volumes", Trigger: "3%" })[0]!.answers.map((a) => a.name)).toEqual(["Any", "Over 2%", "Over 3%", "Over 5%", "Over 10%"]);
  });

  it("writes only what the engine reads, for every answer and amount of every rule (covers UI-PG-RULE-013)", () => {
    for (const r of rules) for (const s of settingsOf(r.name)) {
      const all = [...s.answers.map((a) => ({ cells: a.cells, id: a.id as string | null })), ...(s.amount ? [s.amount.min, s.amount.min + s.amount.step, s.amount.max].map((v) => ({ cells: s.amount!.cells(v), id: null })) : [])];
      for (const { cells, id } of all) {
        const change = changeRule(file, r.name, cells), state = apply(change.edits, app), read = toModelState(state).model.datasets.washups!;
        expect(readsAs(read, change.file)).toBe(true);
        const now = ruleSettings(washupRules(read).find((x) => x.name === r.name)!, A, capex).find((x) => x.id === s.id);
        if (id !== null && now) expect([r.name, s.id, now.value]).toEqual([r.name, s.id, id]);
      }
    }
    // The text itself.
    const P = "Passengers beyond 5%";
    expect([answer(P, "trigger", "Any"), answer(P, "trigger", "Over 2%"), answer(P, "share", "Half"), answer(P, "share", "All of it"), answer(P, "direction", "Only back to airlines"), answer(P, "paid", "The year after"), answer(P, "cap", "$5m"), answer(P, "cap", "No limit"), answer(P, "applies", "Minimal capex only"), answer(P, "portion", "Settle all of it")])
      .toEqual([{ Trigger: "Full" }, { Trigger: "2%" }, { Share: "50%" }, { Share: "" }, { Direction: "Refunds only" }, { Paid: "Each year" }, { Cap: "5000" }, { Cap: "" }, { "Applies to": A }, { "Washed up": "Whole difference" }]);
    // A name that holds the size goes with it, unless another rule has that name.
    expect(renamed(file.rows, P, { Trigger: "2%" })).toEqual({ Trigger: "2%", "Wash-up": "Passengers beyond 2%" });
    expect(renamed(file.rows, P, { Trigger: "Full" })).toEqual({ Trigger: "Full", "Wash-up": "Passengers" });
    expect(renamed([...file.rows, { "Wash-up": "Passengers" }], P, { Trigger: "Full" })).toEqual({ Trigger: "Full" });
    expect(renamed([{ "Wash-up": "Over 15%", Trigger: "5%" }], "Over 15%", { Trigger: "2%" })).toEqual({ Trigger: "2%" });
    expect(renamed(file.rows, P, { Share: "50%" })).toEqual({ Share: "50%" });
    // What cannot be read is not written, nor a column the file has none of.
    expect(() => changeRule(file, P, { Trigger: "lots" })).toThrow();
    expect(() => changeRule({ ...file, columns: file.columns.filter((c) => c.name !== "Cap") }, P, { Cap: "1000" })).toThrow("no column Cap");
    // A column of numbers is read as text before it is given a percentage.
    const marked = app.sources.washups!.marking, numbers: AppState = { ...app, sources: { ...app.sources, washups: { ...app.sources.washups!, raw: app.sources.washups!.raw.map((r, i) => (i ? r.map((c, k) => (k === 8 ? "50000" : c)) : r)), marking: { ...marked, columns: marked.columns.map((c) => (c.name === "Trigger" ? { ...c, type: "integer" as const } : c)) } } } };
    const typed = toModelState(numbers).model.datasets.washups!, change = changeRule(typed, P, { Trigger: "2%" });
    expect(readsAs(toModelState(apply(change.edits, numbers)).model.datasets.washups, change.file)).toBe(true);
    // A file laid out another way is seen to read otherwise.
    const gap: AppState = { ...app, sources: { ...app.sources, washups: { ...app.sources.washups!, raw: [app.sources.washups!.raw[0]!, app.sources.washups!.raw[0]!.map(() => ""), ...app.sources.washups!.raw.slice(1)] } } }, next = changeRule(file, P, { Trigger: "2%" });
    expect(readsAs(toModelState(apply(next.edits, gap)).model.datasets.washups, next.file)).toBe(false);
  });

  it("settles what the changed rule says once the engine has run (covers UI-PG-RULE-013)", () => {
    const P = "Passengers beyond 5%", now = (id: string, said: string) => at(after(P, answer(P, id, said)), P);
    expect(now("trigger", "Over 2%")).toEqual(["$2.0m back to airlines", "$44.0m back to airlines", "$105.5m back to airlines"]);
    expect(now("share", "Half")).toEqual(["Nothing to settle", "$17.1m back to airlines", "$48.0m back to airlines"]);
    expect(now("direction", "Only to the airport")).toEqual(["Nothing to settle", "Nothing to settle", "Nothing to settle"]);
    expect(now("cap", "$10m")).toEqual(["Nothing to settle", "$10.0m back to airlines", "$10.0m back to airlines"]);
  }, 120000);

  it("keeps the last figures with their rules until the changed model's are in (covers UI-PG-RULE-010)", () => {
    const old = results.average_price!, newer = { ...old }, fresh = { results, file }, other = { results: {}, file: undefined }, first = nextVisit(undefined, null, old, fresh);
    expect([first.steps, stillBehind(first, old)]).toEqual([0, false]);
    const one = nextVisit(first, { steps: 1, names: { New: "Old" } }, old, other);
    expect([one.held, one.opening, one.steps, one.names]).toEqual([fresh, fresh, 1, { New: "Old" }]);
    expect([stillBehind(one, old), stillBehind(one, newer), stillBehind(one, undefined)]).toEqual([true, false, false]);
    // Anything else changed in the model: the figures wait, and what was before starts afresh.
    const else_ = nextVisit({ ...one, held: other }, null, newer, fresh);
    expect([else_.steps, else_.opening, stillBehind(else_, newer)]).toEqual([0, other, true]);
  });

  it("says whom a rule is for, and narrows it to the scenario shown (covers UI-PG-RULE-014)", () => {
    expect(rules.map(scopeWords)).toEqual(["All scenarios", "All scenarios", "All scenarios", "Minimal capex only"]);
    const P = "Passengers beyond 5%", one = changeRule(file, P, answer(P, "applies", "Minimal capex only"));
    expect(scopeWords(washupRules(one.file)[0]!)).toBe("Minimal capex only");
    expect(ruled(washupsOf(results, one.file, "Major redevelopment", 6, versions)).rules.map((r) => r.name)).toEqual(["Airfield volumes shared", "Capex delivery refund"]);
    expect(ruled(washupsOf(results, one.file, A, 6)).rules).toHaveLength(4);
  });

  it("takes a rule out, found by its name, down to none (covers UI-PG-RULE-015)", () => {
    const first = removeRule(file, "Passengers beyond 5%"), then = changeRule(first.file, "Airfield volumes shared", { Share: "" });
    const state = apply([...first.edits, ...then.edits]), read = toModelState(state).model.datasets.washups!;
    expect(washupRules(read).map((r) => [r.name, r.share.toString()])).toEqual([["Airfield volumes shared", "1"], ["Capex delivery refund", "1"], ["Capex envelope by group", "1"]]);
    const none = rules.reduce<{ file: Table; edits: RuleChange["edits"] }>((a, r) => { const c = removeRule(a.file, r.name); return { file: c.file, edits: [...a.edits, ...c.edits] }; }, { file, edits: [] }), empty = made(none.edits);
    expect(washupsOf(empty.results, empty.file, A, 6, versions)).toEqual({ kind: "none", base: B });
    expect(text(draw({ model: empty.model, results: empty.results }))).toMatch(/Nothing is settled: the airport bears any difference\. Add a rule/);
    expect(made(addRule(empty.file, "passengers").edits, empty.state).file!.rows).toHaveLength(1);
  }, 120000);

  it("adds either rule under a free name, to a model with no wash-ups file too (covers UI-PG-RULE-016)", () => {
    expect(text(draw())).toContain("Add a rule Passengers differ from the plan Projects cost more or less, or open late");
    expect(freeName([{ "Wash-up": "passengers" }, { "Wash-up": "Passengers 2" }], "Passengers")).toBe("Passengers 3");
    for (const { id, name } of NEW_RULES) {
      const added = addRule(file, id), got = made(added.edits);
      expect(added.name).toBe(name);
      expect(readsAs(got.file, added.file)).toBe(true);
      expect(at(got, name)!.some((s) => s !== "Nothing to settle")).toBe(true);
      const { washups: _, ...sources } = app.sources, bare = made(addRule(undefined, id).edits, { ...app, sources });
      expect(at(bare, name)).toEqual(at(got, name));
      expect(text(draw({ model: bare.model, results: bare.results }))).toContain(`${name} Change All scenarios`);
    }
    // A file without the columns a default can stand for still takes the rule.
    expect(addRule({ ...file, columns: file.columns.filter((c) => c.name !== "Minimum move") }, "projects").name).toBe("Projects");
  }, 120000);

  it("gives what each period's settlement was beside what it is, a step back at a time (covers UI-PG-RULE-017)", () => {
    const P = "Passengers beyond 5%", two = after(P, renamed(file.rows, P, { Trigger: "2%" })), now = settledSums(two.results, ruled(washupsOf(two.results, two.file, A, 6)).rules, A, periods), was = settledSums(results, found.rules, A, periods);
    expect(moveWords(now[1]!, false, was[1])).toEqual(["If paid:", "$0.04 less per passenger in PSE5,", "$2.56 less in PSE6 (was $1.93 less)"]);
    expect(moveWords(now[1]!, false, { ...was[1]!, moves: [] })[1]).toBe("$0.04 less per passenger in PSE5 (was no change),");
    // As the page opens there is nothing to undo.
    expect(text(draw({ undo: () => undefined }))).not.toMatch(/Undo|Was \$/);
  }, 60000);

  it("says where another rule settles some of the same passengers or projects (covers UI-PG-RULE-018)", () => {
    expect([...settledTwice(results, found.rules, A)].filter(([, v]) => v.length)).toEqual([["Airfield volumes shared", ["Passengers beyond 5%"]]]);
    expect(text(draw())).toContain("Some of the same passengers are also settled by Passengers beyond 5%.");
  });

  it("settles a kept scenario against the one it was kept from (covers UI-PG-RULE-019)", () => {
    const option = KeptOptionSchema.parse({ name: "Busier", base: A, mix: trialMix(model, A, { ...emptyTrial, growth: { 2029: 15, 2030: 15 } }, "Busier")! }), kept = made([{ kind: "keepOption", option }]);
    const got = ruled(washupsOf(kept.results, kept.file, "Busier", 6, kept.model.datasets.versions));
    expect(got.base).toBe(A);
    expect(got.rules[0]!.periods[1]!.settled).toBeGreaterThan(0);
    expect(text(draw({ model: kept.model, results: kept.results, shown: "Busier", against: A }))).toContain("If prices were set on Minimal capex , and Busier is what happens:");
  }, 60000);
});
