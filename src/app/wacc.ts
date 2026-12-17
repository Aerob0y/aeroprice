/**
 * WACC calculator, applying the result (UI-WACC-002): the edits that put a calculated WACC into the parameters
 * source for one version and the years of one pricing period, so the forecast prices on it. Rows already dated in
 * those years are changed in place (two rows in one year would add up); the rest are added under the source's own
 * header row. A version below this one that sets one of these parameters itself, undated, keeps its own value: it
 * gets a dated row of it, so the new dated rows do not reach it by inheritance. Pure, so the edits can be tested.
 */
import { versionColumnName } from "../inputs/marking.js";
import { financialYearOf } from "../calc/time.js";
import type { WaccInputs, WaccResult } from "../calc/wacc.js";
import type { AppState, Edit } from "../state/app.js";

export const PARAMETERS_SOURCE = "parameters";

/** Whether the forecast takes the post-tax WACC with no interest in tax (ComCom's ID form) or the vanilla WACC with it. */
export type WaccBasis = "post-tax" | "vanilla";

/** The parameter names the calculator keeps its inputs under, so it reopens on them (the record rows). */
export const RECORD = {
  riskFree: "WACC: Risk-free rate",
  debtPremium: "WACC: Debt premium",
  debtIssuance: "WACC: Debt issuance costs",
  assetBeta: "WACC: Asset beta",
  tamrp: "WACC: TAMRP",
  investorTax: "WACC: Investor tax rate",
  standardError: "WACC: Standard error",
  percentile: "WACC: Percentile",
} as const;

/** The first day of financial year `fy`, e.g. FY2028 with a June year end -> 2027-07-01. */
export function fyStart(fy: number, yearEndMonth: number): string {
  return yearEndMonth === 12 ? `${fy}-01-01` : `${fy - 1}-${String(yearEndMonth + 1).padStart(2, "0")}-01`;
}

/** The rows to write: name, value, unit; the WACC rows in every year, the record rows in the first year only. */
export function waccRows(inputs: WaccInputs, result: WaccResult, basis: WaccBasis): { every: [string, string, string][]; first: [string, string, string][] } {
  const wacc = basis === "post-tax" ? result.postTaxAt : result.vanillaAt;
  return {
    every: [
      ["WACC", wacc.toString(), "rate"],
      ["Leverage", inputs.leverage, "share"],
      ["Cost of debt", result.costOfDebt.toString(), "rate"],
      ["Notional interest", basis === "post-tax" ? "0" : "1", ""],
    ],
    first: [
      [RECORD.riskFree, inputs.riskFree, "rate"],
      [RECORD.debtPremium, inputs.debtPremium, "rate"],
      [RECORD.debtIssuance, inputs.debtIssuance, "rate"],
      [RECORD.assetBeta, inputs.assetBeta, ""],
      [RECORD.tamrp, inputs.tamrp, "rate"],
      [RECORD.investorTax, inputs.investorTax, "rate"],
      [RECORD.standardError, inputs.standardError, ""],
      [RECORD.percentile, String(inputs.percentile), ""],
    ],
  };
}

/** Each version's children, from the versions source. */
function childrenOf(state: AppState): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const src = state.sources.versions;
  if (!src) return out;
  const header = (src.raw[0] ?? []).map((h) => h.trim());
  const [v, par] = [header.indexOf(versionColumnName(src.marking) ?? "Version"), header.indexOf("Parent")];
  if (v < 0 || par < 0) return out;
  for (const r of src.raw.slice(1)) {
    const parent = (r[par] ?? "").trim();
    if (parent) out.set(parent, [...(out.get(parent) ?? []), (r[v] ?? "").trim()]);
  }
  return out;
}

/** The edits that write the WACC into `version` for the financial years `fys` (in order, the period's first first). */
export function waccEdits(state: AppState, version: string, fys: readonly number[], inputs: WaccInputs, result: WaccResult, basis: WaccBasis, yearEndMonth: number): Edit[] {
  const { every, first } = waccRows(inputs, result, basis);
  return parameterEdits(state, version, fys, every, first, yearEndMonth);
}

/**
 * A WACC typed for a pricing on the Options page (UI-OPT-004): the edits that set `WACC` to `rate` (a decimal) in
 * `version` for each financial year from `fromFY` to `lastFY`, as the calculator writes it (rows dated in those years
 * changed in place, versions below that set their own undated WACC keeping it).
 */
