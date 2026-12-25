/**
 * Versions with inheritance. A version may name a parent; it then holds only the
 * rows that differ from its parent. Resolving a version walks the chain from the
 * top ancestor down: within one version, rows with the same key are added up;
 * a child's row replaces its ancestors' row with the same key.
 *
 * The key of a row is its date and dimension columns, except "Version". Attribute
 * columns travel with the row; rows added together must agree on them. So to
 * move capex from one year to another, a child gives the old year a zero row and
 * the new year a new row. An undated row (blank Date) is a different key from a
 * dated one, so a child replaces an undated value with another undated row.
 */
import { addTestProjects, growTraffic } from "./sandbox.js";
import { RunMix as RunMixSchema, RunSwitch, type RunMix } from "../contracts/run.js";

type RunSwitchParsed = ReturnType<typeof RunSwitch.parse>;
import { Scenario, type EffectiveScenario } from "../contracts/scenario.js";
import type { ModelState } from "../contracts/state.js";
import type { Table } from "../contracts/table.js";
import { Decimal } from "./decimal.js";
import { editCapex } from "./capexEdits.js";
import { applyNamed } from "./named.js";
import { blocksSetting, isolateDatasets, ISOLATE_SETTING } from "./isolate.js";

export const VERSION_COLUMN = "Version";

/** Chain from the top ancestor to the given version, e.g. ["Actuals", "Base", "Board"]. */
export function versionChain(versions: Table, version: string): string[] {
  const parent = new Map<string, string | null>();
  for (const r of versions.rows) {
    const v = String(r.Version);
    if (parent.has(v)) throw new Error(`Version "${v}" is listed twice`);
    parent.set(v, r.Parent === null || r.Parent === undefined ? null : String(r.Parent));
  }
  const chain: string[] = [];
  let at: string | null = version;
  while (at !== null) {
    if (!parent.has(at)) {
      throw new Error(chain.length ? `Version "${chain[0]}" has unknown parent "${at}"` : `Unknown version "${at}"`);
    }
    if (chain.includes(at)) throw new Error(`Version parents form a loop: ${[...chain].reverse().join(" > ")} > ${at}`);
    chain.unshift(at);
    at = parent.get(at)!;
  }
  return chain;
}

/** Rows of one version, with inheritance applied. The Version column is dropped. */
export function resolveVersion(table: Table, versions: Table, version: string): Table {
  const chain = versionChain(versions, version);
  const facts = table.columns.filter((c) => c.role === "fact");
  const keyCols = table.columns.filter((c) => (c.role === "dimension" || c.role === "date") && c.name !== VERSION_COLUMN).map((c) => c.name);
  const attrCols = table.columns.filter((c) => c.role === "attribute").map((c) => c.name);
  const known = new Set(versions.rows.map((r) => String(r.Version)));
  for (const r of table.rows) {
    if (!known.has(String(r.Version))) throw new Error(`${table.name}: version "${String(r.Version)}" is not in the versions list`);
  }
  const names = [...keyCols, ...attrCols, ...facts.map((f) => f.name)];
  const resolved = new Map<string, Table["rows"][number]>();
  for (const v of chain) {
    const own = new Map<string, Table["rows"][number]>();
    for (const r of table.rows) {
      if (r.Version !== v) continue;
      const key = JSON.stringify(keyCols.map((k) => r[k]));
      const prev = own.get(key);
      if (!prev) {
        const row: Table["rows"][number] = {};
        for (const k of names) row[k] = r[k]!;
        own.set(key, row);
      } else {
        for (const a of attrCols) {
          if (prev[a] !== r[a]) {
            throw new Error(`${table.name}: rows for the same item in version "${v}" disagree on ${a} ("${String(prev[a])}" and "${String(r[a])}")`);
          }
        }
        for (const f of facts) prev[f.name] = addCells(prev[f.name]!, r[f.name]!, f.type, table.name, f.name);
      }
    }
    for (const [k, row] of own) resolved.set(k, row);
  }
  const rows = [...resolved.keys()].sort().map((k) => resolved.get(k)!);
  return {
    name: table.name,
    columns: table.columns.filter((c) => c.name !== VERSION_COLUMN),
    rows,
    ...(table.hierarchies ? { hierarchies: table.hierarchies } : {}),
  };
}

/**
 * Add up rows that share a key. Attributes must agree between rows added together.
 * Rows come out sorted by key.
 */
