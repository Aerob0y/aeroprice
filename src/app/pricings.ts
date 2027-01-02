/**
 * Pricings in the app (UI-PRICING-001 to 004): grouping the version picker by status, what each pricing is made of,
 * and the edits that swap an input version, rename a pricing, make one the base case or start a pricings file. The
 * pricings themselves are read and priced by the Calculation module (`src/calc/pricings.ts`).
 */
import { CHART_NAME_COLUMN, CHARGED_TO_COLUMN, datasetOfColumn, defaultShow, inputVersionOf, PERIODS_COLUMN, PRICE_PATH_COLUMN, PRICINGS, PRICING_META, readPricings, type Pricing, type PricingShow, type PricingStatus } from "../calc/pricings.js";
import type { DatasetMarking } from "../contracts/marking.js";
import type { ModelState } from "../contracts/state.js";
import type { Table } from "../contracts/table.js";
import type { AppState, Edit, Source } from "../state/app.js";
import { inputName, inputNames } from "./inputVersions.js";

/** The picker's groups, in order: the base case, options, then past pricings (newest set first). */
export interface PickGroup {
  label: string;
  options: string[];
}

/**
 * The version picker's groups when the versions are pricings (a versions list with a Status column), each holding
 * only the versions shown; null otherwise. Outturns have a group of their own, and a shown version no group holds goes last under "Other".
 */
export function pricingGroups(versions: Table | undefined, shown: readonly string[]): PickGroup[] | null {
  if (!versions?.columns.some((c) => c.name === "Status")) return null;
  const rows = versions.rows.filter((r) => shown.includes(String(r.Version)));
  const of = (status: string) => rows.filter((r) => r.Status === status);
  const set = of("Set").map((r, i) => ({ v: String(r.Version), on: String(r["Set on"] ?? ""), i })).sort((a, b) => (a.on === b.on ? b.i - a.i : a.on < b.on ? 1 : -1));
  const groups: PickGroup[] = [
    { label: "Base case", options: of("Base case").map((r) => String(r.Version)) },
    { label: "Options", options: of("Option").map((r) => String(r.Version)) },
    { label: "Past pricings", options: set.map((s) => s.v) },
    { label: "Outturns", options: of("Outturn").map((r) => String(r.Version)) },
  ];
  // Every shown version is somewhere: one of a status no group above is for goes last, with those the list does not hold.
  const placed = new Set(groups.flatMap((g) => g.options));
  return [...groups, { label: "Other", options: shown.filter((v) => !placed.has(v)) }].filter((g) => g.options.length);
}

/** The pricings of the model before pricing, or null when it has none or they cannot be read. */
export function pricingsOf(raw: ModelState): Pricing[] | null {
  try {
    return readPricings(raw);
  } catch {
    return null;
  }
}

/** One line of what a pricing is made of: an input (or "Other inputs"), the version it uses and the versions it could. */
export interface MadeOfLine {
  /** The pricings file's column for this line. */
  column: string;
  /** The dataset, or null for Other inputs. */
  dataset: string | null;
  version: string;
  choices: string[];
}

/** The real versions of an input (UI-VER-001): rows of their own that no earlier version repeats, in the versions list's order. */
export function owners(raw: ModelState, dataset: string): string[] {
  const t = raw.datasets[dataset];
  const own = new Set(t ? t.rows.map((r) => String(r.Version)) : []);
  return (raw.datasets.versions?.rows ?? []).map((r) => String(r.Version)).filter((v) => own.has(v) && inputName(raw, dataset, v) === v);
}

/**
 * What a pricing is made of (UI-PRICING-002): a line per input column of the pricings file, in file order, then Other
 * inputs; each with the version used and the versions that hold rows of their own for that input (every version for
 * Other inputs), the one used always among them.
 */
