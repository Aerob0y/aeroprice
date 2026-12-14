/**
 * The Isolate section of the Revenue and Prices chart pages (UI-ISO-001): a fold per part (opex, capex, existing
 * assets, other revenue, depreciation, revaluation) with Include or Exclude and a tree of ticks, from a whole type
 * down to one asset; then whether to compare with the version in full, and the state of the isolated run.
 */
import { useState, type ReactNode } from "react";
import type { IsolateRule } from "../../contracts/run.js";
import { fullName, ruleWords, tickOf, toggle, isIsolating, type IsolateDraft, type IsolateNode, type IsolateSection } from "../isolate.js";
import { Glossed } from "./Glossary.js";

export function IsolatePanel(props: {
  sections: readonly IsolateSection[];
  draft: IsolateDraft;
  setDraft: (d: IsolateDraft) => void;
  version: string;
  status: { running: boolean; error: string | null };
}) {
  const { draft } = props;
  const setRule = (part: IsolateSection["part"], rule: IsolateRule) => props.setDraft({ ...draft, rules: { ...draft.rules, [part]: rule } });
  const on = isIsolating(draft);
  if (!props.sections.length) return <p className="hint">This model has no opex, capex, assets or other revenue to isolate.</p>;
  return (
    <div className="isolate">
      {props.sections.map((s) => (
        <IsolatePart key={s.part} section={s} rule={draft.rules[s.part] ?? { mode: "exclude", picks: [] }} setRule={(r) => setRule(s.part, r)} />
      ))}
      <label className="lab-check"><input type="checkbox" checked={draft.full} onChange={(e) => props.setDraft({ ...draft, full: e.target.checked })} /> Compare with {fullName(props.version)}</label>
      {on && <p className="hint">{props.status.running ? "Working out the isolated version…" : `Revenue and Prices show ${props.version} isolated.`}</p>}
      {props.status.error && <div className="issue error">{props.status.error}</div>}
      {on && <button className="link" onClick={() => props.setDraft({ ...draft, rules: {} })}>Clear all</button>}
    </div>
  );
}

function IsolatePart(props: { section: IsolateSection; rule: IsolateRule; setRule: (r: IsolateRule) => void }) {
  const { section, rule } = props;
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const total = section.tree.reduce((s, n) => s + n.count, 0);
  const matches = (n: IsolateNode): boolean => !q || n.label.toLowerCase().includes(q) || n.children.some(matches);
  const row = (n: IsolateNode, depth: number): ReactNode => {
    if (!matches(n)) return null;
    const leaf = !n.children.length;
    const st = tickOf(n, rule.picks);
    const expanded = !!q || open.has(n.key);
    return (
      <li key={n.key}>
        <div className={leaf ? "tree-row leaf" : "tree-row group"} style={{ paddingLeft: 2 + depth * 14 }}>
          {leaf ? <span className="twisty" /> : (
            <button className="twisty" aria-label={expanded ? `Close ${n.label}` : `Open ${n.label}`} aria-expanded={expanded} onClick={() => { const next = new Set(open); if (next.has(n.key)) next.delete(n.key); else next.add(n.key); setOpen(next); }}>{expanded ? "▾" : "▸"}</button>
          )}
          <label title={n.label}>
            <input type="checkbox" checked={st === "on"} ref={(el) => { if (el) el.indeterminate = st === "part"; }} onChange={() => props.setRule({ ...rule, picks: toggle(section.tree, rule.picks, n) })} />
            <span className="tick-name">{n.label}</span>
          </label>
          {!leaf && <span className="tree-count">{n.count}</span>}
        </div>
        {!leaf && expanded && <ul>{n.children.map((c) => row(c, depth + 1))}</ul>}
      </li>
    );
  };
  return (
    <details className="isolate-part">
      <summary><span>{section.name}</span><span className="isolate-words">{ruleWords(section, rule)}</span></summary>
      <div className="lab-field">
        <div className="segmented" role="group" aria-label={`${section.name}: include or exclude`}>
          <button className={rule.mode === "include" ? "on" : undefined} aria-pressed={rule.mode === "include"} onClick={() => props.setRule({ ...rule, mode: "include" })}>Include</button>
          <button className={rule.mode === "exclude" ? "on" : undefined} aria-pressed={rule.mode === "exclude"} onClick={() => props.setRule({ ...rule, mode: "exclude" })}>Exclude</button>
        </div>
      </div>
      <p className="hint"><Glossed text={`${rule.mode === "include" ? `Only the ticked ${section.noun} count.` : `The ticked ${section.noun} are left out.`} ${total} ${section.noun}.`} /></p>
      {total > 8 && <input className="isolate-search" type="search" placeholder={`Search ${section.name.toLowerCase()}`} aria-label={`Search ${section.name}`} value={query} onChange={(e) => setQuery(e.target.value)} />}
      <div className="pop-actions">
        <button className="link" onClick={() => props.setRule({ ...rule, picks: section.tree.map((n) => n.pick) })}>Tick all</button>
        <button className="link" onClick={() => props.setRule({ ...rule, picks: [] })}>Clear</button>
      </div>
      <ul className="tree">{section.tree.map((n) => row(n, 0))}</ul>
    </details>
  );
}
