/**
 * Where every page sits (UI-NEXT-002, UI-SITE-001 to 003), and the figures behind Home, the price effect card and the tilt
 * and wash-ups page: what can be tested without a browser.
 */
import type { RunMix } from "../contracts/run.js";
import type { ModelState } from "../contracts/state.js";
import type { Table } from "../contracts/table.js";
import type { HomeChartId } from "./home.js";
import { overviewCharts } from "./overview.js";
import { parseStoryTab, storyTab, topicOf, type ScreenPage, type TopicId } from "./story.js";
import { swapLines, swapMix } from "./versionSwap.js";

export type NextPage = ScreenPage | "home" | "sitemap" | "tilt" | "tiltdep" | "audit";
export type PlaceId = "home" | "traffic" | "costs" | "assets" | "pricing" | "results" | "compare" | "pack";

/** One page inside a place: a story tab or another page, under the name its button carries. */
export type PlaceItem = { name: string } & ({ kind: "topic"; id: TopicId; part?: TopicPart } | { kind: "page"; page: NextPage });

/** One of the pages a topic is split into (UI-NEXT-020): the story steps that open it, its charts in the order of its bar. */
export interface TopicPart {
  steps: readonly number[];
  holds: (fact: string | null) => boolean;
}
const isPassengers = (f: string | null) => !f || /passenger|\bpax\b/i.test(f), isMovements = (f: string | null) => !!f && /movement/i.test(f);
/** Traffic's pages: who flies, how many aircraft, and the units the charges are set on (their volumes, and what is weighed). */
const TRAFFIC: Readonly<Record<"passengers" | "movements" | "units", TopicPart>> = {
  passengers: { steps: [1, 2], holds: isPassengers },
  movements: { steps: [4, 5], holds: isMovements },
  units: { steps: [6], holds: (f) => !isPassengers(f) && !isMovements(f) },
};

export interface Place {
  id: PlaceId;
  name: string;
  /** The place's pages; the first is the one its name on the top bar opens. */
  items: readonly PlaceItem[];
  /** What goes in, the choices made on it included, or what comes out: its background on the top bar. */
  side?: "in" | "out";
  /** The input the place is about, for the price effect card. */
  dataset?: "traffic" | "opex" | "capex";
}

const t = (id: TopicId, name: string, part?: TopicPart): PlaceItem => ({ kind: "topic", id, name, ...(part ? { part } : {}) });
const p = (page: NextPage, name: string): PlaceItem => ({ kind: "page", page, name });

/** The top bar (UI-NEXT-002): the inputs, the pricing decisions, what they come to, then comparing and the pack. */
export const PLACES: readonly Place[] = [
  { id: "home", name: "Home", items: [p("home", "Home"), p("sitemap", "Site map")] },
  { id: "traffic", name: "Traffic", side: "in", dataset: "traffic", items: [t("traffic", "Passengers", TRAFFIC.passengers), t("traffic", "Movements", TRAFFIC.movements), t("traffic", "Pricing units", TRAFFIC.units)] },
  { id: "costs", name: "Costs", side: "in", dataset: "opex", items: [t("opex", "Operating costs"), t("allocation", "Airline share of costs"), t("escalators", "Escalators")] },
  { id: "assets", name: "Assets", side: "in", dataset: "capex", items: [t("capex", "Capital plan"), t("projects", "Project price effects"), t("assets", "Asset base"), t("depreciation", "Depreciation"), p("tiltdep", "Tilted depreciation"), t("revaluation", "Revaluation"), t("disposals", "Disposals"), t("usefulLives", "Useful lives"), t("remainingLives", "Remaining lives"), t("capexAllocation", "Airline share of assets")] },
  { id: "pricing", name: "Pricing", side: "in", items: [t("pricingPeriods", "Pricing periods"), p("periods", "Edit pricing periods"), t("wacc", "Return allowed"), p("tilt", "Tilt and wash-ups"), t("washups", "Wash-up detail")] },
  { id: "results", name: "Results", side: "out", items: [t("revenue", "Revenue"), t("prices", "Prices"), p("carried", "Money carried"), p("window", "Any years"), p("flow", "How it works"), p("explainer", "Worked example")] },
  { id: "compare", name: "Compare", items: [t("changes", "What changed"), p("whatif", "What if"), p("overview", "Scenarios side by side"), p("airports", "Other airports"), p("reference", "Against another model")] },
  { id: "pack", name: "Pack", items: [p("keycharts", "Pack")] },
];

