/** What-if questions: input versions and % shifts on a mix, the runs, the period summary, charge prices and assets commissioned. */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { mixState, shiftInputs } from "../src/calc/versions.js";
import { applyNamed } from "../src/calc/named.js";
import { mixLabel, type RunMix } from "../src/contracts/run.js";
import type { ModelState } from "../src/contracts/state.js";
import type { Table } from "../src/contracts/table.js";
import { createEngineHost, type MixesMessage, type WorkerMessage } from "../src/app/engineHost.js";
import { bundledAppState } from "../src/app/southlake.js";
import { toModelState } from "../src/state/app.js";
import { askedQuestions, blankQuestion, cumulativeQuestions, versionWaccInputs, describeQuestion, emptyWhatIf, everyVersion, inputVersions, ownInputVersion, newQuestions, PRESETS, SENSITIVITIES, sensitivityQuestions, type WhatIfDraft } from "../src/app/whatIf.js";
import { change, chargePrices, chargeYearGrid, commissionedTable, cumulativeSteps, impactData, periodSummary, runPeriods, WHAT_IF_NODES, whatIfLines, whatIfRuns } from "../src/graphing/whatIf.js";
import { WhatIf } from "../src/app/components/Sandbox.js";

async function runMixes(model: ModelState, mixes: RunMix[]) {
  const messages: WorkerMessage[] = [];
  const handle = createEngineHost({ post: (m) => messages.push(m), pause: async () => {}, now: () => 0 });
  await handle({ type: "mix", id: 1, channel: "whatif", model, mixes, nodes: WHAT_IF_NODES });
  const done = messages.at(-1) as MixesMessage;
  expect(done.error).toBeUndefined();
  return done.runs.map((r) => r.results);
}

const ridgeway = bundledAppState("ridgeway");
const { model, raw } = toModelState(ridgeway);

describe("what-if inputs on a mix", () => {
  it("replaces a dataset with an input version's rows, tagged with the mix (covers CALC-VER-013)", () => {
    const rows = [{ Version: "Elsewhere", Date: "2027-01-01", Market: "Domestic", Passengers: 5 }];
    const mixed = mixState(model, { base: "Minimal capex", tables: { traffic: { version: "Elsewhere", rows } } }, "Q");
    expect(mixed.datasets.traffic!.rows).toHaveLength(1);
    expect(mixed.datasets.traffic!.rows[0]!.Version).toBe("Q");
    expect(mixed.datasets.traffic!.rows[0]!.Passengers).toBe(5);
    expect(mixLabel({ base: "Minimal capex", tables: { traffic: { version: "Elsewhere", rows } } })).toBe("Minimal capex + traffic from Elsewhere");
    expect(() => mixState(model, { base: "Minimal capex", tables: { nothing: { version: "X", rows } } }, "Q")).toThrow(/no dataset called "nothing"/);
  });

  it("scales every opex and capex amount by a % exactly, and refuses below -100% (covers CALC-VER-014)", () => {
    const t = (name: string, amounts: (number | string | null)[]): Table => ({ name, columns: [{ name: "Amount", role: "fact", type: "decimal" }], rows: amounts.map((Amount) => ({ Amount })) });
    const out = shiftInputs({ opex: t("opex", [100, "10.5", null]), capex: t("capex", [200]) }, { opex: "0.1", capex: "-0.25" });
    expect(out.opex!.rows.map((r) => r.Amount)).toEqual([110, "11.55", null]);
    expect(out.capex!.rows.map((r) => r.Amount)).toEqual([150]);
    expect(() => shiftInputs({ opex: t("opex", [1]) }, { opex: "-1.5" })).toThrow(/negative/);
    expect(() => shiftInputs({}, { capex: "0.1" })).toThrow(/capex dataset/);
    expect(mixLabel({ base: "B", shift: { opex: "0.1", capex: "-0.2" } })).toBe("B + opex +0.1 + capex -0.2");
  });
});

