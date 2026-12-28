/** The Settings page's groups: basics, Advanced and NZ regulation (docs/modules/ui/spec.md UI-SET-001 to 003). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ADVANCED_SETTINGS, BASIC_SETTINGS, nzRegulationOn, readFolds, settingGroup, writeFolds } from "../src/app/settingsGroups.js";
import { scenarioColumns } from "../src/app/waccScenarios.js";
import { emptyState } from "../src/state/app.js";

const app = readFileSync("src/app/App.tsx", "utf8");
const page = app.slice(app.indexOf("function SettingsTab"), app.indexOf("function AuditTab"));

describe("Settings basics (covers UI-SET-001)", () => {
  it("shows the basics before any fold, each setting under its own key", () => {
    expect(BASIC_SETTINGS).toEqual(["yearEndMonth", "firstFY", "lastFY", "pricingPeriods", "priceEscalation", "opexEscalator", "extendTraffic", "extendOtherRevenue", "revaluationEscalator"]);
    const firstFold = page.indexOf('fold("advanced"');
    for (const key of BASIC_SETTINGS) {
      const at = page.search(new RegExp(`"${key}"`));
      expect(at, key).toBeGreaterThan(0);
      expect(at, key).toBeLessThan(firstFold);
    }
    // Every setting a new model has keeps a place on the page (no key renamed or lost).
    for (const key of Object.keys(emptyState().settings).filter((k) => !k.startsWith("washup"))) expect(settingGroup(key), key).not.toBe("other");
  });
});

describe("Settings Advanced (covers UI-SET-002)", () => {
  it("folds the older-model switches and every earlier treatment, and remembers which folds are open", () => {
    for (const key of ["cashFlowTiming", "revenueDaysBeforeYearEnd", "expenditureDaysBeforeYearEnd", "firstYearDepreciation", "assetGrowthBasis", "fractionalVolumesTo", "cashFlowTimingEarlier", "assetGrowthBasisEarlier"]) expect(settingGroup(key), key).toBe("advanced");
    expect(ADVANCED_SETTINGS.some((k) => (BASIC_SETTINGS as readonly string[]).includes(k))).toBe(false);
    const advanced = page.slice(page.indexOf('fold("advanced"'), page.indexOf('fold("nz"'));
    for (const key of ["cashFlowTiming", "firstYearDepreciation", "assetGrowthBasis", "fractionalVolumesTo"]) expect(advanced).toContain(`"${key}"`);
    const kept = new Map<string, string>();
    const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
    expect(readFolds(store)).toEqual([]);
    writeFolds(store, ["nz", "advanced", "nz"]);
    expect(readFolds(store)).toEqual(["advanced", "nz"]);
    expect(readFolds(undefined)).toEqual([]);
    expect(readFolds({ getItem: () => "not json" })).toEqual([]);
  });
});

describe("NZ regulation (covers UI-SET-003)", () => {
  it("is on unless set off, and off drops the Commission's WACC columns, B2 rates and disclosure schedules", () => {
    expect(nzRegulationOn({})).toBe(true);
    expect(nzRegulationOn({ nzRegulation: "" })).toBe(true);
    expect(nzRegulationOn({ nzRegulation: "Off" })).toBe(false);
    expect(settingGroup("nzRegulation")).toBe("nz");
    const model = { riskFree: "4.5", debtPremium: "1.6", leverage: "0.17", assetBeta: "0.6", tamrp: "7", taxRate: "28", investorTax: "28", debtIssuance: "0.2", standardError: "0.0145", percentile: "50" } as unknown as Parameters<typeof scenarioColumns>[0];
    expect(scenarioColumns(model, []).map((c) => c.scenario.source)).toEqual(["model", "builtin", "builtin"]);
    expect(scenarioColumns(model, [], false).map((c) => c.scenario.source)).toEqual(["model"]);
    const views = readFileSync("src/app/components/Views.tsx", "utf8");
    expect(views).toContain('case "disclosure": return nzRegulation ? <Disclosure');
    expect(readFileSync("src/app/components/WaccCalculator.tsx", "utf8")).toContain("{nz && <label className=\"file-button\">Choose B2 rates file");
    expect(app).toContain("nzRegulation: nzRegulationOn(state.settings)");
  });
});
