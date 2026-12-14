/**
 * Reasons on judgement settings (UI-REASON-001 to 003): the airport's own reason for each allocation rule, tilt, WACC
 * choice, opex forecast and Explain item in the ComCom checks, kept in the save file and shown beside the chart or
 * check it affects. Pure, so the keys and lists can be tested without a browser.
 */
import { createContext } from "react";
import type { Table } from "../contracts/table.js";
import type { StepChart } from "./story.js";

export type ReasonKind = "allocation" | "tilt" | "wacc" | "opex" | "check";

/** The key a reason is kept under in the save file. */
export const reasonKey = {
  /** One allocation rule: how a cost pool is shared out. */
  allocation: (pool: string) => `allocation:${pool}`,
  tilt: (version: string) => `tilt:${version}`,
  wacc: (version: string) => `wacc:${version}`,
  opex: (version: string) => `opex:${version}`,
  /** An Explain item in the ComCom checks, for one version and pricing period. */
  check: (version: string, period: string, check: string) => `check:${version}:${period}:${check}`,
};

export interface JudgementItem {
  key: string;
  kind: ReasonKind;
  /** What the reason is for, in words: "Allocation of Corporate", "Tilt", "WACC", "Opex forecast". */
  label: string;
}

/** The allocation rules of a model: one per pool that shares its costs out (the From column of allocators). */
export function allocationPools(allocators: Table | undefined): string[] {
  if (!allocators || !allocators.columns.some((c) => c.name === "From")) return [];
  return [...new Set(allocators.rows.map((r) => String(r.From ?? "")).filter(Boolean))].sort();
}

/**
 * The judgement settings a version carries (UI-REASON-001), in this order: each allocation rule, then its tilt, WACC
 * and opex forecast.
 */
export function judgementItems(version: string, allocators: Table | undefined): JudgementItem[] {
  return [
    ...allocationPools(allocators).map((p): JudgementItem => ({ key: reasonKey.allocation(p), kind: "allocation", label: `Allocation of ${p}` })),
    { key: reasonKey.tilt(version), kind: "tilt", label: "Tilt" },
    { key: reasonKey.wacc(version), kind: "wacc", label: "WACC" },
    { key: reasonKey.opex(version), kind: "opex", label: "Opex forecast" },
  ];
}

/** Which judgement settings a story step's chart shows the effect of (UI-REASON-002), so their reasons sit beside it. */
export function stepReasonKinds(topic: string, chart: StepChart): ReasonKind[] {
  if (topic === "allocation" || topic === "capexAllocation") return ["allocation"];
  if (topic === "opex") return ["opex"];
  if (chart.kind === "decision" && chart.decision === "wacc") return ["wacc"];
  if (chart.kind === "view" && chart.name === "pricingSettings") return ["wacc", "tilt"];
  if (chart.kind === "view" && (chart.name === "parameters" || chart.name === "waccCalculator" || chart.name === "waccByYear")) return ["wacc"];
  if (chart.kind === "view" && chart.name === "settingWhatIf") return ["wacc", "tilt"];
  if (chart.kind === "decision" && (chart.decision === "tilt" || chart.decision === "priceRise")) return ["tilt"];
  return [];
}

/** The reasons given for a step: each item of its kinds that has a reason, with the reason. */
export function stepReasons(kinds: ReasonKind[], items: JudgementItem[], reasons: Readonly<Record<string, string>>): (JudgementItem & { reason: string })[] {
  return items.filter((i) => kinds.includes(i.kind) && reasons[i.key]?.trim()).map((i) => ({ ...i, reason: reasons[i.key]!.trim() }));
}

/** The reasons kept, and a way to set one (an empty text takes it away). Provided by the app shell. */
export const ReasonsContext = createContext<{ reasons: Readonly<Record<string, string>>; set: (key: string, text: string) => void; allocators?: Table | undefined; editable: boolean }>({
  reasons: {},
  set: () => {},
  editable: false,
});
