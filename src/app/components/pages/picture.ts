/**
 * A figure's picture and files (UI-PG-028): its marks painted on a canvas with the title and unit over them and the key
 * under. The marks are painted rather than the page's SVG loaded, so the picture keeps the app's own typeface and needs
 * no connection, which the page's content rules forbid. Only the functions here touch the browser.
 */
import { shortYears } from "../../../graphing/years.js";
import { PICTURE_FONTS, STALE, subtitle, wrapName, type KeyItem, type Mark } from "../../pages/figure.js";
import { INK } from "../../theme.js";
import { saveFile } from "../DownloadImage.js";
import { copyImage } from "../TableCopy.js";

/** A picture before it is painted: the same marks as on screen, with the words round them. */
export interface Picture {
  title: string;
  sub?: string | undefined;
  unit?: string | undefined;
  w: number;
  h: number;
  marks: readonly Mark[];
  key?: { at: string | null; items: readonly KeyItem[]; fmt: (v: number) => string } | undefined;
  /** UI-PG-056: where it came from, written small at its foot: the model's name and the engine. */
  source?: string | undefined;
}
/** A picture's drawing is this size, shown at twice as many dots: 16:9 with its words. */
export const PICTURE = { w: 960, h: 440, edge: 28, scale: 2 };

const font = (size: number, weight = 400, face: string = PICTURE_FONTS.body) => `${weight} ${size}px ${face}`;

function paintMarks(c: CanvasRenderingContext2D, marks: readonly Mark[]) {
  for (const m of marks) {
    c.globalAlpha = "stale" in m && m.stale ? STALE : 1;
    c.setLineDash("dash" in m && m.dash ? m.dash.split(" ").map(Number) : []);
    if (m.k === "rect") { c.fillStyle = m.fill; c.fillRect(m.x, m.y, m.w, m.h); }
    else if (m.k === "dot") { c.fillStyle = m.fill; c.beginPath(); c.arc(m.x, m.y, m.r, 0, 7); c.fill(); }
    else if (m.k === "text") { c.fillStyle = m.fill; c.font = font(m.size, m.weight); c.textAlign = m.anchor === "middle" ? "center" : m.anchor; c.fillText(shortYears(m.text), m.x, m.y); }
    else {
      c.strokeStyle = m.stroke; c.lineWidth = m.k === "path" ? m.width : m.width ?? 1; c.lineJoin = "round"; c.lineCap = m.k === "path" && !m.dash ? "round" : "butt";
      if (m.k === "path") c.stroke(new Path2D(m.d)); else { c.beginPath(); c.moveTo(m.x1, m.y1); c.lineTo(m.x2, m.y2); c.stroke(); }
    }
  }
  c.setLineDash([]); c.globalAlpha = 1;
}

/** UI-PG-028: the picture on a canvas, at twice its size on white. */
export function paint(p: Picture): HTMLCanvasElement {
  const canvas = document.createElement("canvas"), c = canvas.getContext("2d")!, { edge, scale } = PICTURE, w = p.w + edge * 2;
  const title = wrapName(p.title, p.w, 22, 2, 600), sub = subtitle(p), top = edge + title.length * 28 + (sub ? 22 : 0) + 14;
  // The key's rows first: they decide how tall the picture is.
  const key: { k: KeyItem; x: number; row: number; value: string }[] = [], at = p.key?.at ? shortYears(p.key.at) : "";
  c.font = font(13);
  let x = at ? c.measureText(at).width + 18 : 0, row = 0;
  for (const k of p.key?.items ?? []) {
    if (!at && k.mark === "none") continue;
    const value = !at ? "" : k.value === null ? "–" : p.key!.fmt(k.value), long = (k.mark === "none" ? 0 : 26) + c.measureText(`${k.name} ${value}`).width + 24;
    if (x > 0 && x + long > p.w) { x = 0; row++; }
    key.push({ k, x, row, value });
    x += long;
  }
  const keyed = key.length ? 18 + (row + 1) * 22 : 0, h = top + p.h + keyed + (p.source ? 24 : 0) + edge - 8;
  canvas.width = w * scale; canvas.height = h * scale;
  c.scale(scale, scale);
  c.fillStyle = INK.white; c.fillRect(0, 0, w, h);
  c.translate(edge, 0);
  c.textAlign = "left";
  c.fillStyle = INK.offBlack; c.font = font(22, 600, PICTURE_FONTS.title);
  title.forEach((t, i) => c.fillText(shortYears(t), 0, edge + 20 + i * 28));
  if (sub) { c.fillStyle = INK.muted; c.font = font(14); c.fillText(shortYears(sub), 0, edge + title.length * 28 + 12); }
  c.save(); c.translate(0, top); paintMarks(c, p.marks); c.restore();
  const y = (r: number) => top + p.h + 28 + r * 22;
  c.textAlign = "left"; c.font = font(13);
  if (at) { c.fillStyle = INK.muted; c.fillText(at, 0, y(0)); }
  for (const { k, x: kx, row: r, value } of key) {
    const words = kx + (k.mark === "none" ? 0 : 26);
    if (k.mark === "box") { c.fillStyle = k.color; c.fillRect(kx + 6, y(r) - 11, 12, 12); }
    else if (k.mark !== "none") { c.strokeStyle = k.color; c.lineWidth = 3; c.setLineDash(k.mark === "dash" ? [5, 3] : []); c.beginPath(); c.moveTo(kx, y(r) - 4.5); c.lineTo(kx + 20, y(r) - 4.5); c.stroke(); c.setLineDash([]); if (k.mark === "dot") { c.fillStyle = k.color; c.beginPath(); c.arc(kx + 10, y(r) - 4.5, 4.5, 0, 7); c.fill(); } }
    c.fillStyle = INK.body; c.font = font(13); c.fillText(`${shortYears(k.name)} `, words, y(r));
    const wide = c.measureText(`${shortYears(k.name)} `).width;
    c.fillStyle = INK.offBlack; c.font = font(13, 600); c.fillText(value, words + wide, y(r));
  }
  if (p.source) { c.fillStyle = INK.muted; c.font = font(11); c.fillText(p.source, 0, top + p.h + keyed + 26); }
  return canvas;
}

/** A name a computer will take for a file. */
export const fileName = (title: string): string => shortYears(title).replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || "figure";
export const savePicture = (p: Picture): void => saveFile(`${fileName(p.title)}.png`, paint(p).toDataURL("image/png"));
export const copyPicture = (p: Picture): Promise<void> => copyImage(paint(p).toDataURL("image/png"));
export function saveCsv(title: string, csv: string): void {
  // The mark at the front tells Excel the file is UTF-8.
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv" }));
  saveFile(`${fileName(title)}.csv`, url);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
