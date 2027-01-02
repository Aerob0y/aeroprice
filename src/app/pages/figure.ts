/**
 * What the pages' figures and tables are worked out from (UI-PG-020 to UI-PG-036), with no React and no browser: the value
 * axis, the year labels, the order of a stack, the marks of a drawing, a figure's table and its CSV, and how rows are
 * sorted and grouped. One drawing is a list of marks, so the screen and the saved picture are made from the same list.
 * Figures here are plain numbers, for drawing; the engine's exact ones stay in its tables.
 */
import { Decimal } from "../../calc/decimal.js";
import { BAND_FILL } from "../../graphing/periodBands.js";
import { shortYears } from "../../graphing/years.js";
import { BACKGROUND_GREYS, FONTS, INK, SERIES, WARM_GREY } from "../theme.js";
import { wordsWidth } from "../components/next/pair.js";

/** What is changed is blue, the answer is teal, a price going up is ochre (docs/plans/pages-ui.md). */
export const CAUSE = "#2F5488", EFFECT = "#0E6B6B", UP = "#C8781E", DOWN = "#0E6B6B";
/** The shown scenario's own bars: light enough for the compared line and the trial to read over them. */
export const SHOWN_BAR = "#9DB0CB";
/** The order parts of a whole take their colours in, then greys. */
export const PART_COLOURS: readonly string[] = [...Object.values(SERIES), WARM_GREY, ...BACKGROUND_GREYS];

export interface FigSeries {
  name: string;
  values: readonly (number | null)[];
  /** Bars unless told otherwise. The compared scenario and the trial are always lines. */
  kind?: "bar" | "line" | undefined;
  /** shown: the scenario on show; against: the compared one, dashed; trial: the changes being tried; part: one of several. */
  role?: "shown" | "against" | "trial" | "part" | undefined;
  color?: string | undefined;
  /** UI-PG-041: behind the changes made, while a newer answer is on its way: drawn dimmed. */
  stale?: boolean | undefined;
}
export interface FigBand { period: string; years: readonly string[] }

/** The numbers of a figure: what its drawing, its key and its table are made from. */
export interface FigureData {
  title: string;
  /** Under the title, after the unit: what is compared. */
  sub?: string | undefined;
  unit?: string | undefined;
  /** Years in full ("FY2028"), or any names. */
  x: readonly string[];
  series: readonly FigSeries[];
  /** Bars stack, largest at the bottom. */
  stacked?: boolean | undefined;
  bands?: readonly FigBand[] | undefined;
  fmt: (v: number) => string;
  axis?: ((v: number) => string) | undefined;
  small?: boolean | undefined;
  /** Lines start afresh in each band: for a price, which steps at a new pricing period. */
  breaks?: boolean | undefined;
  /** UI-PG-042: what its key holds: names with the last year's values (a large figure unless told otherwise), names alone, or no key (a small one). */
  keyed?: "values" | "names" | "none" | undefined;
  /** The least room at the left of the plot, px, for the words of rows under it. */
  gutter?: number | undefined;
}

export type Mark =
  | { k: "rect"; x: number; y: number; w: number; h: number; fill: string; series?: string | undefined }
  | { k: "line"; x1: number; y1: number; x2: number; y2: number; stroke: string; width?: number; dash?: string }
  | { k: "path"; d: string; stroke: string; width: number; dash?: string | undefined; series?: string | undefined; stale?: boolean | undefined }
  | { k: "dot"; x: number; y: number; r: number; fill: string; stale?: boolean | undefined }
  | { k: "text"; x: number; y: number; text: string; size: number; fill: string; anchor: "start" | "middle" | "end"; weight?: number; /** A value of the axis, which stays put where the years slide. */ axis?: boolean };
/** How strongly a stale series is drawn (UI-PG-041). */
export const STALE = 0.4;

/** A drawing and where its years stand, for the guide and for rows lined up under them. */
export interface Drawing {
  w: number; h: number; marks: Mark[];
  left: number; right: number; top: number; foot: number; slot: number;
  x: (i: number) => number; y: (v: number) => number;
}

/** The line under a title: the unit, then what is compared. */
export const subtitle = (p: { sub?: string | undefined; unit?: string | undefined }): string => [p.unit, p.sub].filter(Boolean).join(", ");

const STEPS = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8];
/**
 * UI-PG-020: the value axis from zero, with at most `most` gaps (four or five gridlines), on round steps, going under
 * zero only for values under it. A step whose labels would read alike ("$1m", "$2m", "$2m") is passed over.
 */
export function axisTicks(low: number, high: number, most = 4, label: (v: number) => string = String): number[] {
  const lo = Math.min(0, low), hi = Math.max(0, high);
  if (!(hi - lo > 0)) return [0, 1];
  const gaps = lo < 0 && hi > 0 ? most + 1 : most;
  const made = (step: number) => {
    const down = Math.ceil(-lo / step - 1e-9), up = Math.ceil(hi / step - 1e-9);
    return up + down > gaps ? null : Array.from({ length: up + down + 1 }, (_, i) => Number(((i - down) * step).toPrecision(12)));
  };
  let first: number[] | null = null;
  for (let mag = 10 ** Math.floor(Math.log10((hi - lo) / gaps)), tries = 0; tries < 4; mag *= 10, tries++) for (const s of STEPS) {
    const t = made(s * mag);
    if (!t) continue;
    first ??= t;
    if (new Set(t.map(label)).size === t.length) return t;
  }
  return first ?? [0, hi];
}

