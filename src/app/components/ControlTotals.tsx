/**
 * Input control totals (UI-CTRL-001, INP-CTRL-001 to 003): under Input data, each control's totals with a box for the
 * figure from the airport's own system and a status: matches, differs by an amount, or not a number. Controls split
 * by version show one version at a time. Typed figures are edits, so they are undone and kept in the save file.
 */
import { About } from "./About.js";
import { useMemo, useState } from "react";
import type { Table } from "../../contracts/table.js";
import { controlStatus, controlSummary, controlTotals, type ControlLine, type ControlTable } from "../../inputs/controls.js";
import type { Edit } from "../../state/app.js";

const show = (v: string) => Number(v).toLocaleString("en-NZ", { maximumFractionDigits: 2 });

function Status({ line, entered }: { line: ControlLine; entered: string | undefined }) {
  const s = controlStatus(line.total, entered);
  if (s.kind === "unchecked") return <span className="hint">Not checked</span>;
  if (s.kind === "invalid") return <span className="ctrl-bad">Not a number</span>;
  if (s.kind === "matches") return <span className="ctrl-ok">✓ Matches</span>;
  return <span className="ctrl-bad">Differs by {show(s.by)}</span>;
}

function Control({ table, entered, apply }: { table: ControlTable; entered: Readonly<Record<string, string>>; apply: (e: Edit) => void }) {
  const { def } = table;
  const byVersion = def.by[0] === "Version";
  const versions = byVersion ? [...new Set(table.lines.map((l) => l.labels[0]!))] : [];
  const [version, setVersion] = useState(versions[0] ?? "");
  const lines = byVersion ? table.lines.filter((l) => l.labels[0] === (versions.includes(version) ? version : versions[0])) : table.lines;
  const cols = byVersion ? def.by.slice(1) : def.by;
  const sum = controlSummary(table.lines, entered);
  return (
    <section className="card ctrl-card">
      <header className="row">
        <h3>{def.title}</h3>
        <span className="hint">{def.measure}, from {def.node.replace(/^input:/, "")}</span>
        <span className="spacer" />
        <span className="hint">{sum.matches} match · {sum.differs} differ · {sum.unchecked} not checked</span>
      </header>
      {byVersion && (
        <label>Version <select value={version} onChange={(e) => setVersion(e.target.value)}>{versions.map((v) => <option key={v}>{v}</option>)}</select></label>
      )}
      <div className="table-wrap">
        <table>
          <thead><tr>{cols.map((c) => <th key={c}>{c}</th>)}<th className="num">Total in aeroprice</th><th>Source figure</th><th>Status</th></tr></thead>
          <tbody>
            {lines.map((l) => {
              const labels = byVersion ? l.labels.slice(1) : l.labels;
              return (
                <tr key={l.key} className={l.isTotal ? "total" : ""}>
                  {l.isTotal ? <td colSpan={cols.length}>Total</td> : labels.map((x, i) => <td key={i}>{x}</td>)}
                  <td className="num">{show(l.total)}</td>
                  <td><input key={entered[l.key] ?? ""} aria-label={`Source figure for ${l.labels.join(" ")}`} className="ctrl-input" defaultValue={entered[l.key] ?? ""} onBlur={(e) => { if (e.target.value.trim() !== (entered[l.key] ?? "")) apply({ kind: "setControl", key: l.key, value: e.target.value }); }} /></td>
                  <td><Status line={l} entered={entered[l.key]} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function ControlTotals({ results, entered, apply }: { results: Readonly<Record<string, Table>>; entered: Readonly<Record<string, string>>; apply: (e: Edit) => void }) {
  const tables = useMemo(() => controlTotals(results), [results]);
  return (
    <div className="ctrl-page">
      <h2>Control totals</h2>
      <About>Totals of the inputs as loaded, each version's own rows. Type the figure from your own system to tick it off; a figure matches when the total rounds to it at the decimal places you type. Kept in the save file.</About>
      {tables.length ? tables.map((t) => <Control key={t.def.id} table={t} entered={entered} apply={apply} />) : <p className="hint">Load assets, opex, capex or traffic to see their control totals.</p>}
    </div>
  );
}
