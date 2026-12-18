/** Running the model on a mixed state: one or more datasets taken from another version. */
import { describe, expect, it } from "vitest";
import { modelNodes } from "../src/calc/registry.js";
import { effectiveScenario, mixState, withVersionPeriods } from "../src/calc/versions.js";
import { compareVersions } from "../src/calc/nodes/comparison.js";
import { AppState, applyEdit, emptyState, openAppState, toModelState } from "../src/state/app.js";
import { saveAero } from "../src/storage/aero.js";
import { mixLabel } from "../src/contracts/run.js";
import type { ModelState } from "../src/contracts/state.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { runMix } from "../src/engine/mix.js";
import { applyMessage, createEngineHost, emptyView, type MixesMessage, type WorkerMessage } from "../src/app/engineHost.js";
import { southlakeState } from "./southlake.js";

const state = southlakeState();
const engineFor = (s: ModelState) => new Engine(modelNodes(s.datasets));

/** A normal run's results for every node. */
function fullRun(s: ModelState): Record<string, Table> {
  const engine = engineFor(s);
  const report = engine.run(s);
  expect(report.errors).toEqual({});
  return Object.fromEntries(engine.order.map((id) => [id, engine.result(id)]));
}
const full = fullRun(state);

/** One version's rows of a result, relabelled; tables without versions as they are. */
function versionOf(t: Table, version: string, label = version): Table {
  if (!t.columns.some((c) => c.name === "Version")) return t;
  return { ...t, rows: t.rows.filter((r) => r.Version === version).map((r) => ({ ...r, Version: label })) };
}

describe("mixed runs", () => {
  it("labels a mix by its base and each dataset taken from elsewhere (covers ENG-015)", () => {
    expect(mixLabel({ base: "Board" })).toBe("Board");
    expect(mixLabel({ base: "Board", from: { traffic: "Board" } })).toBe("Board");
    expect(mixLabel({ base: "Board", from: { traffic: "High pax", capex: "Washup" } })).toBe("Board + capex from Washup + traffic from High pax");
    expect(mixLabel({ base: "Board", from: { traffic: "High pax" }, label: "Capex and pax" })).toBe("Capex and pax");
  });

  it("prices Board with High pax traffic, labelled with the mix (covers ENG-015)", () => {
    const mix = { base: "Board", from: { traffic: "High pax" } };
    const run = runMix(engineFor(state), state, mix, mixState);
    const label = "Board + traffic from High pax";
    expect(run.label).toBe(label);
    expect(run.errors).toEqual({});
    expect(Object.keys(run.results)).toEqual(engineFor(state).order);
    for (const t of Object.values(run.results)) {
      if (t.columns.some((c) => c.name === "Version")) for (const r of t.rows) expect([label, null]).toContain(r.Version);
    }
    // Traffic is High pax's, capex and opex are Board's.
    expect(run.results["input:traffic"]).toEqual(versionOf(full["input:traffic"]!, "High pax", label));
    expect(run.results["input:capex"]).toEqual(versionOf(full["input:capex"]!, "Board", label));
    expect(run.results["input:opex"]).toEqual(versionOf(full["input:opex"]!, "Board", label));
    // The prices are neither Board's nor High pax's.
    const prices = run.results.prices!;
    expect(prices.rows.length).toBeGreaterThan(0);
    expect(prices).not.toEqual(versionOf(full.prices!, "Board", label));
    expect(prices).not.toEqual(versionOf(full.prices!, "High pax", label));
  });

  it("gives Board's results exactly for Board with Board's own traffic (covers ENG-016)", () => {
    for (const mix of [{ base: "Board" }, { base: "Board", from: { traffic: "Board" } }]) {
      const run = runMix(engineFor(state), state, mix, mixState);
      expect(run.label).toBe("Board");
      expect(run.errors).toEqual({});
      // Nodes that compare one version with another (comparison, washup) have no other version in a mix.
      for (const [id, t] of Object.entries(full)) if (!t.columns.some((c) => c.name === "Base version")) expect(run.results[id], id).toEqual(versionOf(t, "Board"));
    }
  });

  it("refuses an unknown version, or a dataset that is not loaded or has no versions (covers ENG-017)", () => {
    const engine = engineFor(state);
    expect(() => runMix(engine, state, { base: "Nope" }, mixState)).toThrow(/Unknown version "Nope"/);
    expect(() => runMix(engine, state, { base: "Board", from: { traffic: "Nope" } }, mixState)).toThrow(/Unknown version "Nope"/);
    expect(() => runMix(engine, state, { base: "Board", from: { fuel: "Base" } }, mixState)).toThrow(/no dataset called "fuel"/);
    expect(() => runMix(engine, state, { base: "Board", from: { assets: "Base" } }, mixState)).toThrow(/"assets" has no versions/);
  });
});

