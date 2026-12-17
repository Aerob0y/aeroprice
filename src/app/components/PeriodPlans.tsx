/**
 * The Edit pricing periods page (UI-OPT-002): named plans of pricing periods, each with its strip of years always open,
 * so periods can be clicked on and off one after another. Pricings choose a plan on Pricings and versions (UI-OPT-001).
 */
import { useEffect, useState } from "react";
import { flagsFrom, flagsText, type PeriodFlags } from "../periodFlags.js";
import { planSummary, type PlanLine } from "../periodPlans.js";
import { PeriodStrip } from "./Sandbox.js";
import { Glossed } from "./Glossary.js";

export interface PeriodPlansProps {
  plans: PlanLine[];
  /** The model years, first to last. */
  years: number[];
  editable: boolean;
  /** Whether the model has pricings to choose the plans (else plans are kept but nothing uses them yet). */
  hasPricings: boolean;
  /** Each returns an error, or null when the change was made. */
  onAdd: (from: PlanLine | null) => string | null;
  onSet: (plan: string, periods: string) => string | null;
  onRename: (plan: string, to: string) => string | null;
  onDelete: (plan: string) => string | null;
  /** Start plans from the periods the pricings use now; offered when there are none. */
  onStart?: (() => string | null) | undefined;
  openPricings: () => void;
}

/** One plan: its name, its periods as text, the strip of years (always open) and the pricings that use it. */
function PlanCard(props: { plan: PlanLine; years: number[]; editable: boolean } & Pick<PeriodPlansProps, "onAdd" | "onSet" | "onRename" | "onDelete">) {
  const { plan } = props;
  const [name, setName] = useState(plan.name);
  const [text, setText] = useState(plan.periods);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setName(plan.name), [plan.name]);
  useEffect(() => setText(plan.periods), [plan.periods]);
  let flags: PeriodFlags | null = null;
  try { flags = flagsFrom(plan.periods); } catch { flags = null; }
  const commitText = () => { if (text.trim() !== plan.periods) setError(props.onSet(plan.name, text)); };
  const rename = () => setError(props.onRename(plan.name, name));
  return (
    <article className="plan-card" aria-label={`Pricing periods plan ${plan.name}`}>
      <header className="plan-head">
        {props.editable
          ? <span className="plan-name">
              <input aria-label="Plan name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") rename(); }} />
              {name.trim() !== plan.name && <button onClick={rename}>Rename</button>}
            </span>
          : <h3>{plan.name}</h3>}
        <span className="hint">{planSummary(plan.periods)}</span>
        <span className="plan-used">{plan.usedBy.length ? <>Used by {plan.usedBy.map((p) => <span key={p} className="badge">{p}</span>)}</> : <span className="hint">Not used by a pricing</span>}</span>
      </header>
      {props.editable && flags && <PeriodStrip flags={flags} years={props.years} onChange={(f) => setError(props.onSet(plan.name, flagsText(f)))} />}
      {!flags && <p className="error">These periods can't be read; type them as "PSE4: FY2028-FY2032; PSE5: FY2033-FY2037".</p>}
      {props.editable
        ? <label className="plan-text">Periods <input aria-label={`${plan.name} periods`} value={text} size={Math.max(30, text.length)} onChange={(e) => setText(e.target.value)} onBlur={commitText} onKeyDown={(e) => { if (e.key === "Enter") commitText(); }} /></label>
        : <p>{plan.periods}</p>}
      {props.editable && (
        <div className="plan-actions">
          <button className="link" onClick={() => setError(props.onAdd(plan))}>Copy</button>
          <button className="link" disabled={plan.usedBy.length > 0} title={plan.usedBy.length ? "Choose another plan for the pricings that use it first" : undefined} onClick={() => setError(props.onDelete(plan.name))}>Delete</button>
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </article>
  );
}

export function PeriodPlansPage(props: PeriodPlansProps) {
  const [error, setError] = useState<string | null>(null);
  return (
    <section className="panel period-plans">
      <h2>Edit pricing periods</h2>
      <p className="hint"><Glossed text="Each plan is a named set of pricing periods. Click a year to start a period there, click a flag to take it away; the strip stays open so you can click as many as you like. Every pricing that uses a plan follows it. Choose a pricing's plan on Pricings and versions." /></p>
      {props.editable && (
        <p className="plan-top">
          <button onClick={() => setError(props.onAdd(null))}>+ New plan</button>
          {props.onStart && props.hasPricings && !props.plans.length && <button onClick={() => setError(props.onStart!())}>Start plans from the pricings' periods</button>}
          <button className="link" onClick={props.openPricings}>Pricings and versions</button>
        </p>
      )}
      {error && <p className="error">{error}</p>}
      {!props.plans.length && <p className="hint">No plans yet.{props.hasPricings ? " Start from the periods your pricings use now, so no number changes, or add a new plan." : " Add one here; pricings can choose it once there is a pricings file."}</p>}
      {props.plans.map((p) => <PlanCard key={p.name} plan={p} years={props.years} editable={props.editable} onAdd={props.onAdd} onSet={props.onSet} onRename={props.onRename} onDelete={props.onDelete} />)}
    </section>
  );
}
