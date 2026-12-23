/**
 * The capital plan table (GRA-CAPEX-010, UI-CAPPLAN-001): the chosen version's projects by group and year of a chosen
 * pricing period, inside and outside it, in total and the share priced, with small projects as Misc. Its choices are
 * view options, so a kept view opens as it was.
 */
import { About } from "./About.js";
import { useMemo, useState } from "react";
import type { Table } from "../../contracts/table.js";
import { capitalPlan, scopedCapex, PRICED_CAPEX } from "../../graphing/capexScope.js";
import { capexTimingTable, pricedEndPoints, pricingPeriodYears, yearEndMonthOf, type VersionPick } from "../../graphing/views.js";
import { Pick } from "./Views.js";
import type { ViewOptions } from "./PricingBridge.js";

type Results = Record<string, Table | undefined>;

const SIZES = ["0", "500", "1000", "2000", "5000"];
const sizeLabel = (v: string) => (v === "0" ? "Show every project" : `Under $${Number(v).toLocaleString("en-NZ")}k as Misc`);
const money = (v: string) => Number(v).toLocaleString("en-NZ", { maximumFractionDigits: 0 });
const pct = (v: string | null) => (v === null ? "" : `${(Number(v) * 100).toFixed(0)}%`);

export function CapitalPlanView(props: { results: Results; pick: VersionPick; options?: ViewOptions | undefined; onOptions?: ((o: ViewOptions) => void) | undefined }) {
  const { results, pick } = props;
  const [own, setOwn] = useState<ViewOptions>({});
  const opts = props.options ?? own;
  const setOpts = (o: ViewOptions) => (props.onOptions ? props.onOptions({ ...opts, ...o }) : setOwn({ ...opts, ...o }));
  const timing = opts.timing === "spend" ? "spend" : "commissioning";
  const under = typeof opts.under === "string" && SIZES.includes(opts.under) ? opts.under : "1000";
  const periods = useMemo(() => pricingPeriodYears(results.average_price, pick.version), [results.average_price, pick.version]);
  const period = periods.find((p) => p.period === opts.period) ?? periods[0];
  const yem = yearEndMonthOf(results.timegrid) ?? 6;
  const priced = useMemo(() => pricedEndPoints(results.prices), [results.prices]);
  const plan = useMemo(() => {
    const all = results["input:capex"];
    if (!all || !period) return null;
    const alloc = results["allocated:capex"];
    const share = alloc ? scopedCapex(all, alloc, priced, PRICED_CAPEX) : undefined;
    return capitalPlan(capexTimingTable(all, timing, yem), share && capexTimingTable(share, timing, yem), pick.version, period, under);
  }, [results, period, priced, timing, yem, pick.version, under]);
  const controls = (
    <div className="controls">
      <Pick label="Pricing period" value={period?.period ?? ""} options={periods.map((p) => p.period)} onChange={(v) => setOpts({ period: v })} />
      <Pick label="Count capex" value={timing === "spend" ? "When spent (cashflow)" : "When commissioned"} options={["When commissioned", "When spent (cashflow)"]} onChange={(v) => setOpts({ timing: v.startsWith("When spent") ? "spend" : "commissioning" })} />
      <Pick label="Small projects" value={sizeLabel(under)} options={SIZES.map(sizeLabel)} onChange={(v) => setOpts({ under: SIZES.find((s) => sizeLabel(s) === v) ?? "0" })} />
    </div>
  );
  if (!plan || !plan.lines.length) return <section className="panel view">{controls}<p className="hint">{!period ? `${pick.version} has no pricing periods.` : `${pick.version} has no capex.`}</p></section>;
  const withShare = plan.lines.some((l) => l.pricedShare !== null);
  return (
    <section className="panel view">
      {controls}
      <div className="table-wrap">
        <table className="numbers capital-plan">
          <caption>
            Capital plan of {pick.version}, $000 {timing === "spend" ? "by year spent" : "by year commissioned"}, {plan.period} ({plan.fys[0]}–{plan.fys.at(-1)})
          </caption>
          <thead>
            <tr>
              <th>Project</th>
              {plan.fys.map((fy) => <th key={fy}>{fy}</th>)}
              <th>In {plan.period}</th>
              <th>Outside it</th>
              <th>Total</th>
              {withShare && <th>Priced share</th>}
            </tr>
          </thead>
          <tbody>
            {plan.lines.map((l) => (
              <tr key={`${l.kind}|${l.group}|${l.name}`} className={l.kind === "group" || l.kind === "total" ? "total" : l.kind === "misc" ? "misc" : undefined}>
                <th scope="row">{l.kind === "group" || l.kind === "total" ? <b>{l.name}</b> : l.name}</th>
                {l.values.map((v, i) => <td key={plan.fys[i]} className="num">{money(v)}</td>)}
                <td className="num">{money(l.inside)}</td>
                <td className="num">{money(l.outside)}</td>
                <td className="num">{money(l.total)}</td>
                {withShare && <td className="num">{pct(l.pricedShare)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <About>
        Inside the period is what this pricing period's prices carry; outside it is earlier or later. The priced share is the part the allocation sends to end points a charge recovers. Keep this view to save the period, timing and Misc size with it.
      </About>
    </section>
  );
}
