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
  { term: "Asset base", also: ["RAB", "regulatory asset base"], definition: "The value of the airport's assets used for aeronautical services, rolled forward each year: opening value plus new assets and revaluation, less depreciation and disposals. Airlines pay a return on it." },
  { term: "Building block", definition: "One of the costs that add up to the revenue an airport needs: operating costs, depreciation, a return on the asset base and tax, less revaluation and other revenue." },
  { term: "Capex", also: ["capital expenditure"], definition: "Money spent on building or buying long-lived assets, such as a runway overlay or a new terminal." },
  { term: "Commissioning", definition: "When a new asset goes into use. From then it joins the asset base and airlines start paying for it." },
  { term: "CPI", definition: "The consumers price index: the general rise in prices each year, used to raise charges and revalue assets." },
  { term: "End point", definition: "A group of services a charge pays for, such as passenger terminal or airfield. Costs and assets are shared out until they reach an end point." },
  { term: "MCTOW", definition: "Maximum certified take-off weight: the heaviest an aircraft may take off, in tonnes. Landing charges are often set per tonne of it." },
  { term: "Opex", also: ["operating costs", "operating expenditure"], definition: "The day-to-day cost of running the airport, such as staff, power and maintenance." },
  { term: "Pool", definition: "A place costs and assets gather before they are shared on, such as a division or an activity. Each pool passes its cost on to end points or other pools." },
  { term: "Priced share", definition: "The part of a cost or asset that the charges recover from airlines. The rest is commercial, such as retail or parking, and is not priced." },
  { term: "PSE", also: ["price setting event"], definition: "A price setting event: the airport sets charges for a pricing period, usually five years. PSE4 is the fourth." },
  { term: "Revaluation", definition: "The rise in the value of assets each year, usually by CPI. It adds to the asset base, so it is taken off the revenue required to avoid charging for it twice." },
  { term: "Revenue requirement", also: ["revenue required"], definition: "What the airport needs to earn from its charges in a year: the sum of the building blocks." },
  { term: "Tilt", definition: "A deliberate extra rise or fall in a charge each year of a pricing period, on top of CPI. The prices still earn the same total over the period. An overall tilt holds the revenue, the price or the real price steady across every pricing period, keeping the difference in a tilt balance; an asset tilt does the same asset by asset, through each asset's depreciation." },
  { term: "Tilt balance", definition: "The revenue required but not yet charged (or charged early, when negative), growing at the WACC until the prices recover it. It is nil at the end of each pricing period, or with an overall tilt at the end of the last." },
  { term: "Till", definition: "The set of activities whose costs and revenue count towards aeronautical prices. A single till counts everything; a dual till counts aeronautical services only." },
  { term: "WACC", definition: "Weighted average cost of capital: the return investors need on the money tied up in the asset base, set from the costs of debt and equity." },
  { term: "Wash-up", also: ["washup"], definition: "A correction in a later pricing period for capex that came in earlier, later or at a different cost than planned, or traffic that differed from the forecast, so airlines pay for what actually happened." },
  { term: "WIP return", also: ["work in progress return"], definition: "A return on money spent on a project while it is still being built, added to the asset when it is commissioned." },
];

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
