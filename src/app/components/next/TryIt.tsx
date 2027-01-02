/**
 * Try it on Passengers (UI-TRY-001 to 004): growth by year in a blue panel, pointing into a teal one that shows what it does
 * to the price or the revenue. Grey is the scenario as saved, colour is the trial. Side by side on a computer, one over the
 * other on a phone.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { ModelState } from "../../../contracts/state.js";
import type { Table } from "../../../contracts/table.js";
import type { RunMixes } from "../../useEngine.js";
import { growthOf, periodChanges, pricedYears, readGrowth, setGrowth, shiftGrowth, TRIAL, trialBase, trialMix, trialPassengers, type Growth } from "../../tryIt.js";
import { useMixRuns } from "../Views.js";
import "./tryIt.css";

export const CAUSE = "#2F5488", RESULT = "#0E6B6B", SAVED = "#A3A8AF";
type Band = { name: string; from: number; to: number };

/** The buttons at the end of the pages' row. */
export function TryActions(props: { on: boolean; changed: boolean; toggle: () => void; reset: () => void; keep: ((name: string) => string | null) | null; suggest: () => string }) {
  const [name, setName] = useState<string | null>(null), [problem, setProblem] = useState<string | null>(null);
  useEffect(() => { if (!props.on || !props.changed) setName(null); }, [props.on, props.changed]);
  const save = () => { const p = props.keep!(name!.trim()); setProblem(p); if (!p) setName(null); };
  return (
    <div className="try-acts">
      {props.on && <button disabled={!props.changed} onClick={props.reset}>Reset</button>}
      {props.on && props.keep && <button disabled={!props.changed} aria-expanded={name !== null} onClick={() => { setProblem(null); setName(name === null ? props.suggest() : null); }}>Keep</button>}
      <button className="try-button" aria-pressed={props.on} onClick={props.toggle}>Try it</button>
      {name !== null && (
        <form className="try-keep" onSubmit={(e) => { e.preventDefault(); if (name.trim()) save(); }} onKeyDown={(e) => { if (e.key === "Escape") setName(null); }}>
          <label>Scenario name<input autoFocus value={name} onFocus={(e) => e.target.select()} onChange={(e) => { setName(e.target.value); setProblem(null); }} /></label>
          {problem && <p role="alert">{problem}</p>}
          <button className="primary" type="submit" disabled={!name.trim()}>Keep</button>
        </form>
      )}
    </div>
  );
}

const PHONE = 900;
const dollars = (v: number, places: number) => `$${v.toFixed(places)}`;
const count = (v: number, most: number) => (most >= 1e6 ? (v / 1e6).toFixed(2) : most >= 1e4 ? (v / 1e3).toFixed(1) : v.toFixed(0));

/** The smallest round step (1, 2, 2.5 or 5) that keeps a value axis from zero to so many gridlines. */
export function roundStep(high: number, low: number, lines: number): number {
  const need = (high - low) / lines;
  if (!(need > 0)) return 1;
  for (let mag = 10 ** Math.floor(Math.log10(need)); ; mag *= 10) for (const m of [1, 2, 2.5, 5]) if (Math.ceil(high / (m * mag) - 1e-9) + Math.ceil(-low / (m * mag) - 1e-9) <= lines) return m * mag;
}

