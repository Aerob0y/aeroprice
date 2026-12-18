/**
 * Data tab: upload files, mark their columns (a Parent per dimension builds the hierarchies), see issues,
 * and edit cells. Every change goes through an Edit so it is logged and saved.
 */
import { useEffect, useRef, useState } from "react";
import type { ColumnMarking, DatasetMarking, DerivedFact } from "../../contracts/marking.js";
import { dropNonDimensions, hierarchyDimensions, parentChoices, parentsFromHierarchies, setParent } from "../../inputs/hierarchy.js";
import { parseCsv } from "../../inputs/csv.js";
import type { Issue } from "../../inputs/marking.js";
import { datasetName, suggestMarking } from "../../inputs/suggest.js";
import { readXlsx } from "../../inputs/xlsx.js";
import type { AppState, DatasetStatus, Edit } from "../../state/app.js";
import type { Table } from "../../contracts/table.js";
import { ControlTotals } from "./ControlTotals.js";
import { appendEdits, appendTargets } from "../appendRows.js";
import { browserStore, canReload, pickWithHandles, recentLabel, recentRecord, reloadFiles, type RecentFiles } from "../recentFile.js";

const DATA_ACCEPT = { "text/csv": [".csv"], "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"] };

const MAX_GRID_ROWS = 200;

/** The Data list's entry for the control totals page (UI-CTRL-001); never a dataset name. */
export const CONTROL_TOTALS = "#control-totals";

export function DataTab(props: { state: AppState; status: Record<string, DatasetStatus>; apply: (e: Edit) => void; applyAll?: (edits: readonly Edit[]) => string | null; selected: string | null; onSelect: (d: string | null) => void; results?: Readonly<Record<string, Table>> }) {
  const { state, status, apply, selected, onSelect } = props;
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [recent, setRecent] = useState<RecentFiles | undefined>();
  const input = useRef<HTMLInputElement>(null);
  const names = Object.keys(state.sources).sort();
  useEffect(() => { void browserStore.get("data").then(setRecent); }, []);

  async function choose() {
    const files = await pickWithHandles("data", DATA_ACCEPT, true);
    if (files === undefined) { input.current?.click(); return; }
    if (files.length) { setRecent(await browserStore.get("data")); await upload(files); }
  }

  async function fromInput(list: FileList | null) {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    const r = recentRecord(files.map((f) => f.name));
    await browserStore.set("data", r);
    setRecent(r);
    await upload(files);
  }

  async function uploadAgain() {
    setUploadError(null);
    try {
      await upload(await reloadFiles(recent!));
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : String(e));
    }
  }

  async function upload(files: File[]) {
    setUploadError(null);
    try {
      for (const file of files) {
        const sheets = /\.xlsx$/i.test(file.name)
          ? (await readXlsx(await file.arrayBuffer())).filter((s) => !/^read ?me$/i.test(s.name)).map((s) => ({ label: `${file.name} › ${s.name}`, name: datasetName(s.name), rows: s.rows }))
          : [{ label: file.name, name: datasetName(file.name), rows: parseCsv(await file.text()) }];
        for (const s of sheets) {
          if (s.rows.length < 2) continue;
          let name = s.name;
          for (let i = 2; state.sources[name]; i++) name = `${s.name}_${i}`;
          apply({ kind: "addSource", dataset: name, source: { fileName: s.label, raw: s.rows, marking: suggestMarking(s.rows, name) } });
          onSelect(name);
        }
      }
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : String(e));
    }
  }

  const src = selected ? state.sources[selected] : undefined;
  return (
    <div className="data-tab">
      <aside className="dataset-list">
        <button className="upload" onClick={() => void choose()}>Upload CSV or xlsx</button>
        <input ref={input} type="file" accept=".csv,.xlsx" multiple hidden onChange={(e) => { void fromInput(e.target.files); e.target.value = ""; }} />
        {recent && (
          <p className="hint recent-file">
            Last uploaded: {recentLabel(recent)}
            {canReload(recent) && <> <button className="link" onClick={() => void uploadAgain()}>Load again</button></>}
          </p>
        )}
        <p className="hint">Files are read in this browser and never sent anywhere.</p>
        {uploadError && <div className="issue error">{uploadError}</div>}
        {names.length > 0 && <button className={selected === CONTROL_TOTALS ? "link ctrl-link active" : "link ctrl-link"} onClick={() => onSelect(CONTROL_TOTALS)}>Control totals</button>}
        <ul>
          {names.map((n) => {
            const st = status[n];
            const errors = st?.issues.filter((i) => i.level === "error").length ?? 0;
            return (
              <li key={n} className={n === selected ? "active" : ""}>
                <button className="link" onClick={() => onSelect(n)}>{n}</button>
                <span className={errors ? "badge bad" : "badge"}>{errors ? `${errors} errors` : `${(state.sources[n]!.raw.length - 1).toLocaleString()} rows`}</span>
              </li>
            );
          })}
        </ul>
      </aside>
      <section className="dataset-detail">
        {selected === CONTROL_TOTALS ? (
          <ControlTotals results={props.results ?? {}} entered={state.controls ?? {}} apply={apply} />
        ) : !src || !selected ? (
          <p className="hint">Pick a dataset on the left, or upload a file.</p>
        ) : (
          <>
            <header className="row">
              <h2>{selected}</h2>
              <span className="hint">from {src.fileName}</span>
              <button className="danger" onClick={() => { apply({ kind: "removeSource", dataset: selected }); onSelect(null); }}>Remove dataset</button>
            </header>
            {props.applyAll && appendTargets(state.sources, selected).map((t) => (
              <div key={t} className="issue warning append-offer">
                Every column of this file is a column of <strong>{t}</strong>. The model reads only {t}, so these rows do nothing on their own.{" "}
                <button onClick={() => { const err = props.applyAll!(appendEdits(state.sources, selected, t)); if (err) setUploadError(err); else onSelect(t); }}>Add these rows to {t}</button>
              </div>
            ))}
            <Issues issues={status[selected]?.issues ?? []} />
            <MarkingEditor raw={src.raw} marking={src.marking} onChange={(m) => apply({ kind: "setMarking", dataset: selected, marking: m })} />
            <DerivedFacts marking={src.marking} onChange={(m) => apply({ kind: "setMarking", dataset: selected, marking: m })} />
            <Grid raw={src.raw} dataset={selected} apply={apply} />
          </>
        )}
      </section>
    </div>
  );
}

