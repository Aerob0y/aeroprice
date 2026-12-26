/**
 * Prices in Home's style (UI-NEXT-012): one graph of the price of every passenger type, the shown scenario solid and the
 * compared one dashed, and under it each type's price in the first year of each pricing period, shown over compared.
 */
import { createContext, useContext, useMemo } from "react";
import { createPortal } from "react-dom";
import type { Table } from "../../../contracts/table.js";
import { homeCharts, onYears, type HomeCharts } from "../../next.js";
import { ChartExportContext } from "../../chartStyle.js";
import { usePhone } from "../Chart.js";
import { Fit, HomeGraph, HomeKey } from "./NextHome.js";
import { PairContext, PairFrame } from "./pair.js";
import { COMPARED, SHOWN } from "./Shell.js";

/** The place under a page's two charts, for what would push the second one off a phone's screen (UI-NEXT-019). */
export const UnderPair = createContext<HTMLElement | null>(null);

export interface FirstYears {
  periods: { period: string; at: string }[];
  lines: { category: string; version: string; values: (string | null)[] }[];
}

const short = (category: string) => category.replace(/ (passenger )?charge$/, "");
const dollars = (v: string | null | undefined) => (v === null || v === undefined ? "–" : `$${Number(v).toFixed(2)}`);

/** The graph from a model's results, on every priced year. */
export function PricesNow(props: { results: Readonly<Record<string, Table | undefined>>; pick: { version: string; baseline: string | null } }) {
  const { results, pick } = props;
  const c = useMemo(() => homeCharts(results, pick), [results, pick.version, pick.baseline]);
  return <PriceGraph charts={c} pick={pick} />;
}

export function PriceGraph(props: { charts: HomeCharts | null; pick: { version: string; baseline: string | null } }) {
  const { charts: all, pick } = props;
  const pair = useContext(PairContext);
  // Beside another chart, on the same years as it.
  const years = pair?.shared.years?.join() ?? null;
  const c = useMemo(() => (all && years ? onYears(all, years.split(",")) : all), [all, years]);
  if (!c) return <p className="hint">No scenario has prices yet.</p>;
  if (pair?.side && pair.shared.height) {
    const values = [...c.prices, ...c.comparedPrices, ...(c.prices.length ? [] : c.average)].flatMap((s) => s.values.filter((v): v is number => v !== null));
    return (
      <PairFrame title="Prices" unit="$ per passenger" unitText="$ per passenger" years={all!.years} low={0} high={Math.max(0, ...values)}
        draw={(w, h, lines) => <HomeGraph id="prices" charts={c} version={pick.version} w={w} h={h} beside={lines} />}>
        <HomeKey id="prices" charts={c} pick={pick} />
      </PairFrame>
    );
  }
  return (
    <div className="next-price">
      <span className="next-graph-name"><b>Prices</b> <span>$ per passenger</span></span>
      <Fit draw={(w, h) => <HomeGraph id="prices" charts={c} version={pick.version} w={w} h={h} />} />
      <HomeKey id="prices" charts={c} pick={pick} />
    </div>
  );
}

export function PriceTable(props: { table: FirstYears; pick: { version: string; baseline: string | null } }) {
  const { table, pick } = props;
  const under = useContext(UnderPair), phone = usePhone();
  // The graph's own key, so it says the chart names, with the full ones on hover (UI-CNAME-003).
  const { names: called } = useContext(ChartExportContext);
  const names = called?.of ?? ((n: string) => n);
  const line = (category: string, version: string | null) => table.lines.find((l) => l.category === category && l.version === version);
  const compared = pick.baseline && pick.baseline !== pick.version ? pick.baseline : null;
  const shown = (
    <div className="table-wrap">
      <table className="next-price-table">
        <thead><tr><th><span title={pick.version} style={{ color: SHOWN }}>{names(pick.version)}</span>{compared && <small title={compared} style={{ color: COMPARED }}>{names(compared)}</small>}</th>{table.periods.map((p) => <th key={p.period}>{p.period}<small>{p.at}</small></th>)}</tr></thead>
        <tbody>
          {[...new Set(table.lines.map((l) => l.category))].map((category) => (
            <tr key={category}>
              <th scope="row">{short(category)}</th>
              {table.periods.map((p, i) => <td key={p.period}>{dollars(line(category, pick.version)?.values[i])}{compared && <small style={{ color: COMPARED }}>{dollars(line(category, compared)?.values[i])}</small>}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  return phone && under ? createPortal(shown, under) : shown;
}
