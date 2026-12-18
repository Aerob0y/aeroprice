/**
 * A chart's data as Excel (GRA-XLSX-005 to 007): the numbers a chart draws on one sheet, laid out in fixed cells so a
 * PowerPoint chart can be linked to them, and the Key charts pack as one workbook with a sheet per chart in pack order.
 * `chartSheet` and `chartWorkbookPlan` lay it out without exceljs, so they can be tested; `writeChartWorkbook` writes it.
 */
import type { ChartData } from "../contracts/chart.js";
import { sheetName } from "./excel.js";
import type { PackTable } from "./pack.js";

/** Fixed places on every chart sheet: title A1, subtitle A2, source A3, the table's header on row 5, data from row 6. */
export const CHART_SHEET_ROWS = { title: 1, subtitle: 2, source: 3, header: 5, firstData: 6 } as const;

export interface ChartSheet {
  title: string;
  subtitle: string;
  source: string;
  /** The categories' column, then one column per series, each with the chart's unit in brackets. */
  header: string[];
  /** One row per category: its name, then each series' value as a number (empty where the chart has a gap). */
  rows: (string | number | null)[][];
}

/** What the categories are, for the first column's header. */
export function categoryHeader(data: ChartData): string {
  if (data.categories.length && data.categories.every((c) => /^FY\d{4}$/.test(c))) return "Financial year";
  if (data.categories.length && data.categories.every((c) => /^PSE|^Period|\(FY\d{4}/.test(c))) return "Pricing period";
  return "Category";
}

/**
 * GRA-XLSX-005: the sheet for one chart: its title, subtitle (unit, versions, filters) and source line above the
 * table; the categories as rows and the series as columns, headed by the series' names with the unit in brackets, and
 * every value as an Excel number.
 */
export function chartSheet(data: ChartData, opts: { title: string; subtitle: string; source: string }): ChartSheet {
  const unit = data.unit ? ` (${data.unit})` : "";
  return {
    title: opts.title,
    subtitle: opts.subtitle,
    source: opts.source,
    header: [categoryHeader(data), ...data.series.map((s) => `${s.name}${unit}`)],
    rows: data.categories.map((c, i) => [
      c,
      ...data.series.map((s) => {
        const v = s.values[i];
        if (v === null || v === undefined || v === "") return null;
        const n = Number(v);
        return Number.isFinite(n) ? n : null;
      }),
    ]),
  };
}

/**
 * GRA-XLSX-008: the sheet for a table kept on Key charts, laid out as a chart's sheet: the header on row 5 and the
 * rows from row 6, a cell that is a plain number (digits, commas, decimals, a leading minus) as an Excel number and
 * anything else, such as "$12.50" or "4.1%", as the text shown.
 */
export function tableSheet(table: PackTable, opts: { title: string; subtitle: string; source: string }): ChartSheet {
  const plain = /^-?\d[\d,]*(\.\d+)?$/;
  return {
    title: opts.title,
    subtitle: opts.subtitle,
    source: opts.source,
    header: [...table.header],
    rows: table.rows.map((r) => r.map((c) => (c === "" ? null : plain.test(c) ? Number(c.replace(/,/g, "")) : c))),
  };
}

export interface ChartWorkbookPlan {
  /** For a pack: the contents sheet's lines and one entry per chart sheet; null for a single chart. */
  contents: { lines: [string, string][]; sheets: { sheet: string; title: string }[] } | null;
  sheets: { name: string; sheet: ChartSheet }[];
}

/**
 * GRA-XLSX-006: one chart gives a workbook of one sheet named after it. A pack (`pack` given) gives a Contents sheet
 * (the pack's name and when it was exported, then a link per chart) and a sheet per chart in the order given, named
 * "1 <title>", "2 <title>" and so on, so a template's links keep pointing at the same sheet.
 */
export function chartWorkbookPlan(sheets: readonly ChartSheet[], pack: { name: string; exportedAt: string } | null = null): ChartWorkbookPlan {
  const taken = new Set<string>(["contents"]);
  const named = sheets.map((sheet, i) => ({ name: sheetName(pack ? `${i + 1} ${sheet.title}` : sheet.title, taken), sheet }));
  if (!pack) return { contents: null, sheets: named };
  return {
    contents: { lines: [["Pack", pack.name], ["Exported", pack.exportedAt], ["Charts", String(sheets.length)]], sheets: named.map((s) => ({ sheet: s.name, title: s.sheet.title })) },
    sheets: named,
  };
}

/** The xlsx bytes of a plan, with exceljs (loaded only when an export is made). */
export async function writeChartWorkbook(plan: ChartWorkbookPlan): Promise<Uint8Array> {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  wb.creator = "aeroprice";
  if (plan.contents) {
    const contents = wb.addWorksheet("Contents");
    contents.addRow(["Key charts data"]).font = { bold: true, size: 14 };
    for (const line of plan.contents.lines) contents.addRow(line).getCell(1).font = { bold: true };
    contents.addRow([]);
    contents.addRow(["Sheet", "Chart"]).font = { bold: true };
    for (const s of plan.contents.sheets) {
      const row = contents.addRow([s.sheet, s.title]);
      row.getCell(1).value = { text: s.sheet, hyperlink: `#'${s.sheet.replace(/'/g, "''")}'!A1` };
      row.getCell(1).font = { color: { argb: "FF0E6B6B" }, underline: true };
    }
    contents.columns = [{ width: 34 }, { width: 60 }];
  }
  for (const { name, sheet } of plan.sheets) {
    const ws = wb.addWorksheet(name);
    ws.getCell(CHART_SHEET_ROWS.title, 1).value = sheet.title;
    ws.getCell(CHART_SHEET_ROWS.title, 1).font = { bold: true, size: 14 };
    ws.getCell(CHART_SHEET_ROWS.subtitle, 1).value = sheet.subtitle;
    ws.getCell(CHART_SHEET_ROWS.source, 1).value = sheet.source;
    ws.getCell(CHART_SHEET_ROWS.source, 1).font = { italic: true };
    const header = ws.getRow(CHART_SHEET_ROWS.header);
    header.values = sheet.header;
    header.font = { bold: true };
    sheet.rows.forEach((r, i) => (ws.getRow(CHART_SHEET_ROWS.firstData + i).values = r));
    ws.columns = sheet.header.map((h, i) => ({ width: i === 0 ? 18 : Math.min(40, Math.max(12, h.length + 2)) }));
  }
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

/** The file name for a chart's or a pack's data: the name given, safe for any file system, as .xlsx. */
export function chartExcelFileName(name: string): string {
  return `${name.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || "chart"}.xlsx`;
}
