/** A table on the page read as text for the pack (UI-COPY-001), and a chart's picture put on the clipboard (UI-COPY-002). */

/** A table's cells as shown on the page. */
export interface TableGrid {
  /** The table's caption, or "" when it has none. */
  caption: string;
  /** The header rows, top first. */
  head: string[][];
  /** The body rows. */
  body: string[][];
}

/** A cell's text as shown: what is typed or picked in its box when it holds one, else its text. */
function cellText(cell: Element): string {
  const input = cell.querySelector<HTMLInputElement | HTMLSelectElement>("input:not([type=checkbox]):not([type=radio]), select");
  if (input) return input instanceof HTMLSelectElement ? (input.selectedOptions[0]?.textContent ?? "") : input.value;
  return cell.textContent ?? "";
}

/** A table on the page as text: its caption, its header rows and its body rows, a cell spanning columns padded out. */
export function readGrid(el: HTMLTableElement): TableGrid {
  const cells = (tr: HTMLTableRowElement) => [...tr.cells].flatMap((c) => [cellText(c), ...Array.from({ length: Math.max(0, c.colSpan - 1) }, () => "")]);
  const rows = [...el.rows].filter((r) => r.cells.length);
  const inHead = (r: HTMLTableRowElement) => r.parentElement === el.tHead;
  const head = rows.filter(inHead);
  const body = rows.filter((r) => !inHead(r));
  // A table with no header takes its first row as one.
  return head.length ? { caption: el.caption?.textContent ?? "", head: head.map(cells), body: body.map(cells) } : { caption: el.caption?.textContent ?? "", head: body.slice(0, 1).map(cells), body: body.slice(1).map(cells) };
}

/** Put a picture on the clipboard as a PNG (UI-COPY-002). */
export async function copyImage(pngDataUrl: string): Promise<void> {
  if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) throw new Error("This browser cannot copy a picture: use Download image instead.");
  // Decoded here, not fetched: the page's content rules allow no connection, even to a data address.
  const bytes = Uint8Array.from(atob(pngDataUrl.slice(pngDataUrl.indexOf(",") + 1)), (c) => c.charCodeAt(0));
  await navigator.clipboard.write([new ClipboardItem({ "image/png": new Blob([bytes], { type: "image/png" }) })]);
}
