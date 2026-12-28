/**
 * What a page's input does to the price (UI-NEXT-005): the average price per passenger of the shown scenario, less the
 * same scenario with that input taken from the compared one, by year and by pricing period. On Revenue, Prices and
 * Compare it is the whole difference between the two. `swapped` names the one input that differs when the base is compared
 * with itself on another version of it (UI-NEXT-026): the results then hold that run already.
 */
import { useContext, useMemo } from "react";
import type { ModelState } from "../../../contracts/state.js";
import type { Table } from "../../../contracts/table.js";
import { effectMix, priceEffect, toYears, type Place } from "../../next.js";
import { ChartExportContext } from "../../chartStyle.js";
import type { RunMixes } from "../../useEngine.js";
import { signedDollars, useMixRuns } from "../Views.js";
import { PairContext, PairFrame } from "./pair.js";
import { MiniChart } from "./MiniChart.js";
import { Fit } from "./NextHome.js";

const NAMES = { traffic: "Passengers", opex: "Operating costs", capex: "The capital plan" } as const;
const INPUTS = { traffic: "passenger forecast", opex: "operating cost inputs", capex: "capital plan" } as const;

/** Each pricing period's first and last year, to shade. */
const bandsOf = (years: readonly { fy: string; period: string }[]) => [...new Set(years.map((y) => y.period))].map((name) => { const own = years.filter((y) => y.period === name); return { name, first: own[0]!.fy, last: own[own.length - 1]!.fy }; });

export function EffectCard(props: { place: Place; raw: ModelState; hasPricings: boolean; pick: { version: string; baseline: string | null }; results: Readonly<Record<string, Table | undefined>>; runMixes: RunMixes; swapped?: string | null; years: readonly string[] | null }) {
  const { pick, results, place } = props;
  const dataset = place.dataset;
  const { names } = useContext(ChartExportContext);
  const short = (n: string) => names?.of(n) ?? n;
  const asked = useMemo(() => {
    if (!dataset || props.swapped) return { mix: null, error: null };
    try { return { mix: effectMix(props.raw, props.hasPricings, dataset, pick), error: null }; } catch (e) { return { mix: null, error: e instanceof Error ? e.message : String(e) }; }
  }, [props.raw, props.hasPricings, dataset, props.swapped, pick.version, pick.baseline]);
  const same = !!dataset && (props.swapped ? props.swapped !== dataset : !asked.mix);
  const mixes = useMemo(() => (asked.mix ? [asked.mix] : null), [asked.mix]);
  const run = useMixRuns(props.runMixes, "price-effect", mixes, ["average_price"]);
  const other = !dataset || (props.swapped && !same) ? { table: results.average_price, version: pick.baseline ?? "" } : run.runs?.[0] ? { table: run.runs[0].results.average_price, version: run.runs[0].label } : null;
  const effect = useMemo(() => (other && pick.baseline ? priceEffect(results.average_price, pick.version, other.table, other.version) : null), [results.average_price, other?.table, other?.version, pick.version, pick.baseline]);
  const failed = asked.error ?? run.error ?? Object.values(run.runs?.[0]?.errors ?? {})[0] ?? null;
  const pair = useContext(PairContext);
  const own = props.years ?? effect?.years.map((y) => y.fy) ?? [];
  const years = pair?.shared.years ?? own;
  const title = dataset ? `${NAMES[dataset]}: effect on the price` : "Change in the price", unit = `$ per passenger${pick.baseline ? `, against ${short(pick.baseline)}` : ""}`;
  const graph = (w: number, h: number, beside?: { up: number; down: number }) => <MiniChart w={w} h={h} beside={beside} left={46} axis signed label="Effect on the average price per passenger, by year" years={years} periods={bandsOf(effect!.years.filter((y) => years.includes(y.fy)))} bars={[{ name: "Average price per passenger", values: toYears(effect!.years.map((y) => y.fy), effect!.years.map((y) => y.value), years) }]} fmt={(v) => (v === 0 ? "$0" : signedDollars(v))} />;
  const table = effect && <div className="table-wrap"><table className="next-periods">
            <thead><tr>{effect.periods.map((p) => <th key={p.period} scope="col">{p.period}</th>)}</tr></thead>
            <tbody><tr>{effect.periods.map((p) => <td key={p.period} className="num">{Math.abs(p.value) < 0.005 ? "–" : signedDollars(p.value)}</td>)}</tr></tbody>
          </table></div>;
  if (pair?.side && pair.shared.height && effect?.years.length && !failed) {
    const values = effect.years.filter((y) => years.includes(y.fy)).map((y) => y.value);
    return <PairFrame title={title} unit={unit} unitText={unit} years={own} low={Math.min(0, ...values)} high={Math.max(0, ...values)} draw={graph}>{table}</PairFrame>;
  }
  return (
    <div className="next-price next-effect" aria-label="Effect on the price">
      <span className="next-graph-name"><b>{dataset ? `${NAMES[dataset]}: effect on the price` : "Change in the price"}</b> <span title={pick.baseline ?? undefined}>$ per passenger{pick.baseline ? `, against ${short(pick.baseline)}` : ""}</span></span>
      {!pick.baseline ? <p className="hint">No scenario to compare with is chosen.</p>
        : failed ? <div className="issue error">{failed}</div>
        : same ? <p className="hint">{short(pick.version)} and {short(pick.baseline)} use the same {INPUTS[dataset]}.</p>
        : !effect ? <p className="hint">Working it out…</p>
        : !effect.years.length ? <p className="hint">No years are priced in both.</p>
        : <>
          <Fit draw={(w, h) => graph(w, h)} />
          {table}
        </>}
    </div>
  );
}