describe("the state for a mix", () => {
  it("resolves each versioned dataset from its chosen version under the mix's label and lists only that version (covers CALC-VER-007)", () => {
    const s = mixState(state, { base: "Board", from: { traffic: "High pax" } }, "M");
    expect(s.datasets.versions!.rows).toEqual([{ Version: "M", Parent: null, Role: null }]);
    expect(s.datasets.assets).toBe(state.datasets.assets);
    expect(s.settings).toEqual({ ...state.settings, trafficVersion: "M" });
    for (const name of ["traffic", "capex", "opex", "parameters", "allocators"]) {
      const t = s.datasets[name]!;
      expect(t.columns).toEqual(state.datasets[name]!.columns);
      expect(new Set(t.rows.map((r) => r.Version))).toEqual(new Set(["M"]));
    }
    // Board changes stage 2's cost, so Board's capex differs from Base's; High pax traffic differs from Board's.
    const capex = (v: string) => mixState(state, { base: v }, "M").datasets.capex;
    expect(s.datasets.capex).toEqual(capex("Board"));
    expect(s.datasets.capex).not.toEqual(capex("Base"));
    expect(s.datasets.traffic).toEqual(mixState(state, { base: "High pax" }, "M").datasets.traffic);
    expect(s.datasets.traffic).not.toEqual(mixState(state, { base: "Board" }, "M").datasets.traffic);
  });
});

describe("mixed runs in the engine worker", () => {
  it("runs each mix of a request, posts only the asked nodes, and a newer request on the same channel stops an older one (covers ENG-019)", async () => {
    const messages: WorkerMessage[] = [];
    const handle = createEngineHost({ post: (m) => messages.push(m), pause: async () => {}, now: () => 0 });
    const mixes = [{ base: "Board", from: { traffic: "High pax" } }, { base: "High pax" }];
    await handle({ type: "mix", id: 1, channel: "bridge", model: state, mixes, nodes: ["prices", "average_price"] });
    const done = messages.at(-1) as MixesMessage;
    expect(done.type).toBe("mixes");
    expect(done.error).toBeUndefined();
    expect(done.runs.map((r) => r.label)).toEqual(["Board + traffic from High pax", "High pax"]);
    for (const [i, run] of done.runs.entries()) {
      const direct = runMix(engineFor(state), state, mixes[i]!, mixState);
      expect(Object.keys(run.results)).toEqual(["prices", "average_price"]);
      expect(run.results.prices).toEqual(direct.results.prices);
      expect(run.results.average_price).toEqual(direct.results.average_price);
    }
    // Asked again on the same model: the same answer (each mix keeps its own engine).
    await handle({ type: "mix", id: 2, channel: "bridge", model: state, mixes, nodes: ["prices", "average_price"] });
    expect((messages.at(-1) as MixesMessage).runs).toEqual(done.runs);

    // Two requests on one channel: the older stops; another channel is left alone. A model run's view ignores them.
    messages.length = 0;
    const first = handle({ type: "mix", id: 3, channel: "bridge", model: state, mixes, nodes: ["prices"] });
    const other = handle({ type: "mix", id: 4, channel: "capex-pax", model: state, mixes: [mixes[0]!], nodes: ["prices"] });
    const second = handle({ type: "mix", id: 5, channel: "bridge", model: state, mixes: [mixes[1]!], nodes: ["prices"] });
    await Promise.all([first, other, second]);
    const by = (id: number) => messages.filter((m) => m.id === id) as MixesMessage[];
    expect(by(3)).toEqual([{ type: "mixes", id: 3, channel: "bridge", runs: [], ms: 0, cancelled: true }]);
    expect(by(4)[0]!.runs.map((r) => r.label)).toEqual(["Board + traffic from High pax"]);
    expect(by(5)[0]!.runs.map((r) => r.label)).toEqual(["High pax"]);
    expect(applyMessage(emptyView, by(5)[0]!, 5)).toBe(emptyView);

    // A bad mix is reported, not thrown.
    await handle({ type: "mix", id: 6, channel: "bridge", model: state, mixes: [{ base: "Nope" }], nodes: ["prices"] });
    expect((messages.at(-1) as MixesMessage).error).toMatch(/Unknown version "Nope"/);
  }, 60_000);
});


describe("each version's own pricing periods in the main run", () => {
  it("prices a version on its saved periods, as a mixed run of it alone does (covers CALC-PER-006)", () => {
    const own = "Mine: FY2028-FY2029; Next: FY2030-FY2032";
    const chosen = withVersionPeriods({ ...state, scenarios: { Board: { pricing: { pricingPeriods: own } } } });
    expect(JSON.parse(String(chosen.settings.versionPricingPeriods))).toMatchObject({ Board: own });
    const main = fullRun(chosen);
    const periodsOf = (t: Table, v: string) => [...new Set(t.rows.filter((r) => r.Version === v && r.Period !== null).map((r) => String(r.Period)))];
    expect(periodsOf(main.periods!, "Board")).toEqual(["Mine", "Next"]);
    // A charge with its own Periods (a levy) keeps them.
    expect(periodsOf(main.prices!, "Board").filter((p) => !periodsOf(full.prices!, "Board").includes(p) || p === "Mine")).toEqual(["Mine", "Next"]);
    expect(periodsOf(main.prices!, "Board")).not.toContain("PSE4");
    // Every other version keeps the model's periods and its results.
    const other = main.prices!.rows.find((r) => r.Version !== "Board")!.Version as string;
    expect(periodsOf(main.prices!, other)).toEqual(periodsOf(full.prices!, other));
    expect(versionOf(main.prices!, other)).toEqual(versionOf(full.prices!, other));
    // The same as Board alone in a mixed run, which drops the derived setting.
    const mixed = mixState(chosen, { base: "Board" }, "Board");
    expect(mixed.settings.versionPricingPeriods).toBeUndefined();
    expect(mixed.settings.pricingPeriods).toBe(own);
    const run = runMix(engineFor(chosen), chosen, { base: "Board" }, mixState);
    expect(run.errors).toEqual({});
    for (const id of ["periods", "prices", "comcom_checks", "confirmation", "price_path"]) if (main[id]) expect(run.results[id], id).toEqual(versionOf(main[id]!, "Board"));
    // Without saved periods nothing is added.
    expect(withVersionPeriods(state).settings.versionPricingPeriods).toBeUndefined();
  });
});

