/**
 * Hierarchy checks. A hierarchy is a list of dimension columns, top first.
 * A member is identified by its full path (Terminal > Expansion stage 1 > Fitout),
 * so the same name may appear under different parents.
 * Ragged hierarchies are allowed: lower levels may be blank (Corporate > Insurance),
 * but a blank level may not have a filled level below it.
 */
import type { DatasetMarking, Hierarchy } from "../contracts/marking.js";
import type { Table } from "../contracts/table.js";
import type { Issue } from "./marking.js";

export function checkHierarchy(table: Table, h: Hierarchy): Issue[] {
  const issues: Issue[] = [];
  table.rows.forEach((row, r) => {
    const values = h.levels.map((l) => row[l]);
    if (values[0] === null || values[0] === undefined) {
      issues.push({ level: "error", row: r + 2, column: h.levels[0]!, message: `Hierarchy "${h.name}": top level is blank` });
      return;
    }
    const firstBlank = values.findIndex((v) => v === null);
    if (firstBlank >= 0 && values.slice(firstBlank).some((v) => v !== null)) {
      issues.push({
        level: "error",
        row: r + 2,
        column: h.levels[firstBlank]!,
        message: `Hierarchy "${h.name}": "${h.levels[firstBlank]}" is blank but a lower level is filled`,
      });
    }
  });
  return issues;
}

/** The path of a row in a hierarchy, ragged levels dropped, e.g. ["Corporate", "Insurance"]. */
export function memberPath(row: Table["rows"][number], h: Hierarchy): string[] {
  const path: string[] = [];
  for (const l of h.levels) {
    const v = row[l];
    if (v === null || v === undefined) break;
    path.push(String(v));
  }
  return path;
}

/**
 * Parents, as the Data tab shows hierarchies (INP-PARENT-001 to 003): each dimension column has at most one parent
 * dimension; blank means a primary dimension. Underneath, the marking keeps its `hierarchies` list.
 */
export interface Parents {
  /** Column -> its parent column. */
  parent: Record<string, string>;
  /** Columns that sit in more than one hierarchy (older files); the first hierarchy gives the parent shown. */
  conflicts: string[];
}

/** Each column's parent, from the hierarchies' levels (level n's parent is level n-1). */
export function parentsFromHierarchies(hierarchies: readonly Hierarchy[]): Parents {
  const parent: Record<string, string> = {};
  const seen = new Set<string>();
  const conflicts = new Set<string>();
  for (const h of hierarchies) {
    h.levels.forEach((l, i) => {
      const p = i > 0 ? h.levels[i - 1]! : undefined;
      if (seen.has(l)) {
        if (parent[l] !== p) conflicts.add(l);
        return;
      }
      seen.add(l);
      if (p) parent[l] = p;
    });
  }
  return { parent, conflicts: [...conflicts] };
}

/** The dimension columns that may take a parent: every dimension but the version (an older marking's `Version`). */
export function hierarchyDimensions(marking: DatasetMarking): string[] {
  return marking.columns.filter((c) => c.role === "dimension" && c.name !== "Version").map((c) => c.name);
}

/** True when `ancestor` is `column` or sits above it through the parents. */
export function isAncestor(parent: Readonly<Record<string, string>>, ancestor: string, column: string): boolean {
  for (let c: string | undefined = column, n = 0; c !== undefined && n < 1000; c = parent[c], n++) if (c === ancestor) return true;
  return false;
}

/** The dimensions a column may take as its parent: any other dimension that is not below it, so there is no loop. */
export function parentChoices(dimensions: readonly string[], parent: Readonly<Record<string, string>>, column: string): string[] {
  return dimensions.filter((d) => !isAncestor(parent, column, d));
}

/**
 * The hierarchies list from parents: one hierarchy per path from a primary dimension (no parent) down to a dimension
 * with no children, in column order. A path keeps the name of an earlier hierarchy with the same levels, else it is
 * named after its top column (and its lowest column, when the top has more than one path). An earlier hierarchy
 * that shares its top two or more levels with a path (e.g. one level added or removed) also passes on its name.
 */
export function hierarchiesFromParents(dimensions: readonly string[], parent: Readonly<Record<string, string>>, previous: readonly Hierarchy[] = []): Hierarchy[] {
  const dims = new Set(dimensions);
  const parentOf = (d: string) => (parent[d] !== undefined && dims.has(parent[d]!) && parent[d] !== d ? parent[d] : undefined);
  const children = (d: string) => dimensions.filter((c) => parentOf(c) === d);
  const out: Hierarchy[] = [];
  const used = new Set<string>();
  for (const root of dimensions.filter((d) => parentOf(d) === undefined)) {
    const paths: string[][] = [];
    const walk = (path: string[]) => {
      const kids = children(path[path.length - 1]!).filter((k) => !path.includes(k));
      if (!kids.length) {
        if (path.length > 1) paths.push(path);
        return;
      }
      for (const k of kids) walk([...path, k]);
    };
    walk([root]);
    for (const levels of paths) {
      // Keep the name of the earlier hierarchy that shares the most levels from the top (all of them first).
      const shared = (h: Hierarchy) => { let n = 0; while (n < h.levels.length && h.levels[n] === levels[n]) n++; return n === h.levels.length && n === levels.length ? Infinity : n; };
      const same = previous.filter((h) => !used.has(h.name) && shared(h) >= 2).sort((a, b) => shared(b) - shared(a))[0];
      let name = same?.name ?? (paths.length > 1 ? `${root} › ${levels[levels.length - 1]}` : root);
      for (let i = 2; used.has(name); i++) name = `${same?.name ?? root} ${i}`;
      used.add(name);
      out.push({ name, levels });
    }
  }
  return out;
}

/**
 * Set one column's parent (null for a primary dimension) and rebuild the hierarchies. A parent that would make a loop
 * is refused and the marking comes back unchanged.
 */
export function setParent(marking: DatasetMarking, column: string, parentColumn: string | null): DatasetMarking {
  const dims = hierarchyDimensions(marking);
  const { parent } = parentsFromHierarchies(marking.hierarchies);
  if (parentColumn !== null && (!dims.includes(parentColumn) || isAncestor(parent, column, parentColumn))) return marking;
  const next = { ...parent };
  if (parentColumn === null) delete next[column];
  else next[column] = parentColumn;
  return { ...marking, hierarchies: hierarchiesFromParents(dims, next, marking.hierarchies) };
}

/** After a role change: rebuild the hierarchies when a column in one is no longer a dimension. */
export function dropNonDimensions(marking: DatasetMarking): DatasetMarking {
  const dims = hierarchyDimensions(marking);
  if (marking.hierarchies.every((h) => h.levels.every((l) => dims.includes(l)))) return marking;
  const { parent } = parentsFromHierarchies(marking.hierarchies);
  for (const c of Object.keys(parent)) if (!dims.includes(c) || !dims.includes(parent[c]!)) delete parent[c];
  return { ...marking, hierarchies: hierarchiesFromParents(dims, parent, marking.hierarchies) };
}
