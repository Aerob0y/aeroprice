/**
 * A table for the clipboard (GRA-COPY-001): the cells as shown, as tab-separated text and as an HTML table, so it
 * pastes as cells into Excel, as a table into PowerPoint or an email, and as plain text anywhere else. Pure, so what
 * is copied can be tested without a browser; the app reads the cells from the page and writes both to the clipboard.
 */
import { isNumberCell } from "./pack.js";

export interface TableGrid {
  /** The table's caption, or "" when it has none. */
  caption: string;
  /** The header rows, top first. */
  head: string[][];
  /** The body rows. */
  body: string[][];
}

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

/** Tab-separated text: one line per row, header rows first; tabs and line breaks inside a cell become spaces. */
export function tableText(grid: TableGrid): string {
  return [...grid.head, ...grid.body].map((r) => r.map(clean).join("\t")).join("\n");
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * An HTML table of the same cells: the caption, header cells as `th`, body cells as `td`, and a cell that reads as a
 * number set right, so a spreadsheet takes "1,234", "$12.50" and "4.1%" as numbers and a slide keeps the columns even.
 */
export function tableHtml(grid: TableGrid): string {
  const cell = (tag: "th" | "td", text: string) => {
    const t = clean(text);
    return `<${tag}${isNumberCell(t) ? ' style="text-align:right"' : ""}>${esc(t)}</${tag}>`;
  };
  const rows = (tag: "th" | "td", list: string[][]) => list.map((r) => `<tr>${r.map((c) => cell(tag, c)).join("")}</tr>`).join("");
  return `<table>${grid.caption ? `<caption>${esc(clean(grid.caption))}</caption>` : ""}${grid.head.length ? `<thead>${rows("th", grid.head)}</thead>` : ""}<tbody>${rows("td", grid.body)}</tbody></table>`;
}
