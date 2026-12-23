/**
 * The new look (UI-NEXT-001 to 008): a second shell beside the current one, over the same engine, results and pages. This
 * file holds what can be tested without a browser: which look a browser is on, where every page of the current look
 * sits in the new one, and the figures behind Home, the price effect card and the tilt and wash-ups page.
 */
import type { RunMix } from "../contracts/run.js";
import type { ModelState } from "../contracts/state.js";
import type { Table } from "../contracts/table.js";
import { HOME_BOXES, homeTab } from "./home.js";
import { overviewCharts } from "./overview.js";
import { parseStoryTab, storyTab, topicOf, type ScreenPage, type TopicId } from "./story.js";
import { swapLines, swapMix } from "./versionSwap.js";

export type Look = "current" | "new";
export const LOOK_KEY = "aeroprice.look";

type KeyValue = Pick<Storage, "getItem" | "setItem">;

/** The browser's storage, or nothing where a page may not use it (reading it can itself throw). */
export function lookStore(): KeyValue | undefined {
  try { return typeof window === "undefined" ? undefined : window.localStorage; } catch { return undefined; }
}

/** The look this browser was last on (UI-NEXT-001); the current one when it has none, or keeps nothing. */
export function readLook(store: KeyValue | undefined): Look {
  try { return store?.getItem(LOOK_KEY) === "new" ? "new" : "current"; } catch { return "current"; }
}

export function writeLook(store: KeyValue | undefined, look: Look): void {
  try { store?.setItem(LOOK_KEY, look); } catch { /* a browser that keeps nothing starts on the current look */ }
}

export type NextPage = ScreenPage | "home" | "tilt" | "tiltdep" | "audit";
export type PlaceId = "home" | "passengers" | "costs" | "assets" | "capital" | "revenue" | "prices" | "compare" | "pack";

/** One page inside a place: a story tab or another page, under the name its button carries. */
export type PlaceItem = { name: string } & ({ kind: "topic"; id: TopicId } | { kind: "page"; page: NextPage });

export interface Place {
  id: PlaceId;
  name: string;
  /** The place's pages; the first is the one its name on the top bar opens. */
  items: readonly PlaceItem[];
  /** The input the place is about, for the price effect card and Edit data. */
  dataset?: "traffic" | "opex" | "capex";
  /** The dataset Edit data opens, when it is not `dataset`. */
  edits?: string;
}

const t = (id: TopicId, name: string): PlaceItem => ({ kind: "topic", id, name });
const p = (page: NextPage, name: string): PlaceItem => ({ kind: "page", page, name });

/** The top bar (UI-NEXT-002): the model in the order the money flows, then comparing and the pack. */
export const PLACES: readonly Place[] = [
  { id: "home", name: "Home", items: [p("home", "Home")] },
  { id: "passengers", name: "Passengers", dataset: "traffic", items: [t("traffic", "Passengers")] },
  { id: "costs", name: "Costs", dataset: "opex", items: [t("opex", "Operating costs"), t("allocation", "Airline share"), t("escalators", "Escalators")] },
  { id: "assets", name: "Assets", dataset: "capex", edits: "assets", items: [t("assets", "Asset base"), t("depreciation", "Depreciation"), p("tiltdep", "Tilted depreciation"), t("revaluation", "Revaluation"), t("disposals", "Disposals"), t("usefulLives", "Useful lives"), t("remainingLives", "Remaining lives"), t("capexAllocation", "Airline share")] },
  { id: "capital", name: "Capital plan", dataset: "capex", items: [t("capex", "Capital plan"), t("projects", "Projects")] },
  { id: "revenue", name: "Revenue", items: [t("revenue", "Revenue needed"), t("wacc", "Return allowed"), p("carried", "Money carried"), p("flow", "How it works"), p("explainer", "Worked example")] },
  { id: "prices", name: "Prices", items: [t("prices", "Prices"), p("tilt", "Tilt and wash-ups"), t("washups", "Wash-up detail"), t("pricingPeriods", "Pricing periods"), p("periods", "Edit pricing periods"), p("window", "Any years")] },
  { id: "compare", name: "Compare", items: [t("changes", "What changed"), p("whatif", "What if"), p("overview", "All scenarios"), p("airports", "Other airports"), p("reference", "Against another model")] },
  { id: "pack", name: "Pack", items: [p("keycharts", "Pack")] },
];

/** The pages behind the settings button (UI-NEXT-002), before the current look's Data menu. */
export const GEAR_PAGES: readonly PlaceItem[] = [p("versions", "Scenarios"), p("data", "Input data"), p("settings", "Settings")];

/** The tab a page opens; What changed opens on its bridge, the price first (UI-NEXT-006). */
export const itemTab = (i: PlaceItem): string => (i.kind === "topic" ? storyTab(i.id, i.id === "changes" ? 2 : 1) : i.page);

/** The place and page a tab belongs to; null for a page behind the settings button, the landing page and About. */
export function placeOf(tab: string): { place: Place; item: PlaceItem } | null {
  const topic = parseStoryTab(tab)?.topic ?? (tab.startsWith("ds:") ? topicOf(tab.slice(3)) : null);
  for (const place of PLACES) for (const item of place.items) if (item.kind === "topic" ? item.id === topic : item.page === tab) return { place, item };
  return null;
}

export interface HomePill { name: string; tab: string; icon: string }

/** A small box of the current look's Home, with its own name, icon and page. */
const boxPill = (id: string, name?: string): HomePill => {
  const b = HOME_BOXES.find((x) => x.id === id)!;
  return { name: name ?? b.label, tab: homeTab(b.opens), icon: b.icon };
};
/** The line icon of a page the current Home has no box for. */
const TILT_ICON = '<path d="M6 40h36M6 34L40 10M31 9l10 0-2 10"/>';
const MOVEMENTS_ICON = '<path d="M21 42l4-12 14 3 2-3-14-9 1-13a3.5 3.5 0 0 0-7 0l1 13-14 9 2 3 14-3"/>';
const YEARS_ICON = '<path d="M6 24h36M12 18l-6 6 6 6M36 18l6 6-6 6"/>';

/** UI-NEXT-003: the pills under each of Home's charts, straight to the page or chart behind it. */
export const HOME_PILLS: Readonly<Partial<Record<PlaceId, readonly HomePill[]>>> = {
  passengers: [{ name: "Movements", tab: storyTab("traffic", 4), icon: MOVEMENTS_ICON }],
  costs: [boxPill("escalators"), boxPill("allocators")],
  assets: [boxPill("remainingLives"), boxPill("assetAllocation"), boxPill("revaluation"), boxPill("depreciation"), boxPill("disposals"), { name: "Tilt", tab: "tiltdep", icon: TILT_ICON }],
  capital: [boxPill("projects"), boxPill("usefulLives")],
  revenue: [boxPill("wacc")],
  prices: [boxPill("periods"), { name: "Tilt and wash-ups", tab: "tilt", icon: TILT_ICON }, { name: "Any years", tab: "window", icon: YEARS_ICON }],
};

/** The tab to show when the look changes: a page only the new look has opens its nearest page in the current one. */
export function tabForLook(tab: string, look: Look): string {
  if (look === "new") return tab;
  return tab === "tilt" ? storyTab("prices", 1) : tab === "tiltdep" ? storyTab("depreciation", 1) : tab;
}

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
