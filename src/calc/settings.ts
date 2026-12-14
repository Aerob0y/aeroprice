/** Typed readers for settings, so a wrong type fails loudly at the node boundary. */
import type { SettingValue } from "../contracts/state.js";

export function intSetting(settings: Readonly<Record<string, SettingValue>>, key: string): number {
  const v = settings[key];
  if (typeof v !== "number" || !Number.isInteger(v)) throw new Error(`Setting ${key} must be a whole number, got ${String(v)}`);
  return v;
}

export function stringSetting(settings: Readonly<Record<string, SettingValue>>, key: string): string {
  const v = settings[key];
  if (typeof v !== "string") throw new Error(`Setting ${key} must be text, got ${String(v)}`);
  return v;
}

/** The optional setting holding a key's earlier treatment, e.g. `cashFlowTimingEarlier` (spec CALC-SPLIT-001). */
export const earlierKey = (key: string): string => `${key}Earlier`;

/** One earlier treatment: `value` applied up to and including financial year `to`. */
export interface EarlierTreatment {
  value: string;
  to: number;
}

/**
 * Parse an earlier-treatment setting: "mid-year to FY2032" or several, earliest first,
 * "end-year to FY2027; mid-year to FY2032". Blank or missing means none (spec CALC-SPLIT-001).
 */
export function parseEarlier(settings: Readonly<Record<string, SettingValue>>, key: string): EarlierTreatment[] {
  const raw = settings[earlierKey(key)];
  if (raw === undefined || raw === null || String(raw).trim() === "") return [];
  const out: EarlierTreatment[] = [];
  for (const part of String(raw).split(";").map((p) => p.trim()).filter((p) => p !== "")) {
    const m = /^(.+?)\s+to\s+FY(\d{4})$/i.exec(part);
    if (!m) throw new Error(`${earlierKey(key)}: "${part}" should look like "mid-year to FY2032"`);
    const t = { value: m[1]!.trim(), to: Number(m[2]) };
    const prev = out[out.length - 1];
    if (prev && t.to <= prev.to) throw new Error(`${earlierKey(key)}: list earlier treatments earliest first, each ending after the one before`);
    out.push(t);
  }
  return out;
}

/**
 * The value of a setting in financial year `fy`: the first earlier treatment whose end year is
 * `fy` or later, otherwise the setting itself (spec CALC-SPLIT-001). Numbers stay numbers.
 */
export function settingAt(settings: Readonly<Record<string, SettingValue>>, key: string, fy: number): SettingValue {
  const current = settings[key];
  for (const t of parseEarlier(settings, key)) {
    if (fy <= t.to) return typeof current === "number" ? Number(t.value) : t.value;
  }
  if (current === undefined) throw new Error(`Setting ${key} is not set`);
  return current;
}

/** The settings that may carry an earlier treatment (spec CALC-SPLIT-001). */
export const SPLIT_SETTINGS = ["cashFlowTiming", "revenueDaysBeforeYearEnd", "expenditureDaysBeforeYearEnd", "firstYearDepreciation", "assetGrowthBasis"] as const;
export const EARLIER_SETTINGS = SPLIT_SETTINGS.map(earlierKey);
