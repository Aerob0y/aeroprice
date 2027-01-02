/**
 * Rules (UI-PG-RULE-001 to 019): the choices that shape the price, each a plain question. The price path and the return go to
 * the trial; a wash-up rule is changed in the model itself, one step to undo at a time. The rules are in `pages/rules.ts`; the
 * frame draws the answer beside the page.
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { ModelState } from "../../../contracts/state.js";
import type { Table } from "../../../contracts/table.js";
import { appliesTo, washupRules, type WashupRule } from "../../../calc/washups.js";
import { dollars, dollarTick, EFFECT, signed } from "../../pages/figure.js";
import {
  addRule, changeRule, LEVEL_NAMES, LEVELS, moveWords, NEW_RULES, nextVisit, ownPath, PATH_NAMES, pathChoices, pathNow, planWords, pricesOver, readsAs, removeRule, renamed, returnTiles, ruleSettings, ruleWords, scopeWords,
  settledSums, settledTwice, settledWords, stillBehind, stillLast, visitBack, washupPrices, washupsOf, withCells, withPath, type Cells, type Held, type Left, type Measure, type Move, type RuleChange, type RuleSetting, type SettledPeriod, type SettledRule, type Visit,
} from "../../pages/rules.js";
import { isEmpty, pricedPeriods, trialChips } from "../../pages/trial.js";
import type { Workspace } from "../../pages/workspace.js";
import { Card, DataTable, FigureCard, PeriodTiles, Segmented, Stepper, type Column } from "./parts.js";
import { TRIAL } from "./useTrial.js";
import "./rules.css";

const money = dollars(2);

/** UI-PG-RULE-001, 002: how the price moves over time, and the price each year that comes of it. */
function PathCard({ ws }: { ws: Workspace }) {
  const { shown, against, trial, results } = ws, parameters = results["input:parameters"], average = results.average_price, tried = ws.tried.results?.average_price;
  const own = useMemo(() => ownPath(parameters, shown), [parameters, shown]), now = pathNow(trial, own), years = useMemo(() => ws.periods.flatMap((p) => p.years), [ws.periods]);
  const only = trial.path && trialChips(trial).length === 1, name = ws.nameOf(shown), versus = against ? ws.nameOf(against) : null;
  const series = useMemo(() => [
    { name, kind: "line" as const, role: "shown" as const, color: EFFECT, values: pricesOver(average, shown, years) },
    ...(against && versus ? [{ name: versus, role: "against" as const, values: pricesOver(average, against, years) }] : []),
    ...(tried ? [{ name: only ? PATH_NAMES[trial.path!.kind] : "Your changes", role: "trial" as const, stale: ws.tried.busy, values: pricesOver(tried, TRIAL, years) }] : []),
  ], [average, shown, against, name, versus, years, tried, only, trial.path, ws.tried.busy]);
  return (
    <Card tone="cause" title="How should the price move over time?" sub="Price path">
      <div className="pg-rules-answers" role="group" aria-label="Price path">
        {pathChoices(own, name).map((c) => <button key={c.id} aria-pressed={c.id === now.id} disabled={!!ws.keeping || !!ws.barred} onClick={() => ws.setTrial(withPath(trial, own, c.id))}>{c.name}{c.now && <small> (as now)</small>}</button>)}
      </div>
      {now.steady && <div className="pg-rules-level"><span aria-hidden="true">Keep level</span><Segmented label="Keep level" value={now.steady} onChange={(s) => ws.setTrial(withPath(trial, own, now.id, s))} options={LEVELS.map((id) => ({ id, name: LEVEL_NAMES[id] }))} /></div>}
      <div className="pg-rules-figure">
        {average && years.length ? <FigureCard flat title="The price each year" unit="$ per passenger" sub={versus ? `${name} against ${versus}` : name} x={years} bands={ws.periods} breaks fmt={money} axis={dollarTick} series={series} /> : <p className="pg-rules-line">{`${shown || "This model"} has no prices yet.`}</p>}
      </div>
    </Card>
  );
}

