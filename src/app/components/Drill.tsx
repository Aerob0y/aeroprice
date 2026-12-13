/**
 * Drill-through (UI-DRILL-001 to 003): a chart card that, when a bar or point is clicked, shows the result rows behind
 * it under the chart, then lets the reader step back through the results and input datasets they were built from.
 */
import { useContext, useMemo, useState, type ReactNode } from "react";
import type { Table } from "../../contracts/table.js";
import { DemandContext, isOnDemand, useDemand } from "../demand.js";
import { DrillContext, matchRows, pointLabel, shortCell, sourceRows, sourcesOf, type DrillMatch, type DrillPoint } from "../drill.js";
import { nodeTitle } from "../names.js";

/** Rows shown in the panel; the rest are counted and can be seen under Explore. */
export const DRILL_ROWS_SHOWN = 100;

type Results = Readonly<Record<string, Table>>;

export function Drillable(props: {
  node: string;
  results: Results;
  reads: Readonly<Record<string, readonly string[]>> | undefined;
  version: string;
  go?: ((tab: string) => void) | undefined;
  children: ReactNode;
}) {
  const [drill, setDrill] = useState<{ point: DrillPoint; trail: string[] } | null>(null);
  const open = useMemo(() => (p: DrillPoint) => setDrill({ point: { ...p, version: p.version ?? props.version }, trail: [props.node] }), [props.node, props.version]);
  return (
    <DrillContext.Provider value={open}>
      {props.children}
      {drill && <DrillPanel point={drill.point} trail={drill.trail} results={props.results} reads={props.reads} go={props.go} setTrail={(trail) => setDrill({ ...drill, trail })} close={() => setDrill(null)} />}
    </DrillContext.Provider>
  );
}

function DrillPanel(props: {
  point: DrillPoint;
  trail: string[];
  results: Results;
  reads: Readonly<Record<string, readonly string[]>> | undefined;
  go?: ((tab: string) => void) | undefined;
  setTrail: (t: string[]) => void;
  close: () => void;
}) {
  const node = props.trail[props.trail.length - 1]!;
  const table = props.results[node];
  const first = props.trail.length === 1;
  useDemand(node);
  const demand = useContext(DemandContext);
  const match = useMemo(() => (table ? (first ? matchRows(table, props.point) : sourceRows(table, props.point)) : null), [table, first, props.point]);
  const sources = useMemo(
    () => sourcesOf(node, props.reads ?? {}).map((s) => ({ node: s, rows: props.results[s] ? sourceRows(props.results[s]!, props.point).rows.length : null })),
    [node, props.reads, props.results, props.point],
  );
  return (
    <section className="drill-panel" aria-label="Rows behind this value">
      <div className="row">
        <nav className="drill-trail" aria-label="Drill path">
          {props.trail.map((n, i) => (
            <span key={n}>
              {i > 0 && <span className="drill-sep" aria-hidden="true">←</span>}
              {i === props.trail.length - 1 ? <b>{nodeTitle(n)}</b> : <button className="link" onClick={() => props.setTrail(props.trail.slice(0, i + 1))}>{nodeTitle(n)}</button>}
            </span>
          ))}
        </nav>
        <span className="spacer" />
        <button className="link" onClick={props.close} aria-label="Close rows">Close ✕</button>
      </div>
      <p className="drill-point"><b>{pointLabel(props.point) || "All rows"}</b>{match && <> · {match.rows.length.toLocaleString("en-NZ")} {match.rows.length === 1 ? "row" : "rows"}</>}{match?.by.length ? <span className="hint"> · picked by {match.by.map((b) => `${b.column} ${b.value}`).join(", ")}</span> : null}</p>
      {match && match.unused.length > 0 && <p className="hint">Not a column here, so not used to pick rows: {match.unused.join(", ")}.</p>}
      {!table && <p className="hint">{isOnDemand(node) ? "Building this table…" : "No results for this yet."}</p>}
      {table && match && <DrillTable table={table} match={match} />}
      {table && match && match.rows.length > DRILL_ROWS_SHOWN && props.go && <p className="hint">Showing {DRILL_ROWS_SHOWN} of {match.rows.length.toLocaleString("en-NZ")} rows. <button className="link" onClick={() => props.go!(`ds:${node}`)}>See them all under Explore</button></p>}
      {sources.length > 0 ? (
        <div className="drill-sources">
          <span className="hint">Built from</span>
          {sources.map((s) => (
            <button key={s.node} onClick={() => { if (s.rows === null && isOnDemand(s.node)) demand([s.node]); props.setTrail([...props.trail, s.node]); }}>
              {nodeTitle(s.node)} <span className="hint">{s.rows === null ? (isOnDemand(s.node) ? "build" : "–") : s.rows.toLocaleString("en-NZ")}</span>
            </button>
          ))}
        </div>
      ) : table && <p className="hint">{node.startsWith("input:") ? "These are the input rows: the end of the chain." : "Built from settings only."}</p>}
    </section>
  );
}

function DrillTable({ table, match }: { table: Table; match: DrillMatch }) {
  const picked = new Set(match.by.map((b) => b.column));
  const cols = table.columns.filter((c) => !picked.has(c.name));
  return (
    <div className="drill-table">
      <table>
        <thead><tr>{cols.map((c) => <th key={c.name} className={c.name === match.measure ? "drill-measure" : undefined}>{c.name}{c.unit ? <span className="hint"> {c.unit}</span> : null}</th>)}</tr></thead>
        <tbody>
          {match.rows.slice(0, DRILL_ROWS_SHOWN).map((r, i) => (
            <tr key={i}>{cols.map((c) => <td key={c.name} className={[c.role === "fact" ? "num" : "", c.name === match.measure ? "drill-measure" : ""].join(" ").trim() || undefined} title={r[c.name] === null ? undefined : String(r[c.name])}>{shortCell(r[c.name], c.type)}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
