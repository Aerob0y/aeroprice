/**
 * The three-panel chart page (UI-LAB-001 to 006) that a story tab opens on: settings on the left, the chosen version's
 * chart in the middle, and a comparison on the right that shows the compared-with version's own chart or the
 * difference between the two. Its chart list is the tab's hand-picked charts (its story steps, at the top) and then
 * the charts generated from its datasets' column roles, each fact by each primary dimension (GRA-GEN-001).
 * This file holds the page's rules; `components/ChartPage.tsx` draws it.
 */
import { isFreeChart, isSavedView, type ChartData, type ChartSpec, type KeyChart, type SavedView } from "../contracts/chart.js";
import type { Table } from "../contracts/table.js";
import { generatedCharts, generatedKey } from "../graphing/generated.js";
import { nodeTitle } from "./names.js";
import { SENT_ON_DEMAND } from "../calc/registry.js";
import { presetSpec, topic, type PresetName, type StepChart, type TopicId, type ViewName } from "./story.js";

/** How the comparison panel shows the compared-with version (UI-LAB-002). */
export type CompareMode = "forecast" | "difference";

interface ChartBase {
  /** Stable within the page: a generated chart's "<fact>|<dimension>", or a hand-picked chart's own key. */
  id: string;
  /** The name in the chart list. */
  name: string;
  /** The question it answers, shown over the chart. */
  question: string;
  /** The heading it is listed under: "Selected" for hand-picked charts, else its fact. */
  group: string;
}

/** A chart the page draws itself from a result table, with Change this chart, Forecast and Difference. */
export interface SpecChart extends ChartBase {
  kind: "spec";
  node: string;
  /** Every version as its own line: the comparison panel has nothing to add (UI-LAB-002). */
  allVersions?: boolean;
  /** How it starts: a generated chart's spec, a story preset, or a measure and split of its own. */
  start: { kind: "generated"; spec: ChartSpec; fact: string; levels: string[] } | { kind: "preset"; preset: PresetName } | { kind: "custom"; spec: ChartSpec } | { kind: "fixed"; measure: string; series: string | null; type: ChartSpec["type"]; filters?: Record<string, string[]>; drill?: string; x?: string };
}

/**
 * A story step's ready-made chart, decision or table (a pricing-chain view): drawn as the story draws it. The
 * comparison panel draws the same view for the compared-with version; a view that compares versions itself has none.
 */
export interface StepItem extends ChartBase {
  kind: "step";
  /** The step's place in its tab, from 1. */
  step: number;
  chart: StepChart;
  ownCompare: boolean;
}

/** A result shown as a table (checks): the chosen version's rows, and the compared-with version's under Forecast. */
export interface TableItem extends ChartBase {
  kind: "table";
  node: string;
  /** A table drawn its own way: "airlinePeriods" is what each airline pays by pricing period (GRA-AIR-003); "airlineAgreements" the prices agreed below the published price (GRA-AGREE-001). */
  view?: "airlinePeriods" | "airlineAgreements" | "priceSolve";
}

export type PageChart = SpecChart | StepItem | TableItem;

/** What a tab's page lists beyond its story steps (UI-LAB-001). */
export interface PageConfig {
  /** Result nodes whose facts generate charts, optionally only some facts. */
  generate: { node: string; facts?: string[] }[];
  /** Hand-picked charts of the page's own, listed after the story steps. */
  extra?: { id: string; name: string; question: string; node: string; measure: string; series: string | null; type: ChartSpec["type"]; filters?: Record<string, string[]>; /** A hierarchy to drill through, from its top. */ drill?: string; /** The x axis when not FY. */ x?: string; /** Listed only when the model has the result (an optional input file). */ optional?: true }[];
  /** Results listed as tables (checks), after the charts the page picks. */
  tables?: { id: string; name: string; question: string; node: string; view?: TableItem["view"]; /** Listed only when the model has the result. */ optional?: true }[];
  /** Story steps left off the page (their job is done by the comparison panel), by step key. */
  skip?: string[];
}

