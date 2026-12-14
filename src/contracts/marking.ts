/**
 * Contract: DatasetMarking.
 * What the user decides when they upload a file: which dataset it is, the role,
 * type and unit of each column, and the hierarchies built from its dimensions.
 * Saved in the model file, so re-uploading the same layout needs no re-marking.
 */
import { z } from "zod";
import { ColumnRole, ColumnType } from "./table.js";

export const ColumnMarking = z.object({
  name: z.string().min(1),
  /**
   * "version" marks the column that names each row's version (forecast). It becomes the table's `Version`
   * dimension, so the engine is unchanged. Older markings mark it as a dimension named `Version`.
   */
  role: z.union([ColumnRole, z.literal("version"), z.literal("ignore")]),
  type: ColumnType,
  unit: z.string().optional(),
});
export type ColumnMarking = z.infer<typeof ColumnMarking>;

/**
 * A hierarchy is an ordered list of dimension columns, top level first, e.g. Division > Department > Cost centre.
 * The Data tab edits them as a Parent per dimension column (`src/inputs/hierarchy.ts`) and saves them as this list.
 */
export const Hierarchy = z.object({
  name: z.string().min(1),
  levels: z.array(z.string().min(1)).min(1),
});
export type Hierarchy = z.infer<typeof Hierarchy>;

/**
 * A derived fact: a rate made from two facts, e.g. passengers per movement = Passengers / Movements. It is not a
 * column in the file and never reaches the engine; charts add it to the table and total it pooled (sum of numerators
 * over sum of denominators, times the scale), never by adding rates.
 */
export const DerivedFact = z.object({
  name: z.string().min(1),
  numerator: z.string().min(1),
  denominator: z.string().min(1),
  scale: z.number().positive(),
  unit: z.string().optional(),
});
export type DerivedFact = z.infer<typeof DerivedFact>;

export const DatasetMarking = z.object({
  dataset: z.string().min(1),
  columns: z.array(ColumnMarking).min(1),
  hierarchies: z.array(Hierarchy).default([]),
  /** Derived facts (rates), saved with the marking; omitted in older files. */
  derived: z.array(DerivedFact).optional(),
});
export type DatasetMarking = z.infer<typeof DatasetMarking>;
