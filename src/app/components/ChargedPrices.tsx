/**
 * Prices actually charged (UI-PAST-003): past years by charge, typed once and kept in every pricing (CALC-PAST-001),
 * so a past year shows what was charged rather than what the model says it should have been. A blank cell shows the
 * model's own price as a hint.
 */
import { About } from "./About.js";
import { useState } from "react";
import { useNewLook } from "../periodShade.js";
import type { Table } from "../../contracts/table.js";
import type { SetRecord, Source } from "../../state/app.js";
import { currentPeriodEnd, fillFromRecord, pastYears, readCharged } from "../chargedPrices.js";

type Change = { fy: number; charge: string; price: string };

export function ChargedPrices(props: {
  source: Source | undefined;
  charges: string[];
  firstFY: number;
  lastFY: number;
  yearEndMonth: number;
  today: string;
  /** The shown pricing and its prices (the model price where the carried amount moved it), for the hints. */
  pricing: string;
  modelPrices: Table | undefined;
  records: readonly SetRecord[];
  editable: boolean;
  onChange: (changes: Change[]) => string | null;
  onUnversion: () => string | null;
}) {
  const tidy = useNewLook();
  const grid = readCharged(props.source, props.yearEndMonth);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  if (!props.charges.length) return null;
  const model = new Map((props.modelPrices?.rows ?? []).map((r) => [r, r["Model price"] ?? r.Price] as const).filter(([r, p]) => r.Version === props.pricing && p !== null && p !== undefined).map(([r, p]) => [`${String(r.FY)}|${String(r.Charge)}`, Number(String(p))]));
  // Only a priced year can be fixed: years to now that the shown pricing prices, and any year the file holds.
  const priced = new Set([...model.keys()].map((k) => Number(k.slice(2, 6))));
  // Through the end of the pricing period this year is in: its later years' prices are already set.
  const through = currentPeriodEnd(props.modelPrices?.rows ?? [], props.pricing, props.today, props.yearEndMonth) ?? undefined;
  const years = pastYears(props.firstFY, props.lastFY, props.today, props.yearEndMonth, grid.years, through).filter((y) => priced.has(y) || grid.years.includes(y));
  const commit = (changes: Change[]) => {
    const err = props.onChange(changes);
    setError(err);
    if (!err) setDrafts({});
  };
  const fills = props.records.map((r) => ({ record: r, cells: fillFromRecord(r, grid, years, props.charges) })).filter((f) => f.cells.length);
  const body = <>
      <About>
        A past year is fixed at the price that was charged, in every pricing, rather than what the model says it should have been.
        Type the prices charged; a blank cell is worked out by the model (its price shown in grey). The rest of the pricing period recovers the difference.
      </About>
      {!years.length && !grid.versioned ? (
        <p className="hint">No year up to now is priced in {props.pricing}, so there is nothing to fix yet.</p>
      ) : grid.versioned ? (
        <p>
          The past prices file has a Version column, so it fixes years only in the versions it names.{" "}
          {props.editable && <button onClick={() => setError(props.onUnversion())}>Use it in every pricing</button>}
        </p>
      ) : (
        <>
          <div className="table-scroll">
            <table className="numbers charged-grid">
              <thead><tr><th>Charge</th>{years.map((y) => <th key={y}>FY{y}</th>)}</tr></thead>
              <tbody>
                {props.charges.map((c) => (
                  <tr key={c}>
                    <th scope="row">{c}</th>
                    {years.map((y) => {
                      const k = `FY${y}|${c}`;
                      const typed = grid.prices.get(k) ?? "";
                      const hint = model.get(k);
                      if (!props.editable) return <td key={y} className={typed ? "charged" : "model"}>{typed || (hint === undefined ? "" : hint.toFixed(2))}</td>;
                      return (
                        <td key={y} className={typed ? "charged" : undefined}>
                          <input
                            aria-label={`${c} FY${y} price charged`}
                            inputMode="decimal"
                            value={drafts[k] ?? typed}
                            placeholder={hint === undefined ? "" : hint.toFixed(2)}
                            onChange={(e) => setDrafts({ ...drafts, [k]: e.target.value })}
                            onBlur={() => { if (drafts[k] !== undefined && drafts[k].trim() !== typed) commit([{ fy: y, charge: c, price: drafts[k] }]); }}
                            onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {props.editable && fills.map((f) => (
            <p key={f.record.pricing}>
              <button onClick={() => commit(f.cells)}>Fill blanks from {f.record.pricing}'s set prices</button>{" "}
              <span className="hint">{f.cells.length} {f.cells.length === 1 ? "price" : "prices"}, recorded {f.record.on}</span>
            </p>
          ))}
        </>
      )}
      {error && <p className="error">{error}</p>}
  </>;
  return (
    <section className="panel charged-prices">
      {tidy ? <details className="more-versions"><summary>Prices actually charged</summary>{body}</details> : <><h2>Prices actually charged</h2>{body}</>}
    </section>
  );
}
