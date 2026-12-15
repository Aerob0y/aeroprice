/**
 * How the Settings page is laid out (UI-SET-001 to 003): the basics a first-time user needs up front, an Advanced fold
 * for switches that only exist to match an older model, and an NZ regulation group. Pure, so the grouping can be
 * tested without a browser. Every setting keeps its key, so save files are unchanged.
 */
import type { SettingValue } from "../contracts/state.js";
import { EARLIER_SETTINGS } from "../calc/settings.js";

/** The basics (UI-SET-001): the model's years, its pricing periods and how prices and forecasts move. */
export const BASIC_SETTINGS = ["yearEndMonth", "firstFY", "lastFY", "pricingPeriods", "priceEscalation", "opexEscalator", "extendTraffic", "extendOtherRevenue", "revaluationEscalator"] as const;

/**
 * Advanced (UI-SET-002): cash-flow timing and its days, first-year depreciation, the asset growth basis, part volumes
 * for replicating past figures, and every earlier treatment (`<key>Earlier`).
 */
export const ADVANCED_SETTINGS = ["cashFlowTiming", "revenueDaysBeforeYearEnd", "expenditureDaysBeforeYearEnd", "firstYearDepreciation", "assetGrowthBasis", "fractionalVolumesTo", ...EARLIER_SETTINGS] as const;

/** The NZ regulation switch (UI-SET-003): "on" (blank) or "off". */
export const NZ_REGULATION = "nzRegulation";

/**
 * Whether the NZ-only items show (UI-SET-003): the Commerce Commission's disclosure schedules, its WACC columns and
 * the Reserve Bank's B2 risk-free rate. On unless the setting says "off", so every NZ model opens as before.
 */
export function nzRegulationOn(settings: Readonly<Record<string, SettingValue>>): boolean {
  return String(settings[NZ_REGULATION] ?? "").trim().toLowerCase() !== "off";
}

/** Where the Settings page shows a setting. */
export function settingGroup(key: string): "basic" | "advanced" | "nz" | "other" {
  if ((BASIC_SETTINGS as readonly string[]).includes(key)) return "basic";
  if ((ADVANCED_SETTINGS as readonly string[]).includes(key)) return "advanced";
  if (key === NZ_REGULATION) return "nz";
  return "other";
}

/** The folds the Settings page remembers as open in this browser (UI-SET-002). */
export type SettingsFold = "advanced" | "nz";
const FOLD_KEY = "aeroprice.settingsFolds";

export function readFolds(store: Pick<Storage, "getItem"> | undefined): SettingsFold[] {
  try {
    const v = JSON.parse(store?.getItem(FOLD_KEY) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is SettingsFold => x === "advanced" || x === "nz") : [];
  } catch {
    return [];
  }
}

export function writeFolds(store: Pick<Storage, "setItem"> | undefined, folds: readonly SettingsFold[]): void {
  try {
    store?.setItem(FOLD_KEY, JSON.stringify([...new Set(folds)].sort()));
  } catch {
    // Private windows may refuse storage; the folds then start closed.
  }
}
