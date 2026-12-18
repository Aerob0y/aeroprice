/**
 * The worked example (UI-EXPLAIN-001 to 003): a ten-year fictional airport with round numbers, one asset base and one
 * passenger charge, built up one idea at a time. Each step is a whole small model run through the same engine as any
 * airport, so every number shown is the engine's own, never typed. Pure apart from the engine run.
 */
import type { ModelState } from "../contracts/state.js";
import type { Table } from "../contracts/table.js";
import { modelNodes } from "../calc/registry.js";
import { Engine } from "../engine/engine.js";
import { loadCsv } from "../inputs/load.js";

/** The ideas, in the order they are added; step n has the first n. */
export const EXPLAINER_STEPS = [
  { id: "return", name: "Return", says: "The airport earns a return on the value of what it owns: 7% of $120m is $8.4m a year, from a million passengers." },
  { id: "depreciation", name: "Depreciation", says: "Assets wear out, so their value is paid back over their lives: the runway's $100m over 50 years, the terminal's $20m over 20." },
  { id: "life", name: "Asset life", says: "A shorter life pays the value back faster: the runway now has 25 years left, so depreciation and the price rise and the asset base falls faster." },
  { id: "opexTax", name: "Opex and tax", says: "Running costs ($3m a year) are passed through, and tax at 28% is added on the return the airport keeps." },
  { id: "capex", name: "Sustaining capex", says: "Spending $4m a year to keep the airport going adds to the asset base, which earns a return and is depreciated in turn." },
  { id: "periods", name: "Pricing periods", says: "Prices are set for five years at a time: one price for each period, so revenue and costs match over the period, not each year." },
  { id: "timing", name: "Timing", says: "Money comes and goes through the year, not on its last day: here, as the Commerce Commission times it, revenue 148 days and spending 182 days before each year end, and the asset base at the start and end of each period." },
  { id: "revaluation", name: "Revaluation", says: "Assets are revalued by inflation (2% a year). The gain is income, so it comes off the revenue needed, while the asset base it earns a return on grows." },
  { id: "disposal", name: "Disposal", says: "The terminal is taken out of the asset base at the end of FY2031, so it stops earning a return and being depreciated." },
  { id: "tilt", name: "Tilted pricing", says: "A tilt makes the price rise 2% each year within a period instead of staying level, with the same value recovered over the period." },
  { id: "carried", name: "Carried balance", says: "$5m the airport over-recovered last period is carried into this one and handed back to airlines, here through the first year's price." },
] as const;
export type ExplainerStepId = (typeof EXPLAINER_STEPS)[number]["id"];

const V = "Example";
const FIRST = 2027;
const LAST = 2036;
const fys = Array.from({ length: LAST - FIRST + 1 }, (_, i) => FIRST + i);

const col = (name: string, role: string, type: string, unit?: string) => ({ name, role, type, ...(unit ? { unit } : {}) });
const MARKING: Record<string, { columns: ReturnType<typeof col>[]; hierarchies?: { name: string; levels: string[] }[] }> = {
  traffic: { columns: [col("Version", "dimension", "string"), col("Date", "date", "date"), col("Market", "dimension", "string"), col("Aircraft", "dimension", "string"), col("Passengers", "fact", "integer", "passengers"), col("Movements", "fact", "integer", "movements"), col("MCTOW", "fact", "integer", "tonnes")] },
  opex: { columns: [col("Version", "dimension", "string"), col("Date", "date", "date"), col("Division", "dimension", "string"), col("Pool", "attribute", "string"), col("Amount", "fact", "decimal", "NZD000")] },
  capex: { columns: [col("Version", "dimension", "string"), col("Date", "date", "date"), col("Project", "dimension", "string"), col("Class group", "dimension", "string"), col("Asset class", "dimension", "string"), col("Pool", "attribute", "string"), col("Amount", "fact", "decimal", "NZD000"), col("Commissioning date", "attribute", "date")] },
  asset_classes: { columns: [col("Class group", "dimension", "string"), col("Asset class", "dimension", "string"), col("Life years", "fact", "integer", "years"), col("Method", "attribute", "string"), col("Revalued", "attribute", "string")] },
  assets: { columns: [col("Asset ID", "dimension", "string"), col("Class group", "dimension", "string"), col("Asset class", "dimension", "string"), col("Pool", "attribute", "string"), col("Commissioning date", "attribute", "date"), col("Cost", "fact", "decimal", "NZD000"), col("Opening book value", "fact", "decimal", "NZD000"), col("Remaining life years", "fact", "integer", "years"), col("Disposal date", "attribute", "date")] },
  allocators: { columns: [col("Version", "dimension", "string"), col("Date", "date", "date"), col("From", "dimension", "string"), col("To", "dimension", "string"), col("Share", "fact", "decimal", "share")] },
  parameters: { columns: [col("Version", "dimension", "string"), col("Date", "date", "date"), col("Parameter", "dimension", "string"), col("Value", "fact", "decimal", "see Unit"), col("Unit", "attribute", "string")] },
  charges: { columns: [col("Charge", "dimension", "string"), col("Recovers", "attribute", "string"), col("Basis", "attribute", "string"), col("Market", "attribute", "string"), col("Aircraft", "attribute", "string")] },
  opening_position: { columns: [col("Version", "dimension", "string"), col("End point", "dimension", "string"), col("Charge", "dimension", "string"), col("Tax losses", "fact", "decimal"), col("Carried amount", "fact", "decimal")] },
};

