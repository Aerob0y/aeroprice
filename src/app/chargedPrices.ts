/**
 * Prices actually charged (UI-PAST-003, CALC-PAST-001): the past_prices file without a Version column, edited as a
 * grid of past years by charge. Each price typed there locks that year in every pricing, so a past year shows what was
 * charged rather than what the model says should have been. These helpers read and rewrite the file's raw cells.
 */
import { DatasetMarking } from "../contracts/marking.js";
import { financialYearOf } from "../calc/time.js";
import type { Edit, SetRecord, Source } from "../state/app.js";

export const PAST_PRICES_SOURCE = "past_prices";

const pad = (n: number) => String(n).padStart(2, "0");
const clean = (v: string | undefined) => (v ?? "").trim();

/** The first day of a financial year (FY2021 with a June year end is 2020-07-01), used as each row's Date. */
export function fyStart(fy: number, yearEndMonth: number): string {
  return yearEndMonth === 12 ? `${fy}-01-01` : `${fy - 1}-${pad(yearEndMonth + 1)}-01`;
}

/** The financial year a date cell falls in, or null when it is not a date. */
function fyOfCell(cell: string, yearEndMonth: number): number | null {
  const d = clean(cell).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? financialYearOf(d, yearEndMonth) : null;
}

export interface ChargedGrid {
  /** Price typed for each year and charge, keyed `FY2021|Charge`. */
  prices: Map<string, string>;
  /** Whether the file has a Version column, so it locks only the versions it names. */
  versioned: boolean;
  /** Years the file holds a price for. */
  years: number[];
}

const key = (fy: number, charge: string) => `FY${fy}|${charge}`;

/** Read the past_prices source as a grid of prices by year and charge (a versioned file reads its first row for each). */
export function readCharged(source: Source | undefined, yearEndMonth: number): ChargedGrid {
  const prices = new Map<string, string>();
  if (!source || !source.raw.length) return { prices, versioned: false, years: [] };
  const head = source.raw[0]!.map((h) => clean(h));
  const [d, c, p] = ["Date", "Charge", "Price"].map((n) => head.indexOf(n));
  const versioned = head.includes("Version");
  const years = new Set<number>();
  for (const row of source.raw.slice(1)) {
    const fy = d! >= 0 ? fyOfCell(row[d!] ?? "", yearEndMonth) : null;
    const price = p! >= 0 ? clean(row[p!]) : "";
    if (fy === null || c! < 0 || !price) continue;
    const k = key(fy, clean(row[c!]));
    if (!prices.has(k)) prices.set(k, price);
    years.add(fy);
  }
  return { prices, versioned, years: [...years].sort((a, b) => a - b) };
}

/**
 * The years to show: the model's first year up to this year (by today's date), on to `through` when given (the end of
 * the pricing period this year falls in, whose prices are already set), and any year the file holds.
 */
export function pastYears(firstFY: number, lastFY: number, today: string, yearEndMonth: number, held: readonly number[], through?: number): number[] {
  const now = Math.min(Math.max(financialYearOf(today, yearEndMonth), through ?? 0), lastFY);
  const out = new Set<number>(held);
  for (let fy = firstFY; fy <= now; fy++) out.add(fy);
  return [...out].sort((a, b) => a - b);
}

function marking(withRevenue: boolean): DatasetMarking {
  return DatasetMarking.parse({
    dataset: PAST_PRICES_SOURCE,
    columns: [
      { name: "Date", role: "date", type: "date" },
      { name: "Charge", role: "dimension", type: "string" },
      { name: "Price", role: "fact", type: "decimal", unit: "$ per unit of basis" },
      ...(withRevenue ? [{ name: "Revenue", role: "fact", type: "decimal", unit: "$000" }] : []),
    ],
  });
}

/**
 * The edits that write `changes` (year and charge to a price, "" to clear it) into an unversioned past_prices file:
 * one undo step that replaces the file, or removes it when no row is left. Revenue typed in the file is kept.
 */
