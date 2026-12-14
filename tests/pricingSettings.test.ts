/**
 * The Pricing tab's Settings and What-if pages (docs/modules/ui/spec.md UI-NAV-004, UI-NAV-005), on Southlake Regional:
 * Board against Base differs in WACC; "Tilt -2%" sets a tilt.
 */
import { describe, expect, it } from "vitest";
import type { Table } from "../src/contracts/table.js";
import { modelNodes } from "../src/calc/registry.js";
import { Engine } from "../src/engine/engine.js";
import { readFileSync } from "node:fs";
import { escalatorLines, settingRows } from "../src/graphing/pricingSettings.js";
import { DECISIONS, WHAT_IF_SETTINGS } from "../src/graphing/decisions.js";
import { southlakeState } from "./southlake.js";

const state = southlakeState();
const engine = new Engine(modelNodes(state.datasets));
engine.run(state);
const params: Table = engine.result("input:parameters");
const pricing = () => ({ priceEscalation: "CPI" });

describe("Pricing settings page (covers UI-NAV-004)", () => {
  it("lists every lever in order, in words, the compared-with version beside it and differences marked", () => {
    const rows = settingRows(params, pricing, "Board", "Base");
    expect(rows.map((r) => r.label)).toEqual(["WACC", "WACC basis", "Cost of debt", "Leverage", "Tax rate", "CPI", "Price escalation", "Price tilt", "Asset charge profile", "WIP return", "Revaluation", "Opex pools not listed grow with", "Traffic past its last year", "Other revenue past its last year", "Revaluation where no rate is given"]);
    const wacc = rows[0]!;
    expect(wacc.chosen).toBe("7.15%");
    expect(wacc.differs).toBe(true);
    expect(rows.filter((r) => r.differs).map((r) => r.label)).toContain("WACC");
    expect(rows.find((r) => r.label === "Price escalation")!.chosen).toBe("with CPI");
    expect(rows.find((r) => r.label === "WIP return")!.chosen).toBe("WIP return off (default)");
    expect(rows.find((r) => r.label === "WACC")!.whatIf).toBe("wacc");
    expect(rows.find((r) => r.label === "Price tilt")!.whatIf).toBe("priceRise");
  });

  it("shows a year-by-year rate by its first and last years, and no compared-with column without one", () => {
    const rows = settingRows(params, pricing, "Base", null);
    expect(rows.every((r) => r.compared === "" && !r.differs)).toBe(true);
    const cpi = rows.find((r) => r.label === "CPI")!.chosen;
    expect(cpi).toMatch(/^\d+\.\d\d% in FY\d{4}( … \d+\.\d\d% in FY\d{4})?/);
    expect(settingRows(params, pricing, "Tilt -2%", "Base").find((r) => r.label === "Price tilt")).toMatchObject({ chosen: "tilt -2.00% a year", compared: "no tilt (default)", differs: true });
  });
});

describe("Escalators on the Settings page (covers UI-ESC-001)", () => {
  it("says what each escalator setting does, blank as its default, and lists every escalator's rate by year", () => {
    const rows = settingRows(params, () => ({ priceEscalation: "CPI", extendTraffic: "2%", revaluationEscalator: "Floorspace" }), "Base", null);
    expect(rows.find((r) => r.label === "Traffic past its last year")!.chosen).toBe("grows with 2%");
    expect(rows.find((r) => r.label === "Other revenue past its last year")!.chosen).toBe("not extended (default)");
    expect(rows.find((r) => r.label === "Opex pools not listed grow with")!.chosen).toBe("Passengers x CPI (default)");
    expect(rows.find((r) => r.label === "Revaluation where no rate is given")!.chosen).toBe("Floorspace");
    const { years, lines } = escalatorLines(engine.result("escalator_rates"), "Base");
    expect(years[0]).toBe("FY2027");
    expect(lines.map((l) => l.escalator).slice(0, 3)).toEqual(["Flat", "CPI", "Passengers"]);
    expect(lines[0]!.rates[0]).toBe("0.00%");
    expect(lines[1]!.rates[0]).toBe("2.50%");
    expect(escalatorLines(undefined, "Base").lines).toEqual([]);
    // The Data menu's Settings offers each escalator setting.
    const app = readFileSync(new URL("../src/app/App.tsx", import.meta.url), "utf8");
    for (const key of ["opexEscalator", "extendTraffic", "extendOtherRevenue", "revaluationEscalator"]) expect(app).toContain(`text("${key}"`);
  });
});

describe("Pricing What-if page (covers UI-NAV-005)", () => {
  it("offers one setting at a time, each with its question, effect first", () => {
    expect(WHAT_IF_SETTINGS.map((d) => DECISIONS[d].label)).toEqual(["WACC", "Price tilt", "Asset charge profile", "WIP return", "Revaluation"]);
    expect(DECISIONS.revaluation.charts[0]).toBe("assetBase");
    expect(DECISIONS.wacc.charts[0]).toBe("revenue");
    expect(DECISIONS.priceRise.charts[0]).toBe("averagePrice");
  });
});