export function madeOf(raw: ModelState, pricing: string): MadeOfLine[] {
  const t = raw.datasets[PRICINGS];
  const p = pricingsOf(raw)?.find((x) => x.name === pricing);
  if (!t || !p) return [];
  const all = (raw.datasets.versions?.rows ?? []).map((r) => String(r.Version));
  const lines: MadeOfLine[] = [];
  for (const c of t.columns) {
    if ((PRICING_META as readonly string[]).includes(c.name)) continue;
    const dataset = datasetOfColumn(c.name);
    const named = p.from[dataset] ?? p.other ?? "";
    const version = named && inputName(raw, dataset, named);
    const choices = owners(raw, dataset);
    lines.push({ column: c.name, dataset, version, choices: choices.includes(version) || !version ? choices : [version, ...choices] });
  }
  if (t.columns.some((c) => c.name === "Other inputs")) lines.push({ column: "Other inputs", dataset: null, version: p.other ?? "", choices: all });
  return lines;
}

/** The pricings source's header and the 1-based raw row of a pricing. */
function locate(state: AppState, pricing: string): { src: Source; header: string[]; row: number } {
  const src = state.sources[PRICINGS];
  if (!src) throw new Error("There is no pricings file");
  const header = (src.raw[0] ?? []).map((h) => h.trim());
  const col = header.indexOf("Pricing");
  const row = src.raw.findIndex((r, i) => i > 0 && (r[col] ?? "").trim() === pricing);
  if (col < 0 || row < 1) throw new Error(`No pricing called "${pricing}"`);
  return { src, header, row };
}

/** A name not yet used by a pricing: the name itself, else "<name> 2", "<name> 3" and so on. */
export function freshName(state: AppState, name: string): string {
  const src = state.sources[PRICINGS];
  const col = (src?.raw[0] ?? []).map((h) => h.trim()).indexOf("Pricing");
  const taken = new Set((src?.raw ?? []).slice(1).map((r) => (r[col] ?? "").trim()));
  if (!taken.has(name)) return name;
  let n = 2;
  while (taken.has(`${name} ${n}`)) n++;
  return `${name} ${n}`;
}

/**
 * Swap the version a pricing uses for one input (UI-PRICING-002, UI-OPT-001): the pricing itself is changed in place,
 * whatever its status; no copy is made. Returns the edits and the pricing to show.
 */
export function swapEdits(state: AppState, pricing: string, column: string, version: string): { edits: Edit[]; show: string } {
  const { header, row } = locate(state, pricing);
  const at = header.indexOf(column);
  if (at < 0) throw new Error(`The pricings file has no ${column} column`);
  return { edits: [{ kind: "setCell", dataset: PRICINGS, row, col: at, value: version }], show: pricing };
}

/**
 * Copy a pricing to change it (UI-PAST-002): a new option, a copy of it compared with it, named "<pricing> option"
 * (made unique); the original is left as it was.
 */
export function copyEdits(state: AppState, pricing: string): { edits: Edit[]; show: string } {
  const { src, header, row } = locate(state, pricing);
  const name = freshName(state, `${pricing} option`);
  const cells = header.map((h, i) => (h === "Pricing" ? name : h === "Status" ? "Option" : h === "Set on" || h === "Show" || h === CHART_NAME_COLUMN ? "" : h === "Compare with" ? pricing : h === "Description" ? `A copy of ${pricing}, to change` : (src.raw[row]![i] ?? "")));
  const own = state.scenarios[pricing];
  const copied = own && !versionNames(state).has(pricing) ? [{ kind: "setScenario" as const, version: name, scenario: own }] : [];
  return { edits: [{ kind: "addRow", dataset: PRICINGS, cells }, ...copied], show: name };
}

/** A new option (UI-OPT-001): a copy of the base case compared with it, named "New option" (made unique). */
export function newOptionEdits(state: AppState): { edits: Edit[]; show: string } {
  const src = state.sources[PRICINGS];
  if (!src) throw new Error("There is no pricings file");
  const header = (src.raw[0] ?? []).map((h) => h.trim());
  const st = header.indexOf("Status");
  const base = src.raw.find((r, i) => i > 0 && (r[st] ?? "").trim() === "Base case") ?? src.raw[1];
  if (!base) throw new Error("The pricings file lists no pricing");
  const from = (base[header.indexOf("Pricing")] ?? "").trim();
  const name = freshName(state, "New option");
  const cells = header.map((h, i) => (h === "Pricing" ? name : h === "Status" ? "Option" : h === "Set on" || h === "Show" || h === CHART_NAME_COLUMN ? "" : h === "Compare with" ? from : h === "Description" ? `A copy of ${from}` : (base[i] ?? "")));
  const own = state.scenarios[from];
  const copied = own && !versionNames(state).has(from) ? [{ kind: "setScenario" as const, version: name, scenario: own }] : [];
  return { edits: [{ kind: "addRow", dataset: PRICINGS, cells }, ...copied], show: name };
}

