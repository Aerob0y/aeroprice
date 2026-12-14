/**
 * Charts generated from column roles (GRA-GEN-001 to 004): each fact by each primary dimension, plus each fact by
 * version. A primary dimension is a dimension that is not the version, not the year and not below another dimension
 * in a hierarchy; one that tops a hierarchy drills into its sub-dimensions inside the chart. A new fact or dimension
 * in a file therefore gets its charts with no code change.
 */
import type { ChartSpec } from "../contracts/chart.js";
import type { Table } from "../contracts/table.js";
import { measureIsRate } from "./units.js";

const VERSION = "Version";
const YEAR = "FY";
/** A dimension with more members than this (an asset register's Asset ID) is too fine to split a chart by. */
export const MAX_SPLIT = 40;
/** Facts that describe a row rather than add up (lives in years, an index, a factor) are not charted. */
const NOT_ADDED = /^(years?|index|factor)$/i;

/** One generated chart: which fact, split by which dimension ("Version" for the fact by version). */
export interface GeneratedChart {
  /** Stable within the table: "<fact>|<dimension>", e.g. "Passengers|Market". */
  key: string;
  fact: string;
  dimension: string;
  /** "Passengers by Market". */
  name: string;
  /** The dimension and the sub-dimensions it drills into, top first. */
  levels: string[];
  spec: ChartSpec;
}

/** The key a generated chart has, from its fact and dimension names. */
export function generatedKey(fact: string, dimension: string): string {
  return `${fact}|${dimension}`;
}

/** The facts a table generates charts for, in column order: additive facts and rates, not lives, indices or factors. */
export function chartFacts(table: Table): string[] {
  return table.columns
    .filter((c) => c.role === "fact" && c.aggregation?.kind !== "none" && !(c.unit && NOT_ADDED.test(c.unit.trim())))
    .map((c) => c.name);
}

/** The table's primary dimensions, in column order (GRA-GEN-001). */
export function primaryDimensions(table: Table): string[] {
  const below = new Set((table.hierarchies ?? []).flatMap((h) => h.levels.slice(1)));
  const members = (col: string) => new Set(table.rows.map((r) => r[col])).size;
  return table.columns
    .filter((c) => c.role === "dimension" && c.name !== VERSION && c.name !== YEAR && !below.has(c.name) && members(c.name) <= MAX_SPLIT)
    .map((c) => c.name);
}

/**
 * The generated charts for one table (GRA-GEN-001 to 003), grouped by fact in column order: the fact by each primary
 * dimension, then by version when the table has more than one. Years run along the x axis where there are years;
 * otherwise the dimension does, one bar per member. A dimension that tops a hierarchy starts at its top level and
 * drills down. Rates and shares start as lines (GRA-017); other facts as stacked bars.
 */
export function generatedCharts(table: Table, node: string): GeneratedChart[] {
  const hasYears = table.columns.some((c) => c.name === YEAR);
  const versions = table.columns.some((c) => c.name === VERSION) ? new Set(table.rows.map((r) => r[VERSION])).size : 0;
  const dims = primaryDimensions(table);
  const out: GeneratedChart[] = [];
  for (const fact of chartFacts(table)) {
    const col = table.columns.find((c) => c.name === fact)!;
    const rate = col.aggregation?.kind === "ratio" || measureIsRate(table, fact);
    const make = (dimension: string): GeneratedChart => {
      const key = generatedKey(fact, dimension);
      const name = `${fact} by ${dimension}`;
      const h = (table.hierarchies ?? []).find((x) => x.levels[0] === dimension && x.levels.length > 1);
      const byVersion = dimension === VERSION;
      const spec: ChartSpec = hasYears
        ? {
            id: `${node}:lab:${key}`, title: name, node, measure: fact, x: YEAR, series: dimension,
            filters: {}, drill: h && !byVersion ? { hierarchy: h.name, path: [] } : null,
            type: byVersion || rate ? "line" : "stacked",
          }
        : { id: `${node}:lab:${key}`, title: name, node, measure: fact, x: dimension, series: null, filters: {}, drill: null, type: "bar" };
      return { key, fact, dimension, name, spec, levels: h && !byVersion && hasYears ? [...h.levels] : [dimension] };
    };
    for (const d of dims) out.push(make(d));
    if (versions > 1 && hasYears) out.push(make(VERSION));
  }
  return out;
}