/** UI-PG-RULE-003: the return in each pricing period, and a stepper in quarter points. */
function ReturnCard({ ws }: { ws: Workspace }) {
  const { trial } = ws, tiles = returnTiles(ws.results["input:parameters"], ws.shown, ws.periods, trial.wacc);
  return (
    <Card tone="cause" title="What return may the airport earn on what it has invested?" sub="Return on investment (WACC)">
      {tiles.length === 0 ? <p className="pg-rules-line">{`${ws.shown || "This model"} has no return set.`}</p> : (
        <div className={trial.wacc ? "pg-rules-return pg-rules-moved" : "pg-rules-return"}>
          <Stepper label="Higher or lower" value={trial.wacc} onChange={(wacc) => ws.setTrial({ ...trial, wacc })} unit="points" step={0.25} min={-3} max={3} disabled={!!ws.keeping || !!ws.barred} />
          <PeriodTiles label="Return on investment" tiles={tiles.map((t) => ({ period: t.period, years: t.years, value: t.tried ?? t.now, line: t.tried ? `From ${t.now}` : "As now" }))} />
        </div>
      )}
    </Card>
  );
}

const say = (m: Measure, v: number) => (m.unit === "passengers" ? v.toFixed(2) : m.unit === "money" ? v.toFixed(1) : Math.round(v).toLocaleString("en-NZ"));
const UNITS: Readonly<Record<string, string>> = { passengers: "million", money: "$m" };
/** "+2.03 (+14.7%)", or null where the two show as the same. */
function gapWords(m: Measure): string | null {
  if (say(m, m.planned) === say(m, m.now)) return null;
  // The difference of the two as they are shown, so it always agrees with them.
  const shown = (v: number) => Number(say(m, v).replace(/,/g, "")), gap = signed(shown(m.now) - shown(m.planned), (v) => say(m, v));
  return m.planned ? `${gap} (${signed(((m.now - m.planned) / m.planned) * 100, (v) => `${v.toFixed(1)}%`)})` : gap;
}
/** One line in the list: the figure with its unit, and the difference as a share of the plan. */
const full = (m: Measure, v: number) => (m.unit === "passengers" ? `${say(m, v)}m` : m.unit === "money" ? `$${say(m, v)}m` : `${say(m, v)} ${m.unit}`);
const gapShare = (m: Measure) => (gapWords(m) && m.planned ? ` (${signed(((m.now - m.planned) / m.planned) * 100, (v) => `${v.toFixed(1)}%`)})` : "");
/** Which way a settlement goes, and under it why it is nothing or held back. */
function Settled({ row }: { row: SettledPeriod }) {
  return <span className="pg-rules-settled"><b className={row.settled > 0 ? "pg-rules-back" : row.settled < 0 ? "pg-rules-owed" : "pg-rules-nothing"}>{settledWords(row.settled)}</b>{row.why && <small>{row.why}</small>}</span>;
}

/** Too narrow for a rule's table beside the answer panel, so its periods are listed instead. */
const NARROW = "(max-width: 1399px)", canAsk = () => typeof window !== "undefined" && typeof window.matchMedia === "function";
const watch = (tell: () => void) => { if (!canAsk()) return () => {}; const m = window.matchMedia(NARROW); m.addEventListener("change", tell); return () => m.removeEventListener("change", tell); };
const useNarrow = () => useSyncExternalStore(watch, () => canAsk() && window.matchMedia(NARROW).matches, () => false);

