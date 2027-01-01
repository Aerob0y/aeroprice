/**
 * Passengers (UI-PG-PAX-001 to 008): how many are expected, and what a different forecast does to the price. The growth of
 * each year is typed right under its bar; the answer stands beside the page. What is drawn is in `pages/passengers.ts`.
 */
import { useMemo, useRef, useState } from "react";
import { compared, drawnYears, grown, growthRates, keyNames, packChart, passengerFact, passengerSeries, PASSENGER_CUTS, CUT_COLUMN, scaleOf, triedRates, yearSums, YOURS, type PassengerCut } from "../../pages/passengers.js";
import type { Workspace } from "../../pages/workspace.js";
import { growthOf, readGrowth, setGrowth, shiftGrowth, trialBase, type Growth } from "../../tryIt.js";
import type { FigureProps, UnderRow } from "./Figure.js";
import { Fact, FigureCard, HoldButton } from "./parts.js";
import { Stage } from "./Stage.js";
import "./passengers.css";

const percent = (v: number) => `${v < 0 && v.toFixed(1) !== "-0.0" ? "−" : ""}${Math.abs(v).toFixed(1)}%`;
const whole = (v: number) => Math.round(v).toLocaleString("en-NZ");

const inBox = (tight: boolean) => (v: number) => (tight ? percent(v).slice(0, -1) : percent(v));
/** One year's growth (UI-PG-PAX-004): typed, moved with the arrow keys, or on a phone pressed up and down by half a point. */
function GrowthBox(props: { fy: number; value: number; changed: boolean; tight: boolean; ends: string; set: (v: number) => void }) {
  const [text, setText] = useState<string | null>(null), before = useRef(props.value);
  // In a narrow box the figure goes without its sign.
  const figure = inBox(props.tight), move = (by: number) => { setText(null); props.set(props.value + by); };
  return (<div className={`pg-pax-year${props.ends}`}>
    <HoldButton className="pg-pax-step" label={`FY${props.fy} up half a point`} act={() => move(0.5)}>+</HoldButton>
    <input aria-label={`Passenger growth in FY${props.fy}, %`} className={props.changed ? "pg-pax-changed" : undefined} inputMode="text" autoComplete="off" value={text ?? figure(props.value)}
      onFocus={(e) => { before.current = props.value; setText(props.value.toFixed(1)); const el = e.target; requestAnimationFrame(() => el.select()); }}
      onChange={(e) => { setText(e.target.value); const v = readGrowth(e.target.value); if (v !== null) props.set(v); }}
      onBlur={() => setText(null)}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); else if (e.key === "Escape") { e.preventDefault(); props.set(before.current); e.currentTarget.blur(); } else if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); move(e.key === "ArrowUp" ? 0.5 : -0.5); } }} />
    <HoldButton className="pg-pax-step" label={`FY${props.fy} down half a point`} act={() => move(-0.5)}>−</HoldButton>
  </div>);
}

