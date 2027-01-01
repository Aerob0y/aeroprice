/**
 * Projects (UI-PG-PROJ-001 to 013): what each project adds to the price per passenger, and taking one out, moving it or
 * resizing it, testing a new one, and bringing one in from the compared scenario. The table is the page; the answer stands beside it (the frame draws it). The rules are in `pages/projects.ts`.
 */
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { TestProject } from "../../../contracts/run.js";
import type { Table } from "../../../contracts/table.js";
import { filterRegister, projectRegister } from "../../../graphing/projectRegister.js";
import { useDemand } from "../../demand.js";
import { dollars, dollarTick } from "../../pages/figure.js";
import {
  arranged, BUILT_OVER, counted, countWords, formOf, isSmaller, keptRegister, millions, otherRows, projectFact, projectFacts, projectRows, projectYears, readTest, statusesOf, testChoices, totalsOf, withRows, YOURS,
  type ProjectRow, type TestChoices, type TestForm,
} from "../../pages/projects.js";
import { isEmpty, setProject } from "../../pages/trial.js";
import type { Workspace } from "../../pages/workspace.js";
import { Figure } from "./Figure.js";
import { Card, DataTable, Fact, Segmented, Stepper, type Column } from "./parts.js";
import { TRIAL, useTrialTables } from "./useTrial.js";
import "./projects.css";

const ASKED = ["project_impacts"], ALL = "all", money = dollars(2);
const cents = (v: string | null | undefined) => (v === null || v === undefined || Number(v) === 0 ? null : dollars(2)(Number(v)).replace("$", ""));

/** A tick for one project or several: ticked, unticked, or part. */
function Tick(props: { rows: readonly ProjectRow[]; label: string; ws: Workspace }) {
  const { rows, ws } = props, box = useRef<HTMLInputElement>(null), on = rows.filter((r) => !r.off && !r.part).length, part = on < rows.length && rows.some((r) => !r.off);
  useEffect(() => { if (box.current) box.current.indeterminate = part; }, [part]);
  return <input ref={box} type="checkbox" aria-label={props.label} aria-checked={part ? "mixed" : undefined} checked={on === rows.length} disabled={!!ws.keeping || rows.every((r) => r.off && r.kind === "other" && !r.tests.length)} onChange={() => ws.setTrial(withRows(ws.trial, rows, on < rows.length))} />;
}

