/**
 * The pages UI's plain names (docs/plans/pages-ui.md, rule 8): the plain name leads and the pricing term follows in
 * brackets the first time it appears on a page. One list, so every page says the same thing.
 */

export interface PlainName {
  /** What the page writes. */
  name: string;
  /** The pricing term, for brackets after the name; none where the plain name is the term. */
  term?: string;
  /** Taken off the price, not added to it. */
  less?: boolean;
  /** The page where it can be changed, as a tab (`pg:costs`); none where there is no such page. */
  page?: string;
}

/** The building blocks of `price_build_up` and `building_blocks`, in the order a price is read. */
export const BLOCK_NAMES: Readonly<Record<string, PlainName>> = {
  Opex: { name: "Running costs", term: "opex", page: "pg:costs" },
  // UI-PG-PRICE-005: a line leads only to a page where what it is can be changed. Most of what wears out is already built, and no
  // page changes a rise in asset values. The return is an amount here; WACC is the rate it is worked out from.
  Depreciation: { name: "Assets wearing out", term: "depreciation" },
  "Return on capital": { name: "Return on investment", term: "return on capital", page: "pg:rules" },
  Tax: { name: "Tax" },
  "Other revenue": { name: "Other income", less: true },
  Revaluation: { name: "Rise in asset values", term: "revaluation", less: true },
};
export const BLOCK_ORDER: readonly string[] = ["Opex", "Depreciation", "Return on capital", "Tax", "Other revenue", "Revaluation"];

/** The parts of `revenue_split`: what is old and what is new. */
export const SPLIT_NAMES: Readonly<Record<string, PlainName>> = {
  Opex: { name: "Running costs", term: "opex", page: "pg:costs" },
  "Existing assets": { name: "Assets the airport already has" },
  "New capex": { name: "New projects", term: "capex", page: "pg:projects" },
  "Other revenue": { name: "Other income", less: true },
};
export const SPLIT_ORDER: readonly string[] = ["Opex", "Existing assets", "New capex", "Other revenue"];

/** The inputs a price bridge swaps (`BridgeStepId` in src/graphing/pricingBridge.ts). */
export const BRIDGE_NAMES: Readonly<Record<string, PlainName>> = {
  traffic: { name: "Passengers", page: "pg:passengers" },
  opex: { name: "Running costs", term: "opex", page: "pg:costs" },
  capex: { name: "Projects", term: "capex", page: "pg:projects" },
  allocation: { name: "Who pays what", term: "allocation" },
  parameters: { name: "Return and rules", term: "WACC and parameters", page: "pg:rules" },
  other: { name: "Other inputs" },
  settings: { name: "Settings" },
};

/** A bridge step's plain name; the step that swaps every other input is "Other income" where that is all it holds. */
export const bridgeName = (s: { id: string; datasets: readonly string[] }): PlainName =>
  s.id === "other" && s.datasets.every((d) => d === "other_revenue") ? { name: "Other income" } : BRIDGE_NAMES[s.id] ?? { name: s.id };

/** A plain name with its term in brackets: "Running costs (opex)". */
export const withTerm = (n: PlainName): string => (n.term ? `${n.name} (${n.term})` : n.name);

/** A pricing period and its years in words: "PSE5, FY2029 to FY2033" (one year: "PSE5, FY2029"). */
export const periodWords = (p: { period: string; years: readonly string[] }): string =>
  p.years.length > 1 ? `${p.period}, ${p.years[0]} to ${p.years[p.years.length - 1]}` : `${p.period}, ${p.years[0] ?? ""}`;
