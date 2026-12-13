/**
 * Excel export of every result (GRA-XLSX-001 to 004): one workbook with a contents sheet and a sheet per result table,
 * for the versions chosen. A data export, not an Excel translation of the model. `workbookPlan` lays the workbook out
 * without exceljs, so it can be tested on its own; `writeWorkbook` turns the plan into xlsx bytes.
 */
import type { Cell, Table } from "../contracts/table.js";

/** Excel allows 1,048,576 rows on a sheet; a larger table runs on over more sheets, each with its header. */
export const ROWS_PER_SHEET = 1_000_000;
const BAD_SHEET_CHARS = /[\\/?*[\]:]/g;

export interface ExcelOptions {
  /** The model's name, shown on the contents sheet and used in the file name. */
  model: string;
  engineVersion: string;
  /** Versions to keep; rows of a table with a Version column for other versions are left out. Empty keeps all. */
  versions: string[];
  /** Decimals as text exactly as calculated, rather than as Excel numbers (about 15 significant digits). */
  exactText: boolean;
  /** When the export was made, written on the contents sheet (the caller's clock, never the engine's). */
  exportedAt: string;
  /** The name a reader sees for a result. */
  title: (node: string) => string;
}

export interface PlannedSheet {
  name: string;
  node: string;
  title: string;
  header: string[];
  rows: (string | number | null)[][];
  /** Part n of m when a table runs over more than one sheet. */
  part?: { n: number; of: number };
}

export interface WorkbookPlan {
  contents: { lines: [string, string][]; sheets: { sheet: string; title: string; rows: number; columns: number; note: string }[] };
  sheets: PlannedSheet[];
}

/** A sheet name Excel accepts: no \ / ? * [ ] :, at most 31 characters, not "History", unique within the workbook. */
export function sheetName(title: string, taken: Set<string>): string {
  let base = title.replace(BAD_SHEET_CHARS, " ").replace(/\s+/g, " ").trim().replace(/^'+|'+$/g, "") || "Sheet";
  if (base.toLowerCase() === "history" || base.toLowerCase() === "contents") base = `${base} table`;
  base = base.slice(0, 31).trim();
  let name = base;
  for (let i = 2; taken.has(name.toLowerCase()); i++) {
    const tail = ` (${i})`;
    name = base.slice(0, 31 - tail.length).trim() + tail;
  }
  taken.add(name.toLowerCase());
  return name;
}

/** A cell as written: decimals as numbers (or exact text), integers as numbers, everything else as text. */
export function excelValue(v: Cell, type: Table["columns"][number]["type"], exactText: boolean): string | number | null {
  if (v === null || v === "") return null;
  if (typeof v === "number") return v;
  if (type === "integer" || (type === "decimal" && !exactText)) {
    const n = Number(v);
    return Number.isFinite(n) ? n : v;
  }
  return v;
}

/** Lay out the workbook: contents first, then each result in the order given, input datasets last. */
export function workbookPlan(results: Record<string, Table>, opts: ExcelOptions): WorkbookPlan {
  const taken = new Set<string>(["contents"]);
  const keep = new Set(opts.versions);
  const nodes = Object.keys(results).sort((a, b) => Number(a.startsWith("input:")) - Number(b.startsWith("input:")));
  const sheets: PlannedSheet[] = [];
  const listed: WorkbookPlan["contents"]["sheets"] = [];
  for (const node of nodes) {
    const table = results[node]!;
    const byVersion = keep.size > 0 && table.columns.some((c) => c.name === "Version");
    const rows = byVersion ? table.rows.filter((r) => keep.has(String(r.Version))) : table.rows;
    const header = table.columns.map((c) => (c.unit ? `${c.name} (${c.unit})` : c.name));
    const body = rows.map((r) => table.columns.map((c) => excelValue(r[c.name] ?? null, c.type, opts.exactText)));
    const title = opts.title(node);
    const parts = Math.max(1, Math.ceil(body.length / ROWS_PER_SHEET));
    for (let p = 0; p < parts; p++) {
      const name = sheetName(parts > 1 ? `${title} ${p + 1}` : title, taken);
      sheets.push({ name, node, title, header, rows: body.slice(p * ROWS_PER_SHEET, (p + 1) * ROWS_PER_SHEET), ...(parts > 1 ? { part: { n: p + 1, of: parts } } : {}) });
      listed.push({
        sheet: name,
        title: parts > 1 ? `${title} (part ${p + 1} of ${parts})` : title,
        rows: Math.min(ROWS_PER_SHEET, body.length - p * ROWS_PER_SHEET),
        columns: header.length,
        note: byVersion ? "Chosen versions" : table.columns.some((c) => c.name === "Version") ? "All versions" : "Not by version",
      });
    }
  }
  const lines: [string, string][] = [
    ["Model", opts.model],
    ["Engine", opts.engineVersion],
    ["Versions", opts.versions.length ? opts.versions.join(", ") : "All"],
    ["Exported", opts.exportedAt],
    ["Numbers", opts.exactText ? "Decimals as text, exactly as calculated" : "Decimals as Excel numbers (about 15 significant digits); export with exact text for every digit"],
  ];
  return { contents: { lines, sheets: listed }, sheets };
}

/** Write the plan as xlsx bytes with exceljs (loaded only when an export is made). */
export async function writeWorkbook(plan: WorkbookPlan): Promise<Uint8Array> {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  wb.creator = "aeroprice";
  const contents = wb.addWorksheet("Contents");
  contents.addRow(["aeroprice results"]).font = { bold: true, size: 14 };
  for (const line of plan.contents.lines) contents.addRow(line).getCell(1).font = { bold: true };
  contents.addRow([]);
  contents.addRow(["Sheet", "Result", "Rows", "Columns", "Rows kept"]).font = { bold: true };
  for (const s of plan.contents.sheets) {
    const row = contents.addRow([s.sheet, s.title, s.rows, s.columns, s.note]);
    row.getCell(1).value = { text: s.sheet, hyperlink: `#'${s.sheet.replace(/'/g, "''")}'!A1` };
    row.getCell(1).font = { color: { argb: "FF0E6B6B" }, underline: true };
  }
  contents.columns = [{ width: 34 }, { width: 44 }, { width: 10 }, { width: 10 }, { width: 16 }];
  for (const s of plan.sheets) {
    const ws = wb.addWorksheet(s.name, { views: [{ state: "frozen", ySplit: 1 }] });
    ws.addRow(s.header).font = { bold: true };
    ws.addRows(s.rows);
    ws.columns = s.header.map((h) => ({ width: Math.min(40, Math.max(10, h.length + 2)) }));
    if (s.rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: s.header.length } };
  }
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

/** The file name: the model's name and "results", safe for any file system. */
export function excelFileName(model: string): string {
  return `${model.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || "aeroprice"} results.xlsx`;
}
