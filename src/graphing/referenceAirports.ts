/**
 * Other airports (GRA-REF-001 to 004): the model's own airport per passenger beside the public figures of Auckland,
 * Wellington and Christchurch from the Commerce Commission's information disclosure database. Pure.
 *
 * The reference figures come from `docs/reference/comcom/reference-airports.csv`, written by
 * `scripts/make-reference-airports.mjs`. They are drawn for comparison only: no calculation node reads them, so they
 * never change the model's numbers, and they are never defaults or test data.
 */
import DecimalBase from "decimal.js";
import type { ChartData } from "../contracts/chart.js";
import type { Table } from "../contracts/table.js";
import { naturalSort } from "./aggregate.js";
import { pricedEndPoints } from "./views.js";

const Exact = DecimalBase.clone({ precision: 40, toExpNeg: -40, toExpPos: 40 });
type Dec = InstanceType<typeof Exact>;

/** One row of the reference file. */
export interface ReferenceRow {
  airport: string;
  fy: string;
  periodEnd: string;
  measure: string;
  part: string;
  value: string;
  unit: string;
}

/** The airports in the reference file, by code, with their names and year ends. */
export const REFERENCE_AIRPORTS: Record<string, { name: string; yearEnd: string }> = {
  AKL: { name: "Auckland", yearEnd: "30 June" },
  WLG: { name: "Wellington", yearEnd: "31 March" },
  CHC: { name: "Christchurch", yearEnd: "30 June" },
};

const HEADER = "Airport,FY,Period end,Measure,Part,Value,Unit";

/** GRA-REF-001: reads the reference file; a file with another header, or a row with a missing or non-numeric value, is refused. */
export function parseReference(csv: string): ReferenceRow[] {
  const lines = csv.split(/\r?\n/).filter((l) => l.trim() !== "");
  if (lines[0]?.trim() !== HEADER) throw new Error(`Reference airports: expected the header "${HEADER}"`);
  return lines.slice(1).map((line, i) => {
    const cells = line.split(",");
    if (cells.length !== 7) throw new Error(`Reference airports row ${i + 1}: expected 7 cells, found ${cells.length}`);
    const [airport, fy, periodEnd, measure, part, value, unit] = cells as [string, string, string, string, string, string, string];
    if (!/^-?\d+(\.\d+)?$/.test(value)) throw new Error(`Reference airports row ${i + 1}: "${value}" is not a number`);
    return { airport, fy, periodEnd, measure, part, value, unit };
  });
}

/** What the page can compare. `model` says how the model's own airport gives the same figure, if it can. */
export interface ReferenceMeasure {
  id: string;
  name: string;
  /** The reference file's measure summed on top. */
  measure: string;
  /** Divided by passengers ($000 to $ per passenger), or passengers divided by landings. */
  per: "passenger" | "landing";
  unit: string;
  note: string;
  model: { node: "prices"; fact: "Revenue"; part: "Recovers" } | { node: "building_blocks"; fact: string; part: "End point" } | null;
  /** The model's figure has no parts that match these (opex by cost type): drawn as one total. */
  modelTotalOnly?: boolean;
}

