/**
 * How it works (UI-FLOW-005 to 008): the pricing model as spreadsheet rows beside a drawing of an airport. Each row is
 * one line of the model, read from the engine's results for one pricing, one pricing period and either every charge
 * (the average price per passenger) or one charge. A row names the rows its formula uses, the engine nodes it comes
 * from, the parts of the airport it covers and the flow box (`flow.ts`) whose chart it opens. Pure, so the rows can be
 * checked against the engine and, one day, written out as a spreadsheet.
 */
import { Decimal } from "../calc/decimal.js";
import { parameterLookup } from "../calc/parameters.js";
import type { Table } from "../contracts/table.js";
import { flowBox, type FlowLink } from "./flow.js";

/** The parts of the generic airport drawing. */
export type PartId =
  | "runway" | "taxiway" | "apron" | "aircraft" | "helipad" | "tower" | "domestic" | "shops" | "international"
  | "leases" | "newTerminal" | "office" | "carpark" | "passengers";

/** What kind of cost pool a part usually sits in; the drawing colours parts by it for the allocation rows. */
export type PartKind = "airfield" | "terminal" | "commercial" | "corporate";

export const AIRPORT_PARTS: readonly { id: PartId; label: string; kind: PartKind }[] = [
  { id: "runway", label: "Runway", kind: "airfield" },
  { id: "taxiway", label: "Taxiway", kind: "airfield" },
  { id: "apron", label: "Apron", kind: "airfield" },
  { id: "aircraft", label: "Aircraft", kind: "airfield" },
  { id: "helipad", label: "Helipad", kind: "airfield" },
  { id: "tower", label: "Tower", kind: "airfield" },
  { id: "domestic", label: "Domestic gates", kind: "terminal" },
  { id: "shops", label: "Shops and food", kind: "commercial" },
  { id: "international", label: "International gates", kind: "terminal" },
  { id: "leases", label: "Check-in desks leased to airlines", kind: "terminal" },
  { id: "newTerminal", label: "Terminal stage 2 (planned)", kind: "terminal" },
  { id: "office", label: "Airport office", kind: "corporate" },
  { id: "carpark", label: "Car park", kind: "commercial" },
  { id: "passengers", label: "Passengers", kind: "terminal" },
];

export const KIND_NAMES: Record<PartKind, string> = { airfield: "airfield", terminal: "terminal", commercial: "commercial", corporate: "corporate" };

const ASSETS: PartId[] = ["runway", "taxiway", "apron", "helipad", "tower", "domestic", "international"];
const EVERYTHING: PartId[] = AIRPORT_PARTS.map((p) => p.id);

export type SectionId = "inputs" | "allocation" | "assets" | "blocks" | "charge" | "prices";
export const SECTIONS: Record<SectionId, string> = {
  inputs: "What the airport plans",
  allocation: "Allocation",
  assets: "Asset base",
  blocks: "Building blocks",
  charge: "This charge",
  prices: "Prices",
};

/** How a row's numbers are shown: $m from $000, a rate, a price in dollars, or a volume. */
export type Unit = "money" | "rate" | "price" | "volume";

export interface SheetRow {
  id: string;
  section: SectionId;
  label: string;
  unit: Unit;
  /** Shown only for every charge together, or only for one charge. */
  scope?: "all" | "charge";
  /** Typed in by the airport rather than calculated. */
  input?: boolean;
  /** One of the chain's main results, drawn heavier. */
  key?: boolean;
  /** The engine nodes the row's numbers come from. */
  nodes: string[];
  /** The formula in words, naming the rows it uses as `{id}`. */
  formula: string;
  /** For rows whose formula is plain arithmetic on the rows it names: the same sum, so a cell can show it with its numbers. */
  calc?: (get: (id: string) => Decimal) => Decimal;
  /** The parts of the airport the row covers. */
  parts: PartId[];
  /** Colour every part by its kind of pool instead of lighting some. */
  pools?: boolean;
  /** The flow box whose chart the row opens. */
  box: string;
  /** What the row is, in a sentence or two. */
  detail: string;
}

const safeDiv = (a: Decimal, b: Decimal) => (b.isZero() ? new Decimal(0) : a.div(b));

