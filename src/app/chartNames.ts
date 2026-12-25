/**
 * Chart names (UI-CNAME-001 to 004): a short name for each scenario and input version, drawn on charts and their
 * legends in place of the full one. A name is typed in the `Chart name` column of the pricings or versions file; left
 * blank, the full name is shortened by whole words. Tables, lists and downloads keep the full name. Pure.
 */
import { CHART_NAME_COLUMN, PRICINGS } from "../calc/pricings.js";
import type { ModelState } from "../contracts/state.js";
import type { Table } from "../contracts/table.js";
import type { AppState, Edit, Source } from "../state/app.js";
import { setColumn } from "./pricings.js";
import { shortNames } from "./shortNames.js";

/** The longest name made automatically, in characters. */
export const CHART_NAME_CHARS = 24;

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
/** Words a short name does not end on. */
const JOINER = /^(and|or|of|the|a|an|with|without|for|to|in|on|at|from|by|plus|less|then|&|\+|-|–|—|\/)$/i;
const tidy = (words: readonly string[]) => {
  const w = [...words];
  while (w.length > 1 && JOINER.test(w[w.length - 1]!)) w.pop();
  return w.join(" ").replace(/[,;:(]+$/, "");
};
/** As many of the first words as fit; "" when the first does not. */
function lead(words: readonly string[], chars: number): string {
  let n = 0, used = -1;
  while (n < words.length && used + 1 + words[n]!.length <= chars) used += 1 + words[n++]!.length;
  return n ? tidy(words.slice(0, n)) : "";
}

/**
 * A short form of every name (UI-CNAME-002): without what stands before ": " and, where still long, without a bracket
 * at the end, then its first words, then the words that set it apart from names starting alike, then its first and
 * last words. The first form no other name shares is taken; a name with none stays whole. Never cut inside a word.
 */
export function autoNames(names: readonly string[], taken: Iterable<string> = []): Map<string, string> {
  const all = [...new Set(names)];
  const cut = shortNames(all);
  const words = new Map(all.map((n) => [n, cut(n).replace(/\s*\([^()]*\)$/, "").split(/\s+/).filter(Boolean)]));
  const alike = (n: string) => {
    const own = words.get(n)!, first = lead(own, CHART_NAME_CHARS);
    const group = all.filter((m) => lead(words.get(m)!, CHART_NAME_CHARS) === first).map((m) => words.get(m)!);
    let k = 0;
    while (group.length > 1 && k < own.length - 1 && group.every((g) => g[k] === own[k])) k++;
    return own.slice(k);
  };
  const forms: ((n: string) => string)[] = [
    cut,
    (n) => words.get(n)!.join(" "),
    (n) => lead(words.get(n)!, CHART_NAME_CHARS),
    (n) => lead(alike(n), CHART_NAME_CHARS),
    (n) => {
      const w = words.get(n)!, last = w[w.length - 1] ?? "";
      const start = lead(w.slice(0, -1), CHART_NAME_CHARS - last.length - 1);
      return start ? `${start} ${last}` : "";
    },
  ];
  const out = new Map<string, string>();
  const used = new Set(taken);
  for (const form of forms) {
    const made = all.filter((n) => !out.has(n)).map((n) => [n, form(n)] as const);
    const times = new Map<string, number>();
    for (const [, s] of made) times.set(s, (times.get(s) ?? 0) + 1);
    for (const [n, s] of made) {
      if (!s || s.length > CHART_NAME_CHARS || times.get(s)! > 1 || used.has(s) || (s !== n && all.includes(s))) continue;
      out.set(n, s);
    }
    for (const s of out.values()) used.add(s);
  }
  for (const n of all) if (!out.has(n)) out.set(n, n);
  return out;
}

/** A scenario or input version with its chart name: as typed ("" when blank) and as drawn. */
export interface ChartNameLine {
  name: string;
  kind: "scenario" | "version";
  typed: string;
  auto: string;
}

/** The names of one file with what is typed for each; a chart name given twice counts for the first alone. */
function linesOf(kind: ChartNameLine["kind"], names: readonly string[], typedFor: (name: string) => string): ChartNameLine[] {
  const seen = new Set<string>();
  const typed = new Map<string, string>();
  for (const n of names) {
    const t = typedFor(n);
    if (!t || seen.has(t) || (t !== n && names.includes(t))) continue;
    seen.add(t);
    typed.set(n, t);
  }
  const auto = autoNames(names, seen);
  return names.map((name) => ({ name, kind, typed: typed.get(name) ?? "", auto: auto.get(name)! }));
}

const column = (t: Table | undefined, key: string) => new Map((t?.rows ?? []).map((r) => [text(r[key]), text(r[CHART_NAME_COLUMN])]));

/**
 * Every scenario, then every input version not of the same name as one (UI-CNAME-001): a name used for both is one
 * line, typed on the pricings file first.
 */
export function chartNameLines(raw: ModelState): ChartNameLine[] {
  const pricings = column(raw.datasets[PRICINGS], "Pricing"), versions = column(raw.datasets.versions, "Version");
  const names = [...pricings.keys()].filter(Boolean);
  return [
    ...linesOf("scenario", names, (n) => pricings.get(n) || versions.get(n) || ""),
    ...linesOf("version", [...versions.keys()].filter((v) => v && !pricings.has(v)), (n) => versions.get(n) ?? ""),
  ];
}

export interface ChartNames {
  /** The chart name of a scenario or version; any other words unchanged. */
  of: (name: string) => string;
  /** Words with every scenario and version named in them by its chart name ("Terminal (Major redevelopment)"). */
  words: (text: string) => string;
  /** A title, where a name is changed only where it stands on its own ("Prices: Major"), so a typed sentence is not. */
  title: (text: string) => string;
}

export const FULL_NAMES: ChartNames = { of: (n) => n, words: (t) => t, title: (t) => t };

export function chartNamesOf(lines: readonly ChartNameLine[]): ChartNames {
  const map = new Map(lines.map((l) => [l.name, l.typed || l.auto]));
  if (![...map].some(([a, b]) => a !== b)) return FULL_NAMES;
  // The longest first, so a name inside a longer one is left to the longer one.
  const any = [...map.keys()].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const inside = new RegExp(`(?<![\\p{L}\\p{N}])(?:${any})(?![\\p{L}\\p{N}])`, "gu");
  const alone = new RegExp(`(?<=^|: |, |\\(|· |– |\\b(?:vs|less|with|to|from) )(?:${any})(?=$|[),:]| ·| –| (?:vs|less|compared|to)\\b)`, "gu");
  const swap = (re: RegExp) => (t: string) => t.replace(re, (n) => map.get(n) ?? n);
  return { of: (n) => map.get(n) ?? n, words: swap(inside), title: swap(alone) };
}

type Loose = Record<string, unknown>;
type Words = (...args: unknown[]) => unknown;

/** The words of a chart's legend for its series: two that would read the same stay whole. */
function legendWords(series: readonly string[], names: ChartNames, own: ReadonlySet<string>): (n: string) => string {
  const word = (n: string) => (own.has(n) ? n : names.words(n));
  const times = new Map<string, number>();
  for (const n of new Set(series)) times.set(word(n), (times.get(word(n)) ?? 0) + 1);
  return (n) => ((times.get(word(n)) ?? 1) > 1 ? n : word(n));
}

/** The chart names of a drawn chart's series, for a chart made from it (the pack's PowerPoint charts). */
export const chartWords = (option: unknown, names: ChartNames, own: ReadonlySet<string> = new Set()): ((n: string) => string) =>
  names === FULL_NAMES ? (n) => n : legendWords((((option as Loose).series ?? []) as Loose[]).map((s) => String(s.name ?? "")), names, own);

/**
 * A chart's option drawn with chart names (UI-CNAME-003): its title, subtitle, legend, category labels and value
 * labels. Series and categories keep their full names, so the tooltip, the legend on hover and the downloads read in
 * full. `own` are series that are not versions (an asset class called the same as one), left alone.
 */
export function withChartNames<T>(option: T, names: ChartNames, own: ReadonlySet<string> = new Set()): T {
  if (names === FULL_NAMES) return option;
  const o = option as Loose;
  const title = o.title as Loose | undefined, legend = o.legend as Loose | undefined;
  const series = (Array.isArray(o.series) ? o.series : []) as Loose[];
  const inLegend = chartWords(o, names, own);
  const said = (f: unknown, word: (s: string) => string) => (typeof f === "function" ? (...a: unknown[]) => { const v = (f as Words)(...a); return typeof v === "string" ? word(v) : v; } : f);
  const axis = (a: unknown): unknown => {
    if (Array.isArray(a)) return a.map(axis);
    const x = a as Loose | undefined;
    if (x?.type !== "category") return a;
    const label = (x.axisLabel ?? {}) as Loose;
    const word = legendWords(((x.data ?? []) as unknown[]).map(String), names, own);
    return { ...x, axisLabel: { ...label, formatter: typeof label.formatter === "function" ? said(label.formatter, word) : typeof label.formatter === "string" ? label.formatter : (v: unknown) => word(String(v)) } };
  };
  const labelled = (s: Loose, key: string) => {
    const l = s[key] as Loose | undefined;
    return typeof l?.formatter === "function" ? { [key]: { ...l, formatter: said(l.formatter, names.words) } } : {};
  };
  return {
    ...o,
    ...(title ? { title: { ...title, ...(typeof title.text === "string" ? { text: names.title(title.text) } : {}), ...(typeof title.subtext === "string" ? { subtext: names.words(title.subtext) } : {}) } } : {}),
    ...(legend ? { legend: { ...legend, formatter: typeof legend.formatter === "function" ? said(legend.formatter, inLegend) : inLegend, tooltip: { show: true } } } : {}),
    ...(o.xAxis ? { xAxis: axis(o.xAxis) } : {}),
    ...(o.yAxis ? { yAxis: axis(o.yAxis) } : {}),
    ...(series.length ? { series: series.map((s) => ({ ...s, ...labelled(s, "label"), ...labelled(s, "endLabel") })) } : {}),
  } as T;
}

/**
 * Give a scenario or input version a chart name (UI-CNAME-001), or none when blank, in its file's Chart name column
 * (added when missing), as one undo step. One already used by another line of its kind is refused.
 */
export function chartNameEdits(state: AppState, raw: ModelState, name: string, chartName: string): Edit[] {
  const to = chartName.trim();
  const lines = chartNameLines(raw);
  const line = lines.find((l) => l.name === name);
  if (!line) throw new Error(`No scenario or version called "${name}"`);
  if (to === line.typed) return [];
  const other = to ? lines.find((l) => l.kind === line.kind && l.name !== name && (l.name === to || l.typed === to)) : undefined;
  if (other) throw new Error(`"${to}" is already the name of ${other.name === to ? "another" : other.name}`);
  const edits: Edit[] = [];
  const write = (dataset: string, key: string, value: string) => {
    const src: Source | undefined = state.sources[dataset];
    const header = (src?.raw[0] ?? []).map((h) => h.trim());
    const row = src ? src.raw.findIndex((r, i) => i > 0 && (r[header.indexOf(key)] ?? "").trim() === name) : -1;
    // Nothing to clear where the file has no such row or no chart names.
    if (!src || row < 1 || (!value && !header.includes(CHART_NAME_COLUMN))) return;
    edits.push({ kind: "removeSource", dataset }, { kind: "addSource", dataset, source: setColumn(src, row, CHART_NAME_COLUMN, value) });
  };
  if (line.kind === "scenario") write(PRICINGS, "Pricing", to);
  // A version of a scenario's name has no line of its own, so a name of its own would come back on clearing.
  if (line.kind === "version") write("versions", "Version", to);
  else if (!to) write("versions", "Version", "");
  return edits;
}
