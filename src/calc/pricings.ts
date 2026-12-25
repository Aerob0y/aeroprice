/**
 * Pricings (CALC-PRICING-*): a pricing is a recipe that names, for each input, the input version it uses, so opex,
 * capex, traffic and parameter versions can be mixed and matched. The optional `pricings` dataset holds one row per
 * pricing: its name, status, the date it was set, the pricing it is compared with, a description, the version every
 * input not named comes from ("Other inputs"), then one column per input (Opex, Capex, Traffic, Parameters, ...).
 *
 * `applyPricings` turns a model with pricings into an ordinary model whose versions are the pricings: each versioned
 * dataset holds, for each pricing, the rows of the input version the pricing names, resolved with inheritance and
 * tagged with the pricing's name. A model without a `pricings` dataset is returned unchanged. A pricing is only a
 * recipe: it is not locked, so editing an input version changes every pricing that uses it.
 */
import { Scenario } from "../contracts/scenario.js";
import type { ModelState } from "../contracts/state.js";
import type { Table } from "../contracts/table.js";
import { resolveVersion, VERSION_COLUMN, versionChain } from "./versions.js";
import { PATH_TARGETS, PRICE_PATHS } from "./nodes/pricePath.js";

export const PRICINGS = "pricings";
/** Outturn (CALC-OUT-001): what actually happened, charging the set prices of the pricing it is compared with. */
export const PRICING_STATUSES = ["Base case", "Option", "Set", "Outturn"] as const;
export type PricingStatus = (typeof PRICING_STATUSES)[number];

/** Columns of the pricings dataset that are not inputs. */
export const PRICING_META = ["Pricing", "Status", "Show", "Set on", "Compare with", "Description", "Notes", "Other inputs", "Price path", "Pricing periods", "Charged to", "Chart name"] as const;

/** The column naming a pricing or an input version on charts (UI-CNAME-001); it changes no result. */
export const CHART_NAME_COLUMN = "Chart name";

/** The column naming the last year a pricing charged its compared pricing's prices (CALC-PRICING-010). */
export const CHARGED_TO_COLUMN = "Charged to";

/** A Charged to cell as a financial year label ("FY2027"), from "FY2027", "fy2027" or 2027; null when blank or not a year. */
export function chargedToLabel(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const m = /^\s*(?:FY)?\s*(\d{4})\s*$/i.exec(String(v));
  return m ? `FY${m[1]}` : null;
}

/** Whether a pricing is shown by default (Primary) or only when scenarios are asked for (Secondary), CALC-PRICING-009. */
export const SHOW_VALUES = ["Primary", "Secondary"] as const;
export type PricingShow = (typeof SHOW_VALUES)[number];
/** A blank Show: the base case and past pricings are primary, options secondary. */
export const defaultShow = (status: PricingStatus): PricingShow => (status === "Option" ? "Secondary" : "Primary");

/** The column naming a pricing's own price path (CALC-PRICING-007). */
export const PRICE_PATH_COLUMN = "Price path";

/** The column naming the periods plan a pricing is priced over (CALC-PRICING-008). */
export const PERIODS_COLUMN = "Pricing periods";

/** The optional dataset of named pricing periods plans (CALC-PRICING-008): Plan, Periods, Description. */
export const PERIOD_PLANS = "period_plans";

export interface PeriodPlan {
  name: string;
  /** The periods, written as `pricingPeriods` ("PSE4: FY2028-FY2032; PSE5: FY2033-FY2037"). */
  periods: string;
  description: string | null;
}

export interface Pricing {
  name: string;
  status: PricingStatus;
  /** Shown by default or only with the scenarios (CALC-PRICING-009). */
  show: PricingShow;
  /** When the pricing was set, as written (e.g. 2024-07-01); null when not given. */
  setOn: string | null;
  compareWith: string | null;
  description: string | null;
  /** The version every input not named in `from` comes from; null when not given. */
  other: string | null;
  /** Dataset name to the input version named for it. */
  from: Record<string, string>;
  /** The last year charged at the compared pricing's prices ("FY2027"), CALC-PRICING-010; null when not given. */
  chargedTo?: string | null;
  /** Its own price path target (CALC-PRICING-007); null to take its inputs' price_paths rows. */
  path: string | null;
  /** The periods plan it is priced over (CALC-PRICING-008); null to take its settings' periods. */
  periods: string | null;
}