export function PassengersPage(props: { ws: Workspace }) {
  const { ws } = props, { model, shown, against, results, trial, periods } = ws, traffic = results["input:traffic"], actuals = ws.ctx.actualYears?.["input:traffic"], growth = trial.growth;
  const [cut, setCut] = useState<PassengerCut>("total");
  const base = useMemo(() => { try { return trialBase(model, shown, results.average_price, actuals); } catch { return null; } }, [model, shown, results.average_price, actuals]);
  const years = useMemo(() => drawnYears(periods, traffic, shown), [periods, traffic, shown]);
  const d = useMemo(() => {
    const pick = { shown, against, names: keyNames(shown, against, ws.nameOf) }, sums = (v: string, column: string) => yearSums(traffic, v, column, years);
    const own = sums(shown, "Passengers"), theirs = against === null ? null : sums(against, "Passengers"), trying = grown(base, growth, years), scale = scaleOf([...own, ...(trying ?? [])]);
    const line = (values: (number | null)[]) => [{ name: pick.names.against, role: "against" as const, values }], rates = growthRates(traffic, shown, years);
    return {
      fact: passengerFact(years, own, theirs), scale, passengers: passengerSeries(traffic, pick, years, cut, trying, scale.by),
      growth: [{ name: pick.names.shown, role: "shown" as const, values: rates }, ...(against === null ? [] : line(growthRates(traffic, against, years))), ...(trying && base ? [{ name: YOURS, role: "trial" as const, values: triedRates(rates, growth, years, base) }] : [])],
      flights: [{ name: pick.names.shown, role: "shown" as const, values: sums(shown, "Movements") }, ...(against === null ? [] : line(sums(against, "Movements")))],
    };
  }, [traffic, shown, against, ws.nameOf, years, base, growth, cut]);
  const set = (g: Growth) => ws.setTrial({ ...trial, growth: g }), sub = compared(shown, against), unit = (u: string) => u || "passengers";
  const canType = !!base?.open.length, { scale } = d;
  const fmt = useMemo(() => (v: number) => (scale.places ? v.toFixed(scale.places) : whole(v)), [scale.places]), axis = useMemo(() => (v: number) => (scale.places ? String(Number(v.toFixed(2))) : whole(v)), [scale.places]);

  const open = base?.open.filter((fy) => years.includes(`FY${fy}`)) ?? [], yearOf = (i: number) => Number(years[i]!.slice(2));
  /** UI-PG-PAX-004: a box under each year whose growth can be changed, and under it what the scenario has, in the chart and in the table alike. */
  const boxes: UnderRow[] | undefined = !base || !canType ? undefined : [
    { label: "Growth", cell: (i, slot) => { const fy = yearOf(i); return open.includes(fy) && <GrowthBox fy={fy} tight={slot < 47} ends={`${fy === open[0] ? " pg-pax-first" : ""}${fy === open[open.length - 1] ? " pg-pax-last" : ""}`} value={growthOf(base, growth, fy)} changed={growth[fy] !== undefined} set={(v) => set(setGrowth(base, growth, fy, v))} />; } },
    { label: open.some((fy) => growth[fy] !== undefined) ? "Was" : "", cell: (i, slot) => { const fy = yearOf(i); return <span className="pg-pax-was">{open.includes(fy) && growth[fy] !== undefined && <><span className="pg-unseen">was </span>{inBox(slot < 47)(base.own[base.years.indexOf(fy)] ?? 0)}</>}</span>; } },
  ];

  /** A figure of this page: large, with the growth boxes under its years and Every year at its foot; small, the figure alone. */
  const figure = (f: Omit<FigureProps, "x" | "bands" | "sub">, chart: { measure: string; series: string | null } | null, small: boolean, cuts = false) => (
    <FigureCard tone="cause" {...f} small={small} sub={sub} x={years} bands={periods} {...(cuts ? { cut: { label: "Cut by", options: PASSENGER_CUTS, value: cut, onChange: (id: string) => setCut(id as PassengerCut) } } : {})}
      onPack={chart && !ws.readOnly && !ws.presenting ? () => ws.pack(packChart(`pages:${chart.measure}:${chart.series ?? ""}:${shown}:${against ?? ""}`, f.title, { node: "input:traffic", ...chart }, ws, years)) : undefined}
      under={boxes} minSlot={ws.phone ? 54 : 38} startAt={canType ? Math.max(0, years.indexOf(`FY${base.open[0]}`)) : 0}>
      {canType && <div className="pg-pax-every" role="group" aria-label="Growth every year"><span>Growth every year</span><button className="pg-act" onClick={() => set(shiftGrowth(base, growth, -1))}>−1%</button><button className="pg-act" onClick={() => set(shiftGrowth(base, growth, 1))}>+1%</button></div>}
    </FigureCard>
  );
  // A figure and its "million" stay on one line.
  const { fact } = d, say = (v: string) => (fact?.unit ? `${v}\u00a0${fact.unit}` : v);
  return (
    <div className="pg-pax">
      {fact && <Fact><b>{say(fact.from.value)}</b> passengers in {fact.from.year}{fact.to && <>, {fact.to.how} <b>{say(fact.to.value)}</b> by {fact.to.year}</>}{fact.gap && against !== null && <>, {fact.gap.way === "same" ? "the same as" : <><b>{say(fact.gap.value)}</b> {fact.gap.way} than</>} {against}</>}.</Fact>}
      <Stage side="under" figures={[
        { id: "passengers", title: "Passengers", render: (small) => figure({ title: "Passengers", unit: unit(scale.unit), series: d.passengers, stacked: cut !== "total", fmt, axis }, { measure: "Passengers", series: CUT_COLUMN[cut] }, small, true) },
        { id: "growth", title: "Growth each year", render: (small) => figure({ title: "Growth each year", unit: "%", series: d.growth, fmt: percent, axis: (v) => `${v < 0 ? "−" : ""}${Math.abs(v)}%` }, null, small) },
        { id: "flights", title: "Flights", render: (small) => figure({ title: "Flights", unit: "aircraft movements", series: d.flights, fmt: whole, axis: whole }, { measure: "Movements", series: null }, small) },
      ]} />
    </div>
  );
}
