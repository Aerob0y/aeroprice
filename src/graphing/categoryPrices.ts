/**
 * Price per passenger by category across runs (GRA-CAT-001 to 003): for each passenger category, the charge a
 * passenger of that category pays by year, one line per version (run), one small panel per category, and a table of
 * each category's price in the first year of each pricing period. A category is a published charge on a passenger
 * basis (so a published charge that adds an airfield and a terminal passenger charge gives their sum); without one, each
 * passenger charge is its own category. Pure, so the figures can be tested.
 */
import type { ChartData } from "../contracts/chart.js";
import type { Table } from "../contracts/table.js";
import DecimalBase from "decimal.js";
import { naturalSort } from "./aggregate.js";

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
export const PASSENGER_BASIS = "Passengers";

/** Where the categories come from: published charges on a passenger basis, else the passenger charges themselves. */
export type CategorySource = "published" | "charges";

export interface CategoryPanel {
  category: string;
  /** One line per version, in the order given; a version with no price for the category is left out. */
  data: ChartData;
}

export interface CategoryPrices {
  source: CategorySource;
  panels: CategoryPanel[];
}

/** The rows that give each category's price: `[category, version, FY, price]`. */
function categoryRows(prices: Table | undefined, published: Table | undefined): { source: CategorySource; rows: [string, string, string, string][] } | null {
  const pub = (published?.rows ?? []).filter((r) => text(r.Basis) === PASSENGER_BASIS);
  if (pub.length) return { source: "published", rows: pub.map((r) => [text(r["Published charge"]), text(r.Version), text(r.FY), text(r.Price)]) };
  const own = (prices?.rows ?? []).filter((r) => text(r.Basis) === PASSENGER_BASIS);
  if (own.length) return { source: "charges", rows: own.map((r) => [text(r.Charge), text(r.Version), text(r.FY), text(r.Price)]) };
  return null;
}

/**
 * GRA-CAT-001: one panel per passenger category (natural order), each a line per version in `versions` that prices it,
 * by FY over every year any of those versions prices it; a year a version does not price is a gap. Null with no
 * passenger categories. Series carry their version so the first version is drawn solid and the rest dashed (GRA-005).
 */
export function categoryPriceData(prices: Table | undefined, published: Table | undefined, versions: readonly string[]): CategoryPrices | null {
  const found = categoryRows(prices, published);
  if (!found || !versions.length) return null;
  const price = new Map<string, string>();
  const years = new Map<string, Set<string>>();
  for (const [cat, version, fy, p] of found.rows) {
    if (!versions.includes(version)) continue;
    price.set(JSON.stringify([cat, version, fy]), p);
    const y = years.get(cat) ?? new Set<string>();
    y.add(fy);
    years.set(cat, y);
  }
  const panels = [...years.keys()].sort(naturalSort).map((category) => {
    const fys = [...years.get(category)!].sort(naturalSort);
    const series = versions
      .map((v) => ({ name: v, group: v, version: v, values: fys.map((fy) => price.get(JSON.stringify([category, v, fy])) ?? null) }))
      .filter((s) => s.values.some((x) => x !== null));
    const shown = series.map((s) => s.name);
    const data: ChartData = {
      categories: fys,
      series,
      seriesColumn: "Version",
      versions: { list: shown, primary: shown[0]! },
      domain: { groups: [...versions], versions: [...versions] },
      unit: "$ per passenger",
      aggregation: { kind: "none", acrossCategories: false, acrossSeries: false },
    };
    return { category, data };
  });
  return panels.length ? { source: found.source, panels } : null;
}

/** The first year of each pricing period of `version` in the prices result, in time order. */
export function periodFirstYears(prices: Table | undefined, version: string): { period: string; at: string }[] {
  const first = new Map<string, string>();
  for (const r of prices?.rows ?? []) {
    if (text(r.Version) !== version || !text(r.Period)) continue;
    const p = text(r.Period), fy = text(r.FY);
    const cur = first.get(p);
    if (cur === undefined || naturalSort(fy, cur) < 0) first.set(p, fy);
  }
  return [...first].map(([period, at]) => ({ period, at })).sort((a, b) => naturalSort(a.at, b.at));
}

/** The same periods with the last year priced in each, so a period's shading stops where its prices do. */
export function periodSpans(prices: Table | undefined, version: string): { period: string; at: string; to: string }[] {
  const own = (prices?.rows ?? []).filter((r) => text(r.Version) === version);
  return periodFirstYears(prices, version).map((p) => ({ ...p, to: own.filter((r) => text(r.Period) === p.period).reduce((last, r) => (naturalSort(text(r.FY), last) > 0 ? text(r.FY) : last), p.at) }));
}

export interface CategoryFirstYears {
  /** The chosen version's pricing periods and their first years: the table's columns. */
  periods: { period: string; at: string }[];
  /** One line per category and version, the price in each period's first year (null where it has none). */
  lines: { category: string; version: string; values: (string | null)[] }[];
}

/**
 * GRA-CAT-002: each category's price in the first year of each pricing period of the first version in `versions`,
 * one line per category and version (categories in natural order, versions in the order given), taken from the same
 * figures the panels draw, so every version is read at the same years.
 */
