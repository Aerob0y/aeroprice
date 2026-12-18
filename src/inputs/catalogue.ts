/**
 * Every input file the app reads, with one plain line on what it is for (DATA-003). The downloadable templates carry a
 * sheet for each: the Southlake Regional rows where Southlake has the file, else one example row (from the fictional
 * Ridgeway Alpine demo, or `EXAMPLES` below for files no bundled airport carries). Pure data.
 */
import type { ColumnRole, ColumnType } from "../contracts/table.js";

export interface InputFile {
  /** Dataset name, as on upload and in the marking. */
  name: string;
  /** What the file is for, in one line. */
  purpose: string;
  /** Needed for prices; the rest are optional. */
  required: boolean;
  /** For an optional file that changes prices: what the model does without it, in one line. */
  without?: string;
}

export const INPUT_FILES: readonly InputFile[] = [
  { name: "versions", purpose: "The versions (forecasts, options) and which one each builds on.", required: false },
  { name: "traffic", purpose: "Passengers, movements and aircraft weight by year, market and aircraft.", required: true },
  { name: "opex", purpose: "Operating costs by year and cost pool.", required: true },
  { name: "other_revenue", purpose: "Revenue other than the priced charges that the charges need not recover.", required: false, without: "nothing is taken off the revenue the charges must recover" },
  { name: "capex", purpose: "The capital plan: spend by year and project, with its asset class and commissioning date.", required: true },
  { name: "asset_classes", purpose: "Asset classes with their life, depreciation and revaluation.", required: true },
  { name: "assets", purpose: "The existing asset register: value, class, life and pool of each asset.", required: true },
  { name: "allocators", purpose: "How each cost and asset pool is shared out to the charges and other end points.", required: true },
  { name: "parameters", purpose: "WACC, CPI, tax rate, leverage, cost of debt and other rates, by version and year.", required: true },
  { name: "charges", purpose: "The charges to price, what each recovers and the volume it is levied on.", required: true },
  { name: "published_charges", purpose: "How the priced charges add up to the charges airlines see on the price list.", required: false },
  { name: "opex_forecast", purpose: "How each cost pool's opex grows after its input years, and from when.", required: false, without: "every cost pool grows the same way after its input years (Settings)" },
  { name: "chart_style", purpose: "Chart export sizes and colours.", required: false },
  { name: "wacc_scenarios", purpose: "Other WACC estimates to set beside the model's own (published or your own).", required: false },
  { name: "pricings", purpose: "Which opex, capex, traffic and parameters version each pricing uses, and its status.", required: false },
  { name: "period_plans", purpose: "Named sets of pricing periods that each pricing can choose from.", required: false },
  { name: "revaluations", purpose: "How assets are revalued, by class, pool, source or asset, and from when.", required: false, without: "assets are revalued by their class's rate, else CPI" },
  { name: "projects", purpose: "Assumptions for each capex project: class, life, commissioning, opex it adds.", required: false },
  { name: "washups", purpose: "Wash-ups: what is washed up (volumes, capex), when, and how it is paid back.", required: false, without: "nothing is washed up between forecast and actual" },
  { name: "disposals", purpose: "Assets taken out, in whole or part, with the date and any sale proceeds.", required: false, without: "no asset leaves the base except by its register's disposal date" },
  { name: "escalators", purpose: "Your own growth series (e.g. a construction cost index) to grow forecasts by.", required: false },
  { name: "interest_rates", purpose: "The rate at which interest is added to work in progress, by year.", required: false },
  { name: "past_prices", purpose: "Prices actually charged in past years, fixed in every pricing.", required: false, without: "every year's price is worked out afresh, past years too" },
  { name: "price_paths", purpose: "How prices move across a period: level, indexed to CPI, or agreed.", required: false },
  { name: "agreed_prices", purpose: "Prices agreed with airlines, by year and charge, for an agreed price path.", required: false },
  { name: "airline_agreements", purpose: "Prices agreed with an airline below the published price, by charge and years.", required: false, without: "every airline pays the published price" },
  { name: "incentives", purpose: "The cost of incentives offered to airlines, by year and end point, recovered like opex.", required: false, without: "no incentive costs are recovered" },
  { name: "reference_results", purpose: "Another model's prices, revenue, asset values and depreciation to check this one against; never shared.", required: false },
  { name: "benchmarks", purpose: "Other airports' public figures (per passenger, by year) to set beside this one on Other airports; never priced.", required: false },
  { name: "opening_position", purpose: "Where the last period left off: money still owed either way, and tax losses.", required: false, without: "the model starts owing nothing and with no tax losses" },
];

