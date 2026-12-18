/**
 * Starter packs for Key charts (UI-KEY-007): a ready list of section headings and ready-made views in the order a
 * pricing pack is usually told, added in one go and then edited, moved or removed like any other entry.
 */
import type { KeyChart, KeySection, KeyText, SavedView } from "../contracts/chart.js";
import { savedViewOf, TOPICS, type TopicId, type ViewName } from "./story.js";

export type StarterPackId = "initial" | "revised" | "annual" | "explainer";

interface StarterSection {
  title: string;
  views: readonly [TopicId, ViewName][];
}

export interface StarterPack {
  id: StarterPackId;
  name: string;
  /** What the pack is for, shown beside the choice. */
  about: string;
  /** Whether its views compare with another pricing (the compared-with version). */
  compares: boolean;
  /** An opening text slide's points, for the user to rewrite. */
  opening: readonly string[];
  sections: readonly StarterSection[];
}

export const STARTER_PACKS: readonly StarterPack[] = [
  {
    id: "initial",
    name: "Initial proposal",
    about: "The whole case for a new pricing: demand and costs, investment, return, then revenue and prices.",
    compares: false,
    opening: ["What we propose to charge, and why", "What drives the price: traffic, costs and investment", "What we would like airlines to comment on"],
    sections: [
      { title: "Demand and costs", views: [["traffic", "movements"], ["opex", "opexByDivision"], ["opex", "opexPerPassenger"]] },
      { title: "Investment", views: [["capex", "capexByGroup"], ["capex", "capexByProject"], ["assets", "assetClasses"]] },
      { title: "Return and pricing periods", views: [["wacc", "waccByYear"], ["pricingPeriods", "periodRevenue"]] },
      { title: "Revenue and prices", views: [["revenue", "requiredRevenue"], ["revenue", "revenueSplit"], ["prices", "pricePath"], ["prices", "averagePrice"], ["prices", "comcomChecks"]] },
    ],
  },
  {
    id: "revised",
    name: "Revised proposal",
    about: "What changed since the compared-with pricing, from traffic and costs through to prices.",
    compares: true,
    opening: ["What has changed since our last proposal", "Why it changed", "What it does to prices"],
    sections: [
      { title: "What moved", views: [["traffic", "trafficChange"], ["opex", "opexBridge"], ["capex", "capexMoved"]] },
      { title: "Effect on revenue and prices", views: [["revenue", "requiredRevenue"], ["prices", "pricePath"], ["prices", "averagePrice"], ["prices", "comcomChecks"]] },
    ],
  },
  {
    id: "annual",
    name: "Board annual reset",
    about: "Next year's prices for a board: the price, what it recovers, wash-ups carried in, and the checks.",
    compares: true,
    opening: ["Next year's prices", "What changed since last year", "Decisions for the board"],
    sections: [
      { title: "Prices", views: [["prices", "averagePrice"], ["prices", "pricePath"], ["prices", "categoryPrices"]] },
      { title: "What they recover", views: [["revenue", "requiredRevenue"], ["opex", "opexByDivision"], ["capex", "capexByGroup"]] },
      { title: "Wash-ups and checks", views: [["washups", "washupsByPeriod"], ["washups", "washupPrices"], ["prices", "comcomChecks"]] },
    ],
  },
  {
    id: "explainer",
    name: "Explainer",
    about: "How a price is built, step by step, for people new to airport pricing.",
    compares: false,
    opening: ["How an airport price is worked out", "From assets and costs to the revenue needed", "From the revenue needed to each charge"],
    sections: [
      { title: "Assets and costs", views: [["assets", "assetRoll"], ["opex", "opexByDivision"], ["allocation", "aeroShare"]] },
      { title: "Sharing the costs out", views: [["allocation", "poolSplit"], ["allocation", "chargeCosts"]] },
      { title: "Revenue and prices", views: [["revenue", "requiredRevenue"], ["revenue", "revenueSplit"], ["prices", "pricePath"], ["prices", "averagePrice"]] },
    ],
  },
];

/** The story step number (from 1) of a ready-made view on its tab; null when the tab no longer has it. */
function stepOfView(topic: TopicId, name: ViewName): number | null {
  const i = TOPICS.find((t) => t.id === topic)?.steps.findIndex((s) => s.chart.kind === "view" && s.chart.name === name) ?? -1;
  return i < 0 ? null : i + 1;
}

/**
 * The entries a starter pack adds (UI-KEY-007): an opening text slide, then each section heading followed by its
 * views drawn with the chosen version and compared-with version. `newId` names the text slide and headings; the views
 * keep the ids Add to Key charts gives them, so a view already on the page is moved into the pack, not repeated.
 */
export function starterPack(id: StarterPackId, pick: { version: string; baseline: string | null }, newId: () => string): KeyChart[] {
  const pack = STARTER_PACKS.find((p) => p.id === id);
  if (!pack) return [];
  const opening: KeyText = { kind: "text", id: newId(), title: pack.name, points: pack.opening.map((text) => ({ text })) };
  const out: KeyChart[] = [opening];
  for (const s of pack.sections) {
    const views = s.views.flatMap(([topic, name]): SavedView[] => {
      const step = stepOfView(topic, name);
      return step === null ? [] : [savedViewOf(topic, step, pick)];
    });
    if (!views.length) continue;
    const heading: KeySection = { kind: "section", id: newId(), title: s.title, layout: "1x1" };
    out.push(heading, ...views);
  }
  return out;
}
