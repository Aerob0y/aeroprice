/** Passengers (UI-PG-015): a stand-in until the page is built, every year's growth up or down by a point. */
import { useMemo } from "react";
import type { Workspace } from "../../pages/workspace.js";
import { growthOf, shiftGrowth, trialBase } from "../../tryIt.js";

export function PassengersPage(props: { ws: Workspace }) {
  const { ws } = props, { model, shown, results, trial } = ws, actuals = ws.ctx.actualYears?.["input:traffic"];
  const base = useMemo(() => { try { return trialBase(model, shown, results.average_price, actuals); } catch { return null; } }, [model, shown, results.average_price, actuals]);
  const by = (points: number) => base && ws.setTrial({ ...trial, growth: shiftGrowth(base, trial.growth, points) });
  return (
    <section className="pg-stand pg-stand-cause">
      <header><h2>Passenger growth</h2><p>{`% a year, ${shown}`}</p></header>
      {base ? <>
        <div className="pg-stand-acts"><span>Every year</span><button className="pg-button" onClick={() => by(-1)}>−1%</button><button className="pg-button" onClick={() => by(1)}>+1%</button></div>
        <dl className="pg-stand-years">{base.open.map((fy) => <div key={fy} className={trial.growth[fy] === undefined ? undefined : "on"}><dt>{`FY${fy}`}</dt><dd>{`${growthOf(base, trial.growth, fy).toFixed(1)}%`}</dd></div>)}</dl>
      </> : <p className="pg-none">{`${shown} has no forecast years to change.`}</p>}
    </section>
  );
}
