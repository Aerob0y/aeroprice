/**
 * How it works (UI-FLOW-005 to 008): a drawing of an airport beside the pricing model as spreadsheet rows, sharing one
 * selection. Picking a row, a cell, a part of the airport, or stepping with Back and Next lights the parts of the
 * airport the row covers, outlines the cells its formula uses in matching colours (as Excel does while a formula is
 * edited) and explains it below the drawing, with a link to its chart.
 */
import { useMemo, useState } from "react";
import type { Table } from "../../contracts/table.js";
import { flowTab } from "../flow.js";
import { formulaParts, KIND_NAMES, precedents, rowOpens, rowParts, SECTIONS, sheetData, showValue, type PartId, type SheetRow } from "../modelSheet.js";
import { AirportMap } from "./AirportMap.js";
import { GlossaryList } from "./Glossary.js";
import { opensLabel } from "./FlowGuide.js";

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
    ? `${years[c]}: ${formulaParts(row).map((p) => ("ref" in p ? showValue(unitOf(p.ref), value(p.ref, c)) : p.text)).join("")} = ${showValue(row.unit, value(row.id, c))}`
    : null;
  const parts = rowParts(row, data.basis);
  const opens = rowOpens(row);
  const pick = (id: string, i?: number) => { setSel(id); if (i !== undefined) setCol(i); };
  const scopeNote = data.charge ? `${data.charge}, $m unless shown` : "All charges, average per passenger, $m unless shown";

  return (
    <div className="how">
      <div className="how-head">
        <div>
          <h2 className="story-question">How prices are set</h2>
          <p className="hint">Each row is one line of the pricing model. Pick a row, a number or a part of the airport to see where it sits and what it is built from.</p>
        </div>
        <div className="how-step">
          <button onClick={() => step(-1)} aria-label="Previous row">‹ Back</button>
          <select aria-label="Model row" value={row.id} onChange={(e) => setSel(e.target.value)}>
            {rows.map((r) => <option key={r.id} value={r.id}>{strip(r.label)}</option>)}
          </select>
          <button onClick={() => step(1)} aria-label="Next row">Next ›</button>
        </div>
      </div>
      <div className="how-pick controls">
        <label>Pricing<select value={data.version} onChange={(e) => props.setVersion(e.target.value)}>{data.versions.map((v) => <option key={v}>{v}</option>)}</select></label>
        <label>Charge<select value={data.charge ?? ""} onChange={(e) => setCharge(e.target.value || null)}>
          <option value="">All charges (average per passenger)</option>
          {data.charges.map((x) => <option key={x}>{x}</option>)}
        </select></label>
        {data.periods.length > 1 && <label>Pricing period<select value={data.period} onChange={(e) => setPeriod(e.target.value)}>{data.periods.map((p) => <option key={p}>{p}</option>)}</select></label>}
      </div>
      <div className="how-grid">
        <div className="how-left">
          <section className="panel how-map">
            <h3>The airport{row.pools && <span className="muted"> coloured by pool</span>}</h3>
            <AirportMap lit={parts} pools={!!row.pools} onPick={(p) => setSel(PART_ROW[p])} />
            <p className="muted how-note">
              {row.pools
                ? `Coloured by the kind of pool each part usually sits in: ${Object.values(KIND_NAMES).join(", ")}. The allocation rules decide how much of each pool goes into prices.`
                : parts.length ? "Outlined parts are the ones this row covers. The drawing is the same for every airport." : "This row covers the whole model, not one place."}
            </p>
          </section>
          <section className="panel how-caption" aria-live="polite">
            <h3>{strip(row.label)}</h3>
            <p>{row.detail}</p>
            {pre.length > 0 && <p className="muted">Built from {pre.map((id) => strip(rows.find((r) => r.id === id)?.label ?? id)).join(", ")}.</p>}
            {row.input && <p className="muted">Typed in, from the model's input data.</p>}
            <button className="how-go" onClick={() => props.go(flowTab(opens))}>Open {opensLabel(opens, props.title)} ›</button>
          </section>
        </div>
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
                <tr><th className="rn" /><th>A</th><th>B</th>{years.map((y, i) => <th key={y}>{column(i)}</th>)}<th>{column(totalCol)}</th></tr>
                <tr><th className="rn">1</th><th className="lbl">Line</th><th>Unit</th>{years.map((y) => <th key={y}>{y}</th>)}<th>{data.period}</th></tr>
              </thead>
              <tbody>
                {sections.map((x, i) => {
                  if (typeof x === "string") return <tr key={`s${i}`} className="sec"><th className="rn">{i + 2}</th><td className="lbl" colSpan={years.length + 3}>{x}</td></tr>;
                  const r = x;
                  const cls = [r.input ? "in" : "", r.key ? "key" : "", r.id === row.id ? "sel" : ""].filter(Boolean).join(" ");
                  const unit = r.unit === "money" ? "$m" : r.unit === "rate" ? "%" : r.unit === "price" ? "$" : "count";
                  return (
                    <tr key={r.id} className={cls}>
                      <th className="rn">{i + 2}</th>
                      <td className="lbl" tabIndex={0} onClick={() => pick(r.id)} onKeyDown={(e) => { if (e.key === "Enter") pick(r.id); }}>{r.label}</td>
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
          <p className="muted how-note">Tan rows are typed in; the rest are worked out by the model. The last column is the period's total. Pick a number to see its sum.</p>
        </section>
      </div>
      <GlossaryList />
    </div>
  );
}