export function sumByKey(rows: Table["rows"], columns: Table["columns"], keyCols: readonly string[], tableName: string): Table["rows"] {
  const facts = columns.filter((c) => c.role === "fact");
  const attrCols = columns.filter((c) => c.role === "attribute").map((c) => c.name);
  const out = new Map<string, Table["rows"][number]>();
  for (const r of rows) {
    const key = JSON.stringify(keyCols.map((k) => r[k] ?? null));
    const prev = out.get(key);
    if (!prev) {
      out.set(key, Object.fromEntries(columns.map((c) => [c.name, r[c.name] ?? null])));
      continue;
    }
    for (const a of attrCols) {
      if (prev[a] !== r[a]) throw new Error(`${tableName}: rows for the same item disagree on ${a} ("${String(prev[a])}" and "${String(r[a])}")`);
    }
    for (const f of facts) prev[f.name] = addCells(prev[f.name]!, r[f.name] ?? null, f.type, tableName, f.name);
  }
  return [...out.keys()].sort().map((k) => out.get(k)!);
}

function addCells(a: Table["rows"][number][string], b: Table["rows"][number][string], type: string, table: string, col: string) {
  if (a === null) return b;
  if (b === null) return a;
  if (type === "integer") return (a as number) + (b as number);
  if (type === "decimal") return new Decimal(a as string).plus(b as string).toString();
  throw new Error(`${table}: cannot add two "${col}" values of type ${type}`);
}

/** The versions list a dataset implies when no `versions` dataset is loaded: every version it names, with no parents. */
function impliedVersions(datasets: Readonly<Record<string, Table>>): Table {
  const names = new Set<string>();
  for (const t of Object.values(datasets)) {
    if (!t.columns.some((c) => c.name === VERSION_COLUMN)) continue;
    for (const r of t.rows) names.add(String(r[VERSION_COLUMN]));
  }
  return {
    name: "versions",
    columns: [
      { name: VERSION_COLUMN, role: "dimension", type: "string" },
      { name: "Parent", role: "dimension", type: "string" },
    ],
    rows: [...names].sort().map((v) => ({ Version: v, Parent: null })),
  };
}

export const PRICING_KEYS = ["cashFlowTiming", "priceEscalation", "pricingPeriods", "revenueDaysBeforeYearEnd", "expenditureDaysBeforeYearEnd"] as const;
const COMMON_KEYS = ["firstFY", "lastFY", "yearEndMonth"] as const;

/**
 * The setting holding each version's own pricing periods where they differ from the model's (CALC-PER-006): a JSON
 * object of version name to pricingPeriods text, keys sorted. Worked out by `withVersionPeriods`, never typed or saved.
 */
export const VERSION_PERIODS_SETTING = "versionPricingPeriods";

/**
 * The model with each version's own pricing periods in setting `versionPricingPeriods` (CALC-PER-006), so the main
 * run prices every version on its effective periods, as a mixed run would. Unchanged when no version has its own.
 */
export function withVersionPeriods(state: ModelState): ModelState {
  const { [VERSION_PERIODS_SETTING]: _old, ...settings } = state.settings;
  const clean = { ...state, settings };
  if (!state.scenarios || !Object.keys(state.scenarios).length) return clean;
  const versions = state.datasets.versions ?? impliedVersions(state.datasets);
  const own: Record<string, string> = {};
  for (const v of [...new Set(versions.rows.map((r) => String(r[VERSION_COLUMN])))].sort()) {
    const choice = effectiveScenario(clean, { base: v }).pricing.pricingPeriods;
    if (choice && choice.value !== settings.pricingPeriods) own[v] = String(choice.value);
  }
  if (!Object.keys(own).length) return clean;
  return { ...clean, settings: { ...settings, [VERSION_PERIODS_SETTING]: JSON.stringify(own) } };
}

/** Resolve run overrides, saved version inheritance and legacy model settings in that order. */
export function effectiveScenario(state: ModelState, mix: RunMix): EffectiveScenario {
  const m = RunMixSchema.parse(mix);
  const versions = state.datasets.versions ?? impliedVersions(state.datasets);
  const chain = versionChain(versions, m.base);
  for (const version of Object.keys(state.scenarios ?? {})) {
    versionChain(versions, version);
    Scenario.parse(state.scenarios![version]);
  }
  const pricing: EffectiveScenario["pricing"] = {};
  for (const key of PRICING_KEYS) {
    const legacy = state.settings[key];
    if (legacy !== undefined) pricing[key] = { value: legacy as string | number, source: "model settings" };
    for (const version of chain) {
      const value = state.scenarios?.[version]?.pricing[key];
      if (value !== undefined) pricing[key] = { value, source: version };
    }
    const override = m.pricing?.[key];
    if (override !== undefined) pricing[key] = { value: override, source: "run override" };
  }
  const datasets: Record<string, string> = {};
  for (const name of Object.keys(state.datasets).sort()) {
    const table = state.datasets[name]!;
    datasets[name] = name === "versions" ? "model versions" : table.columns.some((c) => c.name === VERSION_COLUMN) ? m.from[name] ?? m.base : "shared";
  }
  const common: EffectiveScenario["common"] = {};
  for (const key of COMMON_KEYS) if (state.settings[key] !== undefined) common[key] = state.settings[key]!;
  return { datasets, pricing, common };
}