/** One graph: the saved values as grey bars or a line, the trial over them, on the pricing periods' ground. */
function TrialChart(props: { label: string; years: readonly number[]; bands: readonly Band[]; saved: readonly (number | null)[]; tried: readonly (number | null)[] | null; bars?: boolean; colour: string; tint: string; axis: (v: number) => string; value: (v: number) => string; size: { w: number; h: number; left: number; right: number } }) {
  const { years, bands, saved, tried, colour } = props, { w, h, left, right } = props.size;
  const phone = w < 520, top = 24, foot = phone ? 20 : 24, n = years.length;
  if (w < 60 || h < 60) return null;
  const all = [...saved, ...(tried ?? [])].filter((v): v is number => v !== null);
  const high = Math.max(0, ...all), low = Math.min(0, ...all), lines = h < 260 ? 5 : 6;
  const step = roundStep(high, low, lines), up = Math.ceil(high / step - 1e-9), down = Math.ceil(-low / step - 1e-9);
  const each = (w - left - right) / n, x = (i: number) => left + each * (i + 0.5), y = (v: number) => top + (h - top - foot) * (1 - (v + down * step) / ((up + down) * step || 1));
  const every = Math.ceil(40 / each);
  // A price steps at a new pricing period, so its line starts afresh there.
  const runs = props.bars ? [{ from: 0, to: n - 1 }] : bands;
  const path = (values: readonly (number | null)[]) => runs.map((r) => { let d = "";
    // A period of one year has no line to draw between years, so it is a level across its year.
    const only = values[r.from]; if (r.from === r.to && !props.bars) return only === null || only === undefined ? "" : `M${x(r.from) - each * 0.35},${y(only)}h${each * 0.7}`; for (let i = r.from; i <= r.to; i++) { const v = values[i]; if (v !== null && v !== undefined) d += `${d ? "L" : "M"}${x(i)},${y(v)}`; } return d; }).join("");
  return (
    <svg className="try-chart" width={w} height={h} role="img" aria-label={props.label}>
      {bands.map((b, i) => <g key={b.name}>{i % 2 === 0 && <rect x={left + each * b.from} y={top} width={each * (b.to - b.from + 1)} height={h - top - foot} fill={props.tint} />}{each * (b.to - b.from + 1) > b.name.length * 7 && <text x={left + (each * (b.from + b.to + 1)) / 2} y={15} textAnchor="middle">{b.name}</text>}</g>)}
      {Array.from({ length: up + down + 1 }, (_, i) => (i - down) * step).map((v) => <g key={v}><line x1={left} x2={w - right} y1={y(v)} y2={y(v)} stroke={v === 0 ? "#8A8781" : "#E6E3DD"} /><text x={left - 8} y={y(v) + 4} textAnchor="end">{props.axis(v)}</text></g>)}
      {years.map((fy, i) => i % every === 0 && <text key={fy} x={x(i)} y={h - 5} textAnchor="middle">{`FY${fy}`}</text>)}
      {props.bars ? saved.map((v, i) => v !== null && <rect key={i} x={x(i) - each * 0.4} y={y(Math.max(v, 0))} width={each * 0.8} height={Math.abs(y(v) - y(0))} fill="#CDD2D9" />) : <path d={path(saved)} fill="none" stroke={SAVED} strokeWidth={3} />}
      {tried && !props.bars && runs.map((r) => { const at = years.map((_, i) => i).filter((i) => i >= r.from && i <= r.to && saved[i] != null && tried[i] != null); return at.length > 1 && <path key={r.from} d={`M${at.map((i) => `${x(i)},${y(tried[i]!)}`).join("L")}L${[...at].reverse().map((i) => `${x(i)},${y(saved[i]!)}`).join("L")}Z`} fill={colour} opacity={0.16} />; })}
      {tried && <path d={path(tried)} fill="none" stroke={colour} strokeWidth={3} />}
      {tried?.map((v, i) => v !== null && <circle key={i} cx={x(i)} cy={y(v)} r={3.5} fill={colour} />)}
      {years.map((fy, i) => <rect key={fy} x={left + each * i} y={top} width={each} height={h - top - foot} fill="transparent"><title>{`FY${fy}: saved ${saved[i] == null ? "–" : props.value(saved[i]!)}${tried ? `, ${TRIAL.toLowerCase()} ${tried[i] == null ? "–" : props.value(tried[i]!)}` : ""}`}</title></rect>)}
    </svg>
  );
}

