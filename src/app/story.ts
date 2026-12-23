/**
 * The guided stories (UI-001, UI-STORY-001 to 005): the tab bar follows the model's logic chain, and each tab opens on a
 * short run of steps, one question and one chart each, that a reader walks through with Back and Next. Today's free
 * chart builder for each dataset sits under the tab's Explore switch. Pure, so the order and the walk can be tested.
 */
import type { ChartSpec, SavedView } from "../contracts/chart.js";
import type { Table } from "../contracts/table.js";

/** The `Role` values of the versions dataset that set what a model opens on (UI-BASE-001). */
export const BASE_CASE = "Base case";
export const PREVIOUS_PLAN = "Previous plan";

/**
 * What the version bar opens on (UI-BASE-001): the version marked "Base case" in the versions dataset's Role column,
 * else one named "Base", else the first; compared with the one marked "Previous plan", else nothing. Only versions
 * with results (`shown`) count.
 */
export function defaultVersionPick(versions: Table | undefined, shown: string[]): { version: string; baseline: string | null } {
  const marked = (role: string) => {
    const r = versions?.rows.find((x) => String(x.Role ?? "").trim().toLowerCase() === role.toLowerCase() && shown.includes(String(x.Version)));
    return r ? String(r.Version) : null;
  };
  const version = marked(BASE_CASE) ?? (shown.includes("Base") ? "Base" : (shown[0] ?? ""));
  const previous = marked(PREVIOUS_PLAN);
  return { version, baseline: previous && previous !== version ? previous : null };
}

export type TopicId = "traffic" | "opex" | "capex" | "projects" | "assets" | "allocation" | "capexAllocation" | "wacc" | "pricingPeriods" | "escalators" | "revaluation" | "depreciation" | "disposals" | "usefulLives" | "remainingLives" | "washups" | "revenue" | "prices" | "changes";

/** A ready-made view from `components/Views.tsx`, drawn by name. */
export type ViewName =
  | "trafficChange"
  | "movements"
  | "opexByDivision"
  | "opexShare"
  | "opexPerPassenger"
  | "opexBridge"
  | "capexByGroup"
  | "capitalPlan"
  | "timeline"
  | "airportDrawing"
  | "modelRows"
  | "waccBuildUp"
  | "explainer"
  | "capexByProject"
  | "capexPax"
  | "capexMoved"
  | "assetClasses"
  | "assetRoll"
  | "poolSplit"
  | "poolPricedShare"
  | "poolShareYear"
  | "poolCarries"
  | "poolCarriesAssets"
  | "aeroShare"
  | "aeroShareAssets"
  | "chargeCosts"
  | "assetsByCharge"
  | "requiredRevenue"
  | "revenueBilled"
  | "revenueSplit"
  | "yearByCharge"
  | "cashFigures"
  | "parameters"
  | "pricePath"
  | "averagePrice"
  | "categoryPrices"
  | "capexWhatIf"
  | "capexEffect"
  | "comcomChecks"
  | "disclosure"
  | "waccCalculator"
  | "assumptions"
  | "pricingPeriods"
  | "waccByYear"
  | "periodRevenue"
  | "escalatorRates"
  | "escalatorIndex"
  | "revaluationByClass"
  | "revaluationRate"
  | "depreciationByClass"
  | "livesEnding"
  | "usefulLifeByClass"
  | "usefulLifeByPool"
  | "remainingLifeByClass"
  | "remainingLifeByPool"
  | "projectRegister"
  | "projectPrice"
  | "projectTest"
  | "washupsByPeriod"
  | "washupsByYear"
  | "washupPayments"
  | "washupPrices"
  | "disposalsByClass"
  | "disposalGain"
  | "pricingBridge"
  | "changeCapex"
  | "changeOpex"
  | "changeTraffic"
  | "changeAllocation"
  | "whyMoved";

/** A free chart builder (Explorer) chart, set up from a dataset's default chart. */
export type PresetName = "passengersByMarket" | "forecastsCompared" | "movementsByAircraft" | "chargeVolumes" | "priceBuildUp" | "priceSmoothing";

/** A story step's chart: a ready-made view, or a free chart builder preset. */
export type StepChart = { kind: "view"; name: ViewName } | { kind: "preset"; preset: PresetName };

export interface StoryStep {
  /** The step's name in the tab's chart picker. */
  short: string;
  /** The question the step answers, shown as its heading. */
  question: string;
  chart: StepChart;
}