/** The tabs drawn as the chart page, and what each lists. */
export const PAGES: Partial<Record<TopicId, PageConfig>> = {
  traffic: { generate: [{ node: "input:traffic" }], skip: ["view:trafficChange"] },
  wacc: { generate: [] },
  changes: { generate: [] },
  pricingPeriods: { generate: [] },
  escalators: { generate: [] },
  // Revaluation, Depreciation, Useful lives and Remaining lives (UI-INDEX-005): their steps, then the same measures
  // by asset class (drilling class group to asset class), pool and source, from `asset_lives`.
  revaluation: {
    generate: [],
    extra: [
      { id: "lives:reval:class", name: "Revaluation by asset class", question: "Which asset classes are revalued, and by how much?", node: "asset_lives", measure: "Revaluation", series: "Class group", type: "stacked", drill: "Asset classes" },
      { id: "lives:reval:pool", name: "Revaluation by pool", question: "How much of each pool is revalued?", node: "asset_lives", measure: "Revaluation", series: "Pool", type: "stacked" },
      { id: "lives:reval:source", name: "Revaluation, existing and new", question: "How much revaluation is on existing assets and how much on the capital plan?", node: "asset_lives", measure: "Revaluation", series: "Source", type: "stacked" },
      { id: "lives:reval:rate:pool", name: "Revaluation rate by pool", question: "At what rate is each pool revalued?", node: "asset_lives", measure: "Revaluation rate", series: "Pool", type: "line" },
    ],
  },
  depreciation: {
    generate: [],
    extra: [
      { id: "lives:dep:class", name: "Depreciation by asset class", question: "Which asset classes are depreciated, and by how much?", node: "asset_lives", measure: "Depreciation", series: "Class group", type: "stacked", drill: "Asset classes" },
      { id: "lives:dep:pool", name: "Depreciation by pool", question: "How much of each pool is depreciated?", node: "asset_lives", measure: "Depreciation", series: "Pool", type: "stacked" },
      { id: "lives:dep:source", name: "Depreciation, existing and new", question: "How much depreciation is on existing assets and how much on the capital plan?", node: "asset_lives", measure: "Depreciation", series: "Source", type: "stacked" },
      { id: "lives:ending:count", name: "Assets reaching end of life", question: "How many assets reach the end of their life each year?", node: "asset_lives", measure: "Lives ending", series: "Class group", type: "stacked", drill: "Asset classes" },
      { id: "lives:ending:pool", name: "End of life by pool", question: "Where are the assets reaching the end of their life?", node: "asset_lives", measure: "Gross value ending", series: "Pool", type: "stacked" },
      { id: "lives:dep:remaining", name: "Average remaining life", question: "How much life is left in the assets being depreciated?", node: "asset_lives", measure: "Average remaining life", series: "Class group", type: "line", drill: "Asset classes" },
    ],
  },
  // Disposals (UI-INDEX-006): its steps, then disposals, proceeds and gains by asset class, pool and source.
  disposals: {
    generate: [],
    extra: [
      { id: "lives:disp:class", name: "Disposals by asset class", question: "Which asset classes leave the asset base, and at what value?", node: "asset_lives", measure: "Disposals", series: "Class group", type: "stacked", drill: "Asset classes" },
      { id: "lives:disp:pool", name: "Disposals by pool", question: "Which pools do the disposals come out of?", node: "asset_lives", measure: "Disposals", series: "Pool", type: "stacked" },
      { id: "lives:disp:source", name: "Disposals, existing and new", question: "Are the disposals existing assets or the capital plan?", node: "asset_lives", measure: "Disposals", series: "Source", type: "stacked" },
      { id: "lives:disp:proceeds", name: "Sale proceeds by asset class", question: "What do the disposals sell for?", node: "asset_lives", measure: "Disposal proceeds", series: "Class group", type: "stacked", drill: "Asset classes" },
      { id: "lives:disp:gain", name: "Gain or loss on sale by asset class", question: "Which disposals sell for more than their value, and which for less?", node: "asset_lives", measure: "Gain on disposal", series: "Class group", type: "stacked", drill: "Asset classes" },
    ],
  },
  usefulLives: {
    generate: [],
    extra: [
      { id: "lives:useful:class", name: "Useful life by asset class", question: "How long is each asset class meant to last?", node: "asset_lives", measure: "Average useful life", series: "Class group", type: "line", drill: "Asset classes" },
      { id: "lives:useful:source", name: "Useful life, existing and new", question: "Do the new assets last longer than the existing ones?", node: "asset_lives", measure: "Average useful life", series: "Source", type: "line" },
      { id: "lives:useful:all", name: "Useful life, all assets", question: "How long are the assets in service meant to last on average?", node: "asset_lives", measure: "Average useful life", series: null, type: "line" },
    ],
  },
  remainingLives: {
    generate: [],
    extra: [
      { id: "lives:remaining:class", name: "Remaining life by asset class", question: "How much life is left in each asset class?", node: "asset_lives", measure: "Average remaining life", series: "Class group", type: "line", drill: "Asset classes" },
      { id: "lives:remaining:source", name: "Remaining life, existing and new", question: "How much life is left in the existing assets and the new ones?", node: "asset_lives", measure: "Average remaining life", series: "Source", type: "line" },
      { id: "lives:remaining:all", name: "Remaining life, all assets", question: "How much life is left in the assets in service on average?", node: "asset_lives", measure: "Average remaining life", series: null, type: "line" },
      { id: "lives:remaining:ending", name: "Gross value reaching end of life", question: "How much of the asset base reaches the end of its life each year?", node: "asset_lives", measure: "Gross value ending", series: "Class group", type: "stacked", drill: "Asset classes" },
    ],
  },
  // Wash-ups (UI-WASHUP-004): its steps, then the washups file's results by charge, project and direction.
  washups: {
    generate: [],
    extra: [
      { id: "washups:charge", name: "Washed up by charge", question: "Which charges does each year's wash-up fall on?", node: "washups", measure: "Washed up", series: "Charge", type: "stacked" },
      { id: "washups:project", name: "Capex washed up by project", question: "Which capex projects are washed up?", node: "washups", measure: "Washed up", series: "Project", type: "stacked" },
      { id: "washups:direction", name: "Refunds and recoveries", question: "How much is refunded to airlines and how much recovered from them?", node: "washups", measure: "Carried to next period", series: "Direction", type: "stacked" },
      { id: "washups:paid:charge", name: "Payments by charge", question: "Which charges are the payments made on?", node: "washup_payments", measure: "Payment", series: "Charge", type: "stacked" },
    ],
  },
  // Opex (UI-PAGE-001): the four pricing-chain steps, then the opex inputs and the opex forecast by their dimensions.
  opex: { generate: [{ node: "input:opex" }, { node: "opex_forecast" }] },
  // Capex (UI-PAGE-005): its steps, then the capital plan by plan (drilling to project) and by asset class.
  // Then capex commissioned by pool (GRA-READY-002), from the asset roll-forward's additions from the capital plan.
  capex: {
    generate: [{ node: "input:capex" }],
    extra: [
      { id: "capex:commissioned:pool", name: "Commissioned capex by pool", question: "How much capex is commissioned into each pool each year?", node: "asset_roll", measure: "Additions", series: "Pool", type: "stacked", filters: { Source: ["Capital plan"] } },
    ],
  },
    // Allocation is two tabs (UI-PAGE-006), hand-picked only: generated charts repeated the steps ("by Charge") or the
  // Compare panel ("by Version"). Opex allocation: its steps, then opex by end point.
  allocation: {
    generate: [],
    extra: [
      { id: "alloc:opex", name: "Opex by end point", question: "Where does opex end up?", node: "allocated:opex", measure: "Amount", series: "End point", type: "stacked" },
    ],
  },
  // Capex allocation: its steps, then capex, the asset base and depreciation by end point.
  capexAllocation: {
    generate: [],
    extra: [
      { id: "alloc:capex", name: "Capex by end point", question: "Where does capex end up?", node: "allocated:capex", measure: "Amount", series: "End point", type: "stacked" },
      { id: "alloc:closing", name: "Asset base by end point", question: "Where does the asset base end up at each year end?", node: "asset_totals", measure: "Closing", series: "End point", type: "stacked" },
      { id: "alloc:depreciation", name: "Depreciation by end point", question: "Where does depreciation end up?", node: "asset_totals", measure: "Depreciation", series: "End point", type: "stacked" },
    ],
  },
  // Projects (UI-PROJ-001): the register, then what each project adds, by plan drilling to project, from `project_impacts`.
  projects: {
    generate: [],
    extra: [
      { id: "proj:perpax", name: "Price per passenger by project", question: "What does each project add to the price per passenger each year?", node: "project_impacts", measure: "Per passenger", series: "Plan", type: "stacked", drill: "Capital plan" },
      { id: "proj:period", name: "Level price per passenger by project", question: "What does each project add to the price per passenger over each pricing period?", node: "project_impacts", measure: "Period average per passenger", series: "Plan", type: "stacked", drill: "Capital plan" },
      { id: "proj:rr", name: "Revenue requirement by project", question: "How much revenue does each project need each year?", node: "project_impacts", measure: "Revenue requirement", series: "Plan", type: "stacked", drill: "Capital plan" },
      { id: "proj:charged", name: "Charged revenue requirement by project", question: "How much of that do the charges carry?", node: "project_impacts", measure: "Charged revenue requirement", series: "Plan", type: "stacked", drill: "Capital plan" },
      { id: "proj:spend", name: "Spend by project", question: "How much is spent on each project, and when?", node: "project_impacts", measure: "Spend", series: "Plan", type: "stacked", drill: "Capital plan" },
      { id: "proj:closing", name: "Asset value by project", question: "What is each project worth in the asset base at each year end?", node: "project_impacts", measure: "Closing value", series: "Plan", type: "stacked", drill: "Capital plan" },
      { id: "proj:opex", name: "Opex added by project", question: "How much opex does each project add?", node: "project_impacts", measure: "Opex", series: "Project", type: "stacked" },
      { id: "proj:status", name: "Price per passenger by status", question: "How much of the price comes from committed and from proposed projects?", node: "project_impacts", measure: "Per passenger", series: "Status", type: "stacked" },
    ],
  },
  // Asset base (UI-PAGE-002): its steps, the roll-forward by asset class from the asset roll-forward (built when
  // opened), then the asset register by its dimensions.
  assets: {
    generate: [{ node: "input:assets" }],
    extra: [
      // GRA-READY-001: the asset base as existing assets and the capital plan's additions, stacked.
      { id: "roll:source", name: "Asset base, existing and new", question: "How much of the asset base is today's assets, and how much the capital plan?", node: "asset_roll", measure: "Closing", series: "Source", type: "stacked" },
      { id: "roll:Opening", name: "Opening value by class", question: "What is the asset base worth at the start of each year?", node: "asset_roll", measure: "Opening", series: "Class group", type: "stacked", drill: "Asset classes" },
      { id: "roll:Depreciation", name: "Depreciation by class", question: "How much is depreciated each year?", node: "asset_roll", measure: "Depreciation", series: "Class group", type: "stacked", drill: "Asset classes" },
      { id: "roll:Revaluation", name: "Revaluation by class", question: "How much is the asset base revalued each year?", node: "asset_roll", measure: "Revaluation", series: "Class group", type: "stacked", drill: "Asset classes" },
      { id: "roll:Closing", name: "Closing value by class", question: "What is the asset base worth at each year end?", node: "asset_roll", measure: "Closing", series: "Class group", type: "stacked", drill: "Asset classes" },
    ],
  },
  // Revenue (UI-PAGE-003): its steps, the revenue requirement by end point and the CPI index (calculation results
  // with fixed shapes), then other revenue by its dimensions.
  revenue: {
    generate: [{ node: "input:other_revenue" }],
    extra: [
      { id: "bb:Revenue requirement", name: "Revenue requirement by end point", question: "Which end points need the revenue?", node: "building_blocks", measure: "Revenue requirement", series: "End point", type: "stacked" },
      { id: "cpi:CPI index", name: "CPI index", question: "How are prices indexed to inflation?", node: "cpi_index", measure: "CPI index", series: null, type: "line" },
    ],
  },
  // Prices (UI-PAGE-004): mostly calculation results, so mostly hand-picked: its steps (the price build-up and
  // smoothing are the page's own charts, so Forecast and Difference work on them), the checks as tables, then
  // revenue by charge generated from the prices table. Prices are rates and never stacked (GRA-017).
  // Then what each airline pays (UI-AIR-001): by year, by pricing period, by charge, and a table by period.
  prices: {
    generate: [{ node: "prices", facts: ["Revenue"] }],
    extra: [
      { id: "air:paid", name: "What each airline pays", question: "What does each airline pay each year?", node: "airline_charges", measure: "Paid", series: "Airline", type: "stacked" },
      { id: "air:period", name: "Each airline by pricing period", question: "What does each airline pay in each pricing period?", node: "airline_charges", measure: "Paid", series: "Airline", type: "bar", x: "Period" },
      { id: "air:charge", name: "Each airline by charge", question: "Which charges does each airline pay, over the years shown?", node: "airline_charges", measure: "Paid", series: "Charge", type: "stacked", x: "Airline" },
      // Airline agreements (UI-AIR-002): the revenue given up to prices agreed below the published price.
      { id: "air:gap", name: "Revenue given up to agreements", question: "How much revenue do prices agreed below the published price give up?", node: "airline_agreements", measure: "Gap", series: "Airline", type: "stacked", optional: true },
    ],
    tables: [
      { id: "table:airlinePeriods", name: "Airlines by pricing period", question: "What does each airline pay in each pricing period, and how does it change?", node: "airline_charges", view: "airlinePeriods" },
      { id: "table:airlineAgreements", name: "Airline agreements", question: "Which airlines pay less than the published price, and what does it give up?", node: "airline_agreements", view: "airlineAgreements", optional: true },
      { id: "table:priceSolve", name: "How the price is solved", question: "How does the revenue needed become each year's price?", node: "prices", view: "priceSolve" },
      { id: "table:horizon_checks", name: "Horizon checks", question: "Does anything in the forecast horizon need a look?", node: "horizon_checks" },
      { id: "table:confirmation", name: "Return confirmation", question: "Does each period's price give back exactly the return allowed?", node: "confirmation" },
    ],
  },
};

