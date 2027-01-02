/**
 * "What it does to the price" (UI-PG-011, UI-PG-012, UI-PG-013): the one place outside Price where the price is shown. Beside
 * the page on a computer, a strip at the foot that opens as a sheet on a phone, and a row under the top bar on the pages
 * without it.
 */
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { dollars as money } from "../../pages/figure.js";
import { chipContext, priceGap, priceStep, projectPlans, trialChips, emptyTrial, type AnswerRow, type TrialChip } from "../../pages/trial.js";
import type { Workspace } from "../../pages/workspace.js";
import { useMedia } from "./Frame.js";
import { Sheet } from "./Sheet.js";

// UI-PG-060: every price here is written by the one conversion.
const dollars = money(2);
const change = (d: number) => `${d > 0 ? "+" : "−"}${dollars(Math.abs(d))}`;
const way = (d: number) => (d > 0 ? "pg-up" : d < 0 ? "pg-down" : "");
/** A chip's figures with a true minus sign, as the prices have. */
const typeset = (label: string) => label.replace(/ -(?=\d)/g, " −");

/** The trial's changes, a whole plan left out or a project brought in being one (UI-PG-008, UI-PG-016, UI-PG-050). */
function useChanges({ results, shown, trial }: Pick<Workspace, "results" | "shown" | "trial">): TrialChip[] {
  const plans = useMemo(() => projectPlans(results, shown), [results, shown]), context = useMemo(() => chipContext(results, shown), [results, shown]);
  return useMemo(() => trialChips(trial, plans, context), [trial, plans, context]);
}

/** What is compared, as the quieter line under a title (UI-PG-011). */
export const ComparedLine = ({ ws }: { ws: Pick<Workspace, "shown" | "against"> }) => <p className="pg-compared"><span>$ per passenger,</span> <span>{`${ws.shown}${ws.against ? ` against ${ws.against}` : ""}`}</span></p>;

/** One pricing period's price, or with a trial what the trial does to it, and under it the compared scenario (UI-PG-011). */
export function PeriodAnswer(props: { row: AnswerRow; against: string | null; trial: boolean }) {
  const { row, against } = props, tried = props.trial ? row.tried : null, step = tried === null ? null : priceStep(row.shown, tried);
  // With no change the figure is the shown one, so a rounding cent does not appear beside "No change".
  const now = step ? tried! : row.shown;
  const gap = row.against === null ? 0 : priceGap(row.against, now);
  return (
    <div className="pg-ans-row">
      <div className="pg-ans-when"><b>{row.period || "All years"}</b><span>{row.years}</span></div>
      <strong className={step === null ? "pg-ans-big" : step ? `pg-ans-big ${way(step)}` : "pg-ans-big pg-ans-none"}>{step === null ? dollars(row.shown) : step ? change(step) : "No change"}</strong>
      {step !== null && <span className="pg-ans-from">{step ? `${dollars(row.shown)} to ${dollars(now)}` : dollars(row.shown)}</span>}
      {against && row.against !== null && <span className="pg-ans-vs">{gap ? <><b className={way(gap)}>{`${dollars(Math.abs(gap))} ${gap < 0 ? "less" : "more"}`}</b>{` than ${against} (${dollars(row.against)})`}</> : `The same as ${against} (${dollars(row.against)})`}</span>}
      {against && row.against === null && <span className="pg-ans-vs">{`${against} has no price for these years`}</span>}
    </div>
  );
}

/** The blocks of every period (UI-PG-011), dimmed while a newer answer is on its way; `trial` off shows the prices alone. */
export function PeriodAnswers(props: { ws: Workspace; trial?: boolean }) {
  const { ws } = props, trial = props.trial ?? true;
  // Closer together where there is little height for them beside the page, and closer still where there are many.
  const many = ws.answer.length > 4, tight = useMedia("(max-height: 840px)") || many;
  if (!ws.answer.length) return <p className="pg-ans-empty">{`${ws.shown || "This model"} has no prices yet.`}</p>;
  return (
    <div className={`pg-ans-rows${tight ? " pg-ans-many" : ""}${many ? " pg-ans-most" : ""}`} aria-live="polite" aria-busy={trial && (ws.tried.busy || !!ws.keeping)}>
      {ws.answer.map((r) => <PeriodAnswer key={r.period} row={r} against={ws.against} trial={trial} />)}
    </div>
  );
}