export interface Topic {
  id: TopicId;
  /** The tab label ("Traffic"). */
  name: string;
  /** Result nodes under this tab's Explore switch, in reading order. */
  datasets: string[];
  steps: StoryStep[];
}

const view = (name: ViewName): StepChart => ({ kind: "view", name });
const preset = (name: PresetName): StepChart => ({ kind: "preset", preset: name });


/** A page of the app that is not a story tab, as the top bar names it (UI-NAV-001). */
export type ScreenPage = "home" | "overview" | "data" | "versions" | "periods" | "settings" | "flow" | "airports" | "window" | "carried" | "reference" | "explainer" | "whatif" | "keycharts";

/** One entry of a top-bar screen's list: a story tab, another page, or the Pack downloads (UI-NAV-001, UI-NAV-004). */
export type ScreenItem =
  | { kind: "topic"; id: TopicId; diagnostics?: true }
  | { kind: "page"; page: ScreenPage; label: string; diagnostics?: true }
  /** The Excel export and the share files (`packDownloads`). */
  | { kind: "downloads" };

/**
 * The seven screens on the top bar (UI-NAV-001), in the order the work is done: Home, Overview, Inputs, Options, Results,
 * What-if, Pack. Home, Overview and What-if are one page each; the other four are drop-downs. The tabs that check a
 * calculation rather than answer a question sit last in Inputs or Results, under "Diagnostics" (UI-NAV-004).
 */
export const SCREENS: readonly { id: "home" | "overview" | "inputs" | "options" | "results" | "whatif" | "pack"; name: string; items: readonly ScreenItem[] }[] = [
  { id: "home", name: "Home", items: [{ kind: "page", page: "home", label: "Home" }] },
  { id: "overview", name: "Overview", items: [{ kind: "page", page: "overview", label: "Overview" }] },
  {
    id: "inputs",
    name: "Inputs",
    items: [
      ...(["traffic", "opex", "capex", "projects", "assets", "allocation", "capexAllocation"] as const).map((id): ScreenItem => ({ kind: "topic", id })),
      { kind: "page", page: "data", label: "Input data" },
      // How the asset base is revalued and used up, and the growth indices (UI-INDEX-001, UI-INDEX-005, UI-INDEX-006).
      ...(["escalators", "revaluation", "depreciation", "disposals", "usefulLives", "remainingLives"] as const).map((id): ScreenItem => ({ kind: "topic", id, diagnostics: true })),
    ],
  },
  {
    id: "options",
    name: "Options",
    items: [
      // The options priced side by side and the switches each one sets (UI-PRICING-003): the return and the periods.
      { kind: "page", page: "versions", label: "Pricings and versions" },
      // Named sets of pricing periods each pricing chooses from (UI-OPT-002).
      { kind: "page", page: "periods", label: "Edit pricing periods" },
      { kind: "page", page: "settings", label: "Settings" },
      { kind: "topic", id: "wacc" },
      { kind: "topic", id: "pricingPeriods" },
    ],
  },
  {
    id: "results",
    name: "Results",
    items: [
      { kind: "topic", id: "revenue" },
      { kind: "topic", id: "prices" },
      // Why the price moved between two pricings, and the bridge from one to the other (UI-PBRIDGE-001).
      { kind: "topic", id: "changes" },
      // Any window of years: assets commissioned and prices (UI-WIN-001).
      { kind: "page", page: "window", label: "Any years" },
      { kind: "page", page: "carried", label: "Money carried" },
      { kind: "page", page: "airports", label: "Other airports" },
      { kind: "page", page: "flow", label: "How it works" },
      // A simple worked example, one idea at a time (UI-EXPLAIN-003).
      { kind: "page", page: "explainer", label: "Worked example" },
      { kind: "topic", id: "washups", diagnostics: true },
      // Another model's figures beside this one's (UI-REFCHK-001).
      { kind: "page", page: "reference", label: "Against another model", diagnostics: true },
    ],
  },
  { id: "whatif", name: "What-if", items: [{ kind: "page", page: "whatif", label: "What-if" }] },
  {
    id: "pack",
    name: "Pack",
    items: [
      { kind: "page", page: "keycharts", label: "Key charts" },
      { kind: "downloads" },
    ],
  },
];

export type ScreenId = (typeof SCREENS)[number]["id"];