/** UI-PG-RULE-006: one rule's pricing periods: what was planned, what is now expected, what is settled and when. */
function RulePeriods({ rule, listed }: { rule: SettledRule; listed: boolean }) {
  const first = rule.periods[0]?.measures ?? [], one = first.length === 1 ? first[0]!.unit : null;
  const what = rule.kind === "projects" ? "Cost of projects open by then" : rule.kind === "agreements" ? "Revenue" : one === "passengers" ? "Passengers" : "Numbers charged for";
  const unitOf = (m: Measure) => UNITS[m.unit] ?? m.unit;
  const stack = (row: SettledPeriod, of: (m: Measure) => string | null) => (row.measures.length > 1 ? <>{row.measures.map((m) => <span key={m.unit} className="pg-rules-each">{of(m) ?? "–"}</span>)}</> : row.measures[0] ? of(row.measures[0]) : null);
  // The same widths in every rule of one measure, so one reads under another.
  const wide = (size: string) => (first.length > 1 ? {} : { size });
  const columns: Column<SettledPeriod>[] = [
    { key: "period", head: "Period", ...wide("18%"), cell: (r) => <><b>{r.period}</b> <span className="pg-rules-years">{r.years}</span></> },
    ...(first.length > 1 ? [{ key: "what", head: "", cell: (r: SettledPeriod) => <>{r.measures.map((m) => <span key={m.unit} className="pg-rules-each">{m.unit === "passengers" ? "million passengers" : m.unit}</span>)}</> }] : []),
    { key: "planned", head: "Planned", ...wide("10%"), over: what, unit: one ? unitOf(first[0]!) : undefined, align: "right", cell: (r) => stack(r, (m) => say(m, m.planned)) },
    { key: "now", head: "Now expected", ...wide("13%"), over: what, unit: one ? unitOf(first[0]!) : undefined, align: "right", cell: (r) => stack(r, (m) => say(m, m.now)) },
    { key: "gap", head: "Difference", ...wide("15%"), over: what, unit: one ? unitOf(first[0]!) : undefined, align: "right", cell: (r) => stack(r, gapWords) },
    { key: "settled", head: "Settled", ...wide("21%"), cell: (r) => <Settled row={r} /> },
    { key: "due", head: "When", cell: (r) => r.due },
  ];
  return listed ? (
    <ul className="pg-rules-periods">{rule.periods.map((r) => (
      <li key={r.period}>
        <div className="pg-rules-when"><b>{r.period}</b><span>{r.years}</span></div>
        <Settled row={r} />
        {r.due && <span className="pg-rules-due">{r.due}</span>}
        {r.measures.map((m) => <span key={m.unit} className="pg-rules-planned">{`Planned ${full(m, m.planned)}, now ${full(m, m.now)}${gapShare(m)}`}</span>)}
      </li>
    ))}</ul>
  ) : <div className={first.length > 1 ? "pg-rules-table pg-rules-mixed" : "pg-rules-table"}><DataTable columns={columns} rows={rule.periods} rowKey={(r) => r.period} tall="none" /></div>;
}

const tone = (v: number) => (v >= 0.5 ? "pg-rules-back" : v <= -0.5 ? "pg-rules-owed" : "pg-rules-nothing");
/** An amount large and the way it goes under it; before the rules were changed, what it was. */
function Amount({ now, was, busy }: { now: number; was: number | undefined; busy: boolean }) {
  const [figure, ...way] = settledWords(now).split(" "), before = was === undefined ? null : settledWords(was), nil = Math.abs(now) < 0.5;
  return <>
    <strong className={tone(now)}>{nil ? "Nothing" : figure}</strong>{" "}
    <span className={`pg-rules-way ${tone(now)}`}>{nil ? "to settle" : way.join(" ")}</span>
    {before !== null && <span className="pg-rules-was">{busy ? "Working it out…" : before === settledWords(now) ? "No change" : `Was ${before.replace("Nothing to settle", "nothing")}`}</span>}
  </>;
}

/** UI-PG-RULE-012: one setting: its question, its answers in words, and a stepper for any other amount. */
function Setting({ setting, free, change }: { setting: RuleSetting; free: boolean; change: (cells: Cells, soon?: boolean) => void }) {
  const { amount } = setting, now = setting.answers.find((a) => a.id === setting.value);
  return (
    <div className="pg-rules-setting" role="group" aria-label={setting.label}>
      <span className="pg-rules-ask" aria-hidden="true">{setting.label}</span>
      {free ? <div className="pg-rules-with">
        <Segmented label={setting.label} value={setting.value} options={setting.answers} onChange={(id) => { const a = setting.answers.find((x) => x.id === id); if (a && id !== setting.value) change(a.cells); }} />
        {amount && <Stepper bare label={`${setting.label}, ${amount.unit === "%" ? "percent" : "$ million"}`} unsigned size="small" value={amount.value} unchanged={amount.value} unit={amount.unit === "%" ? "%" : undefined} step={amount.step} min={amount.min} max={amount.max} onChange={(v) => change(amount.cells(v), true)} />}
        {amount && amount.unit !== "%" && <span className="pg-rules-unit" aria-hidden="true">$ million</span>}
      </div> : <b>{now?.name}</b>}
    </div>
  );
}