describe("what-if questions as typed", () => {
  it("lists input versions, finds the version's own, and turns questions into named mixes (covers UI-SANDBOX-003)", () => {
    expect(inputVersions(raw, "capex")).toEqual(["Minimal capex", "Major redevelopment", "Last plan"]);
    expect(ownInputVersion(raw, "Major high growth", "traffic")).toBe("Minimal high growth");
    expect(ownInputVersion(raw, "Major high growth", "capex")).toBe("Major redevelopment");
    const others = everyVersion(raw, "Minimal capex", "traffic", 1);
    expect(others.map((q) => q.from.traffic)).toEqual(["Actuals", "Minimal high growth", "Minimal negative growth", "Major high growth", "Major negative growth", "Last plan"].filter((v) => inputVersions(raw, "traffic").includes(v)));
    expect(others.map((q) => q.id)).toEqual(others.map((_, i) => i + 1));

    const draft: WhatIfDraft = {
      questions: [
        { ...blankQuestion(1), scale: { traffic: "-10%" } },
        { ...blankQuestion(2), name: "Big build", from: { capex: "Major redevelopment" }, wacc: "1" },
        { ...blankQuestion(3), from: { capex: "Minimal capex" } },
        { ...blankQuestion(4), cpi: "lots" },
        { ...blankQuestion(5), scale: { traffic: "-10" } },
      ],
      nextId: 6,
    };
    const { asked, problems } = askedQuestions(raw, "Minimal capex", "", draft);
    expect(asked.map((a) => a.name)).toEqual(["Traffic −10%", "Big build", "Traffic −10% (2)"]);
    expect(asked[0]!.mix).toEqual({ base: "Minimal capex", shift: { traffic: "-0.1" } });
    expect(asked[1]!.mix.shift).toEqual({ wacc: "0.01" });
    expect(asked[1]!.mix.tables!.capex!.version).toBe("Major redevelopment");
    expect(asked[1]!.mix.tables!.capex!.rows.length).toBeGreaterThan(0);
    expect(problems).toEqual([
      "Question 3: change something, or remove the question",
      `Question 4: CPI "lots" is not a number of percentage points`,
    ]);
    // An automatic name already taken is numbered ("Traffic −10% (2)" above); a typed name used twice is a problem.
    const twice = { questions: [{ ...blankQuestion(1), name: "Same", wacc: "1" }, { ...blankQuestion(2), name: "Same", cpi: "1" }], nextId: 3 };
    expect(askedQuestions(raw, "Minimal capex", "", twice).problems).toEqual([`Questions need different names: "Same" is used twice`]);
    // A ready-made question clicked twice is added once.
    const once = { questions: [PRESETS[0]!.make(1)], nextId: 2 };
    expect(newQuestions(once, [PRESETS[0]!.make(2), PRESETS[1]!.make(3)]).map((q) => describeQuestion(q))).toEqual([PRESETS[1]!.label]);
    expect(describeQuestion({ ...blankQuestion(1), wacc: "-0.5", scale: { capex: "20" } })).toBe("Capex +20% · WACC −0.5 pt");
    expect(PRESETS.map((p) => describeQuestion(p.make(1)))).toEqual(PRESETS.map((p) => p.label));
    expect(askedQuestions(raw, "Minimal capex", "", emptyWhatIf()).asked).toEqual([]);
  });
});