/** The screen a story tab sits under on the top bar (UI-NAV-001). */
export function groupOf(id: TopicId): (typeof SCREENS)[number] {
  return SCREENS.find((g) => g.items.some((i) => i.kind === "topic" && i.id === id))!;
}

/** The story tabs a screen lists, in order; `diagnostics` picks the Diagnostics part (UI-NAV-004) or the rest. */
export function screenTopics(id: ScreenId, diagnostics?: boolean): TopicId[] {
  return SCREENS.find((g) => g.id === id)!.items.flatMap((i) => (i.kind === "topic" && (diagnostics === undefined || !!i.diagnostics === diagnostics) ? [i.id] : []));
}

/** The screen a page sits under, or null for a page off the bar (the landing page, About, Audit). */
export function screenOfPage(page: string): (typeof SCREENS)[number] | null {
  return SCREENS.find((g) => g.items.some((i) => i.kind === "page" && i.page === page)) ?? null;
}

/** The nine story tabs in the order the money flows: what the airport plans and spends, to what airlines pay. */
export const TOPICS: readonly Topic[] = [
  {
    id: "traffic",
    name: "Traffic",
    datasets: ["input:traffic", "volumes", "charge_volumes"],
    steps: [
      { short: "Passenger forecast", question: "What are passenger numbers forecast to be?", chart: preset("passengersByMarket") },
      { short: "Other forecasts", question: "How does this forecast compare with the others?", chart: preset("forecastsCompared") },
      { short: "Change by market", question: "Where does it differ from the compared-with version?", chart: view("trafficChange") },
      { short: "Movements", question: "How are aircraft movements changing?", chart: view("movements") },
      { short: "Aircraft types", question: "What aircraft are being used?", chart: preset("movementsByAircraft") },
      { short: "Charge volumes", question: "What volumes are the charges set on?", chart: preset("chargeVolumes") },
      { short: "Change table", question: "How do passengers in each category differ from the compared pricing, year by year?", chart: view("changeTraffic") },
    ],
  },
  {
    id: "opex",
    name: "Opex",
    datasets: ["input:opex", "opex_forecast", "opex_share", "opex_per_passenger"],
    steps: [
      { short: "Total Opex", question: "What does it cost to run the airport?", chart: view("opexByDivision") },
      { short: "Opex Allocations", question: "How much of that do airlines pay for?", chart: view("opexShare") },
      { short: "Opex Per Unit", question: "Is it getting more efficient?", chart: view("opexPerPassenger") },
      { short: "Opex Versions", question: "What changed from the compared-with version?", chart: view("opexBridge") },
      { short: "Change table", question: "Which opex lines changed from the compared pricing, and by how much?", chart: view("changeOpex") },
    ],
  },
  {
    id: "capex",
    name: "Capex",
    datasets: ["input:capex"],
    steps: [
      { short: "Investment", question: "How much is being invested, and when does it count in prices?", chart: view("capexByGroup") },
      { short: "Big projects", question: "What are the big projects?", chart: view("capexByProject") },
      { short: "Against traffic", question: "Is investment keeping pace with traffic?", chart: view("capexPax") },
      { short: "Since last plan", question: "What moved since the compared-with version?", chart: view("capexMoved") },
      { short: "Change table", question: "Which projects were added, removed, moved or changed, year by year?", chart: view("changeCapex") },
    ],
  },
  {
    // Capex projects with their assumptions and what each adds to the price on its own (UI-PROJ-001).
    id: "projects",
    name: "Projects",
    datasets: ["input:projects", "project_impacts"],
    steps: [
      { short: "Project register", question: "What is each project, what is assumed, and what does it add to the price?", chart: view("projectRegister") },
      { short: "Largest price effects", question: "Which projects add most to the price per passenger?", chart: view("projectPrice") },
      { short: "Capital plan", question: "What is in the capital plan, year by year, inside and outside a pricing period?", chart: view("capitalPlan") },
    ],
  },
  {
    id: "assets",
    name: "Asset base",
    datasets: ["input:assets", "input:asset_classes", "asset_roll"],
    steps: [
      { short: "By class", question: "What does the airport own, and how does it grow?", chart: view("assetClasses") },
      { short: "Roll-forward", question: "How do assets today and capex become the new asset base?", chart: view("assetRoll") },
    ],
  },
  {
    // Allocation is split in two (UI-PAGE-006): opex here, capex and the asset base next. The id stays "allocation" so
    // saved addresses and the How it works boxes still open it.
    id: "allocation",
    name: "Opex allocation",
    datasets: ["input:allocators", "allocation", "aero_share", "charge_costs", "allocated:opex", "allocated:other_revenue"],
    steps: [
      { short: "Aeronautical share", question: "How much of opex is aeronautical?", chart: view("aeroShare") },
      { short: "Pool split", question: "Where does each pool send its costs?", chart: view("poolSplit") },
      { short: "Share by pool", question: "What share of each pool is aeronautical in one year?", chart: view("poolShareYear") },
      { short: "Priced share", question: "Is the aeronautical share changing?", chart: view("poolPricedShare") },
      { short: "Pool size", question: "How much opex does each pool carry?", chart: view("poolCarries") },
      { short: "By charge", question: "How much opex does each charge carry?", chart: view("chargeCosts") },
      { short: "Change table", question: "Which allocator shares changed from the compared pricing?", chart: view("changeAllocation") },
    ],
  },
  {
    id: "capexAllocation",
    name: "Capex allocation",
    datasets: ["allocated:capex", "allocated:asset_roll", "asset_totals"],
    steps: [
      { short: "Aeronautical share", question: "How much of the asset base is aeronautical?", chart: view("aeroShareAssets") },
      // How it works' airport drawing as a view a pack can take (UI-DIAG-001).
      { short: "The airport", question: "Which parts of the airport sit in which kind of pool?", chart: view("airportDrawing") },
      { short: "Pool split", question: "Where does each pool send its costs?", chart: view("poolSplit") },
      { short: "Share by pool", question: "What share of each pool is aeronautical in one year?", chart: view("poolShareYear") },
      { short: "Pool size", question: "How much of the asset base does each pool carry?", chart: view("poolCarriesAssets") },
      { short: "By charge", question: "How much of the asset base does each charge carry?", chart: view("assetsByCharge") },
    ],
  },
  {
    // The WACC and the pricing periods (under Options) and the escalators (Inputs' Diagnostics), UI-INDEX-001 to 004.
    id: "wacc",
    name: "WACC",
    datasets: ["input:parameters"],
    steps: [
      { short: "WACC scenarios", question: "What WACC do the scenarios and today's interest rates give?", chart: view("waccCalculator") },
      { short: "WACC by year", question: "What return does this pricing allow each year?", chart: view("waccByYear") },
      { short: "WACC build-up", question: "How do the cost of debt and cost of equity add up to the WACC?", chart: view("waccBuildUp") },
    ],
  },
  {
    id: "pricingPeriods",
    name: "Pricing periods",
    datasets: ["periods"],
    steps: [
      { short: "Pricing periods", question: "What are the pricing periods?", chart: view("pricingPeriods") },
      { short: "Revenue by period", question: "How much revenue does each pricing period recover?", chart: view("periodRevenue") },
      { short: "Consultation timeline", question: "When are the steps of the consultation?", chart: view("timeline") },
    ],
  },
  {
    id: "escalators",
    name: "Escalators",
    datasets: ["escalator_rates"],
    steps: [
      { short: "Escalator rates", question: "How fast does each escalator grow each year?", chart: view("escalatorRates") },
      { short: "Escalator indices", question: "Where does each escalator take a forecast over the years?", chart: view("escalatorIndex") },
    ],
  },
  {
    // How the asset base is revalued and used up (UI-INDEX-005), from `asset_lives`.
    id: "revaluation",
    name: "Revaluation",
    datasets: ["asset_lives"],
    steps: [
      { short: "Revaluation by class", question: "How much is the asset base revalued each year?", chart: view("revaluationByClass") },
      { short: "Revaluation rate", question: "At what rate is each class revalued?", chart: view("revaluationRate") },
    ],
  },
  {
    id: "depreciation",
    name: "Depreciation",
    datasets: [],
    steps: [
      { short: "Depreciation by class", question: "How much is depreciated each year?", chart: view("depreciationByClass") },
      { short: "Reaching end of life", question: "Which assets reach the end of their useful life each year?", chart: view("livesEnding") },
    ],
  },
  {
    // What leaves the asset base, and what it sold for (UI-INDEX-006, CALC-DISP-004).
    id: "disposals",
    name: "Disposals",
    datasets: [],
    steps: [
      { short: "Disposals by class", question: "How much leaves the asset base each year?", chart: view("disposalsByClass") },
      { short: "Gain or loss on sale", question: "What did the disposals sell for, against the value they left at?", chart: view("disposalGain") },
    ],
  },
  {
    id: "usefulLives",
    name: "Useful lives",
    datasets: [],
    steps: [
      { short: "Useful life by class", question: "How long are the assets in service meant to last?", chart: view("usefulLifeByClass") },
      { short: "Useful life by pool", question: "How long do each pool's assets last?", chart: view("usefulLifeByPool") },
    ],
  },
  {
    id: "remainingLives",
    name: "Remaining lives",
    datasets: [],
    steps: [
      { short: "Remaining life by class", question: "How much life is left in the assets in service?", chart: view("remainingLifeByClass") },
      { short: "Remaining life by pool", question: "How much life is left in each pool's assets?", chart: view("remainingLifeByPool") },
    ],
  },
  {
    // Wash-ups (UI-WASHUP-001 to 003): what each wash-up carries to the next period, by year, when paid and its price effect.
    id: "washups",
    name: "Wash-ups",
    datasets: ["washups", "washup_payments", "carried_amount", "carried_reconciliation"],
    steps: [
      { short: "Wash-ups by period", question: "What does each wash-up carry to the next pricing period?", chart: view("washupsByPeriod") },
      { short: "Wash-ups by year", question: "In which years is each wash-up earned?", chart: view("washupsByYear") },
      { short: "Payments", question: "When is each wash-up paid back or recovered?", chart: view("washupPayments") },
      { short: "Price change", question: "How much do the wash-ups move each charge's price when they are paid?", chart: view("washupPrices") },
    ],
  },
  {
    id: "revenue",
    name: "Revenue",
    datasets: ["building_blocks", "revenue_split", "cash_figures", "input:other_revenue", "cpi_index"],
    steps: [
      { short: "Revenue needed", question: "How much revenue does the airport need each year?", chart: view("requiredRevenue") },
      { short: "Assumptions", question: "What are the key assumptions an airline should check first?", chart: view("assumptions") },
      // The method as views a pack can take (UI-DIAG-002, UI-EXPLAIN-003).
      { short: "How it's built", question: "How do the inputs become the price, row by row?", chart: view("modelRows") },
      { short: "Worked example", question: "How is a price built, one idea at a time?", chart: view("explainer") },
      { short: "Revenue billed", question: "What will the charges bill each year?", chart: view("revenueBilled") },
      { short: "Cash figures", question: "What cash figures does the funding model need?", chart: view("cashFigures") },
      { short: "Opex, existing, new", question: "How much of the revenue needed is opex, existing assets and new capex?", chart: view("revenueSplit") },
      { short: "One year by charge", question: "In one year, what does each charge recover for return, depreciation, tax and opex?", chart: view("yearByCharge") },
    ],
  },
  {
    id: "prices",
    name: "Prices",
    datasets: ["prices", "published_charges", "price_build_up", "average_price", "period_steps", "price_path", "horizon_checks", "confirmation", "comcom_checks", "comcom_s18", "comcom_s19", "comcom_s20"],
    steps: [
      { short: "Each charge", question: "What will each charge be?", chart: view("pricePath") },
      { short: "Per passenger", question: "What is that per passenger?", chart: view("averagePrice") },
      { short: "What's in it", question: "What's in the price?", chart: preset("priceBuildUp") },
      { short: "Smoothing", question: "How are prices smoothed between periods?", chart: preset("priceSmoothing") },
      { short: "Checks", question: "Do the prices pass ComCom's checks?", chart: view("comcomChecks") },
      { short: "Disclosure", question: "What would the ComCom disclosure schedules show?", chart: view("disclosure") },
      { short: "By category", question: "What does a passenger of each category pay in each run?", chart: view("categoryPrices") },
    ],
  },
  {
    id: "changes",
    name: "What changed",
    datasets: [],
    steps: [
      { short: "Why it moved", question: "Why did the price move from the compared pricing to this one?", chart: view("whyMoved") },
      { short: "Bridge", question: "Which inputs move the price from the compared pricing to this one, and by how much?", chart: view("pricingBridge") },
    ],
  },
];