interface RuleView { rule: WashupRule; words: string; now: SettledRule | undefined; was: SettledRule | null | undefined; twice: readonly string[]; settings: readonly RuleSetting[] }
interface RuleCardProps {
  view: RuleView;
  open: boolean;
  toggle: () => void;
  /** The figures are behind the rules. */
  busy: boolean;
  listed: boolean;
  /** How it is changed and taken out; null where the model cannot be. */
  edit: { has: (column: string) => boolean; off: boolean; change: (cells: Cells, soon?: boolean) => void; remove: () => void; undo: ReactNode } | null;
}
/** UI-PG-RULE-005, 011 to 015: a rule: closed, its name, its sentence and what it settles; open, its settings and its periods. */
function RuleCard({ view, open, toggle, busy, listed, edit }: RuleCardProps) {
  const { rule, now, was, twice } = view, head = useRef<HTMLElement>(null), periods = now?.periods ?? [], before = (p: string) => (was === undefined ? undefined : was?.periods.find((x) => x.period === p)?.settled ?? 0);
  const quiet = !!now && periods.every((p) => !p.settled && !before(p.period)), why = new Set(periods.map((p) => p.why).filter(Boolean));
  return (
    <section ref={head} className={`pg-rules-rule${open ? " pg-rules-opened" : ""}${quiet ? " pg-rules-quiet" : ""}`} aria-label={rule.name}>
      <div className="pg-rules-head">
        <h3><button aria-expanded={open} onClick={toggle}><span className="pg-rules-name">{rule.name}</span><span className="pg-rules-do">{open ? "Close" : edit ? "Change" : "See more"}</span></button></h3>
        <span className="pg-rules-scope">{scopeWords(rule)}</span>
        <p>{view.words}</p>
        {twice.length > 0 && <p className="pg-rules-twice">{`Some of the same ${now?.kind === "projects" ? "projects" : "passengers"} are also settled by ${twice.join(" and ")}.`}</p>}
        {!now ? <p className="pg-rules-sofar">Working it out…</p> : quiet ? <p className="pg-rules-sofar" aria-busy={busy}>{`Nothing to settle in any period${why.size === 1 ? `: ${[...why][0]!.replace(/^(The|Airlines|Within|Not)/, (w) => (w === "Airlines" ? "airlines" : w.toLowerCase()))}` : ""}`}</p>
          : <ul className="pg-rules-marks" aria-busy={busy}>{periods.map((p) => { const b = before(p.period); return <li key={p.period} className={p.settled || b ? undefined : "pg-rules-nil"}><small>{p.period}</small><b className={tone(p.settled)}>{settledWords(p.settled)}</b>{b !== undefined && settledWords(b) !== settledWords(p.settled) && <span className="pg-rules-was">{`Was ${settledWords(b).replace("Nothing to settle", "nothing")}`}</span>}</li>; })}</ul>}
      </div>
      {open && <div className="pg-rules-body">
        <fieldset disabled={edit?.off} className="pg-rules-settings">{view.settings.map((s) => <Setting key={s.id} setting={s} free={!!edit && s.columns.every(edit.has)} change={(cells, soon) => edit?.change(cells, soon)} />)}</fieldset>
        {now && <div className="pg-rules-figures" aria-busy={busy}><RulePeriods rule={now} listed={listed} /></div>}
        {edit && <div className="pg-rules-acts"><button className="pg-act" disabled={edit.off} onClick={edit.remove}>Remove this rule</button>{edit.undo}</div>}
      </div>}
    </section>
  );
}

