/**
 * The Key charts pack (GRA-PACK-001): the slides of one PowerPoint or PDF file, in Key charts page order. A section
 * heading becomes a divider slide; every chart or view drawn as a chart becomes one slide whose takeaway title is its
 * note, or its name when it has none; a view shown as a table becomes a table slide, continued on further slides when
 * it is long (GRA-PACK-004). Pure, so the running order can be tested without a browser.
 */
import { isSavedView, isSection, isText, type KeyChart } from "../contracts/chart.js";
import { shortYears } from "./years.js";
import { numberedPoints, type ShownPoint } from "./points.js";

/** A table as shown on screen: its header and rows as text, and which columns hold numbers (set right). */
export interface PackTable {
  header: string[];
  rows: string[][];
  numeric: boolean[];
}

/** Body rows a table slide holds under its header; a longer table continues on the next slide. */
export const PACK_TABLE_ROWS = 14;

const NUMBER_CELL = /^[-+(]?[$]?\d[\d,]*(\.\d+)?\s?(%|pp|m|k|bn)?\)?$/i;

/** A cell that reads as a number: digits with an optional sign, brackets, dollar sign, commas, decimals or a unit. */
export function isNumberCell(text: string): boolean {
  return NUMBER_CELL.test(text.trim());
}

/**
 * A table for the pack from the text on screen. Every row is made as wide as the widest; a column is numeric when it
 * has a number and every filled cell under the header is a number or a dash.
 */
export function packTable(header: readonly string[], rows: readonly (readonly string[])[]): PackTable {
  const width = Math.max(header.length, ...rows.map((r) => r.length));
  const pad = (r: readonly string[]) => Array.from({ length: width }, (_, i) => (r[i] ?? "").replace(/\s+/g, " ").trim());
  const body = rows.map(pad);
  const numeric = Array.from({ length: width }, (_, i) => {
    const filled = body.map((r) => r[i]!).filter((c) => c !== "" && !/^[-–—]$/.test(c));
    return filled.length > 0 && filled.every(isNumberCell);
  });
  return { header: pad(header), rows: body, numeric };
}

export interface PackSlide {
  kind: "section" | "chart" | "table" | "text";
  /** The entry it comes from. */
  id: string;
  /** The slide's title: the section's name, or the chart's note (its takeaway), else its name. */
  title: string;
  /** Under the title: the chart's name when the note is the title; the section's note on a divider. */
  subtitle: string;
  /** The section the slide is in, shown small in the footer; empty before any heading. */
  section: string;
  /** A table slide's rows: the whole header and this slide's share of the body. */
  table?: PackTable;
  /** On a table that runs over several slides: this slide's place, as "2 of 3". */
  part?: string;
  /** Bullet points: beside the exhibit on a chart or table slide (GRA-PACK-006), the body of a text slide. */
  points?: ShownPoint[];
}

/**
 * The pack's slides from Key charts in page order. `drawn` says whether an entry has a chart picture to put on its
 * slide; `tableOf` gives the table an entry shows instead, cut into slides of `PACK_TABLE_ROWS` rows. Entries with
 * neither are left out and listed by name.
 */
export function packSlides(
  charts: readonly KeyChart[],
  drawn: (id: string) => boolean,
  nameOf: (c: KeyChart) => string = (c) => c.title,
  tableOf: (id: string) => PackTable | undefined = () => undefined,
): { slides: PackSlide[]; leftOut: string[] } {
  const slides: PackSlide[] = [];
  const leftOut: string[] = [];
  let section = "";
  for (const c of charts) {
    if (isSection(c)) {
      section = c.title;
      slides.push({ kind: "section", id: c.id, title: c.title, subtitle: c.note ?? "", section: c.title });
      continue;
    }
    if (isText(c)) {
      // A text slide: its name as the title and its points as the body, a chart or not.
      slides.push({ kind: "text", id: c.id, title: c.title, subtitle: "", section, points: numberedPoints(c.points, false) });
      continue;
    }
    const name = nameOf(c);
    const note = c.note?.trim();
    const head = { id: c.id, title: note || name, subtitle: note ? name : "", section };
    // Only a free chart can carry numbered marks; a ready-made view's points are plain bullets.
    const shown = numberedPoints(c.points, !isSavedView(c));
    const points = shown.length ? { points: shown } : {};
    if (drawn(c.id)) {
      slides.push({ kind: "chart", ...head, ...points });
      continue;
    }
    const table = tableOf(c.id);
    if (!table || !table.rows.length) {
      leftOut.push(name);
      continue;
    }
    const parts = Math.ceil(table.rows.length / PACK_TABLE_ROWS);
    for (let p = 0; p < parts; p++) {
      const rows = table.rows.slice(p * PACK_TABLE_ROWS, (p + 1) * PACK_TABLE_ROWS);
      // The points sit beside the first slide of a table that runs on.
      slides.push({ kind: "table", ...head, table: { ...table, rows }, ...(parts > 1 ? { part: `${p + 1} of ${parts}` } : {}), ...(p === 0 ? points : {}) });
    }
  }
  // A divider with no chart or table after it before the next divider or the end is dropped.
  const kept = slides.filter((s, i) => s.kind !== "section" || (slides[i + 1] && slides[i + 1]!.kind !== "section"));
  return { slides: kept.map(inShortYears), leftOut };
}