function useSize() {
  const ref = useRef<HTMLDivElement>(null), [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

const Key = (props: { colour: string; left: number; trial: boolean }) => <div className="try-key" style={{ paddingLeft: props.left }}><span><i style={{ background: SAVED }} />Saved</span>{props.trial && <span><i style={{ background: props.colour }} />{TRIAL}</span>}</div>;

/** One year's growth: typed, moved with the arrow keys, or on a phone pressed up and down. */
function YearBox(props: { fy: number; value: number; own: number; changed: boolean; room: number | null; set: (v: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  // In a row under the years (`room` px each) the % is on the row's name; where that is narrow a long figure goes without its decimal.
  const figure = (v: number) => (props.room === null ? `${v.toFixed(1)}%` : v.toFixed(props.room < 36 && (v >= 99.95 || v <= -9.95) ? 0 : 1));
  const shown = figure(props.value), name = `Passenger growth in FY${props.fy}, %`;
  const move = (by: number) => { setText(null); props.set(props.value + by); };
  return (<>
    <span className="try-fy" style={props.room !== null && props.room < 36 ? { fontSize: 10.5 } : undefined}>{`FY${props.fy}`}</span>
    <button className="try-step" aria-label={`FY${props.fy} up half a point`} onClick={() => move(0.5)}>+</button>
    <input aria-label={name} className={[props.changed && "changed", props.room === null && (text ?? shown).length > 5 && "long"].filter(Boolean).join(" ") || undefined} inputMode="text" autoComplete="off" value={text ?? shown}
      onFocus={(e) => { setText(props.value.toFixed(1)); const el = e.target; requestAnimationFrame(() => el.select()); }}
      onChange={(e) => { setText(e.target.value); const v = readGrowth(e.target.value); if (v !== null) props.set(v); }}
      onBlur={() => setText(null)}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); else if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); move(e.key === "ArrowUp" ? 0.5 : -0.5); } }} />
    <button className="try-step" aria-label={`FY${props.fy} down half a point`} onClick={() => move(-0.5)}>−</button>
    <small className={props.changed ? "moved" : undefined}><span className="next-unseen">Saved </span>{figure(props.own)}</small>
  </>);
}

