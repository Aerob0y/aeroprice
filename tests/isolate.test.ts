/** Isolate: price a version with only some opex, capex, assets, other revenue, depreciation and revaluation. */
import { describe, expect, it } from "vitest";
import { blockRules, blocksSetting, isolateDatasets, ISOLATE_SETTING, keeps, matchesPick } from "../src/calc/isolate.js";
import { mixState } from "../src/calc/versions.js";
import { mixLabel, type RunMix } from "../src/contracts/run.js";
import type { ModelState } from "../src/contracts/state.js";
import type { Table } from "../src/contracts/table.js";
import { createEngineHost, type MixesMessage, type WorkerMessage } from "../src/app/engineHost.js";
import { assetNamesOf, activeRules, emptyIsolate, fullName, isIsolating, isolateMix, isolateNote, isolateSections, isolateTree, mergeIsolated, ruleWords, tickOf, toggle, type IsolateSection } from "../src/app/isolate.js";
import { applyPricings } from "../src/calc/pricings.js";
import { airportState } from "./airports.js";
import { southlakeState } from "./southlake.js";
import { bundledAppState } from "../src/app/southlake.js";
import { applyEdit, openAppState } from "../src/state/app.js";
import { saveAero } from "../src/storage/aero.js";

async function run(model: ModelState, mixes: RunMix[], nodes: string[]) {
  const messages: WorkerMessage[] = [];
  const handle = createEngineHost({ post: (m) => messages.push(m), pause: async () => {}, now: () => 0 });
  await handle({ type: "mix", id: 1, channel: "isolate", model, mixes, nodes });
  const done = messages.at(-1) as MixesMessage;
  expect(done.error).toBeUndefined();
  return done.runs.map((r) => r.results);
}

const total = (t: Table, col: string, fy?: string) => t.rows.filter((r) => !fy || r.FY === fy).reduce((s, r) => s + Number(r[col] ?? 0), 0);

describe("isolate inputs", () => {
  it("keeps or drops rows by picks on opex, capex, assets and other revenue (covers CALC-ISO-001)", () => {
    expect(matchesPick({ A: "x", B: "y" }, { A: "x" })).toBe(true);
    expect(matchesPick({ A: "x", B: "y" }, { A: "x", B: "z" })).toBe(false);
    expect(matchesPick({ A: "x" }, {})).toBe(false);
    expect(keeps(undefined, { A: "x" })).toBe(true);
    expect(keeps({ mode: "include", picks: [] }, { A: "x" })).toBe(false);
    expect(keeps({ mode: "exclude", picks: [] }, { A: "x" })).toBe(true);

    const state = southlakeState();
    const plain = mixState(state, { base: "Base" }, "Base");
    const mixed = mixState(state, { base: "Base", isolate: { opex: { mode: "exclude", picks: [{ Division: "Operations" }] }, assets: { mode: "include", picks: [{ "Class group": "Land" }] }, capex: { mode: "include", picks: [] } } }, "Base");
    expect(mixed.datasets.opex!.rows.length).toBeGreaterThan(0);
    expect(mixed.datasets.opex!.rows.some((r) => r.Division === "Operations")).toBe(false);
    expect(mixed.datasets.opex!.rows.length).toBe(plain.datasets.opex!.rows.filter((r) => r.Division !== "Operations").length);
    expect(mixed.datasets.assets!.rows.map((r) => r["Class group"])).toEqual(["Land", "Land"]);
    expect(mixed.datasets.capex!.rows).toEqual([]);
    expect(mixed.datasets.traffic).toEqual(plain.datasets.traffic);
    expect(mixed.settings[ISOLATE_SETTING]).toBeUndefined();
    expect(() => isolateDatasets({}, { opex: { mode: "exclude", picks: [] } })).toThrow(/no opex dataset/);
    expect(mixLabel({ base: "Base", isolate: { opex: { mode: "exclude", picks: [{ Division: "Operations" }] } } })).toBe("Base + opex exclude 1");
  });
});

