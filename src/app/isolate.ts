/**
 * The Isolate section of the Revenue and Prices pages (UI-ISO-001, 002): for opex, capex, existing assets, other
 * revenue, depreciation and revaluation, Include or Exclude and a tree of what to pick, from a whole type (a class
 * group, a division, a plan) down to one asset, project or cost centre. The choices become a mixed run of the chosen
 * version (CALC-ISO-001, 002); its results replace that version's rows on these pages, and the full version is kept
 * beside it under "<version> in full" to compare with. Kept in the save file (STO-ISO-001), outside the model.
 */
import { ISOLATE_PARTS, type Isolate, type IsolatePart, type IsolateRule, type RunMix } from "../contracts/run.js";
import type { ModelState } from "../contracts/state.js";
import type { Table } from "../contracts/table.js";
import { resolveVersion, VERSION_COLUMN } from "../calc/versions.js";

export type Pick = Record<string, string>;

export interface IsolateNode {
  key: string;
  label: string;
  pick: Pick;
  children: IsolateNode[];
  /** Rows (leaves) under the node. */
  count: number;
}

export interface IsolateSection {
  part: IsolatePart;
  name: string;
  /** What the tree's leaves are, for the count ("12 assets"). */
  noun: string;
  tree: IsolateNode[];
}

export interface IsolateDraft {
  rules: Partial<Record<IsolatePart, IsolateRule>>;
  /** Compare with the same version in full (true), or with the compared-with version as usual. */
  full: boolean;
}

export const emptyIsolate = (): IsolateDraft => ({ rules: {}, full: true });

export const ISOLATE_NAMES: Record<IsolatePart, string> = {
  opex: "Opex",
  capex: "Capex",
  assets: "Existing assets",
  other_revenue: "Other revenue",
  depreciation: "Depreciation",
  revaluation: "Revaluation",
};

/** The name the full version's rows carry beside the isolated ones. */
export const fullName = (version: string) => `${version} in full`;

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const has = (t: Table, c: string) => t.columns.some((x) => x.name === c);

/** A tree of rows by levels (columns); a leaf's label may be given per row. Blank values are shown as "(blank)". */
export function isolateTree(rows: readonly Record<string, unknown>[], levels: readonly string[], leafLabel?: (r: Record<string, unknown>) => string): IsolateNode[] {
  const roots: IsolateNode[] = [];
  for (const r of rows) {
    let list = roots;
    const pick: Pick = {};
    levels.forEach((col, i) => {
      const value = text(r[col]);
      pick[col] = value;
      const key = JSON.stringify(pick);
      let node = list.find((n) => n.key === key);
      if (!node) {
        const leaf = i === levels.length - 1;
        node = { key, label: (leaf && leafLabel ? leafLabel(r) : value) || "(blank)", pick: { ...pick }, children: [], count: 0 };
        list.push(node);
      }
      list = node.children;
    });
  }
  // Counts are leaves under a node.
  const recount = (n: IsolateNode): number => (n.count = n.children.length ? n.children.reduce((s, c) => s + recount(c), 0) : 1);
  roots.forEach(recount);
  return roots;
}

/** A dataset's rows for a version: resolved with inheritance where it has versions, all of them where it has none. */
function rowsOf(model: ModelState, name: string, version: string): Table["rows"] {
  const t = model.datasets[name];
  if (!t) return [];
  if (!has(t, VERSION_COLUMN)) return t.rows;
  const versions = model.datasets.versions;
  return versions ? resolveVersion(t, versions, version).rows : t.rows.filter((r) => text(r[VERSION_COLUMN]) === version);
}

/**
 * Asset names by Asset ID from the assets file as uploaded (UI-ISO-001), so the tree can name assets even where the
 * Description column is not marked for use: the first column headed Description, Asset name or Name. Empty when the
 * file has no such column.
 */
