/**
 * Contract: ChartSpec. Everything needed to draw a chart from a result table.
 * Saved in the model file, so a chart comes back exactly as it was.
 */
import { z } from "zod";

/** Display options for one chart (C25). Each is left out when off, so a chart without options is drawn as before. */
export const ChartView = z.object({
  /** The series (series values, not version names) ticked in the series picker; left out = all. 1 to 7 names. */
  series: z.array(z.string()).nullable().optional(),
  /** Financial years shown, from and to, both included (x axis FY only). */
  years: z.object({ from: z.string(), to: z.string() }).nullable().optional(),
  /** "Show as index from": each series divided by its own value in this year, x 100. */
  indexFrom: z.string().nullable().optional(),
  /** "Today's dollars": money divided by the CPI index (cpi_index), the first year shown = 1. */
  real: z.boolean().optional(),
  /** Value axis: "zero" (the default) always includes zero; "auto" fits the data. */
  axis: z.enum(["auto", "zero"]).optional(),
  /** Show the legend (default true). */
  legend: z.boolean().optional(),
  /** Value labels (GRA-LABEL-001): every value, each series' first and last, or the start of each pricing period; none when left out. */
  labels: z.enum(["all", "ends", "periods"]).optional(),
  /** Show the chart as a table (GRA-TABLE-001): cells shaded by size, and money in $000 or $m; a chart when left out. */
  table: z.object({ shade: z.boolean().optional(), scale: z.enum(["thousands", "millions"]).optional() }).optional(),
  /** Pricing periods shaded on a chart by year (GRA-BAND-001): each in turn, the years outside one period, or none. Left out, the new look shades each and the current look none (UI-NEXT-008). */
  periods: z.union([z.object({ mode: z.literal("each") }), z.object({ mode: z.literal("none") }), z.object({ mode: z.literal("outside"), period: z.string().min(1) })]).optional(),
  /** Series drawn as lines over the bars (GRA-MIX-001), by series name; none when left out. */
  lines: z.array(z.string()).optional(),
  /** Series read against a second value axis on the right (GRA-MIX-002), by series name; none when left out. */
  right: z.array(z.string()).optional(),
  /** When a pricing is compared side by side, its total drawn as a dashed line over this chart (GRA-MIX-003). */
  comparedLine: z.boolean().optional(),
  /** The chart's total per passenger, in dollars, as a line on a right-hand axis of its own (GRA-MIX-005). */
  perPassenger: z.boolean().optional(),
  /** Short notes at a year with a pointer (GRA-NOTE-001): at its own value, or on top of the data there. */
  notes: z.array(z.object({ at: z.string().min(1), text: z.string().min(1), value: z.number().optional() })).optional(),
  /** Spans of years shaded, both ends included, each with an optional name (GRA-NOTE-002). */
  shade: z.array(z.object({ from: z.string().min(1), to: z.string().min(1), text: z.string().optional() })).optional(),
  /** One year highlighted, the other years' bars faded (GRA-NOTE-003). */
  highlight: z.string().min(1).optional(),
  /** The series drawn bold, the others thinner (GRA-BOLD-001): the shown version on an "Every version" chart. */
  boldSeries: z.string().optional(),
});
export type ChartView = z.infer<typeof ChartView>;

export const ChartOptions = ChartView.extend({
  /** "Compare": a second copy of the chart beside this one, with its own options and versions. */
  beside: z
    .object({
      view: ChartView,
      /** The second chart's versions (its Version filter); null = the same as the first chart. */
      versions: z.array(z.string()).nullable(),
      /** Keep the two charts' year ranges together. */
      linkYears: z.boolean(),
    })
    .nullable()
    .optional(),
});
export type ChartOptions = z.infer<typeof ChartOptions>;

/**
 * A point of body text on a Key charts entry (UI-KEY-005): a bullet beside the exhibit on its slide. With `at` (a
 * category along the chart's x axis, such as "FY2028") the point is numbered, and its number is marked on the chart.
 */
export const KeyPoint = z.object({ text: z.string().min(1), at: z.string().min(1).optional() });
export type KeyPoint = z.infer<typeof KeyPoint>;

export const ChartSpec = z.object({
  id: z.string().min(1),
  title: z.string(),
  /** The result node the chart reads, e.g. "input:opex". */
  node: z.string().min(1),
  /** The fact column to add up. */
  measure: z.string().min(1),
  /** The column along the x axis, usually "FY". */
  x: z.string().min(1),
  /** The column that splits the data into series, or null for one total series. */
  series: z.string().nullable(),
  /** Keep only rows whose column value is in the list. An empty list keeps nothing. */
  filters: z.record(z.string(), z.array(z.string())).default({}),
  /** Drill-down: a hierarchy name and the members chosen so far, top first. Overrides `series`. */
  drill: z.object({ hierarchy: z.string(), path: z.array(z.string()) }).nullable().default(null),
  type: z.enum(["bar", "stacked", "line", "area"]).default("stacked"),
  /** A second version to compare against: drawn dashed in each series' colour and left out of the legend. */
  baseline: z.string().optional(),
  /** Show each series as a running total along the x axis, in x order. Off when left out. */
  cumulative: z.boolean().optional(),
  /**
   * Show a comparison instead of the levels (C08). "difference": this version's sums less the baseline's, by category;
   * this version is the first value of the Version filter that is not the baseline (Base when there is no filter).
   */
  compare: z.object({ baseline: z.string().min(1), mode: z.enum(["difference"]) }).nullable().optional(),
  /** The Chart options panel (C25): how the chart's own sums are shown. Optional, so older charts load unchanged. */
  options: ChartOptions.nullable().optional(),
  /** A short note shown under the chart on Key charts, and the slide's takeaway in an export (UI-KEY-002). */
  note: z.string().optional(),
  /** The reader's own subtitle, in place of the words built from the chart's state (GRA-SUB-001); the unit stays. */
  subtitle: z.string().optional(),
  /** A view's own name in the Views list (UI-LAB-005); the chart's title when left out. */
  view: z.string().optional(),
  /** Bullet points beside the chart on its slide (UI-KEY-005). */
  points: z.array(KeyPoint).optional(),
});
export type ChartSpec = z.infer<typeof ChartSpec>;