const csv = (rows: (string | number)[][]) => rows.map((r) => r.join(",")).join("\n");

/** The example's input files at step `n` (1 to 11), as CSV text by dataset. */
export function explainerFiles(n: number): Record<string, string> {
  const has = (id: ExplainerStepId) => EXPLAINER_STEPS.findIndex((s) => s.id === id) < n;
  const runwayLife = has("life") ? 25 : 50;
  const files: Record<string, string> = {
    traffic: csv([["Version", "Date", "Market", "Aircraft", "Passengers", "Movements", "MCTOW"], ...fys.map((fy) => [V, `${fy - 1}-07-01`, "Domestic", "Jet", 1_000_000, 8_000, 400_000])]),
    opex: csv([["Version", "Date", "Division", "Pool", "Amount"], ...fys.map((fy) => [V, `${fy - 1}-07-01`, "Operations", "Airfield", has("opexTax") ? 3000 : 0])]),
    capex: csv([["Version", "Date", "Project", "Class group", "Asset class", "Pool", "Amount", "Commissioning date"], ...fys.map((fy) => [V, `${fy - 1}-07-01`, "Sustaining works", "Airfield", "Runway", "Airfield", has("capex") ? 4000 : 0, `${fy}-06-30`])]),
    asset_classes: csv([["Class group", "Asset class", "Life years", "Method", "Revalued"], ["Airfield", "Runway", runwayLife, has("depreciation") ? "Straight line" : "None", has("revaluation") ? "Y" : "N"], ["Terminal", "Building", 20, has("depreciation") ? "Straight line" : "None", has("revaluation") ? "Y" : "N"]]),
    assets: csv([["Asset ID", "Class group", "Asset class", "Pool", "Commissioning date", "Cost", "Opening book value", "Remaining life years", "Disposal date"], ["Runway", "Airfield", "Runway", "Airfield", "2000-06-30", 100000, 100000, runwayLife, ""], ["Terminal", "Terminal", "Building", "Airfield", "2000-06-30", 20000, 20000, 20, has("disposal") ? "2031-06-30" : ""]]),
    allocators: csv([["Version", "Date", "From", "To", "Share"], [V, "", "Airfield", "Aeronautical", 1]]),
    parameters: csv([["Version", "Date", "Parameter", "Value", "Unit"], [V, "", "WACC", 0.07, "rate"], [V, "", "Tax rate", has("opexTax") ? 0.28 : 0, "rate"], [V, "", "CPI", has("revaluation") ? 0.02 : 0, "rate"], ...(has("tilt") ? [[V, "", "Tilt", 0.02, "rate"]] : [])]),
    charges: csv([["Charge", "Recovers", "Basis", "Market", "Aircraft"], ["Passenger charge", "Aeronautical", "Passengers", "", ""]]),
  };
  if (has("carried")) files.opening_position = csv([["Version", "End point", "Charge", "Tax losses", "Carried amount"], [V, "", "Passenger charge", "", 5000]]);
  return files;
}

/** The example's settings at step `n`. */
export function explainerSettings(n: number): ModelState["settings"] {
  const has = (id: ExplainerStepId) => EXPLAINER_STEPS.findIndex((s) => s.id === id) < n;
  return {
    firstFY: FIRST,
    lastFY: LAST,
    yearEndMonth: 6,
    trafficVersion: V, opexVersion: V, capexVersion: V, allocatorVersion: V, parameterVersion: V,
    pricingPeriods: has("periods") ? `P1: FY${FIRST}-FY${FIRST + 4}; P2: FY${FIRST + 5}-FY${LAST}` : fys.map((fy) => `FY${fy}: FY${fy}-FY${fy}`).join("; "),
    cashFlowTiming: has("timing") ? "days" : "end-year",
    priceEscalation: "Flat",
    firstYearDepreciation: "next-year",
    revenueDaysBeforeYearEnd: 148,
    expenditureDaysBeforeYearEnd: 182,
  };
}

