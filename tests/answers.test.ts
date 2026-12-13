/**
 * One-line answers and the chain strip (docs/modules/ui/spec.md UI-STORY-010, UI-CHAIN-001), on Southlake Regional.
 */
import { describe, expect, it } from "vitest";
import type { Table } from "../src/contracts/table.js";
import { Decimal } from "../src/calc/decimal.js";
import { modelNodes } from "../src/calc/registry.js";
import { Engine } from "../src/engine/engine.js";
import { chainFigures, chainHeading, chainStrip, count, growthAYear, money000, showsChainStrip, stepAnswer } from "../src/app/answers.js";
import { topic, TOPICS } from "../src/app/story.js";
import { southlakeState } from "./southlake.js";

const state = southlakeState();
const engine = new Engine(modelNodes(state.datasets));
engine.run(state);
const results: Record<string, Table> = {};
for (const n of modelNodes(state.datasets)) if (n.id !== "allocated:asset_roll") results[n.id] = engine.result(n.id);

const step = (t: Parameters<typeof topic>[0], short: string) => topic(t).steps.find((s) => s.short === short)!.chart;
const base = { version: "Base", baseline: null };
const vsBase = { version: "High pax", baseline: "Base" };

describe("one-line answers", () => {
  it("formats money, counts and growth without the locale (covers UI-STORY-010)", () => {
    expect(money000(new Decimal("8819.3"))).toBe("$8.8m");
    expect(money000(new Decimal("1250000"))).toBe("$1.25bn");
    expect(money000(new Decimal("950"))).toBe("$950k");
    expect(money000(new Decimal("12345.6"))).toBe("$12.3m");
    expect(money000(new Decimal("1234567.8"))).toBe("$1.23bn");
    expect(count(new Decimal("2780850"))).toBe("2.78 million");
    expect(count(new Decimal("41234"))).toBe("41.2 thousand");
    expect(growthAYear(new Decimal(100), new Decimal(121), 2)!.toFixed(4)).toBe("0.1000");
    expect(growthAYear(new Decimal(0), new Decimal(121), 2)).toBeNull();
  });

  it("answers each step from the chosen version's results (covers UI-STORY-010)", () => {
    expect(stepAnswer(step("traffic", "Passenger forecast"), results, base)).toBe("Passengers grow from 2.70 million in FY2026 to 3.37 million in FY2032, 3.8% a year.");
    expect(stepAnswer(step("traffic", "Movements"), results, base)).toMatch(/^Aircraft movements grow from [\d.]+ thousand in FY2026 to [\d.]+ thousand in FY2032, [\d.]+% a year\.$/);
    expect(stepAnswer(step("capex", "Big projects"), results, base)).toBe("The largest project is 1.1.01 Terminal expansion stage 1, $48.0m.");
    expect(stepAnswer(step("capex", "Investment"), results, base)).toMatch(/^\$[\d.]+m of capex over FY2027 to FY2031, the most in Terminal \(\$[\d.]+m\)\.$/);
    expect(stepAnswer(step("opex", "Opex Allocations"), results, base)).toMatch(/^Airlines pay for [\d.]+% of opex in FY2032\.$/);
    expect(stepAnswer(step("prices", "Per passenger"), results, base)).toBe("The average price per passenger grows from $3.08 in FY2028 to $3.68 in FY2032, 4.5% a year.");
    expect(stepAnswer(step("revenue", "Revenue needed"), results, base)).toMatch(/^Revenue required grows from .* a year; [a-z ]+ is the largest part, [\d.]+%\.$/);
    expect(stepAnswer(step("assets", "Roll-forward"), results, base)).toMatch(/^The priced asset base grows from \$[\d.]+m at the start of FY2026 to \$[\d.]+m at the end of FY2032, [\d.]+% a year\.$/);
    // Every answer is one sentence.
    for (const t of TOPICS) for (const s of t.steps) {
      const a = stepAnswer(s.chart, results, vsBase);
      if (a) expect(a).toMatch(/^[^.]*(\.\d[^.]*)*\.$/);
    }
  });

  it("compares with the compared-with version only when there is one (covers UI-STORY-010)", () => {
    expect(stepAnswer(step("traffic", "Change by market"), results, base)).toBeNull();
    expect(stepAnswer(step("traffic", "Change by market"), results, vsBase)).toMatch(/^High pax has [\d.]+% more passengers than Base over FY2026 to FY2032\.$/);
    expect(stepAnswer(step("options", "Side by side"), results, vsBase)).toMatch(/^In FY2032 High pax's average price per passenger is \$[\d.]+, \$[\d.]+ \([\d.]+%\) below Base's\.$/);
  });

  it("gives no answer for decision steps, calculators, what-ifs or missing results (covers UI-STORY-010)", () => {
    for (const t of TOPICS) for (const s of t.steps) if (s.chart.kind === "decision" || s.chart.kind === "summary") expect(stepAnswer(s.chart, results, base)).toBeNull();
    expect(stepAnswer(step("capex", "What if"), results, base)).toBeNull();
    expect(stepAnswer(step("revenue", "WACC calculator"), results, base)).toBeNull();
    expect(stepAnswer(step("traffic", "Passenger forecast"), {}, base)).toBeNull();
    expect(stepAnswer(step("traffic", "Passenger forecast"), results, { version: "Nope", baseline: null })).toBeNull();
  });
});

