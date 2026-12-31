/**
 * Overview (UI-OVER-001 to 005): the first tab, a quick read of pricing in three charts and no text boxes: passengers,
 * infrastructure commissioned and the price path per passenger by category, for the primary pricings, with a button
 * that adds the secondary scenarios. Each chart opens the page behind it.
 */
import { useContext, useState, type ReactNode } from "react";
import type { Table } from "../../contracts/table.js";
import { distinctValues } from "../../graphing/views.js";
import { OVERVIEW, storyTab, topic } from "../story.js";
import { overviewCharts, periodTotal, shownPricings, type OverviewCharts, type OverviewSeries, type ShownPricing } from "../overview.js";
import { assumedLines } from "../assumed.js";
import type { SettingValue } from "../../contracts/state.js";
import { INK } from "../theme.js";
import { Glossed } from "./Glossary.js";
import "./overview.css";
import { ChartExportContext } from "../chartStyle.js";
import { drawingHeight } from "../../graphing/chartSize.js";
import { BAND_FILL } from "../../graphing/periodBands.js";

const KIND_LABEL: Record<ShownPricing["kind"], string> = { base: "Base case", option: "Option", set: "Set" };
const LOCKED_FILL = "#EDEBE6";
// The periods are shaded as on every other chart (UI-OVER-006).
const BAND_FILLS = [BAND_FILL, "#FFFFFF"];

/** A round step for about four gridlines. */
function niceStep(span: number): number {
  if (!(span > 0)) return 1;
  const raw = span / 4, mag = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 2.5, 5, 10].find((m) => m * mag >= raw) ?? 10) * mag;
}

interface Frame {
  W: number; H: number; L: number; R: number; T: number; B: number;
  x: (i: number) => number; bw: number; y: (v: number) => number;
  ticks: number[];
}

function frame(n: number, values: number[], W: number, H: number, fromZero: boolean): Frame {
  const L = 52, R = W - 16, T = 26, B = H - 26;
  const lo0 = values.length ? Math.min(...values) : 0, hi0 = values.length ? Math.max(...values) : 1;
  const step = niceStep((hi0 - (fromZero ? Math.min(0, lo0) : lo0)) || Math.abs(hi0) || 1);
  const lo = fromZero ? Math.min(0, Math.floor(lo0 / step) * step) : Math.floor(lo0 / step) * step;
  const hi = Math.max(lo + step, Math.ceil(hi0 / step) * step);
  const bw = (R - L) / Math.max(1, n);
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 1e6; v += step) ticks.push(v);
  return { W, H, L, R, T, B, bw, x: (i) => L + bw * (i + 0.5), y: (v) => B - ((v - lo) / (hi - lo)) * (B - T), ticks };
}

/** Period bands, the locked years shaded, gridlines and year labels. */
function Backdrop(props: { f: Frame; charts: OverviewCharts; fmt: (v: number) => string }) {
  const { f, charts } = props;
  const idx = (fy: string) => charts.years.indexOf(fy);
  const span = (a: number, b: number) => ({ x: f.x(a) - f.bw / 2, w: f.bw * (b - a + 1) });
  const locked = charts.locked.map(idx).filter((i) => i >= 0);
  const every = charts.years.length > 8 ? 2 : 1;
  return <>
    {charts.periods.map((p, k) => {
      const a = Math.max(0, idx(p.first)), b = idx(p.last);
      if (b < 0) return null;
      const s = span(a, b);
      return <g key={p.name}><rect x={s.x} y={f.T - 10} width={s.w} height={f.B - f.T + 10} fill={BAND_FILLS[k % 2]} /><text x={s.x + s.w / 2} y={f.T - 14} fontSize={11} fill={INK.muted} textAnchor="middle">{p.name}</text></g>;
    })}
    {locked.length > 0 && <rect className="ov-locked" x={span(Math.min(...locked), Math.max(...locked)).x} y={f.T - 10} width={span(Math.min(...locked), Math.max(...locked)).w} height={f.B - f.T + 10} fill={LOCKED_FILL} />}
    {f.ticks.map((t) => <g key={t}><line x1={f.L} x2={f.R} y1={f.y(t)} y2={f.y(t)} stroke={INK.softRule} /><text x={f.L - 6} y={f.y(t) + 4} fontSize={11} fill={INK.muted} textAnchor="end">{props.fmt(t)}</text></g>)}
    {charts.years.map((fy, i) => (i % every === (charts.years.length - 1) % every ? <text key={fy} x={f.x(i)} y={f.B + 16} fontSize={11} fill={INK.muted} textAnchor="middle">{`FY${fy.slice(-2)}`}</text> : null))}
  </>;
}

