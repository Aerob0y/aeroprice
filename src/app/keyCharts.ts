/**
 * Key charts page layout (UI-KEY-002, UI-KEY-003): entries in page order grouped under their section headings, and
 * each section's charts laid out on slides of its panel layout. Pure, so the grouping and the slide boxes can be
 * tested without a browser; `KeyChartsPage` draws them and `slideImage` composes the downloaded pictures.
 */
import { isSection, type ChartSpec, type KeyChart, type KeySection, type KeyText, type PanelLayout, type SavedView } from "../contracts/chart.js";

/** Columns and rows of each panel layout. */
export const LAYOUTS: Record<PanelLayout, { cols: number; rows: number; label: string }> = {
  "1x1": { cols: 1, rows: 1, label: "One chart a slide" },
  "2x1": { cols: 2, rows: 1, label: "Two side by side" },
  "2x2": { cols: 2, rows: 2, label: "Four, two by two" },
  "3x1": { cols: 3, rows: 1, label: "Three side by side" },
};

export type KeyEntry = ChartSpec | SavedView | KeyText;

export interface KeyGroup {
  /** The heading, or null for charts placed before any heading (laid out one a slide). */
  section: KeySection | null;
  layout: PanelLayout;
  /** The section's charts, cut into slides of its layout's size, in page order. */
  slides: KeyEntry[][];
}

/** Group Key charts under their headings and cut each group into slides (UI-KEY-003). An empty heading has no slides. */
export function keyGroups(charts: readonly KeyChart[]): KeyGroup[] {
  const groups: KeyGroup[] = [];
  let current: { section: KeySection | null; items: KeyEntry[] } = { section: null, items: [] };
  const close = () => {
    if (!current.section && !current.items.length) return;
    const layout = current.section?.layout ?? "1x1";
    const size = LAYOUTS[layout].cols * LAYOUTS[layout].rows;
    const slides: KeyEntry[][] = [];
    for (let i = 0; i < current.items.length; i += size) slides.push(current.items.slice(i, i + size));
    groups.push({ section: current.section, layout, slides });
  };
  for (const c of charts) {
    if (isSection(c)) {
      close();
      current = { section: c, items: [] };
    } else current.items.push(c);
  }
  close();
  return groups;
}

/** A box on a slide, in pixels from the top left. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A 16:9 PowerPoint slide (13.33 x 7.5 in) at 96 px per inch. */
export const SLIDE = { width: 1280, height: 720, margin: 40, title: 64, note: 40, gap: 24 } as const;

/**
 * Where each chart and its note go on a slide of this layout (UI-KEY-003): the heading band on top, then a grid of
 * equal boxes, each chart above a band for its note. Boxes run left to right, then top to bottom.
 */
export function slideBoxes(layout: PanelLayout, slide: { width: number; height: number; margin: number; title: number; note: number; gap: number } = SLIDE): { chart: Box; note: Box }[] {
  const { cols, rows } = LAYOUTS[layout];
  const top = slide.margin + slide.title;
  const w = (slide.width - 2 * slide.margin - (cols - 1) * slide.gap) / cols;
  const h = (slide.height - top - slide.margin - (rows - 1) * slide.gap) / rows;
  const out: { chart: Box; note: Box }[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = Math.round(slide.margin + c * (w + slide.gap));
      const y = Math.round(top + r * (h + slide.gap));
      const width = Math.round(w);
      const height = Math.round(h);
      out.push({ chart: { x, y, width, height: height - slide.note }, note: { x, y: y + height - slide.note, width, height: slide.note } });
    }
  }
  return out;
}

/** A file name for a slide image: the section's name (or "Key charts") and the slide's number. */
export function slideFileName(group: KeyGroup, index: number): string {
  const base = (group.section?.title || "Key charts").replace(/[^A-Za-z0-9 _-]+/g, "").trim().replace(/\s+/g, "-") || "Key-charts";
  return `${base}-${index + 1}.png`;
}
