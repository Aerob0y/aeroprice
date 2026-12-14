/**
 * The Pricing tab's Settings page (UI-NAV-004): every lever the airport sets, in words, for the chosen version and the
 * compared-with version side by side, with the ones that differ marked. Pure, so the rows can be tested.
 */
import type { Table } from "../contracts/table.js";
import { DECISIONS, rowsInWords, settingWords, type DecisionId } from "./decisions.js";

/** A version's pricing assumptions as its runs use them (price escalation). */
export type PricingAssumptions = (version: string) => Readonly<Record<string, string | number | undefined>>;

export interface SettingRow {
  label: string;
  chosen: string;
  /** "" with no compared-with version. */
  compared: string;
  differs: boolean;
  /** The What-if setting that tries it, if there is one. */
  whatIf: DecisionId | null;
}

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v));

/** A version's rows of these parameters in words; `unset` when it has none. */
function rowsOf(parameters: Table | undefined, version: string, names: string[], unset: string): string {
  const rows = (parameters?.rows ?? []).filter((r) => text(r.Version) === version && names.includes(text(r.Parameter)) && r.Value !== null && r.Value !== undefined);
  return rowsInWords(rows.map((r) => ({ parameter: text(r.Parameter), value: r.Value, fy: text(r.FY) })), unset);
}

/** Whether the WACC is post-tax (no interest in tax, ComCom's IRR test) or vanilla, from `Notional interest`. */
function basisWords(parameters: Table | undefined, version: string): string {
  const rows = (parameters?.rows ?? []).filter((r) => text(r.Version) === version && text(r.Parameter) === "Notional interest" && r.Value !== null && r.Value !== undefined);
  const vanilla = rows.some((r) => text(r.Value) === "1");
  const post = rows.length === 0 || rows.some((r) => text(r.Value) !== "1");
  return vanilla && post ? "post-tax in some years, vanilla in others" : vanilla ? "vanilla (tax with notional interest)" : "post-tax (tax without interest, ComCom's IRR test)";
}

function escalationWords(value: string | number | undefined): string {
  if (value === undefined || value === "") return "not set";
  return value === "CPI" ? "with CPI" : value === "Flat" ? "flat (no CPI)" : String(value);
}

/**
 * UI-NAV-004: the rows, in order: WACC, WACC basis, cost of debt, leverage, tax rate, CPI, price escalation, price tilt,
 * asset charge profile, WIP return, revaluation. Rates as percentages, switches in words, a year-by-year rate as its
 * first and last years; a row differs when the two versions' words differ.
 */
export function settingRows(parameters: Table | undefined, pricing: PricingAssumptions, chosen: string, compared: string | null): SettingRow[] {
  const b = compared && compared !== chosen ? compared : null;
  const rows: { label: string; words: (v: string) => string; whatIf: DecisionId | null }[] = [
    { label: "WACC", words: (v) => settingWords(parameters, v, "wacc").replace(/(^|, | … )WACC /g, "$1"), whatIf: "wacc" },
    { label: "WACC basis", words: (v) => basisWords(parameters, v), whatIf: null },
    ...(["Cost of debt", "Leverage", "Tax rate", "CPI"] as const).map((name) => ({ label: name, words: (v: string) => rowsOf(parameters, v, [name], "not set").replace(new RegExp(`(^|, | … )${name} `, "g"), "$1"), whatIf: null })),
    { label: "Price escalation", words: (v) => escalationWords(pricing(v).priceEscalation), whatIf: null },
    ...(["priceRise", "tilt", "wipReturn", "revaluation"] as const).map((id) => ({ label: DECISIONS[id].label, words: (v: string) => settingWords(parameters, v, id), whatIf: id })),
  ];
  return rows.map((r) => {
    const a = r.words(chosen);
    const c = b ? r.words(b) : "";
    return { label: r.label, chosen: a, compared: c, differs: b !== null && a !== c, whatIf: r.whatIf };
  });
}
