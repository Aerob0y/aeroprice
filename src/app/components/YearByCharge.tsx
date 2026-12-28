/**
 * One year's revenue by charge and block (GRA-RRS-003, 004, UI-RRS-002): for a chosen year, each charge's return,
 * depreciation, tax, opex and other revenue as a stacked bar ($000 or shares of the year's total), a table of the
 * same, and a waterfall from existing and new assets' return and depreciation through tax, opex and other revenue to
 * the year's total.
 */
import { useMemo, useState } from "react";
import type { Table } from "../../contracts/table.js";
import { BRIDGE_FALL, BRIDGE_RISE, BRIDGE_TOTAL } from "../../graphing/bridge.js";
import { naturalSort } from "../../graphing/aggregate.js";
import { CHARGE_BLOCKS, yearByCharge, yearByChargeChart, yearWaterfall } from "../../graphing/revenueSplit.js";
import type { VersionPick } from "../../graphing/views.js";

type Results = Record<string, Table | undefined>;
import { horizontal, millions, Pick, signedMillions, ViewCard, waterfallDecorate } from "./Views.js";
import type { ViewOptions } from "./PricingBridge.js";

const pct = (v: string) => `${(Number(v) * 100).toFixed(1)}%`;

export function YearByChargeView(props: { results: Results; pick: VersionPick; options?: ViewOptions | undefined; onOptions?: ((o: ViewOptions) => void) | undefined }) {
  const { results, pick } = props;
  const [own, setOwn] = useState<ViewOptions>({});
  const opts = props.options ?? own;
  const setOpts = (o: ViewOptions) => (props.onOptions ? props.onOptions({ ...opts, ...o }) : setOwn({ ...opts, ...o }));
  const years = useMemo(() => {
    const priced = new Set((results.charge_costs?.rows ?? []).filter((r) => String(r.Version) === pick.version).map((r) => String(r.FY)));
    return [...new Set((results.revenue_split?.rows ?? []).filter((r) => String(r.Version) === pick.version && priced.has(String(r.FY))).map((r) => String(r.FY)))].sort(naturalSort);
  }, [results.revenue_split, results.charge_costs, pick.version]);
  const fy = typeof opts.year === "string" && years.includes(opts.year) ? opts.year : (years[0] ?? "");
  const as = opts.as === "shares" ? "shares" : "dollars";
  const y = useMemo(() => (fy ? yearByCharge(results.revenue_split, results.charge_costs, pick.version, fy) : null), [results.revenue_split, results.charge_costs, pick.version, fy]);
  const bars = useMemo(() => (y ? yearByChargeChart(y, as) : null), [y, as]);
  const fall = useMemo(() => (y ? yearWaterfall(y, BRIDGE_TOTAL, BRIDGE_RISE, BRIDGE_FALL) : null), [y]);
  const decorate = useMemo(() => waterfallDecorate(millions, signedMillions), []);
  const controls = (
    <>
      <Pick label="Year" value={fy} options={years} onChange={(v) => setOpts({ year: v })} />
      <Pick label="As" value={as === "shares" ? "Share of the year" : "$000"} options={["$000", "Share of the year"]} onChange={(v) => setOpts({ as: v === "$000" ? "dollars" : "shares" })} />
    </>
  );
  const money = (v: string) => millions(Number(v));
  return (
    <section className="panel view">
      <div className="controls">{controls}</div>
      <ViewCard title={`Revenue by charge, ${pick.version}, ${fy}`} data={bars} type="stacked" decorate={horizontal} rows={Math.max(300, 120 + 36 * (bars?.categories.length ?? 0))} unit={as === "shares" ? "share of the year's revenue" : "$000"} {...(bars ? {} : { note: "No charge recovers anything that year." })} />
      {y && (
        <div className="table-wrap">
          <table className="numbers">
            <caption>Revenue by charge and block, {pick.version}, {fy}</caption>
            <thead><tr><th>Charge</th>{CHARGE_BLOCKS.map((b) => <th key={b}>{b}</th>)}<th>Total</th><th>Share</th></tr></thead>
            <tbody>
              {y.charges.map((c) => (
                <tr key={c.charge}>
                  <th scope="row">{c.charge}</th>
                  {CHARGE_BLOCKS.map((b) => <td key={b} className="num">{as === "shares" ? pct(c.shares[b]) : money(c.blocks[b])}</td>)}
                  <td className="num">{money(c.total)}</td>
                  <td className="num">{pct(Number(y.total) === 0 ? "0" : String(Number(c.total) / Number(y.total)))}</td>
                </tr>
              ))}
              <tr className="total"><th scope="row">Total</th>{CHARGE_BLOCKS.map((b) => <td key={b} />)}<td className="num"><b>{money(y.total)}</b></td><td className="num">100.0%</td></tr>
            </tbody>
          </table>
        </div>
      )}
      <ViewCard title={`What makes up ${fy}'s revenue, ${pick.version}`} data={fall} type="bar" unit="$000" decorate={decorate} note="Each step adds its part over every charge: return and depreciation (less revaluation) on existing assets, then on new assets, then tax, opex and other revenue (below zero), to the year's total." />
    </section>
  );
}
