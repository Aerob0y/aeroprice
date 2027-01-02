/**
 * Costs (UI-PG-COST-002 to 008): what it costs to run the airport, and what costs do to the price. The figure and the list
 * that changes it stand on one card; the answer stands beside the page. What is drawn is in `pages/costs.ts`.
 */
import { useMemo, useState } from "react";
import { allCosts, average, chargedEach, chargedShare, costSeries, COST_CUTS, divisionLines, moved, type CostCut } from "../../pages/costs.js";
import { dollars, dollarTick, type FigSeries } from "../../pages/figure.js";
import { compared, drawnYears, keyNames, packChart, yearSums, YOURS } from "../../pages/passengers.js";
import { isEmpty, isOut, setDivision, setOut } from "../../pages/trial.js";
import { BLOCK_NAMES, withTerm } from "../../pages/words.js";
import type { Workspace } from "../../pages/workspace.js";
import type { FigureProps } from "./Figure.js";
import { FigureCard, Stepper } from "./parts.js";
import { Stage } from "./Stage.js";
import { TRIAL, useTrialTables } from "./useTrial.js";
import "./costs.css";

const money = dollars(2), TABLES = ["opex_forecast", "opex_per_passenger"], one = (v: number) => v.toFixed(1), share = (v: number) => `${v.toFixed(1)}%`;
/** The engine holds a change of costs between these. */
const LEAST = -100, MOST = 100;

/** A cost a year: the scenario's, or what the trial makes it with the scenario's under it (UI-PG-COST-004). */
function Cost(props: { own: number; tried: number | null }) {
  const now = props.tried !== null && one(props.tried) !== one(props.own) ? one(props.tried) : null;
  return <span className="pg-costs-sum">{now === null ? <b>{one(props.own)}</b> : <><b className="pg-costs-now">{now}</b><small>was {one(props.own)}</small></>}</span>;
}

