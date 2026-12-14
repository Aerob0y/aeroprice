/**
 * Derived facts on the screen (UI-DERIVED-002): each input dataset's table, as charts see it, carries the derived
 * facts saved in its marking. Calculation results, the Excel export and share files keep the engine's tables.
 */
import type { Table } from "../contracts/table.js";
import { withDerivedFacts } from "../graphing/derived.js";
import type { AppState } from "../state/app.js";

export function withDerivedInputs(results: Readonly<Record<string, Table>>, sources: AppState["sources"]): Record<string, Table> {
  let out: Record<string, Table> | null = null;
  for (const [dataset, src] of Object.entries(sources)) {
    const id = `input:${dataset}`;
    const t = results[id];
    if (!t || !src.marking.derived?.length) continue;
    out ??= { ...results };
    out[id] = withDerivedFacts(t, src.marking.derived);
  }
  return out ?? (results as Record<string, Table>);
}