function pathOf(values: readonly (number | null)[], f: Frame): string {
  let d = "", pen = false;
  values.forEach((v, i) => {
    if (v === null) { pen = false; return; }
    d += `${pen ? "L" : "M"}${f.x(i).toFixed(1)} ${f.y(v).toFixed(1)} `;
    pen = true;
  });
  return d.trim();
}

const lastOf = (values: readonly (number | null)[]) => {
  for (let i = values.length - 1; i >= 0; i--) if (values[i] !== null) return { i, v: values[i]! };
  return null;
};

function LineChart(props: { charts: OverviewCharts; lines: { s: OverviewSeries; p: ShownPricing }[]; charged?: (number | null)[] | undefined; W: number; H: number; fmt: (v: number) => string; end: (v: number) => string; label: string }) {
  const all = [...props.lines.flatMap((l) => l.s.values), ...(props.charged ?? [])].filter((v): v is number => v !== null);
  const f = frame(props.charts.years.length, all, props.W, props.H, false);
  // An end label per primary line, left out when it would repeat the one before it.
  const ends = props.lines.filter((l) => l.p.primary && l.p.kind !== "set").map((l) => ({ l, at: lastOf(l.s.values) })).filter((e) => e.at)
    .filter((e, k, all) => k === 0 || props.end(e.at!.v) !== props.end(all[k - 1]!.at!.v));
  const year = ends.length ? props.charts.years[Math.max(...ends.map((e) => e.at!.i))] : null;
  return (<>
    <svg viewBox={`0 0 ${f.W} ${f.H}`} className="ov-svg" role="img" aria-label={props.label}>
      <Backdrop f={f} charts={props.charts} fmt={props.fmt} />
      {[...props.lines].reverse().map((l) => <path key={l.s.name} d={pathOf(l.s.values, f)} fill="none" stroke={l.p.color} strokeWidth={l.p.width} strokeDasharray={l.p.dash || undefined} strokeLinejoin="round"><title>{l.s.name}</title></path>)}
      {props.charged && <path className="ov-charged" d={pathOf(props.charged, f)} fill="none" stroke={INK.offBlack} strokeWidth={2.5} strokeLinejoin="round"><title>Charged</title></path>}
    </svg>
    {/* The last year's values go in a key under the chart, never beside the lines (UI-OVER-006). */}
    {year && <div className="next-key ov-key"><span>{`FY${year.slice(-2)}`}</span>{ends.map(({ l, at }) => <span key={l.s.name}><i style={{ color: l.p.color }} /><b>{props.end(at!.v)}</b></span>)}</div>}
  </>);
}