/** The dataset a pricings column names: lower case, spaces as underscores ("Other revenue" is other_revenue). */
export const datasetOfColumn = (column: string) => column.trim().toLowerCase().replace(/\s+/g, "_");

const text = (v: unknown) => (v === null || v === undefined || String(v).trim() === "" ? null : String(v).trim());

/** The versioned datasets of a model (every dataset with a Version column, but the versions list). */
export function versionedDatasets(datasets: Readonly<Record<string, Table>>): string[] {
  return Object.keys(datasets)
    .filter((d) => d !== "versions" && d !== PRICINGS && datasets[d]!.columns.some((c) => c.name === VERSION_COLUMN))
    .sort();
}

/**
 * The named periods plans of a model, in file order (CALC-PRICING-008): each named once and with periods. Empty without
 * a period_plans dataset.
 */
export function readPeriodPlans(datasets: Readonly<Record<string, Table>>): PeriodPlan[] {
  const t = datasets[PERIOD_PLANS];
  if (!t) return [];
  for (const c of ["Plan", "Periods"]) if (!t.columns.some((x) => x.name === c)) throw new Error(`period_plans: there is no ${c} column`);
  const out: PeriodPlan[] = [];
  for (const r of t.rows) {
    const name = text(r.Plan);
    if (name === null) throw new Error("period_plans: a row has no Plan name");
    if (out.some((p) => p.name === name)) throw new Error(`period_plans: "${name}" is listed twice`);
    const periods = text(r.Periods);
    if (periods === null) throw new Error(`period_plans: "${name}" has no Periods`);
    out.push({ name, periods, description: text(r.Description) });
  }
  return out;
}

/**
 * The pricings of a model, in file order, checked (CALC-PRICING-001): every pricing named once, a known status, at
 * most one base case, a known Compare with, and every column either a known one or a versioned dataset. Null without
 * a pricings dataset.
 */
export function readPricings(state: ModelState): Pricing[] | null {
  const t = state.datasets[PRICINGS];
  if (!t) return null;
  if (!t.columns.some((c) => c.name === "Pricing")) throw new Error("pricings: there is no Pricing column");
  const versioned = new Set(versionedDatasets(state.datasets));
  const inputs: string[] = [];
  for (const c of t.columns) {
    if ((PRICING_META as readonly string[]).includes(c.name)) continue;
    const d = datasetOfColumn(c.name);
    if (!versioned.has(d)) throw new Error(`pricings: column "${c.name}" is not an input with versions`);
    inputs.push(c.name);
  }
  const plans = new Set(readPeriodPlans(state.datasets).map((p) => p.name));
  const out: Pricing[] = [];
  for (const r of t.rows) {
    const name = text(r.Pricing);
    if (name === null) throw new Error("pricings: a row has no Pricing name");
    if (out.some((p) => p.name === name)) throw new Error(`pricings: "${name}" is listed twice`);
    const status = text(r.Status) ?? "Option";
    if (!(PRICING_STATUSES as readonly string[]).includes(status)) throw new Error(`pricings: "${name}" has status "${status}"; use Base case, Option, Set or Outturn`);
    const from: Record<string, string> = {};
    for (const c of inputs) {
      const v = text(r[c]);
      if (v !== null) from[datasetOfColumn(c)] = v;
    }
    const showText = text(r.Show);
    const show = showText === null ? defaultShow(status as PricingStatus) : SHOW_VALUES.find((v) => v.toLowerCase() === showText.toLowerCase());
    if (!show) throw new Error(`pricings: "${name}" has Show "${showText}"; use Primary or Secondary`);
    const path = text(r[PRICE_PATH_COLUMN])?.toLowerCase() ?? null;
    if (path !== null && !(PATH_TARGETS as readonly string[]).includes(path)) throw new Error(`pricings: "${name}" has price path "${String(r[PRICE_PATH_COLUMN])}"; use one of ${PATH_TARGETS.join(", ")}`);
    const periods = text(r[PERIODS_COLUMN]);
    if (periods !== null && !plans.has(periods)) throw new Error(`pricings: "${name}" is priced over the periods plan "${periods}", which period_plans does not list`);
    const chargedText = text(r[CHARGED_TO_COLUMN]);
    const chargedTo = chargedText === null ? null : chargedToLabel(chargedText);
    if (chargedText !== null && chargedTo === null) throw new Error(`pricings: "${name}" has Charged to "${chargedText}"; use a financial year such as FY2027`);
    if (chargedTo !== null && text(r["Compare with"]) === null) throw new Error(`pricings: "${name}" is charged to ${chargedTo} but has no Compare with (the pricing whose prices it charged)`);
    out.push({ name, status: status as PricingStatus, show, setOn: text(r["Set on"]), compareWith: text(r["Compare with"]), description: text(r.Description), other: text(r["Other inputs"]), from, path, periods, chargedTo });
  }
  if (out.filter((p) => p.status === "Base case").length > 1) throw new Error("pricings: more than one pricing is the Base case");
  for (const p of out) {
    if (p.compareWith !== null && !out.some((q) => q.name === p.compareWith)) throw new Error(`pricings: "${p.name}" is compared with "${p.compareWith}", which is not a pricing`);
    if (p.compareWith === p.name) throw new Error(`pricings: "${p.name}" is compared with itself`);
  }
  return out;
}