describe("effective pricing scenarios", () => {
  it("inherits saved conventions, then applies explicit run overrides (covers CALC-VER-008)", () => {
    const chosen = { ...state, scenarios: {
      Base: { pricing: { cashFlowTiming: "end-year" as const, priceEscalation: "Flat" as const } },
      Board: { pricing: { priceEscalation: "CPI" as const } },
    } };
    const inherited = effectiveScenario(chosen, { base: "Board" });
    expect(inherited.pricing.cashFlowTiming).toEqual({ value: "end-year", source: "Base" });
    expect(inherited.pricing.priceEscalation).toEqual({ value: "CPI", source: "Board" });
    expect(inherited.pricing.pricingPeriods).toEqual({ value: state.settings.pricingPeriods, source: "model settings" });
    const override = effectiveScenario(chosen, { base: "Board", pricing: { cashFlowTiming: "days" } });
    expect(override.pricing.cashFlowTiming).toEqual({ value: "days", source: "run override" });
    expect(override.common).toEqual({ firstFY: state.settings.firstFY, lastFY: state.settings.lastFY, yearEndMonth: state.settings.yearEndMonth });
  });

  it("identifies a mixed traffic source and keeps legacy selectors compatible (covers CALC-VER-009, ENG-020)", () => {
    const mix = { base: "Board", from: { traffic: "High pax" } };
    const scenario = effectiveScenario(state, mix);
    expect(scenario.datasets.traffic).toBe("High pax");
    expect(scenario.datasets.capex).toBe("Board");
    expect(scenario.datasets.assets).toBe("shared");
    expect(scenario.pricing.cashFlowTiming).toEqual({ value: state.settings.cashFlowTiming, source: "model settings" });
    const mixed = mixState(state, mix, "Mixed");
    expect(mixed.settings.trafficVersion).toBe("Mixed");
    expect(mixed.settings.firstFY).toBe(state.settings.firstFY);
    expect(mixed.settings.yearEndMonth).toBe(state.settings.yearEndMonth);
  });

  it("evaluates and compares identical inputs under two pricing conventions (covers CALC-VER-010)", () => {
    const a = runMix(engineFor(state), state, { base: "Board", label: "Board mid" }, mixState);
    const b = runMix(engineFor(state), state, { base: "Board", label: "Board end", pricing: { cashFlowTiming: "end-year" } }, mixState);
    expect(a.errors).toEqual({});
    expect(b.errors).toEqual({});
    expect(a.scenario.datasets).toEqual(b.scenario.datasets);
    expect(a.scenario.datasets.traffic).toBe("Board");
    expect(a.scenario.pricing.cashFlowTiming!.value).toBe("mid-year");
    expect(b.scenario.pricing.cashFlowTiming!.value).toBe("end-year");
    const prices = { ...a.results.prices!, rows: [...a.results.prices!.rows, ...b.results.prices!.rows] };
    const blocks = { ...a.results.building_blocks!, rows: [...a.results.building_blocks!.rows, ...b.results.building_blocks!.rows] };
    const compared = compareVersions(prices, blocks, [[b.label, a.label]]);
    expect(compared.rows.some((r) => r.Measure === "Price" && r.Difference !== "0")).toBe(true);
    expect(new Set(compared.rows.map((r) => r.Version))).toEqual(new Set(["Board end"]));
  });

  it("retains a saved scenario after reopening and resolves its same choices (covers CALC-VER-011)", async () => {
    const saved = applyEdit(emptyState(), { kind: "setScenario", version: "Board", scenario: { pricing: { cashFlowTiming: "days" } } }, "2026-12-11T00:00:00Z");
    const reopened = (await openAppState(await saveAero(saved, "password1", "test", 1000), "password1", "2026-12-11T00:00:01Z")).state;
    const model = toModelState(reopened).model;
    expect(model.scenarios?.Board?.pricing.cashFlowTiming).toBe("days");
    const withData = { ...state, scenarios: model.scenarios };
    expect(effectiveScenario(withData, { base: "Board" }).pricing.cashFlowTiming).toEqual({ value: "days", source: "Board" });
    expect(AppState.parse({ ...saved, scenarios: undefined }).scenarios).toEqual({});
  });
});