export function CostsPage(props: { ws: Workspace }) {
  const { ws } = props, { shown, against, results, trial, periods } = ws;
  useTrialTables(ws, TABLES);
  const [cut, setCut] = useState<CostCut>("division");
  const forecast = results.opex_forecast ?? results["input:opex"], each = results.opex_per_passenger, traffic = results["input:traffic"], empty = isEmpty(trial);
  // The last answer stays until the next is in; with nothing changed there is none.
  const tried = empty ? null : ws.tried.results, triedForecast = tried?.opex_forecast, triedEach = tried?.opex_per_passenger;
  const years = useMemo(() => drawnYears(periods, forecast, shown), [periods, forecast, shown]);
  const d = useMemo(() => {
    const names = keyNames(shown, against, ws.nameOf), side = (v: string) => ({ costs: allCosts(forecast, v, years), passengers: yearSums(traffic, v, "Passengers", years) });
    const own = { name: names.shown, ...side(shown) }, theirs = against === null ? null : { name: names.against, ...side(against) };
    const trying = triedForecast && triedEach ? { costs: allCosts(triedForecast, TRIAL, years), passengers: yearSums(triedEach, TRIAL, "Passengers", years) } : null;
    const divisions = divisionLines(forecast, shown, years), after = trying && new Map(divisionLines(triedForecast, TRIAL, years).map((l) => [l.division, average(years.map((_, i) => l.values[i] ?? 0))]));
    const lines = (mine: (number | null)[], other: (number | null)[] | null, trialled: (number | null)[] | null): FigSeries[] => {
      const line = trialled && moved(mine, trialled);
      return [{ name: names.shown, role: "shown", values: mine }, ...(other ? [{ name: names.against, role: "against" as const, values: other }] : []), ...(line ? [{ name: YOURS, role: "trial" as const, values: line }] : [])];
    };
    return {
      costs: costSeries(forecast, shown, years, cut, divisions, own, theirs, trying),
      list: divisions.map((l) => ({ ...l, own: average(years.map((_, i) => l.values[i] ?? 0)), tried: after && (after.get(l.division) ?? 0) })),
      all: { own: average(own.costs), tried: trying && average(trying.costs) },
      charged: lines(chargedEach(each, shown, years), against === null ? null : chargedEach(each, against, years), trying && chargedEach(triedEach, TRIAL, years)),
      share: lines(chargedShare(each, shown, years, own.costs), theirs && chargedShare(each, against!, years, theirs.costs), trying && chargedShare(triedEach, TRIAL, years, trying.costs)),
    };
  }, [forecast, each, traffic, shown, against, ws.nameOf, years, cut, triedForecast, triedEach]);
  // The trial's line waits, dimmed, for the next answer.
  const aged = (list: FigSeries[]) => (ws.tried.busy ? list.map((s) => (s.role === "trial" ? { ...s, stale: true } : s)) : list);
  const sub = compared(shown, against), cost = withTerm(BLOCK_NAMES.Opex!), per = cut === "per", span = years.length > 1 ? `${years[0]} to ${years[years.length - 1]}` : years[0] ?? "";

  // UI-PG-058, 059: nothing is taken into the trial while it is being kept, or where no change can be tried on the scenario.
  const shut = !!ws.keeping || !!ws.barred;
  const list = (
    <div className="pg-costs-list" role="group" aria-label="Change the running costs">
      <div className="pg-costs-head"><span>{`Average, ${span}`}</span><span>$m a year</span><span>Change</span></div>
      <div className="pg-costs-row pg-costs-all"><span className="pg-costs-name"><span>All running costs</span></span><Cost {...d.all} /><Stepper bare size="small" label="All running costs" value={trial.costs} onChange={(costs) => ws.setTrial({ ...trial, costs })} unit="%" min={LEAST} max={MOST} disabled={shut} /></div>
      <div className="pg-costs-rows">
        {d.list.map((l) => {
          // UI-PG-COST-009: taken out, what it was changed by is kept, and is there again when it is put back.
          const at = trial.divisions[l.division] ?? 0, set = (v: number) => ws.setTrial(setDivision(trial, l.division, v)), taken = !!trial.out?.includes(l.division), out = isOut(trial, l.division);
          return (
            <div key={l.division} className={out ? "pg-costs-row pg-costs-out" : "pg-costs-row"}>
              <span className="pg-costs-name">
                <span>{(cut === "division" || per) && <i style={{ background: l.color }} aria-hidden="true" />}<span>{l.name}</span></span>
                {!l.fromProjects && <button className="pg-costs-take" aria-label={`${out ? "Put back" : "Take out"} ${l.name}`} disabled={shut} onClick={() => (taken ? ws.setTrial(setOut(trial, l.division, false)) : out ? set(0) : ws.setTrial(setOut(trial, l.division, true)))}>{out ? "Put back" : "Take out"}</button>}
              </span>
              <Cost own={l.own} tried={l.tried} />
              {l.fromProjects ? <button className="pg-act" onClick={() => ws.go("pg:projects")}>Projects</button> : <Stepper bare size="small" label={l.name} value={at} onChange={set} unit="%" min={LEAST} max={MOST} disabled={shut || taken} />}
            </div>
          );
        })}
      </div>
    </div>
  );
  /** A figure of this page: large, with the list beside it; small, the figure alone. */
  const figure = (f: Omit<FigureProps, "x" | "bands" | "sub">, chart: { node: string; measure: string; series: string | null } | null, small: boolean, cuts = false) => (
    <FigureCard tone="cause" {...f} small={small} sub={sub} x={years} bands={periods} {...(cuts ? { cut: { label: "Cut by", options: COST_CUTS, value: cut, onChange: (id: string) => setCut(id as CostCut) } } : {})}
      onPack={chart && !ws.readOnly && !ws.presenting ? () => ws.pack(packChart(`pages:${chart.node}:${chart.series ?? ""}:${shown}:${against ?? ""}`, f.title, { ...chart, type: chart.node === "opex_per_passenger" ? "bar" : "stacked" }, ws, years)) : undefined}>
      {list}
    </FigureCard>
  );
  return (
    <div className="pg-costs" aria-busy={!empty && ws.tried.busy}>
      <Stage side="under" figures={[
        { id: "costs", title: "Running costs", render: (small) => figure({ title: per ? "Running costs per passenger" : cost, unit: per ? "$ per passenger" : "$ million", series: aged(d.costs), stacked: cut !== "total", fmt: per ? money : one, axis: per ? dollarTick : (v) => String(Number(v.toFixed(2))) }, per || !results.opex_forecast ? null : { node: "opex_forecast", measure: "Amount", series: cut === "total" ? null : cut === "pool" ? "Pool" : "Division" }, small, true) },
        { id: "charged", title: "Charged to airlines per passenger", render: (small) => figure({ title: "Charged to airlines per passenger", unit: "$ per passenger", series: aged(d.charged), fmt: money, axis: dollarTick }, { node: "opex_per_passenger", measure: "Opex per passenger", series: null }, small) },
        { id: "share", title: "Share charged to airlines", render: (small) => figure({ title: "Share charged to airlines", unit: "% of running costs", series: aged(d.share), fmt: share, axis: (v) => `${v}%` }, null, small) },
      ]} />
    </div>
  );
}
