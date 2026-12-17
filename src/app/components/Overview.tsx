/**
 * Overview (UI-OVER-001 to 004): the first tab, one screen of headline figures for the chosen pricing. A card per
 * pricing period (length, average price per passenger and its step, WACC, passengers, revenue required, assets
 * commissioned), every charge's price by period, and points to note, each figure linking to the chart behind it.
 */
import type { ReactNode } from "react";
import type { Table } from "../../contracts/table.js";
import { OVERVIEW, storyTab } from "../story.js";
import { overviewData, type OverviewPeriod } from "../overview.js";
import { assumedLines, isAssumedWarning } from "../assumed.js";
import type { SettingValue } from "../../contracts/state.js";
import { Glossed } from "./Glossary.js";
import "./overview.css";

const money = (v: number | null, dp = 2) => (v === null ? "–" : `$${v.toLocaleString("en-NZ", { minimumFractionDigits: dp, maximumFractionDigits: dp })}`);
const millions = (thousands: number | null) => (thousands === null ? "–" : `$${(thousands / 1000).toLocaleString("en-NZ", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}m`);
const pct = (v: number | null, dp = 1) => (v === null ? null : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v * 100).toFixed(dp)}%`);
const rate = (v: number) => `${(v * 100).toFixed(2)}%`;
const count = (v: number | null) => (v === null ? "–" : v >= 1e6 ? `${(v / 1e6).toFixed(2)}m` : Math.round(v).toLocaleString("en-NZ"));
const tone = (v: number | null) => (v === null ? "" : v > 0 ? "up" : v < 0 ? "down" : "");

/** A headline figure that opens the chart behind it. */
function Figure(props: { label: string; value: string; sub?: ReactNode; opens: string; go: (tab: string) => void }) {
  return (
    <button className="ov-figure" onClick={() => props.go(props.opens)} title={`Open the chart behind ${props.label.toLowerCase()}`}>
      <span className="ov-label"><Glossed text={props.label} /></span>
      <span className="ov-value">{props.value}</span>
      {props.sub && <span className="ov-sub">{props.sub}</span>}
    </button>
  );
}

function PeriodCard(props: { p: OverviewPeriod; baseline: string | null; go: (tab: string) => void }) {
  const { p, go } = props;
  const avgSub = <>
    {p.averageLast !== null && p.averageLast !== p.averageFirst && <>{money(p.averageLast)} by {p.last}</>}
    {p.averageStep !== null && <span className={tone(p.averageStep)}> · {pct(p.averageStep)} at start</span>}
    {props.baseline && p.baselineFirst !== null && p.averageFirst !== null && <span className="ov-base"> · {pct(p.averageFirst / p.baselineFirst - 1)} on {props.baseline}</span>}
  </>;
  const wacc = p.wacc ? (p.wacc.low === p.wacc.high ? rate(p.wacc.low) : `${rate(p.wacc.low)} to ${rate(p.wacc.high)}`) : "–";
  return (
    <section className="ov-period">
      <header className="ov-period-head">
        <h2>{p.name}</h2>
        <span className="ov-span">{p.first} to {p.last}</span>
        <span className={p.years === 5 ? "ov-years" : "ov-years odd"}>{p.years} {p.years === 1 ? "year" : "years"}</span>
        <button className="ov-wacc" onClick={() => go(storyTab("wacc", 1))} title="Open the WACC charts"><Glossed text="WACC" /> <b>{wacc}</b></button>
      </header>
      <div className="ov-figures">
        <Figure label={`Average price per passenger (all passengers), ${p.first}`} value={money(p.averageFirst)} sub={avgSub} opens={storyTab("prices", 2)} go={go} />
        <Figure label="Passengers a year" value={count(p.passengers)} sub={p.passengerChange !== null ? <span className={tone(p.passengerChange)}>{pct(p.passengerChange)} on the period before</span> : "average over the period"} opens={storyTab("traffic", 1)} go={go} />
        <Figure label="Revenue required" value={millions(p.required)} sub={p.revenue !== null ? `${millions(p.revenue)} from charges` : undefined} opens={storyTab("revenue", 1)} go={go} />
      </div>
      <button className="ov-commissioned" onClick={() => go(storyTab("capex", 1))} title="Open the capex charts">
        <span className="ov-label">Assets commissioned (added to the asset base)</span>
        <span className="ov-value small">{millions(p.commissioned)}<span className="ov-sub"> · {p.projectCount} {p.projectCount === 1 ? "project" : "projects"}</span></span>
        {p.projects.length > 0 && <ol>{p.projects.map((x) => <li key={x.name}><span className="ov-project">{x.name}</span><span>{millions(x.amount)}</span></li>)}</ol>}
      </button>
    </section>
  );
}

export function OverviewPage(props: { results: Record<string, Table | undefined>; pick: { version: string; baseline: string | null }; warnings: readonly string[]; yearEndMonth?: number; bar: ReactNode; go: (tab: string) => void; model?: { datasets: Readonly<Record<string, Table>>; settings: Readonly<Record<string, SettingValue>> } }) {
  const data = overviewData(props.results, props.pick.version, props.pick.baseline, props.warnings.filter((w) => !isAssumedWarning(w)), props.yearEndMonth ?? 6);
  const assumed = props.model ? assumedLines(props.model.datasets, props.model.settings, props.results, props.pick.version) : [];
  return (
    <div className="overview-page">
      <section className="panel ov-bar">{props.bar}</section>
      {!data ? <p className="hint">{props.pick.version} has no prices yet.</p> : <>
        <div className="ov-periods">
          {data.periods.map((p) => <PeriodCard key={p.name} p={p} baseline={props.pick.baseline} go={props.go} />)}
        </div>
        <div className="ov-lower">
          <section className="panel ov-prices">
            <div className="row"><h2>Prices by charge</h2><span className="spacer" /><button className="link" onClick={() => props.go(storyTab("prices", 1))}>Each charge by year →</button></div>
            <div className="table-scroll">
              <table className="ov-table">
                <thead>
                  <tr><th rowSpan={2}>Charge</th><th rowSpan={2}>Per</th>{data.periods.map((p) => <th key={p.name} colSpan={3} className="ov-group">{p.name}</th>)}</tr>
                  <tr>{data.periods.map((p) => [<th key={`${p.name}f`}>{p.first}</th>, <th key={`${p.name}s`}>Step</th>, <th key={`${p.name}l`}>{p.last}</th>])}</tr>
                </thead>
                <tbody>
                  {data.charges.map((c) => (
                    <tr key={c.charge}>
                      <td>{c.charge}</td>
                      <td className="ov-basis">{c.basis === "MCTOW" ? "tonne" : c.basis === "Passengers" ? "passenger" : c.basis === "Movements" ? "movement" : c.basis.toLowerCase()}</td>
                      {data.periods.map((p) => {
                        const x = c.periods[p.name];
                        return [
                          <td key={`${p.name}f`} className="ov-group">{x ? money(x.first) : ""}</td>,
                          <td key={`${p.name}s`} className={x ? `ov-step ${tone(x.step)}` : ""}>{x ? pct(x.step) ?? "" : ""}</td>,
                          <td key={`${p.name}l`}>{x ? money(x.last) : ""}</td>,
                        ];
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="hint">Step: the change from the year before the period to its first year.</p>
          </section>
          <section className="panel ov-notes">
            {assumed.length > 0 && <>
              <h2>Assumed or missing</h2>
              <ul className="ov-assumed">
                {assumed.map((a, i) => (
                  <li key={i} className="ov-note info">
                    <span className="ov-dot" aria-hidden="true" />
                    <span>{a.text} <button className="link" onClick={() => props.go(a.opens)}>Change →</button></span>
                  </li>
                ))}
              </ul>
            </>}
            <h2>Points to note</h2>
            <ul>
              {data.notes.map((n, i) => (
                <li key={i} className={`ov-note ${n.level}`}>
                  <span className="ov-dot" aria-hidden="true" />
                  <span>{n.text}{n.opens && <> <button className="link" onClick={() => props.go(n.opens!)}>See →</button></>}</span>
                </li>
              ))}
            </ul>
            <h2 className="ov-more">Charts behind these</h2>
            <div className="ov-links">
              {OVERVIEW.map((o) => <button key={o.question} className="link" onClick={() => props.go(storyTab(o.topic, o.step))}><Glossed text={o.question} /></button>)}
              <button className="link" onClick={() => props.go("flow")}>How are prices set?</button>
            </div>
          </section>
        </div>
      </>}
    </div>
  );
}