/** UI-PG-PROJ-006: a project opened in its row: its two changes and facts, then its spend and what it adds, year by year. */
function Opened(props: { row: ProjectRow; ws: Workspace; years: readonly string[]; tried: Table | undefined }) {
  const { row, ws, years } = props, { trial } = ws, impacts = ws.results.project_impacts, { change } = row;
  const mine = useMemo(() => projectYears(impacts, ws.shown, row.names, years), [impacts, ws.shown, row.names, years]);
  const theirs = useMemo(() => projectYears(impacts, ws.against, [row.name, ...row.names, ...row.tests.map((t) => t.project)], years), [impacts, ws.against, row, years]);
  const after = useMemo(() => ((row.changed || row.kind === "other") && !row.off ? projectYears(props.tried, TRIAL, row.names, years) : null), [props.tried, row, change, years]);
  const set = (next: { later?: number; size?: number }) => ws.setTrial(row.names.reduce((t, name) => setProject(t, name, { ...change, ...next }), trial));
  // A project of another scenario is drawn as that one has it, with no line of the shown one's to set beside it.
  const sub = row.kind === "other" ? (theirs ? `${ws.nameOf(ws.against!)}${after ? " and your changes" : ""}` : "Your changes") : `${ws.nameOf(ws.shown)}${theirs ? ` against ${ws.nameOf(ws.against!)}` : ""}`;
  const series = (of: "spend" | "adds") => [
    ...(row.kind === "other" ? [] : [{ name: ws.nameOf(ws.shown), role: "shown" as const, values: mine?.[of] ?? [] }]),
    ...(theirs ? [{ name: ws.nameOf(ws.against!), role: row.kind === "other" ? "shown" as const : "against" as const, values: theirs[of] }] : []),
    ...(after ? [{ name: "Your changes", role: "trial" as const, values: after[of] }] : []),
  ];
  return (
    <div className="pg-projects-open">
      <div className="pg-projects-about">
        {row.kind === "own" && <div className="pg-projects-steps">
          <Stepper label="Later by" value={change.later ?? 0} onChange={(later) => set({ later })} unit="years" min={-3} max={5} disabled={!!change.off || !!ws.keeping} />
          <Stepper label="Cost" value={change.size ?? 0} onChange={(size) => set({ size })} unit="%" step={5} min={-100} max={100} disabled={!!change.off || !!ws.keeping} />
        </div>}
        <dl>{projectFacts({ ...row.own, spent: row.spent }).map((f) => <div key={f.name}><dt>{f.name}</dt><dd>{f.value}</dd></div>)}</dl>
      </div>
      <div className="pg-projects-figure"><Figure title="Money spent" unit="$ million" sub={sub} x={years} bands={ws.periods} series={series("spend")} fmt={(v) => v.toFixed(1)} axis={(v) => String(+v.toFixed(2))} /></div>
      <div className="pg-projects-figure"><Figure title="Adds per passenger" unit="$" sub={sub} x={years} bands={ws.periods} series={series("adds")} fmt={money} axis={dollarTick} /></div>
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
function ProjectForm(props: { start: TestForm; choices: TestChoices; others: readonly string[]; label: string; done: string; busy: boolean; onDone: (test: TestProject) => void; other: { name: string; run: () => void }; focus?: boolean; phone?: boolean }) {
  const { choices, other } = props, [form, setForm] = useState(props.start), { project, problems } = readTest(form, choices, props.others), first = useRef<HTMLInputElement>(null), box = useRef<HTMLFormElement>(null);
  useEffect(() => { if (!props.focus) return; if (!props.phone) { first.current?.focus({ preventScroll: true }); first.current?.select(); } box.current?.scrollIntoView?.({ block: "nearest" }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (next: Partial<TestForm>) => setForm({ ...form, ...next });
  const leave = (e: KeyboardEvent) => { if (e.key === "Escape" && props.focus && (e.target as Element).tagName !== "SELECT") { e.preventDefault(); e.stopPropagation(); other.run(); } };
  return (
    <form ref={box} className="pg-projects-form" aria-label={props.label} noValidate onKeyDown={leave} onSubmit={(e) => { e.preventDefault(); if (project && !props.busy) props.onDone(project); }}>
      <Field label="Name" wide problem={problems.name}>{(f) => <input {...f} ref={first} value={form.name} maxLength={80} autoComplete="off" onChange={(e) => set({ name: e.target.value })} />}</Field>
      <Field label="Cost" unit="$ million" problem={problems.cost}>{(f) => <input {...f} inputMode="decimal" autoComplete="off" value={form.cost} onChange={(e) => set({ cost: e.target.value })} />}</Field>
      <Field label="Opens" problem={problems.opens}>{(f) => <select {...f} value={form.opens} onChange={(e) => set({ opens: e.target.value })}>{[...new Set([...choices.years.map(String), ...(form.opens ? [form.opens] : [])])].sort().map((y) => <option key={y} value={y}>{`FY${y}`}</option>)}</select>}</Field>
      <Field label="Built over" wide problem={problems.built}>{(f) => <select {...f} value={form.built} onChange={(e) => set({ built: e.target.value })}>{BUILT_OVER.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>}</Field>
      <Field label="Kind of asset" wide problem={problems.kind}>{(f) => <select {...f} value={form.kind} onChange={(e) => set({ kind: e.target.value, ...(form.poolChosen ? {} : { pool: choices.poolFor(e.target.value) }) })}>{choices.kinds.map((k) => <optgroup key={k.group} label={k.group}>{k.items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</optgroup>)}</select>}</Field>
      {choices.pools.length > 0 && <Field label="Who pays for it">{(f) => <select {...f} value={form.pool} onChange={(e) => set({ pool: e.target.value, poolChosen: true })}>{choices.pools.map((p) => <option key={p}>{p}</option>)}</select>}</Field>}
      <Field label="Cost to run" unit="$ million a year" problem={problems.running}>{(f) => <input {...f} inputMode="decimal" autoComplete="off" placeholder="None" value={form.running} onChange={(e) => set({ running: e.target.value })} />}</Field>
      <div className="pg-projects-do"><button className="pg-act pg-primary" type="submit" disabled={!project || props.busy}>{props.done}</button><button className="pg-act" type="button" disabled={props.busy} onClick={other.run}>{other.name}</button></div>
    </form>
  );
}

export function ProjectsPage(props: { ws: Workspace }) {
  const { ws } = props, { results, shown, against, trial } = ws, impacts = results.project_impacts;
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
    const row = all.find((r) => r.name === open), names = new Set([open, ...(row?.names ?? []), ...(row?.tests.map((t) => t.project) ?? [])]);
    const priced = ws.periods.flatMap((p) => p.years), spent = (impacts?.rows ?? []).filter((r) => names.has(String(r.Project)) && (r.Version === shown || r.Version === against) && Number(r.Spend)).map((r) => String(r.FY));
    return [...new Set([...priced, ...spent])].sort();
  }, [ws.periods, impacts, open, shown, against]); // eslint-disable-line react-hooks/exhaustive-deps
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
  const named = (but: string) => trial.tests.map((t) => t.project).filter((n) => n !== but);

  if (!own) return <p className="pg-projects-none">{!impacts && results["input:capex"] ? "Working out each project…" : `${shown || "This model"} has no priced projects.`}</p>;
  const only = ws.against ? ws.nameOf(ws.against) : null;
  const fact = projectFact(own), narrow = ws.phone, name = ws.nameOf(shown), versus = against && other ? ws.nameOf(against) : null;
  const cellsOf = (list: readonly ProjectRow[]) => { const t = totalsOf(list, periods); return { cost: t.count ? millions(t.spend) : null, ...Object.fromEntries(periods.map((p) => [p, cents(t.adds[p])])) }; };
  const tick = (list: readonly ProjectRow[], label: string) => <Tick rows={list} label={label} ws={ws} />;
  const costs: Column<ProjectRow>[] = [
    { key: "cost", head: "Cost", unit: "$m", align: "right", cell: (r) => millions(r.spend), sort: (r) => Number(r.spend) },
    { key: "opens", head: "Opens", align: "right", cell: (r) => r.opens, sort: (r) => r.opens },
  ];
  const adds = periods.map((p): Column<ProjectRow> => ({ key: p, head: p, unit: "$", over: "Adds per passenger", align: "right", cell: (r) => cents(r.adds[p]), bar: (r) => { const v = Math.abs(Number(r.adds[p] ?? 0)); return v < 0.005 ? null : v / biggest; }, sort: (r) => Number(r.adds[p] ?? 0) }));
  const columns: Column<ProjectRow>[] = [
    { key: "name", head: "Project", width: periods.length > 4 ? 190 : 300, sort: (r) => r.name, cell: (r) => <>{r.code && <small className="pg-projects-code">{r.code} </small>}{r.title}{r.changed && !r.off && open !== r.name && <small className="pg-projects-changed"> {r.changed}</small>}{r.kind === "other" && (r.off ? narrow && <small> Only in {only}</small> : <small className="pg-projects-changed"> Brought in</small>)}</> },
    // Opened, its steppers say what is changed, so the row keeps its height while they are pressed.
    // A phone has room for the name and little more, so what each adds comes first there.
    ...(narrow ? [...adds, ...costs] : [...costs, ...adds]),
    ...(versus ? [{ key: "other", head: `In ${versus}`, cell: (r: ProjectRow) => <span className={r.kind === "other" && r.off ? "pg-projects-same pg-projects-only" : r.differs === "Same" ? "pg-projects-same" : "pg-projects-differs"}>{r.differs}</span>, sort: (r: ProjectRow) => r.differs }] : []),
  ];
  const mine = counted(rows), whole = countWords(mine, only), foot = mine.length && mine.every((r) => !r.off) && mine.length === counted(all).length ? `All ${whole}` : whole || "No projects";
  // A plan's tick is for what is in the scenario; where it holds only another's projects, for bringing them all in.
  const ticked = (list: readonly ProjectRow[]) => (list.some((r) => r.kind === "own") ? counted(list) : list);
  return (
    <div className="pg-projects-page">
      {fact && <Fact><b>{fact.count}</b> project{fact.count === 1 ? "" : "s"} costing <b>{`$${fact.cost}m`}</b> add up to <b>{`$${fact.adds}`}</b> a passenger, in {fact.period}.</Fact>}
      <div className={`pg-projects-table${periods.length > 4 ? " pg-projects-many" : ""}${rows.some((r) => r.kind === "other" && r.off) ? " pg-projects-more" : ""}`} ref={box} aria-busy={!isEmpty(trial) && ws.tried.busy}>
        <Card tone="cause" title="Each project's share of the price" sub={narrow && tried ? "$ per passenger, with your changes" : `$ per passenger, ${name}${tried ? " with your changes" : ""}${versus ? ` against ${versus}` : ""}`} actions={<div className="pg-projects-tools">
          <input type="search" aria-label="Search projects" placeholder="Search projects" value={search} onChange={(e) => setSearch(e.target.value)} />
          {statuses.length > 0 && <Segmented label="Status" value={status} onChange={setStatus} options={[{ id: ALL, name: "All" }, ...statuses.map((s) => ({ id: s, name: s }))]} />}
          <button ref={opener} className="pg-button pg-projects-new" aria-expanded={adding} disabled={!!ws.keeping} onClick={() => { if (adding) stop(); else { setOpen(null); setAdding(true); } }}>Test a new project</button>
        </div>}>
          {adding && <ProjectForm start={choices.blank(trial)} choices={choices} others={named("")} label="Test a new project" done="Add to the trial" busy={!!ws.keeping} onDone={add} other={{ name: "Cancel", run: stop }} focus phone={narrow} />}
          {rows.length === 0 ? <p className="pg-projects-none">{all.length ? "No projects match." : `${name} has no projects.`}</p> : (
            <DataTable columns={columns} rows={rows} rowKey={(r) => r.name} tall={narrow ? "calc(var(--pg-h, 100svh) - 70px)" : "none"} total={{ name: foot, ...cellsOf(rows) }}
              lead={(r) => tick([r], r.name)} faded={(r) => r.off && r.kind === "own"} open={open} onRow={(r) => { setAdding(false); setOpen(open === r.name ? null : r.name); }}
              renderOpen={(r) => (r.kind === "test"
                ? <ProjectForm start={formOf(r.tests[0]!)} choices={choices} others={named(r.name)} label={r.name} done="Update" busy={!!ws.keeping} onDone={(test) => { ws.setTrial({ ...trial, tests: trial.tests.map((t) => (t.project === r.name ? test : t)) }); setOpen(null); }} other={{ name: "Remove", run: () => { ws.setTrial(withRows(trial, [r], false)); setOpen(null); } }} />
                : <Opened row={r} ws={ws} years={years} tried={after} />)}
              group={{
                // The table's own count would count projects that are not in, so the page writes its own (projects.css puts the other away).
                of: (r) => r.plan, name: (g, list) => <>{g} <small>{countWords(list, only)}</small></>, lead: (g, list) => tick(ticked(list), g === YOURS ? g : `All of ${g}`), cells: (_, list) => cellsOf(list),
                // A search shows every project it finds.
                ...(search.trim() ? {} : { rest: { is: isSmaller, name: (n: number) => `${n} smaller projects`, lead: (list: readonly ProjectRow[]) => tick(list, `All ${list.length} smaller projects`), cells: cellsOf } }),
              }} />
          )}
        </Card>
      </div>
    </div>
  );
}
