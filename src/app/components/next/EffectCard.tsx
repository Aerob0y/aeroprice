/**
 * What a page's input does to the price (UI-NEXT-005): the average price per passenger of the shown scenario, less the
 * same scenario with that input taken from the compared one, by year and by pricing period. On Revenue, Prices and
 * Compare it is the whole difference between the two.
 */
import { useContext, useMemo } from "react";
import type { ModelState } from "../../../contracts/state.js";
import type { Table } from "../../../contracts/table.js";
import { effectMix, priceEffect, type Place } from "../../next.js";
import { ChartExportContext } from "../../chartStyle.js";
import type { RunMixes } from "../../useEngine.js";
import { signedDollars, useMixRuns } from "../Views.js";
import { MiniChart } from "./MiniChart.js";

const NAMES = { traffic: "Passengers", opex: "Operating costs", capex: "The capital plan" } as const;
const INPUTS = { traffic: "passenger forecast", opex: "operating cost inputs", capex: "capital plan" } as const;

/** Each pricing period's first and last year, to shade. */
const bandsOf = (years: readonly { fy: string; period: string }[]) => [...new Set(years.map((y) => y.period))].map((name) => { const own = years.filter((y) => y.period === name); return { name, first: own[0]!.fy, last: own[own.length - 1]!.fy }; });

export function EffectCard(props: { place: Place; raw: ModelState; hasPricings: boolean; pick: { version: string; baseline: string | null }; results: Readonly<Record<string, Table | undefined>>; runMixes: RunMixes; go: (tab: string) => void }) {
  const { pick, results, place } = props;
  const dataset = place.dataset;
  const { names } = useContext(ChartExportContext);
  const short = (n: string) => names?.of(n) ?? n;
  const asked = useMemo(() => {
    if (!dataset) return { mix: null, error: null };
    try { return { mix: effectMix(props.raw, props.hasPricings, dataset, pick), error: null }; } catch (e) { return { mix: null, error: e instanceof Error ? e.message : String(e) }; }
  }, [props.raw, props.hasPricings, dataset, pick.version, pick.baseline]);
  const mixes = useMemo(() => (asked.mix ? [asked.mix] : null), [asked.mix]);
  const run = useMixRuns(props.runMixes, "price-effect", mixes, ["average_price"]);
  const other = !dataset ? { table: results.average_price, version: pick.baseline ?? "" } : run.runs?.[0] ? { table: run.runs[0].results.average_price, version: run.runs[0].label } : null;
  const effect = useMemo(() => (other && pick.baseline ? priceEffect(results.average_price, pick.version, other.table, other.version) : null), [results.average_price, other?.table, other?.version, pick.version, pick.baseline]);
  const failed = asked.error ?? run.error ?? Object.values(run.runs?.[0]?.errors ?? {})[0] ?? null;
  return (
    <section className="next-card next-effect" aria-label="Effect on the price">
      <h2>{dataset ? `${NAMES[dataset]}: effect on the price` : "Change in the price"}</h2>
      {!pick.baseline ? <p className="hint">No scenario to compare with is chosen.</p>
        : failed ? <div className="issue error">{failed}</div>
        : dataset && !asked.mix ? <p className="hint">{short(pick.version)} and {short(pick.baseline)} use the same {INPUTS[dataset]}.</p>
        : !effect ? <p className="hint">Working it out…</p>
        : !effect.years.length ? <p className="hint">No years are priced in both.</p>
        : <>
          <p className="next-against" title={pick.baseline}>$ per passenger, against {short(pick.baseline)}</p>
          <MiniChart w={280} h={170} left={44} axis signed label="Effect on the average price per passenger, by year" years={effect.years.map((y) => y.fy)} periods={bandsOf(effect.years)} bars={[{ name: "Average price per passenger", values: effect.years.map((y) => y.value) }]} fmt={(v) => (v === 0 ? "$0" : signedDollars(v))} />
          <table className="next-periods"><tbody>{effect.periods.map((p) => <tr key={p.period}><th scope="row">{p.period}</th><td className="num">{Math.abs(p.value) < 0.005 ? "–" : signedDollars(p.value)}</td></tr>)}</tbody></table>
        </>}
      {place.id !== "prices" && <button className="link" onClick={() => props.go("st:prices:1")}>Prices →</button>}
    </section>
  );
}