/** The panel's name: with changes it says whose answer this is, apart from one project's own (UI-PG-PROJ-017). */
export const ANSWER = "What it does to the price", ANSWER_TRIED = "What your changes do to the price";
/** UI-PG-064, UI-PG-066: a trial can be kept once what is on screen is its own answer, priced and checked, with nothing typed and not yet in it. */
export const canKeep = (ws: Pick<Workspace, "tried" | "keeping" | "hold" | "barred">) => !ws.keeping && !ws.barred && !ws.hold && !ws.tried.busy && !ws.tried.error && !!ws.tried.results;

/** The name a trial is kept under (UI-PG-013). */
function KeepForm(props: { ws: Workspace; close: () => void }) {
  const { ws } = props, id = useId(), ready = canKeep(ws);
  const [name, setName] = useState(ws.suggestName), [problem, setProblem] = useState<string | null>(null), form = useRef<HTMLFormElement>(null);
  useEffect(() => { form.current?.scrollIntoView?.({ block: "nearest" }); }, [problem]);
  return (
    <form ref={form} className="pg-keep-form" data-own-escape onSubmit={(e) => { e.preventDefault(); if (!ready) return; const p = ws.keep?.(name) ?? null; setProblem(p); if (!p) props.close(); }} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); props.close(); } }}>
      <label htmlFor={id}>Scenario name</label>
      <input id={id} autoFocus value={name} autoComplete="off" aria-invalid={!!problem} onFocus={(e) => e.target.select()} onChange={(e) => { setName(e.target.value); setProblem(null); }} />
      {problem && <p role="alert">{problem}</p>}
      {ws.hold && <p className="pg-waits">{ws.hold}</p>}
      <div className="pg-keep-acts"><button className="pg-act pg-primary" type="submit" disabled={!name.trim() || !ready}>{ws.tried.busy ? "Working it out…" : "Save"}</button><button className="pg-act" type="button" onClick={props.close}>Cancel</button></div>
    </form>
  );
}

/** Keep and Clear, and the name box Keep opens (UI-PG-013). */
function TrialActs(props: { ws: Workspace }) {
  const { ws } = props, [naming, setNaming] = useState(false);
  if (naming && ws.keep) return <KeepForm ws={ws} close={() => setNaming(false)} />;
  return (
    <div className="pg-acts">
      {ws.hold && <p className="pg-waits">{ws.hold}</p>}
      {ws.keep && <button className="pg-act pg-primary" disabled={!canKeep(ws)} onClick={() => setNaming(true)}>{ws.keeping ? "Saving…" : "Keep as a scenario"}</button>}
      <button className="pg-act" disabled={!!ws.keeping} onClick={() => ws.setTrial(emptyTrial)}>Clear</button>
    </div>
  );
}

/** Each change as a chip with its own Remove (UI-PG-008). */
function Chips(props: { ws: Workspace; changes: readonly TrialChip[] }) {
  const { ws } = props;
  return <ul className="pg-chips">{props.changes.map((c) => <li key={c.key}><span>{typeset(c.label)}</span><button disabled={!!ws.keeping} aria-label={`Remove ${c.label}`} onClick={() => ws.setTrial(c.without)}>Remove</button></li>)}</ul>;
}

/**
 * The answer panel (UI-PG-011, UI-PG-012): the periods, what is changed, Keep and Clear. `PagesApp` puts it beside every page
 * that has one, so a page never draws it itself.
 */
