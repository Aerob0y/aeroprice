/**
 * The versions of an input that are really different (UI-VER-001 to 004). A version that only inherits an input, or
 * repeats another version's rows, is not a version of that input: something else changed, not this. Each group of
 * versions holding the same numbers goes under one name, the first in the versions list with rows of its own. Pure.
 */
import { datasetOfColumn, inputVersionOf, PRICINGS, readPricings } from "../calc/pricings.js";
import { Decimal } from "../calc/decimal.js";
import { resolveVersion, VERSION_COLUMN, versionChain } from "../calc/versions.js";
import type { ChartSpec } from "../contracts/chart.js";
import type { ModelState } from "../contracts/state.js";
import type { Table } from "../contracts/table.js";
import { versionColumnName } from "../inputs/marking.js";
import type { AppState, Edit, Source } from "../state/app.js";

/** Inputs whose amounts add up, so a row of zeros says the same as no row. */
const ADDED = ["traffic", "opex", "capex"];
/** Saved pricing settings follow a parameters version by name (CALC-PRICING-004), so those are never merged. */
const NAMED_ONLY = ["parameters"];
/** Attribute columns that only describe a row. */
const WORDS = /^(notes?|comments?|sources?|descriptions?)$/i;

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
/** A number as compared: ten significant figures, so spreadsheet rounding noise is not a change. */
const amount = (v: unknown) => {
  if (text(v) === "") return "";
  try { return new Decimal(String(v)).toSignificantDigits(10).toString(); } catch { return text(v); }
};

/** What a version's rows say, whatever order they are in and whatever it is called. */
function contentOf(rows: Table["rows"], table: Table, dropZeros: boolean): string {
  const facts = table.columns.filter((c) => c.role === "fact").map((c) => c.name);
  const keys = table.columns.filter((c) => c.role !== "fact" && c.name !== VERSION_COLUMN && !(c.role === "attribute" && WORDS.test(c.name))).map((c) => c.name);
  const out: string[] = [];
  for (const r of rows) {
    const values = facts.map((f) => amount(r[f]));
    if (dropZeros && values.every((v) => v === "" || v === "0")) continue;
    out.push(JSON.stringify([keys.map((k) => text(r[k])), values]));
  }
  return out.sort().join("\n");
}

const memo = new WeakMap<Table, { versions: Table | undefined; names: Map<string, string> }>();

/**
 * UI-VER-001: every version in the versions list to the name of the input version it really uses: the first version, in
 * the list's order, with rows of its own that resolves to the same numbers. A version matching none keeps its name.
 */
export function inputNames(raw: ModelState, dataset: string): ReadonlyMap<string, string> {
  const t = raw.datasets[dataset];
  const versions = raw.datasets.versions;
  if (!t || !versions || !t.columns.some((c) => c.name === VERSION_COLUMN)) return new Map();
  const had = memo.get(t);
  if (had && had.versions === versions) return had.names;
  const listed = versions.rows.map((r) => String(r.Version));
  const names = new Map<string, string>(listed.map((v) => [v, v]));
  if (!NAMED_ONLY.includes(dataset)) {
    const own = new Set(t.rows.map((r) => String(r.Version)));
    // A version with no rows of its own says what its nearest ancestor with rows says, so only owners are resolved.
    const owner = new Map<string, string>();
    const first = new Map<string, string>();
    for (const v of listed) {
      try {
        const o = [...versionChain(versions, v)].reverse().find((x) => own.has(x));
        if (o !== undefined) owner.set(v, o);
      } catch { /* a broken parent keeps its own name */ }
    }
    const said = new Map<string, string>();
    for (const v of listed) {
      if (owner.get(v) !== v) continue;
      try {
        const c = contentOf(resolveVersion(t, versions, v).rows, t, ADDED.includes(dataset));
        if (!first.has(c)) first.set(c, v);
        said.set(v, first.get(c)!);
      } catch { /* rows that can't be resolved keep their own name */ }
    }
    for (const [v, o] of owner) names.set(v, said.get(o) ?? o);
  }
  memo.set(t, { versions, names });
  return names;
}

