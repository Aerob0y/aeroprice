/**
 * Export results to Excel (UI-XLSX-001): pick the versions (the chosen and compared-with ones ticked to start) and
 * whether decimals go as numbers or exact text, then download one workbook with a contents sheet and a sheet per result.
 */
import { useState } from "react";
import type { Table } from "../../contracts/table.js";
import { excelFileName, workbookPlan, writeWorkbook } from "../../graphing/excel.js";
import { distinctValues, type VersionPick } from "../../graphing/views.js";
import { nodeTitle } from "../names.js";

export function ExcelDialog(props: { results: Record<string, Table>; pick: VersionPick; model: string; engineVersion: string; onClose: () => void }) {
  const t = props.results.prices ?? props.results.building_blocks ?? props.results["input:opex"];
  const all = t ? distinctValues(t, "Version") : [];
  const [chosen, setChosen] = useState<Set<string>>(() => new Set([props.pick.version, props.pick.baseline].filter((v): v is string => !!v && all.includes(v))));
  const [exact, setExact] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const flip = (v: string) => setChosen((s) => { const n = new Set(s); if (n.has(v)) n.delete(v); else n.add(v); return n; });
  async function run() {
    setBusy(true);
    setErr(null);
    try {
      const plan = workbookPlan(props.results, {
        model: props.model, engineVersion: props.engineVersion, versions: all.filter((v) => chosen.has(v)), exactText: exact,
        exportedAt: new Date().toISOString().slice(0, 16).replace("T", " "), title: nodeTitle,
      });
      const bytes = await writeWorkbook(plan);
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = excelFileName(props.model);
      a.click();
      URL.revokeObjectURL(url);
      props.onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="modal-back" onClick={props.onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Export results to Excel</h2>
        <p className="hint">One workbook: a contents sheet, then a sheet for every result and input table. Tables by version keep only the versions ticked.</p>
        <fieldset className="tick-list">
          <legend>Versions</legend>
          {all.map((v) => <label key={v}><input type="checkbox" checked={chosen.has(v)} onChange={() => flip(v)} /> {v}</label>)}
          <div className="row"><button className="link" onClick={() => setChosen(new Set(all))}>All</button><button className="link" onClick={() => setChosen(new Set())}>None</button></div>
        </fieldset>
        <label><input type="checkbox" checked={exact} onChange={(e) => setExact(e.target.checked)} /> Decimals as exact text (every digit; Excel cannot add them up)</label>
        {err && <div className="issue error">{err}</div>}
        <div className="row">
          <button className="primary" disabled={busy || (all.length > 0 && chosen.size === 0)} onClick={() => void run()}>{busy ? "Building workbook…" : "Export"}</button>
          <button onClick={props.onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