export function hasPage(id: TopicId): boolean {
  return id in PAGES;
}

/** Story presets that are a generated chart: the step looks it up by fact and dimension name (UI-LAB-001). */
export const PRESET_FACT: Partial<Record<PresetName, { node: string; fact: string; dimension: string }>> = {
  passengersByMarket: { node: "input:traffic", fact: "Passengers", dimension: "Market" },
  movementsByAircraft: { node: "input:traffic", fact: "Movements", dimension: "Aircraft" },
  forecastsCompared: { node: "input:traffic", fact: "Passengers", dimension: "Version" },
};

/**
 * Story views that draw the same picture as a generated chart (GRA-TRAF-001): the page lists only the generated one, and
 * the step, kept views and pins open it.
 */
export const VIEW_FACT: Partial<Record<ViewName, { node: string; fact: string; dimension: string }>> = {
  movements: { node: "input:traffic", fact: "Movements", dimension: "Market" },
};

/** The generated chart a "view:<name>" id stands for (VIEW_FACT), when the page lists it; otherwise the id itself. */
function standsFor(charts: readonly PageChart[], id: string): string {
  const f = id.startsWith("view:") ? VIEW_FACT[id.slice(5) as ViewName] : undefined;
  return (f && generatedId(charts, f.node, f.fact, f.dimension)) ?? id;
}

/** Ready-made views that compare the versions themselves, so the comparison panel has nothing to add. */
/** How a ready-made view that is plain data starts as an editable chart (UI-LAB-010). */
type FixedStart = { node: string; measure: string; series: string | null; type: ChartSpec["type"]; filters?: Record<string, string[]>; drill?: string; x?: string };

/**
 * Story steps whose ready-made view is plain data, each as the chart it draws, so the page lists it as an ordinary
 * chart that Change this chart can edit (UI-LAB-010). Views drawn their own way (bridges, two axes, combined measures,
 * tables, calculators) stay ready-made.
 */
