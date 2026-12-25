/**
 * The chart style the page draws with (GRA-STYLE-001 to 004): ratios for Download image and the airport's colours,
 * read from the optional `chart_style` input file, and the source line every image carries. Charts read it from
 * context, so every chart on every page (story steps, Explore, Key charts, the three-panel pages) follows one file.
 */
import { createContext } from "react";
import { CHART_STYLE, readChartStyle, recolour, type ChartStyle } from "../graphing/chartStyle.js";
import type { ChartNames } from "./chartNames.js";
import { SERIES, TINTS, WARM_GREY } from "./theme.js";

export const HOUSE_COLOURS = { series: Object.values(SERIES) as string[], other: WARM_GREY as string, tints: TINTS };

/** The chart style from an app state's sources: the `chart_style` file's cells, or the house style when there is none. */
export function chartStyleOf(sources: Readonly<Record<string, { raw: string[][] } | undefined>>): ChartStyle {
  return readChartStyle(sources[CHART_STYLE]?.raw, HOUSE_COLOURS);
}

/** An option in the airport's colours (house colours when the file sets none). */
export function inStyle<T>(option: T, style: ChartStyle): T {
  return recolour(option, style.colours, HOUSE_COLOURS);
}

export interface ChartExport {
  style: ChartStyle;
  /** "aeroprice, <file name>, engine <version>"; the date is added when an image is saved. */
  sourceNote: string;
  /** The share of the window a chart may take; the new look leaves room for its chart buttons (UI-NEXT-004). */
  share?: number;
  /** The short names charts give scenarios and versions (UI-CNAME-003); full names when left out. */
  names?: ChartNames;
  /** Every name a scenario or version goes by, full and short, so a page can leave out what its scenario bar says (UI-NEXT-016). */
  scenarios?: ReadonlySet<string>;
}

export const ChartExportContext = createContext<ChartExport>({ style: readChartStyle(undefined, HOUSE_COLOURS), sourceNote: "aeroprice" });