/** A slide's words with years as the page shows them, FY28 (GRA-YEAR-002); tables and charts are read from the page. */
function inShortYears(s: PackSlide): PackSlide {
  return {
    ...s,
    title: shortYears(s.title),
    subtitle: shortYears(s.subtitle),
    section: shortYears(s.section),
    ...(s.points ? { points: s.points.map((p) => ({ ...p, text: shortYears(p.text) })) } : {}),
  };
}

/** A safe file name for the pack from the model's name. */
export function packFileName(model: string, ext: "pptx" | "pdf"): string {
  const base = model.replace(/[^A-Za-z0-9 _-]+/g, "").trim().replace(/\s+/g, "-") || "aeroprice";
  return `${base}-key-charts.${ext}`;
}

/** The slide: 13.333 x 7.5 in (16:9), in points (72 per inch) and EMU (914,400 per inch). */
export const PACK_SLIDE = { widthIn: 13.333, heightIn: 7.5 } as const;
/** The chart's box on a chart slide, in inches from the top left: the full-width preset of GRA-021 (12.5 x 5.2 in). */
export const PACK_CHART_BOX = { x: 0.417, y: 1.6, width: 12.5, height: 5.2 } as const;

/**
 * With bullet points (GRA-PACK-006) the exhibit keeps the left 8.3 in of the chart box and the points take a 3.9 in
 * column on its right, 0.3 in apart.
 */
export const PACK_SIDE = {
  exhibit: { x: PACK_CHART_BOX.x, y: PACK_CHART_BOX.y, width: 8.3, height: PACK_CHART_BOX.height },
  points: { x: PACK_CHART_BOX.x + 8.6, y: PACK_CHART_BOX.y, width: 3.9, height: PACK_CHART_BOX.height },
} as const;

/** Where a slide's exhibit goes: the whole chart box, or its left part when points sit beside it. */
export function exhibitBox(slide: PackSlide): { x: number; y: number; width: number; height: number } {
  return slide.points?.length && slide.kind !== "text" ? PACK_SIDE.exhibit : PACK_CHART_BOX;
}

/** Where a slide's points go and their text size in points: the side column at 14 pt, or the whole box at 20 pt on a text slide. */
export function pointsBox(slide: PackSlide): { x: number; y: number; width: number; height: number; size: number } {
  return slide.kind === "text" ? { ...PACK_CHART_BOX, size: 20 } : { ...PACK_SIDE.points, size: 14 };
}

/** Fit a picture of this size into a box, keeping its shape and centring it. Units are the box's. */
export function fitBox(box: { x: number; y: number; width: number; height: number }, w: number, h: number): { x: number; y: number; width: number; height: number } {
  const scale = Math.min(box.width / w, box.height / h);
  const width = w * scale;
  const height = h * scale;
  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height };
}

/** A table's column widths as shares of the box, from the longest text in each column (between 4 and 28 characters). */
export function tableColumnShares(table: PackTable): number[] {
  const lens = table.header.map((h, i) => Math.min(28, Math.max(4, h.length, ...table.rows.map((r) => (r[i] ?? "").length))));
  const total = lens.reduce((a, b) => a + b, 0);
  return lens.map((l) => l / total);
}

/** The text size for a table of this many columns, in points: smaller as the table gets wider. */
export function tableFontSize(columns: number): number {
  return columns <= 6 ? 12 : columns <= 9 ? 11 : columns <= 12 ? 10 : columns <= 16 ? 9 : 8;
}