export const EDITABLE_VIEWS: Partial<Record<ViewName, FixedStart>> = {
  opexByDivision: { node: "opex_forecast", measure: "Amount", series: null, type: "stacked", drill: "Cost structure" },
  opexShare: { node: "opex_share", measure: "Priced share", series: "Division", type: "line" },
  capexByGroup: { node: "input:capex", measure: "Amount", series: "Group", type: "stacked" },
  assetClasses: { node: "asset_roll", measure: "Closing", series: null, type: "stacked", drill: "Asset classes" },
  chargeCosts: { node: "charge_costs", measure: "Opex", series: "Charge", type: "stacked" },
  assetsByCharge: { node: "charge_costs", measure: "Asset base", series: "Charge", type: "stacked" },
  revenueBilled: { node: "prices", measure: "Revenue", series: "Charge", type: "stacked" },
  pricePath: { node: "prices", measure: "Price", series: "Charge", type: "line", filters: { Basis: ["Passengers"] } },
  averagePrice: { node: "average_price", measure: "Average price", series: null, type: "line" },
  escalatorRates: { node: "escalator_rates", measure: "Rate", series: "Escalator", type: "line" },
  revaluationByClass: { node: "asset_lives", measure: "Revaluation", series: "Class group", type: "stacked", drill: "Asset classes" },
  revaluationRate: { node: "asset_lives", measure: "Revaluation rate", series: "Class group", type: "line" },
  depreciationByClass: { node: "asset_lives", measure: "Depreciation", series: "Class group", type: "stacked", drill: "Asset classes" },
  livesEnding: { node: "asset_lives", measure: "Gross value ending", series: "Class group", type: "stacked", drill: "Asset classes" },
  disposalsByClass: { node: "asset_lives", measure: "Disposals", series: "Class group", type: "stacked", drill: "Asset classes" },
  usefulLifeByClass: { node: "asset_lives", measure: "Average useful life", series: "Class group", type: "line", drill: "Asset classes" },
  usefulLifeByPool: { node: "asset_lives", measure: "Average useful life", series: "Pool", type: "line" },
  remainingLifeByClass: { node: "asset_lives", measure: "Average remaining life", series: "Class group", type: "line", drill: "Asset classes" },
  remainingLifeByPool: { node: "asset_lives", measure: "Average remaining life", series: "Pool", type: "line" },
};

const OWN_COMPARE = new Set(["view:projectTest", "view:pricingPeriods", "view:trafficChange", "view:opexBridge", "view:capexMoved", "view:waccCalculator", "view:capexWhatIf", "view:revenueSplit", "view:categoryPrices", "view:pricingBridge", "view:changeCapex", "view:changeOpex", "view:changeTraffic", "view:changeAllocation", "view:whyMoved"]);

/** A story step's key: "view:<name>" or "preset:<name>". */
export function stepKey(chart: StepChart): string {
  return chart.kind === "view" ? `view:${chart.name}` : `preset:${chart.preset}`;
}

/** Heading for hand-picked charts in the list. */
export const SELECTED = "Selected charts";
/** Heading for tables and checks in the list. */
export const TABLES = "Tables and checks";

/**
 * The page's charts, in list order (UI-LAB-001): the tab's story steps (hand-picked, a preset that is a generated
 * chart left to its fact), the page's own extra charts, then the generated charts grouped by fact (GRA-GEN-001). Nodes
 * with no results yet list nothing.
 */
export function pageCharts(id: TopicId, results: Readonly<Record<string, Table>>): PageChart[] {
  const config = PAGES[id] ?? { generate: [] };
  const out: PageChart[] = [];
  topic(id).steps.forEach((s, i) => {
    const key = stepKey(s.chart);
    if (config.skip?.includes(key)) return;
    if (s.chart.kind === "preset") {
      if (PRESET_FACT[s.chart.preset]) return;
      out.push({ kind: "spec", id: key, name: s.short, question: s.question, group: SELECTED, node: presetNode(s.chart.preset), start: { kind: "preset", preset: s.chart.preset } });
      return;
    }
    if (VIEW_FACT[s.chart.name]) return;
    const fixed = s.chart.kind === "view" ? EDITABLE_VIEWS[s.chart.name] : undefined;
    // A plain-data view whose result is there is listed as an editable chart, under the step's own id (UI-LAB-010).
    const sign = fixed ? (SENT_ON_DEMAND as Readonly<Record<string, string>>)[fixed.node] : undefined;
    if (fixed && (results[fixed.node] || (sign && results[sign]))) {
      const { node, ...start } = fixed;
      out.push({ kind: "spec", id: key, name: s.short, question: s.question, group: SELECTED, node, start: { kind: "fixed", ...start } });
      return;
    }
    out.push({ kind: "step", id: key, name: s.short, question: s.question, group: SELECTED, step: i + 1, chart: s.chart, ownCompare: s.chart.kind !== "view" || OWN_COMPARE.has(key) });
  });
  for (const e of config.extra ?? []) {
    if (e.optional && !results[e.node]) continue;
    out.push({ kind: "spec", id: e.id, name: e.name, question: e.question, group: SELECTED, node: e.node, start: { kind: "fixed", measure: e.measure, series: e.series, type: e.type, ...(e.filters ? { filters: e.filters } : {}), ...(e.drill ? { drill: e.drill } : {}), ...(e.x ? { x: e.x } : {}) } });
  }
  for (const t of config.tables ?? []) if (!t.optional || results[t.node]) out.push({ kind: "table", id: t.id, name: t.name, question: t.question, group: TABLES, node: t.node, ...(t.view ? { view: t.view } : {}) });
  const several = config.generate.filter((g) => results[g.node]).length > 1;
  for (const g of config.generate) {
    const table = results[g.node];
    if (!table) continue;
    for (const c of generatedCharts(table, g.node)) {
      if (g.facts && !g.facts.includes(c.fact)) continue;
      // Several datasets on one page: each fact's group and chart names say which dataset they are from.
      const group = several ? `${nodeTitle(g.node)}: ${c.fact}` : c.fact;
      out.push({
        kind: "spec", id: several ? `${g.node}|${c.key}` : c.key, name: several ? `${c.name} (${nodeTitle(g.node)})` : c.name, group, node: g.node, start: { kind: "generated", spec: c.spec, fact: c.fact, levels: c.levels },
        question: c.dimension === "Version" ? `${c.fact} in each forecast` : `${c.fact} by ${c.dimension.toLowerCase()}`,
        ...(c.dimension === "Version" ? { allVersions: true } : {}),
      });
    }
  }
  return out;
}

/**
 * Charts a page could list that another page already does (UI-SITE-003), and where each is listed instead. A kept view or
 * an old link still opens them where they were.
 */
export const LISTED_ELSEWHERE: Partial<Record<TopicId, Readonly<Record<string, { topic: TopicId; id: string } | { page: string }>>>> = {
  capexAllocation: { "view:poolSplit": { topic: "allocation", id: "view:poolSplit" }, "view:poolShareYear": { topic: "allocation", id: "view:poolShareYear" } },
  assets: { "roll:Depreciation": { topic: "depreciation", id: "view:depreciationByClass" }, "roll:Revaluation": { topic: "revaluation", id: "view:revaluationByClass" } },
  depreciation: { "lives:dep:remaining": { topic: "remainingLives", id: "view:remainingLifeByClass" } },
  remainingLives: { "lives:remaining:ending": { topic: "depreciation", id: "view:livesEnding" } },
  prices: { "Revenue|Charge": { topic: "revenue", id: "view:revenueBilled" } },
  revenue: { "view:explainer": { page: "explainer" } },
  projects: { "proj:spend": { topic: "capex", id: "Amount|Plan" } },
};