export const REFERENCE_MEASURES: readonly ReferenceMeasure[] = [
  { id: "charges", name: "Revenue from charges per passenger", measure: "Revenue from charges", per: "passenger", unit: "$ per passenger", note: "Airfield and terminal charges (schedule 17a); for this model, every charge's revenue.", model: { node: "prices", fact: "Revenue", part: "Recovers" } },
  { id: "income", name: "Regulatory income per passenger", measure: "Regulatory income", per: "passenger", unit: "$ per passenger", note: "All regulated income, including leases and other revenue (schedule 7).", model: null },
  { id: "opex", name: "Opex per passenger", measure: "Opex", per: "passenger", unit: "$ per passenger", note: "Operating costs by activity, without depreciation or finance costs (schedule 7); for this model, the priced end points' opex.", model: { node: "building_blocks", fact: "Opex", part: "End point" } },
  { id: "opexType", name: "Opex per passenger by cost type", measure: "Opex by cost type", per: "passenger", unit: "$ per passenger", note: "Corporate overheads, asset management and airport operations, and asset maintenance (schedule 6a); this model's opex is shown as one total.", model: { node: "building_blocks", fact: "Opex", part: "End point" }, modelTotalOnly: true },
  { id: "depreciation", name: "Depreciation per passenger", measure: "Depreciation", per: "passenger", unit: "$ per passenger", note: "Regulatory depreciation by activity (schedule 7); for this model, the priced end points'.", model: { node: "building_blocks", fact: "Depreciation", part: "End point" } },
  { id: "assets", name: "Asset base per passenger", measure: "Asset base", per: "passenger", unit: "$ per passenger", note: "Closing regulatory asset base by activity, from FY2019 (schedule 7); for this model, the priced end points' closing asset value.", model: { node: "building_blocks", fact: "Closing asset value", part: "End point" } },
  { id: "paxPerLanding", name: "Passengers per landing", measure: "Passengers", per: "landing", unit: "passengers per landing", note: "Passengers divided by passenger service landings (schedules 17a and 16a), by market.", model: null },
];

export const MODEL_SERIES = "This model";

/** Sums by key in exact decimals. */
function add(map: Map<string, Dec>, key: string, v: unknown) {
  if (v === null || v === undefined || String(v).trim() === "") return;
  map.set(key, (map.get(key) ?? new Exact(0)).plus(String(v)));
}
const key = (...parts: string[]) => JSON.stringify(parts);

/** The model's own figures for one version: passengers by FY and the measure's numerator by FY and part. */
export interface ModelFigures {
  passengers: Map<string, Dec>;
  values: Map<string, Dec>; // key(fy, part)
}

/** GRA-REF-002: the model's own airport for a measure and version, from its results, or null when it has no such figure. */
export function modelFigures(results: Readonly<Record<string, Table>>, version: string, m: ReferenceMeasure): ModelFigures | null {
  const avg = results.average_price;
  if (!m.model || !avg) return null;
  const passengers = new Map<string, Dec>();
  for (const r of avg.rows) if (String(r.Version) === version) add(passengers, String(r.FY), r.Passengers);
  if (!passengers.size) return null;
  const values = new Map<string, Dec>();
  const table = results[m.model.node];
  if (!table) return null;
  const priced = new Set(pricedEndPoints(results.prices));
  for (const r of table.rows) {
    if (String(r.Version) !== version) continue;
    const part = String(r[m.model.part] ?? "");
    if (m.model.node === "building_blocks" && priced.size && !priced.has(part)) continue;
    add(values, key(String(r.FY), m.modelTotalOnly ? MODEL_SERIES : part), r[m.model.fact]);
  }
  return { passengers, values };
}

/** The reference figures summed by key(airport, fy, part) for a measure, and passengers or landings by key(airport, fy). */
function referenceSums(rows: readonly ReferenceRow[], m: ReferenceMeasure) {
  const values = new Map<string, Dec>();
  const per = new Map<string, Dec>();
  const perMeasure = m.per === "passenger" ? "Passengers" : "Landings";
  for (const r of rows) {
    if (r.measure === m.measure) add(values, key(r.airport, r.fy, m.per === "landing" ? marketOf(r.part) : r.part), r.value);
    if (r.measure === perMeasure) add(per, key(r.airport, r.fy, ...(m.per === "landing" ? [marketOf(r.part)] : [])), r.value);
  }
  return { values, per };
}
/** Landings and passengers by market, so passengers per landing can be split the same way. */
const marketOf = (part: string) => (/^international/i.test(part) ? "International" : "Domestic");

/** The value per passenger ($000 to $) or per landing; null without a denominator. */
function ratio(value: Dec | undefined, per: Dec | undefined, m: ReferenceMeasure): Dec | null {
  if (!value || !per || per.isZero()) return null;
  return m.per === "passenger" ? value.times(1000).dividedBy(per) : value.dividedBy(per);
}
const show = (d: Dec | null) => (d === null ? null : d.toDecimalPlaces(4).toString());

