/**
 * Actuals beside the forecast (UI-ACT-001, 002): which versions are history, the years they hold, and the rows of the
 * input versions no pricing uses, so a chart can draw them. Pure.
 */
import { inputNode, inputNodeId } from "../calc/nodes/inputs.js";
import type { ModelState } from "../contracts/state.js";
import type { Table } from "../contracts/table.js";
import { inputChoices, owners } from "./pricings.js";

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

/** UI-ACT-001: the history versions: those the versions list gives the Role "Actuals", else one called Actuals or Actual. */
export function historyVersions(raw: ModelState): string[] {
  const rows = raw.datasets.versions?.rows ?? [];
  const byRole = rows.filter((r) => text(r.Role).toLowerCase() === "actuals").map((r) => text(r.Version));
  if (byRole.length) return byRole;
  const names = new Set(rows.map((r) => text(r.Version)));
  for (const t of Object.values(raw.datasets)) for (const r of t.rows) if (r.Version !== undefined) names.add(text(r.Version));
  return [...names].filter((v) => /^actuals?$/i.test(v));
}

/** An input dataset run through its input node on the model before pricing: every input version, resolved, by FY. */
function inputTable(raw: ModelState, dataset: string): Table | null {
  const t = raw.datasets[dataset];
  if (!t || !t.columns.some((c) => c.name === "Version")) return null;
  const datasets: Record<string, Table> = { [dataset]: t };
  if (raw.datasets.versions) datasets.versions = raw.datasets.versions;
  try {
    return inputNode(dataset, true).run({ datasets, settings: raw.settings, nodes: {} });
  } catch {
    return null;
  }
}

/**
 * UI-ACT-001: for each input (traffic, opex, capex), the financial years its history versions hold rows in, in order:
 * the years a chart of it marks as actuals. None without a history version.
 */
export function actualYears(raw: ModelState, datasets: readonly string[] = ["traffic", "opex", "capex"]): Record<string, string[]> {
  const history = new Set(historyVersions(raw));
  if (!history.size) return {};
  const out: Record<string, string[]> = {};
  for (const d of datasets) {
    const t = raw.datasets[d];
    if (!t) continue;
    const own = { ...t, rows: t.rows.filter((r) => history.has(text(r.Version))) };
    if (!own.rows.length) continue;
    const table = inputTable({ ...raw, datasets: { ...raw.datasets, [d]: own } }, d);
    const years = [...new Set((table?.rows ?? []).filter((r) => history.has(text(r.Version))).map((r) => text(r.FY)))].filter(Boolean).sort();
    if (years.length) out[inputNodeId(d)] = years;
  }
  return out;
}

/**
 * UI-ACT-002: each input's rows for the real input versions (UI-VER-001) no pricing uses (Actuals, a forecast not yet
 * in a pricing), as its input node gives them, keyed by node, so "Every version" can draw them beside the pricings.
 * `priced` lists the versions the model already has rows for.
 */
export function unpricedInputRows(raw: ModelState, priced: readonly string[], datasets: readonly string[] = ["traffic", "opex", "capex"]): Record<string, Table> {
  const out: Record<string, Table> = {};
  for (const d of datasets) {
    const table = inputTable(raw, d);
    if (!table) continue;
    const used = new Set((inputChoices(raw, undefined, priced, d) ?? []).map((c) => c.label));
    const spare = new Set(owners(raw, d).filter((v) => !used.has(v)));
    const rows = table.rows.filter((r) => spare.has(text(r.Version)));
    if (rows.length) out[inputNodeId(d)] = { ...table, rows };
  }
  return out;
}
