/**
 * The Overview (UI-OVER-001 to 005): a quick read of pricing in three charts, with no text boxes. Passengers a year,
 * the infrastructure commissioned each year (additions to the asset base), and the price path per passenger for each
 * passenger category, with the years locked at the prices charged (CALC-PAST-001) drawn as one line and each
 * pricing's future prices after them. The primary pricings show by default and the secondary scenarios only when asked
 * for (CALC-PRICING-009). Everything is read from results the engine already gives: nothing is calculated afresh
 * beyond sums of them.
 */
import type { Table } from "../contracts/table.js";
import { categoryPriceData } from "../graphing/categoryPrices.js";
import { BACKGROUND_GREYS, SERIES, WARM_GREY } from "./theme.js";

type Results = Record<string, Table | undefined>;
type Row = Table["rows"][number];

/** The financial year a capex row's project is commissioned in: its commissioning date's, else the year it is spent. */
export function commissionedFY(r: Row, yearEndMonth: number): string {
  const m = /^(\d{4})-(\d{2})/.exec(String(r["Commissioning date"] ?? ""));
  return m ? `FY${Number(m[1]) + (Number(m[2]) > yearEndMonth ? 1 : 0)}` : String(r.FY);
}

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(String(v)));

/** A pricing (or, without a pricings file, a priced version) as the Overview draws it. */
export interface ShownPricing {
  name: string;
  /** base: the base case; set: a past (set) pricing or outturn; option: anything else. */
  kind: "base" | "option" | "set";
  primary: boolean;
  color: string;
  /** SVG dash pattern; empty for a solid line. */
  dash: string;
  width: number;
}

/** Colours for primary pricings that are not set, in order (navy first, the contrasting ochre second). */
const PRIMARY_COLOURS = [SERIES.navy, SERIES.ochre, SERIES.teal, SERIES.slate, SERIES.olive, SERIES.mauve];
const SECONDARY_COLOURS = [SERIES.slate, SERIES.lightTeal, SERIES.sand, SERIES.mauve, SERIES.olive, SERIES.teal];
const SET_COLOURS = [WARM_GREY, BACKGROUND_GREYS[0]!];

/**
 * UI-OVER-002: the priced versions the Overview can draw, primary first. Each version's kind comes from the versions
 * list's Status (pricings, CALC-PRICING-002) else its Role (Base case, Previous plan); whether it is primary from its
 * Show column (Primary or Secondary, any case) else its kind: the base case and set pricings are primary, options
 * secondary. With none primary, the first priced version is. Order: the base case, primary options, set pricings, then
 * the secondary ones, each group in the versions list's order (priced versions the list does not hold last).
 */
export function shownPricings(versions: Table | undefined, priced: readonly string[]): ShownPricing[] {
  const rows = versions?.rows ?? [];
  const listed = rows.map((r) => text(r.Version)).filter((v) => priced.includes(v));
  const order = [...listed, ...priced.filter((v) => !listed.includes(v))];
  const kindOf = (r: Row | undefined): ShownPricing["kind"] => {
    const status = text(r?.Status), role = text(r?.Role);
    if (status === "Base case" || (!status && role === "Base case")) return "base";
    if (status === "Set" || status === "Outturn" || (!status && role === "Previous plan")) return "set";
    return "option";
  };
  const items = order.map((name) => {
    const r = rows.find((x) => text(x.Version) === name);
    const kind = kindOf(r);
    const show = text(r?.Show).toLowerCase();
    return { name, kind, primary: show === "primary" ? true : show === "secondary" ? false : kind !== "option" };
  });
  if (items.length && !items.some((i) => i.primary)) items[0]!.primary = true;
  const rank = (i: (typeof items)[number]) => (!i.primary ? 3 : i.kind === "base" ? 0 : i.kind === "option" ? 1 : 2);
  const sorted = items.map((i, at) => ({ i, at })).sort((a, b) => rank(a.i) - rank(b.i) || a.at - b.at).map((x) => x.i);
  let p = 0, s = 0, g = 0;
  return sorted.map((i) => {
    if (!i.primary) return { ...i, color: SECONDARY_COLOURS[s++ % SECONDARY_COLOURS.length]!, dash: "3 3", width: 1.25 };
    if (i.kind === "set") return { ...i, color: SET_COLOURS[g++ % SET_COLOURS.length]!, dash: "6 4", width: 2 };
    return { ...i, color: PRIMARY_COLOURS[p++ % PRIMARY_COLOURS.length]!, dash: "", width: 2.5 };
  });
}

/** One line or set of bars: a value per year of the Overview's years, null where there is none. */
export interface OverviewSeries {
  name: string;
  values: (number | null)[];
}

export interface OverviewPeriod {
  name: string;
  first: string;
  last: string;
}

export interface OverviewPricePanel {
  category: string;
  /** The price charged in each locked year (the first pricing's, the same in every pricing), null elsewhere. */
  charged: (number | null)[];
  /** Each pricing's price from the last locked year on (so its line joins the charged line), null before. */
  series: OverviewSeries[];
}

export interface OverviewCharts {
  years: string[];
  periods: OverviewPeriod[];
  /** Years locked at the prices charged (CALC-PRC-012), in the first pricing's prices. */
  locked: string[];
  passengers: OverviewSeries[];
  /** Additions to the asset base a year, $000. */
  commissioned: OverviewSeries[];
  prices: OverviewPricePanel[];
}

