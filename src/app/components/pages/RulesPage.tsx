/**
 * Rules (UI-PG-RULE-001 to 009): the choices that shape the price, each a plain question. The price path and the return go to
 * the trial; the wash-ups are read only. The rules are in `pages/rules.ts`; the frame draws the answer beside the page.
 */
import { useMemo, useSyncExternalStore } from "react";
import { dollars, dollarTick, EFFECT, signed } from "../../pages/figure.js";
import { LEVEL_NAMES, LEVELS, ownPath, PATH_NAMES, pathChoices, pathNow, pricesOver, returnTiles, settledWords, washupPrices, washupsOf, withPath, type Measure, type SettledPeriod, type SettledRule } from "../../pages/rules.js";
import { isEmpty, trialChips } from "../../pages/trial.js";
import type { Workspace } from "../../pages/workspace.js";
import { Card, DataTable, FigureCard, PeriodTiles, Segmented, Stepper, type Column } from "./parts.js";
import { TRIAL } from "./useTrial.js";
import "./rules.css";

const money = dollars(2);

/** UI-PG-RULE-001, 002: how the price moves over time, and the price each year that comes of it. */
function PathCard({ ws }: { ws: Workspace }) {
  const { shown, against, trial, results } = ws, parameters = results["input:parameters"], average = results.average_price, tried = ws.tried.results?.average_price;
  const own = useMemo(() => ownPath(parameters, shown), [parameters, shown]), now = pathNow(trial, own), years = useMemo(() => ws.periods.flatMap((p) => p.years), [ws.periods]);
  const only = trial.path && trialChips(trial).length === 1, name = ws.nameOf(shown), versus = against ? ws.nameOf(against) : null;
  const series = useMemo(() => [
    { name, kind: "line" as const, role: "shown" as const, color: EFFECT, values: pricesOver(average, shown, years) },
    ...(against && versus ? [{ name: versus, role: "against" as const, values: pricesOver(average, against, years) }] : []),
    ...(tried ? [{ name: only ? PATH_NAMES[trial.path!.kind] : "Your changes", role: "trial" as const, stale: ws.tried.busy, values: pricesOver(tried, TRIAL, years) }] : []),
  ], [average, shown, against, name, versus, years, tried, only, trial.path, ws.tried.busy]);
  return (
    <Card tone="cause" title="How should the price move over time?" sub="Price path">
      <div className="pg-rules-answers" role="group" aria-label="Price path">
        {pathChoices(own, name).map((c) => <button key={c.id} aria-pressed={c.id === now.id} disabled={!!ws.keeping} onClick={() => ws.setTrial(withPath(trial, own, c.id))}>{c.name}{c.now && <small> (as now)</small>}</button>)}
      </div>
      {now.steady && <div className="pg-rules-level"><span aria-hidden="true">Keep level</span><Segmented label="Keep level" value={now.steady} onChange={(s) => ws.setTrial(withPath(trial, own, now.id, s))} options={LEVELS.map((id) => ({ id, name: LEVEL_NAMES[id] }))} /></div>}
      <div className="pg-rules-figure">
        {average && years.length ? <FigureCard flat title="The price each year" unit="$ per passenger" sub={versus ? `${name} against ${versus}` : name} x={years} bands={ws.periods} breaks fmt={money} axis={dollarTick} series={series} /> : <p className="pg-rules-line">{`${shown || "This model"} has no prices yet.`}</p>}
      </div>
    </Card>
  );
}

/** UI-PG-RULE-003: the return in each pricing period, and a stepper in quarter points. */
function ReturnCard({ ws }: { ws: Workspace }) {
  const { trial } = ws, tiles = returnTiles(ws.results["input:parameters"], ws.shown, ws.periods, trial.wacc);
  return (
    <Card tone="cause" title="What return may the airport earn on what it has invested?" sub="Return on investment (WACC)">
      {tiles.length === 0 ? <p className="pg-rules-line">{`${ws.shown || "This model"} has no return set.`}</p> : (
        <div className={trial.wacc ? "pg-rules-return pg-rules-moved" : "pg-rules-return"}>
          <Stepper label="Higher or lower" value={trial.wacc} onChange={(wacc) => ws.setTrial({ ...trial, wacc })} unit="points" step={0.25} min={-3} max={3} disabled={!!ws.keeping} />
          <PeriodTiles label="Return on investment" tiles={tiles.map((t) => ({ period: t.period, years: t.years, value: t.tried ?? t.now, line: t.tried ? `From ${t.now}` : "As now" }))} />
        </div>
      )}
    </Card>
  );
}