/** The input version a version really uses (UI-VER-001). */
export const inputName = (raw: ModelState, dataset: string, version: string): string => inputNames(raw, dataset).get(version) ?? version;

/** A by-version table drawn once per real version, and each priced version's name on it. */
export interface VersionLines {
  table: Table;
  nameOf: (version: string) => string;
}

/**
 * UI-VER-002: a table's rows with one version per set of different numbers, named after the input version. Two sets that
 * use the same input version but differ for another reason keep the pricing's name beside it. `extra` holds rows of
 * input versions no pricing uses, added when their name is not drawn already.
 */
export function versionLines(table: Table, label: (version: string) => string, extra?: Table): VersionLines {
  const by = new Map<string, Table["rows"][number][]>();
  for (const r of table.rows) {
    const v = String(r.Version ?? "");
    const rows = by.get(v);
    if (rows) rows.push(r); else by.set(v, [r]);
  }
  const names = new Map<string, string>();
  const seen = new Map<string, string>();
  const rows: Table["rows"][number][] = [];
  const taken = new Set<string>();
  for (const [v, own] of by) {
    const content = contentOf(own, table, true);
    let name = seen.get(content);
    if (name === undefined) {
      name = label(v);
      if (taken.has(name)) name = `${name} (${v})`;
      taken.add(name);
      seen.set(content, name);
      for (const r of own) rows.push({ ...r, Version: name });
    }
    names.set(v, name);
  }
  for (const r of extra?.rows ?? []) {
    if (!taken.has(String(r.Version))) rows.push(Object.fromEntries(table.columns.map((c) => [c.name, r[c.name] ?? null])));
  }
  return { table: { ...table, rows }, nameOf: (v) => names.get(v) ?? v };
}

/** A by-version chart's settings with its versions named as on `lines`: a view kept under a pricing's name still opens. */
export function specOnLines(spec: ChartSpec, lines: VersionLines): ChartSpec {
  const drawn = new Set(lines.table.rows.map((r) => String(r.Version)));
  const picked = spec.filters.Version;
  const bold = spec.options?.boldSeries;
  return {
    ...spec,
    ...(picked ? { filters: { ...spec.filters, Version: [...new Set(picked.map((v) => (drawn.has(v) ? v : lines.nameOf(v))))] } } : {}),
    ...(bold ? { options: { ...spec.options, boldSeries: lines.nameOf(bold) } } : {}),
  };
}

/** The input a result is one version of, whatever page it is drawn on. */
export const NODE_INPUT: Readonly<Record<string, string>> = { "input:traffic": "traffic", charge_volumes: "traffic", "input:opex": "opex", opex_forecast: "opex", "input:capex": "capex" };

// ---------------------------------------------------------------- Edits

const headerOf = (s: Source) => (s.raw[0] ?? []).map((h) => h.trim());
const replace = (dataset: string, source: Source): Edit[] => [{ kind: "removeSource", dataset }, { kind: "addSource", dataset, source }];

/** The pricings file with every pick of an input written as `name` gives it; null when nothing changes. */
function repicked(state: AppState, dataset: string, name: (version: string) => string): Source | null {
  const src = state.sources[PRICINGS];
  const at = src ? headerOf(src).findIndex((h) => datasetOfColumn(h) === dataset) : -1;
  if (!src || at < 0) return null;
  let changed = false;
  const raw = src.raw.map((r, i) => {
    const was = (r[at] ?? "").trim();
    if (i === 0 || !was || name(was) === was) return r;
    changed = true;
    return r.map((c, j) => (j === at ? name(was) : c));
  });
  return changed ? { ...src, raw } : null;
}

/**
 * UI-VER-003: give one input's version a name of its own, leaving the other inputs of that name alone. The new version
 * takes the input's rows and sits between the old version and its parent, so everything built on the old one resolves
 * as before; the pricings then name the new one. One undo step, no number moves.
 */
