/** Costs (UI-PG-015): a stand-in until the page is built, all running costs in steps of 1%. */
import type { Workspace } from "../../pages/workspace.js";

export function CostsPage(props: { ws: Workspace }) {
  const { ws } = props, { trial } = ws, by = (step: number) => ws.setTrial({ ...trial, costs: Math.max(-100, trial.costs + step) });
  return (
    <section className="pg-stand pg-stand-cause">
      <header><h2>All running costs</h2><p>{`% more or less than ${ws.shown}`}</p></header>
      <div className="pg-stand-acts"><button className="pg-button" onClick={() => by(-1)}>−1%</button><output>{`${trial.costs > 0 ? "+" : trial.costs < 0 ? "−" : ""}${Math.abs(trial.costs)}%`}</output><button className="pg-button" onClick={() => by(1)}>+1%</button></div>
    </section>
  );
}
