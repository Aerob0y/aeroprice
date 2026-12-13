/**
 * Share files from the Data menu (UI-SHARE-001 to 003). The airport picks versions (and, for an airline, Key charts and
 * whether to show asset lines), previews exactly what the receiver will see, then downloads a signed file. Anyone can
 * open a share file: it is checked against its signature and shown read-only in the same viewer as the preview.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { ChartSpec } from "../../contracts/chart.js";
import type { Table } from "../../contracts/table.js";
import { buildShare, generateSigningKey, keyId, signShare, verifyShare, type Audience, type SharePayload } from "../../storage/share.js";
import type { Question } from "../../contracts/questions.js";
import { AUDIENCE_NAMES, questionLogOffer, shareFileName, sharePreview, shareVersions, SHARE_DEMANDS } from "../share.js";
import { Explorer } from "./Explorer.js";
import { AssumptionCards } from "./Assumptions.js";
import { exportLog } from "./Questions.js";

type SigningKey = { kty: "EC"; crv: "P-256"; x: string; y: string; d: string };

/** Make an airline or published share file (UI-SHARE-001). */
export function ShareDialog(props: {
  audience: Audience;
  airport: string;
  results: Record<string, Table>;
  versionsTable: Table | undefined;
  charts: ChartSpec[];
  /** The model's question log, offered to send with an airline or reviewer file (UI-SHARE-006). */
  questions?: readonly Question[];
  engineVersion: string;
  signingKey: SigningKey | undefined;
  /** Keep a newly made signing key in the model (and so in the saved file). */
  onKey: (key: SigningKey) => void;
  demand: (nodes: string[]) => void;
  /** A reviewer file: the model cut to these versions, with these Key charts (STO-REV-001). */
  makeModel?: (versions: string[], charts: ChartSpec[], name: string) => unknown;
  onClose: () => void;
}) {
  const { audience, results } = props;
  const names = AUDIENCE_NAMES[audience];
  // The asset roll-forward is built only on demand (ENG-026); a share file needs it.
  useEffect(() => props.demand(SHARE_DEMANDS), []);
  const { all, first } = useMemo(() => shareVersions(results, props.versionsTable), [results, props.versionsTable]);
  const [airport, setAirport] = useState(props.airport);
  const [versions, setVersions] = useState<string[]>(first);
  const [chartIds, setChartIds] = useState<string[]>(() => props.charts.map((c) => c.id));
  const [assetLines, setAssetLines] = useState(false);
  const logOffer = questionLogOffer(audience, props.questions ?? []);
  const [sendLog, setSendLog] = useState(false);
  const [preview, setPreview] = useState<{ payload: SharePayload; leftOut: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [id, setId] = useState<string | null>(null);
  useEffect(() => { if (props.signingKey) void keyId(props.signingKey).then(setId); }, [props.signingKey]);
  const waiting = audience === "airline" && SHARE_DEMANDS.some((n) => !(n in results));
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  function makePreview() {
    setErr(null);
    try {
      const charts = props.charts.filter((c) => chartIds.includes(c.id));
      const name = airport.trim() || props.airport;
      const chosen = all.filter((v) => versions.includes(v));
      const model = audience === "reviewer" ? props.makeModel?.(chosen, charts, name) : undefined;
      setPreview(buildShare(results, { audience, airport: name, versions: chosen, engineVersion: props.engineVersion, createdAt: new Date().toISOString(), charts, assetLines, ...(model ? { model } : {}), ...(logOffer && sendLog ? { questions: [...(props.questions ?? [])] } : {}) }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }
  async function download() {
    if (!preview) return;
    setBusy(true);
    try {
      let key = props.signingKey;
      if (!key) {
        key = (await generateSigningKey()).privateKey as SigningKey;
        props.onKey(key);
      }
      const text = await signShare(preview.payload, key);
      const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = shareFileName(preview.payload.airport, audience, preview.payload.createdAt);
      a.click();
      URL.revokeObjectURL(url);
      setId(await keyId(key));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  if (preview) {
    return (
      <div className="modal-back" onClick={props.onClose}>
        <div className="modal share-modal" onClick={(e) => e.stopPropagation()}>
          <h2>Preview: what the receiver sees</h2>
          {preview.leftOut.length > 0 && <div className="issue warning">Left out, as the file can't draw them: {preview.leftOut.join(", ")}</div>}
          <ShareView payload={preview.payload} />
          {id && <p className="hint">Signed with key id <code>{id.slice(0, 16)}…</code>. Send the receiver this key id by another route (<button className="link" onClick={() => void navigator.clipboard?.writeText(id)}>copy it</button>). Save the model to keep this key.</p>}
          {err && <div className="issue error">{err}</div>}
          <div className="row">
            <button className="primary" disabled={busy} onClick={() => void download()}>{busy ? "Signing…" : "Download signed file"}</button>
            <button onClick={() => setPreview(null)}>Back</button>
            <button onClick={props.onClose}>Close</button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="modal-back" onClick={props.onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>{names.title}</h2>
        <p className="hint">{names.note}</p>
        <label>Name shown <input value={airport} onChange={(e) => setAirport(e.target.value)} /></label>
        <fieldset className="share-pick">
          <legend>Versions</legend>
          {all.map((v) => <label key={v}><input type="checkbox" checked={versions.includes(v)} onChange={() => setVersions(toggle(versions, v))} /> {v}</label>)}
          {!all.length && <span className="hint">No priced versions yet.</span>}
        </fieldset>
        {audience !== "published" && (
          <fieldset className="share-pick">
            <legend>Key charts</legend>
            {props.charts.map((c) => <label key={c.id}><input type="checkbox" checked={chartIds.includes(c.id)} onChange={() => setChartIds(toggle(chartIds, c.id))} /> {c.title}</label>)}
            {!props.charts.length && <span className="hint">No Key charts yet. Add some from Explore with Save.</span>}
          </fieldset>
        )}
        {audience === "airline" && <label><input type="checkbox" checked={assetLines} onChange={(e) => setAssetLines(e.target.checked)} /> Show each asset line (otherwise assets by class)</label>}
        {logOffer && <label><input type="checkbox" checked={sendLog} onChange={(e) => setSendLog(e.target.checked)} /> {logOffer}</label>}
        {err && <div className="issue error">{err}</div>}
        <div className="row">
          <button className="primary" disabled={!versions.length || waiting} onClick={makePreview}>{waiting ? "Building asset figures…" : "Preview"}</button>
          <button onClick={props.onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

/** Open a share file (UI-SHARE-003): check its signature, optionally against the key id the airport sent, and show it. */
export function OpenShareDialog(props: { onClose: () => void; onReviewer: (payload: SharePayload, keyId: string) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [trusted, setTrusted] = useState("");
  const [opened, setOpened] = useState<{ payload: SharePayload; keyId: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  async function open() {
    if (!file) return;
    setErr(null);
    try {
      const opened = await verifyShare(await file.text(), trusted.trim() || undefined);
      // A reviewer file opens as the whole model, read-only (UI-SHARE-004); the others show in the viewer.
      if (opened.payload.audience === "reviewer") props.onReviewer(opened.payload, opened.keyId);
      else setOpened(opened);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }
  if (opened) {
    return (
      <div className="modal-back" onClick={props.onClose}>
        <div className="modal share-modal" onClick={(e) => e.stopPropagation()}>
          <ShareView payload={opened.payload} />
          <p className="hint">{trusted.trim() ? "Signature checked against the key id you gave." : "Signature checks. Signed with key id"} <code>{opened.keyId.slice(0, 16)}…</code>{trusted.trim() ? "" : "; compare it with the one the airport sent you."}</p>
          <div className="row"><button onClick={props.onClose}>Close</button></div>
        </div>
      </div>
    );
  }
  return (
    <div className="modal-back" onClick={props.onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Open a share file</h2>
        <div className="row">
          <button onClick={() => input.current?.click()}>Choose .aeroshare file</button>
          <span className="hint">{file ? file.name : "No file chosen"}</span>
        </div>
        <input ref={input} type="file" accept=".aeroshare,.json" hidden onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <input placeholder="Key id from the airport (optional)" value={trusted} onChange={(e) => setTrusted(e.target.value)} />
        {err && <div className="issue error">{err}</div>}
        <div className="row">
          <button className="primary" disabled={!file} onClick={() => void open()}>Open</button>
          <button onClick={props.onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

/**
 * What a share file shows, read only from its content (UI-SHARE-002): the same for the preview and the receiver, so
 * nothing from the open model (not even its year-end month) changes what is drawn.
 */
export function ShareView(props: { payload: SharePayload }) {
  const view = sharePreview(props.payload);
  const tables = new Map(props.payload.tables.map((t) => [t.name, t]));
  const [specs, setSpecs] = useState<Record<string, ChartSpec>>({});
  const byName = useMemo(() => Object.fromEntries(props.payload.tables.map((t) => [t.name, t])), [props.payload]);
  return (
    <div className="share-view">
      <h3>{view.airport}: {view.title}</h3>
      <p className="hint">{view.versions.join(", ")} · made {view.createdAt.slice(0, 10)} · read-only</p>
      {view.datasets && (
        <>
          <p>Opens as the whole model, read-only, on every story tab: no Data, Settings, edits or saving.</p>
          <p className="hint">Datasets: {view.datasets.join(", ")}</p>
          <p className="hint">Key charts: {view.charts.length ? view.charts.map((c) => c.title).join(", ") : "none"}</p>
        </>
      )}
      {!view.datasets && view.charts.map((c) => {
        const t = tables.get(c.node)!;
        return <section key={c.id} className="panel"><Explorer table={t} spec={specs[c.id] ?? c} sourceNote={`aeroprice share file, ${view.airport}`} onChange={(s) => setSpecs((x) => ({ ...x, [c.id]: s }))} /></section>;
      })}
      {view.assumptions.map((v) => (
        <section key={`assume:${v}`} className="panel share-assumptions">
          <h4>Assumptions{view.assumptions.length > 1 ? `: ${v}` : ""}</h4>
          <AssumptionCards tables={byName} version={v} />
        </section>
      ))}
      {view.questions.length > 0 && (
        <section className="panel share-questions">
          <div className="row">
            <h4>Questions and answers ({view.questions.length})</h4>
            <span className="spacer" />
            <span className="hint">Export the log:</span>
            <button className="link" onClick={() => exportLog(view.questions, view.airport, "csv")}>CSV</button>
            <button className="link" onClick={() => exportLog(view.questions, view.airport, "xlsx")}>Excel</button>
          </div>
          <ol className="q-list">
            {view.questions.map((q) => (
              <li key={q.id}>
                <p><strong>{q.chartTitle}</strong> <span className="hint">{q.askedBy ? `${q.askedBy}, ` : ""}{q.askedOn}{q.version ? ` · ${q.version}` : ""}</span><br />{q.question}</p>
                {q.answer ? <p className="q-answer">{q.answer} <span className="hint">{q.answeredBy ? `${q.answeredBy}, ` : ""}{q.answeredOn ?? ""}</span></p> : <p className="q-answer hint">Not answered yet.</p>}
              </li>
            ))}
          </ol>
        </section>
      )}
      {view.tables.map((t) => (
        <details key={t.name} className="share-table">
          <summary>{t.title} <span className="hint">({t.rows.length} rows)</span></summary>
          <div className="table-wrap">
            <table>
              <thead><tr>{t.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
              <tbody>{t.rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j}>{v === null ? "" : String(v)}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </details>
      ))}
    </div>
  );
}
