/**
 * How big a chart is drawn on the page (GRA-SIZE-001 to 004). A chart along years (price paths, passengers, opex)
 * reads best between about 3:2 and 2:1, with its lines sloping at about 45 degrees, so its height follows its width
 * by one ratio (16:9 unless the `chart_style` file sets a `Screen` ratio) instead of being a fixed number of pixels.
 * On a wide screen the height stops short of the window, and a chart that would then come out wider than the widest
 * ratio (2:1 unless the file says otherwise) is drawn narrower and centred, so it never turns into a flat strip.
 * Charts whose height comes from their rows (horizontal bars, one row per project or category) keep that height.
 *
 * Pure: widths and heights in, a size out, so it can be tested without a page.
 */

/** A width to height ratio. */
export interface Ratio {
  width: number;
  height: number;
}

/** The on-screen ratios: the shape a chart is drawn at, and the widest it may come out when the height is capped. */
export interface ScreenRatios {
  chart: Ratio;
  widest: Ratio;
}

/** 16:9 for charts along years, never wider than 2:1. */
export const DEFAULT_SCREEN: ScreenRatios = { chart: { width: 16, height: 9 }, widest: { width: 2, height: 1 } };

/** The smallest height a chart is drawn at (px), so a narrow panel still has room for its axes and legend. */
export const MIN_HEIGHT = 240;
/** The share of the window's height a chart may take, so the controls above it and its legend stay in view. */
export const MAX_SHARE_OF_WINDOW = 0.7;
/** The cap on height never goes below this (px), however short the window. */
export const MIN_CAP = 320;
/** On a phone (GRA-PHONE) a chart along years is this tall (px); row-sized charts are capped at it. */
export const PHONE_HEIGHT = 340;

/**
 * What a phone's screen holds besides a page's two chart cards (px): the menu, the two rows under it and the
 * foot bar, 137 in all, and a little over for rounding (UI-NEXT-019). Any less and the page is taller than the
 * screen, so it slides under a finger. next.css has the same number.
 */
export const PHONE_AROUND_PAIR = 139;
/** The row of settings under the two cards, on a page that has any, and the room round it. next.css has the same number. */
export const PHONE_SETTINGS_ROW = 48;
/** A card on a phone is never lower than this, nor its chart than the second, however short the screen. */
export const MIN_PAIR_CARD = 215;
export const MIN_PAIR_CHART = 150;

/** The height of each of two cards that share a phone's screen, and with them a row of settings where there is one (UI-NEXT-019). */
export const phoneCardHeight = (windowHeight: number, settings = false): number => Math.max(MIN_PAIR_CARD, Math.floor((windowHeight - PHONE_AROUND_PAIR - (settings ? PHONE_SETTINGS_ROW : 0)) / 2));

/**
 * The height of the chart in such a card, whose buttons and margins take `others` px of it. A card that also holds a
 * long table cannot fit whatever its chart does, so the chart keeps the height it has over a row of buttons alone.
 */
export function phonePairHeight(windowHeight: number, others: number, settings = false): number {
  const card = phoneCardHeight(windowHeight, settings), left = card - Math.round(others);
  return left >= MIN_PAIR_CHART ? left : Math.max(MIN_PAIR_CHART, card - 56);
}

/** What a computer's screen holds under the two cards (px): the page's margin and the foot bar; then the shut row of settings where there is one. */
export const DESK_UNDER_PAIR = 64;
export const DESK_SETTINGS_ROW = 62;

/**
 * The height of two charts side by side on a computer (UI-NEXT-023): down to the foot bar, never lower than the height
 * their width gives them (`least`), nor taller than they are wide. `top` is where the cards start on the page, `others` what they hold
 * besides the chart, a table under it included.
 */
export function deskPairHeight(windowHeight: number, top: number, others: number, width: number, least: number, settings = false): number {
  const left = Math.floor(windowHeight - top - others - DESK_UNDER_PAIR - (settings ? DESK_SETTINGS_ROW : 0));
  return Math.max(least, Math.min(left, Math.round(width)));
}

/** Between two rows of cards on a page's Overview, and a card's edge and margin above and below its graph (px). next.css has the same numbers. */
export const GLANCE_GAP = 16;
export const GLANCE_EDGE = 30;
/** A card on an Overview is never lower than this, however short the window, nor its graph than the second; the third is as tall as a card goes unless its width gives more. */
export const MIN_GLANCE_CARD = 236;
export const MIN_GLANCE_CHART = 160;
export const MAX_GLANCE_CARD = 500;
/** A graph lower than this on an Overview has its title and unit on one line, to leave room for its plot. */
export const LOW_GLANCE_CHART = 340;

/**
 * The height of each card on an Overview of `cards` graphs, two to a row, so that the first two rows end at the foot
 * bar (UI-NEXT-032). `top` is where the cards start on the page, `width` a card's own.
 */
export function glanceCardHeight(windowHeight: number, top: number, cards: number, width: number, settings = false): number {
  const rows = cards > 2 ? 2 : 1;
  const left = Math.floor((windowHeight - top - DESK_UNDER_PAIR - (settings ? DESK_SETTINGS_ROW : 0) - GLANCE_GAP * (rows - 1)) / rows);
  return Math.max(MIN_GLANCE_CARD, Math.min(left, Math.max(MAX_GLANCE_CARD, drawingHeight(width) + GLANCE_EDGE)));
}

/** The height of the graph in such a card, under `above` px of its own; its usual height where that leaves too little to draw in. */
export function glanceChartHeight(card: number, above: number, usual: number): number {
  const left = card - GLANCE_EDGE - Math.round(above);
  return left >= MIN_GLANCE_CHART ? Math.min(usual, left) : usual;
}

export interface ChartSize {
  width: number;
  height: number;
}

/**
 * The size to draw a chart in a space `available` px wide, in a window `windowHeight` px tall (GRA-SIZE-001 to 004).
 * `rows` is a height in px set by the chart's rows (horizontal bars): the chart then fills the width at that height.
 */
export function chartSize(available: number, windowHeight: number, opts: { screen?: ScreenRatios | undefined; rows?: number | undefined; phone?: boolean | undefined; share?: number | undefined } = {}): ChartSize {
  const width = Math.max(0, Math.round(available));
  if (opts.phone) return { width, height: opts.rows !== undefined ? Math.min(opts.rows, PHONE_HEIGHT) : PHONE_HEIGHT };
  if (opts.rows !== undefined) return { width, height: Math.round(opts.rows) };
  const screen = opts.screen ?? DEFAULT_SCREEN;
  const cap = Math.max(MIN_CAP, Math.round(windowHeight * (opts.share ?? MAX_SHARE_OF_WINDOW)));
  const height = Math.min(cap, Math.max(MIN_HEIGHT, Math.round((width * screen.chart.height) / screen.chart.width)));
  // Too wide for its height: narrow the chart to the widest ratio (it is centred in its space).
  const widest = Math.round((height * screen.widest.width) / screen.widest.height);
  return { width: Math.min(width, widest), height };
}

/**
 * The height of a drawing that scales with its space (an SVG with a view box, such as the Overview's charts): the
 * width by the screen ratio, so it keeps one shape at every width (GRA-SIZE-004).
 */
export function drawingHeight(width: number, screen: ScreenRatios = DEFAULT_SCREEN): number {
  return Math.round((width * screen.chart.height) / screen.chart.width);
}