/** Every row, in the order the engine works them out; `rowsFor` picks those for every charge or one. */
export const SHEET_ROWS: readonly SheetRow[] = [
  { id: "volume", section: "inputs", label: "Passengers", unit: "volume", input: true, nodes: ["charge_volumes", "average_price", "prices"], formula: "the traffic forecast",
    parts: ["passengers", "aircraft", "domestic", "international"], box: "volumes",
    detail: "The volume the price is set on: passengers for the average price, or the charge's own volume (passengers, aircraft movements or tonnes of MCTOW)." },
  { id: "opexAll", section: "inputs", label: "Operating costs, whole airport", unit: "money", input: true, nodes: ["allocated:opex"], formula: "the opex forecast",
    parts: ["tower", "office", "domestic", "international", "shops", "carpark", "runway"], box: "opex",
    detail: "What it costs to run the whole airport, including the parts airlines do not pay for, such as the car park and shops." },
  { id: "capexAll", section: "inputs", label: "Assets added, whole airport", unit: "money", input: true, nodes: ["asset_totals"], formula: "the capital plan, from commissioning",
    parts: ["newTerminal", "taxiway"], box: "capex",
    detail: "New assets the capital plan brings into use each year, across the whole airport. They count in prices from commissioning." },
  { id: "wacc", section: "inputs", label: "WACC", unit: "rate", input: true, nodes: ["input:parameters"], formula: "typed in",
    parts: ASSETS, box: "rates",
    detail: "The return the airport is allowed to earn on the money tied up in its aeronautical assets." },
  { id: "cpi", section: "inputs", label: "CPI", unit: "rate", input: true, nodes: ["input:parameters"], formula: "typed in",
    parts: ASSETS, box: "rates",
    detail: "Inflation. Revalued assets grow by it, and prices rise by it each year of the period." },
  { id: "taxRate", section: "inputs", label: "Tax rate", unit: "rate", input: true, nodes: ["input:parameters"], formula: "typed in",
    parts: ["office"], box: "rates",
    detail: "The company tax rate the airport pays on the return it earns." },

  { id: "opexShare", section: "allocation", label: "Priced share of opex", unit: "rate", nodes: ["building_blocks", "allocated:opex"], formula: "set by the allocation rules",
    parts: EVERYTHING, pools: true, box: "allocation",
    detail: "The allocation rules share each pool's costs between the charges and the airport's own unpriced activities, such as the car park and shops. This is the part that goes into prices." },
  { id: "assetShare", section: "allocation", label: "Priced share of assets", unit: "rate", nodes: ["building_blocks", "asset_totals"], formula: "set by the allocation rules",
    parts: EVERYTHING, pools: true, box: "allocation",
    detail: "The same rules share the asset base out. Only the priced share earns a return and is paid back through depreciation." },

  { id: "open", section: "assets", label: "Opening asset base", unit: "money", nodes: ["building_blocks", "asset_totals"], formula: "last year's {close}, after any change in the allocation",
    parts: ASSETS, box: "asset_base",
    detail: "The value of the priced assets at the start of the year. Airlines pay a return on it and pay it back through depreciation." },
  { id: "additions", section: "assets", label: "+ Assets added", unit: "money", nodes: ["asset_totals"], formula: "the priced share of {capexAll}",
    parts: ["newTerminal", "taxiway"], box: "asset_base",
    detail: "The priced share of the new assets commissioned this year." },
  { id: "revaluation", section: "assets", label: "+ Revaluation", unit: "money", nodes: ["asset_totals"], formula: "{open} revalued by {cpi}, for the classes that are revalued",
    parts: ASSETS, box: "asset_base",
    detail: "Revalued asset classes grow with inflation each year." },
  { id: "depreciation", section: "assets", label: "− Depreciation", unit: "money", nodes: ["asset_totals"], formula: "{open} and {additions} written off over their lives",
    parts: ASSETS, box: "bb_depreciation",
    detail: "The assets wearing out: a slice of their value each year over their remaining lives." },
  { id: "disposals", section: "assets", label: "− Disposals", unit: "money", nodes: ["asset_totals"], formula: "the asset register and the disposals file",
    parts: ASSETS, box: "asset_base",
    detail: "Assets retired, sold or demolished during the year, at their opening value less that year's depreciation." },
  { id: "close", section: "assets", label: "= Closing asset base", unit: "money", nodes: ["building_blocks", "asset_totals"],
    formula: "{open} + {additions} + {revaluation} − {depreciation} − {disposals}",
    calc: (g) => g("open").plus(g("additions")).plus(g("revaluation")).minus(g("depreciation")).minus(g("disposals")),
    parts: [...ASSETS, "newTerminal"], box: "asset_base",
    detail: "Opening value plus assets added and revaluation, less depreciation and disposals." },

  { id: "opex", section: "blocks", label: "Opex", unit: "money", nodes: ["building_blocks"], formula: "{opexAll} × {opexShare}",
    calc: (g) => g("opexAll").times(g("opexShare")),
    parts: ["tower", "office", "domestic", "international", "runway"], box: "bb_opex",
    detail: "The priced share of running costs, recovered year by year." },
  { id: "bbDepreciation", section: "blocks", label: "+ Depreciation", unit: "money", nodes: ["building_blocks"], formula: "{depreciation}",
    calc: (g) => g("depreciation"),
    parts: ASSETS, box: "bb_depreciation",
    detail: "The return of capital: the year's depreciation of the priced asset base." },
  { id: "bbRevaluation", section: "blocks", label: "− Revaluation", unit: "money", nodes: ["building_blocks"], formula: "− {revaluation}",
    calc: (g) => g("revaluation").neg(),
    parts: ASSETS, box: "bb_depreciation",
    detail: "The assets' gain from inflation is taken off, so airlines do not pay for inflation twice." },
  { id: "ret", section: "blocks", label: "+ Return on capital", unit: "money", nodes: ["building_blocks"], formula: "{wacc} × {open}",
    calc: (g) => g("wacc").times(g("open")),
    parts: ASSETS, box: "bb_return",
    detail: "The return on the money tied up in the assets: the allowed rate times the opening asset base." },
  { id: "tax", section: "blocks", label: "+ Tax", unit: "money", nodes: ["building_blocks"],
    formula: "{taxRate} ÷ (1 − {taxRate}) × ({ret} + {bbRevaluation} − interest + {bbDepreciation} − tax depreciation − tax losses used)",
    parts: ["office"], box: "bb_tax",
    detail: "The tax the airport pays on the return it earns, after interest, tax depreciation and any tax losses carried forward." },
  { id: "other", section: "blocks", label: "− Other revenue", unit: "money", nodes: ["building_blocks"], formula: "the priced share of other regulated revenue",
    parts: ["leases"], box: "bb_other",
    detail: "Regulated income that is not a charge, such as check-in desks leased to airlines, taken off what the charges must earn." },
  { id: "req", section: "blocks", label: "= Revenue required", unit: "money", key: true, nodes: ["building_blocks"],
    formula: "{opex} + {bbDepreciation} + {bbRevaluation} + {ret} + {tax} + {other}",
    calc: (g) => g("opex").plus(g("bbDepreciation")).plus(g("bbRevaluation")).plus(g("ret")).plus(g("tax")).plus(g("other")),
    parts: [...ASSETS, "leases"], box: "requirement",
    detail: "What the charges must earn each year: the sum of the building blocks." },

  { id: "share", section: "charge", scope: "charge", label: "Share for this charge", unit: "rate", input: true, nodes: ["prices"], formula: "the charges file",
    parts: ["runway", "domestic", "international"], box: "requirement",
    detail: "Where several charges recover one end point, such as landing charges by weight and a peak surcharge, each takes its share of the revenue required." },
  { id: "chargeReq", section: "charge", scope: "charge", label: "= This charge must earn", unit: "money", key: true, nodes: ["prices"], formula: "{req} × {share}",
    calc: (g) => g("req").times(g("share")),
    parts: ["runway", "domestic", "international"], box: "requirement",
    detail: "The charge's part of the revenue required." },

  { id: "price", section: "prices", scope: "charge", label: "Price", unit: "price", key: true, nodes: ["prices"],
    formula: "first year set so the present value of revenue equals the present value of {chargeReq} over the period, then × (1 + {cpi}) × (1 + tilt) each year",
    parts: ["passengers", "domestic", "international"], box: "prices",
    detail: "One price path for the period: the first year is set so the revenue it earns is worth exactly what the charge must earn, then it rises by CPI and any tilt. Smoothing means early years can earn less than they cost and later years more." },
  { id: "revenue", section: "prices", scope: "charge", label: "Revenue earned", unit: "money", nodes: ["prices", "average_price"], formula: "{price} × {volume}",
    calc: (g) => g("price").times(g("volume")).div(1000),
    parts: ["aircraft", "passengers"], box: "prices",
    detail: "What the prices bring in each year." },
  { id: "allRevenue", section: "prices", scope: "all", label: "Revenue earned, all charges", unit: "money", nodes: ["average_price"], formula: "each charge's price × its volume, added up",
    parts: ["aircraft", "passengers"], box: "prices",
    detail: "What all the charges bring in each year. Over the period its present value matches the revenue required." },
  { id: "avgPrice", section: "prices", scope: "all", label: "Average price per passenger", unit: "price", key: true, nodes: ["average_price"], formula: "{allRevenue} ÷ {volume}",
    calc: (g) => g("allRevenue").times(1000).div(g("volume")),
    parts: ["passengers", "domestic", "international"], box: "per_passenger",
    detail: "All aeronautical revenue divided by passengers: the simplest way to see what airlines pay." },
  { id: "check", section: "prices", label: "Check: present value gap", unit: "money", nodes: ["confirmation"], formula: "present value of revenue − present value of {req} over the period",
    parts: [], box: "checks",
    detail: "Zero means the prices earn exactly the revenue required over the period: no more, no less." },
];