/**
 * UI-PG-021: which labels along the years are written when each takes `need` px and a year has `slot`: all of them, or
 * every second, fifth or tenth, counted afresh from the first year of each pricing period, which is kept first and may stand as close as `least`.
 */
export function labelsAt(n: number, slot: number, need: number, starts: readonly number[] = [], least = need): number[] {
  if (slot >= need) return Array.from({ length: n }, (_, i) => i);
  const every = [2, 5, 10, 20, 50].find((s) => s * slot >= need) ?? n;
  const firsts = [...new Set([...(starts.includes(0) ? [] : [0]), ...starts])].filter((i) => i >= 0 && i < n).sort((a, b) => a - b);
  // A lone year before the first period gives way to the period's own first year.
  if (starts.length && !starts.includes(0) && firsts.length > 1 && firsts[1]! * slot < least) firsts.shift();
  const kept: number[] = [];
  for (const s of firsts) if (!kept.length || (s - kept[kept.length - 1]!) * slot >= least) kept.push(s);
  const clear = (i: number) => kept.every((k) => Math.abs(k - i) * slot >= need);
  firsts.forEach((s, k) => { for (let i = s + every; i < (firsts[k + 1] ?? n); i += every) if (clear(i)) kept.push(i); });
  return kept.sort((a, b) => a - b);
}

const sum = (v: readonly (number | null)[]) => v.reduce<number>((a, b) => a + (b ?? 0), 0);
/** UI-PG-022: the parts of a stack, largest over all years first (at the bottom). Ties keep the order given. */
export const stackOrder = <S extends { values: readonly (number | null)[] }>(parts: readonly S[]): S[] => [...parts].sort((a, b) => Math.abs(sum(b.values)) - Math.abs(sum(a.values)));

const isLine = (s: FigSeries) => s.kind === "line" || s.role === "against" || s.role === "trial";
const isPart = (p: FigureData, s: FigSeries) => !isLine(s) && !!p.stacked && (s.role ?? "part") === "part";
/**
 * Each series' colour, by its place among those given, so cutting a figure another way or sorting it repaints nothing. Kept by the
 * series itself, never by its name (UI-PG-061): a scenario may be called what the trial is called.
 */
export function colours(p: FigureData): Map<FigSeries, string> {
  const own = p.series.filter((s) => s.role !== "against" && s.role !== "trial"), one = own.length === 1;
  return new Map(p.series.map((s) => [s, s.color ?? (s.role === "against" ? WARM_GREY : s.role === "trial" ? CAUSE : one ? (isLine(s) ? SERIES.navy : SHOWN_BAR) : /^other$/i.test(s.name) ? WARM_GREY : PART_COLOURS[own.indexOf(s) % PART_COLOURS.length]!)]));
}
/**
 * UI-PG-061: each series' name as it is written in a key, a reading, a table and a download. Two with one name are told apart by
 * what they are: the changes being tried, or the scenario compared with.
 */
export function seriesNames(p: Pick<FigureData, "series">): string[] {
  const twice = new Set(p.series.map((s) => s.name).filter((n, i, all) => all.indexOf(n) !== i));
  return p.series.map((s) => (!twice.has(s.name) ? s.name : s.role === "trial" ? `${s.name} (being tried)` : s.role === "against" ? `${s.name} (compared)` : s.name));
}

const isYear = (s: string) => /^(FY)?\d{4}$/.test(s);
const starts = (p: FigureData) => (p.bands ?? []).map((b) => p.x.findIndex((x) => b.years.includes(x))).filter((i) => i >= 0);
/** The stacked parts' total in each year; null where no part has a figure. */
export function stackTotals(p: FigureData): (number | null)[] | null {
  const parts = p.series.filter((s) => isPart(p, s));
  return parts.length > 1 ? p.x.map((_, i) => (parts.some((s) => typeof s.values[i] === "number") ? parts.reduce((a, s) => a + (s.values[i] ?? 0), 0) : null)) : null;
}