/** Years shown before the first priced year, where passengers or additions are known. */
export const HISTORY_YEARS = 5;

const fyNumber = (fy: string) => {
  const m = /^FY(\d{4})$/.exec(fy);
  return m ? Number(m[1]) : null;
};

/** Sum a fact by version and FY. */
function sumBy(table: Table | undefined, fact: string, names: readonly string[]): Map<string, Map<string, number>> {
  const out = new Map<string, Map<string, number>>();
  for (const r of table?.rows ?? []) {
    const v = text(r.Version);
    if (!names.includes(v)) continue;
    const x = num(r[fact]);
    if (x === null || Number.isNaN(x)) continue;
    const fy = text(r.FY);
    const m = out.get(v) ?? new Map<string, number>();
    m.set(fy, (m.get(fy) ?? 0) + x);
    out.set(v, m);
  }
  return out;
}

/**
 * UI-OVER-003 and 004: the three charts for the given pricings (the first gives the periods and locked years). The years
 * run from up to HISTORY_YEARS before the first priced year (where passengers or additions are known) to the last priced
 * year, every year between, with the first pricing's periods (those of its average price per passenger, so a levy's own
 * periods are left out). Passengers are the traffic input's Passengers summed by year; commissioned is the asset
 * base's Additions summed by year; the price panels are the passenger categories of GRA-CAT-001. Null when none of the
 * pricings has prices.
 */
export function overviewCharts(results: Results, names: readonly string[]): OverviewCharts | null {
  const prices = results.prices;
  const priced = (prices?.rows ?? []).filter((r) => names.includes(text(r.Version)));
  const pricedYears = priced.map((r) => fyNumber(text(r.FY))).filter((y): y is number => y !== null);
  if (!pricedYears.length) return null;
  const first = Math.min(...pricedYears), last = Math.max(...pricedYears);
  const pax = sumBy(results["input:traffic"], "Passengers", names);
  const adds = sumBy(results.asset_totals, "Additions", names);
  const known = new Set([...pax.values(), ...adds.values()].flatMap((m) => [...m.keys()]).map(fyNumber).filter((y): y is number => y !== null));
  let from = first;
  while (from > first - HISTORY_YEARS && known.has(from - 1)) from--;
  const years: string[] = [];
  for (let y = from; y <= last; y++) years.push(`FY${y}`);
  const series = (m: Map<string, Map<string, number>>) => names.filter((n) => m.has(n)).map((n) => ({ name: n, values: years.map((fy) => m.get(n)!.get(fy) ?? null) }));

  // Periods and locked years from the first pricing that has prices.
  const lead = names.find((n) => priced.some((r) => text(r.Version) === n))!;
  const periods: OverviewPeriod[] = [];
  const locked = new Set<string>();
  const leadRows = priced.filter((x) => text(x.Version) === lead);
  for (const r of leadRows) if (text(r.Locked) === "Yes") locked.add(text(r.FY));
  // The average price's periods when there are passenger charges (a levy with its own periods is left out), else every charge's.
  const averages = (results.average_price?.rows ?? []).filter((r) => text(r.Version) === lead);
  for (const r of [...(averages.length ? averages : leadRows)].sort((a, b) => text(a.FY).localeCompare(text(b.FY)))) {
    const fy = text(r.FY), p = text(r.Period);
    if (!p) continue;
    const at = periods.find((x) => x.name === p);
    if (!at) periods.push({ name: p, first: fy, last: fy });
    else if (fy > at.last) at.last = fy;
    else if (fy < at.first) at.first = fy;
  }
  periods.sort((a, b) => a.first.localeCompare(b.first));
  // A year is locked only while every charge of the lead pricing is locked in it.
  for (const r of priced) if (text(r.Version) === lead && text(r.Locked) !== "Yes") locked.delete(text(r.FY));

  const cats = categoryPriceData(prices, results.published_charges, names);
  const lastLocked = [...locked].sort().at(-1) ?? null;
  const panels: OverviewPricePanel[] = (cats?.panels ?? []).map((p) => {
    const at = (s: { values: readonly (string | number | null)[] }, fy: string) => {
      const i = p.data.categories.indexOf(fy);
      return i < 0 ? null : num(s.values[i]);
    };
    const leadSeries = p.data.series.find((s) => s.name === lead) ?? p.data.series[0];
    return {
      category: p.category,
      charged: years.map((fy) => (leadSeries && locked.has(fy) ? at(leadSeries, fy) : null)),
      series: p.data.series.map((s) => ({ name: s.name, values: years.map((fy) => (locked.has(fy) && fy !== lastLocked ? null : at(s, fy))) })),
    };
  });
  return { years, periods, locked: years.filter((y) => locked.has(y)), passengers: series(pax), commissioned: series(adds), prices: panels };
}

/** Each period's total additions ($000) for one pricing's commissioned series. */
export function periodTotal(charts: OverviewCharts, series: OverviewSeries, period: OverviewPeriod): number {
  return charts.years.reduce((s, fy, i) => (fy >= period.first && fy <= period.last ? s + (series.values[i] ?? 0) : s), 0);
}
