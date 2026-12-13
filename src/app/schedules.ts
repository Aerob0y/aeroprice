/**
 * The Disclosure step of the Prices story (UI-SCHED-001): the Commerce Commission disclosure schedules S18 to S20
 * for the chosen version, laid out as in the template, one table per pricing period with a column per year.
 */
import type { Table } from "../contracts/table.js";

export const SCHEDULES = [
  { id: "S18", node: "comcom_s18", name: "Schedule 18: total asset base revenue requirement" },
  { id: "S19", node: "comcom_s19", name: "Schedule 19: pricing asset base revenue requirement" },
  { id: "S20", node: "comcom_s20", name: "Schedule 20: demand forecast" },
] as const;
export type ScheduleId = (typeof SCHEDULES)[number]["id"];

export interface ScheduleLine {
  section: string;
  line: string;
  item: string;
  unit: string;
  /** Display text per column, by column name. */
  cells: Record<string, string>;
}
export interface SchedulePeriod {
  period: string;
  columns: string[];
  lines: ScheduleLine[];
}

const NON_YEAR_FIRST = ["Value", "First day of pricing period"];

/** A cell as the schedule shows it: rates as percentages to two places, $000 to one place, counts whole, text as it is. */
export function scheduleCell(value: unknown, text: unknown, unit: string): string {
  if (value === null || value === undefined || value === "") return text === null || text === undefined ? "" : String(text);
  const n = Number(value);
  const f = (d: number) => n.toLocaleString("en-NZ", { minimumFractionDigits: d, maximumFractionDigits: d });
  const shown = unit === "rate" ? `${(n * 100).toLocaleString("en-NZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%` : unit === "$000" ? f(1) : f(0);
  return text ? `${shown} (${String(text)})` : shown;
}

/** The chosen version's rows of one schedule, per period, in template order, with a column per year (UI-SCHED-001). */
export function scheduleFor(table: Table | undefined, version: string): SchedulePeriod[] {
  if (!table) return [];
  const periods = new Map<string, { columns: string[]; lines: Map<string, ScheduleLine> }>();
  for (const r of table.rows) {
    if (r.Version !== version) continue;
    const period = String(r.Period);
    const p = periods.get(period) ?? { columns: [] as string[], lines: new Map<string, ScheduleLine>() };
    periods.set(period, p);
    const column = String(r.Column);
    if (!p.columns.includes(column)) p.columns.push(column);
    const key = `${String(r.Section)}|${String(r.Line)}|${String(r.Item)}`;
    const unit = String(r.Unit ?? "");
    const line = p.lines.get(key) ?? { section: String(r.Section), line: String(r.Line), item: String(r.Item), unit, cells: {} };
    line.cells[column] = scheduleCell(r.Value, r.Text, unit);
    p.lines.set(key, line);
  }
  return [...periods].map(([period, p]) => {
    const years = p.columns.filter((c) => /^FY\d{4}$/.test(c)).sort();
    const first = NON_YEAR_FIRST.filter((c) => p.columns.includes(c));
    const rest = p.columns.filter((c) => !first.includes(c) && !years.includes(c));
    return { period, columns: [...first, ...years, ...rest], lines: [...p.lines.values()] };
  });
}

/** The chosen version's rows of one schedule as CSV: one line per cell, as the engine gives them. */
export function scheduleCsv(table: Table | undefined, version: string): string {
  const cols = ["Period", "Schedule", "Section", "Line", "Item", "Column", "Date", "Value", "Text", "Unit"];
  const q = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = (table?.rows ?? []).filter((r) => r.Version === version).map((r) => cols.map((c) => q(r[c])).join(","));
  return [cols.join(","), ...rows].join("\n");
}
