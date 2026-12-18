/**
 * Benchmarks across airports (GRA-BENCH-001 to 004): public figures per passenger for other airports in one year,
 * beside the model's own airport, which is drawn in its own colour. Pure.
 *
 * The shipped set (Michael 2026-12-18) is New Zealand's three regulated airports from the Commerce Commission's
 * disclosure database (`docs/reference/comcom/reference-airports.csv`) and Australia's four monitored airports from the
 * ACCC's airport monitoring report (`docs/reference/accc/accc-airports.csv`). A loaded `benchmarks` input file adds
 * more (or replaces a shipped figure for the same airport, year, measure and part). No calculation node reads any of
 * them: they never change the model's numbers.
 */
import DecimalBase from "decimal.js";
import type { ChartData } from "../contracts/chart.js";
import type { Table } from "../contracts/table.js";
import { naturalSort } from "./aggregate.js";
import { MODEL_SERIES, modelFigures, REFERENCE_MEASURES, type ReferenceRow } from "./referenceAirports.js";

const Exact = DecimalBase.clone({ precision: 40, toExpNeg: -40, toExpPos: 40 });
type Dec = InstanceType<typeof Exact>;

/** One benchmark figure: already a value per unit (per passenger, a share, a count). */
export interface BenchmarkRow {
  airport: string;
  /** Financial year label, "FY2025". */
  year: string;
  measure: string;
  /** A part of the airport's figure (an activity, a market); "" for the whole. Parts of one airport add up. */
  part: string;
  value: string;
  /** The unit as the source gives it, e.g. "NZ$ per passenger". */
  unit: string;
  source: string;
}

/** The measures the shipped set holds, in the picker's order, and how the model gives each (if it can). */
export const BENCHMARK_MEASURES = [
  { name: "Aeronautical revenue per passenger", unit: "$ per passenger", note: "Revenue from airfield and terminal charges (New Zealand, schedule 17a) or all aeronautical revenue (Australia, ACCC); for this model, every charge's revenue." },
  { name: "Opex and depreciation per passenger", unit: "$ per passenger", note: "Operating costs and depreciation (New Zealand, schedule 7) or aeronautical operating expenses, which include depreciation (Australia, ACCC); for this model, the priced end points' opex and depreciation." },
  { name: "Asset base per passenger", unit: "$ per passenger", note: "Closing regulatory asset base (New Zealand) or aeronautical tangible non-current assets at book value (Australia, which leaves out revaluations since 2007-08); for this model, the priced end points' closing asset value." },
  { name: "Capex per passenger", unit: "$ per passenger", note: "Aeronautical asset additions (Australia, ACCC). New Zealand's disclosures are not in this set yet." },
  { name: "Passengers", unit: "million passengers", note: "Passengers a year by market; for this model, the priced passengers." },
  { name: "Passengers per aircraft movement", unit: "passengers per movement", note: "Passengers over aircraft movements (Australia, ACCC)." },
  { name: "Return on aeronautical assets", unit: "%", note: "Earnings before interest, tax and amortisation over aeronautical tangible non-current assets (Australia, ACCC)." },
] as const;

const NZ = "Commerce Commission information disclosure database";
const AU = "ACCC airport monitoring report 2024-25";
export const BENCHMARK_NAMES: Record<string, string> = {
  AKL: "Auckland", WLG: "Wellington", CHC: "Christchurch", BNE: "Brisbane", MEL: "Melbourne", PER: "Perth", SYD: "Sydney",
};
const CURRENCY: Record<string, string> = { AKL: "NZ$", WLG: "NZ$", CHC: "NZ$", BNE: "A$", MEL: "A$", PER: "A$", SYD: "A$" };

const key = (...p: string[]) => JSON.stringify(p);
function add(m: Map<string, Dec>, k: string, v: string | Dec) {
  m.set(k, (m.get(k) ?? new Exact(0)).plus(v.toString()));
}
const fix = (d: Dec, places = 4) => d.toDecimalPlaces(places).toString();

/** The New Zealand airports' benchmarks, worked out from the reference file's sums ($000, passengers). */
export function nzBenchmarks(rows: readonly ReferenceRow[]): BenchmarkRow[] {
  const pax = new Map<string, Dec>();
  const sums = new Map<string, Dec>();
  for (const r of rows) {
    if (r.measure === "Passengers") { add(pax, key(r.airport, r.fy), r.value); add(sums, key(r.airport, r.fy, "Passengers", r.part), r.value); }
    if (r.measure === "Revenue from charges") add(sums, key(r.airport, r.fy, BENCHMARK_MEASURES[0].name, r.part), r.value);
    if (r.measure === "Opex" || r.measure === "Depreciation") add(sums, key(r.airport, r.fy, BENCHMARK_MEASURES[1].name, r.part), r.value);
    if (r.measure === "Asset base") add(sums, key(r.airport, r.fy, BENCHMARK_MEASURES[2].name, r.part), r.value);
  }
  const out: BenchmarkRow[] = [];
  for (const [k, v] of sums) {
    const [airport, year, measure, part] = JSON.parse(k) as [string, string, string, string];
    const p = pax.get(key(airport, year));
    if (!p || p.isZero()) continue;
    const cur = CURRENCY[airport] ?? "$";
    out.push(measure === "Passengers"
      ? { airport, year, measure, part, value: fix(v.dividedBy(1e6)), unit: "million passengers", source: NZ }
      : { airport, year, measure, part, value: fix(v.times(1000).dividedBy(p)), unit: `${cur} per passenger`, source: NZ });
  }
  return out;
}