/** The example at step `n` as a model state. */
export function explainerState(n: number): ModelState {
  const datasets: Record<string, Table> = {};
  for (const [name, text] of Object.entries(explainerFiles(n))) {
    const { table, issues } = loadCsv(text, { dataset: name, ...MARKING[name]! });
    const errors = issues.filter((i) => i.level === "error");
    if (!table || errors.length) throw new Error(`explainer ${name}: ${errors.map((e) => e.message).join("; ")}`);
    datasets[name] = table;
  }
  return { datasets, settings: explainerSettings(n) };
}

/** One year of the worked table: the engine's figures for the example's one end point and charge. */
export interface ExplainerYear {
  fy: string;
  opening: string;
  closing: string;
  ret: string;
  depreciation: string;
  revaluation: string;
  opex: string;
  tax: string;
  needed: string;
  passengers: string;
  price: string;
  revenue: string;
}

const s = (v: unknown) => (v === null || v === undefined || v === "" ? "0" : String(v));

/**
 * UI-EXPLAIN-002: the worked table of a run's results, by year, from `building_blocks` (summed over end points) and
 * `prices` as they are; with more than one charge (an airport's own pricing), the passengers and average price per
 * passenger from `average_price`.
 */
export function explainerYears(results: Readonly<Record<string, Table | undefined>>, version: string = V): ExplainerYear[] {
  const blocks = (results.building_blocks?.rows ?? []).filter((r) => String(r.Version) === version);
  const prices = (results.prices?.rows ?? []).filter((r) => String(r.Version) === version);
  const average = (results.average_price?.rows ?? []).filter((r) => String(r.Version) === version);
  return [...new Set(prices.map((r) => String(r.FY)))].sort().map((fy) => {
    const b = blocks.filter((r) => String(r.FY) === fy);
    const p = prices.filter((r) => String(r.FY) === fy);
    const sum = (rows: typeof b, c: string) => rows.reduce((t, r) => t + Number(s(r[c])), 0).toString();
    return {
      fy,
      opening: sum(b, "Opening asset value"),
      closing: sum(b, "Closing asset value"),
      ret: sum(b, "Return on capital"),
      depreciation: sum(b, "Depreciation"),
      revaluation: sum(b, "Revaluation"),
      opex: sum(b, "Opex"),
      tax: sum(b, "Tax"),
      needed: sum(b, "Revenue requirement"),
      // One charge: its own volume and price; several: the average price per passenger (CALC-AVG).
      passengers: p.length === 1 ? s(p[0]!.Volume) : s(average.find((r) => String(r.FY) === fy)?.Passengers),
      price: p.length === 1 ? s(p[0]!.Price) : s(average.find((r) => String(r.FY) === fy)?.["Average price"]),
      revenue: sum(p, "Revenue"),
    };
  });
}

/** UI-EXPLAIN-001: run the example at step `n` through the engine. */
export function runExplainer(n: number): Record<string, Table> {
  const state = explainerState(n);
  const engine = new Engine(modelNodes(state.datasets));
  engine.run(state);
  return Object.fromEntries(engine.order.filter((id) => engine.has(id)).map((id) => [id, engine.result(id)]));
}

/** One of the four panels (UI-EXPLAIN-001): its title, unit, and series by year. */
export interface ExplainerPanel {
  title: string;
  unit: string;
  kind: "line" | "bars" | "stacked";
  series: { name: string; values: number[] }[];
}

/**
 * UI-EXPLAIN-001: the four linked panels from the worked table: asset values ($m, opening and closing), revenue
 * needed ($m, stacked by block, revaluation below zero), price per passenger ($) and passengers (millions).
 */
export function explainerPanels(years: readonly ExplainerYear[]): ExplainerPanel[] {
  const m = (v: string) => Number(v) / 1000;
  const of = (pick: (y: ExplainerYear) => number) => years.map(pick);
  return [
    { title: "Asset values", unit: "$m", kind: "line", series: [{ name: "Opening", values: of((y) => m(y.opening)) }, { name: "Closing", values: of((y) => m(y.closing)) }] },
    {
      title: "Revenue needed", unit: "$m", kind: "stacked",
      series: [
        { name: "Return", values: of((y) => m(y.ret)) },
        { name: "Depreciation", values: of((y) => m(y.depreciation)) },
        { name: "Opex", values: of((y) => m(y.opex)) },
        { name: "Tax", values: of((y) => m(y.tax)) },
        { name: "Revaluation", values: of((y) => m(y.revaluation)) },
      ].filter((x) => x.values.some((v) => v !== 0)),
    },
    { title: "Price per passenger", unit: "$", kind: "bars", series: [{ name: "Price", values: of((y) => Number(y.price)) }] },
    { title: "Passengers", unit: "millions", kind: "bars", series: [{ name: "Passengers", values: of((y) => Number(y.passengers) / 1_000_000) }] },
  ];
}
