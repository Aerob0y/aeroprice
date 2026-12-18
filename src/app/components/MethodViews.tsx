/**
 * The method as views a pack can take (UI-DIAG-001 to 003): How it works' airport drawing (a picture slide) and its
 * model rows, and the WACC calculator's cost of debt and cost of equity build-up (tables).
 */
import { useMemo } from "react";
import type { Table } from "../../contracts/table.js";
import type { VersionPick } from "../../graphing/views.js";
import { KIND_NAMES, sheetData, showValue, unitLabel, SECTIONS } from "../modelSheet.js";
import { waccBuildUpLines } from "../wacc.js";
import { AirportMap } from "./AirportMap.js";

type Results = Record<string, Table | undefined>;
const strip = (label: string) => label.replace(/^[+−=] /, "");

/** UI-DIAG-001: the airport, coloured by the kind of pool each part usually sits in. */
export function AirportDrawingView() {
  return (
    <section className="panel view how how-map">
      <AirportMap lit={[]} pools onPick={() => {}} packPicture />
      <p className="muted how-note">Coloured by the kind of pool each part usually sits in: {Object.values(KIND_NAMES).join(", ")}. The allocation rules decide how much of each pool goes into prices. The drawing is the same for every airport.</p>
    </section>
  );
}

/** UI-DIAG-002: How it works' model rows for the chosen pricing, all charges, its first pricing period. */
export function ModelRowsView({ results, pick }: { results: Results; pick: VersionPick }) {
  const data = useMemo(() => sheetData(results, pick.version, null, null), [results, pick.version]);
  if (!data) return <p className="hint">This model has no prices yet.</p>;
  const total = data.years.length;
  return (
    <section className="panel view">
      <div className="table-wrap">
        <table className="numbers">
          <caption>How the price is built, {data.version}, all charges (average per passenger), {data.period}, $m unless shown</caption>
          <thead><tr><th>Line</th><th>Unit</th>{data.years.map((y) => <th key={y}>{y}</th>)}<th>{data.period} total</th></tr></thead>
          <tbody>
            {data.rows.map((r, i) => (
              <tr key={r.id} className={r.key ? "total" : undefined}>
                <th scope="row">{i === 0 || data.rows[i - 1]!.section !== r.section ? <span className="muted">{SECTIONS[r.section]}: </span> : null}{strip(r.label)}</th>
                <td>{unitLabel(r, data.basis)}</td>
                {data.years.map((y, j) => <td key={y} className="num">{showValue(r.unit, data.values[r.id]?.[j] ?? null)}</td>)}
                <td className="num">{showValue(r.unit, data.totals[r.id] ?? null)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted how-note">The same rows as How it works{total ? `, for ${data.years[0]} to ${data.years[total - 1]}` : ""}: typed-in lines first, then what the model works out from them, down to the price.</p>
    </section>
  );
}

/** UI-DIAG-003: the version's cost of debt and cost of equity built up to its WACC. */
export function WaccBuildUpView({ results, pick }: { results: Results; pick: VersionPick }) {
  const b = useMemo(() => waccBuildUpLines(results["input:parameters"], pick.version), [results, pick.version]);
  if (!b) return <p className="hint">{pick.version} has no WACC or risk-free rate to build up.</p>;
  const pct = (v: string) => `${(Number(v) * 100).toFixed(2)}%`;
  return (
    <section className="panel view">
      <div className="table-wrap">
        <table className="numbers">
          <caption>Cost of capital build-up, {pick.version}</caption>
          <thead><tr><th>Part</th><th>Line</th><th>Rate</th></tr></thead>
          <tbody>
            {b.lines.map((l) => (
              <tr key={`${l.part}|${l.name}`} className={l.total ? "total" : undefined}>
                <td>{l.part}</td><th scope="row">{l.name}</th><td className="num">{pct(l.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">
        {b.implied ? `${pick.version} records no risk-free rate, so this uses the one its WACC implies with the other inputs. ` : ""}Inputs not recorded in the version's parameters are the Commerce Commission's airport figures; change them on the WACC calculator.
      </p>
    </section>
  );
}