describe("what-if results", () => {
  it("runs the version then each question, and nothing without questions (covers GRA-SANDBOX-001)", () => {
    expect(whatIfRuns("Base", [])).toBeNull();
    expect(whatIfRuns("Base", [{ name: "Q", mix: { base: "Other", shift: { wacc: "0.01" } } }])).toEqual([
      { base: "Base", label: "Base" },
      { base: "Base", label: "Q", shift: { wacc: "0.01" } },
    ]);
  });

  const prices = (rows: [string, string, string, string, string][]) => ({ name: "prices", columns: [], rows: rows.map(([Period, FY, Charge, Price, Revenue]) => ({ Period, FY, Charge, Basis: "Passengers", Price, Revenue })) }) as unknown as Table;
  const avg = (rows: [string, string, string][]) => ({ name: "average_price", columns: [], rows: rows.map(([FY, a, p]) => ({ FY, "Average price": a, Passengers: p })) }) as unknown as Table;
  const capex = (rows: [string, string | null, string, string][]) => ({ name: "input:capex", columns: [], rows: rows.map(([Date, c, g, Amount]) => ({ Date, "Commissioning date": c, "Class group": g, Amount })) }) as unknown as Table;
  const base = {
    prices: prices([["P1", "FY2028", "Pax", "10", "100"], ["P1", "FY2029", "Pax", "11", "110"], ["P2", "FY2030", "Pax", "12", "120"]]),
    average_price: avg([["FY2028", "10", "10000"], ["FY2029", "11", "10000"], ["FY2030", "12", "10000"]]),
    "input:capex": capex([["2026-07-01", "2027-06-30", "Land", "5"], ["2027-07-01", "2028-06-30", "Buildings", "7"], ["2028-07-01", null, "Buildings", "3"], ["2029-07-01", "2030-06-30", "Land", "2"], ["2030-07-01", "2031-06-30", "Land", "1"]]),
  };
  const q = {
    prices: prices([["P1", "FY2028", "Pax", "11", "121"], ["P2", "FY2029", "Pax", "12", "132"], ["P2", "FY2030", "Pax", "13", "143"]]),
    average_price: avg([["FY2028", "11", "11000"], ["FY2029", "12", "11000"], ["FY2030", "13", "11000"]]),
  };

  it("charts the average price per passenger of every run (covers GRA-SANDBOX-002)", () => {
    const d = whatIfLines(["Base", "Q"], [base, { average_price: avg([["FY2029", "12", "1"]]) }]);
    expect(d.categories).toEqual(["FY2028", "FY2029", "FY2030"]);
    expect(d.series.map((s) => s.values)).toEqual([["10", "11", "12"], [null, "12", null]]);
  });

  it("sums revenue, passengers, revenue per passenger and assets commissioned by each run's own periods (covers GRA-SANDBOX-003)", () => {
    expect(runPeriods(base)).toEqual([{ name: "P1", first: 2028, last: 2029 }, { name: "P2", first: 2030, last: 2030 }]);
    const s = periodSummary(["Base", "Q"], [base, q], 6);
    expect(s.periods).toEqual(["P1", "P2"]);
    expect(s.rows[0]!.cells[0]).toEqual({ years: "FY2028-FY2029", revenue: "210", passengers: "20000", perPassenger: "10.5", commissioned: "10" });
    expect(s.rows[0]!.cells[1]).toEqual({ years: "FY2030-FY2030", revenue: "120", passengers: "10000", perPassenger: "12", commissioned: "2" });
    expect(s.rows[1]!.cells[0]).toMatchObject({ years: "FY2028-FY2028", revenue: "121", perPassenger: "11", commissioned: "0" });
    expect(s.rows[1]!.cells[1]).toMatchObject({ years: "FY2029-FY2030", revenue: "275", passengers: "22000", perPassenger: "12.5" });
    expect(change("10", "11")).toBe("0.1");
    expect(change("0", "1")).toBeNull();
    expect(change(null, "1")).toBeNull();
  });

  it("gives each charge's price at each period's start, and assets commissioned by class group and period (covers GRA-SANDBOX-004)", () => {
    const c = chargePrices(["Base", "Q"], [base, q]);
    expect(c.rows).toEqual([
      { charge: "Pax", basis: "Passengers", name: "Base", values: ["10", "12"] },
      { charge: "Pax", basis: "Passengers", name: "Q", values: ["11", "12"] },
    ]);
    const t = commissionedTable(base, 6);
    expect(t.columns).toEqual(["Before P1", "P1 (FY2028-FY2029)", "P2 (FY2030-FY2030)", "After P2"]);
    expect(t.rows).toEqual([
      { name: "Buildings", values: ["0", "10", "0", "0"] },
      { name: "Land", values: ["5", "0", "2", "1"] },
      { name: "Total", values: ["5", "10", "2", "1"] },
    ]);
  });

  it("ranks each question's move on the version for a period and measure (covers GRA-SANDBOX-005)", () => {
    const s = periodSummary(["Base", "Q", "R"], [base, q, { prices: prices([["P1", "FY2028", "Pax", "9", "90"]]), average_price: avg([["FY2028", "9", "10000"]]) }], 6);
    const d = impactData(s, "P1", "perPassenger", "$ per passenger");
    expect(d.categories).toEqual(["R", "Q"]);
    expect(d.series[0]!.values).toEqual(["-1.5", "0.5"]);
    const e = impactData(s, "P2", "revenue", "$000");
    expect(e.categories).toEqual(["Q"]);
    expect(e.series[0]!.values).toEqual(["155"]);
    expect(impactData(s, "P9", "revenue", "$000").categories).toEqual([]);
  });

  it("prices Ridgeway questions: less traffic, a bigger capital plan and a higher WACC raise revenue per passenger", async () => {
    const draft: WhatIfDraft = {
      questions: [
        { ...blankQuestion(1), scale: { traffic: "-10" } },
        { ...blankQuestion(2), from: { capex: "Major redevelopment" } },
        { ...blankQuestion(3), wacc: "1" },
      ],
      nextId: 4,
    };
    const { asked, problems } = askedQuestions(raw, "Minimal capex", "", draft);
    expect(problems).toEqual([]);
    const runs = whatIfRuns("Minimal capex", asked)!;
    const res = await runMixes(model, runs);
    const labels = runs.map((r) => String(r.label));
    const s = periodSummary(labels, res, Number(model.settings.yearEndMonth ?? 6));
    const per = (row: number) => s.rows[row]!.cells.map((c) => (c?.perPassenger ? Number(c.perPassenger) : null));
    const last = s.periods.length - 1;
    for (const row of [1, 2, 3]) expect(per(row)[last]!).toBeGreaterThan(per(0)[last]!);
    const built = (row: number) => Number(commissionedTable(res[row], 6).rows.at(-1)!.values.reduce((a, v) => a + Number(v), 0));
    expect(built(2)).toBeGreaterThan(built(0));
  }, 60000);
});

