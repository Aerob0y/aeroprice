/**
 * What the Price page shows (UI-PG-PRICE-001 to 007): each pricing period's price beside the compared one, and the price cut
 * into parts that add to it. Every part comes from the passenger charges' own revenue, the revenue the average price is
 * made from, so the parts of a year add to that year's average without being stretched to fit. Plain numbers, for
 * reading and drawing; the engine's exact ones stay in its tables.
 */
import type { Cell, Table } from "../../contracts/table.js";
import { SERIES, WARM_GREY } from "../theme.js";
import { dollars, PART_COLOURS, type FigSeries } from "./figure.js";
import { PAGES, pageTab } from "./pages.js";
import { priceGap, type AnswerRow } from "./trial.js";
import { BLOCK_NAMES, BLOCK_ORDER, SPLIT_NAMES, SPLIT_ORDER, type PlainName } from "./words.js";

type Results = Readonly<Record<string, Table>>;
type Row = Table["rows"][number];
const text = (v: Cell | undefined) => (v === null || v === undefined ? "" : String(v));
const num = (v: Cell | undefined) => Number(text(v) || 0);
export const money = dollars(2);

/** How the price is cut (UI-PG-PRICE-003). */
export type Cut = "kind" | "age" | "charge";
export const CUTS: readonly { id: Cut; name: string }[] = [{ id: "kind", name: "Kind of cost" }, { id: "age", name: "Old and new" }, { id: "charge", name: "Each charge" }];

/** One part of the price in every year, in $000 of the passenger charges' revenue. */
export interface PricePart extends PlainName { id: string; color: string; revenue: ReadonlyMap<string, number> }
export interface PriceParts { parts: readonly PricePart[]; revenue: ReadonlyMap<string, number>; passengers: ReadonlyMap<string, number> }

const NOT_SPLIT = "Not split";
const COLOURS: Readonly<Record<string, string>> = {
  ...Object.fromEntries(BLOCK_ORDER.map((b, i) => [b, PART_COLOURS[i]!])),
  // Running costs and other income keep their colours whichever way the price is cut.
  "Existing assets": SERIES.lightTeal, "New capex": SERIES.sand, [NOT_SPLIT]: WARM_GREY,
};

/**
 * UI-PG-PRICE-003: a scenario's price cut into parts, by year: each passenger charge's revenue shared out as the engine
 * shares its price (`price_build_up`) or the revenue its end point needs (`revenue_split`), or left whole by charge. A
 * charge with a price and nothing to share it by is a part of its own. Null where the tables for it are missing.
 */
export function priceParts(results: Results, version: string, cut: Cut): PriceParts | null {
  const of = (id: string) => (results[id]?.rows ?? []).filter((r) => text(r.Version) === version);
  const average = of("average_price"), charges = of("prices").filter((r) => r.Basis === "Passengers");
  if (!average.length || !charges.length) return null;
  const sum = new Map<string, Map<string, number>>();
  const add = (id: string, fy: string, v: number) => { const m = sum.get(id) ?? new Map<string, number>(); m.set(fy, (m.get(fy) ?? 0) + v); sum.set(id, m); };
  const share = (table: string, key: (r: Row) => string, parts: (r: Row) => [string, number][]) => {
    const by = new Map<string, [string, number][]>();
    for (const r of of(table)) by.set(key(r), [...(by.get(key(r)) ?? []), ...parts(r)]);
    if (!by.size) return false;
    for (const c of charges) {
      const fy = text(c.FY), revenue = num(c.Revenue), own = (by.get(`${table === "price_build_up" ? text(c.Charge) : text(c.Recovers)}|${fy}`) ?? []).filter(([id]) => id !== NOT_SPLIT), whole = own.reduce((a, [, v]) => a + v, 0);
      if (!revenue) continue;
      if (Math.abs(whole) < 1e-12) add(NOT_SPLIT, fy, revenue);
      else for (const [id, v] of own) add(id, fy, (revenue * v) / whole);
    }
    return true;
  };
  if (cut === "charge") for (const c of charges) add(text(c.Charge), text(c.FY), num(c.Revenue));
  else if (!(cut === "kind" ? share("price_build_up", (r) => `${text(r.Charge)}|${text(r.FY)}`, (r) => [[text(r.Block), num(r["Part of price"])]]) : share("revenue_split", (r) => `${text(r["End point"])}|${text(r.FY)}`, (r) => SPLIT_ORDER.map((p) => [p, num(r[p])])))) return null;
  const names = cut === "kind" ? BLOCK_NAMES : cut === "age" ? SPLIT_NAMES : {}, order = cut === "kind" ? BLOCK_ORDER : SPLIT_ORDER;
  const ids = cut === "charge" ? [...sum.keys()] : [...order.filter((id) => sum.has(id)), ...[...sum.keys()].filter((id) => !order.includes(id))];
  const byYear = (col: string) => new Map(average.map((r) => [text(r.FY), num(r[col])]));
  return {
    parts: ids.map((id) => ({ ...(names[id] ?? { name: id === NOT_SPLIT ? "Not split" : id }), id, color: cut === "charge" ? SERIES.navy : COLOURS[id] ?? WARM_GREY, revenue: sum.get(id)! })),
    revenue: byYear("Revenue"), passengers: byYear("Passengers"),
  };
}

const over = (m: ReadonlyMap<string, number>, years: readonly string[]) => years.reduce((a, y) => a + (m.get(y) ?? 0), 0);
/** What one part adds to the price over some years, in $ per passenger. */
export const partPrice = (p: PriceParts, part: PricePart, years: readonly string[]): number => (1000 * over(part.revenue, years)) / (over(p.passengers, years) || 1);

