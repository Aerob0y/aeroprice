/**
 * Projects (UI-PG-PROJ-001 to 007): what each project adds to the price per passenger, and taking one out, moving it or
 * resizing it. The table is the page; the answer stands beside it (the frame draws it). The rules are in `pages/projects.ts`.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { Table } from "../../../contracts/table.js";
import { filterRegister, projectRegister } from "../../../graphing/projectRegister.js";
import { useDemand } from "../../demand.js";
import { dollars, dollarTick } from "../../pages/figure.js";
import { isSmaller, millions, projectFact, projectFacts, projectRows, projectYears, statusesOf, totalsOf, withProjects, type ProjectRow } from "../../pages/projects.js";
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
  const { rows, ws } = props, box = useRef<HTMLInputElement>(null), on = rows.filter((r) => !r.change.off).length, part = on > 0 && on < rows.length;
  useEffect(() => { if (box.current) box.current.indeterminate = part; }, [part]);
  return <input ref={box} type="checkbox" aria-label={props.label} aria-checked={part ? "mixed" : undefined} checked={on === rows.length} disabled={!!ws.keeping} onChange={() => ws.setTrial(withProjects(ws.trial, rows.map((r) => r.name), on < rows.length))} />;
}

/** UI-PG-PROJ-006: a project opened in its row: its two changes and facts, then its spend and what it adds, year by year. */
function Opened(props: { row: ProjectRow; ws: Workspace; years: readonly string[]; tried: Table | undefined }) {
  const { row, ws, years } = props, { trial } = ws, impacts = ws.results.project_impacts, { change } = row;
  const mine = useMemo(() => projectYears(impacts, ws.shown, row.name, years), [impacts, ws.shown, row.name, years]);
  const theirs = useMemo(() => projectYears(impacts, ws.against, row.name, years), [impacts, ws.against, row.name, years]);
  const after = useMemo(() => (row.changed && !change.off ? projectYears(props.tried, TRIAL, row.name, years) : null), [props.tried, row, change, years]);
  const set = (next: { later?: number; size?: number }) => ws.setTrial(setProject(trial, row.name, { ...change, ...next }));
  const sub = `${ws.nameOf(ws.shown)}${theirs ? ` against ${ws.nameOf(ws.against!)}` : ""}`;
  const series = (of: "spend" | "adds") => [
    { name: ws.nameOf(ws.shown), role: "shown" as const, values: mine?.[of] ?? [] },
    ...(theirs ? [{ name: ws.nameOf(ws.against!), role: "against" as const, values: theirs[of] }] : []),
    ...(after ? [{ name: "Your changes", role: "trial" as const, values: after[of] }] : []),
  ];
  return (
    <div className="pg-projects-open">
      <div className="pg-projects-about">
        <div className="pg-projects-steps">
          <Stepper label="Later by" value={change.later ?? 0} onChange={(later) => set({ later })} unit="years" min={-3} max={5} disabled={!!change.off || !!ws.keeping} />
          <Stepper label="Cost" value={change.size ?? 0} onChange={(size) => set({ size })} unit="%" step={5} min={-100} max={100} disabled={!!change.off || !!ws.keeping} />
        </div>
        <dl>{projectFacts({ ...row.own, spent: row.spent }).map((f) => <div key={f.name}><dt>{f.name}</dt><dd>{f.value}</dd></div>)}</dl>
      </div>
      <div className="pg-projects-figure"><Figure title="Money spent" unit="$ million" sub={sub} x={years} bands={ws.periods} series={series("spend")} fmt={(v) => v.toFixed(1)} axis={(v) => String(+v.toFixed(2))} /></div>
      <div className="pg-projects-figure"><Figure title="Adds per passenger" unit="$" sub={sub} x={years} bands={ws.periods} series={series("adds")} fmt={money} axis={dollarTick} /></div>
    </div>
  );
}

