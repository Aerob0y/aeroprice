/**
 * Looking at a pricing with other input versions (UI-LAB-012): on a results page the Versions box lists each input
 * the pricing names, the version the pricing uses and the versions it could use. Picking another version runs the
 * pricing with that input swapped, beside the model; nothing is written to the pricings file (a pricing's make-up is
 * changed only on Options > Pricings and versions, UI-PRICING-002).
 */
import { resolveVersion, VERSION_COLUMN } from "../calc/versions.js";
import type { RunMix } from "../contracts/run.js";
import type { ModelState } from "../contracts/state.js";
import type { Table } from "../contracts/table.js";
import { madeOf } from "./pricings.js";

/** One input of the Versions box: the pricings file's column, its dataset, the pricing's own version and the choices. */
export interface SwapLine {
  column: string;
  dataset: string;
  own: string;
  choices: string[];
}

/** The inputs a pricing names (every column of the pricings file but Other inputs), in file order. */
export function swapLines(raw: ModelState, pricing: string): SwapLine[] {
  return madeOf(raw, pricing).flatMap((l) => (l.dataset === null ? [] : [{ column: l.column, dataset: l.dataset, own: l.version, choices: l.choices }]));
}

/** The swaps that differ from the pricing's own versions, by dataset, in the lines' order. */
export function activeSwaps(lines: readonly SwapLine[], picks: Readonly<Record<string, string>>): SwapLine[] {
  return lines.filter((l) => picks[l.dataset] !== undefined && picks[l.dataset] !== l.own);
}

/** The swapped run's name, e.g. "Base case with Traffic: High pax, Opex: Lean". */
export function swapLabel(pricing: string, lines: readonly SwapLine[], picks: Readonly<Record<string, string>>): string {
  return `${pricing} with ${activeSwaps(lines, picks).map((l) => `${l.column}: ${picks[l.dataset]}`).join(", ")}`;
}

/**
 * The run of the pricing with the picked versions in place of its own (each input's rows resolved through the versions
 * list), labelled by `swapLabel`; null when nothing differs from the pricing. A version that cannot be resolved throws.
 */
export function swapMix(raw: ModelState, pricing: string, lines: readonly SwapLine[], picks: Readonly<Record<string, string>>): RunMix | null {
  const active = activeSwaps(lines, picks);
  if (!active.length) return null;
  const tables: NonNullable<RunMix["tables"]> = {};
  for (const l of active) {
    const t = raw.datasets[l.dataset];
    if (!t) throw new Error(`The model has no ${l.column} input`);
    const v = picks[l.dataset]!;
    const rows = raw.datasets.versions ? resolveVersion(t, raw.datasets.versions, v).rows : t.rows.filter((r) => String(r[VERSION_COLUMN]) === v);
    tables[l.dataset] = { version: v, rows };
  }
  return { base: pricing, label: swapLabel(pricing, lines, picks), tables };
}

/** The model's results with the swapped run's rows added to every versioned result (the run carries its own name). */
export function mergeSwapped(results: Readonly<Record<string, Table>>, swapped: Readonly<Record<string, Table>>): Record<string, Table> {
  const out: Record<string, Table> = {};
  for (const [node, t] of Object.entries(results)) {
    const extra = t.columns.some((c) => c.name === VERSION_COLUMN) ? swapped[node]?.rows ?? [] : [];
    out[node] = extra.length ? { ...t, rows: [...t.rows, ...extra] } : t;
  }
  return out;
}