const say = (m: Measure, v: number) => (m.unit === "passengers" ? v.toFixed(2) : m.unit === "money" ? v.toFixed(1) : Math.round(v).toLocaleString("en-NZ"));
const UNITS: Readonly<Record<string, string>> = { passengers: "million", money: "$m" };
/** "+2.03 (+14.7%)", or null where the two show as the same. */
function gapWords(m: Measure): string | null {
  if (say(m, m.planned) === say(m, m.now)) return null;
  // The difference of the two as they are shown, so it always agrees with them.
  const shown = (v: number) => Number(say(m, v).replace(/,/g, "")), gap = signed(shown(m.now) - shown(m.planned), (v) => say(m, v));
  return m.planned ? `${gap} (${signed(((m.now - m.planned) / m.planned) * 100, (v) => `${v.toFixed(1)}%`)})` : gap;
}
/** One line in the list: the figure with its unit, and the difference as a share of the plan. */
const full = (m: Measure, v: number) => (m.unit === "passengers" ? `${say(m, v)}m` : m.unit === "money" ? `$${say(m, v)}m` : `${say(m, v)} ${m.unit}`);
const gapShare = (m: Measure) => (gapWords(m) && m.planned ? ` (${signed(((m.now - m.planned) / m.planned) * 100, (v) => `${v.toFixed(1)}%`)})` : "");
/** Which way a settlement goes, and under it why it is nothing or held back. */
function Settled({ row }: { row: SettledPeriod }) {
  return <span className="pg-rules-settled"><b className={row.settled > 0 ? "pg-rules-back" : row.settled < 0 ? "pg-rules-owed" : "pg-rules-nothing"}>{settledWords(row.settled)}</b>{row.why && <small>{row.why}</small>}</span>;
}

/** Too narrow for a rule's table beside the answer panel, so its periods are listed instead. */
const NARROW = "(max-width: 1399px)", canAsk = () => typeof window !== "undefined" && typeof window.matchMedia === "function";
const watch = (tell: () => void) => { if (!canAsk()) return () => {}; const m = window.matchMedia(NARROW); m.addEventListener("change", tell); return () => m.removeEventListener("change", tell); };
const useNarrow = () => useSyncExternalStore(watch, () => canAsk() && window.matchMedia(NARROW).matches, () => false);