const READ = ["average_price", "prices", "washups", "washup_payments", "carried_amount", "input:capex"] as const;
// By model, so going to another page and back keeps it, and any other change to the model ends it.
const VISITS = new WeakMap<ModelState, Visit>();
/** The steps the app can take back (it keeps 50), less a few. */
const MOST_BACK = 45;
/** After the last press of a stepper, how long until the model is changed, ms: one change to undo, and one run. */
const SETTLES = 450;
/** A change on its way into the model, and the table it should give. */
interface Going extends Move { from: ModelState; visit: Visit; meant: Table | null }
// UI-PG-RULE-020: the change made as the page was left, kept here because nothing of the page was there to see it arrive.
let LEFT: (Going & Left) | null = null;

/**
 * UI-PG-RULE-010, 017: the rules changed in the model itself. Until a change's results are in, the last ones stay with the rules they came from;
 * they are in once `average_price`, which the engine works out after the wash-ups, is a new table.
 */
function useRules(ws: Workspace) {
  const average = ws.results.average_price, going = useRef<Going | null>(null), last = useRef<ModelState | null>(null), file = ws.model.datasets.washups;
  const fresh = (): Held => ({ file, results: Object.fromEntries(READ.map((id) => [id, ws.results[id]])) });
  let visit = VISITS.get(ws.model);
  if (!visit) {
    // UI-PG-RULE-020: come back to after a change made on the way out: taken up as it was, unless the model has changed again since.
    const left = !last.current && LEFT && stillLast(LEFT, ws.step) ? LEFT : null, before = left && VISITS.get(left.from);
    if (left && before) { visit = visitBack(before, left, average, ws.busy); going.current = left; } else {
      const g = going.current, from = last.current ? VISITS.get(last.current) : undefined;
      visit = nextVisit(from, g && g.from === last.current ? g : null, average, fresh());
    }
    VISITS.set(ws.model, visit);
  }
  if (!last.current) LEFT = null;
  last.current = ws.model;
  // The results come in a few at a time, so they are read afresh until the next change.
  const now = visit, busy = stillBehind(now, average, ws.busy);
  if (!busy) { now.behind = null; now.late = false; if (READ.some((id) => now.held.results[id] !== ws.results[id]) || now.held.file !== file) now.held = fresh(); if (!now.steps) now.opening = now.held; }

  const [draft, setDraft] = useState<{ name: string; cells: Cells } | null>(null), [problem, setProblem] = useState<string | null>(null), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const free = !ws.readOnly && !ws.presenting, origin = (name: string) => now.names[name] ?? name;
  /** Makes what waits on a stepper and then `more` in one step. */
  const commit = (wait: typeof draft, more?: (file: Table | undefined) => RuleChange, names: (was: Visit["names"]) => Visit["names"] = (n) => n): Going | null => {
    clearTimeout(timer.current);
    setDraft(null);
    try {
      let next = file, called = now.names;
      const edits: RuleChange["edits"] = [], take = (c: RuleChange) => { edits.push(...c.edits); next = c.file; };
      if (wait && file) { const cells = renamed(file.rows, wait.name, wait.cells), to = cells["Wash-up"]; take(changeRule(file, wait.name, cells)); if (to) called = { ...called, [to]: origin(wait.name) }; }
      if (more) { take(more(next)); called = names(called); }
      if (!edits.length) return null;
      const made: Going = { from: ws.model, visit: now, steps: now.steps + 1, names: called, meant: next ?? null };
      going.current = made;
      const wrong = ws.applyAll(edits);
      if (wrong) going.current = null;
      setProblem(wrong);
      return wrong ? null : made;
    } catch (e) { going.current = null; setProblem(e instanceof Error ? e.message : String(e)); return null; }
  };
  const act = useRef({ commit, draft, ws });
  act.current = { commit, draft, ws };
  // Leaving the page makes what is still waiting, and leaves word of it for coming back (UI-PG-RULE-020).
  useEffect(() => () => { const { commit: make, draft: waits, ws: at } = act.current, made = waits && make(waits); if (made) LEFT = { ...made, step: at.step + 1 }; }, []);
  // A file laid out in a way the page does not know would have another cell changed: that is taken back at once.
  useEffect(() => {
    const g = going.current;
    if (!g || g.from === ws.model) return;
    going.current = null;
    if (!g.meant || readsAs(file, g.meant) || !ws.undo) return;
    going.current = { from: ws.model, visit: now, steps: g.steps - 1, names: g.visit.names, meant: null };
    ws.undo();
    setProblem("This wash-ups file is laid out in a way that cannot be changed here.");
  }, [ws.model]); // eslint-disable-line react-hooks/exhaustive-deps
  const back = (steps: number) => {
    clearTimeout(timer.current);
    setProblem(null);
    if (draft) { setDraft(null); if (steps === 1) return; }
    if (!ws.undo || !now.steps) return;
    going.current = { from: ws.model, visit: now, steps: Math.max(0, now.steps - steps), names: now.names, meant: null };
    for (let i = 0; i < Math.min(steps, now.steps); i++) ws.undo();
  };
  const change = (name: string, cells: Cells, soon = false) => {
    setProblem(null);
    const mine = draft?.name === name, next = { name, cells: { ...(mine ? draft.cells : {}), ...cells } };
    clearTimeout(timer.current);
    if (draft && !mine) { commit(draft, (f) => changeRule(f!, name, cells)); return; }
    if (!soon) { commit(next); return; }
    setDraft(next);
    timer.current = setTimeout(() => act.current.commit(act.current.draft), SETTLES);
  };
  return {
    /** The rules as they stand, with what waits on a stepper in. */
    file: draft && file ? withCells(file, draft.name, draft.cells) : file,
    held: now.held, opening: now.steps ? now.opening : null, steps: now.steps + (draft ? 1 : 0), busy: busy || !!draft, problem, free, origin, change, back,
    remove: (name: string) => commit(draft, (f) => removeRule(f!, name)),
    add: (id: (typeof NEW_RULES)[number]["id"], then: (name: string) => void) => { let name = ""; commit(draft, (f) => { const c = addRule(f, id); then(name = c.name); return c; }, ({ [name]: _, ...names }) => names); },
  };
}

