/** The site map under Home (UI-SITE-001): every place, its pages, and the charts each page lists. */
import type { ChartSpec } from "../contracts/chart.js";
import type { Table } from "../contracts/table.js";
import { customCharts, hasPage, listedCharts, pageCharts, partCharts } from "./chartPage.js";
import { itemTab, PLACES, type PlaceItem } from "./next.js";
import type { TopicId } from "./story.js";

export interface SitePage {
  name: string;
  tab: string;
  charts: { id: string; name: string }[];
}

type Results = Readonly<Record<string, Table>>;
type Custom = Partial<Record<TopicId, readonly ChartSpec[]>> | undefined;

/** A page's charts, as its own bar and All charts list them; none for a page that is not made of charts. */
export function sitePage(item: PlaceItem, results: Results, custom?: Custom): SitePage {
  const page = { name: item.name, tab: itemTab(item) };
  if (item.kind !== "topic" || !hasPage(item.id)) return { ...page, charts: [] };
  const own = listedCharts(item.id, [...pageCharts(item.id, results), ...customCharts(custom?.[item.id], results)], results);
  return { ...page, charts: (item.part ? partCharts(own, item.part) : own).map((c) => ({ id: c.id, name: c.name })) };
}

export const siteMap = (results: Results, custom?: Custom): { name: string; pages: SitePage[] }[] =>
  PLACES.map((p) => ({ name: p.name, pages: p.items.map((i) => sitePage(i, results, custom)) }));