/**
 * The state for a mixed run (contract MixState). Every dataset with a Version column is resolved, with inheritance,
 * from the version the mix takes it from (its `from` entry, else the base) and tagged with `label`; the versions
 * list holds `label` alone, with no parent. Datasets without versions and the settings are kept as they are.
 * An unknown version, or a `from` entry naming a dataset that is not loaded or has no versions, is an error.
 * A mix's `shift` then moves the resolved inputs for a sensitivity (CALC-VER-012, `shiftInputs`).
 */
export function mixState(state: ModelState, mix: RunMix, label: string): ModelState {
  const m = RunMixSchema.parse(mix);
  const versions = state.datasets.versions ?? impliedVersions(state.datasets);
  for (const d of Object.keys(m.from).sort()) {
    const t = state.datasets[d];
    if (!t) throw new Error(`Mix "${label}": no dataset called "${d}"`);
    if (d === "versions" || !t.columns.some((c) => c.name === VERSION_COLUMN)) throw new Error(`Mix "${label}": dataset "${d}" has no versions`);
  }
  for (const v of [m.base, ...Object.values(m.from), ...(m.switch?.from ? [m.switch.from] : [])]) versionChain(versions, v);
  const datasets: Record<string, Table> = {};
  for (const name of Object.keys(state.datasets).sort()) {
    const t = state.datasets[name]!;
    if (name === "versions" || !t.columns.some((c) => c.name === VERSION_COLUMN)) {
      datasets[name] = t;
      continue;
    }
    const resolved = resolveVersion(t, versions, m.from[name] ?? m.base);
    datasets[name] = { ...t, rows: resolved.rows.map((r) => ({ ...Object.fromEntries(t.columns.map((c) => [c.name, r[c.name] ?? null])), [VERSION_COLUMN]: label })) };
  }
  if (state.datasets.versions) {
    const v = state.datasets.versions;
    datasets.versions = { ...v, rows: [Object.fromEntries(v.columns.map((c) => [c.name, c.name === VERSION_COLUMN ? label : null]))] };
  }
  const scenario = effectiveScenario(state, m);
  // A mix holds one version, priced on its effective periods through pricingPeriods itself.
  const { [VERSION_PERIODS_SETTING]: _own, ...kept } = state.settings;
  const settings = { ...kept };
  for (const [key, choice] of Object.entries(scenario.pricing)) settings[key] = choice.value;
  if (datasets.traffic?.columns.some((c) => c.name === VERSION_COLUMN)) settings.trafficVersion = label;
  // Input versions the model is not priced with (CALC-VER-013), in place of the resolved rows.
  for (const [d, t] of Object.entries(m.tables ?? {})) {
    const own = datasets[d];
    if (!own) throw new Error(`Mix "${label}": no dataset called "${d}" to replace`);
    const tagged = own.columns.some((c) => c.name === VERSION_COLUMN);
    datasets[d] = { ...own, rows: t.rows.map((r) => ({ ...Object.fromEntries(own.columns.map((c) => [c.name, r[c.name] ?? null])), ...(tagged ? { [VERSION_COLUMN]: label } : {}) })) };
  }
  if (m.switch) datasets.parameters = switchParameters(state, datasets.parameters, versions, m.switch, label);
  const shifted = m.shift ? shiftInputs(datasets, m.shift) : datasets;
  // Capex what-if edits (CALC-WHATIF-001) on the resolved capex.
  if (m.capex?.length) {
    if (!shifted.capex) throw new Error(`Mix "${label}": no capex dataset to edit`);
    shifted.capex = editCapex(shifted.capex, m.capex);
  }
  // What-if sandbox (CALC-SANDBOX-001, 002): growth rates on the traffic, then test projects added to the capex.
  const yem = Number(settings.yearEndMonth ?? 6);
  if (m.growth?.length) {
    if (!shifted.traffic) throw new Error(`Mix "${label}": no traffic dataset to grow`);
    shifted.traffic = growTraffic(shifted.traffic, m.growth, yem);
  }
  const tested = m.testProjects?.length ? addTestProjects(shifted, m.testProjects, yem, label) : shifted;
  // Named inputs set by value (CALC-NAMED-001): lives and commissioning years.
  const out = m.named?.length ? applyNamed(tested, m.named, yem) : tested;
  // Isolate (CALC-ISO-001, 002): inputs narrowed last, depreciation and revaluation rules handed to asset_totals.
  if (!m.isolate) return { datasets: out, settings };
  const blocks = blocksSetting(m.isolate);
  if (blocks !== null) settings[ISOLATE_SETTING] = blocks;
  return { datasets: isolateDatasets(out, m.isolate), settings };
}

