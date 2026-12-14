/**
 * Decision steps (GRA-DEC-001 to 004, UI-STORY-009, UI-DEC-ALT-001): the options for one pricing choice drawn side by
 * side, one line per priced version that sets the choice's switch differently, with each option's setting listed
 * above the charts. "Try the alternative" re-prices the chosen version with only the switch changed, in the
 * background, without saving it, and adds each run as one more line.
 */
import { useMemo, useState } from "react";
import type { Table } from "../../contracts/table.js";
import { alternativeRuns, CHART_TITLES, DECISION_NODES, decisionChartData, decisionOptions, DECISIONS, pricedVersions, settingWords, WHAT_IF_SETTINGS, withRuns, type DecisionId } from "../../graphing/decisions.js";
import type { ChartData } from "../../contracts/chart.js";
import type { VersionPick } from "../../graphing/views.js";
import type { RunMixes } from "../useEngine.js";
import { Chart } from "./Chart.js";
import { useMixRuns } from "./Views.js";

export function DecisionStep({ id, results, pick, runMixes }: { id: DecisionId; results: Readonly<Record<string, Table>>; pick: VersionPick; runMixes?: RunMixes | undefined }) {
  const d = DECISIONS[id];
  const options = useMemo(() => decisionOptions(results["input:parameters"], pricedVersions(results.average_price), pick, d.switches), [results, pick, d]);
  const alternatives = useMemo(() => alternativeRuns(id, results["input:parameters"], options), [id, results, options]);
  // The runs start only when asked for, for this version, and stop when the version changes or Stop is pressed.
  const [asked, setAsked] = useState<string | null>(null);
  const on = asked === pick.version && alternatives.length > 0;
  const mixes = useMemo(() => (on ? alternatives.map((a) => a.mix) : null), [on, alternatives]);
  const run = useMixRuns(runMixes, "decision", mixes, DECISION_NODES);
  const shown = useMemo(() => (run.runs ? withRuns(results, run.runs) : results), [results, run.runs]);
  const versions = [...options.map((o) => o.version), ...(run.runs ? alternatives.map((a) => a.label) : [])];
  const charts = useMemo(
    () =>
      d.charts.map((c) => {
        try {
          return { c, data: versions.length ? decisionChartData(c, shown, versions) : null, error: null };
        } catch (e) {
          return { c, data: null, error: e instanceof Error ? e.message : String(e) };
        }
      }),
    [d, shown, versions.join("|")], // eslint-disable-line react-hooks/exhaustive-deps
  );
  if (!options.length) return <p className="hint">No priced results for {pick.version} yet.</p>;
  const stop = () => {
    setAsked(null);
    // An empty request on the same channel stops the running one between runs (ENG-019).
    if (runMixes) void runMixes("decision", [], []);
  };
  return (
    <section className="panel view decision">
      <table className="decision-options">
        <thead>
          <tr><th>Option (version)</th><th>Setting</th></tr>
        </thead>
        <tbody>
          {options.map((o, i) => (
            <tr key={o.version}><td>{o.version}{i === 0 ? " (chosen)" : ""}</td><td>{settingWords(results["input:parameters"], o.version, id)}</td></tr>
          ))}
          {run.runs && alternatives.map((a) => (
            <tr key={a.label}><td>{options[0]!.version} with only this changed (not saved)</td><td>{a.words}</td></tr>
          ))}
        </tbody>
      </table>
      {options.length < 2 && (
        <p className="hint">No other priced version sets {d.what} differently from {pick.version}. {runMixes ? "Try the alternative to see it side by side, or add" : "Add"} a version that changes it.</p>
      )}
      {options.length > 1 && (
        <p className="hint">Each line is a version with a different setting. Versions can differ in other inputs too{runMixes ? ": try the alternative to change only this setting" : ""}.</p>
      )}
      {runMixes && alternatives.length > 0 && (
        <div className="row">
          {!on && <button onClick={() => setAsked(pick.version)}>Try the alternative</button>}
          {on && run.busy && <><span className="hint">Re-pricing {pick.version} {alternatives.length === 1 ? "once" : `${alternatives.length} times`} in the background…</span> <button onClick={stop}>Stop</button></>}
          {on && !run.busy && <button className="link" onClick={() => setAsked(null)}>Hide the alternative</button>}
        </div>
      )}
      {run.error && <div className="issue error">{run.error}</div>}
      <div className="decision-grid">
        {charts.map(({ c, data, error }) => (
          <div key={c}>
            {error && <div className="issue error">{error}</div>}
            {data && <Chart data={ownColours(data)} type="line" title={CHART_TITLES[c].title} unit={CHART_TITLES[c].unit} height={300} />}
          </div>
        ))}
      </div>
    </section>
  );
}

/** Each option in its own colour (UI-NAV-006): the lines are drawn as series, not as one series' versions. */
export function ownColours(data: ChartData): ChartData {
  const { versions: _v, domain: _d, ...rest } = data;
  return { ...rest, series: data.series.map(({ group: _g, version: _x, ...s }) => s) };
}

/**
 * The Pricing tab's What-if page (UI-NAV-005): one setting at a time, picked from WACC, price tilt, asset charge
 * profile, WIP return and revaluation, each drawn as its decision step.
 */
export function SettingWhatIf({ results, pick, runMixes }: { results: Readonly<Record<string, Table>>; pick: VersionPick; runMixes?: RunMixes | undefined }) {
  const [id, setId] = useState<DecisionId>(WHAT_IF_SETTINGS[0]!);
  return (
    <>
      <div className="segmented what-if-settings" role="group" aria-label="Setting">
        {WHAT_IF_SETTINGS.map((d) => (
          <button key={d} className={d === id ? "on" : ""} aria-pressed={d === id} onClick={() => setId(d)}>{DECISIONS[d].label}</button>
        ))}
      </div>
      <h3 className="what-if-question">{DECISIONS[id].question}</h3>
      <DecisionStep key={id} id={id} results={results} pick={pick} runMixes={runMixes} />
    </>
  );
}