describe("questions that build on each other", () => {
  it("merges each question's changes with every earlier one's: % compound, points add, a later swap replaces (covers UI-SANDBOX-008)", () => {
    const q = (name: string, mix: RunMix) => ({ name, mix });
    const out = cumulativeQuestions([
      q("a", { base: "V", shift: { traffic: "-0.1", wacc: "0.01" } }),
      q("b", { base: "V", shift: { traffic: "0.1", wacc: "0.005" }, capex: [{ column: "Group", name: "Terminal", remove: true }] }),
      q("c", { base: "V", tables: { traffic: { version: "High", rows: [] } }, pricing: { pricingPeriods: "2027-2031" } }),
    ]);
    expect(out.map((x) => x.name)).toEqual(["a", "b", "c"]);
    expect(out[0]!.mix).toEqual({ base: "V", shift: { traffic: "-0.1", wacc: "0.01" } });
    expect(out[1]!.mix.shift).toEqual({ traffic: "-0.01", wacc: "0.015" });
    expect(out[1]!.mix.capex).toHaveLength(1);
    expect(out[2]!.mix.shift).toEqual({ wacc: "0.015" });
    expect(out[2]!.mix.tables!.traffic!.version).toBe("High");
    expect(out[2]!.mix.capex).toHaveLength(1);
    expect(out[2]!.mix.pricing).toEqual({ pricingPeriods: "2027-2031" });
  });

  it("on Ridgeway, three cumulative questions give a price grid with steps and a waterfall that adds to the last question (covers GRA-SANDBOX-006, GRA-SANDBOX-007)", async () => {
    const draft: WhatIfDraft = {
      questions: [
        { ...blankQuestion(1), scale: { traffic: "-10" } },
        { ...blankQuestion(2), from: { capex: "Major redevelopment" } },
        { ...blankQuestion(3), wacc: "1" },
      ],
      nextId: 4,
      cumulative: true,
    };
    const { asked } = askedQuestions(raw, "Minimal capex", "", draft);
    const runs = whatIfRuns("Minimal capex", cumulativeQuestions(asked))!;
    const res = await runMixes(model, runs);
    const labels = runs.map((r) => String(r.label));
    const grid = chargeYearGrid(labels, res, true);
    const charge = grid.lines[0]!.charge;
    const at = grid.years.length - 1;
    const price = (name: string) => Number(grid.lines.find((l) => l.charge === charge && l.name === name && l.kind === "price")!.values[at]);
    const step = (name: string) => Number(grid.lines.find((l) => l.charge === charge && l.name === name && l.kind === "difference")!.values[at]);
    expect(price(labels[3]!)).toBeCloseTo(price(labels[0]!) + step(labels[1]!) + step(labels[2]!) + step(labels[3]!), 9);
    // Against the version (not cumulative) the difference row is the question less the version.
    const flat = chargeYearGrid(labels, res, false);
    expect(Number(flat.lines.find((l) => l.charge === charge && l.name === labels[2] && l.kind === "difference")!.values[at])).toBeCloseTo(price(labels[2]!) - price(labels[0]!), 9);
    const s = periodSummary(labels, res, 6);
    const period = s.periods.at(-1)!;
    const w = cumulativeSteps(s, period, "revenue", "$000")!;
    expect(w.categories).toHaveLength(5);
    const total = (j: number) => Number(w.series[0]!.values[j]);
    const steps = [1, 2, 3].reduce((t, j) => t + Number(w.series[1]!.values[j] ?? w.series[2]!.values[j]), 0);
    expect(total(0) + steps).toBeCloseTo(total(4), 6);
    expect(total(4)).toBeCloseTo(Number(s.rows[3]!.cells[s.periods.indexOf(period)]!.revenue), 9);
  }, 60000);
});

