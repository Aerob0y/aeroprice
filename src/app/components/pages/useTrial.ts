/**
 * The trial while the app is open (UI-PG-009, UI-PG-012, UI-PG-013): each scenario's own changes, the one mixed run behind
 * them, its answer by pricing period, and keeping it as a scenario. The rules are in `pages/trial.ts`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RunMix } from "../../../contracts/run.js";
import type { ModelState } from "../../../contracts/state.js";
import type { Table } from "../../../contracts/table.js";
import { aloneMix, answerRows, barredFrom, cannotTry, chipContext, emptyTrial, isEmpty, ownPath, plainError, pricesAlone, projectPlans, tidyTrial, trialMix, trialName, type AnswerRow, type Trial } from "../../pages/trial.js";
import type { Tried, Workspace } from "../../pages/workspace.js";
import { TRIAL } from "../../tryIt.js";
import type { RunMixes } from "../../useEngine.js";

/** How long after the last change the run is asked for (UI-PG-009), in ms. */
export const TRIAL_WAIT = 300;
/** UI-PG-064: what Keep says while the changes are still being priced. */
export const WAIT_TO_KEEP = "These changes are still being priced. Keep them once the price is in.";
/** What every trial run gives; a page adds the tables it draws with `useTrialTables`. */
export const TRIAL_TABLES: readonly string[] = ["average_price"];

export interface TrialArgs {
  /** Off in the classic look and with no model: nothing is run. */
  on: boolean;
  model: ModelState;
  shown: string;
  against: string | null;
  results: Readonly<Record<string, Table>>;
  /** Every scenario with prices, to know when a kept one is in, and whether the run that would bring it is over. */
  priced: readonly string[];
  settled: boolean;
  /** The model's own prices are in: until then a trial's answer has nothing true to stand against, so none is asked for. */
  ready: boolean;
  runMixes: RunMixes;
  /** Names a kept scenario cannot have. */
  taken: () => string[];
  /** Keeps a mix as a scenario in the model; a problem in words, or null. Null where nothing may be kept. */
  save: ((name: string, mix: RunMix) => string | null) | null;
  /** Shows a kept scenario against the one it came from. */
  show: (shown: string, against: string) => void;
  /** Says what went wrong with a kept scenario that never came. */
  failed: (message: string) => void;
}

export interface TrialState extends Pick<Workspace, "trial" | "setTrial" | "tried" | "want" | "keep" | "keeping" | "suggestName" | "barred" | "hold" | "setHold"> {
  answer: readonly AnswerRow[];
  elsewhere: readonly string[];
  /** Forget every scenario's trial: another model is open. */
  reset: () => void;
}

interface Held { shown: string; model: ModelState | null; key: string; tables: string; results: Readonly<Record<string, Table>> | null; error: string | null }
const NONE: Held = { shown: "", model: null, key: "", tables: "", results: null, error: null };

