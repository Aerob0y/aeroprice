/**
 * WACC scenarios (UI-WACC-003 to 006): the WACC page's one table, a column per scenario with its inputs on top and
 * its results below, and the chart of the risk-free rate and a scenario's WACC by month. Pure, so the columns, the
 * fallbacks and the figures can be tested.
 *
 * Columns, in order: this model's inputs (the calculator's), the Commission's airport parameters (2023 IMs) and its
 * draft 2026 amendment, then each scenario of the optional `wacc_scenarios` input file (Scenario, Parameter, Value),
 * in file order. A scenario's blank input takes this model's, shown as borrowed, so a reference column with only its
 * own beta and leverage still gives a WACC on today's rates.
 */
import { Decimal } from "../calc/decimal.js";
import { annualise, COMCOM_AIRPORTS, interpolatedYield, PERCENTILE_Z, waccBuildUp, type WaccInputs, type WaccResult, type YieldDay } from "../calc/wacc.js";

export const WACC_SCENARIOS = "wacc_scenarios";

export type InputKey = keyof WaccInputs;

/** The input rows, in table order, with the name a scenarios file uses for each and whether it is a rate (shown as %). */
export const INPUT_ROWS: readonly { key: InputKey; name: string; rate: boolean }[] = [
  { key: "riskFree", name: "Risk-free rate", rate: true },
  { key: "debtPremium", name: "Debt premium", rate: true },
  { key: "debtIssuance", name: "Debt issuance costs", rate: true },
  { key: "leverage", name: "Leverage", rate: true },
  { key: "assetBeta", name: "Asset beta", rate: false },
  { key: "tamrp", name: "TAMRP", rate: true },
  { key: "corporateTax", name: "Corporate tax rate", rate: true },
  { key: "investorTax", name: "Investor tax rate", rate: true },
  { key: "standardError", name: "Standard error", rate: false },
  { key: "percentile", name: "Percentile", rate: false },
];

/** The result rows, in table order (the published WACC only where a scenario states one). */
export const RESULT_ROWS: readonly { key: keyof WaccResult | "stated"; name: string }[] = [
  { key: "equityBeta", name: "Equity beta" },
  { key: "costOfDebt", name: "Cost of debt" },
  { key: "costOfEquity", name: "Cost of equity" },
  { key: "vanilla", name: "Vanilla WACC (mid-point)" },
  { key: "postTax", name: "Post-tax WACC (mid-point)" },
  { key: "vanillaAt", name: "Vanilla WACC at the percentile" },
  { key: "postTaxAt", name: "Post-tax WACC at the percentile" },
  { key: "stated", name: "WACC as published" },
];

/** The name a scenarios file gives the WACC its source published, kept beside the WACC worked out from the inputs. */
export const STATED = "Published WACC";

/** A scenario's own inputs as decimal text (rates as decimals, 0.0435), any of them missing. */
export type ScenarioInputs = Partial<Record<InputKey, string>>;

export interface Scenario {
  name: string;
  /** Where it comes from: this model, built in (the Commission's), or the scenarios file. */
  source: "model" | "builtin" | "file";
  inputs: ScenarioInputs;
  /** The WACC the source published, if the file gives one. */
  stated?: string;
}

/** The Commission's columns (UI-WACC-003): the 2023 IMs as applied in [2026] NZCC 30, and the draft 2026 amendment. */
export const COMCOM_SCENARIOS: readonly Scenario[] = [
  { name: "ComCom IMs (2023)", source: "builtin", inputs: { ...COMCOM_AIRPORTS, percentile: String(COMCOM_AIRPORTS.percentile) } },
  { name: "ComCom draft amendment (2026)", source: "builtin", inputs: { ...COMCOM_AIRPORTS, percentile: String(COMCOM_AIRPORTS.percentile), assetBeta: "0.62", leverage: "0.29", standardError: "0.0202" } },
];

const cell = (row: readonly string[], i: number) => (i < 0 ? "" : (row[i] ?? "").trim());

/**
 * The scenarios in a `wacc_scenarios` file's cells (UI-WACC-004): header Scenario, Parameter, Value; a parameter by
 * the name in INPUT_ROWS (any case) or "Published WACC"; rates as decimals; scenarios in the order they first appear.
 * A row that cannot be read is an error naming it.
 */
export function readScenarios(raw: readonly (readonly string[])[] | undefined): Scenario[] {
  if (!raw || raw.length < 2) return [];
  const header = raw[0]!.map((h) => h.trim().toLowerCase());
  const [s, p, v] = ["scenario", "parameter", "value"].map((n) => header.indexOf(n));
  if (s! < 0 || p! < 0 || v! < 0) throw new Error("wacc_scenarios needs the columns Scenario, Parameter and Value");
  const out: Scenario[] = [];
  raw.slice(1).forEach((row, i) => {
    const [name, parameter, value] = [cell(row, s!), cell(row, p!), cell(row, v!)];
    if (!name && !parameter && !value) return;
    const line = `wacc_scenarios row ${i + 2}`;
    if (!name) throw new Error(`${line}: no Scenario`);
    let sc = out.find((x) => x.name === name);
    if (!sc) out.push((sc = { name, source: "file", inputs: {} }));
    if (value === "") return;
    let n: Decimal;
    try {
      n = new Decimal(value);
    } catch {
      throw new Error(`${line}: "${value}" is not a number`);
    }
    if (parameter.toLowerCase() === STATED.toLowerCase()) {
      sc.stated = n.toString();
      return;
    }
    const input = INPUT_ROWS.find((r) => r.name.toLowerCase() === parameter.toLowerCase());
    if (!input) throw new Error(`${line}: "${parameter}" is not a WACC input (${[...INPUT_ROWS.map((r) => r.name), STATED].join(", ")})`);
    if (input.key === "percentile" && PERCENTILE_Z[Number(value)] === undefined) throw new Error(`${line}: Percentile must be one of ${Object.keys(PERCENTILE_Z).join(", ")}`);
    sc.inputs[input.key] = n.toString();
  });
  return out;
}

