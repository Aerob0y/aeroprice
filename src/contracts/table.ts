/**
 * Contract: Table.
 * Every dataset and every calculation result is a Table: a named, long-format
 * set of rows with declared columns. Modules exchange Tables and nothing else.
 */
import { z } from "zod";

/**
 * date: when the row applies. dimension: part of what identifies the row.
 * fact: a numeric measure with an explicit aggregation rule when summing is not valid. attribute: a descriptive value carried with
 * the row (e.g. a project's asset class or commissioning date) that is not part
 * of the row's identity.
 */
export const ColumnRole = z.enum(["date", "dimension", "attribute", "fact"]);
export type ColumnRole = z.infer<typeof ColumnRole>;

export const ColumnType = z.enum(["string", "integer", "decimal", "date"]);
export type ColumnType = z.infer<typeof ColumnType>;

export const Aggregation = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("sum") }),
  z.object({ kind: z.literal("none") }),
  z.object({ kind: z.literal("snapshot"), period: z.string().min(1) }),
  z.object({ kind: z.literal("ratio"), numerator: z.string().min(1), denominator: z.string().min(1), scale: z.number().positive() }),
]);
export type Aggregation = z.infer<typeof Aggregation>;

export const Column = z.object({
  name: z.string().min(1),
  role: ColumnRole,
  type: ColumnType,
  /** Unit of a fact column, e.g. "passengers", "NZD". */
  unit: z.string().optional(),
  /** How this fact may be grouped; omitted for legacy additive measures. */
  aggregation: Aggregation.optional(),
});
export type Column = z.infer<typeof Column>;

/** A cell holds a string, a number or null. Decimals are held as strings. */
export const Cell = z.union([z.string(), z.number(), z.null()]);
export type Cell = z.infer<typeof Cell>;

export const TableHierarchy = z.object({
  name: z.string().min(1),
  /** Dimension columns, top level first. */
  levels: z.array(z.string().min(1)).min(1),
});

export const Table = z.object({
  name: z.string().min(1),
  columns: z.array(Column).min(1),
  rows: z.array(z.record(z.string(), Cell)),
  hierarchies: z.array(TableHierarchy).optional(),
});
export type Table = z.infer<typeof Table>;

/** Validate a table against the contract and check every row has exactly the declared columns. */
export function parseTable(value: unknown): Table {
  const table = quickParse(value) ?? Table.parse(value);
  const names = table.columns.map((c) => c.name);
  if (new Set(names).size !== names.length) {
    throw new Error(`Table ${table.name}: duplicate column names`);
  }
  for (const h of table.hierarchies ?? []) {
    for (const level of h.levels) {
      const col = table.columns.find((c) => c.name === level);
      if (!col || col.role !== "dimension") {
        throw new Error(`Table ${table.name}: hierarchy ${h.name} level ${level} is not a dimension column`);
      }
    }
  }
  const nameSet = new Set(names);
  table.rows.forEach((row, i) => {
    const keys = Object.keys(row);
    // Quick check first; the lists of missing and extra columns are only worked out for a row that is wrong.
    if (keys.length === names.length && keys.every((k) => nameSet.has(k))) return;
    const missing = names.filter((n) => !(n in row));
    const extra = keys.filter((k) => !names.includes(k));
    if (missing.length || extra.length) {
      throw new Error(
        `Table ${table.name} row ${i}: missing [${missing.join(", ")}] extra [${extra.join(", ")}]`,
      );
    }
  });
  return table;
}

/**
 * `Table.parse` for the common case, without zod's cost on every cell: the table without its rows goes through zod,
 * and each row is checked here. Returns null whenever a row is not a plain object of strings, finite numbers and
 * nulls, so `Table.parse` then gives its usual result or error. Rows that pass are kept as they are (zod would copy
 * them with the same keys and values); the engine freezes them.
 */
function quickParse(value: unknown): Table | null {
  if (!value || typeof value !== "object" || !Array.isArray((value as { rows?: unknown }).rows)) return null;
  const rows = (value as { rows: unknown[] }).rows;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row || typeof row !== "object") return null;
    const proto = Object.getPrototypeOf(row);
    if (proto !== Object.prototype && proto !== null) return null;
    if (Object.getOwnPropertySymbols(row).length) return null;
    for (const k in row) {
      if (!Object.prototype.hasOwnProperty.call(row, k)) return null;
      const v = (row as Record<string, unknown>)[k];
      if (!(v === null || typeof v === "string" || (typeof v === "number" && Number.isFinite(v)))) return null;
    }
  }
  const rest = Table.parse({ ...(value as object), rows: [] });
  rest.rows = rows as Table["rows"];
  return rest;
}
