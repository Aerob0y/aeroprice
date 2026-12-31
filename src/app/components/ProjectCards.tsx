/**
 * The project register on a phone (UI-PROJ-005): compact rows under each plan in place of the wide table, a project's
 * spend and price per passenger in each pricing period sliding sideways beside its name, which stays, and the rest of its
 * assumptions opening under it on a tap. A plan's heading folds its projects away and brings them back (UI-PROJ-007).
 */
import type { CSSProperties } from "react";
import { pricedPeriods, projectCode, registerByPlan, shortSpend, type ProjectLine, type ProjectRegister } from "../../graphing/projectRegister.js";

const price = (v: string | null | undefined) => (v === null || v === undefined ? "\u2013" : `$${Number(v).toLocaleString("en-NZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

/** What a row's figures are, where they are not spend and price per passenger: a total, then one for each column (UI-CAPPLAN-002). */
export interface CardAmounts {
  labels: readonly string[];
  /** The projects' figures added up: the total, then each column's, as shown. */
  of: (lines: readonly ProjectLine[]) => readonly string[];
}

export function ProjectCards({ reg, amounts, columns = amounts?.labels ?? pricedPeriods(reg), folded, onFold }: {
  reg: ProjectRegister;
  amounts?: CardAmounts;
  /** The periods shown, where they are not the shown projects' own (a filtered register keeps its columns). */
  columns?: readonly string[];
  /** The plans whose projects are folded away. */
  folded?: ReadonlySet<string>;
  onFold?: (plan: string) => void;
}) {
  return (
    <div className="project-cards" style={{ "--periods": columns.length } as CSSProperties} role="group" aria-label="Project register" tabIndex={0}>
      {registerByPlan(reg).map((g) => (
        <section key={g.plan} aria-label={g.plan}>
          <h3><button className="project-line" aria-expanded={!folded?.has(g.plan)} onClick={() => onFold?.(g.plan)}>
            <span className="project-name"><span><i aria-hidden="true">{folded?.has(g.plan) ? "\u25B8" : "\u25BE"}</i> {g.plan}</span><small>{g.lines.length} project{g.lines.length === 1 ? "" : "s"}</small></span>
            {amounts ? amounts.of(g.lines).map((v, i) => <span key={i}><small>{i ? columns[i - 1] : "Total"}</small>{v}</span>) : <>
              <span><small>Spend</small>{shortSpend(g.spend)}</span>
              {columns.map((p) => <span key={p}><small>{p} $/pax</small>{price(g.perPassenger[p])}</span>)}
            </>}
          </button></h3>
          {!folded?.has(g.plan) && g.lines.map((l) => <ProjectCard key={l.project} line={l} columns={columns} amounts={amounts} />)}
        </section>
      ))}
    </div>
  );
}

function ProjectCard({ line: l, columns, amounts }: { line: ProjectLine; columns: readonly string[]; amounts: CardAmounts | undefined }) {
  const { code, name } = projectCode(l.project);
  const facts: [string, string][] = [
    ["Status", l.status], ["Spent", l.spent], ["Commissioned", l.commissioned], ["Asset class", l.assetClass], ["Life", l.life && `${l.life} years`],
    ["Pool", l.pool], ["Revaluation", l.revaluation], ["Opex a year", l.opex && shortSpend(l.opex)],
  ];
  return (
    <details className="project-card">
      <summary className="project-line">
        <span className="project-name">{code && <small>{code}</small>}<b>{name}</b></span>
        {amounts ? amounts.of([l]).map((v, i) => <span key={i}>{v}</span>) : <>
          <span>{shortSpend(l.spend)}</span>
          {columns.map((p) => <span key={p}>{price(l.perPassenger[p])}</span>)}
        </>}
      </summary>
      <div className="project-more">
        {l.description && <p>{l.description}</p>}
        <dl>{facts.filter(([, v]) => v !== "").map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      </div>
    </details>
  );
}
