/** More detail (UI-PG-014): every classic page under its place, with the question it answers and the charts it lists. Pure. */
import type { ChartSpec } from "../../contracts/chart.js";
import type { Table } from "../../contracts/table.js";
import { customCharts, hasPage, listedCharts, pageCharts, partCharts, searchCharts, type PageChart } from "../chartPage.js";
import { itemTab, PLACES, type PlaceItem } from "../next.js";
import { parseStoryTab, topic, type TopicId } from "../story.js";
import { SHOWN_AS_PRICE } from "./pages.js";

export interface DetailPage { name: string; tab: string; question: string; charts: readonly PageChart[] }
export interface DetailPlace { name: string; pages: DetailPage[] }

/** What the pages without charts of their own answer. */
const QUESTIONS: Readonly<Record<string, string>> = {
  periods: "Which years is each price set for?",
  tiltdep: "What does each asset charge a year once its price is smoothed?",
  tilt: "What do a smoother price and wash-ups do to the price?",
  carried: "What is carried from one pricing period to the next?",
  window: "What are the price and revenue over any years I pick?",
  flow: "How do the inputs become a price?",
  explainer: "How is a price worked out, step by step?",
  whatif: "What if growth, costs or projects were different?",
  airports: "How do these prices compare with other airports'?",
  reference: "Do these results match another model's?",
  keycharts: "Which charts go in the pack?",
  versions: "What is each scenario made of?",
  data: "What goes into the model?",
  settings: "What are the model's years, periods and conventions?",
};

/** A page's question: its first chart step's where it is made of them, else its own. */
function questionOf(tab: string): string {
  const at = parseStoryTab(tab);
  return at ? topic(at.topic).steps[at.step - 1]?.question ?? "" : QUESTIONS[tab] ?? "";
}

/** UI-PG-014: every classic page either look can open, under its place, then those of the settings (`gear`). */
export function detailIndex(results: Readonly<Record<string, Table>>, custom: Partial<Record<TopicId, readonly ChartSpec[]>> | undefined, gear: readonly PlaceItem[], shown: (tab: string) => boolean = () => true): DetailPlace[] {
  const page = (item: PlaceItem): DetailPage => {
    const tab = itemTab(item);
    const all = item.kind === "topic" && hasPage(item.id) ? listedCharts(item.id, [...pageCharts(item.id, results), ...customCharts(custom?.[item.id], results)], results) : [];
    return { name: item.name, tab, question: questionOf(tab), charts: item.kind === "topic" && item.part ? partCharts(all, item.part) : all };
  };
  return [...PLACES.map((p) => ({ name: p.name, items: p.items })), { name: "Settings", items: gear }]
    .map((p) => ({ name: p.name, pages: p.items.filter((i) => !SHOWN_AS_PRICE.includes(itemTab(i)) && shown(itemTab(i))).map(page) }))
    .filter((p) => p.pages.length);
}

/** UI-PG-014: the pages whose name, place or question holds every word typed, and the charts that do; charts show only when searched for. */
export function searchDetail(index: readonly DetailPlace[], query: string): DetailPlace[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return index.map((p) => ({ ...p, pages: p.pages.map((g) => ({ ...g, charts: [] })) }));
  return index.map((p) => ({
    ...p,
    pages: p.pages.flatMap((g) => {
      const charts = searchCharts(g.charts, query), text = `${p.name} ${g.name} ${g.question}`.toLowerCase();
      return charts.length || words.every((w) => text.includes(w)) ? [{ ...g, charts }] : [];
    }),
  })).filter((p) => p.pages.length);
}
