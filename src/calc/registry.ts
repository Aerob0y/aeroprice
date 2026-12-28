/** Every calculation node the engine knows about. */
import type { CalcNode } from "../contracts/node.js";
import type { Table } from "../contracts/table.js";
import { ESCALATORS_DATASET } from "./escalators.js";
import { AIRLINE, airlineChargesNode } from "./nodes/airlineCharges.js";
import { allocatedId, allocatedNode, allocationNode, ASSET_TOTALS, assetTotalsNode } from "./nodes/allocation.js";
import { ASSET_ROLL, INTEREST_RATES, makeAssetRollNode } from "./nodes/assetRoll.js";
import { ASSET_LIVES, assetLivesNode } from "./nodes/assetLives.js";
import { REVALUATIONS } from "./revaluations.js";
import { PROJECTS } from "./projects.js";
import { PROJECT_IMPACTS, projectImpactsNode } from "./nodes/projectImpacts.js";
import { DISPOSALS } from "./disposals.js";
import { WASHUPS } from "./washups.js";
import { makeWashupsNode, washupPaymentsNode } from "./nodes/washups.js";
import { averagePriceNode } from "./nodes/averagePrice.js";
import { buildingBlocks } from "./nodes/buildingBlocks.js";
import { INCENTIVES } from "./openingPosition.js";
import { makeCarriedAmountNode, makeCarriedReconciliationNode, makeChargedPricesNode, OPENING_POSITION, valueCheckNode } from "./nodes/carriedAmount.js";
import { revenueSplitNode } from "./nodes/revenueSplit.js";
import { cashFiguresNode } from "./nodes/cashFigures.js";
import { chargeVolumesNode } from "./nodes/chargeVolumes.js";
import { comcomChecksNode } from "./nodes/comcomChecks.js";
import { COMCOM_S18, COMCOM_S19, COMCOM_S20, comcomS19Node, comcomS20Node, makeComcomS18Node } from "./nodes/comcomSchedules.js";
import { comparisonNode } from "./nodes/comparison.js";
import { confirmationNode } from "./nodes/confirmation.js";
import { cpiIndexNode } from "./nodes/cpiIndex.js";
import { escalatorRatesNode } from "./nodes/escalatorRates.js";
import { EXTEND_SETTINGS, extendedInputNode } from "./nodes/extend.js";
import { horizonChecksNode } from "./nodes/horizonChecks.js";
import { inputNodeId, inputNodes } from "./nodes/inputs.js";
import { opexPerPassengerNode, opexShareNode } from "./nodes/opexMeasures.js";
import { aeroShareNode, chargeCostsNode } from "./nodes/aeroShare.js";
import { OPEX_FORECAST, opexForecastNode } from "./nodes/opexForecast.js";
import { periodsNode } from "./nodes/periods.js";
import { periodStepsNode } from "./nodes/periodSteps.js";
import { priceBuildUpNode } from "./nodes/priceBuildUp.js";
import { AGREED_PRICES, makePricePathNode, PRICE_PATHS } from "./nodes/pricePath.js";
import { makePricesNode, PAST_PRICES } from "./nodes/prices.js";
import { chargeGroupsNode } from "./nodes/chargeGroups.js";
import { AIRLINE_AGREEMENTS, airlineAgreementsNode } from "./nodes/airlineAgreements.js";
import { publishedChargesNode } from "./nodes/publishedCharges.js";
import { residualRabNode } from "./nodes/residualRab.js";
import { timegrid } from "./nodes/timegrid.js";
import { volumes } from "./nodes/volumes.js";

/** The fixed starter nodes used by the golden tests. */
export const allNodes: readonly CalcNode[] = [timegrid, volumes];

const has = (t: Table | undefined, ...cols: string[]) => !!t && cols.every((c) => t.columns.some((x) => x.name === c));

/**
 * The nodes for a set of loaded datasets: the time grid, an input node per dataset with facts, the
 * allocation and charge nodes, and the pricing chain where the datasets they need are loaded with the columns they need.
 */
/**
 * Nodes built only when a view asks for them (ENG-026, CALC-ALLOC-007): the asset roll-forward spread line by line
 * along every allocation route is by far the largest table and nothing else reads it, so opening a model leaves it out.
 */
export const ON_DEMAND_NODES: readonly string[] = [allocatedId(ASSET_ROLL)];

/**
 * Results the app is sent only when a view asks for them (UI-DEMAND-001), each with the result whose arrival shows
 * it can be had: the on-demand nodes, and the asset roll-forward, one row per asset line, version and year, which
 * the opening views do not need (they read `asset_totals`).
 */
export const SENT_ON_DEMAND: Readonly<Record<string, string>> = { [allocatedId(ASSET_ROLL)]: ASSET_TOTALS, [ASSET_ROLL]: ASSET_TOTALS };

