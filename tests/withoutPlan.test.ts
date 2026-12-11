/** Prices with and without the capital plan (issue #39, catalogue C33). */
import DecimalBase from "decimal.js";
import { describe, expect, it } from "vitest";
import { createEngineHost, type MixesMessage, type WorkerMessage } from "../src/app/engineHost.js";
import { bundledAppState } from "../src/app/southlake.js";
import { topic } from "../src/app/story.js";
import { mixState } from "../src/calc/versions.js";
import { mixLabel, type RunMix } from "../src/contracts/run.js";
import type { ModelState } from "../src/contracts/state.js";
import type { Table } from "../src/contracts/table.js";
import { capexEffects, effectRuns } from "../src/graphing/capexEffect.js";
import { capexTargets } from "../src/graphing/capexWhatIf.js";
import { wholePlanEdits, withoutPlanData, withoutPlanRuns, WITHOUT_PLAN } from "../src/graphing/withoutPlan.js";
import { toModelState } from "../src/state/app.js";

const Exact = DecimalBase.clone({ precision: 80 });

async function runMixes(model: ModelState, mixes: RunMix[]) {
  const messages: WorkerMessage[] = [];
  const handle = createEngineHost({ post: (m) => messages.push(m), pause: async () => {}, now: () => 0 });
  await handle({ type: "mix", id: 1, channel: "without-plan", model, mixes, nodes: ["average_price"] });
  const done = messages.at(-1) as MixesMessage;
  expect(done.error).toBeUndefined();
  return done.runs.map((r) => r.results);
}

const capexTable = (rows: Record<string, string | null>[]): Table =>
  ({ columns: ["Version", "Group", "Project", "Amount"].map((name) => ({ name })), rows }) as unknown as Table;

describe("without the capital plan: runs", () => {
  it("removes every group, then projects with no group, for the chosen version only (covers GRA-NOPLAN-001)", () => {
    const t = capexTable([
      { Version: "Board", Group: "Terminal", Project: "T1", Amount: "1" },
      { Version: "Board", Group: "Airfield", Project: "A1", Amount: "1" },
      { Version: "Board", Group: null, Project: "Loose", Amount: "1" },
      { Version: "Base", Group: "Roads", Project: "R1", Amount: "1" },
    ]);
    const edits = wholePlanEdits(t, "Board");
    expect(withoutPlanRuns("Board", edits).map(mixLabel)).toEqual(["Board", "Board + Airfield removed + Terminal removed + Loose removed"]);
    expect(wholePlanEdits(undefined, "Board")).toEqual([]);
    expect(withoutPlanRuns("Board", [])).toEqual([]);
  });

});

describe("without the capital plan on Southlake and the demonstration airports", () => {
  const cases = [
    ["southlake", "Board"],
    ["ridgeway", "Major redevelopment"],
    ["portcalder", "Major redevelopment"],
  ] as const;
  for (const [id, version] of cases) {
    it(`prices ${id} ${version} with and without its plan, the gap matching the price effect's whole plan (covers GRA-NOPLAN-001, GRA-NOPLAN-002)`, async () => {
      const { model } = toModelState(bundledAppState(id));
      const capex = mixState(model, { base: version }, version).datasets.capex;
      const edits = wholePlanEdits(capex, version);
      const runs = withoutPlanRuns(version, edits);
      const groups = capexTargets(capex, version).groups;
      // Every bundled row has a group, so this is the price effect view's "without all" run.
      expect(runs).toEqual(effectRuns(version, "Group", groups).slice(0, 2));
      const d = withoutPlanData(version, await runMixes(model, runs));
      expect(d.lines.series.map((s) => s.name)).toEqual([version, WITHOUT_PLAN]);
      d.added.forEach((a, j) => {
        const own = new Exact(d.lines.series[0]!.values[j]!);
        const without = new Exact(d.lines.series[1]!.values[j]!);
        expect(own.minus(without).eq(a.value)).toBe(true);
      });
      expect(d.added.some((a) => new Exact(a.value).gt(0))).toBe(true);
    }, 120_000);
  }

  it("matches the price effect view's whole plan for Southlake Board (covers GRA-NOPLAN-002)", async () => {
    const { model } = toModelState(bundledAppState("southlake"));
    const capex = mixState(model, { base: "Board" }, "Board").datasets.capex;
    const groups = capexTargets(capex, "Board").groups;
    const results = await runMixes(model, effectRuns("Board", "Group", groups));
    const e = capexEffects("Board", groups, results);
    const d = withoutPlanData("Board", results.slice(0, 2));
    expect(d.added.map((a) => a.value)).toEqual(e.total.map((t) => new Exact(t).toString()));
  }, 120_000);
});

describe("without the capital plan step", () => {
  it("sits on the Options tab just before Sensitivities (covers UI-STORY-007)", () => {
    const steps = topic("options").steps;
    const i = steps.findIndex((s) => s.short === "Without capex");
    expect(steps[i]!.question).toBe("What would prices be without the capital plan?");
    expect(steps[i]!.chart).toEqual({ kind: "view", name: "withoutPlan" });
    expect(steps[i + 1]!.short).toBe("Sensitivities");
  });
});
