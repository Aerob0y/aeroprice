/**
 * The Key charts pack as a PDF (GRA-PACK-003): the same slides as the PowerPoint pack, one 13.333 x 7.5 in page each
 * (960 x 540 pt), with the title, subtitle and footer as real text (Helvetica, so it needs no embedded font) and the
 * chart as a JPEG picture in the full-width chart box; a table slide's rows are real text too (GRA-PACK-005). Pure: pictures come in as JPEG bytes, the file goes out as
 * bytes; no dates are written, so the same pack gives the same file.
 */
import { exhibitBox, fitBox, PACK_SLIDE, pointsBox, tableColumnShares, tableFontSize, type PackSlide, type PackTable } from "./pack.js";

export interface PdfPicture {
  jpeg: Uint8Array;
  width: number;
  height: number;
}

const PT = 72;
const W = Math.round(PACK_SLIDE.widthIn * PT);
const H = Math.round(PACK_SLIDE.heightIn * PT);

/** Text for a PDF string in WinAnsi: brackets and backslashes escaped, characters outside Latin-1 replaced. */
export function pdfText(s: string): string {
  const map: Record<string, string> = { "‘": "'", "’": "'", "“": '"', "”": '"', "–": "-", "—": "-", "…": "..." };
  let out = "";
  for (const ch of s) {
    const c = map[ch] ?? ch;
    for (const d of c) {
      const code = d.codePointAt(0)!;
      if (d === "(" || d === ")" || d === "\\") out += `\\${d}`;
      else if (code >= 32 && code < 127) out += d;
      else if (code >= 160 && code <= 255) out += `\\${code.toString(8).padStart(3, "0")}`;
      else out += "?";
    }
  }
  return out;
}

/** Split text into lines of at most `chars` characters at spaces (Helvetica averages about half an em a character). */
export function wrapText(text: string, chars: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > chars && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

const rgb = (hex: string) => [0, 2, 4].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3)).join(" ");
const TITLE = rgb("222326");
const MUTED = rgb("64676C");
const ACCENT = rgb("0E6B6B");

function text(x: number, y: number, size: number, font: "F1" | "F2", colour: string, s: string): string {
  return `BT /${font} ${size} Tf ${colour} rg ${x.toFixed(2)} ${y.toFixed(2)} Td (${pdfText(s)}) Tj ET\n`;
}

