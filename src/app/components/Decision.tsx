/**
 * Decision steps (GRA-DEC-001 to 003, UI-STORY-006): the options for one pricing choice drawn side by side, one line
 * per priced version that sets the choice's switch differently, with each option's setting listed above the charts.
 */
import { useMemo } from "react";
import type { Table } from "../../contracts/table.js";
import { CHART_TITLES, decisionChartData, decisionOptions, DECISIONS, pricedVersions, type DecisionId } from "../../graphing/decisions.js";
import type { VersionPick } from "../../graphing/views.js";
import { Chart } from "./Chart.js";

export function DecisionStep({ id, results, pick }: { id: DecisionId; results: Readonly<Record<string, Table>>; pick: VersionPick }) {
  const d = DECISIONS[id];
  const options = useMemo(() => decisionOptions(results["input:parameters"], pricedVersions(results.average_price), pick, d.switches), [results, pick, d]);
  const versions = options.map((o) => o.version);
  const charts = useMemo(
    () =>
      d.charts.map((c) => {
        try {
          return { c, data: versions.length ? decisionChartData(c, results, versions) : null, error: null };
        } catch (e) {
          return { c, data: null, error: e instanceof Error ? e.message : String(e) };
        }
      }),
    [d, results, versions.join("|")],
  );
  if (!options.length) return <p className="hint">No priced results for {pick.version} yet.</p>;
  return (
    <section className="panel view decision">
      <table className="decision-options">
        <thead>
          <tr><th>Option (version)</th><th>Setting</th></tr>
        </thead>
        <tbody>
          {options.map((o, i) => (
            <tr key={o.version}><td>{o.version}{i === 0 ? " (chosen)" : ""}</td><td>{o.setting}</td></tr>
          ))}
        </tbody>
      </table>
      {options.length < 2 && (
        <p className="hint">No other priced version sets {d.what} differently from {pick.version}. Add a version that changes it to see the options side by side.</p>
      )}
      {options.length > 1 && (
        <p className="hint">Each line is a version with a different setting. Versions can differ in other inputs too: the Options tab shows what else moved.</p>
      )}
      <div className="decision-grid">
        {charts.map(({ c, data, error }) => (
          <div key={c}>
            {error && <div className="issue error">{error}</div>}
            {data && <Chart data={data} type="line" title={CHART_TITLES[c].title} unit={CHART_TITLES[c].unit} height={300} />}
          </div>
        ))}
      </div>
    </section>
  );
}