/** Names in the versions list (a saved setting under one of them is that version's, not a pricing's own). */
function versionNames(state: AppState): Set<string> {
  const src = state.sources.versions;
  if (!src) return new Set();
  const col = (src.raw[0] ?? []).map((h) => h.trim()).indexOf("Version");
  return new Set(src.raw.slice(1).map((r) => (r[col] ?? "").trim()));
}

/** Rename a pricing, and every Compare with that names it (UI-PRICING-002). A blank or taken name is an error. */
export function renameEdits(state: AppState, from: string, to: string): Edit[] {
  const name = to.trim();
  if (!name) throw new Error("Give the pricing a name");
  if (name === from) return [];
  if (freshName(state, name) !== name) throw new Error(`There is already a pricing called "${name}"`);
  const { src, header, row } = locate(state, from);
  const edits: Edit[] = [{ kind: "setCell", dataset: PRICINGS, row, col: header.indexOf("Pricing"), value: name }];
  const cw = header.indexOf("Compare with");
  if (cw >= 0) src.raw.forEach((r, i) => { if (i > 0 && (r[cw] ?? "").trim() === from) edits.push({ kind: "setCell", dataset: PRICINGS, row: i, col: cw, value: name }); });
  // The pricing's own saved settings follow its name (CALC-PRICING-006).
  const own = state.scenarios[from];
  if (own && !versionNames(state).has(from)) edits.push({ kind: "setScenario", version: name, scenario: own }, { kind: "setScenario", version: from, scenario: { pricing: {} } });
  return edits;
}

/**
 * Make a pricing the base case (UI-PRICING-002): the old base case becomes a set pricing, set on `today` unless it
 * has a date already.
 */
export function makeBaseEdits(state: AppState, pricing: string, today: string): Edit[] {
  const { src, header, row } = locate(state, pricing);
  const st = header.indexOf("Status");
  const on = header.indexOf("Set on");
  if (st < 0) throw new Error("The pricings file has no Status column");
  const edits: Edit[] = [];
  src.raw.forEach((r, i) => {
    if (i < 1 || i === row || (r[st] ?? "").trim() !== "Base case") return;
    edits.push({ kind: "setCell", dataset: PRICINGS, row: i, col: st, value: "Set" });
    if (on >= 0 && !(r[on] ?? "").trim()) edits.push({ kind: "setCell", dataset: PRICINGS, row: i, col: on, value: today });
  });
  edits.push({ kind: "setCell", dataset: PRICINGS, row, col: st, value: "Base case" });
  return edits;
}

const PRICING_COLUMNS = ["Pricing", "Status", "Set on", "Compare with", "Description", "Other inputs"];
/** Inputs given their own column when a pricings file is started, where the model has them with versions. */
const STARTER_INPUTS: [string, string][] = [["opex", "Opex"], ["capex", "Capex"], ["traffic", "Traffic"], ["parameters", "Parameters"]];

/**
 * Start a pricings file from the versions as they are (UI-PRICING-004): one pricing per priced version, in the
 * versions list's order, each taking every input from that version (named as the real version it uses, UI-VER-001), so
 * every result stays the same. The version
 * marked Base case is the base case, the one marked Previous plan is set, and each is compared with its nearest
 * priced ancestor.
 */
