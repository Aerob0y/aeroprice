/**
 * The small charts (UI-NEXT-003, 005, 007), drawn as plain SVG: Home's graph, the price
 * effect card and the tilt page. Lines or stacked bars by year, pricing periods banded.
 */
import { BAND_FILL } from "../../../graphing/periodBands.js";
import { useContext } from "react";
import { ChartExportContext } from "../../chartStyle.js";
import { BRICK, INK, SERIES } from "../../theme.js";
import { BESIDE_TOP, linesOf, sharedStep, yearStep } from "./pair.js";

export const MINI_COLOURS = [SERIES.navy, SERIES.teal, SERIES.ochre, SERIES.slate, SERIES.olive, SERIES.mauve, SERIES.lightTeal, SERIES.sand];

export interface MiniSeries {
  name: string;
  values: readonly (number | null)[];
  color?: string;
  dash?: boolean;
  width?: number;
}

/** A round step for about `lines` gridlines. */
function niceStep(span: number, lines: number): number {
  if (!(span > 0)) return 1;
  const raw = span / lines, mag = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 2.5, 5, 10].find((m) => m * mag >= raw) ?? 10) * mag;
}

/** Short dollars for an axis: no cents on whole dollars. */
export const axisDollars = (v: number): string => v < 0 ? `-${axisDollars(-v)}` : (Math.abs(v - Math.round(v)) < 1e-6 ? `$${Math.round(v)}` : `$${v.toFixed(2)}`);
/** Short $m for an axis: billions from a thousand million. */
export const axisMillions = (v: number) => (Math.abs(v) >= 1000 ? `$${+(v / 1000).toFixed(2)}b` : `$${+v.toFixed(1)}m`);

export interface KeyItem { name: string; color: string; values?: readonly (number | null)[]; dash?: boolean }

/**
 * The key under a chart (UI-NEXT-013): each line's colour and name with its value in the last year, so the plot keeps
 * the full width. Items without values are named only.
 */
export function MiniKey(props: { items: readonly KeyItem[]; years: readonly string[]; fmt: (v: number) => string }) {
  const { items, years, fmt } = props;
  const { names } = useContext(ChartExportContext);
  let last = years.length - 1;
  while (last >= 0 && !items.some((k) => typeof k.values?.[last] === "number")) last--;
  return (
    <span className="next-key slide-key">
      {last >= 0 && <span>{years[last]}</span>}
      {items.map((k) => {
        const v = k.values?.[last];
        const name = names?.of(k.name) ?? k.name;
        return <span key={k.name} title={name === k.name ? undefined : k.name}><i className={k.dash ? "dash" : undefined} style={{ color: k.color }} />{name}{typeof v === "number" && <b>{fmt(v)}</b>}</span>;
      })}
    </span>
  );
}

const pathOf = (values: readonly (number | null)[], x: (i: number) => number, y: (v: number) => number) => {
  let d = "", pen = false;
  values.forEach((v, i) => {
    if (v === null) { pen = false; return; }
    d += `${pen ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)} `;
    pen = true;
  });
  return d.trim();
};

