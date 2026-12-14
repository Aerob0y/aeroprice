/**
 * The Other airports page (UI-REF-001, 002): the model's chosen version per passenger beside Auckland, Wellington and
 * Christchurch, from the Commerce Commission's public disclosure database. Reference only: nothing here changes the
 * model or goes into the save file.
 */
import { useMemo, useState, type ReactNode } from "react";
import type { Table } from "../../contracts/table.js";
import {
  modelFigures, MODEL_SERIES, parseReference, REFERENCE_AIRPORTS, REFERENCE_MEASURES, referenceSplit, referenceTrend, referenceYears,
} from "../../graphing/referenceAirports.js";
import { naturalSort } from "../../graphing/aggregate.js";
import type { VersionPick } from "../../graphing/views.js";
import referenceCsv from "../../../docs/reference/comcom/reference-airports.csv?raw";
import { ViewCard } from "./Views.js";

const REFERENCE = parseReference(referenceCsv);
const AIRPORTS = Object.keys(REFERENCE_AIRPORTS);

export function ReferenceAirportsPage({ results, pick, bar }: { results: Readonly<Record<string, Table>>; pick: VersionPick; bar: ReactNode }) {
  const [measureId, setMeasureId] = useState(REFERENCE_MEASURES[0]!.id);
  const [shown, setShown] = useState<string[]>(AIRPORTS);
  const [withModel, setWithModel] = useState(true);
  const m = REFERENCE_MEASURES.find((x) => x.id === measureId) ?? REFERENCE_MEASURES[0]!;
  const years = referenceYears(REFERENCE, m);
  const [year, setYear] = useState<string | null>(null);
  const fy = year && years.includes(year) ? year : (years[years.length - 1] ?? "");
  const model = useMemo(() => (withModel ? modelFigures(results, pick.version, m) : null), [results, pick.version, m, withModel]);
  const modelYears = model ? [...model.passengers.keys()].sort(naturalSort) : [];
  const [ownYear, setOwnYear] = useState<string | null>(null);
  const modelFy = ownYear && modelYears.includes(ownYear) ? ownYear : (modelYears[0] ?? null);
  const airports = AIRPORTS.filter((a) => shown.includes(a));
  const trend = useMemo(() => referenceTrend(REFERENCE, m, model, airports), [m, model, airports.join()]);
  const split = useMemo(() => referenceSplit(REFERENCE, m, fy, model, modelFy, airports), [m, fy, model, modelFy, airports.join()]);
  const toggle = (a: string) => setShown(shown.includes(a) ? shown.filter((x) => x !== a) : [...shown, a]);
  const modelNote = !m.model ? " This model has no matching figure, so only the other airports are drawn." : withModel && !model ? " This model has no priced passengers for this version yet." : "";

  const controls = (
    <div className="row">
      <label>Compare <select value={m.id} onChange={(e) => setMeasureId(e.target.value)}>{REFERENCE_MEASURES.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      {AIRPORTS.map((a) => <label key={a}><input type="checkbox" checked={shown.includes(a)} onChange={() => toggle(a)} /> {REFERENCE_AIRPORTS[a]!.name}</label>)}
      {m.model && <label><input type="checkbox" checked={withModel} onChange={(e) => setWithModel(e.target.checked)} /> {MODEL_SERIES} ({pick.version})</label>}
    </div>
  );

  return (
    <div className="sandbox">
      {bar}
      <section className="panel">
        <h2>Other airports</h2>
        <p className="hint">
          Public figures for Auckland, Wellington and Christchurch from the Commerce Commission's information disclosure database (actuals to FY2025), beside {pick.version || "the chosen version"}.
          They are for comparison only: they never change this model's numbers and are not saved with it. Dollars are as disclosed in each year, not adjusted for inflation; Wellington's year ends 31 March, the others' 30 June. Auckland's FY2011 and FY2012 disclosures count international passengers only, so its figures per passenger for those years run high.
        </p>
        {controls}
      </section>
      <ViewCard
        title={`${m.name}, over the years`}
        data={trend}
        type="line"
        unit={m.unit}
        fold={false}
        note={`${m.note}${modelNote}`}
      />
      <ViewCard
        title={`${m.name}, by part`}
        data={split}
        type={m.per === "passenger" ? "stacked" : "bar"}
        unit={m.unit}
        fold={false}
        x="Airport"
        controls={(
          <div className="row">
            <label>Year <select value={fy} onChange={(e) => setYear(e.target.value)}>{years.map((y) => <option key={y}>{y}</option>)}</select></label>
            {model && modelYears.length > 0 && <label>{MODEL_SERIES}'s year <select value={modelFy ?? ""} onChange={(e) => setOwnYear(e.target.value)}>{modelYears.map((y) => <option key={y}>{y}</option>)}</select></label>}
          </div>
        )}
        note={m.per === "landing" ? "Split by market: international, and domestic jets and turboprops together." : `The other airports split by ${m.id === "opexType" ? "cost type" : "activity"}; this model by its priced end points, which need not match them.`}
      />
    </div>
  );
}