/** What a chart draws, so two with the same key are the same picture whatever they are called (UI-SITE-003). */
export function drawingOf(c: PageChart, results: Readonly<Record<string, Table>>): string {
  if (c.kind === "step") return stepKey(c.chart);
  if (c.kind === "table") return `table:${c.node}:${c.view ?? ""}`;
  const s = c.start;
  if (s.kind === "preset") return `preset:${s.preset}`;
  if (s.kind === "custom") return c.id;
  const own = s.kind === "generated" ? { measure: s.fact, split: s.levels[0] ?? s.spec.series, x: s.spec.x, filters: s.spec.filters }
    : { measure: s.measure, split: s.drill ? results[c.node]?.hierarchies?.find((h) => h.name === s.drill)?.levels[0] ?? s.drill : s.series, x: s.x ?? "FY", filters: s.filters ?? {} };
  return JSON.stringify([c.node, own.measure, own.split, own.x, Object.entries(own.filters).sort(([a], [b]) => (a < b ? -1 : 1))]);
}

/** The charts a page lists (UI-SITE-003): its own, less those another page lists and any that repeats one before it. */
export function listedCharts(id: TopicId, charts: readonly PageChart[], results: Readonly<Record<string, Table>>): PageChart[] {
  const seen = new Set<string>();
  return charts.filter((c) => {
    if (LISTED_ELSEWHERE[id]?.[c.id]) return false;
    const key = drawingOf(c, results);
    return seen.has(key) ? false : !!seen.add(key);
  });
}

function presetNode(p: PresetName): string {
  return ({ passengersByMarket: "input:traffic", forecastsCompared: "input:traffic", movementsByAircraft: "input:traffic", chargeVolumes: "charge_volumes", priceBuildUp: "price_build_up", priceSmoothing: "price_path" } as const)[p];
}

/**
 * A generated chart's id in the page list, found by its fact and dimension names: the fact by that dimension, else by
 * the dimension it sits under (where it is a drill-down); null when the column has gone.
 */
export function generatedId(charts: readonly PageChart[], node: string, fact: string, dimension: string): string | null {
  const key = generatedKey(fact, dimension);
  const gen = charts.filter((c): c is SpecChart => c.kind === "spec" && c.node === node && c.start.kind === "generated" && c.start.fact === fact);
  const exact = gen.find((c) => c.id === key || c.id === `${node}|${key}`);
  const above = gen.find((c) => c.start.kind === "generated" && c.start.levels.includes(dimension));
  return (exact ?? above)?.id ?? null;
}

/**
 * The chart a story step opens on the page (UI-LAB-001): the step's own chart, or for a preset that is a generated chart
 * the chart with its fact and dimension; the first chart when it is missing.
 */
export function chartForStep(id: TopicId, step: number, charts: readonly PageChart[]): string {
  const s = topic(id).steps[step - 1];
  const first = charts[0]?.id ?? "";
  if (!s) return first;
  if (s.chart.kind === "preset") {
    const f = PRESET_FACT[s.chart.preset];
    if (f) return generatedId(charts, f.node, f.fact, f.dimension) ?? first;
  }
  const key = standsFor(charts, stepKey(s.chart));
  return charts.some((c) => c.id === key) ? key : first;
}

/** The chart in the list with this id, else the first; null on an empty list. */
export function pageChart(charts: readonly PageChart[], id: string): PageChart | null {
  return charts.find((c) => c.id === id) ?? charts[0] ?? null;
}

/**
 * A spec chart's starting spec, on the dataset's own default (`base`): the chart's measure, split and type, with no
 * version filter (the page sets it) and no dashed baseline (the comparison panel takes its place).
 */
export function labStartSpec(chart: SpecChart, base: ChartSpec, measures: readonly string[]): ChartSpec {
  const { baseline: _b, compare: _c, ...rest } = base;
  const { Version: _v, ...filters } = base.filters;
  const id = `${chart.node}:lab:${chart.id}`;
  if (chart.start.kind === "generated") return { ...chart.start.spec, id, title: chart.name };
  if (chart.start.kind === "custom") return { ...chart.start.spec, id, title: chart.name };
  if (chart.start.kind === "preset") {
    const p = presetSpec(chart.start.preset, base, { version: "", baseline: null }, []);
    const { baseline: _pb, compare: _pc, ...prest } = p;
    const { Version: _pv, ...pfilters } = p.filters;
    return { ...prest, id, title: chart.name, filters: pfilters };
  }
  const f = chart.start;
  return {
    ...rest,
    id,
    title: chart.name,
    measure: f.measure && measures.includes(f.measure) ? f.measure : base.measure,
    series: f.measure ? f.series : base.series,
    drill: f.drill ? { hierarchy: f.drill, path: [] } : f.measure ? null : base.drill,
    type: f.type,
    ...(f.x ? { x: f.x } : {}),
    filters: { ...filters, ...(f.filters ?? {}) },
  };
}

/** The middle panel's spec: the chart for the chosen version alone (an all-versions chart keeps every version). */
export function mainSpec(spec: ChartSpec, chart: SpecChart, version: string, hasVersions: boolean): ChartSpec {
  const { baseline: _b, compare: _c, ...rest } = spec;
  if (chart.allVersions || !hasVersions) return rest;
  return { ...rest, filters: { ...spec.filters, Version: [version] } };
}

/**
 * Every version on one chart (UI-LAB-011): the chart's measure, summed over its split, one line or bar per version,
 * every version in the result (or those the chart's own Version filter keeps).
 */
export function everyVersionSpec(spec: ChartSpec): ChartSpec {
  const { baseline: _b, compare: _c, ...rest } = spec;
  return { ...rest, series: "Version", drill: null, type: rest.type === "stacked" || rest.type === "area" ? "line" : rest.type };
}

/**
 * The right panel's spec (UI-LAB-002): the same chart, with the same settings, for the compared-with version
 * ("forecast"), or the chosen version less the compared-with one ("difference"). Null when there is nothing to compare:
 * no compared-with version, the same version twice, no versions in the data, or a chart that already shows every version.
 */
export function compareSpec(spec: ChartSpec, chart: SpecChart, pick: { version: string; baseline: string | null }, mode: CompareMode, hasVersions: boolean): ChartSpec | null {
  if (chart.allVersions || !hasVersions || !pick.baseline || pick.baseline === pick.version) return null;
  const { baseline: _b, compare: _c, ...rest } = spec;
  if (mode === "forecast") return { ...rest, title: `${spec.title}: ${pick.baseline}`, filters: { ...spec.filters, Version: [pick.baseline] } };
  return {
    ...rest,
    title: `${spec.title}: change`,
    filters: { ...spec.filters, Version: [pick.version] },
    compare: { baseline: pick.baseline, mode: "difference" },
    // A change reads as side-by-side bars either side of zero; stacks and areas of gains and losses do not.
    type: spec.type === "line" ? "line" : "bar",
  };
}

