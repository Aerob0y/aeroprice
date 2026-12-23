/**
 * Checks against another model (UI-REFCHK-001, GRA-REFCHK-001, 002): the optional `reference_results` file beside
 * this model's results for the chosen pricing, a chart of the differences by year and a table of every line.
 */
import { About } from "./About.js";
import { useMemo, useState, type ReactNode } from "react";
import type { Table } from "../../contracts/table.js";
import { REFERENCE_MEASURES, referenceChecks, referenceDifferenceData, referenceMeasures } from "../../graphing/referenceChecks.js";
import type { VersionPick } from "../../graphing/views.js";
import { useDemand } from "../demand.js";
import { Pick, ViewCard } from "./Views.js";

const num = (v: string | null, measure: string) => (v === null ? "–" : measure === "Price" ? Number(v).toFixed(4) : Number(v).toLocaleString("en-NZ", { maximumFractionDigits: 1 }));
const pct = (v: string | null) => (v === null ? "" : `${(Number(v) * 100).toFixed(2)}%`);

export function ReferenceChecksPage({ results, pick, bar, reference }: { results: Readonly<Record<string, Table | undefined>>; pick: VersionPick; bar: ReactNode; reference: Table | undefined }) {
  useDemand(reference ? "asset_roll" : null);
  const checks = useMemo(() => referenceChecks(reference, results, pick.version), [reference, results, pick.version]);
  const measures = referenceMeasures(checks);
  const [picked, setPicked] = useState("");
  const measure = measures.includes(picked) ? picked : (measures[0] ?? "");
  const data = useMemo(() => (measure ? referenceDifferenceData(checks, measure) : null), [checks, measure]);
  const lines = checks.lines.filter((l) => l.measure === measure);
  return (
    <div className="carried-page">
      <section className="panel">{bar}</section>
      <section className="panel">
        <h2>Checks against another model</h2>
        <About>
          Load another model's figures as an optional <code>reference_results</code> input file (Measure, Year, Charge, Class, Value) to see where {pick.version} differs. Measures: {REFERENCE_MEASURES.map((m) => `${m.name} (${m.note}${m.needs ? ", with a Charge" : ""})`).join("; ")}. The file is only for this check: it never changes a price, and it is left out of share files.
        </About>
        {!reference && <p className="hint">No reference file is loaded.</p>}
        {checks.problems.map((p) => <div key={p} className="issue error">{p}</div>)}
      </section>
      {measure && (
        <>
          <ViewCard
            title={`${measure}: ${pick.version} less the other model`}
            controls={<Pick label="Measure" value={measure} options={measures} onChange={setPicked} />}
            data={data}
            type="bar"
            unit={REFERENCE_MEASURES.find((m) => m.name === measure)?.note}
            note="Above zero: this model is higher. A missing bar is a year this model has no figure for."
          />
          <section className="panel">
            <div className="table-wrap">
              <table className="numbers">
                <caption>{measure}, {pick.version} against the other model</caption>
                <thead><tr><th>Year</th><th>Charge or class</th><th>Other model</th><th>This model</th><th>Difference</th><th>Difference %</th></tr></thead>
                <tbody>
                  {lines.map((l) => (
                    <tr key={`${l.year}|${l.part}`} className={l.difference !== null && Number(l.difference) !== 0 ? "differs" : undefined}>
                      <th scope="row">{l.year}</th><td>{l.part || "All"}</td>
                      <td className="num">{num(l.theirs, measure)}</td><td className="num">{num(l.ours, measure)}</td>
                      <td className="num">{num(l.difference, measure)}</td><td className="num">{pct(l.share)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
