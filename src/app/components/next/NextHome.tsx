/**
 * The new look's Home (UI-NEXT-003): the model as a flow of live charts, the inputs into the revenue needed into prices,
 * with the shown scenario solid and the compared one dashed. Each chart opens its page; the choices and the pages that
 * compare and share sit in a strip along the bottom, and each box keeps the current Home's small pills.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Table } from "../../../contracts/table.js";
import { HOME_PILLS, homeCharts, itemTab, PLACES, type NextSeries, type PlaceId } from "../../next.js";
import { INK, SERIES } from "../../theme.js";
import { MiniChart, MINI_COLOURS } from "./MiniChart.js";

const tabOf = (id: PlaceId) => itemTab(PLACES.find((p) => p.id === id)!.items[0]!);

/**
 * A chart drawn at the size of the space it has, so its words keep their size. `widest` caps its height by its width: the
 * charts of the inputs stay wider than they are tall on any screen.
 */
function Fit(props: { widest?: number; draw: (w: number, h: number) => ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState({ w: 260, h: 150 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setSize({ w: Math.max(120, el.clientWidth), h: Math.max(70, el.clientHeight) });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return <span className="next-fit" ref={ref}>{props.draw(size.w, props.widest ? Math.min(size.h, size.w / props.widest) : size.h)}</span>;
}

/** One box: its chart opens the page, and its pills go straight to the pages and charts behind it. */
function Box(props: { id: PlaceId; name: string; go: (tab: string) => void; children: ReactNode }) {
  const pills = HOME_PILLS[props.id] ?? [];
  return (
    <section className={`next-box next-box-${props.id}`} style={{ gridArea: props.id }} aria-label={props.name}>
      <button className="next-box-chart" onClick={() => props.go(tabOf(props.id))}>
        <span className="next-box-name">{props.name}</span>
        {props.children}
      </button>
      {pills.length > 0 && (
        <div className="next-pills">
          {pills.map((p) => <button key={p.name} onClick={() => props.go(p.tab)}><svg viewBox="0 0 48 48" aria-hidden="true" dangerouslySetInnerHTML={{ __html: p.icon }} /><span>{p.name}</span></button>)}
        </div>
      )}
    </section>
  );
}

const Arrow = ({ area }: { area: string }) => <svg className="next-arrow" style={{ gridArea: area }} viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4l8 8-8 8" /></svg>;

export function NextHome(props: { name: string; results: Readonly<Record<string, Table | undefined>>; pick: { version: string; baseline: string | null }; shown?: (tab: string) => boolean; go: (tab: string) => void }) {
  const { results, pick } = props;
  const c = useMemo(() => homeCharts(results, pick), [results, pick.version, pick.baseline]);
  const pair = (list: NextSeries[]) => list.map((s) => (s.name === pick.version ? { ...s, color: SERIES.navy, end: true } : { ...s, color: INK.muted, dash: true }));
  const strip = (label: string, items: { name: string; tab: string }[]) => {
    const some = items.filter((i) => props.shown?.(i.tab) ?? true);
    return some.length ? <div className="next-strip" role="group" aria-label={label}>{some.map((i) => <button key={i.name} onClick={() => props.go(i.tab)}>{i.name}</button>)}</div> : null;
  };
  const money = (v: number) => `$${v >= 100 ? Math.round(v).toLocaleString("en-NZ") : +v.toFixed(1)}m`;
  const box = (id: PlaceId, name: string, chart: ReactNode) => <Box id={id} name={name} go={props.go}>{chart}</Box>;
  return (
    <div className="next-home">
      <h1>{props.name}</h1>
      {!c ? <p className="hint">No scenario has prices yet.</p> : (
        <div className="next-flow">
          {box("passengers", "Passengers", <Fit widest={1.4} draw={(w, h) => <MiniChart w={w} h={h} label="Passengers a year" years={c.years} lines={pair(c.passengers)} fmt={(v) => `${v.toFixed(1)}m`} right={50} />} />)}
          {box("costs", "Costs", <Fit widest={1.4} draw={(w, h) => <MiniChart w={w} h={h} label="Operating costs a year" years={c.years} lines={pair(c.costs)} fmt={money} right={50} />} />)}
          {box("assets", "Assets", <Fit widest={1.4} draw={(w, h) => <MiniChart w={w} h={h} label="Asset base at each year end" years={c.years} lines={pair(c.assets)} fmt={money} right={54} />} />)}
          {box("capital", "Capital plan", <Fit widest={1.4} draw={(w, h) => <MiniChart w={w} h={h} label="Assets commissioned a year" years={c.years} bars={c.capital.slice(0, 1).map((s) => ({ ...s, color: SERIES.teal }))} lines={c.capital.slice(1).map((s) => ({ ...s, color: INK.muted, dash: true }))} fmt={money} />} />)}
          <Arrow area="a1" />
          {box("revenue", "Revenue needed", <>
            <Fit widest={0.75} draw={(w, h) => <MiniChart w={w} h={h} label="Revenue needed a year by part" years={c.years} bars={c.revenue.map((s, i) => ({ ...s, color: MINI_COLOURS[i]! }))} fmt={money} />} />
            <span className="next-key">{c.revenue.filter((s) => s.values.some((v) => v)).map((s) => <span key={s.name}><i style={{ background: MINI_COLOURS[c.revenue.indexOf(s)] }} />{s.name}</span>)}</span>
          </>)}
          <Arrow area="a2" />
          {box("prices", "Prices", <Fit draw={(w, h) => <MiniChart w={w} h={h} axis label="Price per passenger by type" years={c.years} periods={c.periods}
            lines={[...c.prices.map((s, i) => ({ ...s, color: MINI_COLOURS[i % MINI_COLOURS.length]!, end: true, named: true })), ...c.comparedPrices.map((s, i) => ({ ...s, color: MINI_COLOURS[i % MINI_COLOURS.length]!, dash: true })), ...(c.prices.length ? [] : pair(c.average))]}
            fmt={(v) => `$${v.toFixed(2)}`} right={132} />} />)}
        </div>
      )}
      <div className="next-strips">
        {strip("Pricing choices", [{ name: "Scenarios", tab: "versions" }, { name: "Input data", tab: "data" }])}
        {strip("Compare and share", [{ name: "What changed", tab: tabOf("compare") }, { name: "What if", tab: "whatif" }, { name: "Other airports", tab: "airports" }, { name: "Pack", tab: "keycharts" }])}
      </div>
    </div>
  );
}