/** Helvetica's width of a text in ems, near enough to set numbers right and cut text to its column. */
export function helveticaWidth(s: string): number {
  let w = 0;
  for (const ch of s) {
    if (/[0-9$]/.test(ch)) w += 0.556;
    else if (/[ .,:;'!|ijl]/.test(ch)) w += 0.278;
    else if (/[-()ftrI]/.test(ch)) w += 0.333;
    else if (/[%mMW]/.test(ch)) w += 0.889;
    else if (/[A-Z]/.test(ch)) w += 0.7;
    else w += 0.556;
  }
  return w;
}

/** Cut a text to fit a width in points at this size, ending in "..." when cut. */
function fitText(s: string, width: number, size: number): string {
  if (helveticaWidth(s) * size <= width) return s;
  let out = s;
  while (out.length > 1 && helveticaWidth(`${out}...`) * size > width) out = out.slice(0, -1);
  return `${out.trimEnd()}...`;
}

const TABLE_ROW_PT = 0.33 * PT;
const RULE = rgb("D9D9D6");

/** A table page's rows as real text (GRA-PACK-005): the header in bold over an accent rule, numbers set right. */
function tableContent(table: PackTable, box: { x: number; y: number; width: number }): string {
  const size = tableFontSize(table.header.length);
  const left = box.x * PT;
  const full = box.width * PT;
  const widths = tableColumnShares(table).map((sh) => sh * full);
  const pad = 4;
  let out = "";
  [table.header, ...table.rows].forEach((cells, r) => {
    const top = H - box.y * PT - r * TABLE_ROW_PT;
    const base = top - TABLE_ROW_PT / 2 - size * 0.35;
    let x = left;
    cells.forEach((c, i) => {
      const w = widths[i]!;
      const t = fitText(c, w - 2 * pad, size);
      const at = table.numeric[i] ? x + w - pad - helveticaWidth(t) * size : x + pad;
      if (t) out += text(at, base, size, r === 0 ? "F2" : "F1", TITLE, t);
      x += w;
    });
    const y = (top - TABLE_ROW_PT).toFixed(2);
    out += `${r === 0 ? ACCENT : RULE} RG ${r === 0 ? 1.5 : 0.5} w ${left.toFixed(2)} ${y} m ${(left + full).toFixed(2)} ${y} l S\n`;
  });
  return out;
}

/**
 * A slide's bullet points as real text (GRA-PACK-006): each point wrapped to its column with a hanging indent, a
 * small accent square for a plain point and its bold number for a point marked on the chart; points that would run
 * past the foot of the box are left off.
 */
function pointsContent(s: PackSlide): string {
  const box = pointsBox(s);
  const size = box.size;
  const indent = size * 1.3;
  const lead = size * 1.35;
  const chars = Math.max(8, Math.floor((box.width * PT - indent) / (size * 0.5)));
  let y = H - box.y * PT - size;
  const foot = H - (box.y + box.height) * PT;
  let out = "";
  for (const p of s.points ?? []) {
    const lines = wrapText(p.text, chars);
    if (y - (lines.length - 1) * lead < foot) break;
    if (p.n === null) out += `${ACCENT} rg ${(box.x * PT).toFixed(2)} ${(y + size * 0.22).toFixed(2)} ${(size * 0.28).toFixed(2)} ${(size * 0.28).toFixed(2)} re f\n`;
    else out += text(box.x * PT, y, size, "F2", ACCENT, String(p.n));
    lines.forEach((l, i) => { out += text(box.x * PT + indent, y - i * lead, size, "F1", TITLE, l); });
    y -= lines.length * lead + size * 0.6;
  }
  return out;
}

/** Build the PDF bytes; `pictures` holds each chart slide's JPEG by slide id. */
export function buildPdf(slides: readonly PackSlide[], pictures: ReadonlyMap<string, PdfPicture>, o: { title: string; source: string }): Uint8Array {
  const enc = new TextEncoder();
  const objects: (Uint8Array | string)[] = [];
  const add = (obj: Uint8Array | string) => objects.push(obj);
  // 1 catalog, 2 pages, 3 Helvetica, 4 Helvetica-Bold, 5 info; then per slide: page, content, [image].
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add(""); // pages, filled below
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  add(`<< /Title (${pdfText(o.title)}) /Creator (aeroprice) >>`);
  const pages: number[] = [];
  const inch = (v: number) => v * PT;
  for (const s of slides) {
    const pic = s.kind === "chart" ? pictures.get(s.id) : undefined;
    let content = "";
    if (s.kind === "section") {
      content += `${ACCENT} rg ${inch(0.417)} ${H - inch(3.26)} ${inch(1.2)} ${inch(0.06)} re f\n`;
      wrapText(s.title, 50).slice(0, 2).forEach((l, i) => { content += text(inch(0.417), H - inch(3.4) - 36 - i * 42, 36, "F2", TITLE, l); });
      if (s.subtitle) wrapText(s.subtitle, 110).slice(0, 2).forEach((l, i) => { content += text(inch(0.417), H - inch(4.6) - 16 - i * 20, 16, "F1", MUTED, l); });
    } else {
      const lines = wrapText(s.title, 70).slice(0, 2);
      lines.forEach((l, i) => { content += text(inch(0.417), H - inch(1.15) - (lines.length - 1 - i) * 30 + 4, 26, "F2", TITLE, l); });
      const under = [s.subtitle, s.part ? `Table ${s.part}` : ""].filter(Boolean).join("  ·  ");
      if (under) content += text(inch(0.417), H - inch(1.15) - 22, 14, "F1", MUTED, wrapText(under, 120)[0] ?? "");
      const box = exhibitBox(s);
      if (s.kind === "table" && s.table) content += tableContent(s.table, box);
      if (s.points?.length) content += pointsContent(s);
      if (pic) {
        const f = fitBox(box, pic.width, pic.height);
        content += `q ${inch(f.width).toFixed(2)} 0 0 ${inch(f.height).toFixed(2)} ${inch(f.x).toFixed(2)} ${(H - inch(f.y + f.height)).toFixed(2)} cm /Im1 Do Q\n`;
      }
      const foot = [s.section, o.source].filter(Boolean).join("  ·  ");
      if (foot) content += text(inch(0.417), H - inch(7.0) - 9, 9, "F1", MUTED, foot);
    }
    const pageNo = objects.length + 1;
    const contentNo = pageNo + 1;
    const imageNo = pic ? pageNo + 2 : 0;
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${pic ? ` /XObject << /Im1 ${imageNo} 0 R >>` : ""} >> /Contents ${contentNo} 0 R >>`);
    add(`<< /Length ${enc.encode(content).length} >>\nstream\n${content}endstream`);
    if (pic) {
      const head = enc.encode(`<< /Type /XObject /Subtype /Image /Width ${pic.width} /Height ${pic.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pic.jpeg.length} >>\nstream\n`);
      const tail = enc.encode("\nendstream");
      const body = new Uint8Array(head.length + pic.jpeg.length + tail.length);
      body.set(head, 0);
      body.set(pic.jpeg, head.length);
      body.set(tail, head.length + pic.jpeg.length);
      add(body);
    }
    pages.push(pageNo);
  }
  objects[1] = `<< /Type /Pages /Kids [${pages.map((p) => `${p} 0 R`).join(" ")}] /Count ${pages.length} >>`;

  // The header's second line is four bytes above 127, marking the file as binary.
  const parts: Uint8Array[] = [new Uint8Array([...enc.encode("%PDF-1.4\n%"), 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])];
  let offset = parts[0]!.length;
  const offsets: number[] = [];
  objects.forEach((obj, i) => {
    offsets.push(offset);
    const head = enc.encode(`${i + 1} 0 obj\n`);
    const body = typeof obj === "string" ? enc.encode(obj) : obj;
    const tail = enc.encode("\nendobj\n");
    parts.push(head, body, tail);
    offset += head.length + body.length + tail.length;
  });
  const xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  parts.push(enc.encode(`${xref}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${offset}\n%%EOF\n`));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