/**
 * The comparison chart's data coloured like the middle chart's (UI-LAB-002): each series keeps its colour on both
 * sides, whichever series the comparison has.
 */
export function sameColours(data: ChartData, like: ChartData | null): ChartData {
  if (!like) return data;
  const groups = like.domain?.groups ?? like.series.map((s) => s.group ?? s.name);
  const extra = data.series.map((s) => s.group ?? s.name).filter((g) => !groups.includes(g));
  return { ...data, domain: { groups: [...groups, ...extra], versions: data.domain?.versions ?? like.domain?.versions ?? [] } };
}

/** Why the comparison panel is empty, in words; null when it has a chart. */
export function compareGap(chart: SpecChart, pick: { version: string; baseline: string | null }, hasVersions: boolean): string | null {
  if (!hasVersions) return "This data has no versions to compare.";
  if (chart.allVersions) return "This chart already shows every forecast.";
  if (!pick.baseline || pick.baseline === pick.version) return "Choose a version to compare with on the left.";
  return null;
}

/** The highest and lowest point a chart reaches as drawn: stacks add their positive and negative parts by category. */
export function extent(data: ChartData, type: ChartSpec["type"]): { min: number; max: number } {
  let min = 0;
  let max = 0;
  const stacked = type === "stacked" || type === "area";
  data.categories.forEach((_, i) => {
    let up = 0;
    let down = 0;
    for (const s of data.series) {
      const raw = s.values[i];
      if (raw === null || raw === undefined) continue;
      const v = Number(raw);
      if (stacked) {
        if (v >= 0) up += v;
        else down += v;
      } else {
        up = Math.max(up, v);
        down = Math.min(down, v);
      }
    }
    max = Math.max(max, up);
    min = Math.min(min, down);
  });
  return { min, max };
}

/** A round number at or beyond `v`, away from zero: 1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6 or 8 times a power of ten. */
export function roundUp(v: number): number {
  if (v === 0 || !Number.isFinite(v)) return 0;
  const sign = v < 0 ? -1 : 1;
  const a = Math.abs(v);
  let power = 1;
  while (power * 10 <= a) power *= 10;
  while (power > a) power /= 10;
  const step = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((m) => m * power >= a * (1 - 1e-12))!;
  return sign * step * power;
}

/**
 * One value axis for the middle and right charts when the right shows the compared-with forecast (UI-LAB-003), so the
 * same height means the same number on both; null when either chart is missing.
 */
export function sharedAxis(a: ChartData | null, b: ChartData | null, type: ChartSpec["type"]): { min: number; max: number } | null {
  if (!a || !b) return null;
  const x = extent(a, type);
  const y = extent(b, type);
  return { min: roundUp(Math.min(x.min, y.min)), max: roundUp(Math.max(x.max, y.max)) };
}

/** What the right panel shows: nothing, the compared-with forecast, or the difference (UI-LAB-002). */
export type CompareChoice = "none" | CompareMode | "every";

/** Trial-page chart ids (before the page was generated) and the generated chart each became. */
const TRIAL: Record<string, string> = {
  pax: generatedKey("Passengers", "Market"),
  airline: generatedKey("Passengers", "Airline"),
  movements: generatedKey("Movements", "Market"),
  aircraft: generatedKey("Movements", "Aircraft"),
  weight: generatedKey("MCTOW", "Weight band"),
  volumes: "preset:chargeVolumes",
  forecasts: generatedKey("Passengers", "Version"),
};

/** A kept view's id: "<node>:lab:<chart>:<none|forecast|difference>:<stamp>". */
const KEY = /^(.+?):lab:(.+):(none|forecast|difference|every):([^:]+)$/;

/** The node, page chart and comparison a Key charts entry kept from a chart page names; null for any other entry. */
export function parseKeyId(id: string): { node: string; chartId: string; compare: CompareChoice } | null {
  const m = KEY.exec(id);
  if (!m) return null;
  const node = m[1]!;
  const chartId = (node === "input:traffic" || node === "charge_volumes") && TRIAL[m[2]!] ? TRIAL[m[2]!]! : m[2]!;
  return { node, chartId, compare: m[3] as CompareChoice };
}

/**
 * The page as it stands, kept as a Key chart (UI-LAB-005): the chart with its settings and the chosen version, and the
 * comparison as Key charts draws it, the compared-with version dashed ("forecast") or the difference. Its id names the
 * chart and the comparison so the page can open it again as it was.
 */
export function labKeyChart(spec: ChartSpec, chart: SpecChart, pick: { version: string; baseline: string | null }, compare: CompareChoice, hasVersions: boolean, stamp: string, name = ""): ChartSpec {
  // Every version (UI-LAB-011), kept with the versions ticked and the shown one bold (UI-LAB-012).
  if (compare === "every" && hasVersions && !chart.allVersions) {
    const every = everyVersionSpec(spec);
    const title = name.trim() || (isOwnTitle(spec, chart) ? spec.title : `${chart.name}: every version`);
    return { ...every, id: `${chart.node}:lab:${chart.id}:every:${stamp}`, title, options: { ...(every.options ?? {}), boldSeries: pick.version } };
  }
  const main = mainSpec(spec, chart, pick.version, hasVersions);
  const other = compare === "none" || compare === "every" ? null : compareSpec(spec, chart, pick, compare, hasVersions);
  const shown: CompareChoice = other ? compare : "none";
  const title = name.trim() || (isOwnTitle(spec, chart) ? spec.title : keyTitle(chart, pick, shown, hasVersions));
  const out: ChartSpec = { ...main, id: `${chart.node}:lab:${chart.id}:${shown}:${stamp}`, title };
  if (shown === "forecast" && pick.baseline) out.baseline = pick.baseline;
  if (shown === "difference" && other?.compare) return { ...out, compare: other.compare, type: other.type };
  return out;
}

/** The name a kept view gets when none is typed (UI-LAB-005): the chart and its versions. */
export function keyTitle(chart: SpecChart, pick: { version: string; baseline: string | null }, shown: CompareChoice, hasVersions: boolean): string {
  if (chart.allVersions || !hasVersions) return chart.name;
  if (shown === "forecast") return `${chart.name}: ${pick.version} and ${pick.baseline}`;
  if (shown === "difference") return `${chart.name}: ${pick.version} less ${pick.baseline}`;
  return `${chart.name}: ${pick.version}`;
}

/** Whether the reader has given the chart a title of their own (UI-LAB-006). */
export function isOwnTitle(spec: ChartSpec, chart: SpecChart): boolean {
  return spec.title.trim() !== "" && spec.title !== chart.name;
}

/**
 * The middle and right charts' titles (UI-LAB-006): the reader's own title as typed in the middle, and with the
 * compared-with version or "change" on the right; otherwise the chart's name with its versions.
 */
