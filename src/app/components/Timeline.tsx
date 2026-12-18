/** The consultation timeline (GRA-TIME-001, 002, UI-TIME-001): typed once, kept in the save file, drawn as a strip. */
import { useMemo, useState } from "react";
import { timelineData, timelineDecorate, timelineProblem, type TimelineStep } from "../../graphing/timeline.js";
import { ViewCard } from "./Views.js";
import type { Decorate } from "./Views.js";

export function TimelineView({ steps, onSteps }: { steps: readonly TimelineStep[]; onSteps?: ((steps: TimelineStep[]) => void) | undefined }) {
  const [draft, setDraft] = useState<TimelineStep[] | null>(null);
  const rows = draft ?? [...steps];
  const data = useMemo(() => timelineData(steps), [steps]);
  const decorate = useMemo(() => timelineDecorate(steps) as unknown as Decorate, [steps]);
  const problems = rows.map((r) => timelineProblem(r));
  const set = (i: number, part: Partial<TimelineStep>) => setDraft(rows.map((r, j) => (j === i ? { ...r, ...part } : r)));
  return (
    <>
      {data ? (
        <ViewCard title="Consultation timeline" data={data} type="line" decorate={decorate} height={260} x="Date" note="The steps typed below, in date order." />
      ) : (
        <p className="hint">No timeline yet.{onSteps ? " Type the steps below: a name and a date each." : ""}</p>
      )}
      {onSteps && (
        <section className="panel view timeline-edit">
          <table className="numbers">
            <caption>Timeline steps</caption>
            <thead><tr><th>Step</th><th>Date</th><th /></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td><input aria-label={`Step ${i + 1} name`} value={r.name} onChange={(e) => set(i, { name: e.target.value })} /></td>
                  <td><input aria-label={`Step ${i + 1} date`} type="date" value={r.date} onChange={(e) => set(i, { date: e.target.value })} />{problems[i] && <span className="issue error">{problems[i]}</span>}</td>
                  <td><button className="link" onClick={() => setDraft(rows.filter((_, j) => j !== i))}>Remove</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="actions">
            <button onClick={() => setDraft([...rows, { name: "", date: "" }])}>Add a step</button>
            <button disabled={!draft || problems.some((p) => p)} onClick={() => { onSteps(rows.map((r) => ({ name: r.name.trim(), date: r.date }))); setDraft(null); }}>Save the timeline</button>
            {draft && <button className="link" onClick={() => setDraft(null)}>Cancel</button>}
          </div>
        </section>
      )}
    </>
  );
}
