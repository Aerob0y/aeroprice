/** What-if sandbox: growth rates, test projects, pricing period flags, all on unsaved mixed runs. */
import { describe, expect, it } from "vitest";
import { addTestProjects, growTraffic, testClassName, TEST_GROUP } from "../src/calc/sandbox.js";
import { mixState } from "../src/calc/versions.js";
import { mixLabel, type RunMix } from "../src/contracts/run.js";
import type { ModelState } from "../src/contracts/state.js";
import type { Table } from "../src/contracts/table.js";
import { createEngineHost, type MixesMessage, type WorkerMessage } from "../src/app/engineHost.js";
import { flagsFrom, flagsText, moveFlag, periodOf, setEnd, toggleFlag } from "../src/app/periodFlags.js";
import { blankTestRow, draftChanges, emptyDraft } from "../src/app/sandboxDraft.js";
import { emptySandbox, SANDBOX, SANDBOX_NO_TESTS, sandboxData, sandboxRuns } from "../src/graphing/sandbox.js";
import { southlakeState } from "./southlake.js";

const traffic = (rows: Record<string, unknown>[]): Table =>
  ({
    name: "traffic",
    columns: [
      { name: "Date", role: "date", type: "date" },
      { name: "Market", role: "dimension", type: "string" },
      { name: "Passengers", role: "fact", type: "integer" },
      { name: "Movements", role: "fact", type: "integer" },
    ],
    rows,
  }) as unknown as Table;

async function runMixes(model: ModelState, mixes: RunMix[]) {
  const messages: WorkerMessage[] = [];
  const handle = createEngineHost({ post: (m) => messages.push(m), pause: async () => {}, now: () => 0 });
  await handle({ type: "mix", id: 1, channel: "sandbox", model, mixes, nodes: ["average_price"] });
  const done = messages.at(-1) as MixesMessage;
  expect(done.error).toBeUndefined();
  return done.runs.map((r) => r.results);
}

describe("what-if traffic growth", () => {
  it("sets a year's growth, keeps later years' own growth from the new level, scales every row (covers CALC-SANDBOX-001)", () => {
    const t = traffic([
      { Date: "2026-01-01", Market: "D", Passengers: 600, Movements: 10 },
      { Date: "2026-03-01", Market: "I", Passengers: 400, Movements: 10 },
      { Date: "2027-01-01", Market: "D", Passengers: 660, Movements: 10 },
      { Date: "2027-03-01", Market: "I", Passengers: 440, Movements: 10 },
      { Date: "2028-01-01", Market: "D", Passengers: 1320, Movements: 10 },
    ]);
    // Year end June: FY2026, FY2027, FY2028. Own growth 10% then 20%.
    const out = growTraffic(t, [{ measure: "Passengers", fy: 2027, rate: "0.2" }], 6);
    expect(out.rows.map((r) => r.Passengers)).toEqual([600, 400, 720, 480, 1440]);
    expect(out.rows.map((r) => r.Movements)).toEqual([10, 10, 10, 10, 10]);
    expect(t.rows[2]!.Passengers).toBe(660);
    // A fall, rounded half up to whole passengers.
    expect(growTraffic(t, [{ measure: "Passengers", fy: 2028, rate: "-0.5" }], 6).rows[4]!.Passengers).toBe(550);
    expect(() => growTraffic(t, [{ measure: "Passengers", fy: 2026, rate: "0.1" }], 6)).toThrow(/no passengers in FY2025/);
    expect(() => growTraffic(t, [{ measure: "Passengers", fy: 2030, rate: "0.1" }], 6)).toThrow(/no passengers in FY2030/);
    expect(() => growTraffic(t, [{ measure: "Passengers", fy: 2027, rate: "-1.5" }], 6)).toThrow(/more than 100%/);
    expect(mixLabel({ base: "Base", growth: [{ measure: "Passengers", fy: 2028, rate: "0.05" }] })).toBe("Base + Passengers FY2028 +0.05");
  });
});

