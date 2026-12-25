/**
 * Runs of rows that repeat (ENG-031). Pricings mostly share their assets, so the asset roll-forward holds the same
 * lines again for each version, apart from the Version column. The node that writes such a table notes which runs of
 * its rows repeat an earlier run, and the nodes that add the table up work each run out once. The note is only a
 * short cut: a table without one (read back from a snapshot, say) is added up row by row to exactly the same result.
 */
import type { Table } from "../contracts/table.js";

/** Rows `start` to `end` (not included) belong to one version; runs with the same `content` hold the same rows, in the same order, apart from Version. */
export interface RowRun {
  start: number;
  end: number;
  version: string;
  content: number;
  /** The Source of every row in the run (existing or planned). */
  source: string;
}

const notes = new WeakMap<Table["rows"], readonly RowRun[]>();

/** Note the runs of a table's rows: in order, together covering every row, and each version's runs side by side. */
export function noteRuns(rows: Table["rows"], runs: readonly RowRun[]): void {
  notes.set(rows, runs);
}

/** The runs of a table, by version; null when its rows were not noted. */
export function runsByVersion(rows: Table["rows"]): { version: string; runs: RowRun[] }[] | null {
  const runs = notes.get(rows);
  if (!runs || (runs.at(-1)?.end ?? 0) !== rows.length) return null;
  const out: { version: string; runs: RowRun[] }[] = [];
  for (const r of runs) {
    const last = out.at(-1);
    if (last?.version === r.version) last.runs.push(r);
    else out.push({ version: r.version, runs: [r] });
  }
  return new Set(out.map((v) => v.version)).size === out.length ? out : null;
}
