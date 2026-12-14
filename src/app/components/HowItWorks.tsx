/**
 * How it works (UI-FLOW-005 to 008): a drawing of an airport beside the pricing model as spreadsheet rows, sharing one
 * selection. Picking a row, a cell, a part of the airport, or stepping with Back and Next lights the parts of the
 * airport the row covers, outlines the cells its formula uses in matching colours (as Excel does while a formula is
 * edited) and explains it below the drawing, with a link to its chart.
 */
import { useEffect, useMemo, useState } from "react";
import { Decimal } from "../../calc/decimal.js";
import type { Table } from "../../contracts/table.js";
import { BOX_H, BOX_W, connected, flowLayout, flowTab, opensLabel } from "../flow.js";
import { formulaParts, KIND_NAMES, precedents, rowOpens, rowParts, SECTIONS, sheetData, showValue, type PartId, type SheetData, type SheetRow, unitLabel, workedSum } from "../modelSheet.js";
import { AirportMap } from "./AirportMap.js";
import { Glossed, GlossaryList } from "./Glossary.js";

/** The row a click on a part of the airport picks. */
const PART_ROW: Record<PartId, string> = {
  runway: "ret", taxiway: "additions", apron: "ret", aircraft: "volume", helipad: "ret", tower: "opex", domestic: "volume",
  shops: "opexShare", international: "volume", leases: "other", newTerminal: "additions", office: "tax", carpark: "assetShare", passengers: "volume",
};

const strip = (label: string) => label.replace(/^[+−=] /, "");
const column = (i: number) => String.fromCharCode(67 + i);

