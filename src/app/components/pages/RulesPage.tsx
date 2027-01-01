/** Rules (UI-PG-015): a stand-in until the page is built, the price path as the scenario has it or smooth. */
import type { Workspace } from "../../pages/workspace.js";

export function RulesPage(props: { ws: Workspace }) {
  const { ws } = props, { trial } = ws, smooth = trial.path?.kind === "overall";
  return (
    <section className="pg-stand pg-stand-cause">
      <header><h2>How should the price move over time?</h2><p>Price path</p></header>
      <div className="pg-stand-acts">
        <button className="pg-button" aria-pressed={!trial.path} onClick={() => ws.setTrial({ ...trial, path: null })}>{`As ${ws.shown}`}</button>
        <button className="pg-button" aria-pressed={smooth} onClick={() => ws.setTrial({ ...trial, path: { kind: "overall", steady: "Real price" } })}>Smooth over all periods</button>
      </div>
    </section>
  );
}