/** Traffic volume columns a sensitivity scales. */
const TRAFFIC_FACTS = ["Passengers", "Movements", "MCTOW"];

/**
 * Sensitivity shifts (CALC-VER-012): `wacc` and `cpi` added to every WACC and CPI parameter row (dated and undated),
 * and every traffic volume times (1 + `traffic`), a whole number rounded half up to a whole number (part volumes, where allowed, kept exact). Exact decimals.
 */
export function shiftInputs(datasets: Record<string, Table>, shift: { wacc?: string | undefined; cpi?: string | undefined; traffic?: string | undefined; opex?: string | undefined; capex?: string | undefined }): Record<string, Table> {
  const out = { ...datasets };
  const same = (v: unknown, d: Decimal) => (typeof v === "number" ? Number(d.toString()) : d.toString());
  const params = datasets.parameters;
  const add: Record<string, string | undefined> = { WACC: shift.wacc, CPI: shift.cpi };
  if (params && (shift.wacc || shift.cpi)) {
    out.parameters = {
      ...params,
      rows: params.rows.map((r) => {
        const by = add[String(r.Parameter)];
        if (!by || r.Value === null || r.Value === undefined || String(r.Value).trim() === "") return r;
        return { ...r, Value: same(r.Value, new Decimal(String(r.Value)).plus(by)) };
      }),
    };
  }
  const traffic = datasets.traffic;
  if (traffic && shift.traffic) {
    const factor = new Decimal(1).plus(shift.traffic);
    if (factor.isNegative()) throw new Error(`Traffic shift ${shift.traffic} would make volumes negative`);
    out.traffic = {
      ...traffic,
      rows: traffic.rows.map((r) => {
        const next = { ...r };
        for (const f of TRAFFIC_FACTS) {
          const v = r[f];
          if (v === null || v === undefined || String(v).trim() === "") continue;
          const d = new Decimal(String(v));
          next[f] = same(v, d.isInteger() ? d.times(factor).toDecimalPlaces(0, Decimal.ROUND_HALF_UP) : d.times(factor));
        }
        return next;
      }),
    };
  }
  // Opex and capex scaled (CALC-VER-014): every Amount times (1 + shift), exactly.
  for (const d of ["opex", "capex"] as const) {
    const by = shift[d];
    const t = datasets[d];
    if (!by) continue;
    if (!t) throw new Error(`An ${d} shift needs an ${d} dataset`);
    const factor = new Decimal(1).plus(by);
    if (factor.isNegative()) throw new Error(`${d === "opex" ? "Opex" : "Capex"} shift ${by} would make amounts negative`);
    out[d] = {
      ...t,
      rows: t.rows.map((r) => (r.Amount === null || r.Amount === undefined || String(r.Amount).trim() === "" ? r : { ...r, Amount: same(r.Amount, new Decimal(String(r.Amount)).times(factor)) })),
    };
  }
  return out;
}

/** Whether a parameter belongs to a switch: its name, or `<name>: …` or `<name> …` (CALC-SWITCH-001). */
export function inSwitch(parameter: string, names: readonly string[]): boolean {
  return names.some((n) => parameter === n || parameter.startsWith(`${n}:`) || parameter.startsWith(`${n} `));
}

/**
 * The mixed parameters with one switch changed (CALC-SWITCH-001): the switch's rows taken out, the `from` version's
 * rows of the switch put in, then each value set as one undated row (a value set this way replaces any row of that
 * parameter). Every other row stays as the mix resolved it. A value keeps the type the dataset's values have.
 */
function switchParameters(state: ModelState, mixed: Table | undefined, versions: Table, sw: RunSwitchParsed, label: string): Table {
  const t = state.datasets.parameters;
  if (!t || !mixed) throw new Error(`Mix "${label}": a switch needs a parameters dataset with versions`);
  const row = (r: Record<string, unknown>) => ({ ...Object.fromEntries(t.columns.map((c) => [c.name, r[c.name] ?? null])), [VERSION_COLUMN]: label });
  const numeric = t.rows.some((r) => typeof r.Value === "number");
  const set = Object.keys(sw.values).sort();
  const from = sw.from ? resolveVersion(t, versions, sw.from).rows.filter((r) => inSwitch(String(r.Parameter), sw.names)) : [];
  return {
    ...mixed,
    rows: [
      ...mixed.rows.filter((r) => !inSwitch(String(r.Parameter), sw.names)),
      ...from.filter((r) => !set.includes(String(r.Parameter))).map(row),
      ...set.map((name) => row({ Parameter: name, Value: numeric ? Number(sw.values[name]) : sw.values[name] })),
    ],
  };
}
