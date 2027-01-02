/**
 * Projects (UI-PG-PROJ-002 to 017): what each project adds to the price per passenger, and taking one out, moving it or
 * resizing it, testing a new one, and bringing one in from the compared scenario. The table is the page; the answer stands beside it (the frame draws it). The rules are in `pages/projects.ts`.
 */
import { useEffect, useId, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from "react";
import type { TestProject } from "../../../contracts/run.js";
import type { Table } from "../../../contracts/table.js";
import { filterRegister, projectRegister } from "../../../graphing/projectRegister.js";
import { useDemand } from "../../demand.js";
import { dollars, dollarTick, signed } from "../../pages/figure.js";
import {
  ALLOCATED, apartFrom, arranged, BUILT_OVER, counted, countWords, effectMixes, figureYears, formOf, isSmaller, keptRegister, millions, otherRows, projectEffect, projectFacts, projectRows, projectYears, readTest, SAME, statusesOf, testChoices, totalsOf, withChange, withRows, YOURS,
  type ProjectEffect, type ProjectRow, type TestChoices, type TestForm,
} from "../../pages/projects.js";
import { cannotTry, isEmpty, pricesAlone } from "../../pages/trial.js";
import type { Workspace } from "../../pages/workspace.js";
import { useMixRuns } from "../Views.js";
import { Figure } from "./Figure.js";
import { useNarrower } from "./Frame.js";
import { Card, DataTable, PeriodTiles, Segmented, Stepper, Tick, type Column } from "./parts.js";
import { TRIAL, useTrialTables } from "./useTrial.js";
import "./projects.css";

const ASKED = ["project_impacts"], ALL = "all", money = dollars(2);
const cents = (v: string | null | undefined) => (v === null || v === undefined || Number(v) === 0 ? null : dollars(2)(Number(v)).replace("$", ""));

/** What a tick for these projects stands at: all in, none, or some. */
const stateOf = (rows: readonly ProjectRow[]) => { const on = rows.filter((r) => !r.off && !r.part).length; return on === rows.length ? "on" : rows.some((r) => !r.off) ? "part" : "off"; };
/** No tick can bring in a project the trial cannot carry (UI-PG-PROJ-013). */
const fixed = (rows: readonly ProjectRow[]) => rows.every((r) => r.off && r.kind === "other" && !r.tests.length);

/**
 * UI-PG-PROJ-017: what the project itself does to the price: each pricing period's price with it and without it, everything
 * else being tried kept in both. Worked out once the changes tried are priced; the last figures stay, dimmed, until then.
 */
function Effect({ row, ws, edited }: { row: ProjectRow; ws: Workspace; edited?: boolean }) {
  const { model, shown, trial } = ws, average = ws.results.average_price, refused = ws.tried.error;
  // UI-PG-058: the one decision: where no change can be tried on the scenario, no project is priced in and out of it either.
  const asked = useMemo(() => { if (refused || ws.barred) return null; try { return effectMixes(model, shown, trial, row); } catch { return null; } }, [model, shown, trial, row, refused, ws.barred]);
  // The changes tried are priced first: until they are, the runs asked for last stand.
  const wait = ws.busy || ws.tried.busy || !!ws.keeping, held = useRef<typeof asked>(null);
  if (!wait) held.current = asked;
  const now = held.current, runs = useMixRuns(ws.ctx.runMixes, "pages-project", now?.mixes ?? null, ["average_price"]);
  const found = useMemo(() => {
    if (!now || !runs.runs) return null;
    const [withIt, without] = runs.runs.map((r) => r.results.average_price);
    // Run alone the scenario must be itself, or its price with nothing changed is not its price (UI-PG-058).
    if (!pricesAlone(average, shown, runs.runs[now.alone]?.results.average_price)) return { effect: null, say: cannotTry(model.datasets.versions, shown) };
    const effect = projectEffect(average, shown, withIt, without);
    return effect.length ? { effect, say: null } : { effect: null, say: "The price without it could not be worked out." };
  }, [now, runs.runs, average, shown, model]);
  const last = useRef<readonly ProjectEffect[] | null>(null);
  if (found) last.current = found.effect;
  if (!asked && !wait) last.current = null;
  const effect = found ? found.effect : last.current, behind = wait || !found;
  const say = ws.barred ?? (!ws.ctx.runMixes || runs.error ? "The price without it could not be worked out." : found?.say ?? null);
  if (refused || (!asked && !effect && !ws.barred)) return null;
  // Until the first figures are in, the tiles stand empty in their places, so nothing under them moves when they come.
  const tiles = effect ? effect.map((e) => ({
    period: e.period, years: e.years,
    value: <span className={e.adds > 0 ? "pg-projects-up" : e.adds < 0 ? "pg-projects-down" : "pg-projects-nil"}>{e.adds ? signed(e.adds, money) : "No change"}</span>,
    line: `${money(e.with)} with it, ${money(e.without)} without`,
  })) : ws.answer.map((r) => ({ period: r.period, years: r.years, value: <span className="pg-projects-nil">…</span>, line: "Working it out…" }));
  return (
    <div className="pg-projects-effect" aria-busy={behind && !say}>
      <div className="pg-projects-effect-head"><h4>What this project does to the price</h4>{edited && !say ? <p className="pg-projects-before">Before your edits</p> : <p>{`$ per passenger, with it against without it${isEmpty(apartFrom(trial, row)) ? "" : ", your other changes kept"}`}</p>}</div>
      {say ? <p className="pg-projects-say" role="status">{say}</p> : (
        <div className={(behind && effect) || edited ? "pg-projects-behind" : undefined}><PeriodTiles label="The price with this project against without it, in each pricing period" tiles={tiles} /></div>
      )}
    </div>
  );
}

/** UI-PG-PROJ-006, 015: a project opened in its row: its two changes and facts, then its spend and what it adds, year by year. */
function Opened(props: { row: ProjectRow; ws: Workspace; years: readonly string[]; tried: Table | undefined }) {
  const { row, ws, years } = props, impacts = ws.results.project_impacts, { change } = row;
  const mine = useMemo(() => projectYears(impacts, ws.shown, row.names, years), [impacts, ws.shown, row.names, years]);
  const theirs = useMemo(() => projectYears(impacts, ws.against, [row.name, ...row.names, ...row.tests.map((t) => t.project)], years), [impacts, ws.against, row, years]);
  // Brought in as it is, it is as that scenario has it: a line over its own bars would say nothing.
  const ran = useMemo(() => (row.off ? null : projectYears(props.tried, TRIAL, row.names, years)), [props.tried, row, years]);
  // Its spend moves only with the project itself; what it is allocated moves with anything tried, so that line shows whenever it differs.
  const after = (row.changed || (row.kind === "other" && !theirs)) ? ran : null, base = row.kind === "other" ? theirs : mine;
  const allocated = after ?? (ran && base && ran.adds.some((v, i) => Math.abs((v ?? 0) - (base.adds[i] ?? 0)) >= 0.005) ? ran : null);
  const set = (next: { later?: number; size?: number }) => ws.setTrial(withChange(ws.trial, row, next)), held = row.off || !!ws.keeping || !!ws.barred;
  // A project of another scenario is drawn as that one has it, with no line of the shown one's to set beside it.
  const sub = row.kind === "other" ? (theirs ? `${ws.nameOf(ws.against!)}${after ? " and your changes" : ""}` : "Your changes") : `${ws.nameOf(ws.shown)}${theirs ? ` against ${ws.nameOf(ws.against!)}` : ""}`;
  const series = (of: "spend" | "adds") => [
    ...(row.kind === "other" ? [] : [{ name: ws.nameOf(ws.shown), role: "shown" as const, values: mine?.[of] ?? [] }]),
    ...(theirs ? [{ name: ws.nameOf(ws.against!), role: row.kind === "other" ? "shown" as const : "against" as const, values: theirs[of] }] : []),
    ...((of === "adds" ? allocated : after) ? [{ name: "Your changes", role: "trial" as const, values: (of === "adds" ? allocated : after)![of], stale: ws.tried.busy }] : []),
  ];
  return (
    <div className="pg-projects-open">
      <Effect row={row} ws={ws} />
      <div className="pg-projects-about">
        {(row.kind === "own" || !row.off) && <div className="pg-projects-steps">
          <Stepper label="Later by" value={change.later ?? 0} onChange={(later) => set({ later })} unit="years" min={-3} max={5} whole disabled={held} />
          <Stepper label="Cost" value={100 + (change.size ?? 0)} onChange={(of) => set({ size: of - 100 })} unit="%" step={5} min={0} max={200} unsigned unchanged={100} disabled={held} />
        </div>}
        <dl>{projectFacts({ ...row.own, spent: row.spent }).map((f) => <div key={f.name}><dt>{f.name}</dt><dd>{f.value}</dd></div>)}</dl>
      </div>
      <div className="pg-projects-figure"><Figure title="Money spent" unit="$ million" sub={sub} x={years} bands={ws.periods} series={series("spend")} keyed="names" fmt={(v) => v.toFixed(1)} axis={(v) => String(+v.toFixed(2))} /></div>
      <div className="pg-projects-figure"><Figure title={ALLOCATED} unit="$" sub={sub} x={years} bands={ws.periods} series={series("adds")} keyed="names" fmt={money} axis={dollarTick} /></div>
    </div>
  );
}

/** One field of the form: its name and unit over it, and what is wrong with it under. */
function Field(props: { label: string; unit?: string; problem?: string | undefined; wide?: boolean; children: (field: { id: string; "aria-invalid": boolean; "aria-describedby": string | undefined }) => ReactNode }) {
  const id = useId(), { problem } = props;
  return (
    <div className={props.wide ? "pg-projects-field pg-projects-wide" : "pg-projects-field"}>
      <label htmlFor={id}>{props.label}{props.unit && <small> {props.unit}</small>}</label>
      {props.children({ id, "aria-invalid": !!problem, "aria-describedby": problem ? `${id}-wrong` : undefined })}
      {problem && <p id={`${id}-wrong`} role="alert">{problem}</p>}
    </div>
  );
}

/** UI-PG-PROJ-008, 009, 010: a new project in a few plain fields, filled in, to add to the trial or to change there. */
function ProjectForm(props: {
  start: TestForm; choices: TestChoices; others: readonly string[]; label: string; done: string; busy: boolean; onDone: (test: TestProject, stay?: boolean) => void; other: { name: string; run: () => void }; focus?: boolean; phone?: boolean;
  /** The project is in the trial already: what is typed goes into it when the form is left, and can be taken back. */
  live?: boolean;
  /** Told whether anything is typed that the trial does not hold. */
  onEdited?: (edited: boolean) => void;
}) {
  const { choices, other, live, onEdited } = props, [form, setForm] = useState(props.start), { project, problems } = readTest(form, choices, props.others), first = useRef<HTMLInputElement>(null), box = useRef<HTMLFormElement>(null);
  // UI-PG-066: what is typed against what the trial holds (a new project: against what the form began with).
  const began = useRef(props.start), from = live ? props.start : began.current, edited = JSON.stringify(form) !== JSON.stringify(from);
  useEffect(() => { onEdited?.(edited); }, [edited]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onEdited?.(false), []); // eslint-disable-line react-hooks/exhaustive-deps
  // A press inside the form is not leaving it, whatever the browser says of where the focus went.
  const inside = useRef(false);
  const left = (e: FocusEvent<HTMLFormElement>) => {
    if (inside.current || (e.relatedTarget && box.current?.contains(e.relatedTarget as Node))) return;
    if (live && edited && project && !props.busy) { props.onDone(project, true); setForm(formOf(project)); }
  };
  useEffect(() => { if (!props.focus) return; if (!props.phone) { first.current?.focus({ preventScroll: true }); first.current?.select(); } box.current?.scrollIntoView?.({ block: "nearest" }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (next: Partial<TestForm>) => setForm({ ...form, ...next });
  const leave = (e: KeyboardEvent) => { if (e.key === "Escape" && props.focus && (e.target as Element).tagName !== "SELECT") { e.preventDefault(); e.stopPropagation(); other.run(); } };
  return (
    <form ref={box} className="pg-projects-form" aria-label={props.label} noValidate onKeyDown={leave} onBlur={left} onPointerDownCapture={() => { inside.current = true; setTimeout(() => { inside.current = false; }, 0); }}
      onSubmit={(e) => { e.preventDefault(); if (project && !props.busy) props.onDone(project); }}>
      <Field label="Name" wide problem={problems.name}>{(f) => <input {...f} ref={first} value={form.name} maxLength={80} autoComplete="off" onChange={(e) => set({ name: e.target.value })} />}</Field>
      <Field label="Cost" unit="$ million" problem={problems.cost}>{(f) => <input {...f} inputMode="decimal" autoComplete="off" value={form.cost} onChange={(e) => set({ cost: e.target.value })} />}</Field>
      <Field label="Opens" problem={problems.opens}>{(f) => <select {...f} value={form.opens} onChange={(e) => set({ opens: e.target.value })}>{[...new Set([...choices.years.map(String), ...(form.opens ? [form.opens] : [])])].sort().map((y) => <option key={y} value={y}>{`FY${y}`}</option>)}</select>}</Field>
      <Field label="Built over" wide problem={problems.built}>{(f) => <select {...f} value={form.built} onChange={(e) => set({ built: e.target.value })}>{BUILT_OVER.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>}</Field>
      <Field label="Kind of asset" wide problem={problems.kind}>{(f) => <select {...f} value={form.kind} onChange={(e) => set({ kind: e.target.value, ...(form.poolChosen ? {} : { pool: choices.poolFor(e.target.value) }) })}>{choices.kinds.map((k) => <optgroup key={k.group} label={k.group}>{k.items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</optgroup>)}</select>}</Field>
      {choices.pools.length > 0 && <Field label="Who pays for it">{(f) => <select {...f} value={form.pool} onChange={(e) => set({ pool: e.target.value, poolChosen: true })}>{choices.pools.map((p) => <option key={p}>{p}</option>)}</select>}</Field>}
      <Field label="Cost to run" unit="$ million a year" problem={problems.running}>{(f) => <input {...f} inputMode="decimal" autoComplete="off" placeholder="None" value={form.running} onChange={(e) => set({ running: e.target.value })} />}</Field>
      <div className="pg-projects-do"><button className="pg-act pg-primary" type="submit" disabled={!project || props.busy}>{props.done}</button>{live && edited && <button className="pg-act" type="button" onClick={() => setForm(props.start)}>Discard edits</button>}<button className="pg-act" type="button" disabled={props.busy} onClick={other.run}>{other.name}</button></div>
    </form>
  );
}

/** What is done to a project, after its name. */
const Changed = (props: { words: readonly string[] }) => { const said = props.words.filter(Boolean).join(", "); return said && <> <small className="pg-projects-changed">{said}</small></>; };

export function ProjectsPage(props: { ws: Workspace }) {
  const { ws } = props, { results, shown, against, trial } = ws, impacts = results.project_impacts, small = useNarrower(1280);
  useDemand("project_impacts");
  useTrialTables(ws, ASKED);
  const read = (version: string, table: Table | undefined, capex: Table | undefined) => keptRegister(projectRegister(table, capex, results["input:asset_classes"], version, results.allocation), capex);
  // A priced scenario with no project of its own can still have one tested on it.
  const own = useMemo(() => read(shown, impacts, results["input:capex"]) ?? (impacts && results["input:capex"] && ws.periods.length ? { periods: ws.periods.map((p) => p.period), lines: [], filters: [] } : null), [ws.periods, impacts, results["input:capex"], results["input:asset_classes"], results.allocation, shown]); // eslint-disable-line react-hooks/exhaustive-deps
  const other = useMemo(() => (against ? read(against, impacts, results["input:capex"]) : null), [impacts, results["input:capex"], against]); // eslint-disable-line react-hooks/exhaustive-deps
  const after = ws.tried.results?.project_impacts, tried = useMemo(() => projectRegister(after, undefined, undefined, TRIAL), [after]);
  const [search, setSearch] = useState(""), [picked, setStatus] = useState(ALL), [open, setOpen] = useState<string | null>(null), box = useRef<HTMLDivElement>(null);
  const statuses = useMemo(() => statusesOf(own), [own]), status = statuses.includes(picked) ? picked : ALL, periods = own?.periods ?? [];
  const [adding, setAdding] = useState(false), opener = useRef<HTMLButtonElement>(null), choices = useMemo(() => testChoices(results, ws.model, shown, ws.periods, ws.ctx.actualYears?.["input:traffic"]), [results, ws.model, shown, ws.periods, ws.ctx.actualYears]);
  const others = useMemo(() => (own ? otherRows({ trial, tried, own, other, shown, against, capex: results["input:capex"], classes: results["input:asset_classes"], model: ws.model }) : []), [own, tried, other, trial, shown, against, results["input:capex"], results["input:asset_classes"], ws.model]); // eslint-disable-line react-hooks/exhaustive-deps
  const all = useMemo(() => (own ? arranged(projectRows(own, tried, other, trial), others, own.periods) : []), [own, tried, other, trial, others]);
  const rows = useMemo(() => {
    if (!own) return [];
    const kept = new Set(filterRegister({ ...own, filters: ["Status"], lines: all.map((r) => ({ ...r.own, project: r.name, filterOn: { Status: [r.own.status || "No status"] } })) }, search, status === ALL ? {} : { Status: [status] }).lines.map((l) => l.project));
    return all.filter((r) => kept.has(r.name));
  }, [own, all, search, status]);
  const biggest = useMemo(() => Math.max(0.01, ...all.flatMap((r) => periods.map((p) => Math.abs(Number(r.adds[p] ?? 0))))), [all, periods]);
  const years = useMemo(() => {
    const row = all.find((r) => r.name === open), names = [...new Set([...(open ? [open] : []), ...(row?.names ?? []), ...(row?.tests.map((t) => t.project) ?? [])])];
    return figureYears(ws.periods.flatMap((p) => p.years), names, impacts, [shown, against], after, TRIAL);
  }, [ws.periods, impacts, after, open, shown, against]); // eslint-disable-line react-hooks/exhaustive-deps
  // An opened row comes into view inside the table's own box; the page stays where it is.
  useEffect(() => {
    const at = box.current?.querySelector<HTMLElement>(".pg-open"), row = at?.previousElementSibling as HTMLElement | null, slide = box.current?.querySelector<HTMLElement>(".pg-table-box");
    if (!at || !row || !slide) return;
    const view = slide.getBoundingClientRect(), top = view.top + (slide.querySelector("thead")?.offsetHeight ?? 0), foot = view.bottom - (slide.querySelector("tfoot")?.offsetHeight ?? 0);
    const under = at.getBoundingClientRect().bottom - foot, room = row.getBoundingClientRect().top - top;
    if (under > 0) slide.scrollTop += Math.min(under, room);
  }, [open]);

  // Another scenario is another table: what was open or half typed for the last one is put away.
  useEffect(() => { setOpen(null); setAdding(false); }, [shown]);
  const show = () => { const slide = box.current?.querySelector<HTMLElement>(".pg-table-box"); if (slide) slide.scrollTop = 0; };
  const stop = () => { setAdding(false); requestAnimationFrame(() => opener.current?.focus()); };
  const add = (test: TestProject) => { ws.setTrial({ ...trial, tests: [...trial.tests, test] }); setSearch(""); setStatus(ALL); setOpen(null); stop(); requestAnimationFrame(show); };
  // UI-PG-058, 059: nothing is taken into the trial while it is being kept, or where no change can be tried on the scenario.
  const shut = !!ws.keeping || !!ws.barred, { setHold } = ws;
  // UI-PG-066: what is typed in a form and not in the trial; Keep waits for it.
  const [edits, setEdits] = useState<string | null>(null);
  useEffect(() => { setHold(edits); return () => setHold(null); }, [edits, setHold]);
  const named = (but: string) => [...trial.tests.map((t) => t.project).filter((n) => n !== but), ...Object.keys(trial.brought), ...(ws.elsewhere ?? [])];

  if (!own) return <p className="pg-projects-none">{!impacts && results["input:capex"] ? "Working out each project…" : `${shown || "This model"} has no priced projects.`}</p>;
  const only = ws.against ? ws.nameOf(ws.against) : null;
  const narrow = ws.phone, name = ws.nameOf(shown), versus = against && other ? ws.nameOf(against) : null;
  const cellsOf = (list: readonly ProjectRow[]) => { const t = totalsOf(list, periods); return { cost: t.count ? millions(t.spend) : null, ...Object.fromEntries(periods.map((p) => [p, cents(t.adds[p])])) }; };
  const tick = (list: readonly ProjectRow[], label: string) => <Tick state={stateOf(list)} label={label} disabled={shut || fixed(list)} onChange={(on) => ws.setTrial(withRows(trial, list, on))} />;
  const n = periods.length, many = n > 4, tight = many || small || narrow, lacks = all.some((r) => r.kind === "other"), inParts = rows.some((r) => r.opens.includes(" to "));
  // Widths by the table's own (cqw), so the columns stand still while figures change. On a phone three periods fit beside the name.
  const fit = (least: number, share: number, most: number) => ({ size: `clamp(${least}px, ${Number(share.toFixed(2))}cqw, ${most}px)`, width: least });
  const per = narrow ? { size: many ? 54 : 56 } : fit(many ? 48 : small ? 58 : 64, (many ? 34 : lacks ? 27 : 30) / n, 190), few = (phone: number) => (narrow ? { size: phone } : fit(56, many ? 5.4 : 6.5, 120));
  const costs: Column<ProjectRow>[] = [
    { key: "cost", head: "Cost", ...few(64), unit: "$m", align: "right", cell: (r) => millions(r.spend), sort: (r) => Number(r.spend) },
    { key: "opens", head: "Opens", ...(inParts ? { size: 114 } : few(66)), align: "right", cell: (r) => r.opens, sort: (r) => r.opens },
  ];
  const adds = periods.map((p): Column<ProjectRow> => ({ key: p, head: p, unit: "$", over: ALLOCATED, ...per, align: "right", cell: (r) => cents(r.adds[p]), bar: (r) => { const v = Math.abs(Number(r.adds[p] ?? 0)); return v < 0.005 ? null : v / biggest; }, sort: (r) => Number(r.adds[p] ?? 0) }));
  const columns: Column<ProjectRow>[] = [
    { key: "name", head: "Project", ...(narrow ? { size: many ? 150 : `clamp(126px, calc(100cqw - ${54 + n * 56}px), 210px)` } : { width: 150 }), sort: (r) => r.name, cell: (r) => <>{r.code && <small className="pg-projects-code">{r.code} </small>}{r.title}{r.off ? r.kind === "other" && narrow && <small className="pg-projects-only">Only in {only}</small> : <Changed words={[r.kind === "other" ? "Brought in" : "", open === r.name ? "" : r.changed]} />}</> },
    // Opened, its steppers say what is changed, so the row keeps its height while they are pressed.
    // A phone has room for the name and little more, so what each adds comes first there.
    ...(narrow ? [...adds, ...costs] : [...costs, ...adds]),
    ...(versus ? [{ key: "other", head: `In ${versus}`, ...(narrow ? { size: 150 } : fit(112, lacks ? (many ? 19 : 20) : many ? 14 : 17, 260)), cell: (r: ProjectRow) => (r.kind === "other" && r.off ? <small>Only in {versus}</small> : r.differs === SAME ? <span className="pg-projects-same">{SAME}</span> : r.differs), sort: (r: ProjectRow) => r.differs }] : []),
  ];
  const filtered = rows.length !== all.length;
  const mine = counted(rows), whole = countWords(mine, only), foot = mine.length && mine.every((r) => !r.off) && mine.length === counted(all).length ? `All ${whole}` : whole || (rows.length ? "None in it" : "No projects");
  // A plan's tick is for what is in the scenario; where it holds only another's projects, for bringing them all in.
  const ticked = (list: readonly ProjectRow[]) => (list.some((r) => r.kind === "own") ? counted(list) : list);
  return (
    <div className="pg-projects-page" aria-busy={!isEmpty(trial) && ws.tried.busy}>
      <div className="pg-projects-table" ref={box}>
        <Card tone="cause" title="Each project's share of the price" sub={narrow && tried ? "$ per passenger, with your changes" : `$ per passenger, ${name}${tried ? " with your changes" : ""}${versus ? ` against ${versus}` : ""}`} actions={<div className="pg-projects-tools">
          <input type="search" aria-label="Search projects" placeholder="Search projects" value={search} onChange={(e) => setSearch(e.target.value)} />
          {statuses.length > 0 && <Segmented label="Status" value={status} onChange={setStatus} options={[{ id: ALL, name: "All" }, ...statuses.map((s) => ({ id: s, name: s }))]} />}
          <button ref={opener} className="pg-button pg-projects-new" aria-expanded={adding} disabled={shut} onClick={() => { if (adding) stop(); else { setOpen(null); setAdding(true); } }}>Test a new project</button>
        </div>}>
          {adding && <ProjectForm start={choices.blank(trial, ws.elsewhere)} choices={choices} others={named("")} label="Test a new project" done="Add to the trial" busy={shut} onDone={add} other={{ name: "Cancel", run: stop }} focus phone={narrow} onEdited={(on) => setEdits(on ? "Add the new project to the trial, or cancel it, first." : null)} />}
          {rows.length === 0 ? <p className="pg-projects-none">{all.length ? "No projects match." : `${name} has no projects.`}</p> : (
            <DataTable columns={columns} rows={rows} rowKey={(r) => r.name} tall={narrow ? "calc(var(--pg-h, 100svh) - 70px)" : "none"} total={{ name: foot, ...cellsOf(rows) }} dense={tight} bars={tight ? "under" : "fill"}
              lead={(r) => tick([r], r.name)} look={(r) => (!r.off ? undefined : r.kind === "other" ? "quiet" : "out")} open={open} onRow={(r) => { setAdding(false); setOpen(open === r.name ? null : r.name); }}
              renderOpen={(r) => (r.kind === "test"
                ? <><Effect row={r} ws={ws} edited={edits !== null} /><ProjectForm live start={formOf(r.tests[0]!)} choices={choices} others={named(r.name)} label={r.name} done="Update" busy={shut}
                    onEdited={(on) => setEdits(on ? `Update the edits to ${r.name}, or discard them, first.` : null)}
                    onDone={(test, stay) => { ws.setTrial({ ...trial, tests: trial.tests.map((t) => (t.project === r.name ? test : t)) }); setOpen(stay ? test.project : null); }} other={{ name: "Remove", run: () => { ws.setTrial(withRows(trial, [r], false)); setOpen(null); } }} /></>
                : <Opened row={r} ws={ws} years={years} tried={after} />)}
              group={{
                of: (r) => r.plan, count: (_, list) => countWords(list, only), lead: (g, list) => tick(ticked(list), g === YOURS ? g : filtered ? `The projects shown of ${g}` : `All of ${g}`), cells: (_, list) => cellsOf(list),
                // A search shows every project it finds.
                ...(search.trim() ? {} : { rest: { is: isSmaller, name: (n: number) => `${n} smaller projects`, lead: (list: readonly ProjectRow[]) => tick(list, `All ${list.length} smaller projects`), cells: cellsOf } }),
              }} />
          )}
        </Card>
      </div>
    </div>
  );
}
