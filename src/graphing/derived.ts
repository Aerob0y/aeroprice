/**
 * Derived facts on a table, for charts (GRA-DERIVED-001, 002). Each one becomes a decimal fact column whose value on a
 * row is numerator x scale / denominator, with ratio aggregation, so any grouping totals it pooled: the sum of the
 * numerators over the sum of the denominators (GRA-017), never the sum of the rates. Rows with a blank or zero
 * denominator have no value and are left out of the rate. The engine never sees derived facts.
 */
import Decimal from "decimal.js";
import type { DerivedFact } from "../contracts/marking.js";
import type { Column, Table } from "../contracts/table.js";

/** The derived facts that can be drawn on this table: both parts are fact columns and the name is free. */
export function usableDerived(table: Table, derived: readonly DerivedFact[] | undefined): DerivedFact[] {
  const facts = new Set(table.columns.filter((c) => c.role === "fact").map((c) => c.name));
  const taken = new Set(table.columns.map((c) => c.name));
  const out: DerivedFact[] = [];
  for (const d of derived ?? []) {
    if (taken.has(d.name) || !facts.has(d.numerator) || !facts.has(d.denominator)) continue;
    taken.add(d.name);
    out.push(d);
  }
  return out;
}

/** The table with its derived facts added as ratio facts; the same table when there are none. */
export function withDerivedFacts(table: Table, derived: readonly DerivedFact[] | undefined): Table {
  const use = usableDerived(table, derived);
  if (!use.length) return table;
  const columns: Column[] = [
    ...table.columns,
    ...use.map((d): Column => ({
      name: d.name,
      role: "fact",
      type: "decimal",
      ...(d.unit ? { unit: d.unit } : {}),
      aggregation: { kind: "ratio", numerator: d.numerator, denominator: d.denominator, scale: d.scale },
    })),
  ];
  const rows = table.rows.map((row) => {
    const out = { ...row };
    for (const d of use) {
      const n = row[d.numerator], den = row[d.denominator];
      out[d.name] = n === null || n === undefined || den === null || den === undefined || new Decimal(String(den)).isZero()
        ? null
        : new Decimal(String(n)).times(d.scale).div(String(den)).toString();
    }
    return out;
  });
  return { ...table, columns, rows };
}