/** The input version a pricing uses for a dataset: its own column, else Other inputs; null when it names none. */
export function inputVersionOf(p: Pricing, dataset: string): string | null {
  return p.from[dataset] ?? p.other;
}

/** The most recently set pricing (by Set on, then the last listed), or null when none is set. */
export function latestSet(pricings: readonly Pricing[]): Pricing | null {
  let best: Pricing | null = null;
  for (const p of pricings) {
    if (p.status !== "Set") continue;
    if (!best || (p.setOn ?? "") >= (best.setOn ?? "")) best = p;
  }
  return best;
}

const PRICING_KEYS = ["cashFlowTiming", "priceEscalation", "pricingPeriods", "revenueDaysBeforeYearEnd", "expenditureDaysBeforeYearEnd"] as const;

/**
 * The model priced by its pricings (CALC-PRICING-002 to 004). Each versioned dataset holds, per pricing, the rows of
 * the version the pricing names for it, resolved with inheritance and tagged with the pricing's name. The versions
 * list holds the pricings with no parent, their Compare with, Status, Set on, Description and a Role ("Base case" for
 * the base case, "Previous plan" for the latest set pricing). Saved pricing settings follow the parameters version
 * (through its parents), then the pricing's own (CALC-PRICING-006); the legacy traffic selector names the base case when it names no pricing.
 */
