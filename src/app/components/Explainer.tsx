/**
 * The worked example (UI-EXPLAIN-001 to 003): four linked panels over a worked table, one idea added per step, for
 * the built-in example or the loaded airport. The panels are one drawing marked for the pack, so a kept step becomes
 * a picture slide; the table goes to the workbook.
 */
import { About } from "./About.js";
import { useMemo, useState } from "react";
import type { Table } from "../../contracts/table.js";
import type { VersionPick } from "../../graphing/views.js";
import { EXPLAINER_STEPS, explainerPanels, explainerYears, runExplainer, type ExplainerPanel, type ExplainerYear } from "../explainer.js";
import type { ViewOptions } from "./PricingBridge.js";
import { INK, SERIES } from "../theme.js";
import { usePhone } from "./Chart.js";

type Results = Record<string, Table | undefined>;
/** The app's own series colours (UI-EXPLAIN-004). */
const COLOURS = [SERIES.navy, SERIES.teal, SERIES.ochre, SERIES.slate, SERIES.mauve];
const W = 300;
const H = 190;

function Panel({ panel, x, y, years }: { panel: ExplainerPanel; x: number; y: number; years: string[] }) {
  const n = years.length;
  const left = 34, top = 34, w = W - left - 8, h = H - top - 26;
  const pos = (i: number) => panel.series.map((s) => s.values[i] ?? 0).filter((v) => v > 0).reduce((a, b) => a + b, 0);
  const neg = (i: number) => panel.series.map((s) => s.values[i] ?? 0).filter((v) => v < 0).reduce((a, b) => a + b, 0);
  const all = panel.series.flatMap((s) => s.values);
  // Lines read against their own range (an asset base barely moves next to zero); bars start at zero.
  const line = panel.kind === "line";
  const top0 = Math.max(line ? -Infinity : 0, ...(panel.kind === "stacked" ? years.map((_, i) => pos(i)) : all));
  const bottom0 = Math.min(line ? Infinity : 0, ...(panel.kind === "stacked" ? years.map((_, i) => neg(i)) : all));
  const pad = line ? Math.max((top0 - bottom0) * 0.15, Math.abs(top0) * 0.02, 0.5) : 0;
  const hi = line ? top0 + pad : top0 * 1.1 || 1;
  const lo = line ? bottom0 - pad : bottom0 * 1.1;
  const yOf = (v: number) => top + h - ((v - lo) / (hi - lo)) * h;
  const band = w / Math.max(n, 1);
  const xOf = (i: number) => left + band * (i + 0.5);
  const fmt = (v: number) => (panel.unit === "$" ? `$${v.toFixed(2)}` : v.toFixed(1));
  const first = panel.series[0]?.values[0] ?? 0;
  const last = panel.series[0]?.values[n - 1] ?? 0;
  return (
    <g transform={`translate(${x},${y})`}>
      <text x={4} y={16} fontSize={14} fontWeight={600} fill={INK.offBlack}>{panel.title}</text>
      <text x={W - 6} y={16} fontSize={11} fill={INK.muted} textAnchor="end">{panel.unit}</text>
      <line x1={left} x2={left + w} y1={line ? top + h : yOf(0)} y2={line ? top + h : yOf(0)} stroke={INK.axis} strokeWidth={1} />
      {panel.kind === "line" && panel.series.map((s, k) => (
        <polyline key={s.name} fill="none" stroke={COLOURS[k]} strokeWidth={2.5} strokeDasharray={k ? "5 3" : undefined} points={s.values.map((v, i) => `${xOf(i)},${yOf(v)}`).join(" ")} />
      ))}
      {panel.kind === "bars" && panel.series[0]!.values.map((v, i) => (
        <rect key={i} x={xOf(i) - band * 0.35} width={band * 0.7} y={Math.min(yOf(v), yOf(0))} height={Math.abs(yOf(v) - yOf(0))} fill={COLOURS[0]} />
      ))}
      {panel.kind === "stacked" && years.map((_, i) => {
        let up = 0, down = 0;
        return panel.series.map((s, k) => {
          const v = s.values[i] ?? 0;
          const from = v >= 0 ? up : down;
          if (v >= 0) up += v; else down += v;
          return <rect key={`${i}-${s.name}`} x={xOf(i) - band * 0.35} width={band * 0.7} y={Math.min(yOf(from), yOf(from + v))} height={Math.abs(yOf(from + v) - yOf(from))} fill={COLOURS[k % COLOURS.length]} />;
        });
      })}
      <text x={xOf(0)} y={yOf(panel.kind === "stacked" ? pos(0) : first) - 5} fontSize={11} textAnchor="middle" fill={INK.body}>{fmt(panel.kind === "stacked" ? pos(0) + neg(0) : first)}</text>
      <text x={xOf(n - 1)} y={yOf(panel.kind === "stacked" ? pos(n - 1) : last) - 5} fontSize={11} textAnchor="middle" fill={INK.body}>{fmt(panel.kind === "stacked" ? pos(n - 1) + neg(n - 1) : last)}</text>
      <text x={xOf(0)} y={top + h + 14} fontSize={11} textAnchor="middle" fill={INK.muted}>{years[0]}</text>
      <text x={xOf(n - 1)} y={top + h + 14} fontSize={11} textAnchor="middle" fill={INK.muted}>{years[n - 1]}</text>
      {panel.series.length > 1 && panel.series.map((s, k) => (
        <g key={s.name} transform={`translate(${left + panel.series.slice(0, k).reduce((t, x) => t + 20 + x.name.length * 6.2, 0)},${H + 12})`}>
          <rect width={8} height={8} y={-8} fill={COLOURS[k % COLOURS.length]} />
          <text x={11} fontSize={11} fill={INK.body}>{s.name}</text>
        </g>
      ))}
    </g>
  );
}

