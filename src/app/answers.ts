/**
 * One-line answers and the chain strip (UI-STORY-010, UI-CHAIN-001): a plain sentence under each story question, drawn
 * from the results (growth a year, the largest project), and the asset base, revenue required and price per passenger
 * for the chosen version's first pricing period, shown under the tab row as the pricing explainer repeats on each slide.
 * Pure: sums and ratios of result tables in Decimal, formatted without the browser's locale.
 */
import type { Table } from "../contracts/table.js";
import { Decimal } from "../calc/decimal.js";
import { naturalSort } from "../graphing/aggregate.js";
import { pricedEndPoints, type VersionPick } from "../graphing/views.js";
import type { StepChart } from "./story.js";

type Results = Readonly<Record<string, Table>>;
type Row = Table["rows"][number];

const dec = (v: unknown) => {
  try {
    return v === null || v === undefined || v === "" ? new Decimal(0) : new Decimal(String(v));
  } catch {
    return new Decimal(0);
  }
};

/** Thousands separators on a fixed-point string, without the locale. */
function group(fixed: string): string {
  const [whole, frac] = fixed.split(".");
  const sign = whole!.startsWith("-") ? "-" : "";
  const digits = whole!.replace("-", "").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${sign}${digits}${frac !== undefined ? `.${frac}` : ""}`;
}

/** Money held in thousands ($000): "$8.8m", "$1.25bn", "$950k". */
export function money000(v: Decimal): string {
  const a = v.abs();
  const sign = v.isNeg() && !a.isZero() ? "-" : "";
  if (a.gte(1_000_000)) return `${sign}$${a.div(1_000_000).toFixed(2)}bn`;
  if (a.gte(1_000)) return `${sign}$${group(a.div(1_000).toFixed(1))}m`;
  return `${sign}$${a.toFixed(0)}k`;
}

/** A count: "2.78 million", "41.2 thousand", "950". */
export function count(v: Decimal): string {
  const a = v.abs();
  if (a.gte(1_000_000)) return `${v.div(1_000_000).toFixed(2)} million`;
  if (a.gte(10_000)) return `${v.div(1_000).toFixed(1)} thousand`;
  return group(v.toFixed(0));
}

/** Dollars per unit: "$3.08". */
export const dollars = (v: Decimal) => `${v.isNeg() ? "-" : ""}$${v.abs().toFixed(2)}`;

/** A ratio as a percent, one decimal: "2.4%". */
export const percent = (v: Decimal) => `${v.times(100).toFixed(1)}%`;

/** Compound growth a year between two values `years` apart; null when it cannot be worked out. */
export function growthAYear(from: Decimal, to: Decimal, years: number): Decimal | null {
  if (years < 1 || from.lte(0) || to.lte(0)) return null;
  return to.div(from).pow(new Decimal(1).div(years)).minus(1);
}

const fyNumber = (fy: string) => {
  const m = /(\d{4})/.exec(fy);
  return m ? Number(m[1]) : null;
};

/** Years between two FY labels, else the count of steps between them in `fys`. */
function yearsBetween(fys: string[], a: string, b: string): number {
  const x = fyNumber(a), y = fyNumber(b);
  return x !== null && y !== null ? y - x : fys.indexOf(b) - fys.indexOf(a);
}

const rowsOf = (t: Table | undefined, version: string, keep: (r: Row) => boolean = () => true) =>
  t ? t.rows.filter((r) => String(r.Version ?? "") === version && keep(r)) : [];

/** Sum a measure by FY, in FY order. */
function byFy(rows: Row[], measure: string): Map<string, Decimal> {
  const m = new Map<string, Decimal>();
  for (const r of rows) {
    const fy = String(r.FY ?? "");
    if (!fy) continue;
    m.set(fy, (m.get(fy) ?? new Decimal(0)).plus(dec(r[measure])));
  }
  return new Map([...m].sort((a, b) => naturalSort(a[0], b[0])));
}

/** Sum a measure by a column, largest first. */
function byColumn(rows: Row[], column: string, measure: string): [string, Decimal][] {
  const m = new Map<string, Decimal>();
  for (const r of rows) {
    const k = String(r[column] ?? "");
    m.set(k, (m.get(k) ?? new Decimal(0)).plus(dec(r[measure])));
  }
  return [...m].sort((a, b) => b[1].cmp(a[1]) || naturalSort(a[0], b[0]));
}

const total = (rows: Row[], measure: string) => rows.reduce((s, r) => s.plus(dec(r[measure])), new Decimal(0));

/** "X grow(s) from A in FYa to B in FYb, g a year." */
function growthSentence(subject: string, series: Map<string, Decimal>, fmt: (d: Decimal) => string, plural = false): string | null {
  const fys = [...series.keys()];
  if (fys.length < 2) return null;
  const a = fys[0]!, b = fys.at(-1)!;
  const from = series.get(a)!, to = series.get(b)!;
  const g = growthAYear(from, to, yearsBetween(fys, a, b));
  const verb = to.gte(from) ? (plural ? "grow" : "grows") : (plural ? "fall" : "falls");
  const rate = g ? `, ${percent(g.abs())} a year` : "";
  return `${subject} ${verb} from ${fmt(from)} in ${a} to ${fmt(to)} in ${b}${rate}.`;
}

/** "Base has 1.2% more passengers than Board over FYa to FYb." over the years both have. */
function versusSentence(t: Table | undefined, pick: VersionPick, measure: string, noun: string, fmt: ((d: Decimal) => string) | null, keep?: (r: Row) => boolean): string | null {
  if (!pick.baseline || pick.baseline === pick.version) return null;
  const a = byFy(rowsOf(t, pick.version, keep), measure), b = byFy(rowsOf(t, pick.baseline, keep), measure);
  const fys = [...a.keys()].filter((fy) => b.has(fy));
  if (!fys.length) return null;
  const x = fys.reduce((s, fy) => s.plus(a.get(fy)!), new Decimal(0));
  const y = fys.reduce((s, fy) => s.plus(b.get(fy)!), new Decimal(0));
  const span = fys.length > 1 ? `over ${fys[0]} to ${fys.at(-1)}` : `in ${fys[0]}`;
  if (x.eq(y)) return `${pick.version} has the same ${noun} as ${pick.baseline} ${span}.`;
  const diff = x.minus(y);
  const more = diff.isPos() ? "more" : "less";
  const size = fmt ? fmt(diff.abs()) : y.isZero() ? null : percent(diff.abs().div(y));
  return size ? `${pick.version} has ${size} ${more} ${noun} than ${pick.baseline} ${span}.` : null;
}

/** The first pricing period of a version in `average_price`, with its years in order. */
function firstPeriod(results: Results, version: string): { period: string; fys: string[] } | null {
  const rows = rowsOf(results.average_price, version).filter((r) => r.Period !== null && r.Period !== undefined);
  if (!rows.length) return null;
  const sorted = [...rows].sort((a, b) => naturalSort(String(a.FY), String(b.FY)));
  const period = String(sorted[0]!.Period);
  return { period, fys: [...new Set(sorted.filter((r) => String(r.Period) === period).map((r) => String(r.FY)))] };
}

/** The chain strip's figures (UI-CHAIN-001) for a version's first pricing period; null without prices. */
export interface ChainFigures {
  version: string;
  period: string;
  from: string;
  to: string;
  /** Priced asset base at the period start, $000. */
  assetBase: Decimal;
  /** Revenue required over the period from the priced end points, $000. */
  revenue: Decimal;
  /** Revenue over passengers across the period, $ per passenger. */
  perPassenger: Decimal;
}

export function chainFigures(results: Results, version: string): ChainFigures | null {
  const p = firstPeriod(results, version);
  if (!p) return null;
  const priced = new Set(pricedEndPoints(results.prices));
  const inPeriod = (r: Row) => p.fys.includes(String(r.FY)) && priced.has(String(r["End point"] ?? ""));
  const blocks = rowsOf(results.building_blocks, version, inPeriod);
  const assetBase = total(blocks.filter((r) => String(r.FY) === p.fys[0]), "Opening asset value");
  const revenue = total(blocks, "Revenue requirement");
  const avg = rowsOf(results.average_price, version, (r) => String(r.Period) === p.period);
  const pax = total(avg, "Passengers");
  const perPassenger = pax.isZero() ? new Decimal(0) : total(avg, "Revenue").times(1000).div(pax);
  return { version, period: p.period, from: p.fys[0]!, to: p.fys.at(-1)!, assetBase, revenue, perPassenger };
}

/** The strip's three figures as text, in chain order, with the story step each opens. */
export function chainStrip(f: ChainFigures): { label: string; value: string; tab: string }[] {
  return [
    { label: "Asset base", value: money000(f.assetBase), tab: "st:assets:2" },
    { label: "Revenue required", value: money000(f.revenue), tab: "st:revenue:1" },
    { label: "Per passenger", value: dollars(f.perPassenger), tab: "st:prices:2" },
  ];
}

/** The strip shows on the model's chart pages (Overview, How it works, story steps, Explore, Key charts, What-if), not on the landing, About, Data, Settings or Audit pages. */
export function showsChainStrip(tab: string): boolean {
  return ["overview", "flow", "keycharts", "whatif"].includes(tab) || tab.startsWith("st:") || tab.startsWith("ds:");
}

/** The strip's heading: "Base · PSE4, FY2028 to FY2032". */
export function chainHeading(f: ChainFigures): string {
  return f.from === f.to ? `${f.version} · ${f.period}, ${f.from}` : `${f.version} · ${f.period}, ${f.from} to ${f.to}`;
}

/** The priced asset base from the start of its first year to the end of its last. */
function assetBaseSentence(results: Results, version: string): string | null {
  const priced = new Set(pricedEndPoints(results.prices));
  const rows = rowsOf(results.building_blocks, version, (r) => priced.has(String(r["End point"] ?? "")));
  const closing = byFy(rows, "Closing asset value");
  const fys = [...closing.keys()];
  if (!fys.length) return null;
  const a = fys[0]!, b = fys.at(-1)!;
  const from = total(rows.filter((r) => String(r.FY) === a), "Opening asset value"), to = closing.get(b)!;
  const g = growthAYear(from, to, yearsBetween(fys, a, b) + 1);
  const rate = g ? `, ${percent(g.abs())} a year` : "";
  return `The priced asset base ${to.gte(from) ? "grows" : "falls"} from ${money000(from)} at the start of ${a} to ${money000(to)} at the end of ${b}${rate}.`;
}

/** Average price per passenger by FY for a version. */
const averagePrice = (results: Results, version: string) => {
  const m = new Map<string, Decimal>();
  for (const r of rowsOf(results.average_price, version)) m.set(String(r.FY), dec(r["Average price"]));
  return new Map([...m].sort((a, b) => naturalSort(a[0], b[0])));
};

/** The average price in the last year against the compared-with version's. */
function priceVersus(results: Results, pick: VersionPick): string | null {
  if (!pick.baseline || pick.baseline === pick.version) return null;
  const a = averagePrice(results, pick.version), b = averagePrice(results, pick.baseline);
  const fy = [...a.keys()].filter((k) => b.has(k)).at(-1);
  if (!fy) return null;
  const x = a.get(fy)!, y = b.get(fy)!;
  if (x.eq(y)) return `In ${fy} ${pick.version}'s average price per passenger is the same as ${pick.baseline}'s, ${dollars(x)}.`;
  const d = x.minus(y);
  const rel = y.isZero() ? "" : ` (${percent(d.abs().div(y))})`;
  return `In ${fy} ${pick.version}'s average price per passenger is ${dollars(x)}, ${dollars(d.abs())}${rel} ${d.isPos() ? "above" : "below"} ${pick.baseline}'s.`;
}

/**
 * The one-line answer under a story step's question (UI-STORY-010), or null where the step has none (decision steps,
 * calculators, what-ifs) or the results to answer it are missing.
 */
export function stepAnswer(chart: StepChart, results: Results, pick: VersionPick): string | null {
  const v = pick.version;
  const traffic = results["input:traffic"];
  const key = chart.kind === "view" ? chart.name : chart.kind === "preset" ? chart.preset : null;
  switch (key) {
    case "passengersByMarket":
      return growthSentence("Passengers", byFy(rowsOf(traffic, v), "Passengers"), count, true);
    case "movementsByMarket":
      return growthSentence("Aircraft movements", byFy(rowsOf(traffic, v), "Movements"), count, true);
    case "movementsByAircraft": {
      const rows = rowsOf(traffic, v);
      const last = [...byFy(rows, "Movements").keys()].at(-1);
      if (!last) return null;
      const inLast = rows.filter((r) => String(r.FY) === last);
      const [top] = byColumn(inLast, "Aircraft", "Movements");
      const all = total(inLast, "Movements");
      return top && !all.isZero() ? `${top[0]} aircraft make ${percent(top[1].div(all))} of movements in ${last}.` : null;
    }
    case "forecastsCompared": {
      const last = [...byFy(rowsOf(traffic, v), "Passengers").keys()].at(-1);
      if (!traffic || !last) return null;
      const each = byColumn(traffic.rows.filter((r) => String(r.FY) === last), "Version", "Passengers");
      if (each.length < 2) return null;
      const hi = each[0]!, lo = each.at(-1)!;
      return `In ${last} the forecasts run from ${count(lo[1])} passengers (${lo[0]}) to ${count(hi[1])} (${hi[0]}).`;
    }
    case "trafficChange":
      return versusSentence(traffic, pick, "Passengers", "passengers", null);
    case "opexByDivision":
      return growthSentence("Opex", byFy(rowsOf(results.opex_forecast, v), "Amount"), money000);
    case "opexShare": {
      const rows = rowsOf(results.opex_share, v);
      const last = [...byFy(rows, "Total opex").keys()].at(-1);
      if (!last) return null;
      const inLast = rows.filter((r) => String(r.FY) === last);
      const all = total(inLast, "Total opex");
      return all.isZero() ? null : `Airlines pay for ${percent(total(inLast, "Priced opex").div(all))} of opex in ${last}.`;
    }
    case "opexBridge":
      return versusSentence(results.opex_forecast, pick, "Amount", "opex", money000);
    case "capexByGroup": {
      const rows = rowsOf(results["input:capex"], v);
      const fys = [...byFy(rows, "Amount").keys()];
      const [top] = byColumn(rows, "Group", "Amount");
      if (!top || !fys.length) return null;
      const span = fys.length > 1 ? `over ${fys[0]} to ${fys.at(-1)}` : `in ${fys[0]}`;
      return `${money000(total(rows, "Amount"))} of capex ${span}, the most in ${top[0]} (${money000(top[1])}).`;
    }
    case "capexByProject": {
      const [top] = byColumn(rowsOf(results["input:capex"], v), "Project", "Amount");
      return top ? `The largest project is ${top[0]}, ${money000(top[1])}.` : null;
    }
    case "capexMoved":
      return versusSentence(results["input:capex"], pick, "Amount", "capex", money000);
    case "assetClasses":
    case "assetRoll":
      return assetBaseSentence(results, v);
    case "requiredRevenue": {
      const priced = new Set(pricedEndPoints(results.prices));
      const rows = rowsOf(results.building_blocks, v, (r) => priced.has(String(r["End point"] ?? "")));
      const line = growthSentence("Revenue required", byFy(rows, "Revenue requirement"), money000);
      const req = total(rows, "Revenue requirement");
      if (!line || req.lte(0)) return line;
      const parts = ["Opex", "Depreciation", "Return on capital", "Tax"].map((b) => [b, total(rows, b)] as const).sort((a, b) => b[1].cmp(a[1]));
      const [name, amount] = parts[0]!;
      return `${line.slice(0, -1)}; ${name.toLowerCase()} is the largest part, ${percent(amount.div(req))}.`;
    }
    case "revenueBilled": {
      const rows = rowsOf(results.prices, v);
      const fys = [...byFy(rows, "Revenue").keys()];
      return fys.length ? `The charges bill ${money000(total(rows, "Revenue"))} over ${fys[0]} to ${fys.at(-1)}.` : null;
    }
    case "pricePath":
    case "averagePrice":
      return growthSentence("The average price per passenger", averagePrice(results, v), dollars);
    case "pricesInYear":
    case "scenarioComparison":
    case "priceBridge":
      return priceVersus(results, pick);
    default:
      return null;
  }
}