export function categoryFirstYears(prices: Table | undefined, published: Table | undefined, versions: readonly string[]): CategoryFirstYears | null {
  const data = categoryPriceData(prices, published, versions);
  if (!data) return null;
  const periods = periodFirstYears(prices, versions[0]!);
  const lines = data.panels.flatMap((p) =>
    p.data.series.map((s) => ({
      category: p.category,
      version: s.name,
      values: periods.map(({ at }) => {
        const i = p.data.categories.indexOf(at);
        return i < 0 ? null : (s.values[i] ?? null);
      }),
    })),
  );
  return { periods, lines };
}

/**
 * GRA-CAT-004: each category's price in the first year of one pricing period of the first version in `versions`, as
 * bars side by side: one bar group per category (natural order), one bar per version (in the order given), from the
 * same figures as the table (GRA-CAT-002). Null with no categories or no such period.
 */
export function categoryBars(prices: Table | undefined, published: Table | undefined, versions: readonly string[], period: string): ChartData | null {
  const table = categoryFirstYears(prices, published, versions);
  const at = table?.periods.findIndex((p) => p.period === period) ?? -1;
  if (!table || at < 0) return null;
  const categories = [...new Set(table.lines.map((l) => l.category))];
  const names = versions.filter((v) => table.lines.some((l) => l.version === v));
  const series = names.map((v) => ({ name: v, values: categories.map((c) => table.lines.find((l) => l.category === c && l.version === v)?.values[at] ?? null) }));
  return { categories, series, seriesColumn: "Version", unit: "$ per passenger" };
}

/** One part of a category's price: a charge, or a group of its charges (GRA-CAT-005). */
export interface CategoryPart {
  name: string;
  charges: { charge: string; price: string }[];
  /** The part's price, exact: the sum of its charges'. */
  price: string;
}

export interface CategoryStack {
  /** One per category, natural order: its parts (by group when groups are given) and its total, exact. */
  categories: { category: string; parts: CategoryPart[]; total: string }[];
  /** Whether the parts are groups (charge_groups was given) or single charges. */
  grouped: boolean;
}

const Exact = DecimalBase.clone({ precision: 80, toExpNeg: -80, toExpPos: 80 });
const addExact = (a: string, b: string): string => new Exact(a).plus(b).toString();

/**
 * GRA-CAT-005: each passenger category's price in one version and year as the sum of its charges (the published
 * charge's components, or the charge itself), grouped by the charges' Group when `groups` (charge_groups) is given.
 * The parts add exactly to the category's price. Null with no passenger categories priced that year.
 */
export function categoryStack(prices: Table | undefined, published: Table | undefined, groups: Table | undefined, version: string, fy: string): CategoryStack | null {
  const priceOf = new Map<string, string>();
  for (const r of prices?.rows ?? []) if (text(r.Version) === version && text(r.FY) === fy) priceOf.set(text(r.Charge), text(r.Price));
  const groupOf = new Map((groups?.rows ?? []).map((r) => [text(r.Charge), text(r.Group)]));
  const pub = (published?.rows ?? []).filter((r) => text(r.Basis) === PASSENGER_BASIS && text(r.Version) === version && text(r.FY) === fy);
  const lists: [string, string[]][] = pub.length
    ? pub.map((r) => [text(r["Published charge"]), text(r.Components).split(" + ").filter(Boolean)])
    : (prices?.rows ?? []).filter((r) => text(r.Basis) === PASSENGER_BASIS && text(r.Version) === version && text(r.FY) === fy).map((r) => [text(r.Charge), [text(r.Charge)]]);
  if (!lists.length) return null;
  const grouped = !!groups;
  const categories = [...new Set(lists.map(([c]) => c))].sort(naturalSort).map((category) => {
    const charges = lists.find(([c]) => c === category)![1];
    const parts: CategoryPart[] = [];
    for (const charge of charges) {
      const price = priceOf.get(charge) ?? "0";
      const name = grouped ? (groupOf.get(charge) ?? charge) : charge;
      const part = parts.find((p) => p.name === name);
      if (part) {
        part.charges.push({ charge, price });
        part.price = addExact(part.price, price);
      } else parts.push({ name, charges: [{ charge, price }], price });
    }
    return { category, parts, total: parts.reduce((t, p) => addExact(t, p.price), "0") };
  });
  return { categories, grouped };
}

/**
 * GRA-CAT-005: the stack as a chart: one bar per category, one stacked series per part name (groups in the order
 * first met, or charges), each the part's price; a category without that part has none.
 */
export function categoryStackChart(stack: CategoryStack): ChartData {
  const names = [...new Set(stack.categories.flatMap((c) => c.parts.map((p) => p.name)))];
  return {
    categories: stack.categories.map((c) => c.category),
    series: names.map((name) => ({ name, values: stack.categories.map((c) => c.parts.find((p) => p.name === name)?.price ?? null) })),
    seriesColumn: stack.grouped ? "Group" : "Charge",
    unit: "$ per passenger",
  };
}
