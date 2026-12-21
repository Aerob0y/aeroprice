/**
 * Chart style from the input files (GRA-STYLE-001 to 004): the optional `chart_style` dataset lists the image ratios
 * offered by Download image and an airport's own chart colours. With no such file, or nothing usable in it, the house
 * ratios and colours stay. The file has three columns:
 *
 *   Setting,Name,Value
 *   Ratio,Widescreen,16:9          a ratio offered for downloads (the first Ratio row replaces the default list)
 *   Colour,Series 1,#12243D        the 1st series colour (Series 1 to Series n replace the house colours in order)
 *   Colour,Other,#8A8781           the colour of "Other"
 *   Colour,Terminal,#123456        a fixed colour for any series of that name
 *   Screen,Charts,16:9             the shape charts along years are drawn at on the page (GRA-SIZE-001)
 *   Screen,Widest,2:1              the widest a chart may come out when its height is capped (GRA-SIZE-002)
 *
 * Everything here is pure: it reads the file's cells and rewrites an ECharts option, so it can be tested without a page.
 */

import { DEFAULT_SCREEN, type ScreenRatios } from "./chartSize.js";

/** A width to height ratio offered for an image. */
export interface ExportRatio {
  label: string;
  width: number;
  height: number;
}

/** The colours charts are drawn in. `series` replaces the house series colours in order; `named` fixes a series' colour. */
export interface ChartColours {
  series: string[];
  other: string;
  named: Record<string, string>;
}

export interface ChartStyle {
  ratios: ExportRatio[];
  /** The on-screen shape of charts along years and the widest they may be (GRA-SIZE-001, GRA-SIZE-002). */
  screen: ScreenRatios;
  /** Null when the file sets no colours: the house colours stay untouched. */
  colours: ChartColours | null;
  /** Rows that could not be read, each in words with its file row (header = row 1). */
  problems: string[];
}

/** The ratios offered when the input files name none: the common slide, document, photo, square and wide shapes. */
export const DEFAULT_RATIOS: readonly ExportRatio[] = [
  { label: "Widescreen 16:9", width: 16, height: 9 },
  { label: "Standard 4:3", width: 4, height: 3 },
  { label: "Photo 3:2", width: 3, height: 2 },
  { label: "Square 1:1", width: 1, height: 1 },
  { label: "Wide 21:9", width: 21, height: 9 },
  { label: "Portrait 9:16", width: 9, height: 16 },
];

/** The dataset name of the chart style input. */
export const CHART_STYLE = "chart_style";

const HEX = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i;

/** A colour as #RRGGBB in capitals, or null when it is not a hex colour. */
export function hexColour(text: string): string | null {
  const m = HEX.exec(text.trim());
  if (!m) return null;
  const h = m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join("") : m[1]!;
  return `#${h.toUpperCase()}`;
}

/** A ratio written "16:9", "16x9", "16 × 9" or "1.91:1", or null. Both sides must be above zero. */
export function parseRatio(text: string): { width: number; height: number } | null {
  const m = /^\s*(\d+(?:\.\d+)?)\s*[:x×/]\s*(\d+(?:\.\d+)?)\s*$/i.exec(text);
  if (!m) return null;
  const width = Number(m[1]), height = Number(m[2]);
  return width > 0 && height > 0 ? { width, height } : null;
}

/** "16:9" for a ratio, without trailing zeros. */
export function ratioText(r: { width: number; height: number }): string {
  return `${r.width}:${r.height}`;
}

/**
 * The image size for a ratio at a width in pixels: the height follows the ratio, rounded to a whole pixel.
 */
export function sizeForRatio(r: { width: number; height: number }, width: number): { width: number; height: number } {
  return { width: Math.round(width), height: Math.round((width * r.height) / r.width) };
}

/**
 * Read the chart style from the file's cells (the header row first). Columns are found by name, in any case and
 * order; unknown settings, bad ratios and bad colours are listed as problems and left out, and anything not set keeps
 * the default (GRA-STYLE-001, GRA-STYLE-002).
 */
