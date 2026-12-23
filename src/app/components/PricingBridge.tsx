/**
 * The bridge between two pricings (GRA-PBRIDGE-001 to 005, UI-PBRIDGE-001): the move from the compared pricing to the
 * chosen one as steps, one kind of input swapped at a time, in an order the reader can change. Each step's size depends
 * on where it comes, so the order is shown on the chart and kept with a view.
 */
import { About } from "./About.js";
import { useMemo, useState, type DragEvent } from "react";
import type { Table } from "../../contracts/table.js";
import type { VersionPick } from "../../graphing/views.js";
import { versionedDatasets } from "../../graphing/bridge.js";
import { BRIDGE_NODES, bridgeChart, bridgeMixes, bridgeRows, bridgeSteps, bridgeValue, measureText, moveStep, orderFrom, orderWords, periodYears, pricingBridge, type BridgeMeasure, type BridgeStepId } from "../../graphing/pricingBridge.js";
import type { RunMixes } from "../useEngine.js";
import { dollars, millions, Pick, signedDollars, signedMillions, useMixRuns, ViewCard, waterfallDecorate } from "./Views.js";

type Results = Readonly<Record<string, Table>>;
export type ViewOptions = Record<string, string | number | boolean>;

const MEASURES = ["Revenue over a pricing period", "Average price per passenger", "Price for a passenger category"] as const;

const money = (unit: "$000" | "$") => (unit === "$000" ? (v: string) => millions(Number(v)) : (v: string) => dollars(Number(v)));
const signed = (unit: "$000" | "$") => (v: string) => (Number(v) === 0 ? "–" : unit === "$000" ? signedMillions(Number(v)) : signedDollars(Number(v)));

