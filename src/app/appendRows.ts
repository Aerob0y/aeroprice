/**
 * Add an uploaded file's rows to an input already in the model (UI-DATA-002): a file whose every column is a column
 * of an existing dataset (names compared without case or surrounding spaces), such as a few WACC rows shaped like
 * `parameters`, is offered to that dataset, so its rows reach the model instead of sitting in a dataset of their own.
 */
import type { Edit, Source } from "../state/app.js";

const norm = (s: string | undefined) => (s ?? "").trim().toLowerCase();

/** The datasets (other than `name`) whose header holds every column of `name`'s header, by name. */
export function appendTargets(sources: Readonly<Record<string, Source>>, name: string): string[] {
  const head = (sources[name]?.raw[0] ?? []).map(norm).filter(Boolean);
  if (!head.length) return [];
  return Object.keys(sources)
    .filter((n) => n !== name)
    .filter((n) => {
      const theirs = new Set((sources[n]!.raw[0] ?? []).map(norm));
      return head.every((h) => theirs.has(h));
    })
    .sort();
}

/**
 * One undo step: `from`'s rows, each cell moved to the column of the same name in `to` (a column `to` has and `from`
 * lacks left blank, a blank row skipped), added to the end of `to`, and `from` removed.
 */
export function appendEdits(sources: Readonly<Record<string, Source>>, from: string, to: string): Edit[] {
  const src = sources[from];
  const target = sources[to];
  if (!src || !target) throw new Error(`There is no dataset ${!src ? from : to}`);
  const fromHead = (src.raw[0] ?? []).map(norm);
  const toHead = (target.raw[0] ?? []).map(norm);
  const at = toHead.map((h) => fromHead.indexOf(h));
  if (fromHead.some((h) => h && !toHead.includes(h))) throw new Error(`${from} has columns that ${to} does not`);
  const rows = src.raw
    .slice(1)
    .filter((r) => r.some((c) => (c ?? "").trim() !== ""))
    .map((r) => at.map((i) => (i >= 0 ? r[i] ?? "" : "")));
  const edits: Edit[] = [];
  if (rows.length) edits.push({ kind: "addRows", dataset: to, rows });
  edits.push({ kind: "removeSource", dataset: from });
  return edits;
}