export interface ScenarioColumn {
  scenario: Scenario;
  /** Every input, the scenario's own or this model's where the scenario leaves it blank. */
  inputs: Record<InputKey, string>;
  /** The inputs taken from this model. */
  borrowed: InputKey[];
  result: WaccResult | null;
  error: string | null;
}

/**
 * The table's columns (UI-WACC-003, 005): this model's first, then the Commission's, then the file's. A blank input
 * takes this model's value and is marked borrowed; a column whose inputs cannot be worked out gives its error.
 */
export function scenarioColumns(model: Record<InputKey, string>, file: readonly Scenario[], comcom = true): ScenarioColumn[] {
  // The Commission's columns show with NZ regulation on (UI-SET-003).
  const all: Scenario[] = [{ name: "This model", source: "model", inputs: model }, ...(comcom ? COMCOM_SCENARIOS : []), ...file];
  return all.map((scenario) => {
    const borrowed = INPUT_ROWS.map((r) => r.key).filter((k) => scenario.source !== "model" && (scenario.inputs[k] ?? "") === "");
    const inputs = Object.fromEntries(INPUT_ROWS.map((r) => [r.key, borrowed.includes(r.key) ? model[r.key] : scenario.inputs[r.key]!])) as Record<InputKey, string>;
    try {
      return { scenario, inputs, borrowed, result: waccBuildUp(asInputs(inputs)), error: null };
    } catch (e) {
      return { scenario, inputs, borrowed, result: null, error: e instanceof Error ? e.message : String(e) };
    }
  });
}

function asInputs(i: Record<InputKey, string>): WaccInputs {
  for (const r of INPUT_ROWS) if ((i[r.key] ?? "").trim() === "") throw new Error(`No ${r.name.toLowerCase()}`);
  return { ...i, percentile: Number(i.percentile) };
}

/** A value for the table: rates as % to 2 places, beta and standard error as given, the percentile as "50th". */
export function showInput(key: InputKey, value: string): string {
  if (value.trim() === "") return "–";
  if (key === "percentile") return `${value}th`;
  const r = INPUT_ROWS.find((x) => x.key === key)!;
  return r.rate ? `${new Decimal(value).times(100).toFixed(2)}%` : new Decimal(value).toString();
}

/** A result for the table: equity beta to 2 places, every rate as % to 2 places. */
export function showResult(key: (typeof RESULT_ROWS)[number]["key"], c: ScenarioColumn): string {
  if (key === "stated") return c.scenario.stated ? `${new Decimal(c.scenario.stated).times(100).toFixed(2)}%` : "–";
  if (!c.result) return "–";
  const v = c.result[key];
  return key === "equityBeta" ? v.toFixed(2) : `${v.times(100).toFixed(2)}%`;
}

/**
 * The table as rows of text for CSV and Excel (UI-WACC-005): a header of Item then each scenario, the inputs, then
 * the results, exactly as shown; a borrowed input is marked "(this model)".
 */
export function scenarioTable(cols: readonly ScenarioColumn[]): string[][] {
  const head = ["Item", ...cols.map((c) => c.scenario.name)];
  const inputs = INPUT_ROWS.map((r) => [r.name, ...cols.map((c) => `${showInput(r.key, c.inputs[r.key])}${c.borrowed.includes(r.key) ? " (this model)" : ""}`)]);
  const results = RESULT_ROWS.filter((r) => r.key !== "stated" || cols.some((c) => c.scenario.stated)).map((r) => [r.name, ...cols.map((c) => showResult(r.key, c))]);
  return [head, ...inputs, ...results];
}

export interface MonthlyPoint {
  /** "2026-03" */
  month: string;
  /** The month's average annualised yield for the term, as a decimal (unrounded). */
  riskFree: Decimal;
  /** The scenario's WACC on that month's rate: post-tax and vanilla, at its percentile. */
  postTax: Decimal | null;
  vanilla: Decimal | null;
}

/**
 * The chart's months (UI-WACC-006): for every calendar month with yields spanning the term, the average annualised
 * interpolated yield (as CALC-WACC-001 and 002 give each day), and the scenario's WACC with that rate as its
 * risk-free rate and its other inputs unchanged.
 */
export function monthlyWacc(days: readonly YieldDay[], termYears: number, inputs: Record<InputKey, string>): MonthlyPoint[] {
  const byMonth = new Map<string, Decimal[]>();
  for (const d of days) {
    const y = interpolatedYield(d.date, termYears, d.bonds);
    if (!y) continue;
    const m = d.date.slice(0, 7);
    byMonth.set(m, [...(byMonth.get(m) ?? []), annualise(y.dividedBy(100))]);
  }
  return [...byMonth.keys()].sort().map((month) => {
    const list = byMonth.get(month)!;
    const riskFree = list.reduce((s, x) => s.plus(x), new Decimal(0)).dividedBy(list.length);
    try {
      const r = waccBuildUp(asInputs({ ...inputs, riskFree: riskFree.toString() }));
      return { month, riskFree, postTax: r.postTaxAt, vanilla: r.vanillaAt };
    } catch {
      return { month, riskFree, postTax: null, vanilla: null };
    }
  });
}