describe("chain strip", () => {
  it("shows the first pricing period's asset base, revenue required and price per passenger (covers UI-CHAIN-001)", () => {
    const f = chainFigures(results, "Base")!;
    expect(chainHeading(f)).toBe("Base · PSE4, FY2028 to FY2032");
    const priced = new Set(results.prices!.rows.map((r) => String(r.Recovers)));
    const blocks = results.building_blocks!.rows.filter((r) => r.Version === "Base" && priced.has(String(r["End point"])));
    const sum = (rows: typeof blocks, m: string) => rows.reduce((s, r) => s.plus(String(r[m])), new Decimal(0));
    const fys = ["FY2028", "FY2029", "FY2030", "FY2031", "FY2032"];
    expect(f.assetBase.eq(sum(blocks.filter((r) => r.FY === "FY2028"), "Opening asset value"))).toBe(true);
    expect(f.revenue.eq(sum(blocks.filter((r) => fys.includes(String(r.FY))), "Revenue requirement"))).toBe(true);
    const avg = results.average_price!.rows.filter((r) => r.Version === "Base" && r.Period === "PSE4");
    expect(f.perPassenger.eq(sum(avg, "Revenue").times(1000).div(sum(avg, "Passengers")))).toBe(true);
    const strip = chainStrip(f);
    expect(strip.map((x) => x.label)).toEqual(["Asset base", "Revenue required", "Per passenger"]);
    expect(strip.map((x) => x.tab)).toEqual(["st:assets:2", "st:revenue:1", "st:prices:2"]);
    expect(strip[2]!.value).toBe("$3.40");
    // Each figure's step exists.
    expect(topic("assets").steps[1]!.short).toBe("Roll-forward");
    expect(topic("revenue").steps[0]!.short).toBe("Revenue needed");
    expect(topic("prices").steps[1]!.short).toBe("Per passenger");
  });

  it("shows on chart pages only, and not without prices (covers UI-CHAIN-001)", () => {
    for (const t of ["overview", "flow", "keycharts", "whatif", "st:traffic:1", "ds:prices"]) expect(showsChainStrip(t)).toBe(true);
    for (const t of ["start", "about", "data", "settings", "audit"]) expect(showsChainStrip(t)).toBe(false);
    expect(chainFigures(results, "Nope")).toBeNull();
    expect(chainFigures({}, "Base")).toBeNull();
  });
});