/** The pages behind the settings button (UI-NEXT-002), before the files (`dataMenuItems`). */
export const GEAR_PAGES: readonly PlaceItem[] = [p("versions", "Scenarios"), p("data", "Input data"), p("settings", "Settings")];

/** The tab a page opens; What changed opens on its bridge, the price first (UI-NEXT-006). */
export const itemTab = (i: PlaceItem): string => (i.kind === "topic" ? storyTab(i.id, i.id === "changes" ? 2 : i.part?.steps[0] ?? 1) : i.page);

/** Whether a tab is the one a page of charts opens on from the menu, so it starts on the page's Overview (UI-NEXT-027). */
export const opensPage = (tab: string): boolean => { const at = placeOf(tab)?.item; return at?.kind === "topic" && itemTab(at) === tab; };

/** The place and page a tab belongs to; null for a page behind the settings button, the landing page and About. */
export function placeOf(tab: string): { place: Place; item: PlaceItem } | null {
  const story = parseStoryTab(tab), topic = story?.topic ?? (tab.startsWith("ds:") ? topicOf(tab.slice(3)) : null);
  const all = PLACES.flatMap((place) => place.items.filter((i) => (i.kind === "topic" ? i.id === topic : i.page === tab)).map((item) => ({ place, item })));
  // A topic split into pages: the one with this step, else its first.
  return all.find(({ item }) => item.kind === "topic" && !!story && item.part?.steps.includes(story.step)) ?? all[0] ?? null;
}

/** The page each of Home's charts opens. */
const HOME_CHART_TOPIC: Readonly<Record<HomeChartId, TopicId>> = { passengers: "traffic", costs: "opex", assets: "assets", capital: "capex", revenue: "revenue", prices: "prices" };
export const homeChartTab = (id: HomeChartId): string => storyTab(HOME_CHART_TOPIC[id], 1);

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v));
/** For drawing only; exact figures stay the engine's. */
const num = (v: unknown) => { const n = Number(v); return v === null || v === undefined || v === "" || Number.isNaN(n) ? null : n; };

/** A fact added up by year for one version. */
export function byYear(table: Table | undefined, version: string, fact: string, keep: (r: Table["rows"][number]) => boolean = () => true): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of table?.rows ?? []) {
    const v = num(r[fact]);
    if (text(r.Version) === version && v !== null && keep(r)) out.set(text(r.FY), (out.get(text(r.FY)) ?? 0) + v);
  }
  return out;
}

export interface NextSeries { name: string; values: (number | null)[] }
export interface HomeCharts {
  years: string[];
  periods: { name: string; first: string; last: string }[];
  passengers: NextSeries[];
  costs: NextSeries[];
  assets: NextSeries[];
  capital: NextSeries[];
  /** The shown pricing's revenue needed, by building block, $m. */
  revenue: NextSeries[];
  /** One line per passenger category for the shown pricing, and the same for the compared one (empty with none). */
  prices: NextSeries[];
  comparedPrices: NextSeries[];
  /** The average price per passenger, the shown pricing then the compared one. */
  average: NextSeries[];
}

const BLOCKS: readonly [string, string][] = [["Opex", "Operating costs"], ["Return on capital", "Return on assets"], ["Depreciation", "Depreciation"], ["Tax", "Tax"]];