export function startPricingsSource(raw: ModelState, priced: readonly string[]): Source {
  const versions = raw.datasets.versions;
  if (!versions) throw new Error("A versions list is needed to start pricings");
  const parent = new Map(versions.rows.map((r) => [String(r.Version), r.Parent === null || r.Parent === undefined ? null : String(r.Parent)]));
  const inputs = STARTER_INPUTS.filter(([d]) => raw.datasets[d]?.columns.some((c) => c.name === "Version"));
  const header = [...PRICING_COLUMNS, ...inputs.map(([, c]) => c)];
  const rows = versions.rows.map((r) => String(r.Version)).filter((v) => priced.includes(v)).map((v) => {
    let at = parent.get(v) ?? null;
    const seen = new Set<string>([v]);
    while (at !== null && !priced.includes(at) && !seen.has(at)) { seen.add(at); at = parent.get(at) ?? null; }
    const role = String(versions.rows.find((r) => String(r.Version) === v)?.Role ?? "").trim().toLowerCase();
    const status = role === "base case" ? "Base case" : role === "previous plan" ? "Set" : "Option";
    const description = versions.rows.find((r) => String(r.Version) === v)?.Description;
    return [v, status, "", at ?? "", description === null || description === undefined ? "" : String(description), v, ...inputs.map(([d]) => inputName(raw, d, v))];
  });
  if (!rows.length) throw new Error("No version is priced yet");
  const marking: DatasetMarking = {
    dataset: PRICINGS,
    columns: header.map((name) => ({ name, role: name === "Pricing" ? "dimension" : "attribute", type: "string" })),
    hierarchies: [],
  };
  return { fileName: "pricings.csv", raw: [header, ...rows], marking };
}

/** The input a chart page is about, when it is about one input only (UI-PRICING-005); other pages show every pricing. */
export const PAGE_INPUT: Partial<Record<string, { dataset: string; name: string }>> = {
  traffic: { dataset: "traffic", name: "Traffic" },
  opex: { dataset: "opex", name: "Opex" },
  capex: { dataset: "capex", name: "Capex" },
};

/** One choice on an input page: an input version, the priced versions that use it, and the one shown for it. */
export interface InputChoice {
  label: string;
  members: string[];
  show: string;
}

/**
 * The version choices of a page about one input (UI-PRICING-005): the priced versions grouped by the version of that
 * input they use (with pricings, the version each names for it; without, its nearest version, itself or an ancestor,
 * holding rows of that input), in the versions list's order. Each choice shows the base case where it uses that
 * version, else a priced version of the same name, else the first that uses it. Null when the input has no versions.
 */
export function inputChoices(raw: ModelState, priced: Table | undefined, shown: readonly string[], dataset: string): InputChoice[] | null {
  const t = raw.datasets[dataset];
  const versions = raw.datasets.versions;
  if (!t?.columns.some((c) => c.name === "Version") || !shown.length) return null;
  const pricings = pricingsOf(raw);
  const own = new Set(t.rows.map((r) => String(r.Version)));
  const parent = new Map((versions?.rows ?? []).map((r) => [String(r.Version), r.Parent === null || r.Parent === undefined ? null : String(r.Parent)]));
  const names = inputNames(raw, dataset);
  const named = (v: string) => names.get(v) ?? v;
  const sourceOf = (v: string): string => {
    const p = pricings?.find((x) => x.name === v);
    if (p) return named(inputVersionOf(p, dataset) ?? v);
    const seen = new Set<string>();
    for (let at: string | null = v; at !== null && !seen.has(at); at = parent.get(at) ?? null) {
      seen.add(at);
      if (own.has(at)) return named(at);
    }
    return v;
  };
  const groups = new Map<string, string[]>();
  for (const v of shown) {
    const s = sourceOf(v);
    groups.set(s, [...(groups.get(s) ?? []), v]);
  }
  const order = (versions?.rows ?? []).map((r) => String(r.Version));
  const rank = (s: string) => (order.includes(s) ? order.indexOf(s) : order.length);
  const base = priced?.rows.find((r) => String(r.Role ?? "").trim().toLowerCase() === "base case");
  return [...groups.entries()]
    .sort((a, b) => rank(a[0]) - rank(b[0]))
    .map(([label, members]) => ({
      label,
      members,
      show: members.find((m) => base && m === String(base.Version)) ?? members.find((m) => m === label) ?? members[0]!,
    }));
}

/** A pricing's WACC in words (UI-OPT-001): its undated rate, else its first year's, as "7.42%"; null when not priced. */
export function waccText(params: Table | undefined, pricing: string): string | null {
  const rows = (params?.rows ?? []).filter((r) => r.Version === pricing && r.Parameter === "WACC");
  const r = rows.find((x) => !/^FY\d{4}$/.test(String(x.FY))) ?? [...rows].sort((a, b) => String(a.FY).localeCompare(String(b.FY)))[0];
  if (!r || r.Value === null || r.Value === undefined) return null;
  const pct = Number(String(r.Value)) * 100;
  return `${Number(pct.toFixed(2))}%${rows.length > 1 ? " (varies)" : ""}`;
}