export function renameInputVersionEdits(state: AppState, raw: ModelState, dataset: string, from: string, to: string): Edit[] {
  const name = to.trim();
  if (!name) throw new Error("Give the version a name");
  if (name === from) return [];
  const versions = state.sources.versions;
  const src = state.sources[dataset];
  if (!versions || !src || !state.sources[PRICINGS]) throw new Error("Start pricings from these versions first");
  const vh = headerOf(versions);
  const [vc, pc] = [vh.indexOf("Version"), vh.indexOf("Parent")];
  const at = versions.raw.findIndex((r, i) => i > 0 && (r[vc] ?? "").trim() === from);
  const col = headerOf(src).indexOf(versionColumnName(src.marking) ?? VERSION_COLUMN);
  if (at < 1 || col < 0) throw new Error(`No version called "${from}"`);
  if (pc < 0) throw new Error("The versions list has no Parent column");
  if (versions.raw.some((r, i) => i > 0 && (r[vc] ?? "").trim() === name)) throw new Error(`There is already a version called "${name}"`);
  const old = versions.raw[at]!;
  const describe = vh.indexOf("Description");
  const made = vh.map((_, i) => (i === vc ? name : i === pc ? (old[pc] ?? "") : i === describe ? (old[describe] ?? "") : ""));
  const list = versions.raw.map((r, i) => (i === at ? vh.map((_, j) => (j === pc ? name : (r[j] ?? ""))) : r));
  list.splice(at, 0, made);
  const rows = src.raw.map((r, i) => (i > 0 && (r[col] ?? "").trim() === from ? r.map((c, j) => (j === col ? name : c)) : r));
  const names = inputNames(raw, dataset);
  const picks = repicked(state, dataset, (v) => ((names.get(v) ?? v) === from ? name : v));
  return [...replace("versions", { ...versions, raw: list }), ...replace(dataset, { ...src, raw: rows }), ...(picks ? replace(PRICINGS, picks) : [])];
}

/**
 * UI-VER-004: keep each set of different numbers once. For traffic, opex and capex every pricing names the version it
 * really uses, and the rows of a version that only repeats another are dropped where nothing is built on them. Empty
 * when there is nothing to merge.
 */
export function mergeRepeatsEdits(state: AppState, raw: ModelState): Edit[] {
  const versions = raw.datasets.versions;
  let pricings;
  try { pricings = readPricings(raw); } catch { return []; }
  if (!versions || !pricings) return [];
  let now = state;
  const out: Edit[] = [];
  for (const d of ADDED) {
    const src = state.sources[d];
    const names = inputNames(raw, d);
    if (!src || !names.size) continue;
    const name = (v: string) => names.get(v) ?? v;
    const picks = repicked(now, d, name);
    if (picks) {
      now = { ...now, sources: { ...now.sources, [PRICINGS]: picks } };
      out.push(...replace(PRICINGS, picks));
    }
    // Rows still needed: those of each real version, of what a pricing resolves through, and of all they build on.
    const needed = new Set<string>();
    const need = (v: string) => { try { for (const x of versionChain(versions, v)) needed.add(x); } catch { needed.add(v); } };
    const own = new Set(raw.datasets[d]!.rows.map((r) => String(r.Version)));
    for (const v of own) need(name(v));
    for (const p of pricings) { const v = p.from[d] !== undefined ? name(p.from[d]!) : inputVersionOf(p, d); if (v) need(v); }
    const col = headerOf(src).indexOf(versionColumnName(src.marking) ?? VERSION_COLUMN);
    const rows = src.raw.filter((r, i) => i === 0 || col < 0 || needed.has((r[col] ?? "").trim()) || !own.has((r[col] ?? "").trim()));
    if (rows.length < src.raw.length) out.push(...replace(d, { ...src, raw: rows }));
  }
  return out;
}
