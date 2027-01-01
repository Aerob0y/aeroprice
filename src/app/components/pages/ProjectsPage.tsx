/** Projects (UI-PG-015): a stand-in until the page is built, the ten projects that add most to the price, each with a tick. */
import { useMemo } from "react";
import { setProject } from "../../pages/trial.js";
import type { Workspace } from "../../pages/workspace.js";
import { useDemand } from "../../demand.js";

export function ProjectsPage(props: { ws: Workspace }) {
  const { ws } = props, impacts = ws.results.project_impacts;
  useDemand("project_impacts");
  const periods = ws.periods.map((p) => p.period);
  const rows = useMemo(() => {
    const adds = new Map<string, Map<string, number>>();
    for (const r of impacts?.rows ?? []) {
      const v = Number(r["Period average per passenger"] ?? 0);
      if (String(r.Version) !== ws.shown || !r.Period || !v) continue;
      const of = adds.get(String(r.Project)) ?? new Map<string, number>();
      adds.set(String(r.Project), of.set(String(r.Period), v));
    }
    const most = (m: Map<string, number>) => Math.max(...[...m.values()].map(Math.abs));
    return [...adds].sort((a, b) => most(b[1]) - most(a[1])).slice(0, 10);
  }, [impacts, ws.shown]);
  return (
    <section className="pg-stand pg-stand-cause">
      <header><h2>Ten largest projects</h2><p>$ per passenger each adds</p></header>
      {!impacts ? <p className="pg-empty">Working out each project…</p> : (
        <div className="pg-stand-table"><table>
          <thead><tr><th scope="col">Project</th>{periods.map((p) => <th scope="col" key={p}>{p}</th>)}</tr></thead>
          <tbody>{rows.map(([name, of]) => {
            const { off, ...rest } = ws.trial.projects[name] ?? {};
            return <tr key={name} className={off ? "off" : undefined}><th scope="row"><label><input type="checkbox" checked={!off} onChange={(e) => ws.setTrial(setProject(ws.trial, name, e.target.checked ? rest : { ...rest, off: true }))} /><span>{name}</span></label></th>{periods.map((p) => <td key={p}>{Math.abs(of.get(p) ?? 0) < 0.005 ? "–" : of.get(p)!.toFixed(2)}</td>)}</tr>;
          })}</tbody>
        </table></div>
      )}
    </section>
  );
}
