/**
 * How prices are set (UI-FLOW-002, UI-FLOW-003): the pricing chain from `flow.ts` as a clickable diagram. Hovering or
 * focusing a box lights up what feeds it and what it feeds and explains it below; a click opens its chart. Phones get
 * the same chain as a list, one stage after another.
 */
import { Glossed, GlossaryList } from "./Glossary.js";
import { useMemo, useState } from "react";
import { BOX_H, BOX_W, FLOW_STAGES, FLOW_BOXES, connected, flowBox, flowLayout, flowTab, neighbours, type FlowBox, type FlowLink } from "../flow.js";
import { topic } from "../story.js";
import { topicNumber } from "./Story.js";

/** What a click opens, in words ("3 Capex: Investment"). */
export function opensLabel(link: FlowLink, title: (node: string) => string): string {
  if ("dataset" in link) return `${title(link.dataset)} (Explore)`;
  const t = topic(link.topic);
  return `${topicNumber(link.topic)} ${t.name}: ${t.steps[link.step - 1]!.short}`;
}

export function FlowGuide(props: { go: (tab: string) => void; title: (node: string) => string; has: (node: string) => boolean }) {
  const layout = useMemo(() => flowLayout(), []);
  const [hover, setHover] = useState<string | null>(null);
  const lit = useMemo(() => (hover ? connected(hover) : null), [hover]);
  const shown = hover ? flowBox(hover) : null;
  // A box whose numbers this model does not have (its datasets are not loaded) is drawn faint and does not open.
  const live = (b: FlowBox) => b.nodes.some(props.has);
  const open = (b: FlowBox) => live(b) && props.go(flowTab(b.opens));
  const pad = 6;
  return (
    <div className="flow-guide">
      <h2 className="story-question">How prices are set</h2>
      <p className="hint"><Glossed text="Read left to right: what the airport plans becomes an asset base, is shared out to the charges, builds up the revenue the airport needs, and is turned into prices. Click a box to see its chart. A word with a dotted underline is explained when you point at it; every term is listed under Words used here." /></p>
      <div className="panel flow-diagram">
        <svg viewBox={`${-pad} 0 ${layout.width + pad * 2} ${layout.height}`} role="group" aria-label="How prices are set">
          <defs>
            <marker id="flow-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L8,4 L0,8 z" fill="context-stroke" />
            </marker>
          </defs>
          {layout.stages.map((s, i) => (
            <text key={s.id} className="flow-stage" x={s.x + BOX_W / 2} y={18} textAnchor="middle">{`${i + 1} ${s.name}`}</text>
          ))}
          {layout.edges.map((e) => {
            const on = lit && lit.has(e.from) && lit.has(e.to);
            return <path key={`${e.from}-${e.to}`} d={e.path} className={on ? "flow-edge on" : lit ? "flow-edge dim" : "flow-edge"} markerEnd="url(#flow-arrow)" />;
          })}
          {layout.boxes.map((b) => {
            const cls = ["flow-box", b.input ? "input" : "", b.key ? "key" : "", lit ? (lit.has(b.id) ? "on" : "dim") : "", hover === b.id ? "hover" : "", live(b) ? "" : "absent"].filter(Boolean).join(" ");
            return (
              <g key={b.id} className={cls} transform={`translate(${b.x},${b.y})`} role="link" tabIndex={live(b) ? 0 : -1}
                aria-label={`${b.label}: ${b.detail}`}
                onMouseEnter={() => setHover(b.id)} onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(b.id)} onBlur={() => setHover(null)}
                onClick={() => open(b)} onKeyDown={(ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); open(b); } }}>
                <rect width={BOX_W} height={BOX_H} rx={6} />
                <text className="flow-label" x={BOX_W / 2} y={21} textAnchor="middle">{b.label}</text>
                <text className="flow-sub" x={BOX_W / 2} y={37} textAnchor="middle">{b.sub}</text>
              </g>
            );
          })}
        </svg>
        <div className="flow-caption" aria-live="polite">
          {shown ? (
            <>
              <strong>{shown.label}.</strong> {shown.detail}{" "}
              <span className="muted">{live(shown) ? `Click to open ${opensLabel(shown.opens, props.title)}.` : "Not in this model: its data is not loaded."}</span>
            </>
          ) : (
            <span className="muted">Point at a box to see what it does and what feeds it. Tan boxes are typed in; the rest are calculated.</span>
          )}
        </div>
      </div>
      <ol className="flow-list" aria-label="How prices are set, step by step">
        {FLOW_STAGES.map((s) => (
          <li key={s.id}>
            <h3>{s.name}</h3>
            {FLOW_BOXES.filter((b) => b.stage === s.id).map((b) => {
              const n = neighbours(b.id);
              return (
                <button key={b.id} className={["flow-item", b.input ? "input" : "", b.key ? "key" : ""].filter(Boolean).join(" ")} disabled={!live(b)} onClick={() => open(b)}>
                  <span className="flow-item-head"><strong>{b.label}</strong><span aria-hidden>›</span></span>
                  <span className="flow-item-detail">{b.detail}</span>
                  {n.feeds.length > 0 && <span className="muted">Feeds {n.feeds.map((x) => x.label.toLowerCase()).join(", ")}.</span>}
                </button>
              );
            })}
          </li>
        ))}
      </ol>
      <GlossaryList />
    </div>
  );
}