/** The price paths offered per option (UI-OPT-003), in plain words; "" takes the price_paths rows of its inputs. */
export const PATH_CHOICES: readonly { value: string; label: string }[] = [
  { value: "", label: "As its inputs" },
  { value: "model", label: "Model price each year" },
  { value: "price_nominal", label: "Level price" },
  { value: "price_real", label: "Price rising with CPI" },
  { value: "revenue_nominal", label: "Level revenue" },
  { value: "revenue_real", label: "Revenue rising with CPI" },
  { value: "agreed", label: "Agreed prices" },
];

/**
 * Set a pricing's own price path (UI-OPT-003, CALC-PRICING-007): the pricings file gains a "Price path" column when it
 * has none. The pricing changes in place, whatever its status. The file is replaced in one undo step.
 */
export function pathEdits(state: AppState, pricing: string, target: string): { edits: Edit[]; show: string } {
  return columnEdits(state, pricing, PRICE_PATH_COLUMN, target);
}

/**
 * Price a pricing over a named periods plan (UI-OPT-001, CALC-PRICING-008), kept in the pricings file's Pricing
 * periods column (added when missing); blank goes back to its settings' periods. The pricing changes in place.
 */
export function planEdits(state: AppState, pricing: string, plan: string): { edits: Edit[]; show: string } {
  return columnEdits(state, pricing, PERIODS_COLUMN, plan);
}

/** A source with one cell of a named column set, the column added when missing. */
export function setColumn(src: Source, row: number, column: string, value: string): Source {
  let at = (src.raw[0] ?? []).map((h) => h.trim()).indexOf(column);
  const raw = src.raw.map((r) => [...r]);
  let marking = src.marking;
  if (at < 0) {
    at = src.raw[0]!.length;
    raw.forEach((r, i) => { while (r.length < at) r.push(""); r.push(i === 0 ? column : ""); });
    if (marking) marking = { ...marking, columns: [...marking.columns, { name: column, role: "attribute", type: "string" }] };
  }
  while (raw[row]!.length <= at) raw[row]!.push("");
  raw[row]![at] = value;
  return { ...src, raw, ...(marking ? { marking } : {}) };
}

/** Set one of a pricing's meta columns in place, whatever its status, adding the column when missing (one undo step). */
function columnEdits(state: AppState, pricing: string, column: string, value: string): { edits: Edit[]; show: string } {
  const { src, row } = locate(state, pricing);
  return { edits: [{ kind: "removeSource", dataset: PRICINGS }, { kind: "addSource", dataset: PRICINGS, source: setColumn(src, row, column, value) }], show: pricing };
}

/** Set the last year a pricing charged its compared pricing's prices (UI-RESET-001, CALC-PRICING-010), in place; blank for none. */
export function chargedToEdits(state: AppState, pricing: string, fy: string): { edits: Edit[]; show: string } {
  return columnEdits(state, pricing, CHARGED_TO_COLUMN, fy);
}

/** Choose what a pricing is compared with (UI-PRICING-003), in place; blank compares it with nothing. */
export function compareEdits(state: AppState, pricing: string, compareWith: string): { edits: Edit[]; show: string } {
  if (compareWith === pricing) throw new Error("A pricing can't be compared with itself");
  return columnEdits(state, pricing, "Compare with", compareWith);
}

/**
 * Mark a pricing Primary or Secondary (UI-PRICING-006, CALC-PRICING-009), kept in the pricings file's Show column
 * (added when missing); the value its status gives by default is written as blank.
 */
export function showEdits(state: AppState, pricing: string, show: PricingShow): { edits: Edit[]; show: string } {
  const { src, header, row } = locate(state, pricing);
  const status = ((src.raw[row]![header.indexOf("Status")] ?? "").trim() || "Option") as PricingStatus;
  return columnEdits(state, pricing, "Show", show === defaultShow(status) ? "" : show);
}