/** The story steps Overview links to under "Charts behind these" (UI-STORY-004): price first, then the chain behind it. */
export const OVERVIEW: readonly { question: string; topic: TopicId; step: number }[] = [
  { question: "What will airlines pay?", topic: "prices", step: 2 },
  { question: "What's in the price?", topic: "prices", step: 3 },
  { question: "How is traffic changing?", topic: "traffic", step: 1 },
  { question: "What is being built?", topic: "capex", step: 1 },
  { question: "What is the asset base becoming?", topic: "assets", step: 2 },
  { question: "How much revenue is needed?", topic: "revenue", step: 1 },
];

/** Nodes that are never a dataset of their own. */
const HIDDEN = new Set(["timegrid"]);

export function topic(id: TopicId): Topic {
  return TOPICS.find((t) => t.id === id)!;
}

/** The story tab a result node is explored under; a node no tab names (a new result) goes to Prices. */
export function topicOf(node: string): TopicId {
  return TOPICS.find((t) => t.datasets.includes(node))?.id ?? "prices";
}

/** Each tab's Explore datasets present in the results, in the tab's order, new results at the end of Prices. */
export function exploreDatasets(nodes: string[]): Record<TopicId, string[]> {
  const shown = nodes.filter((n) => !HIDDEN.has(n));
  const out = {} as Record<TopicId, string[]>;
  for (const t of TOPICS) {
    const named = t.datasets.filter((d) => shown.includes(d));
    const extra = t.id === "prices" ? shown.filter((n) => !TOPICS.some((x) => x.datasets.includes(n))).sort() : [];
    out[t.id] = [...named, ...extra];
  }
  return out;
}