/** UI-NEXT-003: Home's charts for the shown pricing (first in each list) and the compared one, on the Overview's years. */
export function homeCharts(results: Readonly<Record<string, Table | undefined>>, pick: { version: string; baseline: string | null }): HomeCharts | null {
  const names = [pick.version, ...(pick.baseline ? [pick.baseline] : [])];
  const o = overviewCharts(results, names);
  if (!o) return null;
  const line = (table: Table | undefined, fact: string, scale: number) => names.map((name) => { const m = byYear(table, name, fact); return { name, values: o.years.map((y) => (m.has(y) ? m.get(y)! / scale : null)) }; }).filter((s) => s.values.some((v) => v !== null));
  const scaled = (list: NextSeries[], by: number) => list.map((s) => ({ name: s.name, values: s.values.map((v) => (v === null ? null : v / by)) }));
  const priced = byYear(results.average_price, pick.version, "Average price");
  // The years locked at the prices charged are the shown line's; the compared one parts from it after them.
  const categories = (panels: typeof o.prices, version: string, charged: boolean) => panels.map((panel) => {
    const own = panel.series.find((s) => s.name === version);
    return { name: panel.category.replace(/ (passenger )?charge$/, ""), values: o.years.map((_, i) => own?.values[i] ?? (charged ? panel.charged[i] : null) ?? null) };
  });
  return {
    years: o.years,
    periods: o.periods,
    passengers: scaled(o.passengers, 1e6),
    costs: line(results.opex_forecast, "Amount", 1000),
    assets: line(results.asset_totals, "Closing", 1000),
    capital: scaled(o.commissioned, 1000),
    revenue: BLOCKS.map(([fact, name]) => { const m = byYear(results.building_blocks, pick.version, fact); return { name, values: o.years.map((y) => (m.has(y) && priced.has(y) ? m.get(y)! / 1000 : null)) }; }),
    prices: categories(o.prices, pick.version, true),
    comparedPrices: pick.baseline ? categories(o.prices, pick.baseline, false) : [],
    average: line(results.average_price, "Average price", 1),
  };
}

/** What the second chart of a page shows (UI-NEXT-015): the prices, what the page's input does to them, or any page's chart. */
export type SecondChart = "price" | "effect" | "other";

/** Values by year put on other years: null where there were none. */
export const toYears = <T,>(from: readonly string[], values: readonly (T | null)[], to: readonly string[]): (T | null)[] => to.map((y) => values[from.indexOf(y)] ?? null);

/** Home's charts on the years of the chart beside them (UI-NEXT-015), each pricing period cut to those years. */
export function onYears(c: HomeCharts, years: readonly string[]): HomeCharts {
  const fit = (list: NextSeries[]) => list.map((s) => ({ name: s.name, values: toYears(c.years, s.values, years) }));
  const periods = c.periods.flatMap((p) => {
    const own = years.filter((y) => y >= p.first && y <= p.last);
    return own.length ? [{ name: p.name, first: own[0]!, last: own[own.length - 1]! }] : [];
  });
  return { years: [...years], periods, passengers: fit(c.passengers), costs: fit(c.costs), assets: fit(c.assets), capital: fit(c.capital), revenue: fit(c.revenue), prices: fit(c.prices), comparedPrices: fit(c.comparedPrices), average: fit(c.average) };
}

/**
 * UI-NEXT-005: the shown pricing with one input taken from the compared pricing. Null when both use the same version
 * of it (its effect is nil), or there is nothing to compare with.
 */
export function effectMix(raw: ModelState, hasPricings: boolean, dataset: string, pick: { version: string; baseline: string | null }): RunMix | null {
  if (!pick.baseline || pick.baseline === pick.version) return null;
  if (!hasPricings) return raw.datasets[dataset] ? { base: pick.version, from: { [dataset]: pick.baseline }, label: `${pick.version} with ${pick.baseline} ${dataset}` } : null;
  const theirs = swapLines(raw, pick.baseline).find((l) => l.dataset === dataset)?.own;
  return theirs === undefined ? null : swapMix(raw, pick.version, swapLines(raw, pick.version), { [dataset]: theirs });
}