export function useTrial(a: TrialArgs): TrialState {
  const { on, model, shown, against, results, runMixes } = a, average = results.average_price, parameters = results["input:parameters"];
  const [trials, setTrials] = useState<Readonly<Record<string, Trial>>>({});
  // UI-PG-058: a scenario whose prices depend on another's takes no change at all: nothing is held, run or kept for it.
  const barred = useMemo(() => (on ? barredFrom(model.datasets.versions, shown) : null), [on, model, shown]);
  // However a page sets it, the scenario's own price path is no change (UI-PG-017).
  const set = (!barred && trials[shown]) || emptyTrial, trial = useMemo(() => tidyTrial(set, ownPath(parameters, shown)), [set, parameters, shown]);
  const setOf = useCallback((version: string, next: Trial) => setTrials(({ [version]: _, ...rest }) => (isEmpty(next) ? rest : { ...rest, [version]: next })), []);
  // UI-PG-059: while a trial is being kept it is what was kept, so nothing more is taken into it to be thrown away.
  const frozen = useRef(false), shut = useRef(false);
  shut.current = !!barred;
  const setTrial = useCallback((next: Trial) => { if (!frozen.current && !shut.current) setOf(shown, next); }, [setOf, shown]);

  // The tables the open pages ask for, beside the average price.
  const [wants, setWants] = useState<readonly (readonly string[])[]>([]);
  const want = useCallback((tables: readonly string[]) => { setWants((w) => [...w, tables]); return () => setWants((w) => w.filter((x) => x !== tables)); }, []);
  const tables = [...new Set([...TRIAL_TABLES, ...wants.flat()])].sort().join("\n");

  const [keeping, setKeeping] = useState<{ name: string; from: string; model: ModelState } | null>(null);
  // UI-PG-066: what a page has typed and not yet put into the trial; while there is any, what would be kept is not what is on screen.
  const [hold, setHold] = useState<string | null>(null);
  frozen.current = !!keeping;
  // UI-PG-058: whether the scenario shown, run alone, gives its own prices; found out with the first answer for each model.
  const alone = useRef<{ model: ModelState; shown: string; ok: boolean } | null>(null);
  const asked = useMemo<{ mix: RunMix | null; error: string | null }>(() => {
    // Once kept, the model has the trial's projects too; until that scenario is in, the trial is what it was kept from.
    try { return { mix: on ? trialMix(keeping?.model ?? model, shown, trial) : null, error: null }; } catch (e) { return { mix: null, error: e instanceof Error ? e.message : String(e) }; }
  }, [on, model, shown, trial, keeping]);
  const key = useMemo(() => (asked.mix ? JSON.stringify(asked.mix) : ""), [asked]);
  const [held, setHeld] = useState<Held>(NONE);
  const has = (list: string) => { const got = new Set(held.tables.split("\n")); return list.split("\n").every((t) => got.has(t)); };
  const fresh = held.shown === shown && held.model === model && held.key === key && has(tables);
  useEffect(() => {
    // A trial being kept is about to be a scenario of its own, so the changed model is not asked for it again.
    if (!asked.mix || fresh || keeping || !a.ready) return;
    const known = alone.current?.model === model && alone.current.shown === shown ? alone.current.ok : null;
    const refuse = () => setHeld({ shown, model, key, tables, results: null, error: cannotTry(model.datasets.versions, shown) });
    if (known === false) { refuse(); return; }
    let live = true;
    const mix = asked.mix, list = tables.split("\n");
    // The first answer for a model comes with the scenario run alone, unchanged, to check it against (UI-PG-058).
    const timer = setTimeout(() => void runMixes("trial", known === null ? [mix, aloneMix(shown)] : [mix], list).then((m) => {
      if (!live || m.cancelled) return;
      const run = m.runs[0], errors = run?.errors ?? {};
      const failed = list.map((t) => errors[t]).find(Boolean) ?? (run?.results.average_price ? null : Object.values(errors)[0] ?? "The price could not be worked out");
      if (known === null && !m.error && !failed) {
        const ok = pricesAlone(average, shown, m.runs[1]?.results.average_price);
        alone.current = { model, shown, ok };
        if (!ok) { refuse(); return; }
      }
      setHeld({ shown, model, key, tables, results: m.error || failed ? null : run!.results, error: m.error ?? failed });
    }), TRIAL_WAIT);
    return () => { live = false; clearTimeout(timer); };
  }, [key, model, shown, tables, fresh, keeping, runMixes, a.ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const active = !!asked.mix, mine = held.shown === shown;
  const error = plainError(asked.error ?? (active && fresh ? held.error : null));
  const answered = active && mine && !error ? held.results : null;
  const busy = active && !fresh;
  const tried = useMemo<Tried>(() => ({ results: answered, busy, error }), [answered, busy, error]);
  const answer = useMemo(() => answerRows(average, shown, tried.results?.average_price, against), [average, shown, tried.results, against]);

  // A kept trial stays on screen until its scenario is priced, then that is shown and the trial is gone (UI-PG-013).
  const started = useRef(false);
  const arrived = !!keeping && a.priced.includes(keeping.name) && !!average?.rows.some((r) => String(r.Version) === keeping.name);
  useEffect(() => {
    if (!keeping) { started.current = false; return; }
    if (arrived) {
      a.show(keeping.name, keeping.from);
      setTrials(({ [keeping.from]: _from, [keeping.name]: _name, ...rest }) => rest);
      setKeeping(null);
    } else if (!a.settled) started.current = true;
    // Taken back before it was priced (Undo): the trial stays as it was, and nothing failed.
    else if (started.current) { setKeeping(null); if (a.taken().some((t) => t === keeping.name)) a.failed(`"${keeping.name}" was kept but could not be priced.`); }
  }, [keeping, arrived, a.settled]); // eslint-disable-line react-hooks/exhaustive-deps
  const { save } = a;
  const keep = save && ((name: string): string | null => {
    const as = name.trim();
    if (!as) return "Give the scenario a name.";
    if (as.length > 120) return "Use a name of 120 characters or fewer.";
    if (a.taken().some((t) => t.toLowerCase() === as.toLowerCase())) return `There is already a scenario called "${as}".`;
    if (barred) return barred;
    if (hold) return hold;
    if (alone.current?.model === model && alone.current.shown === shown && !alone.current.ok) return cannotTry(model.datasets.versions, shown);
    try {
      const mix = trialMix(model, shown, trial, as);
      if (!mix) return "There are no changes to keep.";
      // UI-PG-064: only what has been priced, and checked, is kept: never a change whose answer is still on its way.
      if (!fresh || held.error || !held.results) return held.error && fresh ? plainError(held.error)! : WAIT_TO_KEEP;
      const problem = save(as, mix);
      if (!problem) setKeeping({ name: as, from: shown, model });
      return problem;
    } catch (e) {
      return plainError(e instanceof Error ? e.message : String(e));
    }
  });
  // Names typed in another scenario's trial, so no two of them meet once one is kept (UI-PG-051).
  const elsewhere = useMemo(() => Object.entries(trials).flatMap(([v, t]) => (v === shown ? [] : t.tests.map((x) => x.project))), [trials, shown]);
  return {
    trial, setTrial, tried, want, answer, elsewhere, keep, keeping: keeping?.name ?? null, barred, hold, setHold,
    suggestName: () => trialName(shown, trial, a.taken(), projectPlans(results, shown), chipContext(results, shown)),
    reset: () => { setTrials({}); setKeeping(null); setHeld(NONE); setHold(null); alone.current = null; },
  };
}

/**
 * How a page names the tables it draws from the trial's run (UI-PG-009): `useTrialTables(ws, ["opex_forecast"])`, then
 * `ws.tried.results?.opex_forecast`, its rows under `Version` TRIAL ("Your trial").
 */
export function useTrialTables(ws: Pick<Workspace, "want">, tables: readonly string[]): void {
  const key = tables.join("\n"), { want } = ws;
  useEffect(() => (key ? want(key.split("\n")) : undefined), [key, want]);
}
export { TRIAL };
