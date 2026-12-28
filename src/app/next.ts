/**
 * The new look (UI-NEXT-001 to 008): a second shell beside the current one, over the same engine, results and pages. This
 * file holds what can be tested without a browser: which look a browser is on, where every page of the current look
 * sits in the new one, and the figures behind Home, the price effect card and the tilt and wash-ups page.
 */
import type { RunMix } from "../contracts/run.js";
import type { ModelState } from "../contracts/state.js";
import type { Table } from "../contracts/table.js";
import { HOME_BANDS, HOME_BOXES, homeTab, type HomeArea, type HomeBandId, type HomeBox, type HomeTone } from "./home.js";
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
export type PlaceId = "home" | "traffic" | "costs" | "assets" | "results" | "compare" | "pack";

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
  /** The input the place is about, for the price effect card. */
  dataset?: "traffic" | "opex" | "capex";
}

const t = (id: TopicId, name: string, part?: TopicPart): PlaceItem => ({ kind: "topic", id, name, ...(part ? { part } : {}) });
const p = (page: NextPage, name: string): PlaceItem => ({ kind: "page", page, name });

/** The top bar (UI-NEXT-002): the model in the order the money flows, then comparing and the pack. */
export const PLACES: readonly Place[] = [
  { id: "home", name: "Home", items: [p("home", "Home")] },
  { id: "traffic", name: "Traffic", dataset: "traffic", items: [t("traffic", "Passengers", TRAFFIC.passengers), t("traffic", "Movements", TRAFFIC.movements), t("traffic", "Pricing units", TRAFFIC.units)] },
  { id: "costs", name: "Costs", dataset: "opex", items: [t("opex", "Operating costs"), t("allocation", "Airline share"), t("escalators", "Escalators")] },
  { id: "assets", name: "Assets", dataset: "capex", items: [t("capex", "Capital plan"), t("projects", "Projects"), t("assets", "Asset base"), t("depreciation", "Depreciation"), p("tiltdep", "Tilted depreciation"), t("revaluation", "Revaluation"), t("disposals", "Disposals"), t("usefulLives", "Useful lives"), t("remainingLives", "Remaining lives"), t("capexAllocation", "Airline share")] },
  { id: "results", name: "Results", items: [t("revenue", "Revenue"), t("prices", "Prices"), p("tilt", "Tilt and wash-ups"), t("washups", "Wash-up detail"), t("wacc", "Return allowed"), p("carried", "Money carried"), t("pricingPeriods", "Pricing periods"), p("periods", "Edit pricing periods"), p("window", "Any years"), p("flow", "How it works"), p("explainer", "Worked example")] },
  { id: "compare", name: "Compare", items: [t("changes", "What changed"), p("whatif", "What if"), p("overview", "All scenarios"), p("airports", "Other airports"), p("reference", "Against another model")] },
  { id: "pack", name: "Pack", items: [p("keycharts", "Pack")] },
];

/** The pages behind the settings button (UI-NEXT-002), before the current look's Data menu. */
export const GEAR_PAGES: readonly PlaceItem[] = [p("versions", "Scenarios"), p("data", "Input data"), p("settings", "Settings")];

/** The tab a page opens; What changed opens on its bridge, the price first (UI-NEXT-006). */
export const itemTab = (i: PlaceItem): string => (i.kind === "topic" ? storyTab(i.id, i.id === "changes" ? 2 : i.part?.steps[0] ?? 1) : i.page);

/** The place and page a tab belongs to; null for a page behind the settings button, the landing page and About. */
export function placeOf(tab: string): { place: Place; item: PlaceItem } | null {
  const story = parseStoryTab(tab), topic = story?.topic ?? (tab.startsWith("ds:") ? topicOf(tab.slice(3)) : null);
  const all = PLACES.flatMap((place) => place.items.filter((i) => (i.kind === "topic" ? i.id === topic : i.page === tab)).map((item) => ({ place, item })));
  // A topic split into pages: the one with this step, else its first.
  return all.find(({ item }) => item.kind === "topic" && !!story && item.part?.steps.includes(story.step)) ?? all[0] ?? null;
}

/** The charts Home's one graph can show, and the page each opens. */
export type HomeChartId = "passengers" | "costs" | "assets" | "capital" | "revenue" | "prices";
const HOME_CHART_TOPIC: Readonly<Record<HomeChartId, TopicId>> = { passengers: "traffic", costs: "opex", assets: "assets", capital: "capex", revenue: "revenue", prices: "prices" };
export const homeChartTab = (id: HomeChartId): string => storyTab(HOME_CHART_TOPIC[id], 1);
export interface NextHomeBox extends Omit<HomeBox, "opens" | "tone"> {
  tone: HomeTone | "plain";
  /** The tab it opens. */
  tab: string;
  /** What the graph shows while the pointer is on the box; the boxes that compare and share have none. */
  chart: HomeChartId | null;
}

/** The place of Home's graph on the grid of HOME_GRID, right of the boxes. */
export const NEXT_HOME_GRAPH: HomeArea = { x: 880, y: 4, w: 496, h: 456 };
export const NEXT_HOME_BANDS: readonly { id: HomeBandId; label: string; area?: HomeArea }[] = HOME_BANDS.filter((b) => b.id !== "choices").map((b) => (b.id === "compare" ? { ...b, area: { x: 880, y: 480, w: 496, h: 136 } } : b));