export function waccFromEdits(state: AppState, version: string, rate: string, fromFY: number, lastFY: number, yearEndMonth: number): Edit[] {
  if (!/^-?\d+(\.\d+)?$/.test(rate.trim())) throw new Error(`"${rate}" is not a rate`);
  if (fromFY > lastFY) throw new Error(`FY${fromFY} is after the model's last year`);
  const fys = Array.from({ length: lastFY - fromFY + 1 }, (_, i) => fromFY + i);
  return parameterEdits(state, version, fys, [["WACC", rate.trim(), "rate"]], [], yearEndMonth);
}

/** Write rows `every` in each of `fys`, and `first` in the first of them, into `version` of the parameters source. */
function parameterEdits(state: AppState, version: string, fys: readonly number[], every: readonly [string, string, string][], first: readonly [string, string, string][], yearEndMonth: number): Edit[] {
  const src = state.sources[PARAMETERS_SOURCE];
  if (!src) throw new Error("There is no parameters dataset to put the WACC in");
  if (!fys.length) throw new Error("Pick a pricing period for the WACC");
  const header = (src.raw[0] ?? []).map((h) => h.trim());
  const dateName = src.marking.columns.find((c) => c.role === "date")?.name;
  const col = (name: string | undefined) => (name === undefined ? -1 : header.indexOf(name));
  const [v, d, p, val, u] = [col(versionColumnName(src.marking) ?? "Version"), col(dateName), col("Parameter"), col("Value"), col("Unit")];
  if (v < 0 || d < 0 || p < 0 || val < 0) throw new Error("The parameters dataset needs Version, a date, Parameter and Value columns");
  const fyOf = (cell: string) => (/^\d{4}-\d{2}-\d{2}/.test(cell.trim()) ? financialYearOf(cell.trim().slice(0, 10), yearEndMonth) : null);
  const edits: Edit[] = [];
  const added: string[][] = [];
  const write = (fy: number, [name, value, unit]: [string, string, string], who = version) => {
    const row = src.raw.findIndex((r, i) => i > 0 && (r[v] ?? "").trim() === who && (r[p] ?? "").trim() === name && fyOf(r[d] ?? "") === fy);
    if (row > 0) {
      edits.push({ kind: "setCell", dataset: PARAMETERS_SOURCE, row, col: val, value });
      if (u >= 0 && (src.raw[row]![u] ?? "") !== unit) edits.push({ kind: "setCell", dataset: PARAMETERS_SOURCE, row, col: u, value: unit });
      return;
    }
    const cells = header.map(() => "");
    cells[v] = who;
    cells[d] = fyStart(fy, yearEndMonth);
    cells[p] = name;
    cells[val] = value;
    if (u >= 0) cells[u] = unit;
    added.push(cells);
  };
  const before = (who: string, name: string, fy: number) => src.raw.some((r, i) => i > 0 && (r[v] ?? "").trim() === who && (r[p] ?? "").trim() === name && fyOf(r[d] ?? "") === fy);
  const undated = (who: string, name: string) => src.raw.find((r, i) => i > 0 && (r[v] ?? "").trim() === who && (r[p] ?? "").trim() === name && (r[d] ?? "").trim() === "");
  // Versions below this one that set a parameter undated would pick up the new dated rows by inheritance; each such
  // version that sets it itself, with no dated row of its own in between, keeps its own value as a dated row.
  const pins: { who: string; row: [string, string, string]; fy: number }[] = [];
  const children = childrenOf(state);
  const walk = (parent: string, path: string[]) => {
    for (const child of children.get(parent) ?? []) {
      const chain = [...path, child];
      for (const fy of fys) {
        for (const [name] of every) {
          if (before(version, name, fy) || chain.some((x) => before(x, name, fy))) continue;
          const own = undated(child, name);
          if (own) pins.push({ who: child, fy, row: [name, (own[val] ?? "").trim(), u >= 0 ? (own[u] ?? "").trim() : ""] });
        }
      }
      walk(child, chain);
    }
  };
  walk(version, []);
  for (const fy of fys) for (const r of every) write(fy, r);
  for (const r of first) write(fys[0]!, r);
  for (const pin of pins) write(pin.fy, pin.row, pin.who);
  if (added.length) edits.push({ kind: "addRows", dataset: PARAMETERS_SOURCE, rows: added });
  return edits;
}
