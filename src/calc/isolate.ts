/**
 * Isolate (CALC-ISO-001 to 003): price a version with only some of its opex, capex, existing assets and other revenue,
 * and with the depreciation or revaluation of only some asset lines in the building blocks. Each part has a rule:
 * `include` keeps only what its picks match, `exclude` drops what its picks match. A pick names columns and values; a
 * row matches when every column named holds that value, so a pick can be a whole asset class or one asset. Pure.
 */
import { ISOLATE_PARTS, type Isolate, type IsolatePart, type IsolateRule } from "../contracts/run.js";
import type { Table } from "../contracts/table.js";

/** The setting a mix carries the depreciation and revaluation rules in, read by `asset_totals` (CALC-ISO-002). */
export const ISOLATE_SETTING = "isolateBlocks";

/** The dataset each input part narrows. */
export const ISOLATE_DATASET: Readonly<Partial<Record<IsolatePart, string>>> = { opex: "opex", capex: "capex", assets: "assets", other_revenue: "other_revenue" };

/** The building-block parts, ruled per asset line by Class group, Asset class and Asset. */
export const BLOCK_PARTS = ["depreciation", "revaluation"] as const satisfies readonly IsolatePart[];

/** Whether a row matches a pick: every column the pick names holds that value (an empty pick matches nothing). */
export function matchesPick(row: Readonly<Record<string, unknown>>, pick: Readonly<Record<string, string>>): boolean {
  const cols = Object.keys(pick);
  if (!cols.length) return false;
  return cols.every((c) => row[c] !== null && row[c] !== undefined && String(row[c]) === pick[c]);
}

/** Whether a rule keeps a row: include keeps a row some pick matches, exclude keeps a row no pick matches. */
export function keeps(rule: IsolateRule | undefined, row: Readonly<Record<string, unknown>>): boolean {
  if (!rule) return true;
  const hit = rule.picks.some((p) => matchesPick(row, p));
  return rule.mode === "include" ? hit : !hit;
}

/**
 * The datasets narrowed by an isolate's input rules (CALC-ISO-001): opex, capex, assets and other revenue keep only the
 * rows their rule keeps. A rule for a dataset that is not loaded is an error; other datasets are untouched.
 */
export function isolateDatasets(datasets: Record<string, Table>, isolate: Isolate): Record<string, Table> {
  const out = { ...datasets };
  for (const part of ISOLATE_PARTS) {
    const name = ISOLATE_DATASET[part];
    const rule = isolate[part];
    if (!name || !rule) continue;
    const t = datasets[name];
    if (!t) throw new Error(`Isolate: no ${name} dataset to narrow`);
    out[name] = { ...t, rows: t.rows.filter((r) => keeps(rule, r)) };
  }
  return out;
}

/** The isolate's depreciation and revaluation rules as the setting's text, or null when it has none. */
export function blocksSetting(isolate: Isolate): string | null {
  const rules = Object.fromEntries(BLOCK_PARTS.filter((p) => isolate[p]).map((p) => [p, isolate[p]!]));
  return Object.keys(rules).length ? JSON.stringify(rules) : null;
}

/** The depreciation and revaluation rules held in the setting; none when it is absent. */
export function blockRules(setting: unknown): { depreciation?: IsolateRule; revaluation?: IsolateRule } {
  if (setting === undefined || setting === null || setting === "") return {};
  return JSON.parse(String(setting)) as { depreciation?: IsolateRule; revaluation?: IsolateRule };
}
