/**
 * The consultation log export (STO-QLOG-003): every question on a chart, one row each, oldest first, as CSV or an
 * xlsx workbook made in the browser. Columns: Chart, Version, Question, Asked by, Asked on, Answer, Answered by,
 * Answered on. A question not yet answered has blank answer columns.
 */
import type { Question } from "../contracts/questions.js";

export const LOG_COLUMNS = ["Chart", "Version", "Question", "Asked by", "Asked on", "Answer", "Answered by", "Answered on"] as const;

/** The log's rows, oldest question first (ties keep the order they were asked in). */
export function questionLogRows(questions: readonly Question[]): string[][] {
  return questions
    .map((q, i) => ({ q, i }))
    .sort((a, b) => (a.q.askedOn < b.q.askedOn ? -1 : a.q.askedOn > b.q.askedOn ? 1 : a.i - b.i))
    .map(({ q }) => [q.chartTitle, q.version ?? "", q.question, q.askedBy, q.askedOn, q.answer ?? "", q.answeredBy ?? "", q.answeredOn ?? ""]);
}

const cell = (v: string) => (/[",\r\n]/.test(v) || /^[=+\-@]/.test(v) ? `"${(/^[=+\-@]/.test(v) ? "'" : "") + v.replace(/"/g, '""')}"` : v);

/** The log as CSV text, header first. Cells that a spreadsheet would read as a formula are quoted with a leading '. */
export function questionLogCsv(questions: readonly Question[]): string {
  return [LOG_COLUMNS as readonly string[], ...questionLogRows(questions)].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

/** The log as an xlsx workbook (one sheet, "Question log"), every cell text. */
export async function questionLogXlsx(questions: readonly Question[]): Promise<Uint8Array> {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Question log");
  ws.addRow([...LOG_COLUMNS]).font = { bold: true };
  for (const r of questionLogRows(questions)) ws.addRow(r);
  ws.columns.forEach((c, i) => (c.width = [28, 16, 60, 18, 12, 60, 18, 12][i] ?? 16));
  return new Uint8Array(await wb.xlsx.writeBuffer());
}
