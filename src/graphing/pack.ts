/**
 * The Key charts pack (GRA-PACK-001): the slides of one PowerPoint or PDF file, in Key charts page order. A section
 * heading becomes a divider slide; every chart or view drawn as a chart becomes one slide whose takeaway title is its
 * note, or its name when it has none. Pure, so the running order can be tested without a browser.
 */
import { isSection, type KeyChart } from "../contracts/chart.js";

export interface PackSlide {
  kind: "section" | "chart";
  /** The entry it comes from. */
  id: string;
  /** The slide's title: the section's name, or the chart's note (its takeaway), else its name. */
  title: string;
  /** Under the title: the chart's name when the note is the title; the section's note on a divider. */
  subtitle: string;
  /** The section the slide is in, shown small in the footer; empty before any heading. */
  section: string;
}

/**
 * The pack's slides from Key charts in page order. `drawn` says whether an entry has a chart picture to put on its
 * slide; entries without one (tables, checks) are left out and listed by name.
 */
export function packSlides(charts: readonly KeyChart[], drawn: (id: string) => boolean, nameOf: (c: KeyChart) => string = (c) => c.title): { slides: PackSlide[]; leftOut: string[] } {
  const slides: PackSlide[] = [];
  const leftOut: string[] = [];
  let section = "";
  for (const c of charts) {
    if (isSection(c)) {
      section = c.title;
      slides.push({ kind: "section", id: c.id, title: c.title, subtitle: c.note ?? "", section: c.title });
      continue;
    }
    const name = nameOf(c);
    if (!drawn(c.id)) {
      leftOut.push(name);
      continue;
    }
    const note = c.note?.trim();
    slides.push({ kind: "chart", id: c.id, title: note || name, subtitle: note ? name : "", section });
  }
  // A divider with no chart after it before the next divider or the end is dropped.
  const kept = slides.filter((s, i) => s.kind === "chart" || slides[i + 1]?.kind === "chart");
  return { slides: kept, leftOut };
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

/** Fit a picture of this size into a box, keeping its shape and centring it. Units are the box's. */
export function fitBox(box: { x: number; y: number; width: number; height: number }, w: number, h: number): { x: number; y: number; width: number; height: number } {
  const scale = Math.min(box.width / w, box.height / h);
  const width = w * scale;
  const height = h * scale;
  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height };
}