export function TryIt(props: { model: ModelState; version: string; average: Table | undefined; actuals: readonly string[] | undefined; growth: Growth; setGrowth: (g: Growth) => void; runMixes: RunMixes }) {
  const { model, version, average, growth } = props;
  const base = useMemo(() => { try { return trialBase(model, version, average, props.actuals); } catch { return null; } }, [model, version, average, props.actuals]);
  const [what, setWhat] = useState<"price" | "revenue">("price");
  // The engine starts once the typing or pressing pauses; the passengers follow at once.
  const wanted = useMemo(() => trialMix(version, growth), [version, growth]);
  const [mix, setMix] = useState(wanted);
  useEffect(() => { const t = setTimeout(() => setMix(wanted), 250); return () => clearTimeout(t); }, [wanted]);
  const mixes = useMemo(() => (mix && mix.base === version ? [mix] : null), [mix, version]);
  const run = useMixRuns(props.runMixes, "try-it", mixes, ["average_price"]);
  const failed = run.error ?? Object.values(run.runs?.[0]?.errors ?? {})[0] ?? null;
  const fresh = useMemo(() => (run.runs?.[0] && !failed ? pricedYears(run.runs[0].results.average_price, run.runs[0].label) : null), [run.runs, failed]);
  // The last answer stays, faded, until the next is in, so the graph does not blink.
  const last = useRef<{ of: string; at: typeof fresh }>({ of: "", at: null });
  if (last.current.of !== version || !wanted) last.current = { of: version, at: null };
  if (fresh && wanted) last.current = { of: version, at: fresh };
  const busy = !!wanted && !failed && (wanted !== mix || run.busy);
  const tried = failed ? null : last.current.at;
  // Rows longer than the screen start at this year, not at years gone by.
  const yearsRow = useRef<HTMLDivElement>(null), periodsRow = useRef<HTMLDivElement>(null), ready = !!base;
  useEffect(() => {
    const now = new Date(), fy = now.getFullYear() + (now.getMonth() + 1 > Number(model.settings.yearEndMonth ?? 6) ? 1 : 0);
    for (const row of [yearsRow.current, periodsRow.current]) {
      const at = row?.querySelector<HTMLElement>(`[data-last="${fy}"]`) ?? [...(row?.querySelectorAll<HTMLElement>("[data-last]") ?? [])].find((e) => Number(e.dataset.last) >= fy);
      if (row && at && row.scrollWidth > row.clientWidth) row.scrollLeft += at.getBoundingClientRect().left - row.getBoundingClientRect().left - 20;
    }
  }, [ready, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const [causeRef, cause] = useSize(), [effectRef, effect] = useSize();
  const saved = useMemo(() => { const drawn = new Set(base?.years); return pricedYears(average, version).filter((p) => drawn.has(p.fy)); }, [average, version, base]);
  if (!base) return <p className="hint">{`${version} has no priced forecast years to try.`}</p>;

  const bands: Band[] = [];
  saved.forEach((p, i) => { const b = bands[bands.length - 1]; if (b?.name === p.period) b.to = i; else bands.push({ name: p.period, from: i, to: i }); });
  const passengers = trialPassengers(base, growth), changed = !!wanted, price = what === "price", most = Math.max(...base.passengers, ...passengers);
  const phone = cause.w > 0 && typeof window !== "undefined" && window.innerWidth < PHONE;
  const left = phone ? 44 : 64, right = phone ? 12 : 18, each = (cause.w - left - right) / base.years.length;
  const of = (list: typeof saved) => base.years.map((fy) => { const p = list.find((q) => q.fy === fy); return p ? (price ? p.price : (p.price * p.passengers) / 1e6) : null; });
  const places = price ? 2 : 1, m = price ? "" : "m";
  const periods = periodChanges(saved, tried, what);
  return (
    <div className="try-it">
      <section className="try-card try-cause" aria-label="What you change">
        <header><h2>Passengers</h2><span>{most >= 1e6 ? "million" : most >= 1e4 ? "thousand" : ""}</span></header>
        <div className="try-plot" ref={causeRef}>
          <TrialChart label="Passengers by year, saved and your trial" years={base.years} bands={bands} saved={base.passengers} tried={changed ? passengers : null} bars colour={CAUSE} tint="#EEF3F9" axis={(v) => String(+(v / (most >= 1e6 ? 1e6 : most >= 1e4 ? 1e3 : 1)).toFixed(2))} value={(v) => count(v, most)} size={{ ...cause, left, right }} />
        </div>
        <Key colour={CAUSE} left={left} trial={changed} />
        <div className="try-foot" ref={yearsRow} style={{ ["--figure" as string]: `${each < 36 ? 12 : Math.min(15, (each - 3) / 2.85).toFixed(1)}px` }}>
          <span className="try-lab">Growth %</span><span className="try-lab try-lab-own">Saved %</span>
          <div className="try-years">{base.open.map((fy) => <div className="try-year" key={fy} data-last={fy} style={phone ? undefined : { left: left + each * base.years.indexOf(fy), width: each + 1 }}>
            <YearBox fy={fy} room={phone ? null : each} value={growthOf(base, growth, fy)} own={base.own[base.years.indexOf(fy)]!} changed={growth[fy] !== undefined} set={(v) => props.setGrowth(setGrowth(base, growth, fy, v))} />
          </div>)}</div>
          <div className="try-all">Every year<button onClick={() => props.setGrowth(shiftGrowth(base, growth, -1))}>−1%</button><button onClick={() => props.setGrowth(shiftGrowth(base, growth, 1))}>+1%</button></div>
        </div>
      </section>
      <div className="try-arrow" aria-hidden="true" />
      <section className="try-card try-effect" aria-label="What it does" aria-busy={busy}>
        <header><h2>{price ? "Price" : "Revenue"}</h2><span>{price ? "$ per passenger" : "$ million"}</span>
          <div className="try-seg"><button aria-pressed={price} onClick={() => setWhat("price")}>Price</button><button aria-pressed={!price} onClick={() => setWhat("revenue")}>Revenue</button></div></header>
        <div className="try-plot" ref={effectRef}>
          {failed && <div className="issue error">{failed}</div>}
          <TrialChart label={`${price ? "Average price per passenger" : "Revenue"} by year, saved and your trial`} years={base.years} bands={bands} saved={of(saved)} tried={tried && of(tried)} colour={RESULT} tint="#EDF5F4" axis={(v) => `$${+v.toFixed(2)}${m}`} value={(v) => dollars(v, places) + m} size={{ ...effect, left, right }} />
        </div>
        <Key colour={RESULT} left={left} trial={!!tried} />
        <div className="try-foot try-periods" ref={periodsRow} aria-live="polite">{periods.map((p) => {
          // From the figures as shown, so the change is always their difference.
          const d = p.to === null ? 0 : Number(p.to.toFixed(places)) - Number(p.from.toFixed(places)), none = Math.abs(d) < 10 ** -places / 2;
          return <div key={p.period} data-last={base.years[bands.find((b) => b.name === p.period)!.to]} className={none ? "none" : undefined}><span>{p.period}</span><b>{none ? "No change" : `${d > 0 ? "+" : "−"}${dollars(Math.abs(d), places)}${m}`}</b><small>{dollars(p.from, places)}{m}{!none && ` to ${dollars(p.to!, places)}${m}`}</small></div>;
        })}</div>
      </section>
    </div>
  );
}
