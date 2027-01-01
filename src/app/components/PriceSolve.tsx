/** "How the price is solved" (GRA-SOLVE-001, 002, UI-SOLVE-001): the sum behind one charge's prices, or all charges. */
import { inThousands, isPassengers } from "../../graphing/chartTable.js";
import { About } from "./About.js";
import { useMemo, useState } from "react";
import type { Table } from "../../contracts/table.js";
import { ALL_CHARGES, priceSolve, solveCharges } from "../../graphing/priceSolve.js";
import { Pick } from "./Views.js";

const thousands = (v: string | null) => (v === null ? "" : Number(v).toLocaleString("en-NZ", { maximumFractionDigits: 0 }));
const factor = (v: string | null) => (v === null ? "" : Number(v).toFixed(4));
const dollars = (v: string | null) => (v === null ? "" : `$${Number(v).toFixed(2)}`);

export function PriceSolveTable({ table, version }: { table: Table | undefined; version: string }) {
  const charges = useMemo(() => solveCharges(table, version), [table, version]);
  const [picked, setPicked] = useState("");
  const charge = picked === ALL_CHARGES || charges.includes(picked) ? picked : (charges[0] ?? ALL_CHARGES);
  const solve = useMemo(() => priceSolve(table, version, charge), [table, version, charge]);
  if (!solve) return <p className="hint">{version} has no prices.</p>;
  const all = charge === ALL_CHARGES;
  // Passengers stay in thousands here, so the price can be checked by hand from the figures shown (GRA-TABLE-005).
  const passengers = isPassengers(solve.basis);
  const volume = (v: string | null) => (passengers && v !== null ? inThousands(v) : thousands(v));
  const per = passengers ? " (000)" : "";
  return (
    <section className="panel view">
      <div className="controls"><Pick label="Charge" value={charge} options={[...charges, ALL_CHARGES]} onChange={setPicked} /></div>
      <About>
        In each pricing period the price is set so that the revenue collected, discounted at the period's WACC, equals the revenue needed, discounted the same way (CALC-PRC-002). The first year's price is the discounted revenue needed divided by the discounted volume (each year's volume times its price index); each later year's price is that times its index.
      </About>
      {solve.periods.map((p) => (
        <div key={p.period} className="table-wrap">
          <table className="numbers">
            <caption>{version}, {charge}{solve.basis ? ` (per ${solve.basis.toLowerCase().replace(/s$/, "")})` : ""}, {p.period}</caption>
            <thead>
              <tr>
                <th>Year</th><th>Revenue needed $000</th><th>Discount factor</th><th>Discounted $000</th>
                {!all && <><th>Volume{per}</th><th>Price index</th><th>Discounted volume{per}</th><th>Price</th></>}
                <th>Revenue collected $000</th><th>Discounted $000</th>
              </tr>
            </thead>
            <tbody>
              {p.years.map((y) => (
                <tr key={y.fy}>
                  <th scope="row">{y.fy}{y.locked ? " (charged)" : ""}</th>
                  <td className="num">{thousands(y.needed)}</td><td className="num">{factor(y.discount)}</td><td className="num">{thousands(y.neededPV)}</td>
                  {!all && <><td className="num">{volume(y.volume)}</td><td className="num">{factor(y.index)}</td><td className="num">{volume(y.unitsPV)}</td><td className="num">{dollars(y.price)}</td></>}
                  <td className="num">{thousands(y.revenue)}</td><td className="num">{thousands(y.revenuePV)}</td>
                </tr>
              ))}
              <tr className="total">
                <th scope="row">{p.period} total</th>
                <td /><td /><td className="num"><b>{thousands(p.neededPV)}</b></td>
                {!all && <><td /><td /><td className="num"><b>{volume(p.unitsPV)}</b></td><td className="num"><b>{dollars(p.firstPrice)}</b></td></>}
                <td /><td className="num"><b>{thousands(p.revenuePV)}</b></td>
              </tr>
            </tbody>
          </table>
          {!all && !p.plain && <p className="hint">This period isn't the plain sum (charged years, charges priced as one group, an overall tilt or cash-flow timing), so its prices are the model's own and the first-year price above is only the simple division.</p>}
        </div>
      ))}
    </section>
  );
}