export function readChartStyle(raw: readonly (readonly string[])[] | undefined, defaults: { series: readonly string[]; other: string }): ChartStyle {
  const none: ChartStyle = { ratios: [...DEFAULT_RATIOS], screen: DEFAULT_SCREEN, colours: null, problems: [] };
  if (!raw || raw.length === 0) return none;
  const head = raw[0]!.map((h) => h.trim().toLowerCase());
  const col = (name: string) => head.indexOf(name);
  const [cs, cn, cv] = [col("setting"), col("name"), col("value")];
  if (cs < 0 || cn < 0 || cv < 0) return { ...none, problems: ["The chart style file needs Setting, Name and Value columns."] };
  const ratios: ExportRatio[] = [];
  const indexed: string[] = [];
  const named: Record<string, string> = {};
  let other: string | null = null;
  const problems: string[] = [];
  let screen: ScreenRatios = DEFAULT_SCREEN;
  raw.slice(1).forEach((cells, i) => {
    const row = i + 2;
    const setting = (cells[cs] ?? "").trim().toLowerCase();
    const name = (cells[cn] ?? "").trim();
    const value = (cells[cv] ?? "").trim();
    if (!setting && !name && !value) return;
    if (setting === "ratio") {
      const r = parseRatio(value);
      if (!r) return void problems.push(`Row ${row}: "${value}" is not a ratio such as 16:9.`);
      ratios.push({ label: name ? (name.includes(ratioText(r)) ? name : `${name} ${ratioText(r)}`) : ratioText(r), ...r });
    } else if (setting === "colour" || setting === "color") {
      const c = hexColour(value);
      if (!c) return void problems.push(`Row ${row}: "${value}" is not a colour such as #12243D.`);
      if (!name) return void problems.push(`Row ${row}: a colour needs a Name (Series 1, Other or a series name).`);
      const n = /^series\s+(\d+)$/i.exec(name);
      if (n && Number(n[1]) >= 1) indexed[Number(n[1]) - 1] = c;
      else if (/^other$/i.test(name)) other = c;
      else named[name] = c;
    } else if (setting === "screen") {
      const r = parseRatio(value);
      if (!r) return void problems.push(`Row ${row}: "${value}" is not a ratio such as 16:9.`);
      if (/^charts?$/i.test(name)) screen = { ...screen, chart: r };
      else if (/^widest$/i.test(name)) screen = { ...screen, widest: r };
      else problems.push(`Row ${row}: a Screen row is named Charts or Widest, not "${name}".`);
    } else problems.push(`Row ${row}: setting "${cells[cs] ?? ""}" is not Ratio, Colour or Screen.`);
  });
  // Series n colours fill in order; a gap keeps the house colour at that place.
  const series = indexed.length ? Array.from({ length: Math.max(indexed.length, 1) }, (_, i) => indexed[i] ?? defaults.series[i % defaults.series.length]!) : [...defaults.series];
  const colours = indexed.length || other || Object.keys(named).length ? { series, other: other ?? defaults.other, named } : null;
  // The widest a chart may be is never narrower than the shape it is drawn at.
  if (screen.widest.width / screen.widest.height < screen.chart.width / screen.chart.height) {
    problems.push(`The Screen Widest ratio ${ratioText(screen.widest)} is narrower than the Charts ratio ${ratioText(screen.chart)}: charts are drawn no wider than ${ratioText(screen.chart)}.`);
    screen = { ...screen, widest: screen.chart };
  }
  return { ratios: ratios.length ? ratios : [...DEFAULT_RATIOS], screen, colours, problems };
}

/** A light tint of a colour for areas and bands: the colour mixed 80% toward white. */
export function tintOf(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c: number) => Math.round(c + (255 - c) * 0.8).toString(16).padStart(2, "0");
  return `#${[mix((n >> 16) & 255), mix((n >> 8) & 255), mix(n & 255)].join("")}`.toUpperCase();
}

/**
 * The colour swaps that take a chart from the house colours to an airport's: the i-th house series colour becomes the
 * i-th scheme colour (the scheme's colours repeat when it has fewer), the house grey for "Other" becomes the scheme's,
 * and each house tint becomes the tint of its new colour. Keys are upper-case #RRGGBB.
 */
export function colourSwaps(colours: ChartColours, house: { series: readonly string[]; other: string; tints: Readonly<Record<string, string>> }): Map<string, string> {
  const swaps = new Map<string, string>();
  house.series.forEach((c, i) => {
    const to = colours.series[i % colours.series.length]!;
    swaps.set(c.toUpperCase(), to);
    const tint = house.tints[c];
    // A colour kept as it was keeps its house tint.
    if (tint && to.toUpperCase() !== c.toUpperCase()) swaps.set(tint.toUpperCase(), tintOf(to));
  });
  swaps.set(house.other.toUpperCase(), colours.other);
  // A colour the scheme leaves as it was needs no swap.
  for (const [from, to] of swaps) if (from === to.toUpperCase()) swaps.delete(from);
  return swaps;
}

type Loose = Record<string, unknown>;

/** Every string in a value that is a swapped colour, replaced; functions and other values are kept as they are. */
function swapDeep(v: unknown, swaps: Map<string, string>): unknown {
  if (typeof v === "string") return swaps.get(v.toUpperCase()) ?? v;
  if (Array.isArray(v)) return v.map((x) => swapDeep(x, swaps));
  if (v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype) {
    const out: Loose = {};
    for (const [k, x] of Object.entries(v)) out[k] = swapDeep(x, swaps);
    return out;
  }
  return v;
}

/** True when a series name is the named series, alone or as one version of it ("Terminal (Base)"). */
const isNamed = (series: string, name: string) => series === name || series.startsWith(`${name} (`);

/**
 * An ECharts option redrawn in an airport's colours (GRA-STYLE-003): every house colour swapped wherever the option
 * uses it (series, single bars, marks, the palette), then series named in the scheme take their fixed colour. Text,
 * gridline and background colours are not series colours and stay. With no scheme the option is returned unchanged.
 */
export function recolour<T>(option: T, colours: ChartColours | null, house: { series: readonly string[]; other: string; tints: Readonly<Record<string, string>> }): T {
  if (!colours) return option;
  const swaps = colourSwaps(colours, house);
  const names = Object.keys(colours.named);
  if (!swaps.size && !names.length) return option;
  const out = (swaps.size ? swapDeep(option, swaps) : option) as Loose;
  if (!names.length || !Array.isArray(out.series)) return out as T;
  out.series = (out.series as Loose[]).map((s) => {
    const name = names.find((n) => isNamed(String(s.name ?? ""), n));
    if (!name || s.silent === true) return s;
    const c = colours.named[name]!;
    return {
      ...s,
      itemStyle: { ...((s.itemStyle as Loose | undefined) ?? {}), color: c },
      ...(s.lineStyle ? { lineStyle: { ...(s.lineStyle as Loose), color: c } } : {}),
    };
  });
  return out as T;
}
