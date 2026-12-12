/**
 * Wash-up triggers and options shared by the capex and volume wash-ups (spec CALC-WASH-006, CALC-VWASH-001).
 * DRAFT: the settings here are a first framing for discussion; see docs/plans/washup-options.md.
 *
 * A trigger is text: "" (off), "Full" or "0" (any difference), "5%" (more than 5% of the priced value)
 * or a plain number such as "50000" (more than that many units, in the value's own unit).
 */
import type { SettingValue } from "../contracts/state.js";
import { Decimal } from "./decimal.js";

export type Trigger = { kind: "off" } | { kind: "percent"; value: Decimal } | { kind: "absolute"; value: Decimal };

const ZERO = new Decimal(0);

/** Read a trigger setting; a missing setting gives `fallback`. A value that is not a trigger is an error. */
export function parseTrigger(settings: Readonly<Record<string, SettingValue>>, key: string, fallback: string): Trigger {
  const raw = settings[key];
  const s = (raw === undefined || raw === null ? fallback : String(raw)).trim();
  if (s === "") return { kind: "off" };
  if (/^full$/i.test(s)) return { kind: "absolute", value: ZERO };
  const pct = /^(\d+(?:\.\d+)?)\s*%$/.exec(s);
  if (pct) return { kind: "percent", value: new Decimal(pct[1]!).dividedBy(100) };
  if (/^\d+(?:\.\d+)?$/.test(s)) return { kind: "absolute", value: new Decimal(s) };
  throw new Error(`Setting ${key} must be blank, "Full", a percentage such as 5% or a number such as 50000, got "${s}"`);
}

/** The band a difference must exceed: the trigger's amount, or its share of the priced value (as a size). */
export function band(trigger: Trigger, priced: Decimal): Decimal {
  if (trigger.kind === "off") return ZERO;
  return trigger.kind === "percent" ? priced.abs().times(trigger.value) : trigger.value;
}

/** Whether `actual - priced` sets off the trigger: more than the band; with a zero band, any difference. */
export function triggered(trigger: Trigger, priced: Decimal, actual: Decimal): boolean {
  if (trigger.kind === "off") return false;
  const diff = actual.minus(priced).abs();
  return !diff.isZero() && diff.gt(band(trigger, priced));
}

/** Read a setting that must be one of `options`; missing gives the first. */
export function choiceSetting<T extends string>(settings: Readonly<Record<string, SettingValue>>, key: string, options: readonly T[]): T {
  const raw = settings[key];
  const s = raw === undefined || raw === null || String(raw).trim() === "" ? options[0]! : String(raw).trim();
  const hit = options.find((o) => o.toLowerCase() === s.toLowerCase());
  if (!hit) throw new Error(`Setting ${key} must be one of ${options.map((o) => `"${o}"`).join(", ")}, got "${s}"`);
  return hit;
}