describe("isolate depreciation and revaluation", () => {
  it("drops the depreciation or revaluation of lines the rule does not keep, leaving values and return alone (covers CALC-ISO-002)", async () => {
    const state = southlakeState();
    expect(blocksSetting({ opex: { mode: "exclude", picks: [] } })).toBeNull();
    expect(blockRules(undefined)).toEqual({});
    const rule = { mode: "include" as const, picks: [{ "Class group": "Buildings" }] };
    expect(blockRules(blocksSetting({ depreciation: rule }))).toEqual({ depreciation: rule });
    expect(mixState(state, { base: "Base", isolate: { depreciation: rule } }, "Base").settings[ISOLATE_SETTING]).toBe(JSON.stringify({ depreciation: rule }));

    const nodes = ["building_blocks", "asset_totals", "asset_roll"];
    const [plain, buildings, noReval] = await run(state, [
      { base: "Base" },
      { base: "Base", label: "Buildings", isolate: { depreciation: rule } },
      { base: "Base", label: "No reval", isolate: { revaluation: { mode: "include", picks: [] } } },
    ], nodes);
    const fy = "FY2030";
    const bb = (r: Record<string, Table>) => r.building_blocks!;
    // Opening and closing values (and so the return) are as in full; only the blocks move.
    expect(total(bb(buildings!), "Opening asset value", fy)).toBeCloseTo(total(bb(plain!), "Opening asset value", fy), 6);
    expect(total(bb(buildings!), "Return on capital", fy)).toBeCloseTo(total(bb(plain!), "Return on capital", fy), 6);
    const roll = plain!.asset_roll;
    if (roll) {
      const want = roll.rows.filter((r) => r.FY === fy && r["Class group"] === "Buildings").reduce((s, r) => s + Number(r.Depreciation ?? 0), 0);
      expect(total(bb(buildings!), "Depreciation", fy)).toBeCloseTo(want, 4);
    }
    expect(total(bb(buildings!), "Depreciation", fy)).toBeLessThan(total(bb(plain!), "Depreciation", fy));
    expect(total(bb(buildings!), "Depreciation", fy)).toBeGreaterThan(0);
    expect(total(bb(noReval!), "Revaluation", fy)).toBe(0);
    expect(total(bb(plain!), "Revaluation", fy)).not.toBe(0);
    expect(total(bb(noReval!), "Depreciation", fy)).toBeCloseTo(total(bb(plain!), "Depreciation", fy), 6);
  }, 60_000);
});