/** The rows shown for every charge together, or for one charge. */
export function rowsFor(scope: "all" | "charge"): SheetRow[] {
  return SHEET_ROWS.filter((r) => !r.scope || r.scope === scope);
}

export function sheetRow(id: string): SheetRow {
  return SHEET_ROWS.find((r) => r.id === id)!;
}

/** The rows a row's formula names, in order. */
export function precedents(row: SheetRow): string[] {
  return [...new Set([...row.formula.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!))];
}

/** The formula split into text and the rows it names, for the formula bar. */
export function formulaParts(row: SheetRow): ({ text: string } | { ref: string })[] {
  return row.formula.split(/(\{\w+\})/).filter(Boolean).map((s) => (/^\{\w+\}$/.test(s) ? { ref: s.slice(1, -1) } : { text: s }));
}

/** What a row's click opens: its flow box's story step or dataset. */
export function rowOpens(row: SheetRow): FlowLink {
  return flowBox(row.box).opens;
}

/** The parts of the airport one charge pays for: the airfield for a landing charge, the terminal for a passenger charge. */
export function chargeParts(basis: string, charge: string): PartId[] {
  if (basis !== "Passengers") return /heli/i.test(charge) ? ["helipad", "aircraft"] : ["runway", "taxiway", "apron", "tower", "aircraft"];
  const gates: PartId[] = /international/i.test(charge) ? ["international"] : /domestic/i.test(charge) ? ["domestic"] : ["domestic", "international"];
  return [...gates, "leases", "newTerminal", "passengers"];
}

