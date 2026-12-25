/**
 * Annual reset as one step (UI-RESET-001, CALC-PRICING-010): inside a multi-year pricing period, make an option that
 * keeps the prices charged so far (the pricings file's Charged to column), takes a new traffic version and a new WACC
 * (typed, or moved by a new risk-free rate through the WACC build-up) from the next year, and is compared with the
 * pricing it resets, so the bridge between the two says what moved next year's price.
 */
import DecimalBase from "decimal.js";
import { CHART_NAME_COLUMN, CHARGED_TO_COLUMN, inputVersionOf, PRICINGS, readPricings } from "../calc/pricings.js";
import { financialYearOf } from "../calc/time.js";
import { resolveVersion } from "../calc/versions.js";
import { waccChange } from "../calc/wacc.js";
import type { ModelState } from "../contracts/state.js";
import type { AppState, Edit } from "../state/app.js";
import { freshName } from "./pricings.js";
import { waccFromEdits } from "./wacc.js";
import { versionWaccInputs } from "./whatIf.js";

export interface ResetAsk {
  /** The last financial year already charged (e.g. 2029); the reset re-prices from the year after. */
  chargedTo: number;
  /** The traffic version to price the rest of the period on; blank keeps the pricing's. */
  traffic?: string;
  /** The WACC from the next year on, as a rate (0.072); blank keeps the pricing's. */
  wacc?: string;
  /** Or a new risk-free rate (0.045): the WACC moves by what the build-up says (CALC-NAMED-002). */
  riskFree?: string;
}

const NUMBER = /^-?\d+(\.\d+)?$/;
const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

/** A parameters version's WACC in a financial year: its row dated in the latest year up to it, else its undated row. */
export function waccIn(raw: ModelState, paramsVersion: string, fy: number, yearEndMonth: number): string | null {
  const t = raw.datasets.parameters;
  if (!t) return null;
  const rows = raw.datasets.versions ? resolveVersion(t, raw.datasets.versions, paramsVersion).rows : t.rows.filter((r) => text(r.Version) === paramsVersion);
  let best: { fy: number; value: string } | null = null;
  let undated: string | null = null;
  for (const r of rows) {
    if (text(r.Parameter) !== "WACC" || text(r.Value) === "") continue;
    const d = text(r.Date);
    if (!d) { undated = text(r.Value); continue; }
    const at = /^\d{4}-\d{2}-\d{2}/.test(d) ? financialYearOf(d.slice(0, 10), yearEndMonth) : null;
    if (at !== null && at <= fy && (!best || at >= best.fy)) best = { fy: at, value: text(r.Value) };
  }
  return best?.value ?? undated;
}

/**
 * UI-RESET-001: the edits that make the reset option of `pricing`, and its name. The option is a copy of the pricing
 * named "<pricing> reset FY<next>", compared with it, Charged to FY<chargedTo>, on the traffic version asked for;
 * a new WACC goes into a parameters version of the option's own (a child of the pricing's, the same name as the
 * option) from the next year to the last model year, so the pricing reset is left as it was.
 */
export function resetEdits(state: AppState, raw: ModelState, pricing: string, ask: ResetAsk, lastFY: number, yearEndMonth: number): { edits: Edit[]; show: string } {
  const src = state.sources[PRICINGS];
  if (!src) throw new Error("There is no pricings file");
  const p = readPricings(raw)?.find((x) => x.name === pricing);
  if (!p) throw new Error(`No pricing called "${pricing}"`);
  const next = ask.chargedTo + 1;
  if (next > lastFY) throw new Error(`FY${ask.chargedTo} is the model's last year, so there is no next year to reset`);
  const name = freshName(state, `${pricing} reset FY${next}`);
  const header = (src.raw[0] ?? []).map((h) => h.trim());
  const row = src.raw.findIndex((r, i) => i > 0 && text(r[header.indexOf("Pricing")]) === pricing);

  // The WACC from next year: typed, or the pricing's WACC that year moved by the build-up for the new risk-free rate.
  const params = inputVersionOf(p, "parameters");
  let wacc: string | null = null;
  if (text(ask.wacc)) {
    if (!NUMBER.test(text(ask.wacc))) throw new Error(`"${ask.wacc}" is not a rate`);
    wacc = text(ask.wacc);
  } else if (text(ask.riskFree)) {
    if (!NUMBER.test(text(ask.riskFree))) throw new Error(`"${ask.riskFree}" is not a rate`);
    const base = versionWaccInputs(raw, pricing);
    const now = params ? waccIn(raw, params, next, yearEndMonth) : null;
    if (!base || now === null) throw new Error(`${pricing} has no WACC in its parameters to move`);
    wacc = new DecimalBase(now).plus(waccChange(base.inputs, "riskFree", text(ask.riskFree), base.basis).toString()).toDecimalPlaces(6).toString();
  }
  if (wacc !== null && !params) throw new Error(`${pricing} names no parameters version to start the new WACC from`);

  // The new pricings row, with the Charged to (and Parameters, when a new WACC needs it) column added when missing.
  const cols = [...header];
  for (const c of [CHARGED_TO_COLUMN, ...(wacc !== null ? ["Parameters"] : [])]) if (!cols.includes(c)) cols.push(c);
  const raws = src.raw.map((r, i) => (i === 0 ? cols : cols.map((_, j) => r[j] ?? "")));
  const from = raws[row]!;
  const cell = (h: string, i: number) => {
    if (h === "Pricing") return name;
    if (h === "Status") return "Option";
    if (h === "Show" || h === "Set on" || h === "Notes" || h === CHART_NAME_COLUMN) return "";
    if (h === "Compare with") return pricing;
    if (h === "Description") return `Annual reset of ${pricing}: charged to FY${ask.chargedTo}, priced again from FY${next}`;
    if (h === CHARGED_TO_COLUMN) return `FY${ask.chargedTo}`;
    if (h === "Traffic" && text(ask.traffic)) return text(ask.traffic);
    if (h === "Parameters" && wacc !== null) return name;
    return from[i] ?? "";
  };
  raws.push(cols.map(cell));
  let marking = src.marking;
  const added = cols.filter((c) => !header.includes(c));
  if (marking && added.length) marking = { ...marking, columns: [...marking.columns, ...added.map((c) => ({ name: c, role: "attribute" as const, type: "string" as const }))] };
  const edits: Edit[] = [{ kind: "removeSource", dataset: PRICINGS }, { kind: "addSource", dataset: PRICINGS, source: { ...src, raw: raws, ...(marking ? { marking } : {}) } }];

  if (wacc !== null) {
    const versions = state.sources.versions;
    if (!versions) throw new Error("There is no versions list to add the reset's parameters to");
    const vh = (versions.raw[0] ?? []).map((h) => h.trim());
    if (versions.raw.some((r, i) => i > 0 && text(r[vh.indexOf("Version")]) === name)) throw new Error(`There is already a version called "${name}"`);
    edits.push({ kind: "addRow", dataset: "versions", cells: vh.map((h) => (h === "Version" ? name : h === "Parent" ? params! : h === "Description" ? `WACC for ${name} from FY${next}` : "")) });
    edits.push(...waccFromEdits(state, name, wacc, next, lastFY, yearEndMonth));
  }
  return { edits, show: name };
}
