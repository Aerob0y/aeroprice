/**
 * The new look's Home (UI-NEXT-003): the model as a flow of live charts, the inputs into the revenue needed into prices,
 * with the shown scenario solid and the compared one dashed. Each chart opens its page; the choices and the pages that
 * compare and share sit in a strip along the bottom.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { Table } from "../../../contracts/table.js";
import { homeCharts, itemTab, PLACES, type NextSeries, type PlaceId } from "../../next.js";
import { storyTab } from "../../story.js";
import { INK, SERIES } from "../../theme.js";
import { MiniChart, MINI_COLOURS } from "./MiniChart.js";

const tabOf = (id: PlaceId) => itemTab(PLACES.find((p) => p.id === id)!.items[0]!);

function Box(props: { name: string; area: string; open: () => void; children: ReactNode; key?: string }) {
  return (
    <button className={`next-box next-box-${props.area}`} style={{ gridArea: props.area }} onClick={props.open}>
      <span className="next-box-name">{props.name}</span>
      {props.children}
    </button>
  );
}

function useWindow() {
  const read = () => (typeof window === "undefined" ? { w: 1440, h: 810 } : { w: window.innerWidth, h: window.innerHeight });
  const [size, setSize] = useState(read);
  useEffect(() => { const on = () => setSize(read()); window.addEventListener("resize", on); return () => window.removeEventListener("resize", on); }, []);
  return size;
}

const Arrow = ({ area }: { area: string }) => <svg className="next-arrow" style={{ gridArea: area }} viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4l8 8-8 8" /></svg>;

export function NextHome(props: { name: string; results: Readonly<Record<string, Table | undefined>>; pick: { version: string; baseline: string | null }; shown?: (tab: string) => boolean; go: (tab: string) => void }) {
  const { results, pick } = props;
  const c = useMemo(() => homeCharts(results, pick), [results, pick.version, pick.baseline]);
  const win = useWindow();
  const narrow = win.w < 900;
  // The charts take the height the window has, so the whole flow fits one landscape screen: the drawings scale to their
  // boxes' widths, so their heights are worked out in the drawing's own units.
  const unit = Math.min(1640, win.w - 40) - 84;
  const row = Math.min(420, Math.max(170, (win.h - 262) / 2));
  const tall = { small: narrow ? 130 : ((row - 60) * 260) / (unit / 5.15 - 32), revenue: narrow ? 150 : ((2 * row - 110) * 260) / (unit / 5.15 - 32), prices: narrow ? 260 : ((2 * row - 58) * 560) / ((unit * 2.15) / 5.15 - 34) };
  const pair = (list: NextSeries[]) => list.map((s) => (s.name === pick.version ? { ...s, color: SERIES.navy, end: true } : { ...s, color: INK.muted, dash: true }));
  const strip = (label: string, items: { name: string; tab: string }[]) => {
    const some = items.filter((i) => props.shown?.(i.tab) ?? true);
    return some.length ? <div className="next-strip" role="group" aria-label={label}>{some.map((i) => <button key={i.name} onClick={() => props.go(i.tab)}>{i.name}</button>)}</div> : null;
  };
  const small = narrow ? { w: 170, h: 90 } : { w: 260, h: tall.small };
  const money = (v: number) => `$${v >= 100 ? Math.round(v).toLocaleString("en-NZ") : +v.toFixed(1)}m`;
  const box = (id: PlaceId, name: string, chart: ReactNode) => <Box name={name} area={id} open={() => props.go(tabOf(id))}>{chart}</Box>;
  return (
    <div className="next-home">
      <h1>{props.name}</h1>
      {!c ? <p className="hint">No scenario has prices yet.</p> : (
        <div className="next-flow">
          {box("passengers", "Passengers", <MiniChart {...small} label="Passengers a year" years={c.years} lines={pair(c.passengers)} fmt={(v) => `${v.toFixed(1)}m`} right={44} />)}
          {box("costs", "Costs", <MiniChart {...small} label="Operating costs a year" years={c.years} lines={pair(c.costs)} fmt={money} right={44} />)}
          {box("assets", "Assets", <MiniChart {...small} label="Asset base at each year end" years={c.years} lines={pair(c.assets)} fmt={money} right={52} />)}
          {box("capital", "Capital plan", <MiniChart {...small} label="Assets commissioned a year" years={c.years} bars={c.capital.slice(0, 1).map((s) => ({ ...s, color: SERIES.teal }))} lines={c.capital.slice(1).map((s) => ({ ...s, color: INK.muted, dash: true }))} fmt={money} />)}
          <Arrow area="a1" />
          {box("revenue", "Revenue needed", <>
            <MiniChart w={260} h={tall.revenue} label="Revenue needed a year by part" years={c.years} bars={c.revenue.map((s, i) => ({ ...s, color: MINI_COLOURS[i]! }))} fmt={money} />
            <span className="next-key">{c.revenue.filter((s) => s.values.some((v) => v)).map((s) => <span key={s.name}><i style={{ background: MINI_COLOURS[c.revenue.indexOf(s)] }} />{s.name}</span>)}</span>
          </>)}
          <Arrow area="a2" />
          {box("prices", "Prices", <MiniChart w={narrow ? 340 : 560} h={tall.prices} axis label="Price per passenger by type" years={c.years} periods={c.periods}
            lines={[...c.prices.map((s, i) => ({ ...s, color: MINI_COLOURS[i % MINI_COLOURS.length]!, end: true, named: true })), ...c.comparedPrices.map((s, i) => ({ ...s, color: MINI_COLOURS[i % MINI_COLOURS.length]!, dash: true })), ...(c.prices.length ? [] : pair(c.average))]}
            fmt={(v) => `$${v.toFixed(2)}`} right={narrow ? 120 : 150} />)}
        </div>
      )}
      <div className="next-strips">
        {strip("Pricing choices", [{ name: "Scenarios", tab: "versions" }, { name: "Return allowed", tab: storyTab("wacc", 1) }, { name: "Pricing periods", tab: "periods" }, { name: "Airline share", tab: storyTab("allocation", 1) }, { name: "Tilt and wash-ups", tab: "tilt" }])}
        {strip("Compare and share", [{ name: "What changed", tab: tabOf("compare") }, { name: "What if", tab: "whatif" }, { name: "Other airports", tab: "airports" }, { name: "Pack", tab: "keycharts" }])}
      </div>
    </div>
  );
}
