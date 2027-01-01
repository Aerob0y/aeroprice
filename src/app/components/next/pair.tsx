/**
 * The two charts of a page, lined up (UI-NEXT-021). Each chart says what it needs: its years, the room over its plot for a
 * title, the room under it for a key, and its gridlines above and below zero. Side by side, both are drawn with the larger
 * of each, so titles, period names, plots, zero lines, years and keys sit at the same heights.
 */
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { FONTS } from "../../theme.js";

export interface PairNeeds {
  /** The financial years along the chart; null for a chart by something else. */
  years: readonly string[] | null;
  /** From the top of the chart to the top of its plot, and from the foot of its year labels to its own foot (px). */
  top: number;
  key: number;
  /** The lowest and highest value on its axis, zero between them; null for a chart with no single value axis from zero. */
  span: { low: number; high: number } | null;
  /** The chart's height, from a chart that sets its own. */
  height?: number;
  /** The size its title fits at (px); both titles take the smaller. */
  size?: number;
}

export interface PairShared {
  years: string[] | null;
  top: number;
  key: number;
  /** Gridlines above and below zero. */
  lines: { up: number; down: number } | null;
  height: number | null;
  size: number | null;
}

/** A chart that would fill less of its plot than this keeps its own gridlines, and so does the one beside it. */
const LEAST_FILLED = 0.45;

/**
 * A chart's own share of the gridlines: one with nothing below zero starts at zero, at the foot of its plot, on the same
 * lines as a chart beside it that goes below (UI-NEXT-021).
 */
export const linesOf = (low: number, lines: { up: number; down: number }): { up: number; down: number } => (low >= 0 && lines.up ? { up: lines.up + lines.down, down: 0 } : lines);

/** The gridlines above and below zero that leave two charts the fullest, each on a round step of its own. */
export function sharedLines(spans: readonly { low: number; high: number }[]): { up: number; down: number } | null {
  const below = spans.some((s) => s.low < 0), above = spans.some((s) => s.high > 0);
  let best: { up: number; down: number } | null = null, most = LEAST_FILLED;
  for (let up = above ? 1 : 0; up <= (above ? 7 : 0); up++) for (let down = below ? 1 : 0; down <= (below ? 7 : 0); down++) {
    if (up + down < 3 || up + down > 7) continue;
    const filled = Math.min(...spans.map((s) => (s.high - s.low) / (sharedStep(s.low, s.high, linesOf(s.low, { up, down })) * (up + down))));
    if (filled > most + 1e-9) { most = filled; best = { up, down }; }
  }
  return best;
}

/** What both charts are drawn with; `fixed` are years the reader chose, which then hold for both. */
export function sharedNeeds(needs: readonly PairNeeds[], fixed: readonly string[] | null = null): PairShared {
  const by = needs.flatMap((n) => (n.years ? [n.years] : []));
  return {
    years: !by.length ? null : fixed ? [...fixed] : [...new Set(by.flat())].sort(),
    top: Math.max(0, ...needs.map((n) => n.top)),
    key: Math.max(0, ...needs.map((n) => n.key)),
    lines: needs.length > 1 && needs.every((n) => n.span) ? sharedLines(needs.map((n) => n.span!)) : null,
    height: needs.find((n) => n.height)?.height ?? null,
    size: needs.some((n) => n.size) ? Math.min(...needs.flatMap((n) => n.size ?? [])) : null,
  };
}

/** The round step that covers a chart's values with the gridlines it shares. */
export function sharedStep(low: number, high: number, lines: { up: number; down: number }): number {
  const need = Math.max(lines.up ? high / lines.up : 0, lines.down ? -low / lines.down : 0);
  if (!(need > 0)) return 1;
  const mag = 10 ** Math.floor(Math.log10(need) + 1e-9);
  return ([1, 2, 2.5, 3, 4, 5, 6, 8, 10].find((m) => m * mag >= need * (1 - 1e-9)) ?? 10) * mag;
}

/** Every how many years a label fits under a plot this wide, counted from the first year: the same on both charts. */
export const yearStep = (years: number, plot: number): number => Math.max(1, Math.ceil(44 / (plot / Math.max(1, years))));

interface PairValue {
  shared: PairShared;
  /** Side by side, not one under the other. */
  side: boolean;
  need: (id: string, needs: PairNeeds | null) => void;
}
/** Set round the graphs of a page's Overview (UI-NEXT-027): pictures to press, with no zoom, buttons or rows behind a value. */
export const GlanceContext = createContext(false);
/** There, the height of a card whose rows are sized to the screen (UI-NEXT-032); null where the graphs are one under the other. */
export const GlanceCardContext = createContext<number | null>(null);
/** What a card on an Overview holds over its graph (px). */
export const aboveGraph = (frame: HTMLElement): number => {
  const body = frame.closest(".next-glance > .next-card > div");
  return body ? Math.round(frame.getBoundingClientRect().top - body.getBoundingClientRect().top) : 0;
};
export const PairContext = createContext<PairValue | null>(null);

/** The first card's Chart and Table buttons, for a ready-made chart, which says here that it has numbers to show. */
export const ShowAsContext = createContext<{ table: boolean; offer: (has: boolean) => void; slot: HTMLElement | null } | null>(null);

/** A ready-made chart's own settings: beside the buttons over the first chart, else where they are written. */
export function CardControls(props: { children: ReactNode }) {
  const slot = useContext(ShowAsContext)?.slot;
  const own = <div className="controls">{props.children}</div>;
  return slot ? createPortal(own, slot) : own;
}