/** UI-PG-RULE-004 to 019: what happens when things turn out differently from the plan. */
function WashupCard({ ws }: { ws: Workspace }) {
  const narrow = useNarrow(), { shown } = ws, yearEnd = Number(ws.model.settings.yearEndMonth ?? 6), versions = ws.model.datasets.versions, rules = useRules(ws), { held, opening, file, busy, origin } = rules;
  const [open, setOpen] = useState<string | null>(null), box = useRef<HTMLDivElement>(null), added = useRef(false);
  const now = useMemo(() => washupsOf(held.results, held.file, shown, yearEnd, versions), [held, shown, yearEnd, versions]), was = useMemo(() => (opening ? washupsOf(opening.results, opening.file, shown, yearEnd, versions) : null), [opening, shown, yearEnd, versions]);
  // The rules as they stand are read from the file, so an answer shows at once; what they settle follows.
  const read = useMemo(() => { try { return { rules: washupRules(file), wrong: null }; } catch (e) { return { rules: [], wrong: e instanceof Error ? e.message : String(e) }; } }, [file]);
  useEffect(() => { if (added.current && open) { added.current = false; box.current?.querySelector(".pg-rules-opened")?.scrollIntoView?.({ block: "nearest", behavior: "smooth" }); } }, [open, file]);
  const base = now.kind === "rules" || now.kind === "none" ? now.base : null, settled = now.kind === "rules" ? now.rules : [], before = was?.kind === "rules" ? was.rules : [];
  const periods = useMemo(() => pricedPeriods(held.results.average_price, shown), [held, shown]);
  const found = useMemo(() => settledSums(held.results, settled, shown, periods), [held, now, shown, periods]), old = useMemo(() => (opening ? settledSums(opening.results, before, shown, periods) : null), [opening, was, shown, periods]);
  // With the last rule taken out, what it settled is still there to compare with.
  const sums = found.length || !old ? found : old.map((o) => ({ ...o, settled: 0, moves: [], past: false }));
  const price = useMemo(() => washupPrices(held.results, shown, periods), [held, shown, periods]), twice = useMemo(() => settledTwice(held.results, settled, shown), [held, now, shown]);
  const capex = held.results["input:capex"]?.columns.map((c) => c.name);
  const basis = useMemo(() => new Map((held.results.prices?.rows ?? []).map((r) => [String(r.Charge), String(r.Basis)])), [held]);
  const people = (name: string) => (held.results.washups?.rows ?? []).filter((r) => r.Version === shown && origin(String(r["Wash-up"])) === name).every((r) => basis.get(String(r.Charge)) === "Passengers");
  const mine = read.rules.flatMap((rule, i): RuleView[] => {
    if (!appliesTo(rule, shown)) return [];
    const key = origin(rule.name), found = settled.find((r) => origin(r.name) === key);
    return [{ rule, words: ruleWords(rule, file!.rows[i], people(key)), now: found, was: was ? before.find((r) => origin(r.name) === key) ?? null : undefined, twice: found ? twice.get(found.name) ?? [] : [], settings: ruleSettings(rule, shown, capex) }];
  });
  const wrong = read.wrong ?? (now.kind === "wrong" && !busy ? now.message : null), line = wrong ?? (!base ? `${shown || "This model"} is not measured against an earlier plan, so there is nothing to settle.` : null), nothing = "Nothing is settled: the airport bears any difference.";
  const [lead, mid, end] = base ? planWords(versions, base, shown) : ["", "", ""], edit = rules.free && !wrong, off = !!ws.keeping;
  const undo = edit && rules.steps > 0 && <span className="pg-rules-undo"><button className="pg-act" disabled={off} onClick={() => rules.back(1)}>Undo last change</button>{rules.steps > 1 && rules.steps <= MOST_BACK && <button className="pg-act" disabled={off} onClick={() => rules.back(rules.steps)}>{`Undo all ${rules.steps} changes`}</button>}</span>;
  return (
    <Card tone="cause" title="What if things turn out differently from the plan?" sub={isEmpty(ws.trial) || line ? "Wash-ups" : `Wash-ups, ${ws.nameOf(shown)} without your changes`}>
      {line ? <p className="pg-rules-line">{now.kind === "none" && !base && !wrong ? nothing : line}</p> : <div className="pg-rules-washups" ref={box}>
        <div className="pg-rules-top"><p className="pg-rules-line">{lead}<b>{base}</b>{mid}<b>{shown}</b>{end}</p>{undo}</div>
        {rules.problem && <p className="pg-rules-problem" role="alert">{rules.problem}</p>}
        {sums.length > 0 && <div className="pg-rules-sums" aria-busy={busy} aria-live="polite">
          <PeriodTiles label="Settled in each pricing period" tiles={sums.map((s) => { const o = old?.find((x) => x.period === s.period); return { period: s.period, years: s.years, value: <Amount now={s.settled} was={old ? o?.settled ?? 0 : undefined} busy={busy} />, line: moveWords(s, price.inPrice, old ? o ?? { ...s, settled: 0, moves: [] } : undefined).flatMap((t, i) => [" ", <span key={i}>{t}</span>]) }; })} />
        </div>}
        {mine.length === 0 && <p className="pg-rules-line">{file?.rows.length ? `No rule applies to ${shown}. ${nothing}` : nothing}</p>}
        <div className="pg-rules-list">{mine.map((v) => { const key = origin(v.rule.name); return <RuleCard key={key} view={v} open={open === key} toggle={() => setOpen(open === key ? null : key)} busy={busy} listed={ws.phone || narrow}
          edit={edit ? { off, undo, has: (c) => !!file?.columns.some((x) => x.name === c), change: (cells, soon) => rules.change(v.rule.name, cells, soon), remove: () => { setOpen(null); rules.remove(v.rule.name); } } : null} />; })}</div>
        {edit && <div className="pg-rules-add"><h3>Add a rule</h3>{NEW_RULES.map((r) => <button key={r.id} className="pg-act" disabled={off} onClick={() => rules.add(r.id, (name) => { added.current = true; setOpen(name); })}>{r.ask}</button>)}</div>}
      </div>}
    </Card>
  );
}

export function RulesPage(props: { ws: Workspace }) {
  return <div className="pg-rules-page"><PathCard {...props} /><ReturnCard {...props} /><WashupCard {...props} /></div>;
}