export function assetNamesOf(source: { raw: readonly (readonly string[])[]; marking: { columns: readonly { name: string }[] } } | undefined): Map<string, string> {
  const out = new Map<string, string>();
  const head = source?.raw[0];
  if (!source || !head) return out;
  const find = (names: readonly string[]) => head.findIndex((h) => names.some((n) => h.trim().toLowerCase() === n.toLowerCase()));
  const id = find(["Asset ID"]);
  const name = find(["Description", "Asset name", "Name"]);
  if (id < 0 || name < 0) return out;
  for (const r of source.raw.slice(1)) {
    const k = (r[id] ?? "").trim();
    const v = (r[name] ?? "").trim();
    if (k && v && !out.has(k)) out.set(k, v);
  }
  return out;
}

/** The levels of a cost table: its first hierarchy, else its dimensions but Version and Pool. */
function levelsOf(t: Table, wanted: readonly string[]): string[] {
  const own = wanted.filter((c) => has(t, c));
  if (own.length) return own;
  const h = t.hierarchies?.[0]?.levels.filter((c) => has(t, c));
  if (h?.length) return h;
  return t.columns.filter((c) => c.role === "dimension" && c.name !== VERSION_COLUMN && c.name !== "Pool").map((c) => c.name);
}

/**
 * The sections a model offers, in order (UI-ISO-001): a part whose input is not loaded is left out; depreciation and
 * revaluation list the existing assets and the version's capital projects by Class group, Asset class and Asset. An
 * asset is shown by its ID and name: the Description column, or `names` (by Asset ID) when that is not loaded.
 */
export function isolateSections(model: ModelState, version: string, names: ReadonlyMap<string, string> = new Map()): IsolateSection[] {
  const out: IsolateSection[] = [];
  const d = model.datasets;
  const assetLabel = (r: Record<string, unknown>) => {
    const id = text(r["Asset ID"]);
    return [id, text(r.Description) || names.get(id) || ""].filter(Boolean).join(" ");
  };
  if (d.opex) out.push({ part: "opex", name: ISOLATE_NAMES.opex, noun: "lines", tree: isolateTree(rowsOf(model, "opex", version), levelsOf(d.opex, ["Division", "Department", "Cost centre"])) });
  if (d.capex) out.push({ part: "capex", name: ISOLATE_NAMES.capex, noun: "projects", tree: isolateTree(rowsOf(model, "capex", version), levelsOf(d.capex, ["Plan", "Group", "Stream", "Project"])) });
  if (d.assets) out.push({ part: "assets", name: ISOLATE_NAMES.assets, noun: "assets", tree: isolateTree(d.assets.rows, ["Class group", "Asset class", "Asset ID"], assetLabel) });
  if (d.other_revenue) out.push({ part: "other_revenue", name: ISOLATE_NAMES.other_revenue, noun: "lines", tree: isolateTree(rowsOf(model, "other_revenue", version), levelsOf(d.other_revenue, ["Group", "Line"])) });
  if (d.assets || d.capex) {
    const lines = [
      ...(d.assets?.rows ?? []).map((r) => ({ "Class group": r["Class group"], "Asset class": r["Asset class"], Asset: r["Asset ID"], label: assetLabel(r) })),
      ...rowsOf(model, "capex", version).map((r) => ({ "Class group": r["Class group"], "Asset class": r["Asset class"], Asset: r.Project, label: text(r.Project) })),
    ];
    for (const part of ["depreciation", "revaluation"] as const) {
      out.push({ part, name: ISOLATE_NAMES[part], noun: "assets", tree: isolateTree(lines, ["Class group", "Asset class", "Asset"], (r) => String(r.label)) });
    }
  }
  return out;
}

/** Whether pick `a` covers pick `b`: every column of `a` holds the same value in `b`. */
const covers = (a: Pick, b: Pick) => Object.keys(a).every((c) => b[c] === a[c]);
const same = (a: Pick, b: Pick) => covers(a, b) && covers(b, a);

/** Whether a node is ticked, partly ticked (something under it is) or not. */
export function tickOf(node: IsolateNode, picks: readonly Pick[]): "on" | "part" | "off" {
  if (picks.some((p) => covers(p, node.pick))) return "on";
  if (picks.some((p) => covers(node.pick, p))) return "part";
  return "off";
}

/** The path of nodes from a root to the node with this pick, or null. */
function pathTo(tree: readonly IsolateNode[], pick: Pick): IsolateNode[] | null {
  for (const n of tree) {
    if (same(n.pick, pick)) return [n];
    if (covers(n.pick, pick)) {
      const rest = pathTo(n.children, pick);
      if (rest) return [n, ...rest];
    }
  }
  return null;
}

