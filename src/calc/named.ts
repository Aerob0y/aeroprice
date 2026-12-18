/**
 * What-if on a named input by value (CALC-NAMED-001): set an asset class's life, a capex project's own life or the
 * year a capex project is commissioned, on the resolved inputs of a mixed run. Pure.
 */
import type { NamedChange } from "../contracts/run.js";
import type { Cell, Table } from "../contracts/table.js";
import { projectClassName } from "./projects.js";
import { financialYearOf, lastDayOfMonth } from "./time.js";

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
/** A number as the cell it replaces holds numbers: a number cell stays a number, a text cell text. */
const like = (old: Cell, n: number): Cell => (typeof old === "string" ? String(n) : n);

/**
 * CALC-NAMED-001: apply each change in order. A class life sets Life years of every asset class of that name (in the
 * class group, when given; a class with no life is given Straight line). A project life files the project's capex
 * rows under a copy of their class named "<class> (<n> years)" with that life, as the projects file does. A
 * commissioning year sets the project's Commissioning date to the last day of that financial year, its spend kept;
 * spend after it is an error. A class or project the inputs do not have is an error.
 */
export function applyNamed(datasets: Record<string, Table>, changes: readonly NamedChange[], yearEndMonth: number): Record<string, Table> {
  const out = { ...datasets };
  for (const c of changes) {
    const classes = out.asset_classes;
    const capex = out.capex;
    if (c.kind === "classLife") {
      if (!classes) throw new Error("Named input: the model has no asset_classes dataset");
      const hit = (r: Table["rows"][number]) => text(r["Asset class"]) === c.assetClass && (c.classGroup === undefined || text(r["Class group"]) === c.classGroup);
      if (!classes.rows.some(hit)) throw new Error(`Named input: no asset class called "${c.assetClass}"${c.classGroup ? ` in ${c.classGroup}` : ""}`);
      out.asset_classes = { ...classes, rows: classes.rows.map((r) => (hit(r) ? { ...r, "Life years": like(r["Life years"] ?? null, c.years), ...(text(r.Method) === "None" || text(r.Method) === "" ? { Method: "Straight line" } : {}) } : r)) };
      continue;
    }
    if (!capex) throw new Error("Named input: the model has no capex dataset");
    const mine = (r: Table["rows"][number]) => text(r.Project) === c.project;
    if (!capex.rows.some(mine)) throw new Error(`Named input: no capex project called "${c.project}"`);
    if (c.kind === "projectLife") {
      if (!classes) throw new Error("Named input: the model has no asset_classes dataset");
      const added: Table["rows"] = [];
      const find = (group: string, cls: string) => [...classes.rows, ...added].find((r) => text(r["Class group"]) === group && text(r["Asset class"]) === cls);
      const rows = capex.rows.map((r) => {
        if (!mine(r)) return r;
        const group = text(r["Class group"]);
        const cls = text(r["Asset class"]).replace(/ \(\d+ years\)$/, "");
        const base = find(group, cls);
        if (!base) throw new Error(`Named input: ${c.project}'s asset class ${group} / ${cls} is not in asset_classes`);
        const name = projectClassName(cls, c.years);
        if (!find(group, name)) added.push({ ...base, "Asset class": name, "Life years": like(base["Life years"] ?? null, c.years), ...(text(base.Method) === "None" || text(base.Method) === "" ? { Method: "Straight line" } : {}) });
        return { ...r, "Asset class": name };
      });
      out.capex = { ...capex, rows };
      if (added.length) out.asset_classes = { ...classes, rows: [...classes.rows, ...added] };
      continue;
    }
    const end = lastDayOfMonth(c.fy, yearEndMonth);
    for (const r of capex.rows) {
      if (!mine(r) || text(r.Date) === "" || text(r.Amount) === "" || Number(r.Amount) === 0) continue;
      if (financialYearOf(text(r.Date), yearEndMonth) > c.fy) throw new Error(`Named input: ${c.project} spends in FY${financialYearOf(text(r.Date), yearEndMonth)}, after FY${c.fy}`);
    }
    out.capex = { ...capex, rows: capex.rows.map((r) => (mine(r) ? { ...r, "Commissioning date": end } : r)) };
  }
  return out;
}
