/**
 * The one chart of the pages (UI-PG-020 to UI-PG-027), in SVG: bars, stacked bars, lines and steps, large or small. What is
 * drawn is worked out in src/app/pages/figure.ts; here it is sized to its box, given its key, and read year by year with a
 * pointer, a finger or the arrow keys.
 */
import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { BAND_FILL } from "../../../graphing/periodBands.js";
import { drawFigure, drawSteps, figureKey, readAt, stepsLieDown, subtitle, signed, type FigBand, type FigSeries, type FigureData, type KeyItem, type Mark, type StepsData } from "../../pages/figure.js";
import { FONTS } from "../../theme.js";
import "./parts.css";

/** What a card is about: what is changed (blue), what comes of it (teal), or neither. */
export type Tone = "cause" | "effect" | "plain";
/** The card a figure stands on, so its pricing periods are shaded in the card's own tint. */
export const ToneContext = createContext<Tone>("plain");
const BANDS: Record<Tone, string> = { cause: "#EEF3F9", effect: "#EDF5F4", plain: BAND_FILL };

/** The size of a box as laid out; a fair size until it is known, and where there is no browser. */
export function useSize<E extends HTMLElement>(w: number, h: number) {
  const ref = useRef<E>(null), [size, setSize] = useState({ w, h });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => { const next = { w: el.clientWidth, h: el.clientHeight }; if (next.w > 0 && next.h > 0) setSize((was) => (was.w === next.w && was.h === next.h ? was : next)); };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

function Marks(props: { marks: readonly Mark[]; picks?: boolean }) {
  return props.marks.map((m, i) => {
    if (m.k === "rect") return <rect key={i} x={m.x} y={m.y} width={m.w} height={m.h} fill={m.fill} data-series={m.series} />;
    if (m.k === "line") return <line key={i} x1={m.x1} y1={m.y1} x2={m.x2} y2={m.y2} stroke={m.stroke} strokeWidth={m.width} strokeDasharray={m.dash} shapeRendering="crispEdges" />;
    if (m.k === "dot") return <circle key={i} cx={m.x} cy={m.y} r={m.r} fill={m.fill} pointerEvents="none" />;
    if (m.k === "text") return <text key={i} x={m.x} y={m.y} fontSize={m.size} fontWeight={m.weight} fontFamily={FONTS.body} fill={m.fill} textAnchor={m.anchor}>{m.text}</text>;
    const line = <path key={i} d={m.d} fill="none" stroke={m.stroke} strokeWidth={m.width} strokeDasharray={m.dash} strokeLinejoin="round" strokeLinecap={m.dash ? "butt" : "round"} data-series={m.series} pointerEvents={m.series ? undefined : "none"} />;
    // A line is thin to press, so an unseen wider one lies over it.
    return props.picks && m.series ? <g key={i}>{line}<path d={m.d} fill="none" stroke="transparent" strokeWidth={14} data-series={m.series} pointerEvents="stroke" /></g> : line;
  });
}

/** A series' swatch: a box for bars, a line for lines, dashed for the compared scenario. */
export const Swatch = (props: { mark: KeyItem["mark"]; color: string }) => (props.mark === "none" ? null : <i className={`pg-swatch pg-swatch-${props.mark}`} style={{ color: props.color }} aria-hidden="true" />);

/** UI-PG-023: the key under the plot, wrapping onto more rows before it cuts a name. */
export function FigureKey(props: { at: string | null; items: readonly KeyItem[]; fmt: (v: number) => string; onPick?: ((series: string) => void) | undefined }) {
  const { onPick } = props, items = props.at ? props.items : props.items.filter((k) => k.mark !== "none");
  return (
    <ul className="pg-key">
      {props.at && <li className="pg-key-at">{props.at}</li>}
      {items.map((k) => {
        const inside = <><Swatch mark={k.mark} color={k.color} /><span>{k.name}</span> {props.at && <b>{k.value === null ? "–" : props.fmt(k.value)}</b>}{k.at && <small>{k.at}</small>}</>;
        return <li key={`${k.mark}|${k.name}`}>{onPick && k.mark !== "none" ? <button onClick={() => onPick(k.name)}>{inside}</button> : inside}</li>;
      })}
    </ul>
  );
}

const Head = (p: { title: string; sub: string }) => <div className="pg-figure-head"><h3>{p.title}</h3>{p.sub && <p>{p.sub}</p>}</div>;

export interface FigureProps {
  title: string;
  sub?: string | undefined;
  unit?: string | undefined;
  x: readonly string[];
  series: readonly FigSeries[];
  stacked?: boolean | undefined;
  bands?: readonly FigBand[] | undefined;
  fmt: (v: number) => string;
  axis?: ((v: number) => string) | undefined;
  small?: boolean | undefined;
  /** Lines start afresh in each band: for a price, which steps at a new pricing period. */
  breaks?: boolean | undefined;
  /** Without its title and subtitle, where the card it stands on carries them. */
  bare?: boolean | undefined;
  under?: ((at: { x: (i: number) => number; slot: number; left: number; right: number }) => ReactNode) | undefined;
  onPick?: ((series: string) => void) | undefined;
}

/** UI-PG-020 to UI-PG-025: a figure filling the box it is given. */
export function Figure(props: FigureProps) {
  const { small, onPick, fmt } = props, data: FigureData = props, n = props.x.length;
  const tint = BANDS[useContext(ToneContext)];
  const [box, size] = useSize<HTMLDivElement>(small ? 280 : 720, small ? 130 : 360), [at, setAt] = useState<number | null>(null);
  const d = useMemo(() => drawFigure(data, size.w, size.h, tint), [props.x, props.series, props.stacked, props.bands, props.fmt, props.axis, props.small, props.breaks, size, tint]); // eslint-disable-line react-hooks/exhaustive-deps
  const key = figureKey(data), sub = subtitle(props), here = at !== null && at < n ? at : null;
  const drawing = <svg className="pg-drawing" width={size.w} height={size.h} viewBox={`0 0 ${size.w} ${size.h}`} role="img" aria-label={[props.title, sub].filter(Boolean).join(", ")}>
    <Marks marks={d.marks} picks={!!onPick && !small} />
    {here !== null && !small && <g className="pg-guide"><rect x={d.x(here) - d.slot / 2} y={d.top} width={d.slot} height={d.foot - d.top} /><line x1={d.x(here)} x2={d.x(here)} y1={d.top} y2={d.foot} /></g>}
  </svg>;
  if (small) return <div className="pg-figure pg-small">{!props.bare && <Head title={props.title} sub={sub} />}<div className="pg-plot" ref={box}>{drawing}</div></div>;
  const yearAt = (e: PointerEvent) => { const i = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left - d.left) / d.slot); return i >= 0 && i < n ? i : null; };
  const move = (e: KeyboardEvent) => {
    const to = e.key === "ArrowLeft" ? Math.max(0, (here ?? n) - 1) : e.key === "ArrowRight" ? Math.min(n - 1, (here ?? -1) + 1) : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : null;
    if (to !== null && n) { e.preventDefault(); setAt(to); }
    else if (e.key === "Escape" && here !== null) { e.preventDefault(); setAt(null); }
  };
  const read = here === null ? [] : readAt(data, here), say = (k: KeyItem) => (k.value === null ? "–" : fmt(k.value));
  const period = here === null ? undefined : props.bands?.find((b) => b.years.includes(props.x[here]!))?.period;
  return (
    <div className="pg-figure">
      {!props.bare && <Head title={props.title} sub={sub} />}
      <div className={onPick ? "pg-plot pg-picks" : "pg-plot"} ref={box} tabIndex={0} role="slider" aria-label={`${props.title}, by year`} aria-orientation="horizontal" aria-valuemin={1} aria-valuemax={Math.max(1, n)} aria-valuenow={(here ?? 0) + 1}
        aria-valuetext={here === null ? "No year picked" : `${props.x[here]}: ${read.map((k) => `${k.name} ${say(k)}`).join(", ")}`}
        onKeyDown={move} onBlur={() => setAt(null)} onPointerLeave={(e) => { if (e.pointerType === "mouse") setAt(null); }}
        onPointerMove={(e) => { if (e.pointerType === "mouse" || e.buttons) setAt(yearAt(e)); }}
        onPointerDown={(e) => { if (e.pointerType !== "mouse") { const i = yearAt(e); setAt(i === here ? null : i); } }}
        onClick={(e) => { const s = (e.target as Element).closest?.("[data-series]")?.getAttribute("data-series"); if (s && onPick && !matchMedia("(hover: none)").matches) onPick(s); }}>
        {drawing}
        {here !== null && <div className="pg-read" style={{ top: d.top + 6, ...(d.x(here) < size.w / 2 ? { left: Math.min(d.x(here) + d.slot / 2 + 8, size.w - 150) } : { right: Math.min(size.w - d.x(here) + d.slot / 2 + 8, size.w - 150) }) }}>
          <p><b>{props.x[here]}</b>{period && <span>{period}</span>}</p>
          <ul>{read.map((k) => <li key={`${k.mark}|${k.name}`} className={k.mark === "none" ? "pg-read-total" : undefined}><Swatch mark={k.mark} color={k.color} /><span>{k.name}</span><b>{say(k)}</b></li>)}</ul>
        </div>}
      </div>
      {props.under && <div className="pg-under">{props.under({ x: d.x, slot: d.slot, left: d.left, right: d.right })}</div>}
      {props.series.length > 1 && <FigureKey at={key.at} items={key.items} fmt={fmt} onPick={onPick} />}
    </div>
  );
}