function Issues({ issues }: { issues: Issue[] }) {
  if (!issues.length) return <div className="issue ok">No problems found.</div>;
  return (
    <div className="issues">
      {issues.slice(0, 50).map((i, k) => (
        <div key={k} className={`issue ${i.level}`}>
          {i.row ? `Row ${i.row}` : "File"}{i.column ? `, ${i.column}` : ""}: {i.message}
        </div>
      ))}
      {issues.length > 50 && <div className="hint">and {issues.length - 50} more</div>}
    </div>
  );
}

export function MarkingEditor(props: { raw: string[][]; marking: DatasetMarking; onChange: (m: DatasetMarking) => void }) {
  const { raw, marking } = props;
  const header = raw[0] ?? [];
  const byName = new Map(marking.columns.map((c) => [c.name, c]));
  const update = (name: string, patch: Partial<ColumnMarking>) => {
    const existing = byName.get(name) ?? { name, role: "ignore" as const, type: "string" as const };
    const next = { ...existing, ...patch };
    const columns = header.map((h) => (h === name ? next : byName.get(h))).filter((c): c is ColumnMarking => !!c);
    props.onChange(dropNonDimensions({ ...marking, columns }));
  };
  // Hierarchies show as a Parent per dimension (UI-DATA-001); the marking still saves the hierarchies list.
  const dims = hierarchyDimensions(marking);
  const { parent, conflicts } = parentsFromHierarchies(marking.hierarchies);
  return (
    <details open className="panel">
      <summary>Columns</summary>
      <p className="hint">Mark one date column, the version column, the dimensions that identify a row, attributes that describe it, and the facts (numbers) to add up. Give a dimension a parent to build a hierarchy, e.g. Department under Division; leave it blank for a main dimension.</p>
      {conflicts.length > 0 && (
        <p className="issue warning">
          {conflicts.join(", ")} {conflicts.length === 1 ? "sits" : "sit"} in more than one hierarchy ({marking.hierarchies.filter((h) => h.levels.some((l) => conflicts.includes(l))).map((h) => h.name).join(", ")}). Both are kept until you change a parent; then each column has one parent.
        </p>
      )}
      <table className="marking">
        <thead><tr><th>Column</th><th>Role</th><th>Parent</th><th>Type</th><th>Unit</th><th>Sample</th></tr></thead>
        <tbody>
          {header.map((h, i) => {
            const c = byName.get(h);
            const samples = [...new Set(raw.slice(1, 40).map((r) => r[i] ?? "").filter((v) => v !== ""))].slice(0, 4);
            return (
              <tr key={h}>
                <td>{h}</td>
                <td>
                  <select value={c?.role ?? "ignore"} onChange={(e) => update(h, { role: e.target.value as ColumnMarking["role"] })}>
                    <option value="date">Date</option>
                    <option value="version">Version</option>
                    <option value="dimension">Dimension</option>
                    <option value="attribute">Attribute</option>
                    <option value="fact">Fact</option>
                    <option value="ignore">Ignore</option>
                  </select>
                </td>
                <td>
                  {dims.includes(h) && (
                    <select aria-label={`Parent of ${h}`} value={parent[h] ?? ""} onChange={(e) => props.onChange(setParent(marking, h, e.target.value || null))}>
                      <option value="">(main dimension)</option>
                      {parentChoices(dims, parent, h).map((d) => <option key={d} value={d}>{d}</option>)}
                    </select>
                  )}
                </td>
                <td>
                  <select value={c?.type ?? "string"} onChange={(e) => update(h, { type: e.target.value as ColumnMarking["type"] })}>
                    <option value="string">Text</option>
                    <option value="integer">Whole number</option>
                    <option value="decimal">Decimal</option>
                    <option value="date">Date</option>
                  </select>
                </td>
                <td><input value={c?.unit ?? ""} placeholder="e.g. NZD000" onChange={(e) => update(h, e.target.value ? { unit: e.target.value } : { unit: undefined as never })} /></td>
                <td className="hint">{samples.join(" · ")}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </details>
  );
}

/**
 * Derived facts (UI-DERIVED-001): rates made from two facts, e.g. passengers per movement, saved with the marking and
 * charted like any other fact.
 */
export function DerivedFacts(props: { marking: DatasetMarking; onChange: (m: DatasetMarking) => void }) {
  const { marking } = props;
  const facts = marking.columns.filter((c) => c.role === "fact").map((c) => c.name);
  const derived = marking.derived ?? [];
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ name: "", numerator: "", denominator: "", scale: "1", unit: "" });
  const setDerived = (list: DerivedFact[]) => {
    const { derived: _old, ...rest } = marking;
    props.onChange(list.length ? { ...rest, derived: list } : rest);
  };
  const name = draft.name.trim();
  const scale = Number(draft.scale);
  const taken = new Set([...marking.columns.map((c) => c.name), ...derived.map((d) => d.name)]);
  const ok = !!name && !taken.has(name) && facts.includes(draft.numerator) && facts.includes(draft.denominator) && draft.numerator !== draft.denominator && Number.isFinite(scale) && scale > 0;
  if (facts.length < 2 && !derived.length) return null;
  return (
    <div className="derived-facts">
      {derived.length > 0 && (
        <ul className="hier-list">
          {derived.map((d) => (
            <li key={d.name}>
              <strong>{d.name}</strong> = {d.numerator} ÷ {d.denominator}{d.scale !== 1 ? ` × ${d.scale}` : ""}{d.unit ? ` (${d.unit})` : ""}{" "}
              <button className="link" onClick={() => setDerived(derived.filter((x) => x.name !== d.name))}>remove</button>
            </li>
          ))}
        </ul>
      )}
      {!adding ? (
        <button className="link" onClick={() => setAdding(true)}>+ Add a derived fact</button>
      ) : (
        <div className="row">
          <input aria-label="Derived fact name" placeholder="Name, e.g. Passengers per movement" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          <select aria-label="Numerator" value={draft.numerator} onChange={(e) => setDraft({ ...draft, numerator: e.target.value })}>
            <option value="">Fact…</option>
            {facts.map((f) => <option key={f}>{f}</option>)}
          </select>
          <span>÷</span>
          <select aria-label="Denominator" value={draft.denominator} onChange={(e) => setDraft({ ...draft, denominator: e.target.value })}>
            <option value="">Fact…</option>
            {facts.map((f) => <option key={f}>{f}</option>)}
          </select>
          <span>×</span>
          <input aria-label="Scale" className="narrow" value={draft.scale} onChange={(e) => setDraft({ ...draft, scale: e.target.value })} />
          <input aria-label="Unit" placeholder="Unit, e.g. passengers per movement" value={draft.unit} onChange={(e) => setDraft({ ...draft, unit: e.target.value })} />
          <button disabled={!ok} onClick={() => {
            setDerived([...derived, { name, numerator: draft.numerator, denominator: draft.denominator, scale, ...(draft.unit.trim() ? { unit: draft.unit.trim() } : {}) }]);
            setDraft({ name: "", numerator: "", denominator: "", scale: "1", unit: "" });
            setAdding(false);
          }}>Add</button>
          <button className="link" onClick={() => setAdding(false)}>Cancel</button>
        </div>
      )}
    </div>
  );
}

function Grid(props: { raw: string[][]; dataset: string; apply: (e: Edit) => void }) {
  const { raw, dataset, apply } = props;
  const header = raw[0] ?? [];
  const body = raw.slice(1, MAX_GRID_ROWS + 1);
  return (
    <details className="panel">
      <summary>Rows ({(raw.length - 1).toLocaleString()})</summary>
      <p className="hint">Edit a cell and press Enter or click away. Changes are kept in the model and the original file is untouched.</p>
      <div className="table-wrap">
        <table className="grid">
          <thead><tr><th></th>{header.map((h) => <th key={h}>{h}</th>)}<th></th></tr></thead>
          <tbody>
            {body.map((r, i) => (
              <tr key={i}>
                <td className="hint">{i + 2}</td>
                {r.map((v, c) => (
                  <td key={c}>
                    <input
                      defaultValue={v}
                      key={`${i}:${c}:${v}`}
                      onBlur={(e) => { if (e.target.value !== v) apply({ kind: "setCell", dataset, row: i + 1, col: c, value: e.target.value }); }}
                      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                    />
                  </td>
                ))}
                <td><button className="link" title="Delete row" onClick={() => apply({ kind: "deleteRow", dataset, row: i + 1 })}>✕</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {raw.length - 1 > MAX_GRID_ROWS && <p className="hint">Showing the first {MAX_GRID_ROWS} rows.</p>}
      <button onClick={() => apply({ kind: "addRow", dataset, cells: [] })}>Add row</button>
    </details>
  );
}