/** The Australian airports' benchmarks from the ACCC extract (Airport, FY, Measure, Value; $m and thousands). */
export function auBenchmarks(csv: string): BenchmarkRow[] {
  const lines = csv.split(/\r?\n/).filter((l) => l.trim());
  if (lines[0]?.trim() !== "Airport,FY,Measure,Value") throw new Error("ACCC benchmarks: expected the header Airport,FY,Measure,Value");
  const v = new Map<string, Dec>();
  for (const l of lines.slice(1)) {
    const m = /^([A-Z]{3}),(FY\d{4}),"([^"]+)",(-?[\d.]+)$/.exec(l.trim());
    if (!m) throw new Error(`ACCC benchmarks: cannot read "${l}"`);
    v.set(key(m[1]!, m[2]!, m[3]!), new Exact(m[4]!));
  }
  const out: BenchmarkRow[] = [];
  const airports = new Set([...v.keys()].map((k) => (JSON.parse(k) as string[])[0]!));
  const years = new Set([...v.keys()].map((k) => (JSON.parse(k) as string[])[1]!));
  for (const airport of airports) {
    for (const year of years) {
      const get = (m: string) => v.get(key(airport, year, m));
      const pax = get("Passengers ('000)");
      if (!pax || pax.isZero()) continue;
      const cur = `${CURRENCY[airport] ?? "$"} per passenger`;
      const per = (m: string, measure: string) => {
        const x = get(m);
        if (x) out.push({ airport, year, measure, part: "Aeronautical", value: fix(x.times(1e6).dividedBy(pax.times(1000))), unit: cur, source: AU });
      };
      per("Aeronautical revenue ($m)", BENCHMARK_MEASURES[0].name);
      per("Aeronautical operating expenses ($m)", BENCHMARK_MEASURES[1].name);
      per("Aeronautical total tangible non-current assets ($m)", BENCHMARK_MEASURES[2].name);
      per("Aeronautical asset additions ($m)", BENCHMARK_MEASURES[3].name);
      for (const [m, part] of [["Domestic Passengers ('000)", "Domestic"], ["International Passengers ('000)", "International"]] as const) {
        const x = get(m);
        if (x) out.push({ airport, year, measure: "Passengers", part, value: fix(x.dividedBy(1000)), unit: "million passengers", source: AU });
      }
      const moves = get("Aircraft movements ('000)");
      if (moves && !moves.isZero()) out.push({ airport, year, measure: BENCHMARK_MEASURES[5].name, part: "", value: fix(pax.dividedBy(moves), 2), unit: "passengers per movement", source: AU });
      const ret = get("Return on aeronautical assets (%)");
      if (ret) out.push({ airport, year, measure: BENCHMARK_MEASURES[6].name, part: "", value: fix(ret, 2), unit: "%", source: AU });
    }
  }
  return out;
}

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

/**
 * GRA-BENCH-001: a loaded `benchmarks` input (Airport, Year, Measure, Part, Value, and optional Unit and Source).
 * Year is a financial year ("FY2025" or 2025). A row with no airport, measure or year, or a value that is not a
 * number, is an error naming the row. Values are taken as given: already per passenger, a share or a count.
 */
export function readBenchmarks(t: Table | undefined): BenchmarkRow[] {
  if (!t) return [];
  return t.rows.map((r, i) => {
    const airport = text(r.Airport);
    const measure = text(r.Measure);
    const y = /^(?:FY)?\s*(\d{4})$/i.exec(text(r.Year));
    const value = text(r.Value);
    if (!airport || !measure || !y) throw new Error(`benchmarks row ${i + 1}: needs an Airport, a Measure and a Year such as FY2025`);
    if (!/^-?\d+(\.\d+)?$/.test(value)) throw new Error(`benchmarks row ${i + 1}: "${value}" is not a number`);
    return { airport, year: `FY${y[1]}`, measure, part: text(r.Part), value, unit: text(r.Unit), source: text(r.Source) || "Loaded benchmarks file" };
  });
}

/** The shipped set and a loaded file together: a loaded row replaces a shipped one for the same airport, year, measure and part. */
export function allBenchmarks(shipped: readonly BenchmarkRow[], loaded: readonly BenchmarkRow[]): BenchmarkRow[] {
  const seen = new Set(loaded.map((r) => key(r.airport, r.year, r.measure, r.part)));
  return [...shipped.filter((r) => !seen.has(key(r.airport, r.year, r.measure, r.part))), ...loaded];
}