export function ProjectsPage(props: { ws: Workspace }) {
  const { ws } = props, { results, shown, against, trial } = ws, impacts = results.project_impacts;
  useDemand("project_impacts");
  useTrialTables(ws, ASKED);
  const read = (version: string, table: Table | undefined, capex: Table | undefined) => projectRegister(table, capex, results["input:asset_classes"], version, results.allocation);
  const own = useMemo(() => read(shown, impacts, results["input:capex"]), [impacts, results["input:capex"], results["input:asset_classes"], results.allocation, shown]); // eslint-disable-line react-hooks/exhaustive-deps
  const other = useMemo(() => (against ? read(against, impacts, results["input:capex"]) : null), [impacts, results["input:capex"], against]); // eslint-disable-line react-hooks/exhaustive-deps
  const after = ws.tried.results?.project_impacts, tried = useMemo(() => projectRegister(after, undefined, undefined, TRIAL), [after]);
  const [search, setSearch] = useState(""), [picked, setStatus] = useState(ALL), [open, setOpen] = useState<string | null>(null), box = useRef<HTMLDivElement>(null);
  const statuses = useMemo(() => statusesOf(own), [own]), status = statuses.includes(picked) ? picked : ALL, periods = own?.periods ?? [];
  const all = useMemo(() => (own ? projectRows(own, tried, other, trial) : []), [own, tried, other, trial]);
  const rows = useMemo(() => {
    if (!own) return [];
    const kept = new Set(filterRegister(own, search, status === ALL ? {} : { Status: [status] }).lines.map((l) => l.project));
    return all.filter((r) => kept.has(r.name));
  }, [own, all, search, status]);
  const biggest = useMemo(() => Math.max(0.01, ...all.flatMap((r) => periods.map((p) => Math.abs(Number(r.adds[p] ?? 0))))), [all, periods]);
  const years = useMemo(() => {
    const priced = ws.periods.flatMap((p) => p.years), spent = (impacts?.rows ?? []).filter((r) => r.Project === open && (r.Version === shown || r.Version === against) && Number(r.Spend)).map((r) => String(r.FY));
    return [...new Set([...priced, ...spent])].sort();
  }, [ws.periods, impacts, open, shown, against]);
  // An opened row comes into view inside the table's own box; the page stays where it is.
  useEffect(() => {
    const at = box.current?.querySelector<HTMLElement>(".pg-open"), row = at?.previousElementSibling as HTMLElement | null, slide = box.current?.querySelector<HTMLElement>(".pg-table-box");
    if (!at || !row || !slide) return;
    const view = slide.getBoundingClientRect(), top = view.top + (slide.querySelector("thead")?.offsetHeight ?? 0), foot = view.bottom - (slide.querySelector("tfoot")?.offsetHeight ?? 0);
    const under = at.getBoundingClientRect().bottom - foot, room = row.getBoundingClientRect().top - top;
    if (under > 0) slide.scrollTop += Math.min(under, room);
  }, [open]);

  if (!own) return <p className="pg-projects-none">{!impacts && results["input:capex"] ? "Working out each project…" : `${shown || "This model"} has no priced projects.`}</p>;
  const fact = projectFact(own), narrow = ws.phone, name = ws.nameOf(shown), versus = against && other ? ws.nameOf(against) : null;
  const cellsOf = (list: readonly ProjectRow[]) => { const t = totalsOf(list, periods); return { cost: t.count ? millions(t.spend) : null, ...Object.fromEntries(periods.map((p) => [p, cents(t.adds[p])])) }; };
  const tick = (list: readonly ProjectRow[], label: string) => <Tick rows={list} label={label} ws={ws} />;
  const costs: Column<ProjectRow>[] = [
    { key: "cost", head: "Cost", unit: "$m", align: "right", cell: (r) => millions(r.spend), sort: (r) => Number(r.spend) },
    { key: "opens", head: "Opens", align: "right", cell: (r) => r.opens, sort: (r) => r.opens },
  ];
  const adds = periods.map((p): Column<ProjectRow> => ({ key: p, head: p, unit: "$", over: "Adds per passenger", align: "right", cell: (r) => cents(r.adds[p]), bar: (r) => { const v = Math.abs(Number(r.adds[p] ?? 0)); return v < 0.005 ? null : v / biggest; }, sort: (r) => Number(r.adds[p] ?? 0) }));
  const columns: Column<ProjectRow>[] = [
    { key: "name", head: "Project", width: periods.length > 4 ? 190 : 300, sort: (r) => r.name, cell: (r) => <>{r.code && <small className="pg-projects-code">{r.code} </small>}{r.title}{r.changed && !r.change.off && open !== r.name && <small className="pg-projects-changed"> {r.changed}</small>}</> },
    // Opened, its steppers say what is changed, so the row keeps its height while they are pressed.
    // A phone has room for the name and little more, so what each adds comes first there.
    ...(narrow ? [...adds, ...costs] : [...costs, ...adds]),
    ...(versus ? [{ key: "other", head: `In ${versus}`, cell: (r: ProjectRow) => <span className={r.differs === "Same" ? "pg-projects-same" : "pg-projects-differs"}>{r.differs}</span>, sort: (r: ProjectRow) => r.differs }] : []),
  ];
  const total = totalsOf(rows, periods), found = rows.length === all.length ? "All" : "";
  const counted = total.count === rows.length ? `${found} ${rows.length} project${rows.length === 1 ? "" : "s"}`.trim() : `${total.count} of ${rows.length} projects`;
  return (
    <div className="pg-projects-page">
      {fact && <Fact><b>{fact.count}</b> project{fact.count === 1 ? "" : "s"} costing <b>{`$${fact.cost}m`}</b> add up to <b>{`$${fact.adds}`}</b> a passenger, in {fact.period}.</Fact>}
      <div className="pg-projects-tools">
        <input type="search" aria-label="Search projects" placeholder="Search projects" value={search} onChange={(e) => setSearch(e.target.value)} />
        {statuses.length > 0 && <Segmented label="Status" value={status} onChange={setStatus} options={[{ id: ALL, name: "All" }, ...statuses.map((s) => ({ id: s, name: s }))]} />}
      </div>
      <div className={`pg-projects-table${periods.length > 4 ? " pg-projects-many" : ""}`} ref={box} aria-busy={!isEmpty(trial) && ws.tried.busy}>
        <Card tone="cause" title="Each project's share of the price" sub={narrow && tried ? "$ per passenger, with your changes" : `$ per passenger, ${name}${tried ? " with your changes" : ""}${versus ? ` against ${versus}` : ""}`}>
          {rows.length === 0 ? <p className="pg-projects-none">No projects match.</p> : (
            <DataTable columns={columns} rows={rows} rowKey={(r) => r.name} tall={narrow ? "calc(var(--pg-h, 100svh) - 70px)" : "none"} total={{ name: counted, ...cellsOf(rows) }}
              lead={(r) => tick([r], r.name)} faded={(r) => !!r.change.off} open={open} onRow={(r) => setOpen(open === r.name ? null : r.name)} renderOpen={(r) => <Opened row={r} ws={ws} years={years} tried={after} />}
              group={{
                of: (r) => r.plan, noun: "projects", lead: (g, list) => tick(list, `All of ${g}`), cells: (_, list) => cellsOf(list),
                // A search shows every project it finds.
                ...(search.trim() ? {} : { rest: { is: isSmaller, name: (n: number) => `${n} smaller projects`, lead: (list: readonly ProjectRow[]) => tick(list, `All ${list.length} smaller projects`), cells: cellsOf } }),
              }} />
          )}
        </Card>
      </div>
    </div>
  );
}
