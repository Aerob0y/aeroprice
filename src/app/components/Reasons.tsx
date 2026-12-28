/**
 * Reasons on judgement settings (UI-REASON-001 to 003): a reason note that shows the airport's reason on hover and can
 * be edited in place, and the list of a version's judgement settings.
 */
import { useContext, useState } from "react";
import { judgementItems, ReasonsContext } from "../reasons.js";

/** One reason: a "Reason" chip showing the text on hover, or "Add reason"; a click edits it. */
/** `inline` shows the text itself, with Edit, for tables of reasons. */
export function ReasonNote({ k, label, inline }: { k: string; label?: string; inline?: boolean }) {
  const { reasons, set, editable } = useContext(ReasonsContext);
  const text = reasons[k]?.trim() ?? "";
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(text);
  if (editing) {
    return (
      <span className="reason-edit">
        <textarea autoFocus rows={3} maxLength={2000} value={draft} placeholder="Why the airport chose this" onChange={(e) => setDraft(e.target.value)} aria-label={`Reason${label ? ` for ${label}` : ""}`} />
        <span className="row">
          <button className="primary" onClick={() => { set(k, draft.trim()); setEditing(false); }}>Keep</button>
          <button onClick={() => { setDraft(text); setEditing(false); }}>Cancel</button>
        </span>
      </span>
    );
  }
  if (!text && !editable) return null;
  if (inline && text) return <span className="reason-inline">{text}{editable && <> <button className="link" onClick={() => { setDraft(text); setEditing(true); }}>Edit</button></>}</span>;
  return (
    <button className={text ? "reason-chip" : "reason-chip empty"} data-reason={text || undefined} disabled={!editable && !text} onClick={() => { if (editable) { setDraft(text); setEditing(true); } }}>
      {text ? <>Reason<span className="reason-text">{text}</span></> : "+ Add reason"}
    </button>
  );
}

/** The version's judgement settings and their reasons, under the ComCom checks (UI-REASON-003). */
export function JudgementReasons({ version }: { version: string }) {
  const { allocators } = useContext(ReasonsContext);
  const items = judgementItems(version, allocators);
  return (
    <div className="judgement-reasons">
      <h3>Reasons for judgement settings <span className="badge">{version}</span></h3>
      <table className="checks-table">
        <thead><tr><th>Setting</th><th>The airport's reason</th></tr></thead>
        <tbody>{items.map((i) => <tr key={i.key}><td>{i.label}</td><td><ReasonNote k={i.key} label={i.label} inline /></td></tr>)}</tbody>
      </table>
    </div>
  );
}
