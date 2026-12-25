/**
 * The new look's Home (UI-NEXT-003): the current Home's boxes, and one graph beside them. The graph shows prices until the
 * pointer or the keyboard is on a box, then what that box holds, and goes back to prices when the pointer leaves. Where
 * there is no pointer to hover with, small buttons over the graph pick it.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Table } from "../../../contracts/table.js";
import { HOME_GRID, type HomeArea } from "../../home.js";
import { homeCharts, itemTab, NEXT_HOME_ARROWS, NEXT_HOME_BANDS, NEXT_HOME_BOXES, NEXT_HOME_GRAPH, PLACES, type HomeChartId, type HomeCharts, type NextHomeBox, type NextSeries } from "../../next.js";
import { axisDollars, axisMillions, MiniChart, MiniKey, MINI_COLOURS, type KeyItem } from "./MiniChart.js";
import "../home.css";
import { COMPARED, SHOWN } from "./Shell.js";

const NAMES: Readonly<Record<HomeChartId, string>> = { prices: "Prices", passengers: "Passengers", costs: "Operating costs", assets: "Asset base", capital: "Capital plan", revenue: "Revenue needed" };
const UNITS: Readonly<Record<HomeChartId, string>> = { prices: "$ per passenger", passengers: "a year", costs: "a year", assets: "at year end", capital: "commissioned a year", revenue: "a year" };
const tabOf = (id: HomeChartId) => itemTab(PLACES.find((p) => p.id === id)!.items[0]!);
const at = ({ x, y, w, h }: HomeArea) => ({ "--x": x, "--y": y, "--w": w, "--h": h }) as CSSProperties;
const money = (v: number) => `$${v >= 100 ? Math.round(v).toLocaleString("en-NZ") : +v.toFixed(1)}m`;

/** A chart drawn at the size of the space it has, so its words keep their size. */
export function Fit(props: { draw: (w: number, h: number) => ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState({ w: 460, h: 360 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setSize({ w: Math.max(200, el.clientWidth), h: Math.max(120, el.clientHeight) });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return <span className="next-fit" ref={ref}>{props.draw(size.w, size.h)}</span>;
}

const price = (v: number) => `$${v.toFixed(2)}`;
const people = (v: number) => `${v.toFixed(1)}m`;
const wordsOf = (id: HomeChartId) => (id === "prices" ? price : id === "passengers" ? people : money);

/** The colours of the graph, named under it with the last year's values: on every graph, so all have the same shape (UI-NEXT-009, 013). */
export const keyOf = (id: HomeChartId, c: HomeCharts, pick: { version: string; baseline: string | null }): KeyItem[] =>
  id === "revenue" ? c.revenue.map((s, i) => ({ name: s.name, color: MINI_COLOURS[i]!, drawn: s.values.some((v) => v) })).filter((k) => k.drawn)
    : id === "prices" && c.prices.length ? c.prices.map((s, i) => ({ name: s.name, color: MINI_COLOURS[i % MINI_COLOURS.length]!, values: s.values }))
      : [{ name: pick.version, color: SHOWN as string }, ...(pick.baseline ? [{ name: pick.baseline, color: COMPARED as string, dash: true }] : [])]
        .map((k) => ({ ...k, ...(id === "capital" ? {} : { values: (id === "prices" ? c.average : c[id]).find((s) => s.name === k.name)?.values ?? [] }) }));

export function HomeKey(props: { id: HomeChartId; charts: HomeCharts; pick: { version: string; baseline: string | null } }) {
  return <MiniKey items={keyOf(props.id, props.charts, props.pick)} years={props.charts.years} fmt={wordsOf(props.id)} />;
}

/** The chart of one part of the model: the shown scenario solid, the compared one dashed. */
export function HomeGraph(props: { id: HomeChartId; charts: HomeCharts; version: string; w: number; h: number }) {
  const { id, charts: c, w, h } = props;
  const pair = (list: readonly NextSeries[]) => list.map((s) => (s.name === props.version ? { ...s, color: SHOWN } : { ...s, color: COMPARED, dash: true }));
  const size = { w, h, axis: true, years: c.years, periods: c.periods, left: 46, right: 10, fmt: wordsOf(id), tick: id === "prices" ? axisDollars : id === "passengers" ? people : axisMillions, label: `${NAMES[id]}, ${UNITS[id]}` };
  if (id === "revenue") return <MiniChart {...size} bars={c.revenue.map((s, i) => ({ ...s, color: MINI_COLOURS[i]! }))} />;
  if (id === "capital") return <MiniChart {...size} bars={c.capital.filter((s) => s.name === props.version).map((s) => ({ ...s, color: SHOWN }))} lines={c.capital.filter((s) => s.name !== props.version).map((s) => ({ ...s, color: COMPARED, dash: true }))} />;
  if (id === "prices") return (
    <MiniChart {...size}
      lines={[...c.prices.map((s, i) => ({ ...s, color: MINI_COLOURS[i % MINI_COLOURS.length]! })), ...c.comparedPrices.map((s, i) => ({ ...s, color: MINI_COLOURS[i % MINI_COLOURS.length]!, dash: true })), ...(c.prices.length ? [] : pair(c.average))]} />
  );
  return <MiniChart {...size} lines={pair(c[id])} />;
}

export function NextHome(props: { name: string; results: Readonly<Record<string, Table | undefined>>; pick: { version: string; baseline: string | null }; shown?: (tab: string) => boolean; go: (tab: string) => void }) {
  const { results, pick } = props;
  const c = useMemo(() => homeCharts(results, pick), [results, pick.version, pick.baseline]);
  const [id, setId] = useState<HomeChartId>("prices");
  // Leaving a box waits a moment, so crossing the gap to the next box or to the graph does not flash prices.
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stay = () => clearTimeout(timer.current);
  const show = (next: HomeChartId) => { stay(); setId(next); };
  const leave = () => { stay(); timer.current = setTimeout(() => setId("prices"), 350); };
  useEffect(() => stay, []);
  const boxes = NEXT_HOME_BOXES.filter((b) => props.shown?.(b.tab) ?? true);
  const draw = (b: NextHomeBox) => (
    <button key={b.id} className={`home-box home-${b.kind} tone-${b.tone}${b.chart === id && b.kind !== "pill" && b.id !== "pricings" ? " next-lit" : ""}`} style={at(b)} onClick={() => props.go(b.tab)}
      {...(b.chart ? { onMouseEnter: () => show(b.chart!), onMouseLeave: leave, onFocus: () => show(b.chart!), onBlur: leave } : {})}>
      <span className="home-icon"><svg viewBox="0 0 48 48" aria-hidden="true" dangerouslySetInnerHTML={{ __html: b.icon }} /></span>
      <span>{b.label}</span>
    </button>
  );
  return (
    <div className="home-page next-home">
      {/* The model's name is at the foot of the screen; here it is for screen readers only. */}
      <h1 className="next-unseen">{props.name}</h1>
      <div className="home-flow">
        <section className="next-graph" style={at(NEXT_HOME_GRAPH)} aria-label="Graph" onMouseEnter={stay} onMouseLeave={leave}>
          {!c ? <p className="hint">No scenario has prices yet.</p> : <>
            <div className="next-graph-tabs" role="group" aria-label="Graph shown">{(Object.keys(NAMES) as HomeChartId[]).map((k) => <button key={k} aria-pressed={k === id} className={k === id ? "on" : undefined} onClick={() => show(k)}>{NAMES[k]}</button>)}</div>
            <button className="next-graph-open" onClick={() => props.go(tabOf(id))}>
              <span className="next-graph-name"><b>{NAMES[id]}</b> <span>{UNITS[id]}</span></span>
              <Fit draw={(w, h) => <HomeGraph id={id} charts={c} version={pick.version} w={w} h={h} />} />
              <HomeKey id={id} charts={c} pick={pick} />
            </button>
          </>}
        </section>
        {NEXT_HOME_BANDS.map((band) => (
          <section key={band.id} className={`home-band home-${band.id}`} aria-label={band.label}>
            {boxes.filter((b) => b.band === band.id).map(draw)}
          </section>
        ))}
        <svg className="home-arrows" viewBox={`0 0 ${HOME_GRID.w} ${HOME_GRID.h}`} aria-hidden="true">
          <defs><marker id="home-arrow" className="line" orient="auto" markerUnits="userSpaceOnUse" markerWidth="9" markerHeight="14" refX="7" refY="7"><path d="M1 2L7 7L1 12" /></marker></defs>
          {NEXT_HOME_ARROWS.map((a) => <path key={a.path} className="line" d={a.path} {...(a.plain ? {} : { markerEnd: "url(#home-arrow)" })} />)}
        </svg>
      </div>
    </div>
  );
}
