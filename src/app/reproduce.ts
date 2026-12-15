/**
 * Reproduce check for a set pricing (CALC-SET-001, UI-SET-REPRO-001). A set pricing stays a recipe: it points at its
 * input versions and is not frozen. When it is set, its prices and a fingerprint of each input it is priced on (and of
 * its settings) are recorded in the save file. The check prices it again and compares: the same prices to half a cent
 * is "reproduces"; otherwise it lists the prices that moved and the inputs edited since it was set.
 */
import type { ModelState } from "../contracts/state.js";
import type { Table } from "../contracts/table.js";
import { hashValue } from "../engine/sha256.js";
import type { SetRecord } from "../state/app.js";

/** Prices within half a cent of the recorded ones reproduce them. */
export const REPRODUCE_TOLERANCE = 0.005;

const VERSION = "Version";
const has = (v: unknown) => v !== null && v !== undefined && String(v).trim() !== "";

/** The fingerprint of each input the pricing is priced on (its rows, after its pricings and inheritance), and of its settings. */
export function fingerprints(model: ModelState, pricing: string): { inputs: Record<string, string>; settings: string } {
  const inputs: Record<string, string> = {};
  for (const name of Object.keys(model.datasets).sort()) {
    const t = model.datasets[name]!;
    if (name === "versions" || !t.columns.some((c) => c.name === VERSION)) continue;
    const rows = t.rows.filter((r) => r[VERSION] === pricing);
    inputs[name] = hashValue({ columns: t.columns.map((c) => c.name), rows });
  }
  return { inputs, settings: hashValue({ settings: model.settings, own: model.scenarios?.[pricing] ?? null }) };
}

/** The record made when a pricing is set: its prices by year and charge, and its fingerprints. */
export function recordSet(model: ModelState, prices: Table | undefined, pricing: string, on: string): SetRecord {
  const rows = (prices?.rows ?? [])
    .filter((r) => r[VERSION] === pricing && has(r.Price))
    .map((r) => ({ fy: String(r.FY), charge: String(r.Charge), price: String(r.Price) }));
  return { pricing, on, prices: rows, ...fingerprints(model, pricing) };
}

export interface PriceMove {
  fy: string;
  charge: string;
  recorded: number;
  now: number | null;
}

export interface ReproduceResult {
  pricing: string;
  on: string;
  reproduces: boolean;
  /** Prices that moved by more than half a cent (or are no longer priced), largest move first. */
  moved: PriceMove[];
  /** Inputs edited since the pricing was set (dataset names), and whether its settings changed. */
  edited: string[];
  settingsChanged: boolean;
}

/** Price the set pricing again (the current results) and compare with its record. */
export function reproduceCheck(record: SetRecord, model: ModelState, prices: Table | undefined): ReproduceResult {
  const now = new Map((prices?.rows ?? []).filter((r) => r[VERSION] === record.pricing && has(r.Price)).map((r) => [`${r.FY}|${r.Charge}`, Number(String(r.Price))]));
  const moved: PriceMove[] = [];
  for (const p of record.prices) {
    const recorded = Number(p.price);
    const current = now.get(`${p.fy}|${p.charge}`) ?? null;
    if (current === null || Math.abs(current - recorded) > REPRODUCE_TOLERANCE) moved.push({ fy: p.fy, charge: p.charge, recorded, now: current });
  }
  const gap = (m: PriceMove) => (m.now === null ? Infinity : Math.abs(m.now - m.recorded));
  moved.sort((a, b) => gap(b) - gap(a) || a.fy.localeCompare(b.fy) || a.charge.localeCompare(b.charge));
  const current = fingerprints(model, record.pricing);
  const names = [...new Set([...Object.keys(record.inputs), ...Object.keys(current.inputs)])].sort();
  const edited = names.filter((n) => record.inputs[n] !== current.inputs[n]);
  return { pricing: record.pricing, on: record.on, reproduces: moved.length === 0, moved, edited, settingsChanged: record.settings !== current.settings };
}
