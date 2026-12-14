/**
 * The glossary (UI-GLOSS-001 to 003): every pricing term the app uses, in plain words, and a pure splitter that finds
 * each term's first use in a piece of text so the UI can show its definition on hover or focus.
 */

export interface GlossaryTerm {
  /** The term as the app writes it. */
  term: string;
  /** Other spellings that mean the same, matched too ("end points", "PSE4"). Plurals ending in s are matched anyway. */
  also?: string[];
  /** One or two plain sentences, no other jargon left undefined. */
  definition: string;
}

/** Alphabetical, so the glossary list reads like one. */
export const GLOSSARY: readonly GlossaryTerm[] = [
  { term: "Aeronautical", definition: "Services for aircraft and passengers that the charges pay for, such as the runway, aprons and the terminal's passenger areas, as opposed to commercial activities such as retail and parking." },
  { term: "Allocation", also: ["allocated"], definition: "Sharing costs and assets out from where they are booked, such as a division or an asset class, through pools to end points, and so to the charges that pay for them." },
  { term: "Asset base", also: ["RAB", "regulatory asset base"], definition: "The value of the airport's assets used for aeronautical services, rolled forward each year: opening value plus new assets and revaluation, less depreciation and disposals. Airlines pay a return on it." },
  { term: "Asset beta", definition: "How much an airport's returns move with the share market as a whole, leaving its borrowing aside. 1 moves with the market; airports are usually rated about 0.6." },
  { term: "Asset class", also: ["class group"], definition: "A kind of asset with its own useful life and way of depreciating, such as runway pavement or terminal buildings. Classes are gathered into class groups." },
  { term: "Base case", definition: "The pricing the airport treats as its main forecast or proposal. Options are other pricings compared with it." },
  { term: "Building block", definition: "One of the costs that add up to the revenue an airport needs: operating costs, depreciation, a return on the asset base and tax, less revaluation and other revenue." },
  { term: "Capex", also: ["capital expenditure"], definition: "Money spent on building or buying long-lived assets, such as a runway overlay or a new terminal." },
  { term: "Charge volume", definition: "What a charge is set per, such as passengers for a passenger charge or tonnes of MCTOW for a landing charge. Price times volume gives the charge's revenue." },
  { term: "Commerce Commission", also: ["ComCom"], definition: "New Zealand's regulator for the prices of Auckland, Wellington and Christchurch airports. It sets the rules for valuing assets and working out the WACC, and reviews each price setting." },
  { term: "Commissioning", also: ["commissioned"], definition: "When a new asset goes into use. From then it joins the asset base and airlines start paying for it." },
  { term: "Compared-with version", also: ["compared-with"], definition: "The second pricing a chart sets beside the chosen one, either drawn as its own forecast or as the difference between the two." },
  { term: "Cost of debt", definition: "The interest rate the airport is assumed to pay on its borrowing: the risk-free rate plus a debt premium and debt issuance costs." },
  { term: "Cost of equity", definition: "The return shareholders need for the risk they carry: the risk-free rate plus the market risk premium scaled by the equity beta." },
  { term: "CPI", definition: "The consumers price index: the general rise in prices each year, used to raise charges and revalue assets." },
  { term: "Debt issuance costs", definition: "The fees of raising debt, such as arrangers' and legal fees, spread over the years as a rate added to the cost of debt." },
  { term: "Debt premium", definition: "The extra interest an airport pays over the government's own borrowing rate, because lending to it is riskier." },
  { term: "Depreciation", also: ["depreciated"], definition: "The part of an asset's value used up in a year, spread over its useful life. It is a building block, so airlines repay what was spent over the years the asset is used." },
  { term: "End point", definition: "A group of services a charge pays for, such as passenger terminal or airfield. Costs and assets are shared out until they reach an end point." },
  { term: "Equity beta", definition: "The asset beta raised for the airport's borrowing: the more debt, the more shareholders' returns swing with the market." },
  { term: "Escalator", definition: "A named index a forecast grows by, such as CPI, passenger numbers or a flat 2% a year. Escalators can be multiplied together, such as passengers times CPI." },
  { term: "Input methodologies", also: ["IMs", "IM"], definition: "The Commerce Commission's rules for regulated airports, such as how assets are valued and how the WACC is worked out." },
  { term: "Investor tax rate", definition: "The tax rate assumed for the people who invest in the airport, used in working out the cost of equity." },
  { term: "IRR", also: ["internal rate of return"], definition: "Internal rate of return: the one yearly rate at which a period's forecast revenue just pays back the opening asset base and costs. It is checked against the WACC." },
  { term: "Leverage", definition: "The share of the airport's funding assumed to come from borrowing rather than shareholders. More leverage means more of the return is interest." },
  { term: "MCTOW", definition: "Maximum certified take-off weight: the heaviest an aircraft may take off, in tonnes. Landing charges are often set per tonne of it." },
  { term: "Movement", also: ["aircraft movement"], definition: "One aircraft landing or taking off. Movements drive airfield costs and some charges." },
  { term: "Opening value", also: ["closing value", "opening book value"], definition: "An asset's value at the start of a year (opening) or its end (closing). The closing value of one year is the opening value of the next." },
  { term: "Opex", also: ["operating costs", "operating expenditure"], definition: "The day-to-day cost of running the airport, such as staff, power and maintenance." },
  { term: "Other revenue", definition: "Income the priced activities earn other than from the charges being set, such as rent for aeronautical land. It is taken off the revenue requirement so the charges cover only the rest." },
  { term: "Past pricing", definition: "A pricing whose prices were set and published. It is kept as it was, so it can be compared with the base case and options." },
  { term: "Percentile", definition: "How far up the range of likely WACCs the WACC is set. The 50th is the mid-point; a higher percentile allows more for the risk of setting it too low." },
  { term: "Pool", definition: "A place costs and assets gather before they are shared on, such as a division or an activity. Each pool passes its cost on to end points or other pools." },
  { term: "Post-tax WACC", definition: "The WACC after allowing for the tax saved on interest. It is the rate the Commerce Commission compares an airport's IRR with." },
  { term: "Price path", definition: "The charges for each year of a pricing period, set so the period earns its revenue requirement." },
  { term: "Priced share", definition: "The part of a cost or asset that the charges recover from airlines. The rest is commercial, such as retail or parking, and is not priced." },
  { term: "Pricing period", definition: "The years one set of charges covers, usually five, from one price setting event to the next." },
  { term: "PSE", also: ["price setting event"], definition: "A price setting event: the airport sets charges for a pricing period, usually five years. PSE4 is the fourth." },
  { term: "Remaining life", definition: "How many more years an asset has before it is fully depreciated." },
  { term: "Return on capital", also: ["return on the asset base", "return on assets"], definition: "The WACC times the asset base: what lenders and shareholders earn on the money tied up in the airport's assets. It is the largest building block." },
  { term: "Revaluation", also: ["revalued"], definition: "The rise in the value of assets each year, usually by CPI. It adds to the asset base, so it is taken off the revenue required to avoid charging for it twice." },
  { term: "Revenue requirement", also: ["revenue required"], definition: "What the airport needs to earn from its charges in a year: the sum of the building blocks." },
  { term: "Risk-free rate", definition: "The interest rate on New Zealand government bonds: the starting point for both the cost of debt and the cost of equity." },
  { term: "Roll-forward", definition: "Working out each year's closing asset base from its opening value: plus new assets and revaluation, less depreciation and disposals." },
  { term: "Standard error", definition: "How uncertain the WACC estimate is. With the percentile, it sets how far above the mid-point the WACC used is." },
  { term: "TAMRP", also: ["market risk premium"], definition: "Tax-adjusted market risk premium: the extra yearly return investors expect from shares over the risk-free rate, after their own tax." },
  { term: "Till", definition: "The set of activities whose costs and revenue count towards aeronautical prices. A single till counts everything; a dual till counts aeronautical services only." },
  { term: "Tilt", also: ["price tilt"], definition: "A deliberate extra rise or fall in a charge each year of a pricing period, on top of CPI. The prices still earn the same total over the period. An overall tilt holds the revenue, the price or the real price steady across every pricing period, keeping the difference in a tilt balance; an asset tilt does the same asset by asset, through each asset's depreciation." },
  { term: "Tilt balance", definition: "The revenue required but not yet charged (or charged early, when negative), growing at the WACC until the prices recover it. It is nil at the end of each pricing period, or with an overall tilt at the end of the last." },
  { term: "Useful life", definition: "How many years an asset is expected to be used for. Its cost is depreciated over those years." },
  { term: "Vanilla WACC", definition: "The WACC with the cost of debt before tax. Tax is then a building block of its own rather than inside the return." },
  { term: "Version", definition: "One set of an input, such as a traffic forecast or a capex plan. Each input can have several versions, and a pricing uses one of each." },
  { term: "WACC", definition: "Weighted average cost of capital: the return investors need on the money tied up in the asset base, set from the costs of debt and equity." },
  { term: "Wash-up", also: ["washup"], definition: "A correction in a later pricing period for capex that came in earlier, later or at a different cost than planned, or traffic that differed from the forecast, so airlines pay for what actually happened." },
  { term: "WIP return", also: ["work in progress return"], definition: "A return on money spent on a project while it is still being built, added to the asset when it is commissioned." },
];