/** UI-PG-RULE-005, 006: one wash-up rule: its name, its sentence, and each pricing period's plan, outcome and settlement. */
function RuleCard({ rule, listed }: { rule: SettledRule; listed: boolean }) {
  const first = rule.periods[0]?.measures ?? [], one = first.length === 1 ? first[0]!.unit : null;
  const what = rule.kind === "projects" ? "Cost of projects open by then" : rule.kind === "agreements" ? "Revenue" : one === "passengers" ? "Passengers" : "Numbers charged for";
  const unitOf = (m: Measure) => UNITS[m.unit] ?? m.unit;
  const stack = (row: SettledPeriod, of: (m: Measure) => string | null) => (row.measures.length > 1 ? <>{row.measures.map((m) => <span key={m.unit} className="pg-rules-each">{of(m) ?? "–"}</span>)}</> : row.measures[0] ? of(row.measures[0]) : null);
  // The same widths in every rule of one measure, so one reads under another.
  const wide = (size: string) => (first.length > 1 ? {} : { size });
  const columns: Column<SettledPeriod>[] = [
    { key: "period", head: "Period", ...wide("18%"), cell: (r) => <><b>{r.period}</b> <span className="pg-rules-years">{r.years}</span></> },
    ...(first.length > 1 ? [{ key: "what", head: "", cell: (r: SettledPeriod) => <>{r.measures.map((m) => <span key={m.unit} className="pg-rules-each">{m.unit === "passengers" ? "million passengers" : m.unit}</span>)}</> }] : []),
    { key: "planned", head: "Planned", ...wide("10%"), over: what, unit: one ? unitOf(first[0]!) : undefined, align: "right", cell: (r) => stack(r, (m) => say(m, m.planned)) },
    { key: "now", head: "Now expected", ...wide("13%"), over: what, unit: one ? unitOf(first[0]!) : undefined, align: "right", cell: (r) => stack(r, (m) => say(m, m.now)) },
    { key: "gap", head: "Difference", ...wide("15%"), over: what, unit: one ? unitOf(first[0]!) : undefined, align: "right", cell: (r) => stack(r, gapWords) },
    { key: "settled", head: "Settled", ...wide("21%"), cell: (r) => <Settled row={r} /> },
    { key: "due", head: "When", cell: (r) => r.due },
  ];
  return (
    <section className={first.length > 1 ? "pg-rules-rule pg-rules-mixed" : "pg-rules-rule"} aria-label={rule.name}>
      <h3>{rule.name}</h3>
      <p>{rule.words}</p>
      {listed ? (
        <ul className="pg-rules-periods">{rule.periods.map((r) => (
          <li key={r.period}>
            <div className="pg-rules-when"><b>{r.period}</b><span>{r.years}</span></div>
            <Settled row={r} />
            {r.due && <span className="pg-rules-due">{r.due}</span>}
            {r.measures.map((m) => <span key={m.unit} className="pg-rules-planned">{`Planned ${full(m, m.planned)}, now ${full(m, m.now)}${gapShare(m)}`}</span>)}
          </li>
        ))}</ul>
      ) : <DataTable columns={columns} rows={rule.periods} rowKey={(r) => r.period} tall="none" />}
    </section>
  );
}

/** UI-PG-RULE-004 to 009: what happens when things turn out differently from the plan. */
function WashupCard({ ws }: { ws: Workspace }) {
  const narrow = useNarrow(), { results, shown } = ws, file = ws.model.datasets.washups, yearEnd = Number(ws.model.settings.yearEndMonth ?? 6);
  const found = useMemo(() => washupsOf(results, file, shown, yearEnd), [results, file, shown, yearEnd]);
  const price = useMemo(() => washupPrices(results, shown, ws.periods), [results, shown, ws.periods]);
  const line = found.kind === "none" ? "Nothing is settled: the airport bears any difference." : found.kind === "wrong" ? found.message : found.kind === "unmeasured" ? `${shown || "This model"} is not measured against an earlier plan, so there is nothing to settle.` : null;
  return (
    <Card tone="cause" title="What if things turn out differently from the plan?" sub={isEmpty(ws.trial) || found.kind !== "rules" ? "Wash-ups" : `Wash-ups, ${ws.nameOf(shown)} without your changes`}>
      {found.kind !== "rules" ? <p className="pg-rules-line">{line}</p> : <>
        <p className="pg-rules-line">Prices were set on <b>{found.base}</b>. <b>{shown}</b> is what is now expected.</p>
        <div className="pg-rules-list">{found.rules.map((r) => <RuleCard key={r.name} rule={r} listed={ws.phone || narrow} />)}</div>
        {price.rows.length > 0 && <section className="pg-rules-rule pg-rules-price" aria-label="All of these together, on the price">
          <h3>All of these together, on the price</h3>
          <p>{`$ per passenger when the payments are made, ${price.inPrice ? "already in" : "not in"} the price shown`}</p>
          <PeriodTiles label="Change in the price from wash-ups" tiles={price.rows.map((r) => ({ period: r.period, years: r.years, value: <span className={r.change < 0 ? "pg-rules-back" : r.change > 0 ? "pg-rules-owed" : "pg-rules-nothing"}>{r.change ? signed(r.change, money) : "No change"}</span>, line: r.change ? `${money(r.without)} to ${money(r.with)}` : money(r.without) }))} />
        </section>}
      </>}
    </Card>
  );
}

export function RulesPage(props: { ws: Workspace }) {
  return <div className="pg-rules-page"><PathCard {...props} /><ReturnCard {...props} /><WashupCard {...props} /></div>;
}