function BarChart(props: { charts: OverviewCharts; bars: { s: OverviewSeries; p: ShownPricing }[]; W: number; H: number }) {
  const { charts, bars } = props;
  const all = bars.flatMap((b) => b.s.values).filter((v): v is number => v !== null).map((v) => v / 1000);
  // Headroom above the tallest bar for each period's totals, one line per pricing.
  const top = all.length ? Math.max(...all) : 0;
  const f = frame(charts.years.length, [0, ...all, top * 1.3], props.W, props.H, true);
  const w = (f.bw * 0.8) / Math.max(1, bars.length);
  const money = (v: number) => `$${Math.round(v).toLocaleString("en-NZ")}m`;
  const shown = bars.filter((b) => b.p.primary).slice(0, 3);
  return (
    <svg viewBox={`0 0 ${f.W} ${f.H}`} className="ov-svg" role="img" aria-label="Infrastructure commissioned a year">
      <Backdrop f={f} charts={charts} fmt={(v) => `$${v.toLocaleString("en-NZ")}`} />
      {bars.flatMap((b, k) => b.s.values.map((v, i) => (v === null || v === 0 ? null : (
        <rect key={`${b.s.name}${i}`} x={f.x(i) - f.bw * 0.4 + k * w} width={Math.max(1, w - 1)} y={Math.min(f.y(v / 1000), f.y(0))} height={Math.abs(f.y(0) - f.y(v / 1000))} fill={b.p.color} opacity={b.p.primary ? 1 : 0.6}><title>{`${b.s.name}, ${charts.years[i]}: ${money(v / 1000)}`}</title></rect>
      ))))}
      {charts.periods.map((p) => {
        const a = Math.max(0, charts.years.indexOf(p.first)), b = charts.years.indexOf(p.last);
        if (b < 0) return null;
        const cx = (f.x(a) + f.x(b)) / 2;
        return <text key={p.name} className="ov-total" x={cx} y={f.T + 4} fontSize={11} textAnchor="middle">
          {shown.map((s, k) => <tspan key={s.s.name} x={cx} dy={k ? 13 : 0} fill={s.p.color} fontWeight={600}>{money(periodTotal(charts, s.s, p) / 1000)}</tspan>)}
        </text>;
      })}
    </svg>
  );
}

function Card(props: { title: string; sub: string; opens: string; go: (tab: string) => void; children: ReactNode; wide?: boolean; aside?: ReactNode }) {
  return (
    <section className={`panel ov-card${props.wide ? " wide" : ""}`}>
      <div className="ov-card-head">
        <div><h2>{props.title}</h2><div className="ov-card-sub">{props.sub}</div></div>
        <span className="spacer" />
        {props.aside}
        <button className="link" onClick={() => props.go(props.opens)}>Open the charts →</button>
      </div>
      {props.children}
    </section>
  );
}

const STEP_BY_CATEGORY = Math.max(1, topic("prices").steps.findIndex((s) => s.short === "By category") + 1);