/**
 * GRA-REF-003: one line per reference airport (all parts together) and one for the model's chosen version, by FY,
 * over every year either has. A year with no passengers (or landings) is a gap, never a zero.
 */
export function referenceTrend(rows: readonly ReferenceRow[], m: ReferenceMeasure, model: ModelFigures | null, airports: readonly string[]): ChartData {
  const { values, per } = referenceSums(rows, m);
  // Every part of an airport's year added up, and its passengers (or landings, over both markets).
  const sum = new Map<string, Dec>();
  const denom = new Map<string, Dec>();
  for (const [k, v] of values) {
    const [a, fy] = JSON.parse(k) as string[];
    add(sum, key(a!, fy!), v);
  }
  for (const [k, v] of per) {
    const [a, fy] = JSON.parse(k) as string[];
    add(denom, key(a!, fy!), v);
  }
  const lines = new Map<string, Map<string, Dec | null>>(airports.map((a) => [a, new Map()]));
  const years = new Set<string>();
  for (const [k, v] of sum) {
    const [a, fy] = JSON.parse(k) as [string, string];
    const line = lines.get(a);
    if (!line) continue;
    line.set(fy, ratio(v, denom.get(k), m));
    years.add(fy);
  }
  if (model) {
    const own = new Map<string, Dec>();
    for (const [k, v] of model.values) add(own, (JSON.parse(k) as string[])[0]!, v);
    const line = new Map<string, Dec | null>();
    for (const [fy, v] of own) {
      line.set(fy, ratio(v, model.passengers.get(fy), m));
      years.add(fy);
    }
    lines.set(MODEL_SERIES, line);
  }
  const categories = [...years].sort(naturalSort);
  return {
    categories,
    series: [...lines].map(([name, line]) => ({ name, group: name, values: categories.map((fy) => show(line.get(fy) ?? null)) })),
    seriesColumn: "Airport",
    unit: m.unit,
    aggregation: { kind: "ratio", acrossCategories: false, acrossSeries: false },
  };
}

/** The years the reference file holds for a measure, latest last. */
export function referenceYears(rows: readonly ReferenceRow[], m: ReferenceMeasure): string[] {
  return [...new Set(rows.filter((r) => r.measure === m.measure).map((r) => r.fy))].sort(naturalSort);
}

/**
 * GRA-REF-004: one stacked bar per reference airport for a year and one for the model in its own year, split by
 * part (activity or cost type for the airports, end point for the model), each part per passenger, so the bar's total
 * is the airport's whole figure per passenger.
 */
export function referenceSplit(rows: readonly ReferenceRow[], m: ReferenceMeasure, fy: string, model: ModelFigures | null, modelFy: string | null, airports: readonly string[]): ChartData {
  const { values, per } = referenceSums(rows, m);
  const categories = airports.map((a) => `${a} ${fy}`);
  const parts: string[] = [];
  const cell = new Map<string, Dec | null>();
  for (const a of airports) {
    for (const [k, v] of values) {
      const [ka, kf, part] = JSON.parse(k) as [string, string, string];
      if (ka !== a || kf !== fy) continue;
      if (!parts.includes(part)) parts.push(part);
      const denom = per.get(m.per === "landing" ? key(a, fy, part) : key(a, fy));
      cell.set(key(`${a} ${fy}`, part), ratio(v, denom, m));
    }
  }
  if (model && modelFy) {
    const cat = `${MODEL_SERIES} ${modelFy}`;
    categories.push(cat);
    for (const [k, v] of model.values) {
      const [kf, part] = JSON.parse(k) as [string, string];
      if (kf !== modelFy) continue;
      if (!parts.includes(part)) parts.push(part);
      cell.set(key(cat, part), ratio(v, model.passengers.get(modelFy), m));
    }
  }
  return {
    categories,
    series: parts.map((p) => ({ name: p, group: p, values: categories.map((c) => show(cell.get(key(c, p)) ?? null)) })),
    seriesColumn: "Part",
    unit: m.unit,
    // Parts of one airport share its passengers, so they add to its whole; airports are never added together.
    aggregation: { kind: "ratio", acrossCategories: false, acrossSeries: m.per === "passenger" },
  };
}