describe("what-if on a named input", () => {
  it("sets a class life, a project's own life and a commissioning year on the run's inputs (covers CALC-NAMED-001)", () => {
    const mixed = mixState(model, { base: "Major redevelopment" }, "Q");
    const ds = mixed.datasets;
    const project = String(ds.capex!.rows.find((r) => r.Project && String(r["Asset class"]) === "Runway")!.Project);
    const out = applyNamed(ds, [
      { kind: "classLife", assetClass: "Buildings", years: 30 },
      { kind: "projectLife", project, years: 45 },
      { kind: "commissioning", project, fy: 2040 },
    ], 6);
    expect(out.asset_classes!.rows.find((r) => r["Asset class"] === "Buildings")!["Life years"]).toBe(30);
    expect(out.asset_classes!.rows.some((r) => r["Asset class"] === "Runway (45 years)" && Number(r["Life years"]) === 45)).toBe(true);
    const before = ds.capex!.rows.filter((x) => x.Project === project);
    out.capex!.rows.filter((x) => x.Project === project).forEach((r, i) => {
      expect(r["Asset class"]).toBe(`${String(before[i]!["Asset class"])} (45 years)`);
      expect(r["Commissioning date"]).toBe("2040-06-30");
    });
    expect(() => applyNamed(ds, [{ kind: "classLife", assetClass: "Moon base", years: 30 }], 6)).toThrow(/no asset class called "Moon base"/);
    expect(() => applyNamed(ds, [{ kind: "commissioning", project, fy: 2000 }], 6)).toThrow(/spends in FY/);
    expect(mixLabel({ base: "V", named: [{ kind: "classLife", assetClass: "Buildings", years: 30 }] })).toBe("V + Buildings over 30 years");
  });

  it("on Ridgeway, \"Asset beta 0.60\" and \"Buildings over 30 years\" run as questions and name themselves (covers UI-SANDBOX-009)", async () => {
    const w = versionWaccInputs(raw, "Minimal capex")!;
    expect(w.implied).toBe(true);
    expect(Number(w.inputs.leverage)).toBe(0.4);
    const draft: WhatIfDraft = {
      questions: [
        { ...blankQuestion(1), named: [{ kind: "assetBeta", target: "", value: "0.60" }] },
        { ...blankQuestion(2), named: [{ kind: "classLife", target: "Buildings / Buildings", value: "30" }] },
        { ...blankQuestion(3), named: [{ kind: "leverage", target: "", value: "30%" }] },
      ],
      nextId: 4,
    };
    const { asked, problems } = askedQuestions(raw, "Minimal capex", "", draft);
    expect(problems).toEqual([]);
    expect(asked.map((a) => a.name)).toEqual(["Asset beta 0.60", "Buildings over 30 years", "Leverage 30%"]);
    expect(Number(asked[0]!.mix.shift!.wacc)).toBeLessThan(0);
    expect(asked[1]!.mix.named).toEqual([{ kind: "classLife", assetClass: "Buildings", classGroup: "Buildings", years: 30 }]);
    expect(asked[2]!.mix.switch).toEqual({ names: ["Leverage"], values: { Leverage: "0.3" } });
    const res = await runMixes(model, whatIfRuns("Minimal capex", asked)!);
    const avg = (i: number) => Number(res[i]!.average_price!.rows.at(-1)!["Average price"]);
    expect(avg(1)).toBeLessThan(avg(0));
    expect(avg(2)).not.toBe(avg(0));
    const bad = askedQuestions(raw, "Minimal capex", "", { questions: [{ ...blankQuestion(1), named: [{ kind: "projectLife", target: "", value: "30" }] }], nextId: 2 });
    expect(bad.problems[0]).toMatch(/pick the project/);
  }, 60000);
});