/**
 * The parts a row lights. For one charge, the rows worked out for it (allocation on) light only the parts of the
 * airport that charge pays for, keeping a row's own parts where it shares none with them (tax on the airport office).
 */
export function rowParts(row: SheetRow, basis: string | null, charge: string | null = null): PartId[] {
  if (basis === null || charge === null || row.pools) return row.parts;
  const own = chargeParts(basis, charge);
  if (["volume", "share", "chargeReq", "price", "revenue"].includes(row.id)) return own;
  if (row.section === "inputs") return row.parts;
  const both = row.parts.filter((p) => own.includes(p));
  return both.length ? both : row.parts;
}

export interface SheetData {
  version: string;
  /** The pricings (versions) the model prices. */
  versions: string[];
  /** The charge shown, or null for every charge (average per passenger). */
  charge: string | null;
  charges: string[];
  /** The charge's basis (Passengers, MCTOW, Movements), or null for every charge. */
  basis: string | null;
  period: string;
  periods: string[];
  years: string[];
  rows: SheetRow[];
  /** Each row's value per year; null where the model has none. */
  values: Record<string, (Decimal | null)[]>;
  /** The period total of a money row, or the check row's present value gap. */
  totals: Record<string, Decimal | null>;
}

type Results = Record<string, Table | undefined>;
const dec = (v: unknown) => new Decimal(v === null || v === undefined || String(v) === "" ? "0" : String(v));