export function PricingBridgeView(props: { results: Results; pick: VersionPick; runMixes?: RunMixes | undefined; versioned: string[]; options?: ViewOptions | undefined; onOptions?: ((o: ViewOptions) => void) | undefined; lastStepName?: string; title?: string; fixed?: boolean; channel?: string }) {
  const { results, pick } = props;
  const chosen = pick.version;
  const compared = pick.baseline && pick.baseline !== chosen ? pick.baseline : null;
  // The order and measure live with the view (kept by "Create view"), else on this page only.
  const [own, setOwn] = useState<ViewOptions>({});
  const opts = props.options ?? own;
  const setOpts = (o: ViewOptions) => (props.onOptions ? props.onOptions({ ...opts, ...o }) : setOwn({ ...opts, ...o }));

  const versioned = useMemo(() => props.versioned.filter((d) => d !== "pricings"), [props.versioned]);
  const steps = useMemo(() => bridgeSteps(versioned, orderFrom(opts.bridgeOrder)).map((s) => (s.id === "settings" && props.lastStepName ? { ...s, name: props.lastStepName } : s)), [versioned, opts.bridgeOrder, props.lastStepName]);
  const mixes = useMemo(() => (compared ? bridgeMixes(compared, chosen, steps) : null), [compared, chosen, steps]);
  const asked = useMixRuns(props.runMixes, props.channel ?? "pricing-bridge", mixes, [...BRIDGE_NODES]);

  const periods = useMemo(() => periodYears(results.prices, chosen), [results.prices, chosen]);
  const years = useMemo(() => [...new Set((results.average_price?.rows ?? []).filter((r) => String(r.Version) === chosen).map((r) => String(r.FY)))], [results.average_price, chosen]);
  const categories = useMemo(() => [...new Set((results.published_charges?.rows ?? []).filter((r) => String(r.Version) === chosen && String(r.Basis) === "Passengers").map((r) => String(r["Published charge"])))], [results.published_charges, chosen]);
  const measureName = MEASURES.includes(String(opts.measure) as never) && (opts.measure !== MEASURES[2] || categories.length) ? String(opts.measure) : MEASURES[0];
  const period = periods.find((p) => p.period === opts.period) ?? periods.find((p) => p.years.length > 1 && periods.indexOf(p) > 0) ?? periods[0];
  const fy = years.includes(String(opts.fy)) ? String(opts.fy) : (period?.years[0] ?? years[0] ?? "");
  const category = categories.includes(String(opts.category)) ? String(opts.category) : (categories[0] ?? "");
  const measure: BridgeMeasure | null =
    measureName === MEASURES[0] ? (period ? { kind: "revenue", years: period.years } : null) : measureName === MEASURES[1] ? (fy ? { kind: "average", fy } : null) : fy && category ? { kind: "category", category, fy } : null;
  const unit = measure?.kind === "revenue" ? "$000" : "$";

  const built = useMemo(() => {
    if (!compared || !measure || !asked.runs) return { bridge: null, error: null };
    try {
      const stages = [bridgeValue(results, measure, compared), ...asked.runs.map((r) => bridgeValue(r.results, measure, null)), bridgeValue(results, measure, chosen)];
      const gap = stages.findIndex((s) => s === null);
      if (gap >= 0) return { bridge: null, error: `There is no ${measureText(measure, null).toLowerCase()} ${gap === 0 ? `for ${compared}` : gap === stages.length - 1 ? `for ${chosen}` : `after the ${steps[gap - 1]!.name} step`}.` };
      return { bridge: pricingBridge(compared, chosen, steps, stages.map((s) => s!)), error: null };
    } catch (e) {
      return { bridge: null, error: e instanceof Error ? e.message : String(e) };
    }
  }, [compared, chosen, measure?.kind, JSON.stringify(measure), asked.runs, results, steps]); // eslint-disable-line react-hooks/exhaustive-deps
  const data = useMemo(() => (built.bridge ? bridgeChart(built.bridge, unit === "$000" ? "$000" : "$ per passenger") : null), [built.bridge, unit]);
  const decorate = useMemo(() => (unit === "$000" ? waterfallDecorate(millions, signedMillions) : waterfallDecorate(dollars, signedDollars)), [unit]);

  // Reordering: buttons, or drag a step onto another.
  const [dragged, setDragged] = useState<BridgeStepId | null>(null);
  const move = (id: BridgeStepId, by: -1 | 1) => setOpts({ bridgeOrder: moveStep(steps, id, by).join(",") });
  const dropOn = (target: BridgeStepId) => (e: DragEvent) => {
    e.preventDefault();
    if (!dragged || dragged === target) return;
    const ids = steps.filter((s) => s.id !== "settings").map((s) => s.id).filter((id) => id !== dragged);
    ids.splice(ids.indexOf(target), 0, dragged);
    setOpts({ bridgeOrder: ids.join(",") });
    setDragged(null);
  };
  const movable = steps.filter((s) => s.id !== "settings");

  const hint = !props.runMixes ? "Mixed runs are not available here." : !compared ? "Choose a pricing to compare with to see the steps from it to the chosen pricing." : asked.busy ? `Running the model ${mixes?.length ?? 0} times in the background…` : "";
  const title = props.title ?? (compared && measure ? `${measureText(measure, measure.kind === "revenue" ? (period?.period ?? null) : null)}: ${compared} to ${chosen}` : "Bridge between two pricings");
  const fmt = money(unit);
  const fmtStep = signed(unit);
  const rows = built.bridge ? bridgeRows(built.bridge) : [];
  return (
    <ViewCard
      title={title}
      controls={props.fixed ? undefined : (
        <>
          <Pick label="Measure" value={measureName} options={MEASURES.filter((m) => m !== MEASURES[2] || categories.length)} onChange={(v) => setOpts({ measure: v })} />
          {measureName === MEASURES[0] && period && <Pick label="Pricing period" value={period.period} options={periods.map((p) => p.period)} onChange={(v) => setOpts({ period: v })} />}
          {measureName !== MEASURES[0] && <Pick label="Year" value={fy} options={years} onChange={(v) => setOpts({ fy: v })} />}
          {measureName === MEASURES[2] && <Pick label="Category" value={category} options={categories} onChange={(v) => setOpts({ category: v })} />}
        </>
      )}
      data={data}
      error={built.error ?? asked.error}
      type="stacked"
      x="Step"
      unit={`${unit === "$000" ? "$000" : "$ per passenger"} · in this order: ${orderWords(steps)}`}
      decorate={decorate}
      fold={false}
      extra={
        <>
          <div className="table-wrap">
            <table className="numbers">
              <thead><tr><th>Step</th><th>Change</th><th>After the step</th></tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.name + i} className={i === 0 || i === rows.length - 1 ? "total" : undefined}>
                    <th scope="row">{i === rows.length - 1 ? `${r.name} (total change)` : r.name}</th>
                    <td className="num">{r.change === null ? "" : fmtStep(r.change)}</td>
                    <td className="num">{fmt(r.level)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!props.fixed && <div className="bridge-order">
            <b>Order of the steps</b><About>Drag a step, or use the arrows. Each step swaps that input from {compared ?? "the compared pricing"} to {chosen}'s and prices again, so a step's size depends on where it comes. Pricing periods and price path always come last.</About>
            <ol>
              {movable.map((s, i) => (
                <li key={s.id} draggable onDragStart={() => setDragged(s.id)} onDragOver={(e) => e.preventDefault()} onDrop={dropOn(s.id)}>
                  <span className="grip" aria-hidden>⋮⋮</span> {s.name} <span className="hint">({s.datasets.join(", ")})</span>
                  <button className="link" disabled={i === 0} onClick={() => move(s.id, -1)} aria-label={`Move ${s.name} earlier`}>↑</button>
                  <button className="link" disabled={i === movable.length - 1} onClick={() => move(s.id, 1)} aria-label={`Move ${s.name} later`}>↓</button>
                </li>
              ))}
              <li className="hint">Pricing periods and price path</li>
            </ol>
            {opts.bridgeOrder ? <button className="link" onClick={() => setOpts({ bridgeOrder: "" })}>Back to the starting order</button> : null}
          </div>}
        </>
      }
      note={built.bridge ? `The steps add exactly from ${compared}'s figure to ${chosen}'s. Steps that change nothing are left off the chart and shown in the table.` : hint}
    />
  );
}