describe("test projects", () => {
  it("adds capex rows and a class copy with its own life, and refuses bad projects (covers CALC-SANDBOX-002)", () => {
    const state = southlakeState();
    const plain = mixState(state, { base: "Base" }, "Base");
    const test = { project: "New gates", classGroup: "Buildings", assetClass: "Buildings", lifeYears: 20, pool: "Floorplate", commissioningFY: 2030, spend: [{ fy: 2029, amount: "1000" }, { fy: 2030, amount: "2500.5" }] };
    const mixed = mixState(state, { base: "Base", testProjects: [test] }, "x");
    const added = mixed.datasets.capex!.rows.filter((r) => r.Group === TEST_GROUP);
    expect(added).toHaveLength(2);
    expect(added[0]).toMatchObject({ Version: "x", Date: "2028-07-01", Plan: "What-if", Stream: TEST_GROUP, Project: "New gates", "Class group": "Buildings", "Asset class": testClassName("Buildings", 20), Pool: "Floorplate", Amount: "1000", "Commissioning date": "2030-06-30" });
    expect(added[1]!.Amount).toBe("2500.5");
    expect(mixed.datasets.capex!.rows.length).toBe(plain.datasets.capex!.rows.length + 2);
    const cls = mixed.datasets.asset_classes!.rows.find((r) => r["Asset class"] === "Buildings (test, 20 years)");
    expect(cls).toMatchObject({ "Class group": "Buildings", "Life years": 20, Method: "Straight line" });
    // Without its own life it keeps the class; nothing is added to asset_classes.
    const same = addTestProjects(plain.datasets, [{ ...test, lifeYears: undefined as unknown as number }].map(({ lifeYears: _l, ...t }) => t), 6, "x");
    expect(same.asset_classes).toBe(plain.datasets.asset_classes);
    const project = String(plain.datasets.capex!.rows[0]!.Project);
    expect(() => addTestProjects(plain.datasets, [{ ...test, project }], 6, "x")).toThrow(/already a project/);
    expect(() => addTestProjects(plain.datasets, [test, test], 6, "x")).toThrow(/already a project/);
    expect(() => addTestProjects(plain.datasets, [{ ...test, assetClass: "Nope" }], 6, "x")).toThrow(/not in asset_classes/);
    expect(() => addTestProjects(plain.datasets, [{ ...test, commissioningFY: 2029 }], 6, "x")).toThrow(/after it is commissioned/);
    expect(() => addTestProjects(plain.datasets, [{ ...test, spend: [{ fy: 2029, amount: "-1" }] }], 6, "x")).toThrow(/below zero/);
  });
});

describe("sandbox runs", () => {
  it("asks for the version, the what-if and, with tests and other changes, the what-if without tests (covers GRA-SANDBOX-001)", () => {
    expect(sandboxRuns("Base", emptySandbox())).toBeNull();
    const test = { project: "T", classGroup: "Buildings", assetClass: "Buildings", commissioningFY: 2030, spend: [{ fy: 2030, amount: "10" }] };
    expect(sandboxRuns("Base", { ...emptySandbox(), testProjects: [test] })).toEqual([{ base: "Base", label: "Base" }, { base: "Base", label: SANDBOX, testProjects: [test] }]);
    const growth = [{ measure: "Passengers" as const, fy: 2029, rate: "0.1" }];
    const runs = sandboxRuns("Base", { pricingPeriods: "PSE4: FY2029-FY2032", growth, capex: [], testProjects: [test] })!;
    expect(runs).toHaveLength(3);
    expect(runs[1]).toEqual({ base: "Base", label: SANDBOX, pricing: { pricingPeriods: "PSE4: FY2029-FY2032" }, growth, testProjects: [test] });
    expect(runs[2]).toEqual({ base: "Base", label: SANDBOX_NO_TESTS, pricing: { pricingPeriods: "PSE4: FY2029-FY2032" }, growth });
  });

  it("charts both prices and gives the change and what the test projects add, on Southlake (covers GRA-SANDBOX-002)", async () => {
    const avg = (rows: [string, string | null][]) => ({ average_price: { name: "average_price", columns: [], rows: rows.map(([FY, v]) => ({ FY, "Average price": v })) } as unknown as Table });
    const c = { ...emptySandbox(), pricingPeriods: "P", testProjects: [{ project: "T", classGroup: "a", assetClass: "b", commissioningFY: 1, spend: [{ fy: 1, amount: "1" }] }] };
    const d = sandboxData("Base", c, [avg([["FY2028", "10"], ["FY2029", "11"]]), avg([["FY2029", "12.5"], ["FY2030", "13"]]), avg([["FY2029", "12"], ["FY2030", "12.25"]])]);
    expect(d.years).toEqual(["FY2028", "FY2029", "FY2030"]);
    expect(d.lines.series.map((s) => s.values)).toEqual([["10", "11", null], [null, "12.5", "13"]]);
    expect(d.rows).toEqual([{ name: "What-if less Base", values: [null, "1.5", null] }, { name: "Test projects add", values: [null, "0.5", "0.75"] }]);

    // Southlake: a test building raises the price per passenger; more passengers lower it.
    const state = southlakeState();
    const test = { project: "Test hall", classGroup: "Buildings", assetClass: "Buildings", lifeYears: 25, pool: "Floorplate", commissioningFY: 2028, spend: [{ fy: 2028, amount: "20000" }] };
    const runs = sandboxRuns("Base", { ...emptySandbox(), testProjects: [test] })!;
    const res = await runMixes(state, runs);
    const out = sandboxData("Base", { ...emptySandbox(), testProjects: [test] }, res);
    const added = out.rows[1]!.values.filter((v): v is string => v !== null);
    expect(added.length).toBeGreaterThan(0);
    expect(added.every((v) => Number(v) > 0)).toBe(true);
    const grow = { ...emptySandbox(), growth: [{ measure: "Passengers" as const, fy: 2028, rate: "0.5" }] };
    const g = sandboxData("Base", grow, await runMixes(state, sandboxRuns("Base", grow)!));
    expect(g.rows[0]!.values.filter((v): v is string => v !== null).some((v) => Number(v) < 0)).toBe(true);
  }, 30000);
});

