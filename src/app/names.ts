/**
 * Plain names for engine results (UI-PLAIN-001): what a reader sees in place of a node id, on the Explore lists,
 * error banners and the Audit tab.
 */
const TITLES: Record<string, string> = {
  asset_roll: "Asset roll-forward",
  asset_lives: "Revaluation, depreciation and lives",
  project_impacts: "Project impacts",
  "input:projects": "Projects (input)",
  "allocated:asset_roll": "Assets allocated",
  asset_totals: "Assets allocated, totals by end point",
  periods: "Pricing periods",
  prices: "Prices and revenue",
  price_build_up: "What's in the price",
  comparison: "Version comparison",
  airline_charges: "What each airline pays",
  airline_agreements: "Airline agreements",
  price_path: "Price path and balance",
  period_steps: "Price steps as periods start",
  cpi_index: "CPI index",
  opex_per_passenger: "Opex per passenger",
  residual_rab: "Asset base left at the end",
  comcom_checks: "Commerce Commission checks",
  comcom_s18: "Disclosure schedule 18 (total asset base)",
  comcom_s19: "Disclosure schedule 19 (pricing asset base)",
  comcom_s20: "Disclosure schedule 20 (demand forecast)",
  timegrid: "Financial years",
  washup: "Capex wash-up",
  volume_washup: "Passenger wash-up",
  washups: "Wash-ups",
  washup_payments: "Wash-up payments",
  carried_amount: "Carried amount",
  carried_reconciliation: "Carried amount added up",
  model_prices: "Prices as solved",
  value_check: "Money carried and the value check",
};

const title = (d: string) => d.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

/** The name a reader sees for a result node or input dataset. */
export function nodeTitle(node: string): string {
  if (TITLES[node]) return TITLES[node];
  if (node.startsWith("input:")) return title(node.slice(6));
  if (node.startsWith("allocated:")) return `${title(node.slice(10))} allocated`;
  return title(node);
}