export function HowItWorks(props: {
  results: Record<string, Table | undefined>;
  version: string;
  setVersion: (v: string) => void;
  go: (tab: string) => void;
  title: (node: string) => string;
}) {
  const [charge, setCharge] = useState<string | null>(null);
  const [period, setPeriod] = useState<string | null>(null);
  const [sel, setSel] = useState("ret");
  const [col, setCol] = useState(1);
  // The mini graph under the airport: the small chain at the top level, or the picked row's numbers (UI-FLOW-008).
  const [view, setView] = useState<"chain" | "row">("chain");
  const narrow = useNarrow();
  const data = useMemo(() => sheetData(props.results, props.version, charge, period), [props.results, props.version, charge, period]);
  if (!data) return <div className="how"><h2 className="story-question">How prices are set</h2><p className="hint">This model has no prices yet: load its data to see how they are set.</p></div>;

  const rows = data.rows;
  const row = rows.find((r) => r.id === sel) ?? rows.find((r) => r.id === "ret")!;
  const years = data.years;
  const c = row.id === "check" ? years.length : Math.min(col, years.length);
  const totalCol = years.length;
  const pre = precedents(row);
  const colour = (id: string) => pre.indexOf(id) + 1;
  // Row numbers as a spreadsheet would give them: 1 is the heading row, sections take a row each.
  const numbers = new Map<string, number>();
  const sections: (SheetRow | string)[] = [];
  rows.forEach((r, i) => { if (i === 0 || rows[i - 1]!.section !== r.section) sections.push(SECTIONS[r.section]); sections.push(r); });
  sections.forEach((x, i) => { if (typeof x !== "string") numbers.set(x.id, i + 2); });
  const step = (k: number) => {
    const i = rows.findIndex((r) => r.id === row.id);
    setSel(rows[(i + k + rows.length) % rows.length]!.id);
    setView("row");
  };
  const value = (id: string, i: number) => (i < totalCol ? (data.values[id]?.[i] ?? null) : (data.totals[id] ?? null));
  const unitOf = (id: string) => rows.find((r) => r.id === id)?.unit ?? "money";
  // The cell a precedent outline goes on: the same year, last year's closing value for the opening one, or the total.
  const preCell = (id: string, i: number): number | null => {
    if (row.id === "open" && id === "close") return i > 0 && i < totalCol ? i - 1 : null;
    if (i === totalCol) return data.totals[id] !== null && data.totals[id] !== undefined ? totalCol : null;
    return i;
  };
  // With a year chosen, a formula of plain arithmetic is shown again with that year's numbers.
  const worked = row.calc && c < totalCol && data.values[row.id]?.[c]
    ? `${years[c]}: ${workedSum(row, (id) => showValue(unitOf(id), value(id, c)))} = ${showValue(row.unit, value(row.id, c))}`
    : null;
  const parts = rowParts(row, data.basis, data.charge);
  const opens = rowOpens(row);
  const pick = (id: string, i?: number) => { setSel(id); setView("row"); if (i !== undefined) setCol(i); };
  // A box of the small chain picks the first row it explains, keeping the chain in view.
  const pickBox = (box: string) => { const r = rows.find((x) => x.box === box); if (r) setSel(r.id); };
  const scopeNote = data.charge ? `${data.charge}, $m unless shown` : "All charges, average per passenger, $m unless shown";

  return (
    <div className="how">
      {/* Grid areas (UI-FLOW-007): steps, pickers, explanation and airport in a fixed-width left column; the model from the
          top beside them, as wide as its numbers; the mini graph under the airport, or in a third column on wide screens. */}
      <div className="how-grid">
          <div className="how-step">
            <button onClick={() => step(-1)} aria-label="Previous row">‹ Back</button>
            <select aria-label="Model row" value={row.id} onChange={(e) => { setSel(e.target.value); setView("row"); }}>
              {rows.map((r) => <option key={r.id} value={r.id}>{strip(r.label)}</option>)}
            </select>
            <button onClick={() => step(1)} aria-label="Next row">Next ›</button>
          </div>
          <div className="how-pick controls">
            <label>Pricing<select value={data.version} onChange={(e) => props.setVersion(e.target.value)}>{data.versions.map((v) => <option key={v}>{v}</option>)}</select></label>
            <label>Charge<select value={data.charge ?? ""} onChange={(e) => setCharge(e.target.value || null)}>
              <option value="">All charges (average per passenger)</option>
              {data.charges.map((x) => <option key={x}>{x}</option>)}
            </select></label>
            {data.periods.length > 1 && <label>Pricing period<select value={data.period} onChange={(e) => setPeriod(e.target.value)}>{data.periods.map((p) => <option key={p}>{p}</option>)}</select></label>}
          </div>
          <section className="panel how-caption" aria-live="polite">
            <h3><Glossed text={strip(row.label)} /></h3>
            <p><Glossed text={row.detail} /></p>
            {pre.length > 0 && <p className="muted">Built from {pre.map((id) => strip(rows.find((r) => r.id === id)?.label ?? id)).join(", ")}.</p>}
            {row.input && <p className="muted">Typed in, from the model's input data.</p>}
            <button className="how-go" onClick={() => props.go(flowTab(opens))}>Open {opensLabel(opens, props.title)} ›</button>
          </section>
          <section className="panel how-map">
            <h3>The airport{row.pools && <span className="muted"> coloured by pool</span>}</h3>
            <AirportMap lit={parts} pools={!!row.pools} onPick={(p) => { setSel(PART_ROW[p]); setView("row"); }} />
            <p className="muted how-note">
              {row.pools
                ? `Coloured by the kind of pool each part usually sits in: ${Object.values(KIND_NAMES).join(", ")}. The allocation rules decide how much of each pool goes into prices.`
                : parts.length ? "Outlined parts are the ones this row covers. The drawing is the same for every airport." : "This row covers the whole model, not one place."}
            </p>
          </section>
          <MiniGraph view={view} setView={setView} row={row} data={data} colour={colour} onBox={pickBox} narrow={narrow} />
        <section className="panel how-sheet">
          <h3>The model <span className="muted">{scopeNote}</span></h3>
          <div className="how-fx">
            <i>fx</i>
            <span className="how-ref">{c < totalCol ? column(c) : column(totalCol)}{numbers.get(row.id)}</span>
            <span className="how-formula">
              {row.input ? "" : "= "}
              {formulaParts(row).map((p, i) => ("ref" in p
                ? <b key={i} className={`pre-${colour(p.ref)}`}>{strip(rows.find((r) => r.id === p.ref)?.label ?? p.ref)}</b>
                : <span key={i}>{p.text}</span>))}
              {worked && <span className="muted"> → {worked}</span>}
            </span>
          </div>
          <div className="how-scroll">
            <table className="how-table">
              <thead>
                <tr><th className="rn" /><th>A</th><th className="u">B</th>{years.map((y, i) => <th key={y}>{column(i)}</th>)}<th>{column(totalCol)}</th></tr>
                <tr><th className="rn">1</th><th className="lbl">Line</th><th className="u">Unit</th>{years.map((y) => <th key={y}>{y}</th>)}<th>{data.period} total</th></tr>
              </thead>
              <tbody>
                {sections.map((x, i) => {
                  if (typeof x === "string") return <tr key={`s${i}`} className="sec"><th className="rn">{i + 2}</th><td className="lbl" colSpan={years.length + 3} title="Show the whole chain" onClick={() => setView("chain")}>{x}</td></tr>;
                  const r = x;
                  const cls = [r.input ? "in" : "", r.key ? "key" : "", r.id === row.id ? "sel" : ""].filter(Boolean).join(" ");
                  const unit = unitLabel(r, data.basis);
                  return (
                    <tr key={r.id} className={cls}>
                      <th className="rn">{i + 2}</th>
                      <td className="lbl" tabIndex={0} onClick={() => pick(r.id)} onKeyDown={(e) => { if (e.key === "Enter") pick(r.id); }}><Glossed text={r.label} /></td>
                      <td className="u">{unit}</td>
                      {[...years.map((_, j) => j), totalCol].map((j) => {
                        const n = colour(r.id);
                        const at = n ? preCell(r.id, c) : null;
                        const k = [
                          "n", j === totalCol ? "tot" : "",
                          r.id === row.id && j === c ? "cur" : "",
                          n && at === j ? `pre pre-${n}` : "",
                          r.id === "check" && j === totalCol && value(r.id, j) !== null && value(r.id, j)!.abs().lt("0.001") ? "ok" : "",
                        ].filter(Boolean).join(" ");
                        const v = value(r.id, j);
                        return <td key={j} className={k} onClick={() => pick(r.id, j)}>{r.id === "check" && j === totalCol && v !== null && v.abs().lt("0.001") ? "0.0 ✓" : showValue(r.unit, v)}</td>;
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="muted how-note">Tan rows are typed in; the rest are worked out by the model. The last column is the period's total; for the asset base, its value at the start and end of the period. Pick a number to see its sum.</p>
        </section>
      </div>
      {/* Folded on phones, where the list runs a screen long. */}
      <details className="how-gloss" open={!narrow}>
        <summary>Words used here</summary>
        <GlossaryList />
      </details>
    </div>
  );
}

/** The parts of the revenue required that its mini graph stacks, as the formula bar names them. */
const STACKED: Record<string, string[]> = { req: ["opex", "bbDepreciation", "bbRevaluation", "ret", "tax", "other"] };

/**
 * One small graph under the airport (UI-FLOW-008): the pricing chain from `flow.ts`, small and without its second
 * lines, lit for the picked row; or the picked row by year, the revenue required stacked from its blocks in the
 * formula bar's colours.
 */
export function MiniGraph(props: { view: "chain" | "row"; setView: (v: "chain" | "row") => void; row: SheetRow; data: SheetData; colour: (id: string) => number; onBox: (box: string) => void; narrow?: boolean }) {
  const { row, data } = props;
  const hasNumbers = (data.values[row.id] ?? []).some((v) => v !== null);
  // On a phone the small chain is too small to read, so the row's numbers show instead, and nothing for the check.
  if (props.narrow) return hasNumbers ? <section className="panel how-mini"><h3>{strip(row.label)} by year</h3><MiniBars row={row} data={data} colour={props.colour} /></section> : null;
  const view = props.view === "row" && hasNumbers ? "row" : "chain";
  return (
    <section className="panel how-mini">
      <div className="how-mini-head" role="group" aria-label="Mini graph">
        <button className={view === "chain" ? "on" : ""} aria-pressed={view === "chain"} onClick={() => props.setView("chain")}>The chain</button>
        <button className={view === "row" ? "on" : ""} aria-pressed={view === "row"} disabled={!hasNumbers} onClick={() => props.setView("row")}>{strip(row.label)}</button>
      </div>
      {view === "chain" ? <MiniChain box={row.box} onBox={props.onBox} /> : <MiniBars row={row} data={data} colour={props.colour} />}
    </section>
  );
}

function MiniChain(props: { box: string; onBox: (box: string) => void }) {
  const layout = useMemo(() => flowLayout(), []);
  const lit = connected(props.box);
  return (
    <svg className="mini-chain" viewBox={`-4 30 ${layout.width + 8} ${layout.height - 30}`} role="group" aria-label="The chain, in small">
      {layout.edges.map((e) => <path key={`${e.from}-${e.to}`} d={e.path} className={lit.has(e.from) && lit.has(e.to) ? "edge on" : "edge"} />)}
      {layout.boxes.map((b) => (
        <g key={b.id} className={["box", b.input ? "input" : "", lit.has(b.id) ? "on" : "", b.id === props.box ? "here" : ""].filter(Boolean).join(" ")}
          transform={`translate(${b.x},${b.y})`} onClick={() => props.onBox(b.id)}>
          <rect width={BOX_W} height={BOX_H} rx={6} />
          <text x={BOX_W / 2} y={BOX_H / 2 + 7} textAnchor="middle">
            {twoLines(b.label).map((l, i, all) => <tspan key={i} x={BOX_W / 2} dy={i === 0 ? (all.length - 1) * -11 : 22}>{l}</tspan>)}
          </text>
        </g>
      ))}
    </svg>
  );
}

function MiniBars(props: { row: SheetRow; data: SheetData; colour: (id: string) => number }) {
  const { row, data } = props;
  const W = 600, H = 190, top = 22, base = 26, left = 8;
  const parts = STACKED[row.id] ?? [row.id];
  const val = (id: string, i: number) => (data.values[id]?.[i] ?? new Decimal(0)).toNumber();
  const ups = data.years.map((_, i) => parts.reduce((t, id) => t + Math.max(val(id, i), 0), 0));
  const downs = data.years.map((_, i) => parts.reduce((t, id) => t - Math.min(val(id, i), 0), 0));
  const scale = (H - top - base) / (Math.max(...ups) + Math.max(...downs) || 1);
  const zero = top + Math.max(...ups) * scale;
  const slot = (W - left * 2) / data.years.length;
  const bw = slot * 0.6;
  return (
    <svg className="mini-bars" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${strip(row.label)} by year`}>
      {data.years.map((fy, i) => {
        const x = left + i * slot + (slot - bw) / 2;
        let up = zero, down = zero;
        return (
          <g key={fy}>
            {parts.map((id) => {
              const v = val(id, i);
              const h = Math.abs(v) * scale;
              const y = v >= 0 ? (up -= h) : down;
              if (v < 0) down += h;
              const n = parts.length > 1 ? props.colour(id) : 0;
              return <rect key={id} x={x} y={y} width={bw} height={h} className={n ? `bar pre-${n}` : "bar"} />;
            })}
            <text x={x + bw / 2} y={zero - ups[i]! * scale - 6} textAnchor="middle" className="val">{showValue(row.unit, data.values[row.id]?.[i] ?? null)}</text>
            <text x={x + bw / 2} y={H - 6} textAnchor="middle" className="yr">{fy}</text>
          </g>
        );
      })}
      <line x1={left} x2={W - left} y1={zero} y2={zero} className="axis" />
    </svg>
  );
}

/** A box label on one line, or two when it is long, split at the space nearest the middle. */
function twoLines(label: string): string[] {
  if (label.length <= 11) return [label];
  const mid = label.length / 2;
  const at = [...label].map((ch, i) => (ch === " " ? i : -1)).filter((i) => i > 0).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))[0];
  return at === undefined ? [label] : [label.slice(0, at), label.slice(at + 1)];
}

/** Whether the screen is phone-sized (600px or less), following changes. */
function useNarrow(): boolean {
  const query = "(max-width: 600px)";
  const get = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(query).matches;
  const [narrow, setNarrow] = useState(get);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const m = window.matchMedia(query);
    const on = () => setNarrow(m.matches);
    m.addEventListener?.("change", on);
    return () => m.removeEventListener?.("change", on);
  }, []);
  return narrow;
}
