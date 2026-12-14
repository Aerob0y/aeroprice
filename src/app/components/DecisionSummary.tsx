/**
 * The Options tab's first step (UI-OPT-SUM-001, GRA-DEC-SUM-001 to 003): every pricing decision with the chosen
 * version's setting, the compared-with version's, and the change in average price per passenger it causes, from
 * background mixed runs that change one decision at a time. Nothing is saved.
 */
import { useMemo, useState } from "react";
import type { Table } from "../../contracts/table.js";
import { OTHER_ROW, summaryChanges, summaryRows, summaryRuns, type PricingOf } from "../../graphing/decisionSummary.js";
import { distinctValues, periodStarts, type VersionPick } from "../../graphing/views.js";
import { storyTab, TOPICS, type TopicId } from "../story.js";
import type { RunMixes } from "../useEngine.js";
import { Pick, useMixRuns } from "./Views.js";

type Results = Readonly<Record<string, Table>>;

const NODES = ["average_price"];
const noPricing: PricingOf = () => ({});

/** Where a decision is told in the story: the Pricing tab's page for it, or the step about that dataset. */
function stepOf(id: string): { topic: TopicId; step: number } | null {
  const views: Record<string, string> = { traffic: "trafficChange", capex: "capexMoved", allocators: "poolSplit", wacc: "waccCalculator", pricingPeriods: "pricingPeriods", priceEscalation: "pricingSettings", priceRise: "settingWhatIf", tilt: "settingWhatIf", wipReturn: "settingWhatIf", revaluation: "settingWhatIf" };
  for (const t of TOPICS) {
    const i = t.steps.findIndex((s) => (s.chart.kind === "decision" && s.chart.decision === id) || (s.chart.kind === "view" && s.chart.name === views[id]));
    if (i >= 0) return { topic: t.id, step: i + 1 };
  }
  return null;
}

const money = (v: string) => `$${Number(v).toFixed(2)}`;
function signed(v: string): string {
  const n = Number(v);
  const s = Math.abs(n).toFixed(2);
  return s === "0.00" ? "$0.00" : `${n > 0 ? "+" : "-"}$${s}`;
}

export function DecisionSummary({ results, pick, runMixes, pricing = noPricing, go }: { results: Results; pick: VersionPick; runMixes?: RunMixes | undefined; pricing?: PricingOf | undefined; go?: ((tab: string) => void) | undefined }) {
  const b = pick.baseline && pick.baseline !== pick.version ? pick.baseline : null;
  const rows = useMemo(() => summaryRows(results, pricing, pick.version, b), [results, pricing, pick.version, b]);
  const runs = useMemo(() => (b ? summaryRuns(rows, pricing, pick.version, b) : []), [rows, pricing, pick.version, b]);
  const table = results.average_price;
  const mine = table ? { ...table, rows: table.rows.filter((r) => r.Version === pick.version) } : null;
  const years = mine ? distinctValues(mine, "FY") : [];
  const starts = mine ? periodStarts(mine).map((p) => p.at) : [];
  const [year, setYear] = useState("");
  const fy = years.includes(year) ? year : (starts.find((s) => years.includes(s)) ?? years[0] ?? "");
  const [stopped, setStopped] = useState<string | null>(null);
  const key = `${pick.version}|${b ?? ""}`;
  const off = stopped === key;
  const mixes = useMemo(() => (off || !runs.length ? null : runs.map((r) => r.mix)), [runs, off]);
  const asked = useMixRuns(runMixes, "summary", mixes, NODES);
  const built = useMemo(() => {
    try {
      return { s: asked.runs && fy ? summaryChanges(runs, asked.runs.map((r) => r.results), fy) : null, error: null };
    } catch (e) {
      return { s: null, error: e instanceof Error ? e.message : String(e) };
    }
  }, [runs, asked.runs, fy]);
  const stop = () => {
    setStopped(key);
    // An empty request on the same channel stops the running one between runs (ENG-019).
    if (runMixes) void runMixes("summary", [], []);
  };
  const s = built.s;
  const differing = rows.filter((r) => r.differs).length;
  const hint = !b
    ? "Choose a version to compare with at the top to see what each decision changes."
    : !runMixes
      ? "Mixed runs are not available here, so the change in price is not shown."
      : off
        ? "Stopped. Press Run to work out what each decision changes."
        : asked.busy
          ? `Re-pricing ${pick.version} ${runs.length} times in the background, once per decision set differently…`
          : "";
  return (
    <section className="panel view decision-summary">
      <div className="controls">
        {b && <Pick label="Year" value={fy} options={years} onChange={setYear} />}
        {b && runMixes && (off ? <button onClick={() => setStopped(null)}>Run</button> : asked.busy ? <button onClick={stop}>Stop</button> : null)}
      </div>
      <table className="decision-options summary-table">
        <thead>
          <tr>
            <th>Decision</th>
            <th>{pick.version}</th>
            {b && <th>{b}</th>}
            {b && <th className="num">Change in price per passenger{fy ? `, ${fy}` : ""}</th>}
          </tr>
        </thead>
        <tbody>
          {b && s && (
            <tr className="summary-total"><td>Average price per passenger</td><td>{money(s.chosenPrice)}</td><td>{money(s.comparedPrice)}</td><td className="num">{signed(s.total)}</td></tr>
          )}
          {rows.map((r) => {
            const to = stepOf(r.id);
            return (
              <tr key={r.id} className={r.differs ? "differs" : undefined}>
                <td>{to && go ? <button className="link" onClick={() => go(storyTab(to.topic, to.step))}>{r.label}</button> : r.label}</td>
                <td>{r.chosen}</td>
                {b && <td>{r.differs ? r.compared : "same"}</td>}
                {b && <td className="num">{!r.differs ? "" : s && s.changes[r.id] !== undefined ? signed(s.changes[r.id]!) : "…"}</td>}
              </tr>
            );
          })}
          {b && s && (
            <tr><td>{OTHER_ROW}</td><td colSpan={2} className="hint">Inputs that are not a decision (such as CPI, opex or other revenue), and decisions acting together</td><td className="num">{signed(s.other)}</td></tr>
          )}
        </tbody>
      </table>
      {b && s && (
        <p className="hint">
          Each change is {pick.version}'s price less {pick.version} re-priced with only that decision as in {b}: what {pick.version}'s setting adds. The column adds up to the whole change from {b}. {differing === 0 ? "No decision is set differently." : ""} Nothing is saved.
        </p>
      )}
      {hint && <p className="hint">{hint}</p>}
      {(built.error ?? asked.error) && <div className="issue error">{built.error ?? asked.error}</div>}
    </section>
  );
}