/**
 * The sheet for one pricing (the first priced one when `version` is not priced), one pricing period (the first when
 * `period` is not one of the charge's) and every charge or one: null when the model has no prices yet.
 */
export function sheetData(results: Results, version: string | null, charge: string | null, period: string | null): SheetData | null {
  const prices = results.prices;
  const bb = results.building_blocks;
  const at = results.asset_totals;
  if (!prices || !bb || !at || !prices.rows.length) return null;
  const versions = [...new Set(prices.rows.map((r) => String(r.Version)))];
  const v = version && versions.includes(version) ? version : versions[0]!;
  const priced = prices.rows.filter((r) => r.Version === v);
  const charges = [...new Set(priced.map((r) => String(r.Charge)))];
  const c = charge && charges.includes(charge) ? charge : null;
  // Every charge together follows the average price's periods (a levy with its own period is left to its own sheet).
  const avgRows = results.average_price?.rows.filter((r) => r.Version === v) ?? [];
  const mine = c ? priced.filter((r) => r.Charge === c) : avgRows.length ? avgRows : priced;
  const byFirstYear = (p: string) => Math.min(...mine.filter((r) => r.Period === p).map((r) => Number(String(r.FY).slice(2))));
  const periods = [...new Set(mine.map((r) => String(r.Period)))].sort((a, b) => byFirstYear(a) - byFirstYear(b));
  const p = period && periods.includes(period) ? period : periods[0]!;
  const years = [...new Set(mine.filter((r) => r.Period === p).map((r) => String(r.FY)))].sort();
  const inPeriod = priced.filter((r) => r.Period === p && years.includes(String(r.FY)) && (!c || r.Charge === c));
  const endPoints = new Set(inPeriod.map((r) => String(r.Recovers)));
  const basis = c ? String(inPeriod[0]!.Basis) : null;
  const rows = rowsFor(c ? "charge" : "all").map((r) => (r.id === "volume" && basis ? { ...r, label: basis === "MCTOW" ? "Tonnes of MCTOW" : basis } : r));

  const sum = (t: Table | undefined, col: string, fy: string, eps: Set<string> | null, epCol = "End point") =>
    (t?.rows ?? []).filter((r) => r.Version === v && r.FY === fy && (!eps || eps.has(String(r[epCol])))).reduce((s, r) => s.plus(dec(r[col])), new Decimal(0));
  const params = results["input:parameters"] ? parameterLookup(results["input:parameters"]) : null;
  const charged = (fy: string) => inPeriod.filter((r) => r.FY === fy);
  const avg = (fy: string) => results.average_price?.rows.find((r) => r.Version === v && r.FY === fy);

  const per: Record<string, (fy: string) => Decimal | null> = {
    volume: (fy) => (c ? charged(fy).reduce((s, r) => s.plus(dec(r.Volume)), new Decimal(0)) : avg(fy) ? dec(avg(fy)!.Passengers) : null),
    opexAll: (fy) => sum(results["allocated:opex"], "Amount", fy, null),
    capexAll: (fy) => sum(at, "Additions", fy, null),
    wacc: (fy) => params?.get(v, fy, "WACC") ?? null,
    cpi: (fy) => params?.get(v, fy, "CPI") ?? null,
    taxRate: (fy) => params?.get(v, fy, "Tax rate") ?? null,
    opexShare: (fy) => safeDiv(sum(bb, "Opex", fy, endPoints), sum(results["allocated:opex"], "Amount", fy, null)),
    assetShare: (fy) => safeDiv(sum(bb, "Opening asset value", fy, endPoints), sum(at, "Opening", fy, null)),
    open: (fy) => sum(bb, "Opening asset value", fy, endPoints),
    additions: (fy) => sum(at, "Additions", fy, endPoints),
    revaluation: (fy) => sum(at, "Revaluation", fy, endPoints),
    depreciation: (fy) => sum(at, "Depreciation", fy, endPoints),
    disposals: (fy) => sum(at, "Disposals", fy, endPoints),
    close: (fy) => sum(bb, "Closing asset value", fy, endPoints),
    opex: (fy) => sum(bb, "Opex", fy, endPoints),
    bbDepreciation: (fy) => sum(bb, "Depreciation", fy, endPoints),
    bbRevaluation: (fy) => sum(bb, "Revaluation", fy, endPoints),
    ret: (fy) => sum(bb, "Return on capital", fy, endPoints),
    tax: (fy) => sum(bb, "Tax", fy, endPoints),
    other: (fy) => sum(bb, "Other revenue", fy, endPoints),
    req: (fy) => sum(bb, "Revenue requirement", fy, endPoints),
    share: (fy) => {
      const need = sum(bb, "Revenue requirement", fy, endPoints);
      return need.isZero() ? null : charged(fy).reduce((s, r) => s.plus(dec(r["Revenue requirement"])), new Decimal(0)).div(need);
    },
    chargeReq: (fy) => charged(fy).reduce((s, r) => s.plus(dec(r["Revenue requirement"])), new Decimal(0)),
    price: (fy) => (charged(fy)[0] ? dec(charged(fy)[0]!.Price) : null),
    revenue: (fy) => charged(fy).reduce((s, r) => s.plus(dec(r.Revenue)), new Decimal(0)),
    allRevenue: (fy) => (avg(fy) ? dec(avg(fy)!.Revenue) : null),
    avgPrice: (fy) => (avg(fy) ? dec(avg(fy)!["Average price"]) : null),
    check: () => null,
  };
  const values: Record<string, (Decimal | null)[]> = {};
  const totals: Record<string, Decimal | null> = {};
  for (const r of rows) {
    values[r.id] = years.map((fy) => per[r.id]!(fy));
    // The asset base's "total" is where the period starts and ends: its first opening and its last closing value.
    totals[r.id] = r.id === "open" ? (values[r.id]![0] ?? null)
      : r.id === "close" ? (values[r.id]![years.length - 1] ?? null)
      : r.unit === "money" ? values[r.id]!.reduce<Decimal>((s, x) => s.plus(x ?? 0), new Decimal(0)) : null;
  }
  const conf = results.confirmation?.rows.filter((r) => r.Version === v && r.Period === p && endPoints.has(String(r["End point"])));
  totals.check = conf?.length ? conf.reduce((s, r) => s.plus(dec(r["Revenue recovery residual"])), new Decimal(0)) : null;
  return { version: v, versions, charge: c, charges, basis, period: p, periods, years, rows, values, totals };
}

