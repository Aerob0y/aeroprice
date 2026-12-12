/** Price effect of each capex project or group, ranked (issue #53, catalogue C32). */
import DecimalBase from "decimal.js";
import { describe, expect, it } from "vitest";
import { createEngineHost, type MixesMessage, type WorkerMessage } from "../src/app/engineHost.js";
import { bundledAppState } from "../src/app/southlake.js";
import { topic } from "../src/app/story.js";
import { mixState } from "../src/calc/versions.js";
import { mixLabel, type RunMix } from "../src/contracts/run.js";
import type { ModelState } from "../src/contracts/state.js";
import { capexEffects, effectRuns, EFFECT_SERIES, INTERACTION, rankedEffects, type CapexEffects } from "../src/graphing/capexEffect.js";
import { capexTargets } from "../src/graphing/capexWhatIf.js";
import { toModelState } from "../src/state/app.js";

const Exact = DecimalBase.clone({ precision: 80 });

async function runMixes(model: ModelState, mixes: RunMix[]) {
  const messages: WorkerMessage[] = [];
  const handle = createEngineHost({ post: (m) => messages.push(m), pause: async () => {}, now: () => 0 });
  await handle({ type: "mix", id: 1, channel: "capex-effect", model, mixes, nodes: ["average_price"] });
  const done = messages.at(-1) as MixesMessage;
  expect(done.error).toBeUndefined();
  return done.runs.map((r) => r.results);
}

describe("capex price effect runs and ranking", () => {
  it("asks for the version, the version without all, then without each (covers GRA-EFFECT-001)", () => {
    expect(effectRuns("Board", "Group", []).length).toBe(0);
    expect(effectRuns("Board", "Group", ["Airfield", "Terminal"]).map(mixLabel)).toEqual([
      "Board",
      "Board + Airfield removed + Terminal removed",
      "Board + Airfield removed",
      "Board + Terminal removed",
    ]);
    expect(effectRuns("Board", "Project", ["P1"])[2]).toEqual({ base: "Board", capex: [{ column: "Project", name: "P1", remove: true }] });
  });

  it("ranks effects and adds an interaction bar that closes to the whole plan (covers GRA-EFFECT-002)", () => {
    const e: CapexEffects = { years: ["FY2030"], own: ["10"], items: [{ name: "B", values: ["1.4"] }, { name: "A", values: ["1.4"] }, { name: "C", values: ["-0.2"] }, { name: "D", values: ["3"] }], total: ["5.7"], interaction: ["0.1"] };
    const d = rankedEffects(e, "FY2030");
    expect(d.categories).toEqual(["D", "A", "B", "C", INTERACTION]);
    expect(d.series[0]!.name).toBe(EFFECT_SERIES);
    expect(d.series[0]!.values).toEqual(["3", "1.4", "1.4", "-0.2", "0.1"]);
    expect(rankedEffects({ ...e, interaction: ["0"] }, "FY2030").categories).not.toContain(INTERACTION);
    expect(() => rankedEffects(e, "FY2040")).toThrow(/FY2040/);
  });
});

describe("capex price effect on Southlake and the demonstration airports", () => {
  const cases = [
    ["southlake", "Board", "Group"],
    ["southlake", "Base", "Project"],
    ["ridgeway", "Major redevelopment", "Group"],
    ["portcalder", "Major redevelopment", "Group"],
  ] as const;
  for (const [id, version, level] of cases) {
    it(`ranks ${id} ${version} by ${level.toLowerCase()}, effects and interaction adding to the whole plan (covers GRA-EFFECT-001, GRA-EFFECT-002)`, async () => {
      const { model } = toModelState(bundledAppState(id));
      const targets = capexTargets(mixState(model, { base: version }, version).datasets.capex, version);
      const names = level === "Group" ? targets.groups : targets.projects;
      expect(names.length).toBeGreaterThan(1);
      const results = await runMixes(model, effectRuns(version, level, names));
      const e = capexEffects(version, names, results);
      expect(e.items.map((i) => i.name)).toEqual(names);
      e.years.forEach((_, j) => {
        // Exact closure: single effects plus interaction are the whole plan's effect.
        const sum = e.items.reduce((s, it) => s.plus(it.values[j]!), new Exact(e.interaction[j]!));
        expect(sum.eq(e.total[j]!)).toBe(true);
      });
      // Capex adds to the price somewhere.
      expect(e.total.some((t) => new Exact(t).gt(0))).toBe(true);
      const fy = e.years.find((_, j) => !new Exact(e.total[j]!).isZero())!;
      const d = rankedEffects(e, fy);
      const vals = d.series[0]!.values.filter((_, i) => d.categories[i] !== INTERACTION).map((v) => new Exact(v!));
      vals.slice(1).forEach((v, i) => expect(v.lte(vals[i]!)).toBe(true));
      const bars = d.series[0]!.values.reduce((s, v) => s.plus(v!), new Exact(0));
      expect(bars.eq(e.total[e.years.indexOf(fy)]!)).toBe(true);
    }, 120_000);
  }
});

describe("capex price effect step", () => {
  it("sits on the Capex tab just before What if (covers UI-CAPEX-EFFECT-001)", () => {
    const steps = topic("capex").steps;
    const i = steps.findIndex((s) => s.short === "Price effect");
    expect(steps[i]!.chart).toEqual({ kind: "view", name: "capexEffect" });
    expect(steps[i + 1]!.short).toBe("What if");
  });
});