export interface Effect {
  years: { fy: string; period: string; value: number }[];
  /** Each pricing period's average over its passengers. */
  periods: { period: string; value: number }[];
}

/** The average price per passenger less another run's, by year and by pricing period (weighted by the shown passengers). */
export function priceEffect(shown: Table | undefined, version: string, other: Table | undefined, otherVersion: string): Effect {
  const theirs = byYear(other, otherVersion, "Average price");
  const years: Effect["years"] = [];
  const sums = new Map<string, { value: number; pax: number }>();
  for (const r of [...(shown?.rows ?? [])].filter((x) => text(x.Version) === version).sort((a, b) => text(a.FY).localeCompare(text(b.FY)))) {
    const fy = text(r.FY), mine = num(r["Average price"]), them = theirs.get(fy), period = text(r.Period);
    if (mine === null || them === undefined) continue;
    const value = mine - them, pax = num(r.Passengers) ?? 0;
    years.push({ fy, period, value });
    const s = sums.get(period) ?? { value: 0, pax: 0 };
    sums.set(period, { value: s.value + value * pax, pax: s.pax + pax });
  }
  return { years, periods: [...sums].map(([period, s]) => ({ period, value: s.pax ? s.value / s.pax : 0 })) };
}

/** Every parameter that tilts a price or an asset's charge (CALC-PRC-005, CALC-TILT-001, CALC-TILT-004, CALC-AST-009). */
const TILT_NAMES = ["Tilt", "Overall tilt", "Asset tilt", "Asset profile"];
export type TiltKind = "own" | "asset" | "overall";
export const TILT_STEADY = ["Real price", "Price", "Revenue"] as const;
export type TiltSteady = (typeof TILT_STEADY)[number];

/** Whether a pricing's own parameters tilt anything. */
export function hasOwnTilt(parameters: Table | undefined, version: string): boolean {
  return (parameters?.rows ?? []).some((r) => text(r.Version) === version && num(r.Value) !== 0 && /^(Tilt($|:)|Overall tilt:|Asset tilt:|Asset profile: (Tilted|Level|Indexed))/.test(text(r.Parameter)));
}

/** UI-NEXT-007: the runs behind the tilt page, the pricing with every tilt taken out, and with the tilt asked for. */
export function tiltMixes(version: string, kind: TiltKind, steady: TiltSteady): RunMix[] {
  const plain: RunMix = { base: version, label: "No tilt", switch: { names: TILT_NAMES, values: {} } } as RunMix;
  if (kind === "own") return [plain];
  return [plain, { base: version, label: "Tilted", switch: { names: TILT_NAMES, values: { [`${kind === "asset" ? "Asset" : "Overall"} tilt: ${steady}`]: "1" } } } as RunMix];
}

/**
 * What the wash-ups add to the average price per passenger each year, were they paid as the washups file says: less
 * each year's payments on passenger charges over that year's passengers. `inPrice` is true for an outturn, whose
 * price already holds them (CALC-OUT-001). Years with no payment are left out.
 */
export function washupEffect(results: Readonly<Record<string, Table | undefined>>, version: string): { byYear: Map<string, number>; inPrice: boolean } {
  const passengerCharges = new Set((results.prices?.rows ?? []).filter((r) => text(r.Basis) === "Passengers").map((r) => text(r.Charge)));
  const pax = byYear(results.average_price, version, "Passengers");
  const onPassengers = (r: Table["rows"][number]) => passengerCharges.has(text(r.Charge));
  const paid = byYear(results.carried_amount, version, "Paid", onPassengers);
  const inPrice = [...paid.values()].some((v) => v !== 0);
  const source = inPrice ? paid : byYear(results.washup_payments, version, "Payment", onPassengers);
  return { byYear: new Map([...source].filter(([fy, v]) => v !== 0 && (pax.get(fy) ?? 0) > 0).map(([fy, v]) => [fy, (-v * 1000) / pax.get(fy)!])), inPrice };
}