/** The four panels as one drawing (UI-EXPLAIN-001), marked for the pack. */
export function ExplainerPanels({ years }: { years: readonly ExplainerYear[] }) {
  const panels = explainerPanels(years);
  const fys = years.map((y) => y.fy);
  // One under the other on a phone, so the words stay a size to read (UI-EXPLAIN-004).
  const cols = usePhone() ? 1 : 2, rows = Math.ceil(panels.length / cols);
  return (
    <svg className="explainer-panels" viewBox={`0 0 ${W * cols + 20 * (cols - 1)} ${(H + 30) * rows - 10}`} data-pack-picture="explainer" role="img" aria-label="Asset values, revenue needed, price per passenger and passengers by year">
      <rect width={W * cols + 20 * (cols - 1)} height={(H + 30) * rows - 10} fill="#ffffff" />
      {panels.map((p, i) => <Panel key={p.title} panel={p} x={(i % cols) * (W + 20)} y={Math.floor(i / cols) * (H + 30)} years={fys} />)}
    </svg>
  );
}

const m = (v: string) => (Number(v) / 1000).toFixed(1);

export function ExplainerView(props: { results: Results; pick: VersionPick; options?: ViewOptions | undefined; onOptions?: ((o: ViewOptions) => void) | undefined; onKeep?: ((o: ViewOptions, title: string) => void) | undefined }) {
  const [own, setOwn] = useState<ViewOptions>({});
  const opts = props.options ?? own;
  const setOpts = (o: ViewOptions) => (props.onOptions ? props.onOptions({ ...opts, ...o }) : setOwn({ ...opts, ...o }));
  const n = Math.min(Math.max(typeof opts.step === "number" ? opts.step : 1, 1), EXPLAINER_STEPS.length);
  const airport = opts.source === "airport";
  const example = useMemo(() => (airport ? null : runExplainer(n)), [airport, n]);
  const years = useMemo(() => (example ? explainerYears(example) : explainerYears(props.results, props.pick.version)), [example, props.results, props.pick.version]);
  const step = EXPLAINER_STEPS[n - 1]!;
  const title = airport ? `How ${props.pick.version}'s price is built` : `Worked example, step ${n}: ${step.name}`;
  return (
    <section className="panel view explainer">
      <div className="controls">
        <label>Show <select value={airport ? "airport" : "example"} onChange={(e) => setOpts({ source: e.target.value })}>
          <option value="example">The worked example</option>
          <option value="airport">This airport ({props.pick.version})</option>
        </select></label>
        {!airport && <>
          <button disabled={n <= 1} onClick={() => setOpts({ step: n - 1 })}>‹ Back</button>
          <select aria-label="Step" value={n} onChange={(e) => setOpts({ step: Number(e.target.value) })}>
            {EXPLAINER_STEPS.map((s, i) => <option key={s.id} value={i + 1}>{i + 1}. {s.name}</option>)}
          </select>
          <button disabled={n >= EXPLAINER_STEPS.length} onClick={() => setOpts({ step: n + 1 })}>Next ›</button>
        </>}
        {props.onKeep && <button className="link" onClick={() => props.onKeep!(opts, title)}>☆ Add to pack</button>}
      </div>
      <h3>{title}</h3>
      <p>{airport ? "The same four panels and table for the loaded airport: its asset base, the revenue it needs, the price per passenger and passengers, from its own results." : step.says}</p>
      {!years.length ? <p className="hint">No prices to show yet.</p> : (
        <>
          <ExplainerPanels years={years} />
          <div className="table-wrap">
            <table className="numbers">
              <caption>{title}, $m unless shown</caption>
              <thead><tr><th>Year</th><th>Opening value</th><th>Return</th><th>Depreciation</th><th>Revaluation</th><th>Opex</th><th>Tax</th><th>Revenue needed</th><th>Passengers (m)</th><th>Price $</th><th>Revenue</th></tr></thead>
              <tbody>
                {years.map((y) => (
                  <tr key={y.fy}>
                    <th scope="row">{y.fy}</th>
                    <td className="num">{m(y.opening)}</td><td className="num">{m(y.ret)}</td><td className="num">{m(y.depreciation)}</td><td className="num">{m(y.revaluation)}</td>
                    <td className="num">{m(y.opex)}</td><td className="num">{m(y.tax)}</td><td className="num"><b>{m(y.needed)}</b></td>
                    <td className="num">{(Number(y.passengers) / 1_000_000).toFixed(2)}</td><td className="num"><b>{y.price ? `$${Number(y.price).toFixed(2)}` : "–"}</b></td><td className="num">{m(y.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!airport && <About>A fictional airport with round numbers: $120m of assets (a runway and a terminal), a million passengers a year, a 7% WACC and one passenger charge. Every number is the model's own, worked out by the same engine as any airport.</About>}
        </>
      )}
    </section>
  );
}