export function applyPricings(state: ModelState): ModelState {
  const pricings = readPricings(state);
  if (!pricings) return state;
  if (!pricings.length) throw new Error("pricings: the file lists no pricing");
  const versions = state.datasets.versions;
  if (!versions) throw new Error("pricings: a versions list is needed for the input versions");
  for (const p of pricings) {
    for (const v of [p.other, ...Object.values(p.from)]) if (v !== null) versionChain(versions, v);
  }
  const datasets: Record<string, Table> = {};
  for (const name of Object.keys(state.datasets).sort()) {
    const t = state.datasets[name]!;
    if (name === "versions" || name === PRICINGS || !t.columns.some((c) => c.name === VERSION_COLUMN)) {
      datasets[name] = t;
      continue;
    }
    const rows: Table["rows"] = [];
    for (const p of pricings) {
      const v = inputVersionOf(p, name);
      if (v === null) throw new Error(`pricings: "${p.name}" names no version for ${name} and has no Other inputs`);
      for (const r of resolveVersion(t, versions, v).rows) rows.push({ ...Object.fromEntries(t.columns.map((c) => [c.name, r[c.name] ?? null])), [VERSION_COLUMN]: p.name });
    }
    datasets[name] = { ...t, rows };
  }
  const plans = readPeriodPlans(state.datasets);
  const previous = latestSet(pricings);
  const charged = pricings.some((p) => p.chargedTo);
  const s = { name: "", role: "attribute" as const, type: "string" as const };
  datasets.versions = {
    name: "versions",
    columns: [
      { name: VERSION_COLUMN, role: "dimension", type: "string" },
      { name: "Parent", role: "dimension", type: "string" },
      { ...s, name: "Compare with" },
      { ...s, name: "Role" },
      { ...s, name: "Status" },
      { ...s, name: "Show" },
      { ...s, name: "Set on" },
      { ...s, name: "Description" },
      ...(charged ? [{ ...s, name: CHARGED_TO_COLUMN }] : []),
    ],
    rows: pricings.map((p) => ({
      [VERSION_COLUMN]: p.name,
      Parent: null,
      "Compare with": p.compareWith,
      Role: p.status === "Base case" ? "Base case" : p === previous ? "Previous plan" : null,
      Status: p.status,
      Show: p.show,
      "Set on": p.setOn,
      Description: p.description,
      ...(charged ? { [CHARGED_TO_COLUMN]: p.chargedTo ?? null } : {}),
    })),
  };
  // A pricing's own price path replaces the price_paths rows it would take from its inputs (CALC-PRICING-007).
  const ownPaths = pricings.filter((p) => p.path !== null);
  if (ownPaths.length) {
    const t = datasets[PRICE_PATHS] ?? { name: PRICE_PATHS, columns: [{ name: VERSION_COLUMN, role: "dimension", type: "string" }, { name: "Target", role: "attribute", type: "string" }], rows: [] };
    const named = new Set(ownPaths.map((p) => p.name));
    const blank = Object.fromEntries(t.columns.map((c) => [c.name, null]));
    datasets[PRICE_PATHS] = { ...t, rows: [...t.rows.filter((r) => !named.has(String(r[VERSION_COLUMN]))), ...ownPaths.map((p) => ({ ...blank, [VERSION_COLUMN]: p.name, Target: p.path }))] };
  }
  // Saved pricing settings (CALC-VER-008) follow each pricing's parameters version, through its parents.
  const scenarios: Record<string, Scenario> = {};
  const names = new Set(pricings.map((p) => p.name));
  for (const [v, sc] of Object.entries(state.scenarios ?? {})) {
    // A saved setting is a version's, or a pricing's own (CALC-PRICING-006); one left by a renamed pricing is ignored.
    if (!names.has(v) && !versions.rows.some((r) => String(r[VERSION_COLUMN]) === v)) continue;
    Scenario.parse(sc);
  }
  for (const p of pricings) {
    const from = inputVersionOf(p, "parameters");
    const pricing: Scenario["pricing"] = {};
    for (const v of from === null ? [] : versionChain(versions, from)) {
      for (const key of PRICING_KEYS) {
        const value = state.scenarios?.[v]?.pricing[key];
        if (value !== undefined) (pricing as Record<string, unknown>)[key] = value;
      }
    }
    // The pricing's own settings come next (CALC-PRICING-006), then the periods plan it names (CALC-PRICING-008).
    for (const key of PRICING_KEYS) {
      const value = state.scenarios?.[p.name]?.pricing[key];
      if (value !== undefined) (pricing as Record<string, unknown>)[key] = value;
    }
    const plan = p.periods === null ? undefined : plans.find((x) => x.name === p.periods);
    if (plan) pricing.pricingPeriods = plan.periods;
    if (Object.keys(pricing).length) scenarios[p.name] = { pricing };
  }
  const settings = { ...state.settings };
  const base = pricings.find((p) => p.status === "Base case") ?? pricings[0]!;
  if (settings.trafficVersion !== undefined && !pricings.some((p) => p.name === settings.trafficVersion)) settings.trafficVersion = base.name;
  return { datasets, settings, ...(Object.keys(scenarios).length ? { scenarios } : {}) };
}