/** A story step's tab, "st:<topic>:<step from 1>". */
export function storyTab(id: TopicId, step: number): `st:${string}` {
  return `st:${id}:${step}`;
}

/** Read a story tab back; a step outside the topic is clamped to its first or last step. Anything else is null. */
export function parseStoryTab(tab: string): { topic: TopicId; step: number } | null {
  const m = /^st:([a-zA-Z]+):(\d+)$/.exec(tab);
  const t = m && TOPICS.find((x) => x.id === m[1]);
  if (!t) return null;
  return { topic: t.id, step: Math.min(Math.max(Number(m![2]), 1), t.steps.length) };
}

/** The step after this one: the next in the tab, else the next tab's first step; null after the last. */
export function nextStep(id: TopicId, step: number): { topic: TopicId; step: number } | null {
  const i = TOPICS.findIndex((t) => t.id === id);
  if (step < TOPICS[i]!.steps.length) return { topic: id, step: step + 1 };
  const t = TOPICS[i + 1];
  return t ? { topic: t.id, step: 1 } : null;
}

/** The step before this one: the previous in the tab, else the previous tab's last step; null before the first. */
export function previousStep(id: TopicId, step: number): { topic: TopicId; step: number } | null {
  const i = TOPICS.findIndex((t) => t.id === id);
  if (step > 1) return { topic: id, step: step - 1 };
  const t = TOPICS[i - 1];
  return t ? { topic: t.id, step: t.steps.length } : null;
}