export interface ExampleColumn {
  name: string;
  role: ColumnRole;
  type: ColumnType;
}

/** One example row each for files no bundled airport carries (fictional values). */
export const EXAMPLES: Readonly<Record<string, { columns: readonly ExampleColumn[]; row: readonly string[] }>> = {
  period_plans: {
    columns: [
      { name: "Plan", role: "dimension", type: "string" },
      { name: "Periods", role: "attribute", type: "string" },
      { name: "Description", role: "attribute", type: "string" },
    ],
    row: ["Five-year periods", "PSE4: FY2028-FY2032; PSE5: FY2033-FY2037", "Two five-year periods from FY2028"],
  },
  escalators: {
    columns: [
      { name: "Escalator", role: "dimension", type: "string" },
      { name: "Date", role: "date", type: "date" },
      { name: "Rate", role: "fact", type: "decimal" },
    ],
    row: ["Construction cost", "2027-06-30", "0.035"],
  },
  reference_results: {
    columns: [
      { name: "Measure", role: "dimension", type: "string" },
      { name: "Year", role: "dimension", type: "string" },
      { name: "Charge", role: "dimension", type: "string" },
      { name: "Class", role: "dimension", type: "string" },
      { name: "Value", role: "fact", type: "decimal" },
    ],
    row: ["Price", "FY2028", "International passenger", "", "12.34"],
  },
  benchmarks: {
    columns: [
      { name: "Airport", role: "dimension", type: "string" },
      { name: "Year", role: "dimension", type: "string" },
      { name: "Measure", role: "dimension", type: "string" },
      { name: "Part", role: "dimension", type: "string" },
      { name: "Value", role: "fact", type: "decimal" },
      { name: "Unit", role: "attribute", type: "string" },
      { name: "Source", role: "attribute", type: "string" },
    ],
    row: ["Harbourside Regional", "FY2025", "Aeronautical revenue per passenger", "Airfield", "7.85", "NZ$ per passenger", "Example only"],
  },
  airline_agreements: {
    columns: [
      { name: "Airline", role: "dimension", type: "string" },
      { name: "Charge", role: "dimension", type: "string" },
      { name: "From", role: "attribute", type: "string" },
      { name: "To", role: "attribute", type: "string" },
      { name: "Agreed price", role: "attribute", type: "decimal" },
      { name: "Discount", role: "attribute", type: "string" },
    ],
    row: ["Airline A", "Domestic jet passenger", "FY2027", "FY2029", "", "10%"],
  },
  interest_rates: {
    columns: [
      { name: "Version", role: "dimension", type: "string" },
      { name: "Date", role: "date", type: "date" },
      { name: "Rate", role: "fact", type: "decimal" },
    ],
    row: ["Base", "2027-06-30", "0.06"],
  },
  past_prices: {
    columns: [
      { name: "Date", role: "date", type: "date" },
      { name: "Charge", role: "dimension", type: "string" },
      { name: "Price", role: "fact", type: "decimal" },
    ],
    row: ["2027-06-30", "International passenger", "11.20"],
  },
  price_paths: {
    columns: [
      { name: "Version", role: "dimension", type: "string" },
      { name: "Target", role: "attribute", type: "string" },
      { name: "Growth", role: "fact", type: "decimal" },
      { name: "Start", role: "attribute", type: "string" },
      { name: "End", role: "attribute", type: "string" },
    ],
    row: ["Base", "price_real", "0", "", ""],
  },
  agreed_prices: {
    columns: [
      { name: "Version", role: "dimension", type: "string" },
      { name: "Date", role: "date", type: "date" },
      { name: "Charge", role: "dimension", type: "string" },
      { name: "Price", role: "fact", type: "decimal" },
    ],
    row: ["Base", "2028-06-30", "International passenger", "11.50"],
  },
  incentives: {
    columns: [
      { name: "Version", role: "dimension", type: "string" },
      { name: "Date", role: "date", type: "date" },
      { name: "End point", role: "dimension", type: "string" },
      { name: "Scheme", role: "attribute", type: "string" },
      { name: "Amount", role: "fact", type: "decimal" },
    ],
    row: ["Base", "2028-06-30", "Airfield", "New route discount", "150"],
  },
  opening_position: {
    columns: [
      { name: "Version", role: "dimension", type: "string" },
      { name: "End point", role: "dimension", type: "string" },
      { name: "Charge", role: "dimension", type: "string" },
      { name: "Tax losses", role: "fact", type: "decimal" },
      { name: "Carried amount", role: "fact", type: "decimal" },
    ],
    row: ["Base", "", "International passenger", "", "250"],
  },
};