const WIDE = "(min-width: 900px)";

export function PairProvider(props: { fixed: readonly string[] | null; children: ReactNode }) {
  const [needs, setNeeds] = useState<Readonly<Record<string, PairNeeds>>>({});
  const [side, setSide] = useState(false);
  useEffect(() => {
    const m = window.matchMedia(WIDE), on = () => setSide(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  const need = useCallback((id: string, n: PairNeeds | null) => setNeeds((all) => {
    if (!n) { const { [id]: gone, ...rest } = all; return gone ? rest : all; }
    return JSON.stringify(all[id]) === JSON.stringify(n) ? all : { ...all, [id]: n };
  }), []);
  const key = JSON.stringify(sharedNeeds(Object.values(needs), props.fixed));
  const value = useMemo(() => ({ shared: JSON.parse(key) as PairShared, side, need }), [key, side, need]);
  return <PairContext.Provider value={value}>{props.children}</PairContext.Provider>;
}

/** Tells the pair what a chart needs, while it is on the page. */
export function usePairNeeds(): (needs: PairNeeds) => void {
  const pair = useContext(PairContext), id = useId(), need = pair?.need;
  useEffect(() => () => need?.(id, null), [need, id]);
  return useCallback((n) => need?.(id, n), [need, id]);
}

let ruler: CanvasRenderingContext2D | null | undefined;
/** How wide words are drawn; about right where there is no canvas. */
export function wordsWidth(text: string, size: number, weight = 400, font: string = FONTS.body): number {
  if (ruler === undefined) ruler = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  if (!ruler) return text.length * size * 0.55;
  ruler.font = `${weight} ${size}px ${font}`;
  return ruler.measureText(text).width;
}

/** How many rows words take when wrapped at a width, each with `extra` px beside it. */
export function rowsOf(widths: readonly number[], width: number, between: number): number {
  let rows = widths.length ? 1 : 0, used = 0;
  for (const w of widths) {
    if (used > 0 && used + w > width) { rows++; used = 0; }
    used += w + between;
  }
  return rows;
}

/** The lines over a plot (px): the title's, the subtitle's, then the pricing periods' names. */
/** From the top of a drawing beside another chart to its plot: the periods' names. */
export const BESIDE_TOP = 26;
export const PAIR = { title: 24, sub: 16, gap: 4, names: 24, row: 22, yearLabels: 22 };
const SIZES = [20, 19, 18, 17, 16, 15];

/** A title's size, smaller where that keeps it on one line, and the room it and its subtitle take. */
export function pairTitle(title: string, sub: string, room: number, width: number): { size: number; titleRows: number; top: number } {
  const wide = (size: number) => wordsWidth(title, size, 600, FONTS.title);
  const size = SIZES.find((s) => wide(s) <= room * 0.95) ?? SIZES[SIZES.length - 1]!;
  const lines = (text: string, w: number, s: number, weight: number, font: string) => Math.max(1, rowsOf(text.split(" ").map((x) => wordsWidth(x, s, weight, font)), w, s * 0.27));
  const titleRows = lines(title, room, size, 600, FONTS.title);
  return { size, titleRows, top: titleRows * PAIR.title + PAIR.gap + (sub ? lines(sub, width - 4, 12, 400, FONTS.body) : 1) * PAIR.sub + PAIR.names };
}

/**
 * A graph drawn here (the prices, their effect) as one of the two: its title, plot and key at the heights of the
 * chart beside it. Null while there is none beside it, when the caller lays it out by itself.
 */
export function PairFrame(props: { title: string; unit: ReactNode; unitText: string; years: readonly string[]; low: number; high: number; draw: (w: number, h: number, lines: { up: number; down: number }) => ReactNode; children: ReactNode }) {
  const pair = useContext(PairContext)!, say = usePairNeeds();
  const box = useRef<HTMLDivElement>(null), foot = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(460);
  const [footed, setFooted] = useState(24);
  useEffect(() => {
    const read = () => { if (box.current) setWidth(Math.max(200, box.current.clientWidth)); if (foot.current) setFooted(foot.current.offsetHeight); };
    read();
    const ro = new ResizeObserver(read);
    if (box.current) ro.observe(box.current);
    if (foot.current) ro.observe(foot.current);
    return () => ro.disconnect();
  }, []);
  const { low, high } = props;
  const head = pairTitle(props.title, props.unitText, width, width);
  const own = sharedLines([{ low, high }]) ?? { up: 5, down: 0 };
  const { shared } = pair;
  useEffect(() => say({ years: props.years, top: head.top, key: footed, span: { low, high }, size: head.size }));
  const height = shared.height ?? 360, top = Math.max(shared.top, head.top), key = Math.max(shared.key, footed);
  // The drawing holds the periods' names over the plot and the years under it (20px).
  const tall = Math.max(80, height - top - key - PAIR.yearLabels + BESIDE_TOP + 20);
  return (
    <div className="next-aligned" ref={box} style={{ minHeight: height }}>
      <div className="next-aligned-head" style={{ height: top - BESIDE_TOP }}><b style={{ fontSize: Math.min(head.size, shared.size ?? head.size) }}>{props.title}</b><span>{props.unit}</span></div>
      <div style={{ height: tall }}>{props.draw(width, tall, shared.lines ?? own)}</div>
      <div ref={foot} className="next-aligned-foot">{props.children}</div>
    </div>
  );
}
