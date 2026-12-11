/**
 * House style tokens (docs/style.md). Charts and the page read their colours and fonts from here, so a change to the
 * style is made in one place. The CSS custom properties in styles.css carry the same values.
 */

/** Text and line colours. Pure black and pure white text are not used on light backgrounds. */
export const INK = {
  /** Headings, chart titles, zero lines. */
  offBlack: "#222326",
  /** Body text, legend text. */
  body: "#3B3D41",
  /** Subtitles, notes, axis labels, source lines. */
  muted: "#64676C",
  /** Dividers, table rules, tooltip border. */
  rule: "#DCD6CB",
  /** Chart gridlines and light dividers. */
  softRule: "#E6E3DD",
  /** The x axis line and chip outlines. */
  axis: "#C9C5BC",
  /** Page background. */
  paper: "#FAFAF8",
  /** Image and card background. */
  white: "#FFFFFF",
} as const;

/** Chart series colours, in the order they are used. The first two carry the story. */
export const SERIES = {
  navy: "#12243D",
  teal: "#0E6B6B",
  ochre: "#C8781E",
  slate: "#6C8EBF",
  olive: "#7E8C3A",
  mauve: "#9B5C7E",
  lightTeal: "#5FA19C",
  sand: "#E4B984",
} as const;

/** "Other", totals and anything in the background. */
export const WARM_GREY = "#8A8781";
/** Only to flag a problem (a failed check, a breach). Never a normal series. */
export const BRICK = "#B23A3A";

/** Fills for areas and context bands, used in place of the line colour at low opacity. */
export const TINTS: Record<string, string> = {
  [SERIES.navy]: "#D5DBE4",
  [SERIES.teal]: "#CFE3E1",
  [SERIES.slate]: "#DCE5F1",
  [SERIES.ochre]: "#F3DFC7",
};
/** Shaded periods (a forecast, a recession). */
export const TAN_BAND = "#EFE8DC";

/** Light greys for background series (for example end points no charge recovers). */
export const BACKGROUND_GREYS = ["#B8B4AC", "#D6D2CA", "#8A8781", "#E6E3DD"];

export const FONTS = {
  /** Headings and chart titles (semibold). */
  title: "'Inter Tight', Inter, Arial, sans-serif",
  /** Body, labels, tables. */
  body: "Inter, Arial, sans-serif",
} as const;
