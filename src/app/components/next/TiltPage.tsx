/**
 * Tilt and wash-ups (UI-NEXT-007): the shown scenario's average price with no tilt, with the tilt chosen here, and with the
 * wash-ups added, on one chart with each pricing period's averages under it; and its depreciation, tilted against
 * straight line. The runs sit beside the model: nothing chosen here is kept or moves another page.
 */
import { useMemo, useState } from "react";
import type { Table } from "../../../contracts/table.js";
import { byYear, hasOwnTilt, tiltMixes, TILT_STEADY, washupEffect, type TiltKind, type TiltSteady } from "../../next.js";
import type { RunMixes } from "../../useEngine.js";
import { SERIES, WARM_GREY } from "../../theme.js";
import { dollars, useMixRuns } from "../Views.js";
import { axisDollars, axisMillions, MiniChart, MiniKey, type MiniSeries } from "./MiniChart.js";

type Results = Readonly<Record<string, Table | undefined>>;
const KIND_NAME: Record<TiltKind, string> = { own: "As priced", overall: "Whole price", asset: "Asset by asset" };
const NODES = ["average_price", "asset_totals"];

const Choice = <T extends string>(props: { label: string; value: T; options: readonly (readonly [T, string])[]; set: (v: T) => void }) => (
  <div className="next-choice"><span>{props.label}</span>
    <div className="segmented" role="group" aria-label={props.label}>{props.options.map(([v, name]) => <button key={v} className={v === props.value ? "on" : undefined} aria-pressed={v === props.value} onClick={() => props.set(v)}>{name}</button>)}</div>
  </div>
);

