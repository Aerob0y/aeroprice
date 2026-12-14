/**
 * The tab bar and the guided stories (docs/modules/ui/spec.md UI-001, UI-STORY-001 to 005), on Southlake Regional.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { modelNodes } from "../src/calc/registry.js";
import { Engine } from "../src/engine/engine.js";
import { aggregate } from "../src/graphing/aggregate.js";
import { distinctValues } from "../src/graphing/views.js";
import { defaultSpec } from "../src/app/components/Explorer.js";
import { defaultVersionPick, exploreDatasets, findSavedStep, groupOf, nextStep, OVERVIEW, PRESET_NODE, presetSpec, previousStep, parseStoryTab, storyTab, TAB_GROUPS, topic, topicOf, TOPICS, upgradeTab, type PresetName, type TopicId } from "../src/app/story.js";
import { hasPage, PAGES } from "../src/app/chartPage.js";
import type { SavedView } from "../src/contracts/chart.js";
import { southlakeState } from "./southlake.js";

const state = southlakeState();
const nodes = modelNodes(state.datasets).map((n) => n.id);

describe("tab bar", () => {
  it("follows the logic chain, with every result under one tab's Explore (covers UI-001)", () => {
    expect(TOPICS.map((t) => t.name)).toEqual(["Traffic", "Opex", "Capex", "Projects", "Asset base", "Opex allocation", "Capex allocation", "WACC", "Pricing periods", "Escalators", "Revaluation", "Depreciation", "Disposals", "Useful lives", "Remaining lives", "Wash-ups", "Revenue", "Prices"]);
    const ds = exploreDatasets(nodes);
    const all = Object.values(ds).flat();
    // Every result node except the time grid sits under exactly one tab.
    expect(new Set(all).size).toBe(all.length);
    expect([...all].sort()).toEqual(nodes.filter((n) => n !== "timegrid").sort());
    expect(ds.traffic[0]).toBe("input:traffic");
    expect(ds.assets).toEqual(["input:assets", "input:asset_classes", "asset_roll"]);
    // A new result goes to Prices, after the named ones.
    expect(topicOf("something_new")).toBe("prices");
    expect(exploreDatasets([...nodes, "zzz_new"]).prices.at(-1)).toBe("zzz_new");
    for (const n of all) expect(ds[topicOf(n)]).toContain(n);
  });
});

describe("Inputs and Outputs groups", () => {
  it("puts the input tabs under Inputs, Revenue and Prices under Outputs, and leaves Options its own tab (covers UI-NAV-001)", () => {
    expect(TAB_GROUPS.map((g) => [g.name, g.topics.map((id) => topic(id).name)])).toEqual([
      ["Inputs", ["Traffic", "Opex", "Capex", "Projects", "Asset base", "Opex allocation", "Capex allocation"]],
      ["Index", ["WACC", "Pricing periods", "Escalators", "Revaluation", "Depreciation", "Disposals", "Useful lives", "Remaining lives", "Wash-ups"]],
      ["Outputs", ["Revenue", "Prices"]],
    ]);
    // The groups keep the logic chain's order, and every story tab sits in a group.
    expect(TAB_GROUPS.flatMap((g) => g.topics)).toEqual(TOPICS.map((t) => t.id));
    // Overview is parked: no tab, but its page still opens from its address; the open tab is filled light green.
    const app = readFileSync("src/app/App.tsx", "utf8");
    expect(app).not.toContain('tab="overview"');
    expect(app).toContain('tab === "overview" && <OverviewPage');
    expect(readFileSync("src/app/styles.css", "utf8")).toContain(".tabs .tab.active { background: var(--tab-on); }");
    expect(groupOf("allocation")?.id).toBe("inputs");
    expect(groupOf("prices")?.id).toBe("outputs");
  });
});

describe("removed tabs", () => {
  it("has no Pricing (old) or Options tab, their addresses and saved views finding no step (covers UI-NAV-002)", () => {
    expect(TOPICS.map((t) => t.name)).not.toContain("Pricing (old)");
    expect(TOPICS.map((t) => t.name)).not.toContain("Options");
    expect(parseStoryTab("st:pricing:1")).toBeNull();
    expect(parseStoryTab("st:options:2")).toBeNull();
    const saved = (topic: string, step: SavedView["step"]): SavedView => ({ kind: "view", id: "x", title: "Gone", topic, step, version: "Base", baseline: null });
    expect(findSavedStep(saved("options", { kind: "summary" }))).toBeNull();
    expect(findSavedStep(saved("options", { kind: "view", name: "sensitivity" }))).toBeNull();
    expect(findSavedStep(saved("pricing", { kind: "view", name: "pricingSettings" }))).toBeNull();
    // Their results stay under Explore, going to Prices.
    expect(exploreDatasets(["comparison", "airline_charges"]).prices).toEqual(["airline_charges", "comparison"]);
  });
});

describe("Index tabs", () => {
  it("open WACC, Pricing periods and Escalators on their own charts and Explore lists (covers UI-INDEX-001)", () => {
    const shape = (id: TopicId) => [topic(id).name, topic(id).steps.map((s) => s.short), topic(id).datasets];
    expect(shape("wacc")).toEqual(["WACC", ["WACC scenarios", "WACC by year"], ["input:parameters"]]);
    expect(shape("pricingPeriods")).toEqual(["Pricing periods", ["Pricing periods", "Revenue by period"], ["periods"]]);
    expect(shape("escalators")).toEqual(["Escalators", ["Escalator rates", "Escalator indices"], ["escalator_rates"]]);
    for (const id of ["wacc", "pricingPeriods", "escalators"] as const) expect(hasPage(id)).toBe(true);
  });
});

describe("Projects tab", () => {
  it("sits after Capex with the register, the largest price effects and project_impacts charts (covers UI-PROJ-001)", () => {
    expect([topic("projects").name, topic("projects").steps.map((s) => s.short), topic("projects").datasets]).toEqual(["Projects", ["Project register", "Largest price effects", "Test a project"], ["input:projects", "project_impacts"]]);
    expect(groupOf("projects")?.name).toBe("Inputs");
    expect(hasPage("projects")).toBe(true);
    const extra = PAGES.projects!.extra!;
    expect(extra.every((c) => c.node === "project_impacts")).toBe(true);
    expect(extra.map((c) => c.measure)).toEqual(["Per passenger", "Period average per passenger", "Revenue requirement", "Charged revenue requirement", "Spend", "Closing value", "Opex", "Per passenger"]);
    expect(extra.filter((c) => c.series === "Plan").every((c) => c.drill === "Capital plan")).toBe(true);
  });
});

describe("story steps", () => {
  it("gives each tab steps, one question each, addressed by tab and step (covers UI-STORY-001)", () => {
    for (const t of TOPICS) {
      expect(t.steps.length).toBeGreaterThanOrEqual(2);
      expect(t.steps.length).toBeLessThanOrEqual(8);
      for (const s of t.steps) expect(s.question.endsWith("?")).toBe(true);
    }
    expect(storyTab("traffic", 2)).toBe("st:traffic:2");
    expect(parseStoryTab("st:traffic:2")).toEqual({ topic: "traffic", step: 2 });
    // A step past the end is clamped; anything else is not a story tab.
    expect(parseStoryTab("st:assets:9")).toEqual({ topic: "assets", step: topic("assets").steps.length });
    expect(parseStoryTab("st:nope:1")).toBeNull();
    expect(parseStoryTab("ds:prices")).toBeNull();
    // Tabs carry no numbers, and the Opex charts are named for the chart picker.
    for (const t of TOPICS) expect(t.name).not.toMatch(/\d/);
    expect(topic("opex").steps.map((s) => s.short)).toEqual(["Total Opex", "Opex Allocations", "Opex Per Unit", "Opex Versions"]);
  });

  it("walks Back and Next across tabs, from Traffic step 1 to the last Prices step (covers UI-STORY-002)", () => {
    expect(previousStep("traffic", 1)).toBeNull();
    expect(nextStep("traffic", 1)).toEqual({ topic: "traffic", step: 2 });
    expect(nextStep("traffic", topic("traffic").steps.length)).toEqual({ topic: "opex", step: 1 });
    expect(previousStep("opex", 1)).toEqual({ topic: "traffic", step: topic("traffic").steps.length });
    expect(nextStep("prices", topic("prices").steps.length)).toBeNull();
    // Next from the start visits every step once, in order.
    let at: { topic: (typeof TOPICS)[number]["id"]; step: number } | null = { topic: "traffic", step: 1 };
    let n = 0;
    while (at) { n++; at = nextStep(at.topic, at.step); }
    expect(n).toBe(TOPICS.reduce((t, x) => t + x.steps.length, 0));
  });

  it("sets each free-chart step for its question, the chosen version and the compared-with version (covers UI-STORY-003)", () => {
    const engine = new Engine(modelNodes(state.datasets));
    const report = engine.run(state);
    expect(report.errors).toEqual({});
    const presets = Object.keys(PRESET_NODE) as PresetName[];
    for (const p of presets) {
      const table = engine.result(PRESET_NODE[p]);
      const versions = distinctValues(table, "Version");
      const spec = presetSpec(p, defaultSpec(table, PRESET_NODE[p], p), { version: "Base", baseline: "Board" }, versions);
      expect(spec.node).toBe(PRESET_NODE[p]);
      expect(() => aggregate(table, spec)).not.toThrow();
      if (p === "forecastsCompared") {
        // One line per forecast: no version filter, no dashed baseline.
        expect(spec.series).toBe("Version");
        expect(spec.filters.Version).toBeUndefined();
        expect(spec.baseline).toBeUndefined();
        expect(aggregate(table, spec).series.length).toBe(versions.length);
      } else if (versions.includes("Base")) {
        expect(spec.filters.Version).toEqual(["Base"]);
        if (versions.includes("Board")) expect(spec.baseline).toBe("Board");
      }
    }
    const pax = presetSpec("passengersByMarket", defaultSpec(engine.result("input:traffic"), "input:traffic", "x"), { version: "Base", baseline: null }, distinctValues(engine.result("input:traffic"), "Version"));
    expect([pax.measure, pax.series, pax.type, pax.baseline]).toEqual(["Passengers", "Market", "stacked", undefined]);
  });

  it("shows six Overview cards, price first, each pointing at a real step (covers UI-STORY-004)", () => {
    expect(OVERVIEW.length).toBe(6);
    expect(OVERVIEW[0]!.topic).toBe("prices");
    for (const o of OVERVIEW) expect(topic(o.topic).steps[o.step - 1]).toBeDefined();
  });

  it("opens old addresses on their new tabs (covers UI-STORY-005)", () => {
    expect(upgradeTab("views")).toBe("overview");
    expect(upgradeTab("charts")).toBe("keycharts");
    expect(upgradeTab("ds:prices")).toBe("ds:prices");
  });
});

describe("version bar defaults", () => {
  it("opens on the base case against the previous plan, else Base, else the first, with no comparison (covers UI-BASE-001)", () => {
    const versions = (rows: [string, string][]) => ({ name: "versions", columns: [], rows: rows.map(([Version, Role]) => ({ Version, Parent: null, Role })) });
    const marked = versions([["Old", "previous plan"], ["Main", "Base case"], ["Other", ""]]);
    expect(defaultVersionPick(marked, ["Main", "Old", "Other"])).toEqual({ version: "Main", baseline: "Old" });
    // a marked version with no results is passed over
    expect(defaultVersionPick(marked, ["Main", "Other"])).toEqual({ version: "Main", baseline: null });
    expect(defaultVersionPick(versions([]), ["A", "Base"])).toEqual({ version: "Base", baseline: null });
    expect(defaultVersionPick(undefined, ["A", "B"])).toEqual({ version: "A", baseline: null });
    // Southlake Regional marks Base
    expect(defaultVersionPick(southlakeState().datasets.versions, ["Base", "Board", "High pax"])).toEqual({ version: "Base", baseline: null });
  });
});
