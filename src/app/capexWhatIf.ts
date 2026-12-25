/**
 * Capex what-if (issue #52, UI-CAPEX-WHATIF-002): the edits that keep a what-if as a new version, a child of the
 * version it came from. The rows come from the Calculation module's `capexVersionRows` and are written back into the
 * versions and capex sources as raw cells, under each source's own header row.
 */
import { capexVersionRows } from "../calc/capexEdits.js";
import type { CapexEdit } from "../contracts/run.js";
import type { ModelState } from "../contracts/state.js";
import type { Cell } from "../contracts/table.js";
import type { AppState, Edit } from "../state/app.js";
import { CHART_NAME_COLUMN, datasetOfColumn, inputVersionOf, PRICINGS, type Pricing } from "../calc/pricings.js";
import { freshName } from "./pricings.js";

const text = (v: Cell | undefined) => (v === null || v === undefined ? "" : String(v));

function cellsFor(state: AppState, dataset: string, rows: readonly Record<string, Cell>[]): string[][] {
  const src = state.sources[dataset];
  if (!src) throw new Error(`No dataset called "${dataset}"`);
  const header = (src.raw[0] ?? []).map((h) => h.trim());
  return rows.map((r) => header.map((h) => text(r[h])));
}

/**
 * Two edits: the new version's line in the versions list, and its capex rows. With pricings (CALC-PRICING-002),
 * `base` is a pricing and `model` the model before pricing: the new capex version is a child of the capex version
 * the pricing uses, and a third edit adds a pricing of the same name, an option copied from `base` with the new capex
 * version and compared with it (UI-CAPEX-WHATIF-002).
 */
export function saveWhatIfEdits(state: AppState, model: ModelState, base: string, edits: readonly CapexEdit[], name: string, description: string, pricings?: readonly Pricing[] | null): Edit[] {
  const pricing = pricings?.find((p) => p.name === base);
  const from = pricing ? inputVersionOf(pricing, "capex") : null;
  if (pricing && from === null) throw new Error(`${base} names no capex version`);
  const parent = from ?? base;
  const rows = capexVersionRows(model, parent, edits, name);
  const out: Edit[] = [
    { kind: "addRows", dataset: "versions", rows: cellsFor(state, "versions", [{ Version: name, Parent: parent, Description: description }]) },
    { kind: "addRows", dataset: "capex", rows: cellsFor(state, "capex", rows) },
  ];
  if (pricing) {
    const src = state.sources[PRICINGS]!;
    const header = (src.raw[0] ?? []).map((h) => h.trim());
    if (freshName(state, name) !== name) throw new Error(`There is already a pricing called "${name}"`);
    const row = src.raw.find((r, i) => i > 0 && (r[header.indexOf("Pricing")] ?? "").trim() === base)!;
    const capexCol = header.findIndex((h) => datasetOfColumn(h) === "capex");
    const cells = header.map((h, i) => (h === "Pricing" ? name : h === "Status" ? "Option" : h === "Set on" || h === "Show" || h === CHART_NAME_COLUMN ? "" : h === "Compare with" ? base : h === "Description" ? description : i === capexCol ? name : (row[i] ?? "")));
    // Without a Capex column the new version becomes the pricing's Other inputs, which inherit everything else from its parent.
    if (capexCol < 0) cells[header.indexOf("Other inputs")] = name;
    out.push({ kind: "addRow", dataset: PRICINGS, cells });
  }
  return out;
}
