/**
 * Decision summary (issue #33; docs/modules/graphing/spec.md GRA-DEC-SUM-001 to 003), on Southlake Regional: Board against Base differs in WACC, its capital plan and allocation rules.
 */
import { describe, expect, it } from "vitest";
import type { Table } from "../src/contracts/table.js";
import { modelNodes } from "../src/calc/registry.js";
import { Engine } from "../src/engine/engine.js";
import { createEngineHost, type MixesMessage, type WorkerMessage } from "../src/app/engineHost.js";
import { effectiveScenario } from "../src/calc/versions.js";
import type { ModelState } from "../src/contracts/state.js";
import { SUMMARY_DECISIONS, summaryChanges, summaryRows, summaryRuns, type PricingOf } from "../src/graphing/decisionSummary.js";
import { southlakeState } from "./southlake.js";

/** A version's pricing assumptions as its mixed runs take them; an unknown version has none. */
function pricingOf(model: ModelState): PricingOf {
  return (version) => {
    try {
      return Object.fromEntries(Object.entries(effectiveScenario(model, { base: version }).pricing).map(([k, c]) => [k, c.value]));
    } catch {
      return {};
    }
  };
}

const state = southlakeState();
const engine = new Engine(modelNodes(state.datasets));
engine.run(state);
const names = ["input:parameters", "input:traffic", "input:capex", "input:allocators", "average_price"];
const results: Record<string, Table> = Object.fromEntries(names.map((n) => [n, engine.result(n)]));
const pricing = pricingOf(state);

async function run(model: typeof state, mixes: ReturnType<typeof summaryRuns>) {
  const messages: WorkerMessage[] = [];
  const handle = createEngineHost({ post: (m) => messages.push(m), pause: async () => {}, now: () => 0 });
  await handle({ type: "mix", id: 1, channel: "summary", model, mixes: mixes.map((r) => r.mix), nodes: ["average_price"] });
  const done = messages.at(-1) as MixesMessage;
  expect(done.error).toBeUndefined();
  return done.runs.map((r) => r.results);
}

describe("decision summary", () => {
  it("lists every decision with both versions' settings and marks those that differ (covers GRA-DEC-SUM-001)", () => {
    const rows = summaryRows(results, pricing, "Board", "Base");
    expect(rows.map((r) => r.label)).toEqual(["Price escalation", "Tilt", "Asset profile", "Pricing periods", "Traffic forecast", "Capital plan", "WIP return", "Revaluation", "Allocation rules", "WACC"]);
    expect(rows.filter((r) => r.differs).map((r) => r.id)).toEqual(["capex", "allocators", "wacc"]);
    const row = (id: string) => rows.find((r) => r.id === id)!;
    expect(row("wacc").chosen).toMatch(/^WACC 0\.\d+/);
    expect(row("wacc").chosen).not.toBe(row("wacc").compared);
    expect(row("priceRise")).toMatchObject({ chosen: "none set", compared: "none set", differs: false });
    expect(row("priceEscalation")).toMatchObject({ chosen: "with CPI", differs: false });
    expect(row("capex").chosen).toMatch(/^Board's plan: \$[\d.]+m in all$/);
    expect(row("capex").compared).toMatch(/^Base's plan/);
    expect(row("traffic").chosen).toMatch(/^Board's forecast: [\d,]+ passengers in FY\d{4}$/);
    // Data set alike reads the same in both columns.
    expect(row("traffic").compared).toBe(row("traffic").chosen);
    // The tilt differs between Base and "Tilt -2%".
    expect(summaryRows(results, pricing, "Tilt -2%", "Base").find((r) => r.id === "priceRise")).toMatchObject({ chosen: "Tilt -0.02", compared: "none set", differs: true });
    // A saved scenario sets a pricing assumption per version.
    const withScenario = { ...state, scenarios: { Board: { pricing: { priceEscalation: "Flat" as const } } } };
    expect(summaryRows(results, pricingOf(withScenario), "Board", "Base").find((r) => r.id === "priceEscalation")).toMatchObject({ chosen: "flat (no CPI)", compared: "with CPI", differs: true });
    // No compared-with version: settings only.
    expect(summaryRows(results, pricing, "Board", null).every((r) => !r.differs && r.compared === "")).toBe(true);
  });

  it("runs the chosen version, one run per differing decision, then the compared-with version (covers GRA-DEC-SUM-002)", () => {
    const rows = summaryRows(results, pricing, "Board", "Base");
    expect(summaryRuns(rows, pricing, "Board", "Base")).toEqual([
      { id: "chosen", mix: { base: "Board", label: "Board" } },
      { id: "capex", mix: { base: "Board", label: "Board with capital plan from Base", from: { capex: "Base" } } },
      { id: "allocators", mix: { base: "Board", label: "Board with allocation rules from Base", from: { allocators: "Base" } } },
      { id: "wacc", mix: { base: "Board", label: "Board with wacc from Base", switch: { names: ["WACC"], from: "Base" } } },
      { id: "compared", mix: { base: "Base", label: "Base" } },
    ]);
    // Board saves flat prices; the run takes Base's CPI escalation as an override.
    const withScenario = { ...state, scenarios: { Board: { pricing: { priceEscalation: "Flat" as const } } } };
    const p = pricingOf(withScenario);
    const runs = summaryRuns(summaryRows(results, p, "Board", "Base"), p, "Board", "Base");
    expect(runs.find((r) => r.id === "priceEscalation")!.mix).toEqual({ base: "Board", label: "Board with price escalation from Base", pricing: { priceEscalation: "CPI" } });
    expect(SUMMARY_DECISIONS).toHaveLength(10);
  });

  it("gives each decision's change in price, adding exactly to the whole change (covers GRA-DEC-SUM-003)", async () => {
    const rows = summaryRows(results, pricing, "Board", "Base");
    const runs = summaryRuns(rows, pricing, "Board", "Base");
    const out = await run(state, runs);
    const fy = String(out[0]!.average_price!.rows.find((r) => r["Average price"] !== null && r.Period)!.FY);
    const s = summaryChanges(runs, out, fy);
    const price = (i: number) => String(out[i]!.average_price!.rows.find((r) => String(r.FY) === fy)!["Average price"]);
    expect(s.chosenPrice).toBe(price(0));
    expect(s.comparedPrice).toBe(price(runs.length - 1));
    // Board's lower WACC takes from its price.
    expect(Number(s.changes.wacc)).toBeLessThan(0);
    expect(Object.keys(s.changes).sort()).toEqual(["allocators", "capex", "wacc"]);
    const sum = [s.changes.capex!, s.changes.allocators!, s.changes.wacc!, s.other].reduce((t, v) => t + Number(v), 0);
    expect(sum).toBeCloseTo(Number(s.total), 10);
    expect(() => summaryChanges(runs, out.slice(1), fy)).toThrow(/one result per run/);
  }, 120_000);
});