const cents = (v: number) => Math.round(Number(v.toFixed(2)) * 100);
/**
 * UI-PG-PRICE-004: amounts to the cent that add to the total as it is written. What rounding each alone leaves over goes, a
 * cent each, to those it moves least. Null where they do not make the total, which rounding cannot mend.
 */
export function toCents(values: readonly number[], total: number, near = 0.005): number[] | null {
  const made = values.map(cents), left = cents(total) - made.reduce((a, b) => a + b, 0), way = Math.sign(left);
  if (Math.abs(values.reduce((a, b) => a + b, 0) - total) > near) return null;
  const order = values.map((v, i) => ({ i, lost: (v * 100 - made[i]!) * way })).filter(({ i }) => values[i] !== 0).sort((a, b) => b.lost - a.lost);
  for (let k = 0; k < Math.abs(left) && order.length; k++) made[order[k % order.length]!.i]! += way;
  return made.map((c) => c / 100);
}

/** One line of the receipt (UI-PG-PRICE-004): signed, to the cent. */
export interface ReceiptLine { id: string; name: string; term?: string | undefined; color: string; value: number; against: number | null; page?: string | undefined }
/** The most lines a receipt has; more charges than this share the last one. */
export const MOST_LINES = 9;

/**
 * UI-PG-PRICE-004: the price over a period's years as lines that add to it to the cent, with the compared scenario's over
 * the same years. Null where the parts do not make the price. Parts that are nothing in both are left out.
 */
export function receiptLines(shown: PriceParts | null, row: Pick<AnswerRow, "shown" | "against">, against: PriceParts | null, years: readonly string[], cut: Cut): ReceiptLine[] | null {
  if (!shown) return null;
  const theirs = row.against === null ? null : against, ids = [...new Map([...shown.parts, ...(theirs?.parts ?? [])].map((p) => [p.id, p])).values()];
  const of = (p: PriceParts, id: string) => { const part = p.parts.find((x) => x.id === id); return part ? partPrice(p, part, years) : 0; };
  let list = ids.map((part) => ({ part, a: of(shown, part.id), b: theirs ? of(theirs, part.id) : 0 }));
  if (cut === "charge") {
    list.sort((x, y) => y.a - x.a || y.b - x.b);
    if (list.length > MOST_LINES) {
      const rest = list.slice(MOST_LINES - 1);
      list = [...list.slice(0, MOST_LINES - 1), { part: { ...rest[0]!.part, id: "rest", name: `${rest.length} smaller charges`, color: WARM_GREY }, a: rest.reduce((t, x) => t + x.a, 0), b: rest.reduce((t, x) => t + x.b, 0) }];
    }
  }
  const mine = toCents(list.map((l) => l.a), row.shown), other = theirs && row.against !== null ? toCents(list.map((l) => l.b), row.against) : null;
  if (!mine) return null;
  return list.flatMap(({ part }, i) => {
    const value = mine[i]!, b = other ? other[i]! : null;
    // A part taken off the price says so, and only while it does take something off.
    const less = part.less && value <= 0 && (b ?? 0) <= 0;
    return value || b ? [{ id: part.id, name: less ? `Less ${part.name.charAt(0).toLowerCase()}${part.name.slice(1)}` : part.name, term: part.term, color: part.color, value, against: b, page: part.page }] : [];
  });
}

/** UI-PG-PRICE-006: what the price is made of in each year, a series for each kind of cost in the receipt's colours. */
export const partSeries = (p: PriceParts, years: readonly string[]): FigSeries[] =>
  p.parts.map((part) => ({ name: part.name, role: "part" as const, color: part.color, values: years.map((y) => (p.passengers.get(y) ? partPrice(p, part, [y]) : null)) })).filter((s) => s.values.some((v) => v && Math.abs(v) >= 0.005));

/** UI-PG-PRICE-006: one column of `average_price` over the years, blank where the scenario has none. */
export function averageSeries(average: Table | undefined, version: string, col: "Average price" | "Passengers", years: readonly string[], per = 1): (number | null)[] {
  const by = new Map((average?.rows ?? []).filter((r) => text(r.Version) === version && text(r[col]) !== "").map((r) => [text(r.FY), num(r[col]) / per]));
  return years.map((y) => by.get(y) ?? null);
}

/** UI-PG-PRICE-002: the period a page opens on: the first that is not all actual years, else the first. */
export function openingPeriod(periods: readonly { period: string; years: readonly string[] }[], actuals: readonly string[] = []): string | undefined {
  const known = new Set(actuals);
  return (periods.find((p) => p.years.some((y) => !known.has(y))) ?? periods[0])?.period;
}

/** UI-PG-PRICE-001: a price beside the compared one, in the answer panel's words: "$1.50 less", then "than Last plan ($20.96)". */
export function gapWords(row: Pick<AnswerRow, "shown" | "against">, against: string): { lead: string; rest: string; gap: number } {
  if (row.against === null) return { lead: "", rest: `${against} has no price for these years`, gap: 0 };
  const gap = priceGap(row.against, row.shown);
  return gap ? { lead: `$${Math.abs(gap).toFixed(2)} ${gap < 0 ? "less" : "more"}`, rest: `than ${against} (${money(row.against)})`, gap } : { lead: "", rest: `The same as ${against} (${money(row.against)})`, gap: 0 };
}

/** The name on the top bar of the page a tab opens (UI-PG-PRICE-005). */
export const pageName = (tab: string | undefined): string | undefined => PAGES.find((p) => pageTab(p.id) === tab)?.name;