export function chargedEdits(source: Source | undefined, yearEndMonth: number, changes: readonly { fy: number; charge: string; price: string }[]): Edit[] {
  if (source && readCharged(source, yearEndMonth).versioned) throw new Error("The past prices file has a Version column; make it hold the prices charged in every pricing first.");
  const head = source?.raw[0]?.map((h) => clean(h)) ?? ["Date", "Charge", "Price"];
  const [d, c, p, r] = ["Date", "Charge", "Price", "Revenue"].map((n) => head.indexOf(n));
  const withRevenue = r! >= 0;
  type Row = { fy: number; charge: string; price: string; revenue: string };
  const rows: Row[] = [];
  for (const row of source?.raw.slice(1) ?? []) {
    const fy = fyOfCell(row[d!] ?? "", yearEndMonth);
    if (fy === null) continue;
    rows.push({ fy, charge: clean(row[c!]), price: clean(row[p!]), revenue: withRevenue ? clean(row[r!]) : "" });
  }
  for (const ch of changes) {
    const price = ch.price.trim().replace(/^\$/, "");
    if (price && !/^-?\d+(\.\d+)?$/.test(price)) throw new Error(`"${ch.price}" is not a price (${ch.charge}, FY${ch.fy})`);
    const at = rows.findIndex((x) => x.fy === ch.fy && x.charge === ch.charge);
    if (at >= 0) rows[at]!.price = price;
    else if (price) rows.push({ fy: ch.fy, charge: ch.charge, price, revenue: "" });
  }
  const kept = rows.filter((x) => x.price || x.revenue).sort((a, b) => a.fy - b.fy || a.charge.localeCompare(b.charge));
  const edits: Edit[] = source ? [{ kind: "removeSource", dataset: PAST_PRICES_SOURCE }] : [];
  if (!kept.length) return edits;
  const raw = [
    ["Date", "Charge", "Price", ...(withRevenue ? ["Revenue"] : [])],
    ...kept.map((x) => [fyStart(x.fy, yearEndMonth), x.charge, x.price, ...(withRevenue ? [x.revenue] : [])]),
  ];
  edits.push({ kind: "addSource", dataset: PAST_PRICES_SOURCE, source: { fileName: source?.fileName ?? "past_prices.csv", raw, marking: marking(withRevenue) } });
  return edits;
}

/**
 * A versioned past_prices file made to hold the prices charged in every pricing: the Version column dropped and, for
 * each year and charge, the first row given kept. Returns the edits and how many rows were dropped as duplicates.
 */
export function unversionEdits(source: Source, yearEndMonth: number): { edits: Edit[]; dropped: number } {
  const head = source.raw[0]!.map((h) => clean(h));
  const [d, c, p, r] = ["Date", "Charge", "Price", "Revenue"].map((n) => head.indexOf(n));
  const withRevenue = r! >= 0;
  const seen = new Set<string>();
  const out: string[][] = [];
  let dropped = 0;
  for (const row of source.raw.slice(1)) {
    const fy = fyOfCell(row[d!] ?? "", yearEndMonth);
    const price = clean(row[p!]);
    const revenue = withRevenue ? clean(row[r!]) : "";
    if (fy === null || (!price && !revenue)) continue;
    const k = key(fy, clean(row[c!]));
    if (seen.has(k)) { dropped++; continue; }
    seen.add(k);
    out.push([fyStart(fy, yearEndMonth), clean(row[c!]), price, ...(withRevenue ? [revenue] : [])]);
  }
  const edits: Edit[] = [{ kind: "removeSource", dataset: PAST_PRICES_SOURCE }];
  if (out.length) edits.push({ kind: "addSource", dataset: PAST_PRICES_SOURCE, source: { fileName: source.fileName, raw: [["Date", "Charge", "Price", ...(withRevenue ? ["Revenue"] : [])], ...out], marking: marking(withRevenue) } });
  return { edits, dropped };
}

/** The blank cells of `years` a set pricing's recorded prices fill (UI-PAST-003). */
export function fillFromRecord(record: SetRecord, grid: ChargedGrid, years: readonly number[], charges: readonly string[]): { fy: number; charge: string; price: string }[] {
  const want = new Set(years.map((y) => `FY${y}`));
  const known = new Set(charges);
  return record.prices
    .filter((p) => want.has(p.fy) && known.has(p.charge) && !grid.prices.has(`${p.fy}|${p.charge}`))
    .map((p) => ({ fy: Number(p.fy.slice(2)), charge: p.charge, price: roundCents(p.price) }));
}

/** A price to the cent, as typed text (exact decimal arithmetic on the text, no float). */
function roundCents(price: string): string {
  const m = /^(-?)(\d+)(?:\.(\d*))?/.exec(price.trim());
  if (!m) return price;
  const [, sign, whole, frac = ""] = m;
  let cents = BigInt(whole! + (frac + "00").slice(0, 2));
  if ((frac[2] ?? "0") >= "5") cents += 1n;
  const s = cents.toString().padStart(3, "0");
  return `${sign}${s.slice(0, -2)}.${s.slice(-2)}`;
}

/**
 * The last year of the pricing period the current financial year falls in, for `pricing`, from rows with Version,
 * Period and FY (e.g. `prices`); null when this year is not priced (UI-PAST-003).
 */
export function currentPeriodEnd(rows: readonly Record<string, unknown>[], pricing: string, today: string, yearEndMonth: number): number | null {
  const now = financialYearOf(today, yearEndMonth);
  const mine = rows.filter((r) => r.Version === pricing && r.Period !== null && r.Period !== undefined && String(r.Period) !== "");
  const period = mine.find((r) => Number(String(r.FY).replace(/^FY/, "")) === now)?.Period;
  if (period === undefined) return null;
  const years = mine.filter((r) => r.Period === period).map((r) => Number(String(r.FY).replace(/^FY/, "")));
  return years.length ? Math.max(...years) : null;
}