/** Page addresses from before the stories: "views" (Key charts) is now Overview, "charts" (Saved charts) Key charts. */
export function upgradeTab(tab: string): string {
  // The Old chain tab is gone (UI-FLOW-003): its address opens How it works.
  // The capex what-if steps moved to the What-if tab (UI-SANDBOX-006).
  if (MOVED_TO_WHATIF.has(tab)) return "whatif";
  return tab === "views" ? "overview" : tab === "charts" ? "keycharts" : tab === "chain" ? "flow" : tab;
}

/**
 * The capex what-ifs, all on the What-if tab (UI-SANDBOX-006), after its questions: each project's price effect, moving,
 * resizing or dropping capex (kept as a version if wanted), and testing a new project.
 */
export const WHATIF_CAPEX_TOOLS: readonly StoryStep[] = [
  { short: "Price effect of each project", question: "How much does each capex project add to the price?", chart: view("capexEffect") },
  { short: "Move, resize or drop capex", question: "What if a project moved, grew, shrank or was dropped?", chart: view("capexWhatIf") },
  { short: "Test a new project", question: "What would a new project add to the price?", chart: view("projectTest") },
];

/** Addresses of the capex what-if steps the Capex and Projects tabs used to end with (UI-SANDBOX-006). */
const MOVED_TO_WHATIF = new Set(["st:capex:5", "st:capex:6", "st:projects:3"]);

