/**
 * The project register on a phone (UI-PROJ-005): compact rows under each plan in place of the wide table, a project's
 * spend and price per passenger in each pricing period sliding sideways beside its name, which stays, and the rest of its
 * assumptions opening under it on a tap.
 */
import type { CSSProperties } from "react";
import { pricedPeriods, projectCode, registerByPlan, shortSpend, type ProjectLine, type ProjectRegister } from "../../graphing/projectRegister.js";

const price = (v: string | null | undefined) => (v === null || v === undefined ? "\u2013" : `$${Number(v).toLocaleString("en-NZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

export function ProjectCards({ reg }: { reg: ProjectRegister }) {
  const columns = pricedPeriods(reg);
  return (
    <div className="project-cards" style={{ "--periods": columns.length } as CSSProperties} role="group" aria-label="Project register" tabIndex={0}>
      {registerByPlan(reg).map((g) => (
        <section key={g.plan} aria-label={g.plan}>
          <h3 className="project-line">
            <span className="project-name">{g.plan}</span>
            <span><small>Spend</small>{shortSpend(g.spend)}</span>
            {columns.map((p) => <span key={p}><small>{p} $/pax</small>{price(g.perPassenger[p])}</span>)}
          </h3>
          {g.lines.map((l) => <ProjectCard key={l.project} line={l} columns={columns} />)}
        </section>
      ))}
    </div>
  );
}

function ProjectCard({ line: l, columns }: { line: ProjectLine; columns: readonly string[] }) {
  const { code, name } = projectCode(l.project);
  const facts: [string, string][] = [
    ["Status", l.status], ["Spent", l.spent], ["Commissioned", l.commissioned], ["Asset class", l.assetClass], ["Life", l.life && `${l.life} years`],
    ["Pool", l.pool], ["Revaluation", l.revaluation], ["Opex a year", l.opex && shortSpend(l.opex)],
  ];
  return (
    <details className="project-card">
      <summary className="project-line">
        <span className="project-name">{code && <small>{code}</small>}<b>{name}</b></span>
        <span>{shortSpend(l.spend)}</span>
        {columns.map((p) => <span key={p}>{price(l.perPassenger[p])}</span>)}
      </summary>
      <div className="project-more">
        {l.description && <p>{l.description}</p>}
        <dl>{facts.filter(([, v]) => v !== "").map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      </div>
    </details>
  );
}
