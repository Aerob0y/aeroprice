/**
 * Capex what-if (issue #52): move whole years, scale or remove projects or groups in the capex dataset.
 *
 * `editCapex` changes the capex of a mixed run (CALC-WHATIF-001), so nothing is saved; `capexVersionRows` turns the
 * same edits into the rows of a new child version (CALC-WHATIF-002) for when the user chooses to keep them. Pure.
 */
import type { CapexEdit } from "../contracts/run.js";
import type { ModelState } from "../contracts/state.js";
import type { Cell, Table } from "../contracts/table.js";
import { Decimal } from "./decimal.js";
import { resolveVersion, VERSION_COLUMN } from "./versions.js";

const DATE_COLUMNS = ["Date", "Commissioning date"];

const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** A YYYY-MM-DD date moved by whole years; 29 February becomes 28 February in a year that is not a leap year. */
export function shiftDate(date: string, years: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new Error(`Capex what-if: "${date}" is not a YYYY-MM-DD date`);
  const y = Number(m[1]) + years;
  const day = m[2] === "02" && m[3] === "29" && !leap(y) ? "28" : m[3]!;
  return `${String(y).padStart(4, "0")}-${m[2]}-${day}`;
}

const same = (v: Cell, d: Decimal): Cell => (typeof v === "number" ? Number(d.toString()) : d.toString());

/**
 * CALC-WHATIF-001: apply the edits, in order, to every capex row they name. An edit naming a column the table does not
 * have, or a group or project with no rows, or a negative scale, is an error.
 */
export function editCapex(table: Table, edits: readonly CapexEdit[]): Table {
  for (const e of edits) {
    if (!table.columns.some((c) => c.name === e.column)) throw new Error(`Capex what-if: capex has no ${e.column} column`);
    if (!table.rows.some((r) => String(r[e.column]) === e.name)) throw new Error(`Capex what-if: no ${e.column.toLowerCase()} called "${e.name}"`);
    if (e.scale !== undefined && new Decimal(e.scale).isNegative()) throw new Error(`Capex what-if: scale ${e.scale} for "${e.name}" is below zero`);
  }
  const rows: Table["rows"] = [];
  for (const r of table.rows) {
    let row: Record<string, Cell> | null = { ...r };
    for (const e of edits) {
      if (!row || String(row[e.column]) !== e.name) continue;
      if (e.remove) {
        row = null;
        break;
      }
      if (e.shiftYears) for (const c of DATE_COLUMNS) if (typeof row[c] === "string" && row[c] !== "") row[c] = shiftDate(row[c] as string, e.shiftYears);
      const amount = row.Amount;
      if (e.scale !== undefined && amount !== null && amount !== undefined && String(amount).trim() !== "") row.Amount = same(amount, new Decimal(String(amount)).times(e.scale));
    }
    if (row) rows.push(row);
  }
  return { ...table, rows };
}

/**
 * CALC-WHATIF-002: the capex rows of a new version `name`, child of `base`, that resolves to `base`'s capex with the
 * edits applied: the edited rows, plus a row with Amount zero for every key of `base` the edits moved away or removed
 * (so nothing is inherited from it). The name must be new and the model must have a versions list.
 */
export function capexVersionRows(state: ModelState, base: string, edits: readonly CapexEdit[], name: string): Table["rows"] {
  const capex = state.datasets.capex;
  const versions = state.datasets.versions;
  if (!capex) throw new Error("Capex what-if: no capex dataset");
  if (!versions) throw new Error("Capex what-if: a versions list is needed to save a version");
  if (!name.trim()) throw new Error("Capex what-if: give the new version a name");
  if (versions.rows.some((r) => String(r[VERSION_COLUMN]) === name)) throw new Error(`Capex what-if: there is already a version called "${name}"`);
  const resolved = resolveVersion(capex, versions, base);
  const edited = editCapex(resolved, edits);
  const keyCols = capex.columns.filter((c) => (c.role === "dimension" || c.role === "date") && c.name !== VERSION_COLUMN).map((c) => c.name);
  const facts = capex.columns.filter((c) => c.role === "fact").map((c) => c.name);
  const keyOf = (r: Table["rows"][number]) => JSON.stringify(keyCols.map((k) => r[k] ?? null));
  const kept = new Set(edited.rows.map(keyOf));
  const zeroed = resolved.rows
    .filter((r) => !kept.has(keyOf(r)))
    .map((r) => ({ ...r, ...Object.fromEntries(facts.map((f) => [f, typeof r[f] === "number" ? 0 : "0"])) }));
  return [...edited.rows, ...zeroed].map((r) => ({ [VERSION_COLUMN]: name, ...r }));
}
