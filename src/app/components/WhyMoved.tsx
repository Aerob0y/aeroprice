/**
 * "Why did the price move" (UI-WHY-001): six small panels side by side, the chosen pricing beside the one it is
 * compared with, each opening its own page, then on to the bridge between the two.
 */
import { useMemo } from "react";
import type { Table } from "../../contracts/table.js";
import type { VersionPick } from "../../graphing/views.js";
import { whyMovedPanels, type WhyPanelId } from "../../graphing/whyMoved.js";
import { stepOf, storyTab, type StepChart } from "../story.js";
import { Chart } from "./Chart.js";

type Results = Readonly<Record<string, Table>>;

/** The page each panel opens (UI-WHY-001). */
export const WHY_LINKS: Record<WhyPanelId, StepChart> = {
  passengers: { kind: "preset", preset: "passengersByMarket" },
  opex: { kind: "view", name: "opexByDivision" },
  capex: { kind: "view", name: "capexByGroup" },
  wacc: { kind: "view", name: "waccByYear" },
  aeroShare: { kind: "view", name: "aeroShare" },
  price: { kind: "view", name: "averagePrice" },
};

const signed = (n: number, f: (x: number) => string) => (n === 0 ? "no change" : `${n > 0 ? "+" : "−"}${f(Math.abs(n))}`);
const CHANGE: Record<WhyPanelId, (v: number) => string> = {
  passengers: (v) => `${signed(v, (x) => (x / 1e6).toLocaleString("en-NZ", { maximumFractionDigits: 2 }) + "m")} passengers over the years shown`,
  opex: (v) => `${signed(v, (x) => "$" + (x / 1000).toLocaleString("en-NZ", { maximumFractionDigits: 1 }) + "m")} over the years shown`,
  capex: (v) => `${signed(v, (x) => "$" + (x / 1000).toLocaleString("en-NZ", { maximumFractionDigits: 1 }) + "m")} commissioned over the years shown`,
  wacc: (v) => `${signed(v * 100, (x) => x.toLocaleString("en-NZ", { maximumFractionDigits: 2 }) + " pts")} in the last year`,
  aeroShare: (v) => `${signed(v * 100, (x) => x.toLocaleString("en-NZ", { maximumFractionDigits: 1 }) + " pts")} in the last year`,
  price: (v) => `${signed(v, (x) => "$" + x.toFixed(2))} a passenger in the last year`,
};

export function WhyMoved({ results, pick, go }: { results: Results; pick: VersionPick; go?: ((tab: string) => void) | undefined }) {
  const compared = pick.baseline && pick.baseline !== pick.version ? pick.baseline : null;
  const panels = useMemo(() => whyMovedPanels(results, pick.version, compared), [results, pick.version, compared]);
  const open = (id: WhyPanelId) => {
    const at = stepOf(WHY_LINKS[id]);
    if (at && go) go(storyTab(at.topic, at.step));
  };
  return (
    <section className="panel view why-moved">
      <p className="hint">{compared ? `${pick.version} (solid) against ${compared} (the second line), year by year. Each panel opens its own page.` : "Choose a pricing to compare with to see both side by side."}</p>
      <div className="why-grid">
        {panels.map((p) => (
          <div key={p.id} className="why-panel">
            <div className="row">
              <strong>{p.title}</strong>
              <span className="spacer" />
              {go && <button className="link" onClick={() => open(p.id)}>Open</button>}
            </div>
            {p.change !== null && compared && <p className="hint">{pick.version}: {CHANGE[p.id](Number(p.change))}</p>}
            {p.data ? <Chart data={p.data} type="line" title={p.title} unit={p.data.unit ?? undefined} fold={false} height={220} /> : <p className="hint">No figures for this panel.</p>}
          </div>
        ))}
      </div>
      {go && compared && <div className="row story-next"><span className="spacer" /><button className="primary" onClick={() => go(storyTab("changes", 2))}>Next: the bridge from {compared} to {pick.version} →</button></div>}
    </section>
  );
}
