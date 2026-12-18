/**
 * Kept options (spec CALC-KEEP): a What-if question kept as an option. A kept option is a mix (contract RunMix) of
 * the priced model with a name; `withKeptOptions` adds each to the model as a version of its own: the mixed state's
 * rows of every versioned dataset, tagged with the name, its saved pricing settings, and a line in the versions list
 * (no parent, compared with the version it came from). Datasets without versions may only gain rows in a mix (a test
 * project's asset class or revaluation rule); a mix that changes their rows cannot be kept. Pure.
 */
import { RunMix as RunMixSchema, type RunMix } from "../contracts/run.js";
import type { ModelState } from "../contracts/state.js";
import type { Table } from "../contracts/table.js";
import { PRICING_KEYS, mixState, VERSION_COLUMN, VERSION_PERIODS_SETTING } from "./versions.js";

export interface KeptOption {
  name: string;
  /** The version it came from, compared with it. */
  base: string;
  mix: RunMix;
}

const key = (r: Table["rows"][number], t: Table) => JSON.stringify(t.columns.map((c) => r[c.name] ?? null));

export function withKeptOptions(model: ModelState, kept: readonly KeptOption[]): ModelState {
  if (!kept.length) return model;
  const versions = model.datasets.versions;
  const names = new Set((versions?.rows ?? []).map((r) => String(r[VERSION_COLUMN])));
  const datasets: Record<string, Table> = { ...model.datasets };
  const scenarios = { ...(model.scenarios ?? {}) };
  for (const k of kept) {
    if (names.has(k.name)) throw new Error(`Kept option "${k.name}": a version or pricing already has that name`);
    names.add(k.name);
    const { [VERSION_PERIODS_SETTING]: _own, ...settings } = model.settings;
    const mixed = mixState({ ...model, settings }, RunMixSchema.parse(k.mix), k.name);
    for (const [d, t] of Object.entries(mixed.datasets)) {
      if (d === "versions") continue;
      const own = datasets[d];
      if (!own) {
        datasets[d] = t;
        continue;
      }
      if (t.columns.some((c) => c.name === VERSION_COLUMN)) {
        datasets[d] = { ...own, rows: [...own.rows, ...t.rows.map((r) => Object.fromEntries(own.columns.map((c) => [c.name, r[c.name] ?? null])))] };
        continue;
      }
      // Without versions a mix may only add rows.
      const had = new Set(own.rows.map((r) => key(r, own)));
      const now = new Set(t.rows.map((r) => key(r, own)));
      if ([...had].some((x) => !now.has(x))) throw new Error(`Kept option "${k.name}": ${d} has no versions, so this change cannot be kept as an option`);
      const added = t.rows.filter((r) => !had.has(key(r, own)));
      if (added.length) datasets[d] = { ...own, rows: [...own.rows, ...added] };
    }
    if (versions) {
      const v = datasets.versions!;
      const line = Object.fromEntries(v.columns.map((c) => [c.name, null])) as Table["rows"][number];
      line[VERSION_COLUMN] = k.name;
      if (v.columns.some((c) => c.name === "Compare with")) line["Compare with"] = k.base;
      if (v.columns.some((c) => c.name === "Status")) line.Status = "Option";
      datasets.versions = { ...v, rows: [...v.rows, line] };
    }
    const pricing: Record<string, unknown> = {};
    for (const p of PRICING_KEYS) if (mixed.settings[p] !== undefined) pricing[p] = mixed.settings[p];
    if (Object.keys(pricing).length) scenarios[k.name] = { pricing } as (typeof scenarios)[string];
  }
  return { ...model, datasets, scenarios };
}
