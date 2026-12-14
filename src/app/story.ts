/**
 * The guided stories (UI-001, UI-STORY-001 to 005): the tab bar follows the model's logic chain, and each tab opens on a
 * short run of steps, one question and one chart each, that a reader walks through with Back and Next. Today's free
 * chart builder for each dataset sits under the tab's Explore switch. Pure, so the order and the walk can be tested.
 */
import type { ChartSpec, SavedView } from "../contracts/chart.js";
import type { Table } from "../contracts/table.js";
import type { DecisionId } from "../graphing/decisions.js";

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

export type TopicId = "traffic" | "opex" | "capex" | "assets" | "allocation" | "capexAllocation" | "wacc" | "pricingPeriods" | "escalators" | "revaluation" | "depreciation" | "usefulLives" | "remainingLives" | "pricing" | "revenue" | "prices" | "options";

/** A ready-made view from `components/Views.tsx`, drawn by name. */
export type ViewName =
  | "trafficChange"
  | "movements"
  | "opexByDivision"
  | "opexShare"
  | "opexPerPassenger"
  | "opexBridge"
  | "capexByGroup"
  | "capexByProject"
  | "capexPax"
  | "capexMoved"
  | "assetClasses"
  | "assetRoll"
  | "poolSplit"
  | "poolPricedShare"
  | "poolCarries"
  | "poolCarriesAssets"
  | "aeroShare"
  | "aeroShareAssets"
  | "chargeCosts"
  | "assetsByCharge"
  | "requiredRevenue"
  | "revenueBilled"
  | "cashFigures"
  | "parameters"
  | "pricePath"
  | "averagePrice"
  | "pricesInYear"
  | "airlineCharges"
  | "scenarioComparison"
  | "priceBridge"
  | "sensitivity"
  | "capexWhatIf"
  | "capexEffect"
  | "withoutPlan"
  | "comcomChecks"
  | "disclosure"
  | "waccCalculator"
  | "assumptions"
  | "pricingPeriods"
  | "pricingSettings"
  | "settingWhatIf"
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
  | "remainingLifeByPool";

/** A free chart builder (Explorer) chart, set up from a dataset's default chart. */
export type PresetName = "passengersByMarket" | "forecastsCompared" | "movementsByAircraft" | "chargeVolumes" | "priceBuildUp" | "priceSmoothing";

/** A decision step (GRA-DEC-001): the options for one pricing choice side by side, badged "Decision". */
export type StepChart = { kind: "view"; name: ViewName } | { kind: "preset"; preset: PresetName } | { kind: "decision"; decision: DecisionId } | { kind: "summary" };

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

/** Whether a step is a decision step, badged in the step buttons and heading (UI-STORY-009). */
export function isDecision(step: StoryStep): boolean {
  return step.chart.kind === "decision";
}

/**
 * How the top bar groups the story tabs (UI-NAV-001): the model's inputs and its outputs each sit under one drop-down,
 * and a tab in no group (Options) keeps its own button after them.
 */
export const TAB_GROUPS: readonly { id: "inputs" | "index" | "outputs"; name: string; topics: readonly TopicId[] }[] = [
  { id: "inputs", name: "Inputs", topics: ["traffic", "opex", "capex", "assets", "allocation", "capexAllocation"] },
  // The indices pricing runs on (UI-INDEX-001): the return, the periods and the escalators, each a tab of its own,
  // then how the asset base is revalued and used up (UI-INDEX-005).
  { id: "index", name: "Index", topics: ["wacc", "pricingPeriods", "escalators", "revaluation", "depreciation", "usefulLives", "remainingLives"] },
  { id: "outputs", name: "Outputs", topics: ["revenue", "prices"] },
];