export function TiltPage(props: { view: "price" | "depreciation"; results: Results; version: string; parameters: Table | undefined; runMixes: RunMixes; go: (tab: string) => void }) {
  const { results, version, view } = props;
  const own = useMemo(() => hasOwnTilt(props.parameters, version), [props.parameters, version]);
  // Only an asset tilt moves depreciation, so that view offers no other.
  const kinds: TiltKind[] = [...(own ? ["own" as const] : []), ...(view === "price" ? ["overall" as const] : []), "asset"];
  const [picked, setKind] = useState<TiltKind | null>(null);
  const kind = picked && kinds.includes(picked) ? picked : kinds[0]!;
  const [steady, setSteady] = useState<TiltSteady>("Real price");
  const [washups, setWashups] = useState(true);
  const mixes = useMemo(() => (version ? tiltMixes(version, kind, steady) : null), [version, kind, steady]);
  const asked = useMixRuns(props.runMixes, "tilt-page", mixes, NODES);
  const plain = asked.runs?.[0], tilted = kind === "own" ? (asked.runs ? { results: results, label: version, errors: {} } : undefined) : asked.runs?.[1];
  const failed = asked.error ?? Object.values({ ...plain?.errors, ...tilted?.errors })[0] ?? null;

  const drawn = useMemo(() => {
    if (!plain || !tilted) return null;
    // The washups file names the scenario, so its wash-ups are read from the model's own results, and a run beside the
    // model holds none. An outturn's own price already holds them: take them off to show the price before them.
    const wash = washupEffect(results, version);
    const read = (r: Results, v: string) => {
      const price = byYear(r.average_price, v, "Average price"), held = r === results && wash.inPrice;
      return { before: new Map([...price].map(([fy, p]) => [fy, held ? p - (wash.byYear.get(fy) ?? 0) : p])), pax: byYear(r.average_price, v, "Passengers") };
    };
    const a = read(plain.results, plain.label), b = read(tilted.results, tilted.label);
    const years = [...a.before.keys()].sort();
    const periodOf = new Map((plain.results.average_price?.rows ?? []).map((r) => [String(r.FY), String(r.Period)]));
    const names = [...new Set(years.map((y) => periodOf.get(y)!))];
    const mean = (m: Map<string, number>, period: string) => { let v = 0, n = 0; for (const y of years) if (periodOf.get(y) === period && m.has(y)) { const p = b.pax.get(y) ?? 0; v += m.get(y)! * p; n += p; } return n ? v / n : null; };
    const after = new Map([...b.before].map(([fy, p]) => [fy, p + (wash.byYear.get(fy) ?? 0)]));
    const dep = (r: Results, v: string) => byYear(r.asset_totals, v, "Depreciation");
    return {
      years, plain: a.before, tilted: b.before, after, hasWashups: wash.byYear.size > 0,
      periods: names.map((name) => { const ys = years.filter((y) => periodOf.get(y) === name); return { name, first: ys[0]!, last: ys[ys.length - 1]!, plain: mean(a.before, name), tilted: mean(b.before, name), after: mean(after, name) }; }),
      straight: dep(plain.results, plain.label), sloped: dep(tilted.results, tilted.label),
    };
  }, [plain, tilted, results, version]);

  const line = (name: string, m: Map<string, number>, rest: Partial<MiniSeries>, scale = 1): MiniSeries => ({ name, values: drawn!.years.map((y) => (m.has(y) ? m.get(y)! / scale : null)), ...rest });
  const wide = typeof window === "undefined" || window.innerWidth >= 700;
  const size = wide ? { w: 1200, h: 400, left: 46 } : { w: 380, h: 280, left: 46 };
  const showWash = washups && !!drawn?.hasWashups;
  const price = (v: number | null) => (v === null ? "" : dollars(v));
  const priceLines = drawn ? [...(showWash ? [line("With wash-ups", drawn.after, { color: SERIES.ochre })] : []), line("With tilt", drawn.tilted, { color: SERIES.teal }), line("No tilt", drawn.plain, { color: WARM_GREY, dash: true })] : [];
  const depLines = drawn ? [line("Tilted", drawn.sloped, { color: SERIES.teal }, 1000), line("Straight line", drawn.straight, { color: WARM_GREY, dash: true }, 1000)] : [];
  const keyItems = (list: readonly MiniSeries[]) => list.map((l) => ({ name: l.name, color: l.color!, values: l.values, dash: !!l.dash }));
  return (
    <div className="next-tilt">
      <div className="next-tools">
        <Choice label="Tilt" value={kind} options={kinds.map((k) => [k, KIND_NAME[k]] as const)} set={setKind} />
        {kind !== "own" && <Choice label="Keeps level" value={steady} options={TILT_STEADY.map((s) => [s, s] as const)} set={setSteady} />}
        {view === "price" && <label className="next-tick"><input type="checkbox" checked={showWash} disabled={!drawn?.hasWashups} onChange={(e) => setWashups(e.target.checked)} /> Wash-ups</label>}
        {view === "price" && drawn && !drawn.hasWashups && <span className="hint">{version} has no wash-ups.</span>}
      </div>
      <section className="next-card">
        {failed ? <div className="issue error">{failed}</div> : !drawn ? <p className="hint">Working it out…</p> : view === "price" ? <>
          <h2>Average price per passenger</h2>
          <MiniChart {...size} axis label="Average price per passenger with no tilt, with tilt and with wash-ups" years={drawn.years} periods={drawn.periods} fmt={(v) => `$${v.toFixed(2)}`} tick={axisDollars}
            lines={priceLines} />
          <MiniKey items={keyItems(priceLines)} years={drawn.years} fmt={(v) => `$${v.toFixed(2)}`} />
          <div className="table-wrap"><table className="numbers next-tilt-table">
            <thead><tr><th>Pricing period average</th>{drawn.periods.map((p) => <th key={p.name} className="num">{p.name}</th>)}</tr></thead>
            <tbody>
              <tr><th scope="row">No tilt</th>{drawn.periods.map((p) => <td key={p.name} className="num">{price(p.plain)}</td>)}</tr>
              <tr><th scope="row">With tilt</th>{drawn.periods.map((p) => <td key={p.name} className="num">{price(p.tilted)}</td>)}</tr>
              {showWash && <tr><th scope="row">With wash-ups</th>{drawn.periods.map((p) => <td key={p.name} className="num">{price(p.after)}</td>)}</tr>}
            </tbody>
          </table></div>
        </> : <>
          <h2>Depreciation a year, $m</h2>
          <MiniChart {...size} axis fromZero label="Depreciation a year, tilted and straight line" years={drawn.years} periods={drawn.periods} fmt={(v) => `$${+v.toFixed(1)}m`} tick={axisMillions}
            lines={depLines} />
          <MiniKey items={keyItems(depLines)} years={drawn.years} fmt={(v) => `$${+v.toFixed(1)}m`} />
        </>}
      </section>
      {view === "depreciation" && <button className="link" onClick={() => props.go("tilt")}>Effect on the price →</button>}
    </div>
  );
}