describe("Isolate section", () => {
  it("builds trees by type down to one item, ticks groups and single items, and says the rule in words (covers UI-ISO-001)", () => {
    const rows = [
      { G: "Land", C: "Land", A: "A1", D: "West" },
      { G: "Land", C: "Land", A: "A2", D: "East" },
      { G: "Land", C: "Improvements", A: "A3", D: "Fence" },
      { G: "Airfield", C: "Runway", A: "A4", D: "Runway" },
    ];
    const tree = isolateTree(rows, ["G", "C", "A"], (r) => `${String(r.A)} ${String(r.D)}`);
    expect(tree.map((n) => [n.label, n.count])).toEqual([["Land", 3], ["Airfield", 1]]);
    expect(tree[0]!.children[0]!.children.map((n) => n.label)).toEqual(["A1 West", "A2 East"]);
    const land = tree[0]!;
    const a1 = land.children[0]!.children[0]!;
    // Tick the whole group, then untick one asset: the rest of the group stays ticked.
    let picks = toggle(tree, [], land);
    expect(picks).toEqual([{ G: "Land" }]);
    expect(tickOf(a1, picks)).toBe("on");
    picks = toggle(tree, picks, a1);
    expect(picks).toEqual([{ G: "Land", C: "Improvements" }, { G: "Land", C: "Land", A: "A2" }]);
    expect(tickOf(land, picks)).toBe("part");
    expect(tickOf(a1, picks)).toBe("off");
    // Ticking the group again replaces the picks under it.
    expect(toggle(tree, picks, land)).toEqual([{ G: "Land" }]);
    expect(toggle(tree, [{ G: "Land" }], land)).toEqual([]);

    const section: IsolateSection = { part: "assets", name: "Existing assets", noun: "assets", tree };
    expect(ruleWords(section, undefined)).toBe("All");
    expect(ruleWords(section, { mode: "exclude", picks: [] })).toBe("All");
    expect(ruleWords(section, { mode: "include", picks: [] })).toBe("None");
    expect(ruleWords(section, { mode: "include", picks: [{ G: "Land" }] })).toBe("Only Land");
    expect(ruleWords(section, { mode: "exclude", picks: [{ G: "Land", C: "Land", A: "A1" }] })).toBe("All but A1 West");
    expect(ruleWords(section, { mode: "exclude", picks: [{ G: "Land" }, { G: "Airfield" }, { G: "x" }] })).toBe("All but 4 assets");
    expect(isolateNote([section], { full: true, rules: { assets: { mode: "include", picks: [{ G: "Land" }] }, opex: { mode: "exclude", picks: [] } } })).toBe("Existing assets only Land");

    // The demonstration airport offers all six parts, by the columns the spec names.
    const model = applyPricings(airportState("ridgeway"));
    const sections = isolateSections(model, "Minimal capex");
    expect(sections.map((s) => s.name)).toEqual(["Opex", "Capex", "Existing assets", "Other revenue", "Depreciation", "Revaluation"]);
    expect(Object.keys(sections[0]!.tree[0]!.children[0]!.children[0]!.pick)).toEqual(["Division", "Department", "Cost centre"]);
    expect(Object.keys(sections[1]!.tree[0]!.pick)).toEqual(["Plan"]);
    const dep = sections[4]!;
    const leaves = dep.tree.flatMap((g) => g.children.flatMap((c) => c.children));
    expect(leaves.some((n) => n.pick.Asset === "RA0001" && n.label === "RA0001")).toBe(true);
    expect(leaves.some((n) => n.pick.Asset === "1.1.01 Runway reseal")).toBe(true);
    // Names come from the uploaded file's Description column, which the demo marking ignores.
    const names = assetNamesOf(bundledAppState("ridgeway").sources.assets);
    expect(names.get("RA0001")).toBe("Airfield land west block");
    expect(assetNamesOf({ raw: [["Asset ID", "Cost"], ["A", "1"]], marking: { columns: [] } }).size).toBe(0);
    const named = isolateSections(model, "Minimal capex", names);
    expect(named[2]!.tree[0]!.children[0]!.children[0]!.label).toBe("RA0001 Airfield land west block");
    expect(named[4]!.tree[0]!.children[0]!.children[0]!.label).toBe("RA0001 Airfield land west block");
  });

  it("runs the version isolated and keeps it in full beside it (covers UI-ISO-002)", () => {
    const draft = emptyIsolate();
    expect(draft.full).toBe(true);
    expect(isIsolating(draft)).toBe(false);
    expect(isolateMix("Base", { ...draft, rules: { opex: { mode: "exclude", picks: [] } } })).toBeNull();
    const rules = { opex: { mode: "exclude" as const, picks: [] }, capex: { mode: "include" as const, picks: [] } };
    expect(activeRules({ ...draft, rules })).toEqual({ capex: { mode: "include", picks: [] } });
    expect(isolateMix("Base", { ...draft, rules })).toEqual({ base: "Base", label: "Base", isolate: { capex: { mode: "include", picks: [] } } });

    const t = (rows: Record<string, unknown>[], version = true): Table => ({ name: "x", columns: version ? [{ name: "Version", role: "dimension", type: "string" }] : [], rows }) as unknown as Table;
    const results = {
      prices: t([{ Version: "Base", v: 1 }, { Version: "Board", v: 2 }]),
      comparison: t([{ Version: "Base", v: 5 }]),
      timegrid: t([{ fy: 1 }], false),
    };
    const merged = mergeIsolated(results, "Base", { prices: t([{ Version: "Base", v: 9 }]) });
    expect(fullName("Base")).toBe("Base in full");
    expect(merged.prices!.rows).toEqual([{ Version: "Board", v: 2 }, { Version: "Base in full", v: 1 }, { Version: "Base", v: 9 }]);
    expect(merged.comparison!.rows).toEqual([{ Version: "Base in full", v: 5 }]);
    expect(merged.timegrid).toBe(results.timegrid);
  });
});

describe("Isolate in the save file (covers STO-ISO-001)", () => {
  it("keeps the rules that change something and the compare choice, and drops choices that change nothing", async () => {
    const AT = "2026-12-14T00:00:00Z";
    const base = bundledAppState("ridgeway");
    expect(base.isolate).toBeUndefined();
    const rules = { capex: { mode: "include" as const, picks: [{ Plan: "Aero Development Plan" }] }, opex: { mode: "exclude" as const, picks: [] } };
    const state = applyEdit(base, { kind: "setIsolate", isolate: { rules, full: true } }, AT);
    expect(state.isolate).toEqual({ full: true, rules: { capex: rules.capex } });
    const reopened = (await openAppState(await saveAero(state, "password1", "test", 1000), "password1", AT)).state;
    expect(reopened.isolate).toEqual(state.isolate);
    expect(applyEdit(reopened, { kind: "setIsolate", isolate: { rules: { opex: rules.opex }, full: true } }, AT).isolate).toBeUndefined();
    expect(applyEdit(reopened, { kind: "setIsolate", isolate: { rules: {}, full: false } }, AT).isolate).toEqual({ full: false, rules: {} });
    expect(applyEdit(reopened, { kind: "setIsolate", isolate: null }, AT).isolate).toBeUndefined();
  });
});