describe("sensitivities", () => {
  it("adds WACC, CPI, traffic, capex and opex down and up as questions, skipping ones already asked (covers UI-SANDBOX-005)", () => {
    const all = sensitivityQuestions(emptyWhatIf(), 1);
    expect(all.map((q) => describeQuestion(q))).toEqual(SENSITIVITIES.map((p) => p.label));
    expect(all.map((q) => q.id)).toEqual(all.map((_, i) => i + 1));
    const some = sensitivityQuestions({ questions: [{ ...blankQuestion(1), wacc: "1" }], nextId: 2 }, 2);
    expect(some.map((q) => describeQuestion(q))).not.toContain("WACC +1 pt");
    expect(some).toHaveLength(SENSITIVITIES.length - 1);
    const { asked, problems } = askedQuestions(raw, "Minimal capex", "", { questions: all, nextId: 11 });
    expect(problems).toEqual([]);
    expect(asked.find((a) => a.name === "Opex −10%")!.mix.shift).toEqual({ opex: "-0.1" });
  });
});

describe("what-if page", () => {
  it("draws the add-a-question buttons and each question's boxes (covers UI-SANDBOX-004)", () => {
    const draft: WhatIfDraft = { questions: [{ ...blankQuestion(1), scale: { traffic: "-10" } }], nextId: 2 };
    const html = renderToStaticMarkup(createElement(WhatIf, { model, raw, pick: { version: "Minimal capex", compare: null } as never, bar: null, results: {}, draft, setDraft: () => {} }));
    for (const words of ["+ Blank question", "+ Traffic −10%", "+ WACC +1 pt", "+ Every other traffic version", "+ Every other capex version", "Traffic version", "Capex ± %", "WACC ± points", "Pricing periods, growth by year"]) expect(html).toContain(words);
    expect(html).toContain('placeholder="Traffic −10%"');
  });
});