export function Answer(props: { ws: Workspace }) {
  const { ws } = props, changes = useChanges(ws);
  return (
    <section className="pg-answer" aria-label={ANSWER}>
      <header><h2 className={changes.length ? "pg-answer-tried" : undefined}>{changes.length ? ANSWER_TRIED : ANSWER}</h2><ComparedLine ws={ws} /></header>
      <div className="pg-answer-body">
        {ws.tried.error && <p className="pg-problem" role="alert">{ws.tried.error}</p>}
        <PeriodAnswers ws={ws} />
        {/* UI-PG-058: said before anything is changed, so no control is pressed to find out. */}
        {ws.barred && <p className="pg-barred" role="note">{ws.barred}</p>}
      </div>
      {changes.length > 0 && <div className="pg-changes"><h3>Your changes</h3><Chips ws={ws} changes={changes} /><TrialActs ws={ws} /></div>}
    </section>
  );
}

const countOf = (n: number) => `${n} change${n === 1 ? "" : "s"}`;

/** The answer at the foot of a phone (UI-PG-012): a small tile for each period that moves, or each price; a press opens the whole panel. */
export function AnswerStrip(props: { ws: Workspace }) {
  const { ws } = props, [open, setOpen] = useState(false);
  const n = useChanges(ws).length, steps = ws.answer.map((r) => ({ row: r, step: r.tried === null ? null : priceStep(r.shown, r.tried) }));
  const moving = steps.some((s) => s.step !== null), tiles = moving ? steps.filter((s) => s.step) : steps;
  return (<>
    <button className="pg-strip" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
      <span className="pg-strip-head"><b>{n ? ANSWER_TRIED : ANSWER}</b><span>{n ? `See ${countOf(n)}` : ws.barred ? "Cannot be changed here" : "See more"}</span></span>
      <span className={tiles.length > 5 ? "pg-strip-tiles pg-strip-tiles-many" : "pg-strip-tiles"} aria-busy={ws.tried.busy}>
        {ws.tried.error ? <span className="pg-tile-none">Could not be worked out</span>
          : tiles.length ? tiles.map(({ row, step }) => <span key={row.period} className="pg-strip-tile"><small>{row.period || row.years}</small><b className={step ? way(step) : undefined}>{step ? change(step) : dollars(row.shown)}</b></span>)
          : <span className="pg-tile-none">{moving ? "No change" : "No prices yet"}</span>}
      </span>
    </button>
    {open && <Sheet title={n ? ANSWER_TRIED : ANSWER} close={() => setOpen(false)}><Answer ws={ws} /></Sheet>}
  </>);
}

/** The trial on a page with no answer panel (UI-PG-012): how many changes, the period they move most, what they are, Keep and Clear. */
export function TrialRow(props: { ws: Workspace }) {
  const { ws } = props, [open, setOpen] = useState(false), changes = useChanges(ws), n = changes.length;
  useEffect(() => { if (!n) setOpen(false); }, [n]);
  if (!n) return null;
  const most = ws.answer.reduce<{ period: string; d: number } | null>((m, r) => { const d = r.tried === null ? 0 : priceStep(r.shown, r.tried); return d && (!m || Math.abs(d) > Math.abs(m.d)) ? { period: r.period, d } : m; }, null);
  const known = ws.answer.some((r) => r.tried !== null);
  const say: ReactNode = ws.tried.error ? <span className="pg-trying-none">Could not be worked out</span> : most ? <span className="pg-trying-most" aria-busy={ws.tried.busy}>{most.period} <b className={way(most.d)}>{change(most.d)}</b></span> : known ? <span className="pg-trying-most" aria-busy={ws.tried.busy}>No change to the price</span> : null;
  return (
    <div className="pg-trying" role="region" aria-label="Your changes">
      <span className="pg-trying-head"><b>{`Trying ${countOf(n)}`}</b>{say}</span>
      <button className="pg-act pg-trying-list" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Hide changes" : "See changes"}</button>
      <TrialActs ws={ws} />
      {open && <Chips ws={ws} changes={changes} />}
    </div>
  );
}