/** UI-PG-024: a name on at most `most` lines of `width` px, shortened only when even those are too few. */
export function wrapName(name: string, width: number, size: number, most = 2, weight = 400): string[] {
  const wide = (t: string) => wordsWidth(shortYears(t), size, weight), lines: string[] = [];
  for (const word of name.split(" ")) {
    const last = lines[lines.length - 1];
    if (last !== undefined && wide(`${last} ${word}`) <= width) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  const cut = (t: string) => { if (wide(t) <= width) return t; while (t.length > 1 && wide(`${t}…`) > width) t = t.slice(0, -1).trimEnd(); return `${t}…`; };
  return (lines.length > most ? [...lines.slice(0, most - 1), lines.slice(most - 1).join(" ")] : lines).map(cut);
}

const n1 = (v: number) => Math.round(v * 10) / 10;
/** A line through its values, lifted where there are none; a value standing alone is a short level across its year. */
function lineOf(values: readonly (number | null)[], runs: readonly { from: number; to: number }[], x: (i: number) => number, y: (v: number) => number, slot: number): string {
  let d = "";
  for (const r of runs) {
    let at: number[] = [];
    const close = () => { d += at.length === 1 ? `M${n1(x(at[0]!) - slot * 0.4)} ${n1(y(values[at[0]!]!))}h${n1(slot * 0.8)}` : at.map((i, k) => `${k ? "L" : "M"}${n1(x(i))} ${n1(y(values[i]!))}`).join(""); at = []; };
    for (let i = r.from; i <= r.to; i++) { if (typeof values[i] === "number") at.push(i); else close(); }
    close();
  }
  return d;
}

/**
 * UI-PG-020 to UI-PG-024: a figure as marks in a box: pricing periods shaded and named over the plot, gridlines on round
 * steps, bars from zero with about a fifth of each year left between them, the stack largest at the bottom, the compared
 * scenario dashed and the trial over the bars. A small figure is the same marks without the axis' numbers, and with only
 * the first and last year named.
 */
export function drawFigure(p: FigureData, w: number, h: number, tint: string = BAND_FILL): Drawing {
  const small = !!p.small, n = p.x.length, label = p.axis ?? p.fmt, marks: Mark[] = [];
  const parts = stackOrder(p.series.filter((s) => isPart(p, s))), singles = p.series.filter((s) => !isLine(s) && !isPart(p, s)), lines = p.series.filter(isLine);
  const colour = colours(p);
  const stacks = p.x.flatMap((_, i) => [1, -1].map((sign) => parts.reduce((a, s) => a + Math.max(0, sign * (s.values[i] ?? 0)), 0) * sign));
  const all = [...stacks, ...[...singles, ...lines].flatMap((s) => s.values)].filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  const low = Math.min(0, ...all), high = Math.max(0, ...all);
  const ticks = axisTicks(low, high, h < 130 && !small ? 3 : 4, small ? String : label);
  let size = small ? 11 : 12;
  const words = (t: string, s = size) => wordsWidth(shortYears(t), s);
  const years = n > 0 && p.x.every(isYear);
  const left = small ? 1 : Math.max(p.gutter ?? 0, Math.ceil(Math.max(...ticks.map((v) => words(label(v))))) + 10);
  let right = w - 1;
  let slot = (right - left) / Math.max(1, n);
  if (!small && years) { const over = words(p.x[n - 1]!) / 2 - slot / 2; if (over > 0) { right -= Math.ceil(over); slot = (right - left) / n; } }
  // Names that are not years are all written, on two or three lines where they need them.
  if (!years && !small && p.x.some((t) => t.split(" ").some((word) => words(word) > slot - 6))) size = 11;
  const names = years || small ? null : p.x.map((t) => wrapName(t, slot - 5, size, 3));
  const top = p.bands?.length ? 21 : small ? 4 : 9, foot = h - (names ? 8 + 14 * Math.max(1, ...names.map((t) => t.length)) : small ? 17 : 23);
  const lo = ticks[0]!, hi = ticks[ticks.length - 1]!;
  const x = (i: number) => left + slot * (i + 0.5), y = (v: number) => foot - ((v - lo) / (hi - lo)) * (foot - top);
  const text = (t: string, tx: number, ty: number, anchor: "start" | "middle" | "end" = "middle", axis = false) => marks.push({ k: "text", x: n1(tx), y: n1(ty), text: t, size, fill: INK.muted, anchor, ...(axis ? { axis } : {}) });

  const bands = (p.bands ?? []).flatMap((b) => { const at = p.x.flatMap((t, i) => (b.years.includes(t) ? [i] : [])); return at.length ? [{ name: b.period, from: at[0]!, to: at[at.length - 1]! }] : []; });
  // Where one period is too narrow for its name ("PSE4"), every period after the first goes by its number ("5").
  const tight = bands.some((b) => words(b.name) + 4 > slot * (b.to - b.from + 1));
  bands.forEach((b, k) => {
    const wide = slot * (b.to - b.from + 1), ends = /^\D+(\d+)$/.exec(b.name)?.[1];
    if (k % 2 === 0) marks.push({ k: "rect", x: n1(x(b.from) - slot / 2), y: top, w: n1(wide), h: n1(foot - top), fill: tint });
    const name = [b.name, ends].find((t, j) => t !== undefined && (j > 0 || k === 0 || !tight) && words(t) + 2 <= wide);
    if (name) text(name, (x(b.from) + x(b.to)) / 2, top - 7);
  });
  for (const v of ticks) {
    if (v !== 0) marks.push({ k: "line", x1: left, x2: n1(right), y1: n1(y(v)), y2: n1(y(v)), stroke: INK.softRule });
    if (!small) text(label(v), left - 8, y(v) + 4, "end", true);
  }
  const wide = slot * 0.8;
  p.x.forEach((_, i) => {
    let up = 0, down = 0;
    const x0 = n1(x(i) - wide / 2), x1 = n1(x(i) + wide / 2);
    for (const s of parts) {
      const v = s.values[i];
      if (!v) continue;
      const from = v > 0 ? up : down;
      if (v > 0) up += v; else down += v;
      const a = y(Math.max(from, from + v)), b = y(Math.min(from, from + v));
      // A hairline of white between the parts, where a part is tall enough to spare it.
      marks.push({ k: "rect", x: x0, y: n1(a), w: n1(x1 - x0), h: n1(Math.max(0.5, b - a - (b - a > 3 ? 1 : 0))), fill: colour.get(s)!, series: s.name });
    }
    singles.forEach((s, k) => {
      const v = s.values[i], each = (x1 - x0) / singles.length;
      if (!v) return;
      marks.push({ k: "rect", x: n1(x0 + each * k), y: n1(y(Math.max(0, v))), w: n1(Math.max(1, each - (singles.length > 1 ? 1 : 0))), h: n1(Math.max(0.5, Math.abs(y(v) - y(0)))), fill: colour.get(s)!, series: s.name });
    });
  });
  marks.push({ k: "line", x1: left, x2: n1(right), y1: n1(y(0)), y2: n1(y(0)), stroke: WARM_GREY });
  // Names stand apart, so a line over them is a level at each, not a path from one to the next.
  const runs = !years ? p.x.map((_, i) => ({ from: i, to: i })) : p.breaks && bands.length ? bands : [{ from: 0, to: n - 1 }], over = parts.length + singles.length > 0;
  const rank = (s: FigSeries) => (s.role === "trial" ? 2 : s.role === "against" ? 0 : 1);
  for (const s of [...lines].sort((a, b) => rank(a) - rank(b))) {
    const trial = s.role === "trial", d = lineOf(s.values, runs, x, y, slot), width = small ? (trial ? 2.5 : 2) : trial ? 3 : s.role === "against" ? 2 : 2.75, color = colour.get(s)!, stale = s.stale || undefined;
    if (!d) continue;
    // Over bars a line has a white edge, so it reads on any colour, the trial's a wide one; among lines alone it is thin, or it would hide one that runs close (UI-PG-040).
    if (over || trial) marks.push({ k: "path", d, stroke: INK.white, width: width + (trial && over ? (small ? 3.5 : 6) : 2.5) });
    marks.push({ k: "path", d, stroke: color, width, dash: s.role === "against" ? "6 4" : undefined, series: s.name, stale });
    if (trial && !small && slot >= 16) s.values.forEach((v, i) => { if (typeof v === "number") marks.push({ k: "dot", x: n1(x(i)), y: n1(y(v)), r: 6.5, fill: INK.white }, { k: "dot", x: n1(x(i)), y: n1(y(v)), r: 4.5, fill: color, stale }); });
  }
  if (!all.length) text("No figures", (left + right) / 2, (top + foot) / 2);
  if (names) names.forEach((t, i) => t.forEach((line, k) => text(line, x(i), foot + 17 + 14 * k)));
  else if (small) { if (n) text(p.x[0]!, left, h - 3, "start"); if (n > 1) text(p.x[n - 1]!, right, h - 3, "end"); }
  else if (n) {
    // Where the periods' first years would touch, every year goes by its last two figures.
    const full = Math.max(...p.x.map((t) => words(t))) + 7, firsts = starts(p), fit = labelsAt(n, slot, full, firsts), short = firsts.some((i) => !fit.includes(i));
    if (short) size = 11;
    for (const i of short ? labelsAt(n, slot, words("28") + 5, firsts, words("28") + 1.5) : fit) text(short ? p.x[i]!.slice(-2) : p.x[i]!, x(i), foot + 17);
  }
  return { w, h, marks, left, right, top, foot, slot, x, y };
}

export interface KeyItem {
  /** UI-PG-061: which series it is, by its place among the figure's; -1 for a stack's total. */
  series: number;
  name: string;
  /** How its swatch is drawn: a box for bars, a line, a dashed line for the compared scenario, a line with a dot for the trial. */
  mark: "box" | "line" | "dash" | "dot" | "none";
  color: string;
  value: number | null;
  /** The last year with a value, where that is not the key's own. */
  at?: string | undefined;
}
/** UI-PG-023: the key under the plot: each series with its value in the last year that has one, largest part first, then the total. Over names, which have no last year, or where asked for names alone, it only names them. */
export function figureKey(p: FigureData): { at: string | null; items: KeyItem[] } {
  const colour = colours(p), last = (v: readonly (number | null)[]) => { let i = v.length - 1; while (i >= 0 && typeof v[i] !== "number") i--; return i; };
  const at = p.keyed !== "names" && p.x.every(isYear) ? Math.max(-1, ...p.series.map((s) => last(s.values))) : -1;
  const names = seriesNames(p), place = new Map(p.series.map((s, k) => [s, k]));
  const item = (s: FigSeries): KeyItem => { const i = last(s.values); return { series: place.get(s)!, name: names[place.get(s)!]!, mark: s.role === "against" ? "dash" : s.role === "trial" ? "dot" : isLine(s) ? "line" : "box", color: colour.get(s)!, value: i < 0 || at < 0 ? null : s.values[i]!, at: i >= 0 && at >= 0 && i !== at ? p.x[i] : undefined }; };
  const parts = stackOrder(p.series.filter((s) => isPart(p, s))), totals = stackTotals(p);
  return { at: at < 0 ? null : p.x[at]!, items: [...parts, ...p.series.filter((s) => !isPart(p, s) && !isLine(s))].map(item).concat(totals ? [{ series: -1, name: "Total", mark: "none", color: INK.offBlack, value: at < 0 ? null : totals[at]! }] : [], p.series.filter(isLine).map(item)) };
}

/** UI-PG-025: what the guide says at one year: every series in the order it stands in the plot, a stack from its top down, with its total. */
export function readAt(p: FigureData, i: number): KeyItem[] {
  const { items } = figureKey(p), part = (k: KeyItem) => k.series >= 0 && isPart(p, p.series[k.series]!), totals = stackTotals(p);
  const value = (k: KeyItem): KeyItem => ({ ...k, at: undefined, value: k.series < 0 ? totals?.[i] ?? null : p.series[k.series]!.values[i] ?? null });
  return [...items.filter(part).reverse(), ...items.filter((k) => !part(k))].map(value);
}

export interface FigureTable {
  title: string;
  sub: string;
  unit: string;
  head: readonly string[];
  rows: readonly { name: string; values: readonly (number | null)[]; total?: boolean | undefined }[];
  /** What the first column holds, where it is not the unit the other columns are in. */
  first?: string | undefined;
}
/** UI-PG-026: a figure's numbers as a row for each series and a column for each year, with a total for a stack. */
export function figureTable(p: FigureData): FigureTable {
  const totals = stackTotals(p), parts = stackOrder(p.series.filter((s) => isPart(p, s))), rest = p.series.filter((s) => !isPart(p, s));
  const names = seriesNames(p), row = (s: FigSeries) => ({ name: names[p.series.indexOf(s)]!, values: p.x.map((_, i) => s.values[i] ?? null) });
  return { title: p.title, sub: p.sub ?? "", unit: p.unit ?? "", head: p.x, rows: [...parts.map(row), ...(totals ? [{ name: "Total", values: totals, total: true }] : []), ...rest.map(row)] };
}
/**
 * UI-PG-026, UI-PG-056: a table as CSV: names in full, figures to twelve places without the crumbs of adding up, nothing where there is
 * none. Over the table, a line each, what it is: its title, its unit and what is compared, and where it came from.
 */
export function tableCsv(t: FigureTable, source = ""): string {
  // A name a spreadsheet would run as a formula is kept as words.
  const cell = (s: string) => { const safe = /^[=+@\t]|^-(?![\d.])/.test(s) ? `'${s}` : s; return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };
  const over = [t.title, subtitle(t), source].filter(Boolean).map((line) => [line]);
  return [...over, ...(over.length ? [[]] : []), [t.first ?? (t.unit || t.title), ...t.head], ...t.rows.map((r) => [r.name, ...r.values.map((v) => (v === null ? "" : String(Number(v.toPrecision(12)))))])].map((r) => r.map(cell).join(",")).join("\n") + "\n";
}

/** A figure with its sign always written: "+$1.29", "−$0.50", and neither for one that shows as nothing. */
export const signed = (v: number, fmt: (v: number) => string): string => { const size = fmt(Math.abs(v)); return size === fmt(0) ? size : `${v > 0 ? "+" : "−"}${size}`; };

/** Dollars with the minus before the sign: `dollars(2)` for a price ("−$3.20"), and `dollarTick` for an axis ("$7.50", "$10"). */
export const dollars = (places: number) => (v: number): string => {
  const d = rounded(v, places), [whole, part] = d.abs().toFixed(places).split(".");
  return `${d.isNegative() && !d.isZero() ? "−" : ""}$${whole!.replace(/\B(?=(\d{3})+$)/g, ",")}${part ? `.${part}` : ""}`;
};
/**
 * UI-PG-060: a figure to so many places, a half rounding away from nothing, taken from the figure as it is written in decimal, so
 * no browser and no two places on a page round the same figure two ways.
 */
const rounded = (v: number, places: number): Decimal => (Number.isFinite(v) ? new Decimal(String(v)).toDecimalPlaces(places, Decimal.ROUND_HALF_UP) : new Decimal(0));
/** UI-PG-060: a price as whole cents: the one conversion every price on the pages goes through. */
export const centsOf = (v: number): number => rounded(v, 2).times(100).toNumber() + 0;
/** UI-PG-060: a price as it is written, a number to the cent. */
export const toCent = (v: number): number => centsOf(v) / 100;
export const dollarTick = (v: number): string => dollars(Number.isInteger(v) ? 0 : 2)(v);

export interface StepsData {
  title: string;
  sub?: string | undefined;
  unit?: string | undefined;
  from: { name: string; value: number };
  steps: readonly { name: string; value: number; onOpen?: (() => void) | undefined }[];
  to: { name: string; value: number };
  fmt: (v: number) => string;
  small?: boolean | undefined;
}
export interface StepsDrawing { marks: Mark[]; w: number; h: number; side: boolean; boxes: { x: number; y: number; w: number; h: number }[] }
/** Steps lie on their side where a column would be too narrow for its name. */
export const stepsLieDown = (p: StepsData, w: number): boolean => !p.small && (w < 520 || w / (p.steps.length + 2) < 78);
/** UI-PG-027: a waterfall: totals from zero in navy, each step from where the last ended, up in ochre and down in teal. */
export function drawSteps(p: StepsData, w: number, h: number): StepsDrawing {
  const marks: Mark[] = [], side = stepsLieDown(p, w), size = 12;
  let run = p.from.value;
  const cols = [{ name: p.from.name, a: 0, b: p.from.value, total: true, label: p.fmt(p.from.value), open: false },
    ...p.steps.map((s) => { const a = run; run += s.value; return { name: s.name, a, b: run, total: false, label: signed(s.value, p.fmt), open: !!s.onOpen }; }),
    { name: p.to.name, a: 0, b: p.to.value, total: true, label: p.fmt(p.to.value), open: false }];
  const low = Math.min(0, ...cols.map((c) => c.b)), high = Math.max(0, ...cols.map((c) => c.b)), n = cols.length;
  // With no steps between them the two ends have nothing to join (UI-PG-027).
  const joined = p.steps.length > 0;
  const fill = (c: (typeof cols)[number]) => (c.total ? SERIES.navy : p.fmt(Math.abs(c.b - c.a)) === p.fmt(0) ? WARM_GREY : c.b >= c.a ? UP : DOWN), ends = (c: (typeof cols)[number]) => [Math.min(c.a, c.b), Math.max(c.a, c.b)] as const;
  const text = (t: string, x: number, y: number, anchor: "start" | "middle" | "end", o: { fill?: string; weight?: number; size?: number } = {}) => marks.push({ k: "text", x: n1(x), y: n1(y), text: t, size: o.size ?? size, fill: o.fill ?? INK.body, anchor, ...(o.weight ? { weight: o.weight } : {}) });
  const boxes: StepsDrawing["boxes"] = [];
  if (side) {
    const each = h / n, room = Math.min(w * 0.38, 190), names = cols.map((c) => wrapName(c.name, room, 13, 2, c.total ? 600 : 400));
    const left = Math.ceil(Math.max(...names.flat().map((t) => wordsWidth(shortYears(t), 13, 600)))) + 12, right = w - Math.ceil(Math.max(...cols.map((c) => wordsWidth(c.label, 14, 600)))) - 12;
    const x = (v: number) => left + ((v - low) / (high - low || 1)) * (right - left), tall = Math.min(24, each * 0.58);
    cols.forEach((c, i) => {
      const mid = each * (i + 0.5), [lo, hi] = ends(c);
      names[i]!.forEach((t, k, all) => text(t, 0, mid + 4.5 + (k - (all.length - 1) / 2) * 15, "start", { size: 13, ...(c.open ? { fill: EFFECT } : {}), ...(c.total || c.open ? { weight: 600 } : {}) }));
      marks.push({ k: "rect", x: n1(x(lo)), y: n1(mid - tall / 2), w: n1(Math.max(1.5, x(hi) - x(lo))), h: n1(tall), fill: fill(c) });
      if (joined && i < n - 1) marks.push({ k: "line", x1: n1(x(c.b)), x2: n1(x(c.b)), y1: n1(mid + tall / 2), y2: n1(mid + each - tall / 2), stroke: WARM_GREY });
      text(c.label, w - 1, mid + 5, "end", { weight: 600, size: 14, fill: INK.offBlack });
      boxes.push({ x: 0, y: each * i, w, h: each });
    });
    return { marks, w, h, side, boxes };
  }
  const each = w / n, wide = Math.min(each * 0.8, 150), names = cols.map((c) => wrapName(c.name, each - 10, 13, 3, c.total ? 600 : 400));
  const top = p.small ? 16 : 26, foot = h - (p.small ? 17 : 10 + 16 * Math.max(...names.map((t) => t.length)) + (low < 0 ? 20 : 0)), number = p.small ? 11 : Math.min(17, Math.max(12, each * 0.13));
  const y = (v: number) => foot - ((v - low) / (high - low || 1)) * (foot - top), x = (i: number) => each * (i + 0.5);
  cols.forEach((c, i) => {
    const [lo, hi] = ends(c);
    marks.push({ k: "rect", x: n1(x(i) - wide / 2), y: n1(y(hi)), w: n1(wide), h: n1(Math.max(1.5, y(lo) - y(hi))), fill: fill(c) });
    if (joined && i < n - 1) marks.push({ k: "line", x1: n1(x(i) + wide / 2), x2: n1(x(i + 1) - wide / 2), y1: n1(y(c.b)), y2: n1(y(c.b)), stroke: WARM_GREY });
    if (!p.small || c.total) text(c.label, x(i), y(hi) - 7, "middle", { weight: 600, size: number, fill: INK.offBlack });
    if (!p.small) names[i]!.forEach((t, k) => text(t, x(i), h - 16 * Math.max(...names.map((m) => m.length)) + 8 + 16 * k, "middle", { size: 13, ...(c.open ? { fill: EFFECT } : {}), ...(c.total || c.open ? { weight: 600 } : {}) }));
    boxes.push({ x: each * i, y: 0, w: each, h });
  });
  if (p.small) { text(p.from.name, 1, h - 3, "start", { size: 11, fill: INK.muted }); text(p.to.name, w - 1, h - 3, "end", { size: 11, fill: INK.muted }); }
  marks.push({ k: "line", x1: 0, x2: w, y1: n1(y(0)), y2: n1(y(0)), stroke: WARM_GREY });
  return { marks, w, h, side, boxes };
}
/** UI-PG-026, 027: the steps as a table of one column. */
export const stepsTable = (p: StepsData): FigureTable => ({ title: p.title, sub: p.sub ?? "", unit: p.unit ?? "", first: "Item", head: [p.unit || "Value"], rows: [{ name: p.from.name, values: [p.from.value], total: true }, ...p.steps.map((s) => ({ name: s.name, values: [s.value] })), { name: p.to.name, values: [p.to.value], total: true }] });

/** UI-PG-030: a typed step: "5", "5%", "+5", "-5", "−5", "2 years"; null for anything else. */
export function readStep(text: string): number | null {
  const t = text.trim().replace(/[−–]/g, "-").replace(/\s*(%|[a-z]+)$/i, "").replace(/^([+-])\s+/, "$1");
  return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : null;
}
/** UI-PG-030: a step as it is written: signed unless zero or told otherwise, the unit after it, one year in the singular. */
export function stepText(v: number, unit = "", step = 1, signs = true): string {
  const places = Math.max(...[step, v].map((n) => (String(Number(n.toFixed(4))).split(".")[1] ?? "").length)), size = Math.abs(v).toFixed(places);
  const sign = Number(size) === 0 ? "" : v > 0 ? (signs ? "+" : "") : "−";
  return `${sign}${size}${unit === "%" ? "%" : unit ? ` ${Number(size) === 1 ? unit.replace(/s$/, "") : unit}` : ""}`;
}
/** UI-PG-030: a value moved, held between its ends, without the crumbs of adding tenths. */
export const heldStep = (v: number, min = -Infinity, max = Infinity): number => Math.min(max, Math.max(min, Number(v.toFixed(6))));

/** UI-PG-033: rows in the order of one column, blanks last whichever way; rows that tie keep their place. */
export function sortRows<Row>(rows: readonly Row[], of: ((row: Row) => number | string | null) | undefined, down: boolean): Row[] {
  if (!of) return [...rows];
  const blank = (v: number | string | null) => v === null || v === "" || Number.isNaN(v);
  return rows.map((row) => ({ row, v: of(row) })).sort((a, b) => Number(blank(a.v)) - Number(blank(b.v)) || (blank(a.v) ? 0 : (typeof a.v === "number" && typeof b.v === "number" ? a.v - b.v : String(a.v).localeCompare(String(b.v), "en", { numeric: true })) * (down ? -1 : 1))).map((r) => r.row);
}

export type TableLine<Row> =
  | { kind: "group"; group: string; rows: readonly Row[]; open: boolean }
  | { kind: "row"; row: Row; group: string | null }
  | { kind: "rest"; group: string; rows: readonly Row[]; open: boolean };
/**
 * UI-PG-034: a table's lines: each group's heading, then its rows unless it is folded, then one line for its smaller rows,
 * which follow when it is opened. Groups keep the order their first row comes in; `rows` are already in order.
 */
export function tableLines<Row>(rows: readonly Row[], group?: { of: (row: Row) => string; rest?: ((row: Row) => boolean) | undefined } | undefined, folded: ReadonlySet<string> = new Set(), opened: ReadonlySet<string> = new Set(), order: readonly Row[] = rows): TableLine<Row>[] {
  if (!group) return rows.map((row) => ({ kind: "row", row, group: null }));
  return [...new Set(order.map(group.of))].flatMap((name): TableLine<Row>[] => {
    const mine = rows.filter((r) => group.of(r) === name), open = !folded.has(name), small = group.rest ? mine.filter(group.rest) : [];
    // One smaller row, or a group of nothing else, is not worth a fold of its own.
    const rest = small.length > 1 && small.length < mine.length ? small : [], full = opened.has(name);
    const row = (r: Row): TableLine<Row> => ({ kind: "row", row: r, group: name });
    return [{ kind: "group", group: name, rows: mine, open }, ...(open ? [...mine.filter((r) => !rest.includes(r)).map(row), ...(rest.length ? [{ kind: "rest" as const, group: name, rows: rest, open: full }, ...(full ? rest.map(row) : [])] : [])] : [])];
  });
}

export interface ReceiptRow {
  name: string;
  /** The pricing word, in brackets after the plain name. */
  term?: string | undefined;
  /** What it adds. A `less` row may be given as a size or already negative. */
  value: number;
  against?: number | null | undefined;
  less?: boolean | undefined;
  color?: string | undefined;
  onOpen?: (() => void) | undefined;
  /** The page it opens, written at the row's end. */
  page?: string | undefined;
}
/** UI-PG-035: what a receipt's row adds to the total: below zero for one that is taken off. */
export const receiptAmount = (r: Pick<ReceiptRow, "less">, v: number): number => (r.less && v > 0 ? -v : v);
/** UI-PG-035: one scale for every row: where zero stands (0 to 1 of the width) and how long a bar is. */
export function receiptScale(rows: readonly ReceiptRow[]): { zero: number; of: (v: number) => number } {
  const all = rows.flatMap((r) => [receiptAmount(r, r.value), ...(typeof r.against === "number" ? [receiptAmount(r, r.against)] : [])]);
  const low = Math.min(0, ...all), high = Math.max(0, ...all), span = high - low || 1;
  return { zero: -low / span, of: (v) => Math.abs(v) / span };
}

/** A receipt's amounts: what its rows, its picture and its table are made from. */
export interface ReceiptData {
  rows: readonly ReceiptRow[];
  fmt: (v: number) => string;
  total?: { name: string; value: number; against?: number | null | undefined } | undefined;
  /** The two scenarios' names, over their columns. */
  shown?: string | undefined;
  against?: string | undefined;
}
/** Whether a receipt has a column for the compared scenario. */
export const receiptPair = (p: ReceiptData): boolean => p.against !== undefined || p.rows.some((r) => r.against !== undefined);
const named = (r: ReceiptRow) => (r.term ? `${r.name} (${r.term})` : r.name);
/** UI-PG-043: a receipt's numbers as a table: a row for each part, signed, then the total. */
export function receiptTable(p: ReceiptData & { title: string; sub?: string | undefined; unit?: string | undefined }): FigureTable {
  const two = receiptPair(p), line = (name: string, a: number, b: number | null | undefined, total?: true) => ({ name, values: two ? [a, b ?? null] : [a], ...(total ? { total } : {}) });
  return {
    title: p.title, sub: p.sub ?? "", unit: p.unit ?? "", head: two ? [p.shown ?? "", p.against ?? ""] : [p.shown ?? (p.unit || "Value")],
    rows: [...p.rows.map((r) => line(named(r), receiptAmount(r, r.value), typeof r.against === "number" ? receiptAmount(r, r.against) : null)), ...(p.total ? [line(p.total.name, p.total.value, p.total.against, true)] : [])],
  };
}
/** UI-PG-043: a receipt as marks, for a picture: on each line a name, a bar from zero, the figure and the compared one. */
export function drawReceipt(p: ReceiptData, w: number, h: number): Mark[] {
  const marks: Mark[] = [], two = receiptPair(p), lines = [...p.rows, ...(p.total ? [{ ...p.total, term: undefined }] : [])], top = p.shown || p.against ? 26 : 4, each = (h - top) / Math.max(1, lines.length);
  const names = lines.map((r) => wrapName(named(r), 300, 15, 2, r === lines[p.rows.length] ? 600 : 400)), left = Math.ceil(Math.max(0, ...names.flat().map((t) => wordsWidth(shortYears(t), 15, 600)))) + 18, right = w - (two ? 230 : 115);
  const scale = receiptScale(p.rows), zero = left + scale.zero * (right - left), long = (v: number) => scale.of(v) * (right - left);
  const put = (t: string, x: number, y: number, o: { size?: number; weight?: number; fill?: string; anchor?: "start" | "end" } = {}) => marks.push({ k: "text", text: t, x: n1(x), y: n1(y), size: o.size ?? 15, fill: o.fill ?? INK.offBlack, anchor: o.anchor ?? "end", ...(o.weight ? { weight: o.weight } : {}) });
  const first = two ? w - 120 : w;
  if (p.shown) put(wrapName(p.shown, 108, 12, 1)[0] ?? "", first, 14, { size: 12, fill: INK.muted });
  if (two && p.against) put(wrapName(p.against, 108, 12, 1)[0] ?? "", w, 14, { size: 12, fill: INK.muted });
  lines.forEach((r, i) => {
    const part = p.rows[i], y = top + each * i, mid = y + each / 2, v = part ? receiptAmount(part, part.value) : r.value, a = typeof r.against === "number" ? (part ? receiptAmount(part, r.against) : r.against) : null;
    marks.push({ k: "line", x1: 0, x2: w, y1: n1(y), y2: n1(y), stroke: part ? INK.softRule : SERIES.navy, width: part ? 1 : 2 });
    names[i]!.forEach((t, k, all) => put(t, 0, mid + 5 + (k - (all.length - 1) / 2) * 18, { anchor: "start", ...(part ? {} : { weight: 600 }) }));
    if (part) {
      const tall = Math.min(18, each * 0.4);
      marks.push({ k: "rect", x: n1(v < 0 ? zero - long(v) : zero), y: n1(mid - tall / 2), w: n1(Math.max(1, long(v))), h: n1(tall), fill: part.color ?? SERIES.navy });
      if (a) marks.push({ k: "line", x1: n1(a < 0 ? zero - long(a) : zero), x2: n1(a < 0 ? zero : zero + long(a)), y1: n1(mid + tall / 2 + 4), y2: n1(mid + tall / 2 + 4), stroke: WARM_GREY, width: 2, dash: "6 4" });
    }
    put(taken(v, p.fmt), first, mid + 6, { size: 17, weight: 600 });
    if (two) put(a === null ? "–" : taken(a, p.fmt), w, mid + 6, { fill: INK.muted });
  });
  return marks;
}
/** A receipt's figure with its minus before the sign. */
export const taken = (v: number, fmt: (v: number) => string): string => (v < 0 ? `−${fmt(-v)}` : fmt(v));

/** UI-PG-036: the order of a stage once a figure is picked: it takes the large spot and the one there takes its place; the page's own main figure puts all back. */
export function swapped(order: readonly string[], pick: string, home: readonly string[]): string[] {
  if (pick === home[0]) return [...home];
  const at = order.indexOf(pick);
  return at < 1 ? [...order] : order.map((id, i) => (i === 0 ? pick : i === at ? order[0]! : id));
}

/** The type a picture's words are set in. */
export const PICTURE_FONTS = FONTS;