describe("sandbox boxes", () => {
  it("turns typed boxes into changes, names boxes it cannot read, and keeps nothing in the model (covers UI-SANDBOX-001)", () => {
    const d = emptyDraft();
    d.growth.Passengers = { 2028: "5", 2029: "", 2030: "-2.5%" };
    d.growth.MCTOW = { 2028: "lots" };
    d.tests = [
      { ...blankTestRow("Buildings / Buildings", "Floorplate"), name: "Hall", life: "20", spend: { 2028: "1,000", 2029: "0" }, commissioned: "2029" },
      { ...blankTestRow("Buildings / Buildings"), name: "Empty" },
    ];
    const { changes, problems } = draftChanges(d, "PSE4: FY2028-FY2032");
    expect(changes.growth).toEqual([{ measure: "Passengers", fy: 2028, rate: "0.05" }, { measure: "Passengers", fy: 2030, rate: "-0.025" }]);
    expect(changes.testProjects).toEqual([{ project: "Hall", classGroup: "Buildings", assetClass: "Buildings", lifeYears: 20, pool: "Floorplate", commissioningFY: 2029, spend: [{ fy: 2028, amount: "1000" }] }]);
    expect(changes.pricingPeriods).toBeUndefined();
    expect(problems).toEqual([`MCTOW growth in FY2028: "lots" is not a percentage`]);
    d.periods = flagsFrom("PSE4: FY2028-FY2032");
    expect(draftChanges(d, "PSE4: FY2028-FY2032").changes.pricingPeriods).toBeUndefined();
    d.periods = moveFlag(d.periods, 2028, 2029);
    expect(draftChanges(d, "PSE4: FY2028-FY2032").changes.pricingPeriods).toBe("PSE4: FY2029-FY2032");
    d.tests = [{ ...blankTestRow("Buildings / Buildings"), name: "Late", spend: { 2030: "5" }, commissioned: "2029" }];
    expect(draftChanges(d, "").problems).toContain("Late: commissioned in FY2029, before its last spend in FY2030");
    // The draft is not part of the model or app state that is saved.
    expect(Object.keys(southlakeState())).toEqual(["datasets", "settings"]);
  });

  it("moves, adds and takes away period flags (covers UI-SANDBOX-002)", () => {
    const f = flagsFrom("PSE4: FY2028-FY2032");
    expect(f).toEqual({ names: ["PSE4"], starts: [2028], end: 2032 });
    const two = toggleFlag(f, 2030);
    expect(flagsText(two)).toBe("PSE4: FY2028-FY2029; PSE5: FY2030-FY2032");
    expect(flagsText(moveFlag(two, 2030, 2031))).toBe("PSE4: FY2028-FY2030; PSE5: FY2031-FY2032");
    expect(moveFlag(two, 2030, 2028)).toBe(two);
    expect(moveFlag(two, 2030, 2040)).toBe(two);
    expect(flagsText(toggleFlag(two, 2028))).toBe("PSE4: FY2030-FY2032");
    expect(toggleFlag(f, 2028)).toBe(f);
    expect(flagsText(toggleFlag(f, 2033))).toBe("PSE4: FY2028-FY2032; PSE5: FY2033-FY2037");
    expect(flagsText(setEnd(f, 2034))).toBe("PSE4: FY2028-FY2034");
    expect(setEnd(f, 2027)).toBe(f);
    expect([2027, 2028, 2032, 2033].map((y) => periodOf(f, y))).toEqual([-1, 0, 0, -1]);
  });
});