export function panelTitles(spec: ChartSpec, chart: SpecChart, pick: { version: string; baseline: string | null }, mode: CompareMode, hasVersions: boolean): { main: string; other: string } {
  const own = isOwnTitle(spec, chart);
  const base = own ? spec.title : chart.name;
  const main = own ? spec.title : keyTitle(chart, pick, "none", hasVersions);
  const other = mode === "forecast" ? `${base}: ${pick.baseline ?? ""}` : own ? `${base}: change from ${pick.baseline ?? ""}` : `${base}: ${pick.version} less ${pick.baseline ?? ""}`;
  return { main, other };
}

/** A storyline entry: a chart kept from the page, or a ready-made step kept with its versions (UI-KEY-001). */
export type StoryEntry = ChartSpec | SavedView;

/** The page chart a Key charts entry opens on this page; null when it is not this page's or its chart has gone. */
export function entryChart(entry: KeyChart, id: TopicId, list: readonly PageChart[]): PageChart | null {
  if (isSavedView(entry)) {
    if (entry.topic !== id) return null;
    const key = entry.step.kind === "view" ? `view:${entry.step.name}` : entry.step.kind === "decision" ? `decision:${entry.step.decision}` : "summary";
    const at = standsFor(list, key);
    // A step rebuilt as an editable chart keeps the step's id, so views kept from it still open it (UI-LAB-010).
    return list.find((c) => (c.kind === "step" || c.kind === "spec") && c.id === at) ?? null;
  }
  if (!isFreeChart(entry)) return null;
  const k = parseKeyId(entry.id);
  if (!k) return null;
  return list.find((c) => c.kind === "spec" && c.node === k.node && c.id === k.chartId) ?? null;
}

/** The page's own Key charts, in Key charts order: its storyline (UI-LAB-005). */
export function labStory(charts: readonly KeyChart[], id: TopicId, list: readonly PageChart[]): StoryEntry[] {
  return charts.filter((c): c is StoryEntry => (isFreeChart(c) || isSavedView(c)) && entryChart(c, id, list) !== null);
}

/**
 * How to put the page back as a kept chart showed it: its chart, settings, versions and comparison. A chart whose
 * column has gone opens the first chart, with a note saying so (UI-LAB-005).
 */
export function openLabKeyChart(entry: ChartSpec, start: { version: string; baseline: string | null }, list: readonly PageChart[]): { chartId: string; compare: CompareChoice; pick: { version: string; baseline: string | null }; spec: ChartSpec | null; missing: boolean } {
  const k = parseKeyId(entry.id);
  const compare = k?.compare ?? "none";
  const found = k ? list.find((c): c is SpecChart => c.kind === "spec" && c.node === k.node && c.id === k.chartId) : undefined;
  if (!found) return { chartId: list[0]?.id ?? "", compare: "none", pick: start, spec: null, missing: true };
  const chart = found;
  if (compare === "every") {
    const { boldSeries, ...options } = entry.options ?? {};
    const version = boldSeries ?? start.version;
    const title = entry.title === `${chart.name}: every version` ? chart.name : entry.title;
    // The series picker keeps which versions are drawn; the chart goes back to its own split.
    const own = chart.start.kind === "generated" ? chart.start.spec : null;
    const spec: ChartSpec = { ...entry, id: `${chart.node}:lab:${chart.id}`, title, series: own?.series ?? entry.series, drill: own?.drill ?? null, options };
    return { chartId: chart.id, compare, pick: { version, baseline: start.baseline && start.baseline !== version ? start.baseline : null }, spec, missing: false };
  }
  const version = chart.allVersions ? start.version : (entry.compare ? (entry.filters.Version ?? []).find((v) => v !== entry.compare!.baseline) : entry.filters.Version?.[0]) ?? start.version;
  const baseline = entry.compare?.baseline ?? entry.baseline ?? (compare === "none" ? start.baseline : null);
  const { baseline: _b, compare: _c, ...rest } = entry;
  const { Version: _v, ...filters } = entry.filters;
  // A typed name stays as the chart's own title; the name made from the versions goes back to the chart's name.
  const made = keyTitle(chart, { version, baseline: baseline ?? null }, compare, true);
  const title = entry.title === made || entry.title === chart.name ? chart.name : entry.title;
  // A difference is drawn as bars; the page starts the chart again as stacked bars (or lines, kept as lines).
  const type = compare === "difference" ? (entry.type === "line" ? "line" : "stacked") : entry.type;
  const spec: ChartSpec = { ...rest, id: `${chart.node}:lab:${chart.id}`, title, filters: chart.allVersions ? entry.filters : filters, type };
  return { chartId: chart.id, compare, pick: { version, baseline: baseline && baseline !== version ? baseline : null }, spec, missing: false };
}

/** Where a storyline entry goes in the whole Key charts list when it moves up or down past its neighbour; null at an end. */
export function storyMove(charts: readonly KeyChart[], story: readonly StoryEntry[], id: string, step: -1 | 1): number | null {
  const i = story.findIndex((c) => c.id === id);
  const neighbour = story[i + step];
  if (i < 0 || !neighbour) return null;
  return charts.findIndex((c) => c.id === neighbour.id);
}

/**
 * Another tab sent to the Compare panel from the header (UI-NEXT-015): which tab, which of its charts (null for the
 * one it opens on), and a version held when locked (null to follow the version bar).
 */
export interface OtherTab {
  topic: TopicId;
  chartId: string | null;
  version: string | null;
}

/**
 * Two charts over the same years (UI-NEXT-015): when both run along financial years, each takes every year either has,
 * in order, with no value where it has none, so the same year sits in the same place on both. Otherwise unchanged.
 */
export function alignYears(a: ChartData, b: ChartData): [ChartData, ChartData] {
  const years = (d: ChartData) => d.categories.length > 0 && d.categories.every((c) => /^FY\d{4}$/.test(c));
  if (!years(a) || !years(b)) return [a, b];
  const all = [...new Set([...a.categories, ...b.categories])].sort();
  const fit = (d: ChartData): ChartData => {
    if (all.length === d.categories.length) return d;
    const at = all.map((c) => d.categories.indexOf(c));
    const pick = <T,>(xs: readonly T[]) => at.map((i) => (i < 0 ? null : xs[i] ?? null)) as (T | null)[];
    return {
      ...d,
      categories: all,
      series: d.series.map((s) => ({
        ...s,
        values: pick(s.values) as (string | null)[],
        ...(s.ratioParts ? { ratioParts: { ...s.ratioParts, numerator: pick(s.ratioParts.numerator) as (string | null)[], denominator: pick(s.ratioParts.denominator) as (string | null)[] } } : {}),
      })),
      ...(d.allYears ? { allYears: d.allYears } : {}),
    };
  };
  return [fit(a), fit(b)];
}