export function MiniChart(props: {
  label: string;
  years: readonly string[];
  /** Drawn over the bars, first on top. */
  lines?: readonly MiniSeries[];
  /** Stacked from zero; negative values go below it. */
  bars?: readonly MiniSeries[];
  /** Colour single bars by sign: a rise in the price in one colour, a fall in another. */
  signed?: boolean;
  periods?: readonly { name: string; first: string; last: string }[];
  w: number;
  h: number;
  /** Gridlines with values; without it the chart is a bare picture. */
  axis?: boolean;
  fmt?: (v: number) => string;
  /** The value axis' own labels, where they can be shorter than the values. */
  tick?: (v: number) => string;
  fromZero?: boolean;
  /** Room at the left for the axis' labels: the same on every graph of a set, so their years line up (UI-NEXT-009). */
  left?: number;
  /** Room at the right, for half the last year's label. Names and values go in the key under the chart (UI-NEXT-013). */
  right?: number;
  /** Beside another chart (UI-NEXT-021): the gridlines above and below zero it shares, its years named as there. */
  beside?: { up: number; down: number } | undefined;
}) {
  const { years, w, h, beside } = props;
  const lines = props.lines ?? [], bars = props.bars ?? [], fmt = props.fmt ?? ((v: number) => String(+v.toFixed(2)));
  const tick = props.tick ?? fmt;
  // Beside a chart of the other kind, its periods' names and years sit where that one has them (UI-NEXT-021).
  const T = props.periods?.length || beside ? (beside ? BESIDE_TOP : 18) : 5, B = h - (props.axis ? 20 : 4);
  const R = w - (props.right ?? (props.axis ? 10 : 3));
  const sums = years.flatMap((_, i) => {
    const v = bars.map((b) => b.values[i] ?? 0);
    return [v.filter((x) => x > 0).reduce((a, b) => a + b, 0), v.filter((x) => x < 0).reduce((a, b) => a + b, 0)];
  });
  const all = [...lines.flatMap((l) => l.values.filter((v): v is number => v !== null)), ...(bars.length ? sums : [])];
  // A graph with an axis starts it at zero unless told otherwise, so every price graph reads alike (UI-NEXT-028).
  const zero = (props.fromZero ?? !!props.axis) || bars.length > 0;
  const lo0 = Math.min(...(zero ? [0] : []), ...(all.length ? all : [0])), hi0 = Math.max(...(zero ? [0] : []), ...(all.length ? all : [1]));
  const shared = beside && linesOf(lo0, beside);
  const step = shared ? sharedStep(lo0, hi0, shared) : niceStep(hi0 - lo0 || Math.abs(hi0) || 1, 4);
  const lo = shared ? 0 - shared.down * step : props.axis ? Math.floor(lo0 / step + 1e-9) * step : lo0 - (zero && lo0 === 0 ? 0 : (hi0 - lo0) * 0.08);
  const hi = shared ? shared.up * step : Math.max(props.axis ? Math.ceil(hi0 / step - 1e-9) * step : hi0 + (hi0 - lo0) * 0.08, lo + (hi0 === lo0 ? step : 1e-9));
  const ticks: number[] = [];
  if (props.axis) for (let v = lo; v <= hi + step / 1e6; v += step) ticks.push(Math.abs(v) < step / 1e6 ? 0 : v);
  // Room at the left for the longest axis label.
  const L = props.left ?? (props.axis ? 12 + 6.6 * Math.max(...ticks.map((v) => tick(v).length)) : 3);
  const bw = (R - L) / Math.max(1, years.length);
  const x = (i: number) => L + bw * (i + 0.5), y = (v: number) => B - ((v - lo) / (hi - lo)) * (B - T);
  // A label every so many years, counted from the first, written as on every other chart (UI-NEXT-021).
  const every = yearStep(years.length, R - L);
  // A period too narrow for its name beside the one before keeps its shading and goes unnamed.
  let clear = -Infinity;
  const bands = (props.periods ?? []).flatMap((p, k) => {
    const a = Math.max(0, years.indexOf(p.first)), b = years.indexOf(p.last);
    if (b < 0) return [];
    const mid = (x(a) + x(b)) / 2, half = (p.name.length * 7) / 2, named = mid - half >= clear;
    if (named) clear = mid + half + 4;
    return [{ name: p.name, a, b, mid, named, shaded: k % 2 === 0 }];
  });
  return (
    <svg className="mini-chart" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={props.label}>
      {bands.map((p) => <g key={p.name}>{p.shaded && <rect x={x(p.a) - bw / 2} y={beside ? T : T - 2} width={bw * (p.b - p.a + 1)} height={B - T + (beside ? 0 : 2)} fill={BAND_FILL} />}{p.named && <text x={p.mid} y={beside ? T - 14 : T - 6} fontSize={11} fill={INK.muted} textAnchor="middle">{p.name}</text>}</g>)}
      {ticks.map((v) => <g key={v}><line x1={L} x2={R} y1={y(v)} y2={y(v)} stroke={INK.softRule} /><text x={L - 6} y={y(v) + 4} fontSize={11} fill={INK.muted} textAnchor="end">{tick(v)}</text></g>)}
      {props.axis && years.map((fy, i) => (i % every === 0 ? <text key={fy} x={x(i)} y={beside ? h - 2 : h - 5} fontSize={12} fill={INK.muted} textAnchor="middle">{`FY${fy.slice(-2)}`}</text> : null))}
      {years.map((fy, i) => {
        let up = 0, down = 0;
        return bars.map((b, k) => {
          const v = b.values[i];
          if (!v) return null;
          const from = v > 0 ? up : down;
          if (v > 0) up += v; else down += v;
          const top = y(Math.max(from, from + v)), tall = Math.abs(y(from) - y(from + v));
          return <rect key={`${fy}|${b.name}`} x={x(i) - bw * 0.4} width={Math.max(1, bw * 0.8)} y={top} height={Math.max(0.5, tall)} fill={props.signed ? (v > 0 ? SERIES.ochre : SERIES.teal) : b.color ?? MINI_COLOURS[k % MINI_COLOURS.length]}><title>{`${b.name}, ${fy}: ${fmt(v)}`}</title></rect>;
        });
      })}
      {bars.length > 0 && <line x1={L} x2={R} y1={y(0)} y2={y(0)} stroke={INK.axis} />}
      {[...lines].reverse().map((l) => {
        const color = l.color ?? MINI_COLOURS[lines.indexOf(l) % MINI_COLOURS.length];
        return <path key={`${l.name}|${l.dash ? 1 : 0}`} d={pathOf(l.values, x, y)} fill="none" stroke={color} strokeWidth={l.width ?? (l.dash ? 1.75 : 2.5)} strokeDasharray={l.dash ? "5 4" : undefined} strokeLinejoin="round" strokeLinecap="round"><title>{l.name}</title></path>;
      })}
      {!all.length && <text x={w / 2} y={h / 2} fontSize={12} fill={BRICK} textAnchor="middle">No figures</text>}
    </svg>
  );
}
