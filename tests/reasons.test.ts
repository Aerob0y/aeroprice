/** Reasons on judgement settings (UI-REASON-001 to 003, STO-REASON-001). */
import { describe, expect, it } from "vitest";
import { modelNodes } from "../src/calc/registry.js";
import { Engine } from "../src/engine/engine.js";
import { applyEdit, emptyState, openAppState } from "../src/state/app.js";
import { saveAero } from "../src/storage/aero.js";
import { bundledAppState } from "../src/app/southlake.js";
import { allocationPools, judgementItems, reasonKey, stepReasonKinds, stepReasons } from "../src/app/reasons.js";
import { TOPICS } from "../src/app/story.js";
import { checksFor } from "../src/app/checks.js";
import { COMCOM_CHECKS } from "../src/calc/nodes/comcomChecks.js";
import { CONFIRMATION } from "../src/calc/nodes/confirmation.js";
import { airportState } from "./airports.js";

const AT = "2026-12-13T00:00:00Z";

describe("judgement settings that take a reason (covers UI-REASON-001)", () => {
  it("lists each allocation rule, then the version's tilt, WACC and opex forecast", () => {
    const allocators = airportState("ridgeway").datasets.allocators!;
    const pools = allocationPools(allocators);
    expect(pools.length).toBeGreaterThan(1);
    expect(pools).toContain("Corporate");
    const items = judgementItems("Minimal capex", allocators);
    expect(items.map((i) => i.kind)).toEqual([...pools.map(() => "allocation"), "tilt", "wacc", "opex"]);
    expect(items.find((i) => i.kind === "allocation")!.label).toBe(`Allocation of ${pools[0]}`);
    expect(items.slice(-3).map((i) => i.key)).toEqual(["tilt:Minimal capex", "wacc:Minimal capex", "opex:Minimal capex"]);
    expect(judgementItems("Base", undefined).map((i) => i.kind)).toEqual(["tilt", "wacc", "opex"]);
    expect(reasonKey.check("Base", "PSE4", "CC-01")).toBe("check:Base:PSE4:CC-01");
  });
});

describe("reasons beside the charts they affect (covers UI-REASON-002)", () => {
  it("puts allocation reasons on the Allocation steps, opex on Opex, WACC and tilt on the Pricing settings and What-if pages, WACC on the WACC page", () => {
    const kinds = (topic: string, short: string) => stepReasonKinds(topic, TOPICS.find((t) => t.id === topic)!.steps.find((s) => s.short === short)!.chart);
    for (const s of TOPICS.find((t) => t.id === "allocation")!.steps) expect(stepReasonKinds("allocation", s.chart)).toEqual(["allocation"]);
    expect(kinds("opex", "Total Opex")).toEqual(["opex"]);
    expect(kinds("pricing", "Settings")).toEqual(["wacc", "tilt"]);
    expect(kinds("wacc", "WACC scenarios")).toEqual(["wacc"]);
    expect(kinds("wacc", "WACC by year")).toEqual(["wacc"]);
    expect(kinds("pricing", "What-if a setting")).toEqual(["wacc", "tilt"]);
    expect(kinds("capex", "Investment")).toEqual([]);
  });
  it("shows only the settings that have a reason", () => {
    const items = judgementItems("Base", undefined);
    expect(stepReasons(["wacc", "tilt"], items, { "wacc:Base": " Midpoint of the IM range ", "tilt:Base": "  ", "wacc:Other": "x" })).toEqual([
      { key: "wacc:Base", kind: "wacc", label: "WACC", reason: "Midpoint of the IM range" },
    ]);
  });
});

describe("reasons in the Checks step (covers UI-REASON-003)", () => {
  it("gives each Explain item on the demos its own reason key per version, period and check", () => {
    const state = airportState("portcalder");
    const engine = new Engine(modelNodes(state.datasets));
    engine.run(state);
    const periods = checksFor(engine.result(COMCOM_CHECKS), engine.result(CONFIRMATION), "Minimal capex");
    const explain = periods.flatMap((p) => p.rows.filter((r) => r.light === "amber").map((r) => reasonKey.check("Minimal capex", p.period, r.check)));
    expect(new Set(explain).size).toBe(explain.length);
    expect(periods.length).toBeGreaterThan(0);
  });
});

describe("reasons in the save file (covers STO-REASON-001)", () => {
  it("survive save and open, an empty reason takes one away, and older files open with none", async () => {
    let state = applyEdit(bundledAppState("ridgeway"), { kind: "setReason", key: "wacc:Minimal capex", text: "  Commission midpoint, 2026 determination " }, AT);
    state = applyEdit(state, { kind: "setReason", key: "allocation:Corporate", text: "Head count" }, AT);
    const reopened = (await openAppState(await saveAero(state, "password1", "test", 1000), "password1", AT)).state;
    expect(reopened.reasons).toEqual({ "wacc:Minimal capex": "Commission midpoint, 2026 determination", "allocation:Corporate": "Head count" });
    const less = applyEdit(reopened, { kind: "setReason", key: "allocation:Corporate", text: "" }, AT);
    expect(less.reasons).toEqual({ "wacc:Minimal capex": "Commission midpoint, 2026 determination" });
    expect(applyEdit(less, { kind: "setReason", key: "wacc:Minimal capex", text: " " }, AT).reasons).toBeUndefined();
    expect((await openAppState(await saveAero(emptyState(), "password1", "test", 1000), "password1", AT)).state.reasons).toBeUndefined();
  });
});
