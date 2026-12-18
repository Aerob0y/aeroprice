/**
 * Copy on every table (UI-COPY-001): a small "Copy table" button that shows at the top right of whichever table the
 * pointer or the keyboard is in, and puts that table on the clipboard as cells (GRA-COPY-001). One layer serves every
 * table on the page, so a new table needs no wiring of its own.
 */
import { useEffect, useRef, useState } from "react";
import { tableHtml, tableText, type TableGrid } from "../../graphing/tableCopy.js";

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

/** Put a table on the clipboard as an HTML table and as tab-separated text; text alone where the browser allows no more. */
export async function copyTable(el: HTMLTableElement): Promise<void> {
  const grid = readGrid(el);
  const text = tableText(grid);
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([tableHtml(grid)], { type: "text/html" }), "text/plain": new Blob([text], { type: "text/plain" }) })]);
    return;
  }
  await navigator.clipboard.writeText(text);
}

/** Put a picture on the clipboard as a PNG (UI-COPY-002). */
export async function copyImage(pngDataUrl: string): Promise<void> {
  if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) throw new Error("This browser cannot copy a picture: use Download image instead.");
  // Decoded here, not fetched: the page's content rules allow no connection, even to a data address.
  const bytes = Uint8Array.from(atob(pngDataUrl.slice(pngDataUrl.indexOf(",") + 1)), (c) => c.charCodeAt(0));
  await navigator.clipboard.write([new ClipboardItem({ "image/png": new Blob([bytes], { type: "image/png" }) })]);
}

/** The floating "Copy table" button for the table under the pointer or holding the keyboard focus. */
export function TableCopyLayer() {
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const table = useRef<HTMLTableElement | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const place = () => {
      const t = table.current;
      if (!t || !t.isConnected) return setAt(null);
      // Sit across the top edge at the right of the table's frame (its scrolling box when it has one), so it covers as
      // little of the table as it can, and stay on screen when the table scrolls under a header or off the side.
      const box = t.getBoundingClientRect();
      const frame = t.closest(".table-wrap")?.getBoundingClientRect() ?? box;
      const right = Math.min(frame.right, window.innerWidth);
      const top = Math.max(box.top, frame.top, 12);
      if (box.bottom < 0 || top > window.innerHeight) return setAt(null);
      setAt({ top: top - 11, left: right - 6 });
    };
    const over = (e: Event) => {
      const target = e.target as Element | null;
      if (button.current && target && button.current.contains(target)) return;
      const t = target?.closest?.("table") as HTMLTableElement | null;
      if (t === table.current) return;
      // Leaving a table for the page keeps the button until another table is entered, so it can be reached and pressed.
      if (!t) return;
      table.current = t;
      setSaid(null);
      place();
    };
    document.addEventListener("pointerover", over);
    document.addEventListener("focusin", over);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("pointerover", over);
      document.removeEventListener("focusin", over);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, []);
  if (!at) return null;
  const copy = () => {
    const t = table.current;
    if (!t) return;
    copyTable(t).then(() => setSaid("Copied"), () => setSaid("Could not copy"));
  };
  return (
    <button ref={button} type="button" className="table-copy" style={{ top: at.top, left: at.left }} title="Copy this table, to paste into Excel, PowerPoint or an email" onClick={copy}>
      <span role="status">{said ?? "Copy table"}</span>
    </button>
  );
}
