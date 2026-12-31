/**
 * Money carried (UI-CARRY-001): one page for every mechanism's carried amount and the value check (CALC-VALUE-001),
 * for the chosen pricing and the compared-with one.
 */
import { About } from "./About.js";
import type { ReactNode } from "react";
import type { Table } from "../../contracts/table.js";
import type { VersionPick } from "../../graphing/views.js";

const num = (v: unknown) => (v === null || v === undefined || v === "" ? 0 : Number(String(v)));
const money = (v: number) => `$${(v / 1000).toLocaleString("en-NZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}m`;
/** Under half a thousand dollars is nothing. */
const nothing = (v: number) => Math.abs(v) < 0.5;

/** A charge with nothing paid back, held back, owed or left over (UI-CARRY-002). */
export const carriesNothing = (row: Table["rows"][number]): boolean =>
  ["Wash-ups and opening paid back", "Held back", "Owed at the end", "Value left"].every((c) => nothing(num(row[c])));

/** The value check in words for one charge (UI-CARRY-001). */
export function valueWords(row: Table["rows"][number]): string {
  const owed = num(row["Owed at the end"]);
  const left = num(row["Value left"]);
  if (!nothing(left)) return `Not neutral: ${money(left)} of value is left over`;
  if (nothing(num(row["Held back"]))) return "Nothing held back";
  return nothing(owed) ? "Neutral: all of it is recovered" : `Neutral if the ${money(owed)} still owed at the end is recovered`;
}

export function MoneyCarriedPage({ results, pick, bar }: { results: Readonly<Record<string, Table | undefined>>; pick: VersionPick; bar: ReactNode }) {
  const rows = results.value_check?.rows ?? [];
  const versions = [pick.version, ...(pick.baseline && pick.baseline !== pick.version ? [pick.baseline] : [])];
  return (
    <div className="carried-page">
      <section className="panel">{bar}</section>
      <section className="panel">
        <div className="title-note"><h2>Money carried between years</h2><About>
          Wash-ups, last period's balance, the price cap and deferrals all move revenue from one year to another. Each is carried with interest after tax, so
          moving it changes nothing in value. This page adds them up and checks that.
        </About></div>
        {versions.map((v) => {
          const own = rows.filter((r) => r.Version === v);
          return (
            <div key={v}>
              <h3>{v}</h3>
              {!own.length ? (
                <p className="hint">{v} has no prices yet.</p>
              ) : own.every(carriesNothing) ? (
                <p className="carried-none">Nothing carried.</p>
              ) : (
                <div className="table-scroll">
                  <table className="numbers">
                    <thead>
                      <tr><th>Charge</th><th>Wash-ups and last period paid back</th><th>Held back by the cap or a deferral</th><th>Still owed at the end</th><th>Value check</th></tr>
                    </thead>
                    <tbody>
                      {own.map((r) => (
                        <tr key={String(r.Charge)}>
                          <th scope="row">{String(r.Charge)}</th>
                          <td>{money(num(r["Wash-ups and opening paid back"]))}</td>
                          <td>{money(num(r["Held back"]))}</td>
                          <td>{money(num(r["Owed at the end"]))}</td>
                          <td>{valueWords(r)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}