/** The measures held, the shipped ones in their order first, and the years a measure has, latest last. */
export function benchmarkMeasures(rows: readonly BenchmarkRow[]): string[] {
  const own = [...new Set(rows.map((r) => r.measure))];
  return [...BENCHMARK_MEASURES.map((m) => m.name as string).filter((m) => own.includes(m)), ...own.filter((m) => !BENCHMARK_MEASURES.some((b) => b.name === m)).sort()];
}
export function benchmarkYears(rows: readonly BenchmarkRow[], measure: string): string[] {
  return [...new Set(rows.filter((r) => r.measure === measure).map((r) => r.year))].sort(naturalSort);
}

/**
 * GRA-BENCH-002: the model's own figure for a benchmark measure and version, by FY (and part, the priced end point,
 * or "" for a whole): revenue, opex with depreciation and asset base per passenger from the results as on Other
 * airports (GRA-REF-002), and passengers in millions. Null for a measure the model has no figure for.
 */
export function modelBenchmark(results: Readonly<Record<string, Table>>, version: string, measure: string): Map<string, Map<string, Dec>> | null {
  const byId = (id: string) => REFERENCE_MEASURES.find((m) => m.id === id)!;
  const ids = measure === BENCHMARK_MEASURES[0].name ? ["charges"] : measure === BENCHMARK_MEASURES[1].name ? ["opex", "depreciation"] : measure === BENCHMARK_MEASURES[2].name ? ["assets"] : measure === "Passengers" ? [] : null;
  if (ids === null) return null;
  const out = new Map<string, Map<string, Dec>>();
  const put = (fy: string, part: string, v: Dec) => {
    const m = out.get(fy) ?? new Map<string, Dec>();
    m.set(part, (m.get(part) ?? new Exact(0)).plus(v.toString()));
    out.set(fy, m);
  };
  if (!ids.length) {
    for (const r of results.average_price?.rows ?? []) if (String(r.Version) === version && r.Passengers !== null && r.Passengers !== undefined) put(String(r.FY), "", new Exact(String(r.Passengers)).dividedBy(1e6));
    return out.size ? out : null;
  }
  for (const id of ids) {
    const f = modelFigures(results, version, byId(id));
    if (!f) return null;
    for (const [k, v] of f.values) {
      const [fy, part] = JSON.parse(k) as [string, string];
      const p = f.passengers.get(fy);
      if (p && !p.isZero()) put(fy, part, v.times(1000).dividedBy(p));
    }
  }
  return out.size ? out : null;
}

/**
 * GRA-BENCH-003: one bar per airport with a figure for the measure in the year, its parts stacked, largest total
 * first, then the model in its own chosen year as one series of its own ("This model"), so it stands out in its own
 * colour. Each airport is labelled with its name and the currency its figures are in.
 */
export function benchmarkYear(rows: readonly BenchmarkRow[], measure: string, year: string, model: Map<string, Map<string, Dec>> | null, modelYear: string | null): ChartData {
  const mine = rows.filter((r) => r.measure === measure && r.year === year);
  const totals = new Map<string, Dec>();
  for (const r of mine) add(totals, r.airport, r.value);
  const airports = [...totals.keys()].sort((a, b) => totals.get(b)!.comparedTo(totals.get(a)!) || a.localeCompare(b));
  const label = (a: string) => {
    const unit = mine.find((r) => r.airport === a)?.unit ?? "";
    const cur = /^(NZ\$|A\$|US\$|£|€)/.exec(unit)?.[1];
    return `${BENCHMARK_NAMES[a] ?? a}${cur ? ` (${cur})` : ""}`;
  };
  const categories = airports.map(label);
  const parts = [...new Set(mine.map((r) => r.part || measure))];
  const cell = new Map<string, string>();
  for (const r of mine) cell.set(key(label(r.airport), r.part || measure), new Exact(cell.get(key(label(r.airport), r.part || measure)) ?? 0).plus(r.value).toString());
  const series = parts.map((p) => ({ name: p, group: p, values: categories.map((c) => cell.get(key(c, p)) ?? null) }));
  const own = model && modelYear ? model.get(modelYear) : undefined;
  if (own) {
    const cat = `${MODEL_SERIES} ${modelYear}`;
    categories.push(cat);
    for (const s of series) s.values.push(null);
    let total = new Exact(0);
    for (const v of own.values()) total = total.plus(v);
    series.push({ name: MODEL_SERIES, group: MODEL_SERIES, values: [...categories.slice(0, -1).map(() => null), fix(total)] });
  }
  const unit = BENCHMARK_MEASURES.find((m) => m.name === measure)?.unit ?? mine[0]?.unit ?? "";
  return { categories, series, seriesColumn: "Part", unit, aggregation: { kind: "ratio", acrossCategories: false, acrossSeries: true } };
}

/** GRA-BENCH-004: the sources behind a year's bars, one line each, for the note under the chart. */
export function benchmarkSources(rows: readonly BenchmarkRow[], measure: string, year: string): string[] {
  return [...new Set(rows.filter((r) => r.measure === measure && r.year === year).map((r) => r.source))];
}
