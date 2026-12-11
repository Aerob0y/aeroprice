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

const text = (v: Cell | undefined) => (v === null || v === undefined ? "" : String(v));

function cellsFor(state: AppState, dataset: string, rows: readonly Record<string, Cell>[]): string[][] {
  const src = state.sources[dataset];
  if (!src) throw new Error(`No dataset called "${dataset}"`);
  const header = (src.raw[0] ?? []).map((h) => h.trim());
  return rows.map((r) => header.map((h) => text(r[h])));
}

/** Two edits: the new version's line in the versions list, and its capex rows. */
export function saveWhatIfEdits(state: AppState, model: ModelState, base: string, edits: readonly CapexEdit[], name: string, description: string): Edit[] {
  const rows = capexVersionRows(model, base, edits, name);
  return [
    { kind: "addRows", dataset: "versions", rows: cellsFor(state, "versions", [{ Version: name, Parent: base, Description: description }]) },
    { kind: "addRows", dataset: "capex", rows: cellsFor(state, "capex", rows) },
  ];
}