/**
 * The tag beside a Key chart (UI-LAB-005): the pricing it speaks for ("RPP"), or both when it compares ("RPP vs IPP");
 * a chart drawing every version has no tag. A Key chart keeps the pricing, not an input version, so it follows that
 * pricing's picks when they change.
 */
export function keyChartTag(entry: StoryEntry, list: readonly PageChart[]): string | null {
  if (isSavedView(entry)) return entry.baseline && entry.baseline !== entry.version ? `${entry.version} vs ${entry.baseline}` : entry.version || null;
  const o = openLabKeyChart(entry, { version: "", baseline: null }, list);
  if (o.missing) return null;
  const chart = list.find((c) => c.id === o.chartId);
  if (chart?.kind === "spec" && chart.allVersions) return null;
  if (!o.pick.version) return null;
  return o.compare !== "none" && o.pick.baseline ? `${o.pick.version} vs ${o.pick.baseline}` : o.pick.version;
}

/**
 * Pages whose Main charts start on story steps out of step order (UI-LAB-007, by step number): Prices leads with the price each
 * category of passenger pays (airfield and terminal added), then each charge, then the average; Capital plan has its
 * tables by project (UI-CAPPLAN-002) and year by year third to fifth, and Operating costs its breakdown second.
 */
const MAIN_STEPS: Partial<Record<TopicId, number[]>> = { prices: [7, 1, 2, 3, 4, 5, 6], capex: [1, 2, 7, 8, 6, 3, 4, 5], opex: [1, 6, 2, 3, 4, 5] };

/** The step a page opens on when sent to its first step (UI-LAB-007): Prices opens on By category. */
export function openingStep(id: TopicId): number {
  return MAIN_STEPS[id]?.[0] ?? 1;
}

/** The first choice on a page's bar, in place of a chart's id: its graphs all together (UI-NEXT-027). */
export const OVERVIEW = "overview";

/** How many charts a page pins as its Main charts before the reader pins their own (UI-LAB-007). */
export const MAIN_DEFAULT = 4;
/** Pages that pin more: Capital plan has its three tables beside its four charts, Operating costs its breakdown. */
const MAIN_COUNT: Partial<Record<TopicId, number>> = { capex: 7, opex: 5 };

/**
 * A page's Main charts (UI-LAB-007): the reader's pins kept in the model for this page, in pin order, dropping charts
 * the page no longer lists; with none kept, the charts the tab's story steps open on, in step order (a step that is a
 * generated chart gives that chart), then the other hand-picked charts, never a table, up to MAIN_DEFAULT (or the page's MAIN_COUNT).
 */
export function mainCharts(id: TopicId, list: readonly PageChart[], pinned: readonly string[] | undefined): PageChart[] {
  if (pinned) return [...new Set(pinned.map((p) => standsFor(list, p)))].flatMap((p) => list.filter((c) => c.id === p));
  const order = MAIN_STEPS[id] ?? topic(id).steps.map((_, i) => i + 1);
  const ids = [...order.map((n) => chartForStep(id, n, list)), ...list.filter((c) => c.group === SELECTED).map((c) => c.id)];
  const out: PageChart[] = [];
  for (const x of ids) {
    const c = list.find((y) => y.id === x);
    if (c && c.kind !== "table" && !out.includes(c)) out.push(c);
    if (out.length === (MAIN_COUNT[id] ?? MAIN_DEFAULT)) break;
  }
  return out;
}

/** The fact a listed chart draws; null for a hand-drawn view with none of its own. */
const factOf = (c: PageChart): string | null =>
  c.id === "preset:chargeVolumes" ? "Charge volumes"
    : c.kind !== "spec" ? null : c.start.kind === "generated" ? c.start.fact : c.start.kind === "custom" ? c.start.spec.measure : c.start.kind === "fixed" ? c.start.measure ?? null : null;

/** The charts of one of the pages a topic is split into (UI-NEXT-020). */
export const partCharts = (list: readonly PageChart[], part: { holds: (fact: string | null) => boolean }): PageChart[] => list.filter((c) => part.holds(factOf(c)));

/**
 * The bar of charts on such a page: the reader's own pins that are on it; with none there, the charts its steps open,
 * then the generated ones, up to MAIN_DEFAULT.
 */
export function partMains(id: TopicId, list: readonly PageChart[], part: { steps: readonly number[] }, pinned: readonly string[] | undefined): PageChart[] {
  const own = pinned ? mainCharts(id, list, pinned) : [];
  if (own.length) return own;
  const opens = part.steps.map((n) => list.find((c) => c.id === chartForStep(id, n, list))).filter((c): c is PageChart => !!c);
  return [...new Set([...opens, ...list.filter((c) => c.kind === "spec" && c.start.kind === "generated")])].slice(0, MAIN_DEFAULT);
}

/** The pins after pinning or unpinning a chart (UI-LAB-007): a new pin goes last. */
export function togglePin(id: TopicId, list: readonly PageChart[], pinned: readonly string[] | undefined, chart: string): string[] {
  const now = mainCharts(id, list, pinned).map((c) => c.id);
  return now.includes(chart) ? now.filter((x) => x !== chart) : [...now, chart];
}

/** The charts whose name, group or question holds every word typed in the search box (UI-LAB-007), case ignored. */
export function searchCharts(list: readonly PageChart[], query: string): PageChart[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [...list];
  return list.filter((c) => {
    const text = `${c.name} ${c.group} ${c.question}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** Heading for the reader's own charts, added from Change this chart (UI-LAB-006). */
export const CUSTOM = "Custom";

/**
 * A page's Custom charts as list entries (UI-LAB-006): each kept chart under its own name and id, in the order added,
 * left out when its result is not there.
 */
export function customCharts(custom: readonly ChartSpec[] | undefined, results: Readonly<Record<string, Table>>): SpecChart[] {
  return (custom ?? []).filter((c) => results[c.node]).map((c) => ({ kind: "spec", id: c.id, name: c.title, question: c.title, group: CUSTOM, node: c.node, start: { kind: "custom", spec: c } }));
}

/** Where a chart's kept changes live in the model (UI-LAB-006): "<tab>|<chart>". */
export const keptKey = (id: TopicId, chart: string) => `${id}|${chart}`;

/**
 * A chart's own spec for Add to charts (UI-LAB-006): the chart as changed, under a fresh id and the name given (else
 * the chart's name), without the page's version filter or comparison, so it draws whatever the list shows.
 */
export function customChart(spec: ChartSpec, chart: SpecChart, stamp: string, name: string): ChartSpec {
  const { baseline: _b, compare: _c, view: _v, note: _n, ...rest } = spec;
  const { Version: _version, ...filters } = rest.filters;
  return { ...rest, id: `custom:${stamp}`, title: name.trim() || (isOwnTitle(spec, chart) ? spec.title : chart.name), filters: chart.allVersions ? rest.filters : filters };
}

/** A view's name in the Views list (UI-LAB-005): its own name, else its title. */
export const viewName = (entry: StoryEntry): string => entry.view?.trim() || entry.title;