export function OverviewPage(props: { results: Record<string, Table | undefined>; go: (tab: string) => void; model?: { datasets: Readonly<Record<string, Table>>; settings: Readonly<Record<string, SettingValue>> }; version?: string }) {
  const [scenarios, setScenarios] = useState(false);
  // On a phone the charts are drawn narrower, so their labels stay readable when scaled to the screen.
  const narrow = typeof window !== "undefined" && window.innerWidth < 640;
  const wide = narrow ? 380 : 620;
  // Desk charts keep the screen ratio (GRA-SIZE-004); on a phone the drawings stay taller to be read.
  const { style, names } = useContext(ChartExportContext);
  const tall = (w: number, phoneHeight: number) => (narrow ? phoneHeight : drawingHeight(w, style.screen));
  const priced = props.results.prices ? distinctValues(props.results.prices, "Version") : [];
  const all = shownPricings(props.model?.datasets.versions, priced);
  const shown = all.filter((p) => p.primary || scenarios);
  const secondary = all.filter((p) => !p.primary).length;
  const charts = overviewCharts(props.results, shown.map((p) => p.name));
  const assumed = props.model && props.version ? assumedLines(props.model.datasets, props.model.settings, props.results, props.version) : [];
  const of = (list: OverviewSeries[]) => shown.map((p) => ({ p, s: list.find((s) => s.name === p.name) })).filter((x): x is { p: ShownPricing; s: OverviewSeries } => !!x.s);
  return (
    <div className="overview-page">
      <div className="ov-head">
        <div className="ov-legend">
          {all.filter((p) => p.primary).map((p) => (
            <span key={p.name} className="ov-chip" title={p.name}>
              <svg width="22" height="8" aria-hidden="true"><line x1="1" y1="4" x2="21" y2="4" stroke={p.color} strokeWidth={p.width} strokeDasharray={p.dash || undefined} /></svg>
              <b>{names?.of(p.name) ?? p.name}</b><span className="ov-kind">{KIND_LABEL[p.kind]}</span>
            </span>
          ))}
          {scenarios && <span className="ov-chip"><svg width="22" height="8" aria-hidden="true"><line x1="1" y1="4" x2="21" y2="4" stroke={INK.muted} strokeWidth={1.25} strokeDasharray="3 3" /></svg><span className="ov-kind">Secondary scenarios</span></span>}
          {secondary > 0 && <button className={scenarios ? "ov-toggle on" : "ov-toggle"} aria-pressed={scenarios} onClick={() => setScenarios(!scenarios)}>{scenarios ? `Hide ${secondary} secondary ${secondary === 1 ? "scenario" : "scenarios"}` : `Show ${secondary} secondary ${secondary === 1 ? "scenario" : "scenarios"}`}</button>}
        </div>
      </div>
      {!charts ? <p className="hint">No pricing has prices yet.</p> : <>
        <div className="ov-grid">
          <Card title="Passengers" sub="Millions a year" opens={storyTab("traffic", 1)} go={props.go}>
            {charts.passengers.length ? <LineChart charts={charts} lines={of(charts.passengers).map((l) => ({ ...l, s: { ...l.s, values: l.s.values.map((v) => (v === null ? null : v / 1e6)) } }))} W={wide} H={tall(wide, 260)} fmt={(v) => `${+v.toFixed(2)}`} end={(v) => `${v.toFixed(1)}m`} label="Passengers a year by pricing" /> : <p className="hint">The traffic has no Passengers.</p>}
          </Card>
          <Card title="Infrastructure commissioned" sub="$m a year" opens={storyTab("capex", 1)} go={props.go}>
            <BarChart charts={charts} bars={of(charts.commissioned)} W={wide} H={tall(wide, 260)} />
          </Card>
        </div>
        <Card wide title="Price path per passenger" sub="$ per passenger, by year" opens={storyTab("prices", STEP_BY_CATEGORY)} go={props.go}
          aside={charts.locked.length > 0 ? <span className="ov-lock" title="Grey years are locked at the prices charged"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={INK.muted} strokeWidth="2" role="img" aria-label="Grey years are locked at the prices charged"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg></span> : null}>
          {charts.prices.length ? (
            <div className="ov-panels">
              {charts.prices.map((panel) => (
                <div key={panel.category} className="ov-panel">
                  <h3>{panel.category.replace(/ charge$/, "")}</h3>
                  <LineChart charts={charts} lines={of(panel.series)} charged={charts.locked.length ? panel.charged : undefined} W={narrow ? wide : charts.prices.length > 2 ? 420 : 620} H={tall(charts.prices.length > 2 ? 420 : 620, 260)} fmt={(v) => `$${+v.toFixed(2)}`} end={(v) => `$${v.toFixed(2)}`} label={`${panel.category} price by year`} />
                </div>
              ))}
            </div>
          ) : <p className="hint">Needs a charge on a passenger basis.</p>}
        </Card>
      </>}
      {assumed.length > 0 && (
        <details className="ov-assumed">
          <summary>Assumed or missing ({assumed.length})</summary>
          <ul>{assumed.map((a, i) => <li key={i}>{a.text} <button className="link" onClick={() => props.go(a.opens)}>Change →</button></li>)}</ul>
        </details>
      )}
      <nav className="ov-links" aria-label="Charts behind these">
        <span className="ov-kind">Charts behind these:</span>
        {OVERVIEW.map((o) => <button key={o.question} className="link" onClick={() => props.go(storyTab(o.topic, o.step))}><Glossed text={o.question} /></button>)}
        <button className="link" onClick={() => props.go("flow")}>How are prices set?</button>
      </nav>
    </div>
  );
}