/**
 * Tick or untick a node (UI-ISO-001). Ticking picks the node and drops picks under it. Unticking a node picked
 * through a group above it picks that group's other branches instead, so the rest of the group stays ticked.
 */
export function toggle(tree: readonly IsolateNode[], picks: readonly Pick[], node: IsolateNode): Pick[] {
  if (tickOf(node, picks) !== "on") return [...picks.filter((p) => !covers(node.pick, p)), node.pick];
  const above = picks.find((p) => covers(p, node.pick))!;
  const rest = picks.filter((p) => p !== above);
  if (same(above, node.pick)) return rest;
  const path = pathTo(tree, node.pick) ?? [];
  const from = path.findIndex((n) => same(n.pick, above));
  const added: Pick[] = [];
  for (let i = from; i >= 0 && i < path.length - 1; i++) {
    for (const c of path[i]!.children) if (c !== path[i + 1]) added.push(c.pick);
  }
  return [...rest, ...added];
}

/** The rules that change anything: an Exclude with no picks leaves its part whole. */
export function activeRules(draft: IsolateDraft): Isolate {
  const out: Isolate = {};
  for (const p of ISOLATE_PARTS) {
    const r = draft.rules[p];
    if (r && (r.mode === "include" || r.picks.length)) out[p] = r;
  }
  return out;
}

export const isIsolating = (draft: IsolateDraft) => Object.keys(activeRules(draft)).length > 0;

/** The mixed run of the chosen version with the isolate, its results named after the version; null when none. */
export function isolateMix(version: string, draft: IsolateDraft): RunMix | null {
  const isolate = activeRules(draft);
  return Object.keys(isolate).length ? { base: version, label: version, isolate } : null;
}

/** A part's rule in words, e.g. "All but 19 assets" or "Only Land", for the section's summary. */
export function ruleWords(section: IsolateSection, rule: IsolateRule | undefined): string {
  if (!rule || (rule.mode === "exclude" && !rule.picks.length)) return "All";
  const nodes = rule.picks.map((p) => pathTo(section.tree, p)?.at(-1) ?? null);
  const names = nodes.map((n, i) => n?.label ?? Object.values(rule.picks[i]!).at(-1) ?? "");
  const shown = names.length <= 2 ? names.join(", ") : `${nodes.reduce((s, n) => s + (n?.count ?? 0), 0)} ${section.noun}`;
  if (rule.mode === "include") return rule.picks.length ? `Only ${shown}` : "None";
  return `All but ${shown}`;
}

/**
 * The page's results with the isolated run in place of the chosen version (UI-ISO-002): for each table the run
 * gave, the version's rows are the run's, and its own rows stay beside them named "<version> in full". A table
 * with versions the run did not give keeps its rows under the full name only, so nothing unisolated is shown as
 * the version; tables without versions are unchanged.
 */
export function mergeIsolated(results: Readonly<Record<string, Table>>, version: string, isolated: Readonly<Record<string, Table>>): Record<string, Table> {
  const full = fullName(version);
  const out: Record<string, Table> = {};
  for (const [node, t] of Object.entries(results)) {
    if (!has(t, VERSION_COLUMN)) {
      out[node] = t;
      continue;
    }
    const own = t.rows.filter((r) => text(r[VERSION_COLUMN]) !== version);
    const mine = t.rows.filter((r) => text(r[VERSION_COLUMN]) === version).map((r) => ({ ...r, [VERSION_COLUMN]: full }));
    out[node] = { ...t, rows: [...own, ...mine, ...(isolated[node]?.rows ?? [])] };
  }
  return out;
}

/** The isolate in words for the line over the chart, e.g. "Capex only Aero Development Plan; Depreciation all but Land". */
export function isolateNote(sections: readonly IsolateSection[], draft: IsolateDraft): string {
  const rules = activeRules(draft);
  return sections
    .filter((s) => rules[s.part])
    .map((s) => {
      const w = ruleWords(s, rules[s.part]);
      return `${s.name} ${w.charAt(0).toLowerCase()}${w.slice(1)}`;
    })
    .join("; ");
}