/** A value as the sheet shows it: $m to one place from $000, rates as %, prices in dollars, volumes in millions or whole. */
export function showValue(unit: Unit, v: Decimal | null): string {
  if (v === null) return "";
  const minus = (s: string) => s.replace(/^-/, "−");
  if (unit === "money") { const m = v.div(1000); return minus(m.abs().lt("0.05") ? "0.0" : m.toFixed(1)); }
  if (unit === "rate") return minus(`${v.times(100).toFixed(2)}%`);
  if (unit === "price") return minus(`$${v.toFixed(2)}`);
  return v.abs().gte(1_000_000) ? `${v.div(1_000_000).toFixed(2)}m` : Number(v.toFixed(0)).toLocaleString("en-NZ");
}

/** A row's unit as the sheet's Unit column shows it: a volume names what it counts. */
export function unitLabel(row: SheetRow, basis: string | null): string {
  if (row.unit === "money") return "$m";
  if (row.unit === "rate") return "%";
  if (row.unit === "price") return "$";
  return basis === "MCTOW" ? "tonnes" : basis === "Movements" ? "movements" : "passengers";
}

/** A year's sum with its numbers, a negative after + or − written as its sign ("12.1 − 1.0", not "12.1 + −1.0"). */
export function workedSum(row: SheetRow, value: (id: string) => string): string {
  let out = "";
  for (const p of formulaParts(row)) {
    if ("text" in p) { out += p.text; continue; }
    const v = value(p.ref);
    if (v.startsWith("−") && /[+−] $/.test(out)) out = out.slice(0, -2) + (out.endsWith("+ ") ? "− " : "+ ") + v.slice(1);
    else if (v.startsWith("−") && out === "") out = v;
    else out += v;
  }
  return out;
}