/** The node a preset reads. */
export const PRESET_NODE: Record<PresetName, string> = {
  passengersByMarket: "input:traffic",
  forecastsCompared: "input:traffic",
  movementsByAircraft: "input:traffic",
  chargeVolumes: "charge_volumes",
  priceBuildUp: "price_build_up",
  priceSmoothing: "price_path",
};

/**
 * A preset's chart, built on the dataset's default chart (`base`): the measure and split the question needs, the chosen
 * version, and the compared-with version dashed. "forecastsCompared" draws one line per version instead.
 */
export function presetSpec(name: PresetName, base: ChartSpec, pick: { version: string; baseline: string | null }, versions: string[]): ChartSpec {
  const version = versions.includes(pick.version) ? pick.version : (versions[0] ?? pick.version);
  const { baseline: _b, ...rest } = base;
  const spec: ChartSpec = { ...rest, filters: { ...base.filters, ...(versions.length ? { Version: [version] } : {}) } };
  if (pick.baseline && versions.includes(pick.baseline) && pick.baseline !== version) spec.baseline = pick.baseline;
  const traffic = (measure: string, series: string): ChartSpec => ({ ...spec, measure, series, drill: null, type: "stacked" });
  switch (name) {
    case "passengersByMarket":
      return traffic("Passengers", "Market");
    case "movementsByAircraft":
      return traffic("Movements", "Aircraft");
    case "forecastsCompared": {
      const { Version: _v, ...filters } = spec.filters;
      const { baseline: _x, ...noBaseline } = spec;
      return { ...noBaseline, measure: "Passengers", series: "Version", filters, drill: null, type: "line" };
    }
    default:
      return spec;
  }
}

/** The story step that draws a chart (the first, in tab order), or null when no step does. */
export function stepOf(chart: StepChart): { topic: TopicId; step: number } | null {
  const same = (c: StepChart) => JSON.stringify(c) === JSON.stringify(chart);
  for (const t of TOPICS) {
    const i = t.steps.findIndex((s) => same(s.chart));
    if (i >= 0) return { topic: t.id, step: i + 1 };
  }
  return null;
}

/** Where each part of the airline assumptions page links to (UI-ASSUME-001): the step charting it. */
export const ASSUMPTION_LINKS = {
  returnLines: view("waccByYear"),
  assetBase: view("assetClasses"),
  opex: view("opexByDivision"),
  traffic: preset("passengersByMarket"),
  depreciation: view("assetRoll"),
} as const satisfies Record<string, StepChart>;

/** Whether a step is drawn by a ready-made view, saved to Key charts as a SavedView (UI-KEY-001). */
export function isReadyMade(step: StoryStep): step is StoryStep & { chart: Exclude<StepChart, { kind: "preset" }> } {
  return step.chart.kind !== "preset";
}

/**
 * The Key charts record for a ready-made step drawn with these versions (UI-KEY-001). Its id names the step and the
 * versions, so adding the same view with the same versions again replaces it, and with other versions adds another.
 */
export function savedViewOf(id: TopicId, step: number, pick: { version: string; baseline: string | null }): SavedView {
  const s = topic(id).steps[step - 1];
  if (!s || !isReadyMade(s)) throw new Error(`Step ${step} of ${id} is not a ready-made view`);
  const c = s.chart;
  const ref: SavedView["step"] = { kind: "view", name: c.name };
  const key = c.name;
  const baseline = pick.baseline && pick.baseline !== pick.version ? pick.baseline : null;
  return { kind: "view", id: `view:${id}:${c.kind}:${key}:${pick.version}:${baseline ?? ""}`, title: s.short, topic: id, step: ref, version: pick.version, baseline };
}

/** The story step a saved view draws, found by its chart wherever the step now sits; null when it has gone. */
export function findSavedStep(v: SavedView): { topic: TopicId; step: number; storyStep: StoryStep } | null {
  const t = TOPICS.find((x) => x.id === v.topic);
  if (!t) return null;
  const i = t.steps.findIndex((s) => {
    const c = s.chart;
    // A saved decision or decision summary (gone with the Options and Pricing tabs) finds no step.
    return c.kind === "view" && v.step.kind === "view" && c.name === v.step.name;
  });
  return i < 0 ? null : { topic: t.id, step: i + 1, storyStep: t.steps[i]! };
}