/**
 * Slow tables that only their own pages show and nothing else reads: the app builds them after the rest of the model is
 * up to date (UI-LATER-001), or within the run once a page has asked for them.
 */
export const LATER_NODES: readonly string[] = [COMCOM_S18, COMCOM_S19, COMCOM_S20, ASSET_LIVES, PROJECT_IMPACTS];

export function modelNodes(datasets: Readonly<Record<string, Table>>): CalcNode[] {
  const withParameters = has(datasets.parameters, "Parameter", "Value");
  const inputs = inputNodes(datasets);
  // The escalators file (CALC-ESC-002), read where an escalator may name one of its series.
  const escalators = has(datasets[ESCALATORS_DATASET], "Escalator", "Rate") && inputs.some((n) => n.id === inputNodeId(ESCALATORS_DATASET));
  const withTraffic = inputs.some((n) => n.id === inputNodeId("traffic"));
  // Traffic and other revenue can be extended past their last year by an escalator (CALC-EXT-001).
  const nodes: CalcNode[] = [
    timegrid,
    ...inputs.map((n) => {
      const name = n.id.slice("input:".length);
      return withParameters && name in EXTEND_SETTINGS && datasets[name]!.columns.some((c) => c.role === "date") ? extendedInputNode(name, "versions" in datasets, withTraffic, escalators) : n;
    }),
  ];
  // Opex is forecast after its input years when parameters (CPI, priced versions) and passenger traffic are loaded.
  const opexDated = has(datasets.opex, "Amount", "Pool") && datasets.opex!.columns.some((c) => c.role === "date");
  const forecast = opexDated && withParameters && !!datasets.traffic?.columns.some((c) => c.name === "Passengers" && c.role === "fact");
  // Capex project assumptions (CALC-PROJ-001): the opex a project adds joins the opex forecast.
  const projects = has(datasets[PROJECTS], "Project") && has(datasets.capex, "Project", "Amount");
  if (forecast) nodes.push(opexForecastNode(has(datasets.opex_forecast, "Pool"), escalators, projects));
  const opexSource = forecast ? OPEX_FORECAST : inputNodeId("opex");
  // Every escalator's rate by year, charted on the Escalators tab (CALC-ESC-005).
  if (withParameters && inputs.some((n) => n.id === inputNodeId("parameters"))) nodes.push(escalatorRatesNode(withTraffic, escalators, has(datasets.opex_forecast, "Pool")));
  // Why opex is not forecast, for the horizon warning (CALC-HOR-003).
  const notForecast = forecast ? "" : !opexDated ? "opex has no date column, so it is not forecast" : "opex is not forecast after its input years because traffic has no Passengers column";
  if (has(datasets.allocators, "From", "To", "Share")) {
    nodes.push(allocationNode);
    for (const name of Object.keys(datasets).sort()) {
      const t = datasets[name]!;
      if (name !== "allocators" && has(t, "Pool") && t.columns.some((c) => c.role === "date") && t.columns.some((c) => c.role === "fact")) {
        // Prices are not worked from allocated capex (only from the assets it becomes), so it waits (ENG-030).
        nodes.push(name === "opex" ? allocatedNode(name, opexSource) : { ...allocatedNode(name), ...(name === "capex" ? { late: true } : {}) });
      }
    }
  }
  const charges = has(datasets.charges, "Charge", "Basis") && !!datasets.traffic?.columns.some((c) => c.role === "fact");
  if (charges) nodes.push(chargeVolumesNode);
  // The pricing chain: asset roll-forward, assets allocated, building blocks, prices, then the nodes that check and compare prices.
  const allocation = nodes.includes(allocationNode);
  const pricing = allocation && has(datasets.parameters, "Parameter", "Value") && has(datasets.assets, "Asset ID", "Opening book value") && has(datasets.asset_classes, "Life years") && has(datasets.capex, "Amount", "Commissioning date") && has(datasets.opex, "Amount", "Pool");
  if (pricing) {
    const otherRevenue = nodes.some((n) => n.id === allocatedId("other_revenue"));
    // Capitalised interest: an interest_rates dataset with a Rate column replaces the WACC for work in progress (CALC-AST-020).
    const interest = has(datasets[INTEREST_RATES], "Rate") && nodes.some((n) => n.id === inputNodeId(INTEREST_RATES));
    // Revaluation rules by dimension, index, method and years (CALC-REVAL-001).
    const revaluations = has(datasets[REVALUATIONS], "Dimension");
    // Disposals by asset or dimension, share, year and sale proceeds (CALC-DISP-001).
    const disposals = has(datasets[DISPOSALS], "Date");
    // The opening position: last period's carried amount and tax losses (CALC-OPEN-001).
    const opening = has(datasets[OPENING_POSITION], "Version") && nodes.some((n) => n.id === inputNodeId(OPENING_POSITION));
    // Incentive costs by year and end point, recovered like opex (CALC-INC-001).
    const incentives = has(datasets[INCENTIVES], "End point", "Amount") && nodes.some((n) => n.id === inputNodeId(INCENTIVES));
    nodes.push(makeAssetRollNode(interest, escalators, revaluations, disposals), { ...allocatedNode(ASSET_ROLL, ASSET_ROLL), onDemand: true }, assetTotalsNode(ASSET_ROLL), buildingBlocks(otherRevenue, opening, incentives));
    // Revaluation, depreciation and lives by class, pool and source, for the Index tabs (CALC-LIFE-002).
    nodes.push(assetLivesNode);
    // The revenue requirement split into opex, existing assets and new capex (CALC-RRS-001, #167).
    nodes.push(revenueSplitNode);
    // Locked years: when a past_prices dataset (with a Charge and its facts) is loaded, prices also read it.
    const past = has(datasets[PAST_PRICES], "Charge") && nodes.some((n) => n.id === inputNodeId(PAST_PRICES));
    if (charges) {
      const washups = has(datasets.versions, "Version", "Parent") && has(datasets[WASHUPS], "Wash-up", "Input");
      // The model prices, then the prices as charged, with the carried amount paid into them (CALC-CARRY-004).
      // Outturns: versions marked as what actually happened (CALC-OUT-001).
      // Pricings charged at another's prices to a year (CALC-PRICING-010) are read the same way.
      const outturns = (has(datasets.versions, "Version", "Status") && datasets.versions!.rows.some((r) => r.Status === "Outturn")) || (has(datasets.versions, "Version", "Charged to") && datasets.versions!.rows.some((r) => r["Charged to"] !== null && r["Charged to"] !== undefined && r["Charged to"] !== ""));
      nodes.push(periodsNode, makePricesNode(past, outturns), makeChargedPricesNode(washups || opening), valueCheckNode, horizonChecksNode(opexSource, notForecast, withTraffic));
      if (has(datasets.published_charges, "Published charge", "Charge")) nodes.push(publishedChargesNode);
      // Each charge's Group, for the stacked and grouped price views (CALC-GRP-001).
      if (has(datasets.charges, "Charge", "Group")) nodes.push(chargeGroupsNode);
      nodes.push(priceBuildUpNode, confirmationNode, comcomChecksNode);
      // ComCom disclosure schedules S18 to S20 (#4); S18(xi) names capex projects when capex is allocated.
      nodes.push(makeComcomS18Node(nodes.some((n) => n.id === allocatedId("capex"))), comcomS19Node, comcomS20Node);
      // Chart measures (#42, #48): average price per passenger, the CPI index and opex measures.
      nodes.push(averagePriceNode, periodStepsNode, cpiIndexNode, opexShareNode(opexSource), opexPerPassengerNode);
      // What each airline pays (#38), when traffic names the airline.
      if (has(datasets.traffic, AIRLINE)) nodes.push(airlineChargesNode);
      // Prices agreed with airlines below the published price, and the revenue given up (CALC-AGREE-001, 002).
      const agreements = has(datasets.traffic, AIRLINE) && has(datasets[AIRLINE_AGREEMENTS], "Airline", "Charge");
      if (agreements) nodes.push(airlineAgreementsNode);
      // Aeronautical share of assets and opex, and what each charge carries (#37).
      nodes.push(aeroShareNode, chargeCostsNode);
      // Cash figures for the airport's own funding model (#62): revenue billed, opex, capex cashflow and tax.
      if (nodes.some((n) => n.id === allocatedId("capex"))) nodes.push(cashFiguresNode);
      // The price path reads the path targets and typed agreed prices only when those datasets are loaded.
      const loaded = (name: string, col: string) => has(datasets[name], col) && nodes.some((n) => n.id === inputNodeId(name));
      nodes.push(makePricePathNode({ paths: loaded(PRICE_PATHS, "Target"), agreed: loaded(AGREED_PRICES, "Charge") }));
      // Residual RAB: one long path over every pricing period and the asset base it leaves.
      nodes.push(residualRabNode);
      // What each capex project adds to the revenue requirement and the price per passenger (CALC-PROJ-004).
      if (has(datasets.capex, "Project") && withTraffic) nodes.push(projectImpactsNode(projects, forecast));
      if (has(datasets.versions, "Version", "Parent")) nodes.push(comparisonNode);
      // Wash-ups from the washups file, side by side, and their payments (CALC-WASHUPS-001).
      if (washups) nodes.push(makeWashupsNode(past, otherRevenue, interest, escalators, revaluations, disposals, agreements), washupPaymentsNode);
      // Money carried between years, in one place, with its reconciliation (CALC-CARRY-001 to 003).
      if (washups || opening) nodes.push(makeCarriedAmountNode(washups, opening), makeCarriedReconciliationNode(washups, opening));
    }
  }
  return nodes;
}