export interface StepsFigureProps {
  title: string;
  sub?: string | undefined;
  unit?: string | undefined;
  from: { name: string; value: number };
  steps: readonly { name: string; value: number; onOpen?: (() => void) | undefined }[];
  to: { name: string; value: number };
  fmt: (v: number) => string;
  small?: boolean | undefined;
  bare?: boolean | undefined;
}
/** UI-PG-027: a waterfall from one figure to another, lying on its side where it is narrow. */
export function StepsFigure(props: StepsFigureProps) {
  const { small } = props, data: StepsData = props, [box, size] = useSize<HTMLDivElement>(small ? 280 : 900, small ? 130 : 380);
  const d = useMemo(() => drawSteps(data, size.w, size.h), [props.from, props.steps, props.to, props.fmt, props.small, size]); // eslint-disable-line react-hooks/exhaustive-deps
  const sub = subtitle(props), rows = props.steps.length + 2;
  return (
    <div className={small ? "pg-figure pg-small" : "pg-figure"}>
      {!props.bare && <Head title={props.title} sub={sub} />}
      <div className="pg-plot" ref={box} style={stepsLieDown(data, size.w) ? { minHeight: rows * 46 } : undefined}>
        <svg className="pg-drawing" width={size.w} height={size.h} viewBox={`0 0 ${size.w} ${size.h}`} role="img" aria-label={`${props.title}: ${props.from.name} ${props.fmt(props.from.value)}, ${props.steps.map((s) => `${s.name} ${signed(s.value, props.fmt)}`).join(", ")}, ${props.to.name} ${props.fmt(props.to.value)}`}>
          <Marks marks={d.marks} />
        </svg>
        {!small && props.steps.map((s, i) => { const b = d.boxes[i + 1]!; return s.onOpen && <button key={s.name} className="pg-step-open" style={{ left: b.x, top: b.y, width: b.w, height: b.h }} aria-label={`Open ${s.name}, ${signed(s.value, props.fmt)}`} title={`Open ${s.name}`} onClick={s.onOpen} />; })}
      </div>
    </div>
  );
}