/** The glossary entry named `name` (its term or another spelling, any case). */
export function findTerm(name: string): GlossaryTerm | undefined {
  return termOf(name);
}

/** Where the pop-up sits: below the term, or above it when there is no room below, kept inside the window. */
export function tipPosition(
  anchor: { left: number; top: number; bottom: number },
  tip: { width: number; height: number },
  view: { width: number; height: number },
  gap = 6,
): { left: number; top: number; above: boolean } {
  const margin = 8;
  const left = Math.max(margin, Math.min(anchor.left, view.width - tip.width - margin));
  const below = anchor.bottom + gap;
  const above = below + tip.height > view.height - margin && anchor.top - gap - tip.height >= margin;
  return { left, top: above ? anchor.top - gap - tip.height : below, above };
}

/** A piece of text: plain, or the first use of a glossary term. */
export type GlossPart = string | { text: string; term: GlossaryTerm };

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&");

/** Every spelling of every term, longest first, so "revenue requirement" wins over a shorter match. */
const SPELLINGS: { spelling: string; term: GlossaryTerm }[] = GLOSSARY.flatMap((t) => [t.term, ...(t.also ?? [])].map((spelling) => ({ spelling, term: t })))
  .sort((a, b) => b.spelling.length - a.spelling.length);

// Whole words only, any case, an optional plural s, and PSE followed by its number (PSE4).
const PATTERN = new RegExp(`\\b(${SPELLINGS.map((s) => escape(s.spelling)).join("|")})(\\d+|s|es)?\\b`, "gi");

/** The term a matched spelling stands for. */
function termOf(spelling: string): GlossaryTerm | undefined {
  const lower = spelling.toLowerCase();
  return SPELLINGS.find((s) => s.spelling.toLowerCase() === lower)?.term;
}

/**
 * Splits `text` into plain parts and the first use of each glossary term, in order; later uses of the same term stay
 * plain, so a sentence is not a row of underlines. Joining the parts' text gives `text` back unchanged.
 */
export function glossSplit(text: string): GlossPart[] {
  const parts: GlossPart[] = [];
  const seen = new Set<GlossaryTerm>();
  let at = 0;
  for (const m of text.matchAll(PATTERN)) {
    const term = termOf(m[1]!);
    if (!term || seen.has(term)) continue;
    // A number after anything but PSE is not part of the term ("WACC 7" is fine, but "tilt2" is not a word we know).
    if (m[2] && /^\d+$/.test(m[2]) && term.term !== "PSE") continue;
    seen.add(term);
    if (m.index! > at) parts.push(text.slice(at, m.index));
    parts.push({ text: m[0], term });
    at = m.index! + m[0].length;
  }
  if (at < text.length) parts.push(text.slice(at));
  return parts;
}