/** The group a story tab sits under on the top bar, or null for a tab with its own button. */
export function groupOf(id: TopicId): (typeof TAB_GROUPS)[number] | null {
  return TAB_GROUPS.find((g) => g.topics.includes(id)) ?? null;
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
      { short: "Price effect", question: "How much does each project add to the price?", chart: view("capexEffect") },
      { short: "What if", question: "What if a project moved, grew, shrank or was dropped?", chart: view("capexWhatIf") },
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
      { short: "Priced share", question: "Is the aeronautical share changing?", chart: view("poolPricedShare") },
      { short: "Pool size", question: "How much opex does each pool carry?", chart: view("poolCarries") },
      { short: "By charge", question: "How much opex does each charge carry?", chart: view("chargeCosts") },
    ],
  },
  {
    id: "capexAllocation",
    name: "Capex allocation",
    datasets: ["allocated:capex", "allocated:asset_roll", "asset_totals"],
    steps: [
      { short: "Aeronautical share", question: "How much of the asset base is aeronautical?", chart: view("aeroShareAssets") },
      { short: "Pool split", question: "Where does each pool send its costs?", chart: view("poolSplit") },
      { short: "Pool size", question: "How much of the asset base does each pool carry?", chart: view("poolCarriesAssets") },
      { short: "By charge", question: "How much of the asset base does each charge carry?", chart: view("assetsByCharge") },
    ],
  },
  {
    // The Index drop-down (UI-INDEX-001 to 004): the WACC, the pricing periods and the escalators, each with its charts.
    id: "wacc",
    name: "WACC",
    datasets: ["input:parameters"],
    steps: [
      { short: "WACC scenarios", question: "What WACC do the scenarios and today's interest rates give?", chart: view("waccCalculator") },
      { short: "WACC by year", question: "What return does this pricing allow each year?", chart: view("waccByYear") },
    ],
  },
  {
    id: "pricingPeriods",
    name: "Pricing periods",
    datasets: ["periods"],
    steps: [
      { short: "Pricing periods", question: "What are the pricing periods?", chart: view("pricingPeriods") },
      { short: "Revenue by period", question: "How much revenue does each pricing period recover?", chart: view("periodRevenue") },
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
    // What is left of the levers (UI-NAV-002), kept as "Pricing (old)" until it finds a home.
    id: "pricing",
    name: "Pricing (old)",
    datasets: [],
    steps: [
      { short: "Settings", question: "What has this pricing set each lever to?", chart: view("pricingSettings") },
      { short: "What-if a setting", question: "What if one setting were different?", chart: view("settingWhatIf") },
    ],
  },
  {
    id: "revenue",
    name: "Revenue",
    datasets: ["building_blocks", "cash_figures", "input:other_revenue", "cpi_index"],
    steps: [
      { short: "Revenue needed", question: "How much revenue does the airport need each year?", chart: view("requiredRevenue") },
      { short: "Assumptions", question: "What are the key assumptions an airline should check first?", chart: view("assumptions") },
      { short: "Revenue billed", question: "What will the charges bill each year?", chart: view("revenueBilled") },
      { short: "Cash figures", question: "What cash figures does the funding model need?", chart: view("cashFigures") },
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
    ],
  },
  {
    id: "options",
    name: "Options",
    datasets: ["comparison", "airline_charges"],
    steps: [
      { short: "Decisions", question: "What did each decision change from the compared-with version?", chart: { kind: "summary" } },
      { short: "Prices compared", question: "How do the options' prices compare in one year?", chart: view("pricesInYear") },
      { short: "Side by side", question: "How do the options compare over the period?", chart: view("scenarioComparison") },
      { short: "Each airline", question: "What does each option cost each airline?", chart: view("airlineCharges") },
      { short: "What drives it", question: "What drives the difference in price?", chart: view("priceBridge") },
      { short: "Without capex", question: "What would prices be without the capital plan?", chart: view("withoutPlan") },
      { short: "Sensitivities", question: "How much would WACC, CPI or traffic move the price?", chart: view("sensitivity") },
    ],
  },
];

/** Overview (UI-STORY-004): one chart per stage, answer first (the price), then the chain behind it. */
export const OVERVIEW: readonly { question: string; topic: TopicId; step: number }[] = [
  { question: "What will airlines pay?", topic: "prices", step: 2 },
  { question: "What's in the price?", topic: "prices", step: 3 },
  { question: "What drives the change from the compared-with version?", topic: "options", step: 5 },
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
  return tab === "views" ? "overview" : tab === "charts" ? "keycharts" : tab;
}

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
  returnLines: view("pricingSettings"),
  assetBase: view("assetClasses"),
  opex: view("opexByDivision"),
  traffic: preset("passengersByMarket"),
  depreciation: view("assetRoll"),
} as const satisfies Record<string, StepChart>;

/** Whether a step is drawn by a ready-made view, decision or summary, saved to Key charts as a SavedView (UI-KEY-001). */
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
  const ref: SavedView["step"] = c.kind === "view" ? { kind: "view", name: c.name } : c.kind === "decision" ? { kind: "decision", decision: c.decision } : { kind: "summary" };
  const key = c.kind === "view" ? c.name : c.kind === "decision" ? c.decision : "summary";
  const baseline = pick.baseline && pick.baseline !== pick.version ? pick.baseline : null;
  return { kind: "view", id: `view:${id}:${c.kind}:${key}:${pick.version}:${baseline ?? ""}`, title: s.short, topic: id, step: ref, version: pick.version, baseline };
}

/** The story step a saved view draws, found by its chart wherever the step now sits; null when it has gone. */
export function findSavedStep(v: SavedView): { topic: TopicId; step: number; storyStep: StoryStep } | null {
  const t = TOPICS.find((x) => x.id === v.topic);
  if (!t) return null;
  const i = t.steps.findIndex((s) => {
    const c = s.chart;
    if (c.kind !== v.step.kind) return false;
    if (c.kind === "view" && v.step.kind === "view") return c.name === v.step.name;
    if (c.kind === "decision" && v.step.kind === "decision") return c.decision === v.step.decision;
    return c.kind === "summary";
  });
  return i < 0 ? null : { topic: t.id, step: i + 1, storyStep: t.steps[i]! };
}
