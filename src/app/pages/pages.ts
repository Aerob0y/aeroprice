/** The pages UI's pages and their addresses (UI-PG-002, UI-PG-003). Pure. */
import type { Look } from "./look.js";

export type PageId = "price" | "passengers" | "costs" | "projects" | "rules" | "moved" | "more";
export type PageTab = `pg:${PageId}`;

export interface PageDef {
  id: PageId;
  name: string;
  /** Whether "What it does to the price" stands beside it (UI-PG-012); the others show the trial in a row under the top bar. */
  answer: boolean;
}

/** The pages on the top bar, in order (UI-PG-002). */
export const PAGES: readonly PageDef[] = [
  { id: "price", name: "Price", answer: false },
  { id: "passengers", name: "Passengers", answer: true },
  { id: "costs", name: "Costs", answer: true },
  { id: "projects", name: "Projects", answer: true },
  { id: "rules", name: "Rules", answer: true },
  { id: "moved", name: "What moved it", answer: false },
];
/** The index of every classic page, under More (UI-PG-014). */
export const MORE_DETAIL: PageDef = { id: "more", name: "More detail", answer: false };

export const pageTab = (id: PageId): PageTab => `pg:${id}`;

/** The page a tab names; null for a classic tab. */
export function pageOf(tab: string): PageDef | null {
  return tab.startsWith("pg:") ? [...PAGES, MORE_DETAIL].find((p) => pageTab(p.id) === tab) ?? null : null;
}

/** Classic pages the Price page stands in for, so the pages UI has one home (UI-PG-003). */
export const SHOWN_AS_PRICE: readonly string[] = ["home", "sitemap", "overview"];

/** The tab a look draws for an address (UI-PG-003): one page of its own look, or a classic page either look can show. */
export function shownTab(look: Look, tab: string): string {
  if (look === "classic") return tab.startsWith("pg:") ? "home" : tab;
  if (SHOWN_AS_PRICE.includes(tab)) return pageTab("price");
  return tab.startsWith("pg:") && !pageOf(tab) ? pageTab("price") : tab;
}

/** Where a look opens (UI-PG-001, UI-PG-003): Price, or the classic Home. */
export const openingPage = (look: Look): "pg:price" | "home" => (look === "pages" ? "pg:price" : "home");