const HOME_CHART: Readonly<Record<string, HomeChartId>> = {
  opex: "costs", escalators: "costs", allocators: "costs",
  existing: "assets", remainingLives: "assets", assetAllocation: "assets", assets: "assets", revaluation: "assets", depreciation: "assets", disposals: "assets",
  capex: "capital", projects: "capital", usefulLives: "capital",
  passengers: "passengers", revenue: "revenue", wacc: "revenue",
  prices: "prices", pricings: "prices", periods: "prices",
};
/** The pages that compare and share: four pills alike, two by two under the graph. */
const COMPARE = { band: "compare", kind: "card", tone: "plain", w: 244, h: 62 } as const;
/** The two rows of main boxes, from the top of the graph's card to its foot, each box over its small ones. */
const ROWS = [4, 250] as const, CARD = { w: 190, h: 88 } as const;
const pillAt = (row: 0 | 1, i: number) => ({ y: ROWS[row] + CARD.h + 10 + 40 * i, w: CARD.w, h: 32 });
const MOVED: Readonly<Record<string, Partial<Omit<NextHomeBox, "tab" | "chart">>>> = {
  // Six big boxes, two rows of three, that lead into prices (Michael 2026-12-24), all in one colour. Pricing options
  // holds the pricing periods, the tilt and the return allowed; the revenue needed is a small pill with prices.
  existing: { x: 8, y: ROWS[0], ...CARD },
  opex: { x: 232, y: ROWS[0], ...CARD },
  passengers: { label: "Traffic", x: 456, y: ROWS[0], ...CARD },
  capex: { x: 8, y: ROWS[1], ...CARD },
  assets: { tone: "blue", x: 232, y: ROWS[1], ...CARD },
  pricings: { band: "inputs", tone: "blue", x: 456, y: ROWS[1], ...CARD },
  periods: { band: "inputs", kind: "pill", tone: "blue", x: 456, ...pillAt(1, 0) },
  wacc: { band: "inputs", tone: "blue", x: 456, ...pillAt(1, 2) },
  prices: { x: 696, y: 96, w: 150, h: 150 },
  revenue: { kind: "pill", x: 686, y: 297, w: 170, h: 32 },
  changes: { ...COMPARE, x: 880, y: 480 },
  whatif: { ...COMPARE, x: 1132, y: 480 },
  airports: { ...COMPARE, x: 880, y: 554 },
  pack: { ...COMPARE, x: 1132, y: 554 },
};

/** A small pill keeps its place under its main box: the nearest card above it in the current Home. */
const underCard = (b: HomeBox): Partial<HomeBox> => {
  const card = HOME_BOXES.filter((c) => c.kind === "card" && c.x === b.x && c.y < b.y).sort((l, r) => r.y - l.y)[0]!;
  const at = MOVED[card.id]!;
  // The current Home's small boxes are 34 apart, the first 78 below the top of the main one.
  return { x: at.x!, ...pillAt(at.y === ROWS[0] ? 0 : 1, Math.round((b.y - card.y - 78) / 34)), ...(at.tone && at.tone !== "plain" ? { tone: at.tone } : {}) };
};

const nextBox = (box: HomeBox): NextHomeBox => {
  const { opens, ...b } = box;
  // The page of all scenarios, the current Pricing options, opens from the scenario bar.
  return { ...b, tab: homeTab(b.id === "pricings" ? { page: "periods" } : opens), ...(MOVED[b.id] ?? underCard(box)), chart: HOME_CHART[b.id] ?? null };
};

/** Traffic's other two pages, right after its box so they stay beside it where the boxes stack on a phone. */
const TRAFFIC_PILLS: readonly NextHomeBox[] = ([["movements", "Movements", 4, '<path d="M4 28l40-14-12 26-8-10zM24 30v12"/>'], ["units", "Pricing units", 6, '<path d="M8 14h32v20H8zM16 14v8M24 14v11M32 14v8"/>']] as const).map(([id, label, step, icon], i): NextHomeBox => (
    { id, band: "inputs", kind: "pill", tone: "blue", label, x: 456, ...pillAt(0, i), tab: storyTab("traffic", step), icon, chart: "passengers" }));

/** UI-NEXT-003: the current Home's boxes with room for one graph, and tilt and wash-ups with pricing periods in the pricing options. */
export const NEXT_HOME_BOXES: readonly NextHomeBox[] = [
  ...HOME_BOXES.filter((b) => b.id !== "wacc").flatMap((b) => (b.id === "passengers" ? [nextBox(b), ...TRAFFIC_PILLS] : [nextBox(b)])),
  { id: "tilt", band: "inputs", kind: "pill", tone: "blue", label: "Tilt and wash-ups", x: 456, ...pillAt(1, 1), tab: "tilt", icon: '<path d="M6 40h36M6 34L40 10M31 9l10 0-2 10"/>', chart: "prices" },
  // Last, so it follows the other two under Pricing options where the boxes stack on a phone.
  nextBox(HOME_BOXES.find((b) => b.id === "wacc")!),
];

/** Each row of three runs into prices; a line between two boxes of a row has no arrowhead. */
export const NEXT_HOME_ARROWS: readonly { path: string; plain?: boolean }[] = [
  { path: "M202 48H228M426 48H452M202 294H228M426 294H452", plain: true },
  { path: "M650 294H658Q666 294 666 286V171", plain: true },
  { path: "M650 48H658Q666 48 666 56V171H676" },
];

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