/** What a chart draws: categories along x, and one list of values per series. Values are exact decimal text. */
export interface ChartData {
  categories: string[];
  series: {
    name: string;
    values: (string | null)[];
    /** Components of ratio values, aligned to categories for valid totals. */
    ratioParts?: { numerator: (string | null)[]; denominator: (string | null)[]; scale: number };
    /** The series column's value (e.g. "Terminal") when the name also carries a version; same colour across versions. */
    group?: string;
    /** The version this series belongs to, when several versions are shown. */
    version?: string;
  }[];
  /** The column used for series, after drill-down; null for a single total. */
  seriesColumn: string | null;
  /**
   * When several versions are shown: every version shown (natural order), the chosen one, drawn solid, and the
   * baseline, if one is chosen, drawn dashed and left out of the legend.
   */
  versions?: { list: string[]; primary: string; baseline?: string } | null;
  /**
   * Every value the series could take, and every version, before the user's filters (natural order). Colours are
   * given from these, so a series keeps its colour when a filter removes others.
   */
  domain?: { groups: string[]; versions: string[] };
  /** The unit of the values drawn (raw, e.g. "NZD000", "passengers", "$ per passenger"); null when unknown. */
  unit?: string | null;
  /** Whether chart totals may cross the categories or series. */
  aggregation?: { kind: "sum" | "none" | "snapshot" | "ratio"; acrossCategories: boolean; acrossSeries: boolean };
  /** True when every series is a running total along the categories. */
  cumulative?: boolean;
  /**
   * Undated values ("All years"), kept off the x axis when it also holds financial years: one value per series, in
   * series order. Shown in their own line and table column, never as a category among the years.
   */
  allYears?: (string | null)[];
  /** Set when the values are a difference (ChartSpec `compare`): this version less the baseline. */
  difference?: { version: string; baseline: string };
}

/**
 * A ready-made story view saved to Key charts (UI-KEY-001): which step to draw and with which versions, so it comes
 * back as it was. It names the step by its chart (a view, decision or the decision summary), not its position, so
 * steps can be reordered without breaking saved files. `options` is room for a view's own settings (a chosen year and
 * the like) as views come to take them; none are kept yet.
 */
export const SavedView = z.object({
  kind: z.literal("view"),
  id: z.string().min(1),
  /** The step's name when it was saved, shown if the step has since gone. */
  title: z.string(),
  /** The story tab the step is on ("capex"). */
  topic: z.string().min(1),
  /** The step's chart: a ready-made view by name, a decision by id, or the decision summary. */
  step: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("view"), name: z.string().min(1) }),
    z.object({ kind: z.literal("decision"), decision: z.string().min(1) }),
    z.object({ kind: z.literal("summary") }),
  ]),
  /** The version drawn, and the compared-with version (null for none). */
  version: z.string(),
  baseline: z.string().nullable(),
  options: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
  /** A short note shown under the view on Key charts (UI-KEY-002). */
  note: z.string().optional(),
  /** A view's own name in the Views list (UI-LAB-005); the title when left out. */
  view: z.string().optional(),
  /** Bullet points beside the view on its slide (UI-KEY-005); never marked on the view. */
  points: z.array(KeyPoint).optional(),
});
export type SavedView = z.infer<typeof SavedView>;

/** How many charts a slide of a section holds, and how they sit: columns x rows (UI-KEY-003). */
export const PanelLayout = z.enum(["1x1", "2x1", "2x2", "3x1"]);
export type PanelLayout = z.infer<typeof PanelLayout>;

/**
 * A section heading on Key charts (UI-KEY-003). The charts after it, up to the next heading, belong to it and are laid
 * out on slides of its panel layout.
 */
export const KeySection = z.object({
  kind: z.literal("section"),
  id: z.string().min(1),
  title: z.string(),
  layout: PanelLayout.default("1x1"),
  note: z.string().optional(),
});
export type KeySection = z.infer<typeof KeySection>;

/** A text slide on Key charts (UI-KEY-005): a title and bullet points, with no chart. */
export const KeyText = z.object({
  kind: z.literal("text"),
  id: z.string().min(1),
  title: z.string(),
  points: z.array(KeyPoint).default([]),
  note: z.string().optional(),
});
export type KeyText = z.infer<typeof KeyText>;

/** One entry on Key charts, in page order: a free chart (ChartSpec), a ready-made story view (SavedView), a section heading or a text slide. */
export const KeyChart = z.union([SavedView, KeySection, KeyText, ChartSpec]);
export type KeyChart = z.infer<typeof KeyChart>;

/** Whether a Key charts entry is a ready-made story view rather than a free chart. */
export function isSavedView(c: KeyChart): c is SavedView {
  return (c as { kind?: unknown }).kind === "view";
}

/** Whether a Key charts entry is a section heading. */
export function isSection(c: KeyChart): c is KeySection {
  return (c as { kind?: unknown }).kind === "section";
}

/** Whether a Key charts entry is a text slide. */
export function isText(c: KeyChart): c is KeyText {
  return (c as { kind?: unknown }).kind === "text";
}

/** Whether a Key charts entry is a free chart. */
export function isFreeChart(c: KeyChart): c is ChartSpec {
  return !isSavedView(c) && !isSection(c) && !isText(c);
}
