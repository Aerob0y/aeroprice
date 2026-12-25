/**
 * Prices and revenue (spec CALC-PRC). Node "prices": for every priced version,
 * pricing period and charge, one row per year of the period with the price,
 * the revenue it earns, and the revenue requirement it recovers.
 *
 *   Requirement  = building-block revenue requirement of the charge's end point
 *                  (Recovers) x the charge's Share ($000)
 *   Price index  = 1 in the first year; then x (1 + CPI) x (1 + tilt) each year
 *                  ("CPI"), or x (1 + tilt) each year ("Flat") (setting priceEscalation)
 *   Tilt         = parameter "Tilt: <charge>", else "Tilt", else 0, for the
 *                  version and year (so a child version can change only the tilt)
 *   Discount     = 1 / (1 + WACC)^(discount years), WACC of the period's first year
 *   First price  = 1000 x PV(requirement) / PV(volume x index)   ($ per unit of basis)
 *   Price        = first price x index;  Revenue = price x volume / 1000 ($000)
 * so the present value of revenue equals the present value of the requirement
 * over each period, for each charge. The requirement is already net of other
 * revenue (building blocks); "Other revenue" shows the charge's share of it, so
 * Revenue + Other revenue is the till's total regulated revenue.
 *
 * Charges with a Weight recovering one end point are priced as one group (spec CALC-PRC-010): volume
 * becomes weighted units (sum of volume x weight), the first price is per weighted unit, and each
 * member's price is that x its weight, so prices keep the ratio of their weights exactly.
 *
 * With cashFlowTiming "days" the requirement is valued in cash-flow form on the
 * template's dates instead (spec CALC-PRC-007), so that an XIRR over the priced
 * flows equals the WACC:
 *   PV(requirement) = share x [ opening value on the period's first day
 *                     + each later year's (opening - last year's closing) on its first day
 *                     + (additions + opex + tax) of each year on its expenditure date
 *                     - closing value of the last year on the period's last day ]
 *   additions       = closing - opening - revaluation + depreciation (net of disposals)
 * and revenue (price x volume) is discounted from its revenue date.
 *
 * Overall tilt (CALC-TILT-001, 002): with `Overall tilt: Revenue | Price | Real price` at 1, plain fare-index
 * charges on the global periods are priced on one level across the whole horizon instead of one per period:
 *   Revenue_t = level x index_t (Revenue), or Price_t = level x index_t (Price, Real price),
 *   index     = x (1 + tilt) each year, and x (1 + CPI) too for Real price,
 *   sum over periods of D_p x (PV_p(requirement) - PV_p(revenue)) = 0, D_p = prod over earlier periods q of (1 + WACC_q)^-length_q
 * Tilt balance (CALC-TILT-003), each year end: B_t = (B_start + sum over the period's years so far of
 * (requirement - revenue) x (1 + WACC)^-revenue years) x (1 + WACC)^closing years, B_start nil in each period, or
 * with an overall tilt the balance at the end of the period before (one balance in place of tilting every asset).
 *
 * Locked years (CALC-PRC-012..014): when a `past_prices` dataset is loaded, a
 * year with a row for the charge keeps its set price and earns its known
 * revenue (the Revenue given, else set price x volume). It carries no weight in
 * the solve; its known revenue is netted off the requirement:
 *   First price  = 1000 x (PV(requirement) - PV(known revenue)) / PV(unlocked volume x index)
 * so the remaining years recover whatever makes the whole period's PV zero:
 * an implicit wash-up of past over- or under-recovery. In a weighted group a
 * locked member drops out of that year's weighted units.
 *
 * A past_prices file with no Version column holds the prices actually charged
 * (CALC-PAST-001): its years are locked in every version and pricing alike.
 */
import type { CalcNode } from "../../contracts/node.js";
import type { SettingValue } from "../../contracts/state.js";
import type { Table } from "../../contracts/table.js";
import { Decimal } from "../decimal.js";
import { keptPow } from "../keptPow.js";
import { parameterLookup, type Parameters } from "../parameters.js";
import { intSetting, parseEarlier, stringSetting } from "../settings.js";
import { fyLabel } from "../time.js";
import { chargedToLabel } from "../pricings.js";
import { BUILDING_BLOCKS } from "./buildingBlocks.js";
import { CHARGE_VOLUMES } from "./chargeVolumes.js";
import { ALL_YEARS, inputNodeId } from "./inputs.js";
import { parsePeriods, periodClock, periodRows, PERIODS, TIMING_EARLIER, TIMING_SETTINGS, timingAt, type PricingPeriod, type YearTimes } from "./periods.js";

/** The prices as charged, with the carried amount (CALC-CARRY-004); the solved prices are MODEL_PRICES. */
export const PRICES = "prices";
/** The prices as solved from the revenue needed, before any carried amount (CALC-PRC-*). */
export const MODEL_PRICES = "model_prices";
/** The optional dataset of locked years: set price and/or known revenue by version, year and charge. */
export const PAST_PRICES = "past_prices";
const ZERO = new Decimal(0);
const ONE = new Decimal(1);

const blank = (v: unknown) => v === null || v === undefined || String(v).trim() === "";

/**
 * A pricing group: the charges priced together on one solved price. An unweighted charge is a group of
 * its own; all charges with a Weight that recover the same end point form one group (CALC-PRC-010).
 */
export interface PricingGroup {
  end: string;
  /** The group's share of its end point's requirement: the sum of its members' shares, or 1 when blank. */
  share: Decimal;
  /** Members in charge order, each with its weight (null: unweighted, a group of one). */
  members: { charge: string; weight: Decimal | null }[];
}

/**
 * Group charges and check their shares of each end point (CALC-PRC-001, CALC-PRC-010). A blank share means 1
 * and is allowed only when one charge, or one weighted group with every share blank, recovers that end point;
 * shares for one end point SHALL add to exactly 1.
 */
export function pricingGroups(charges: Table): PricingGroup[] {
  const byEnd = new Map<string, Table["rows"]>();
  for (const c of [...charges.rows].sort((a, b) => (String(a.Charge) < String(b.Charge) ? -1 : 1))) {
    const end = String(c.Recovers ?? "");
    if (end === "") throw new Error(`charges: "${String(c.Charge)}" does not say which end point it recovers`);
    byEnd.set(end, [...(byEnd.get(end) ?? []), c]);
  }
  const out: PricingGroup[] = [];
  for (const [end, list] of [...byEnd].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const weighted = list.filter((c) => !blank(c.Weight));
    const units: Table["rows"][] = [...list.filter((c) => blank(c.Weight)).map((c) => [c]), ...(weighted.length ? [weighted] : [])];
    const blanks = list.filter((c) => blank(c.Share));
    if (blanks.length && units.length > 1) throw new Error(`charges: ${end} is recovered by ${list.length} charges, so each needs a Share`);
    if (blanks.length && blanks.length !== list.length) throw new Error(`charges: the weighted charges recovering ${end} need a Share on every one or on none`);
    let total = ZERO;
    for (const unit of units) {
      let share = ZERO;
      const members = unit.map((c) => {
        const charge = String(c.Charge);
        const s = blanks.length ? ONE : new Decimal(String(c.Share));
        if (s.isNegative()) throw new Error(`charges: "${charge}" has a negative share`);
        share = share.plus(s);
        let weight: Decimal | null = null;
        if (!blank(c.Weight)) {
          const w = String(c.Weight).trim();
          if (!/^\d+(\.\d+)?$/.test(w) || new Decimal(w).isZero()) throw new Error(`charges: "${charge}" Weight must be a number above 0, got "${w}"`);
          weight = new Decimal(w);
        }
        return { charge, weight };
      });
      if (blanks.length) share = ONE;
      total = total.plus(share);
      out.push({ end, share, members });
    }
    if (!total.equals(1)) throw new Error(`charges: shares of the charges recovering ${end} add to ${total.toString()}, not 1`);
  }
  return out;
}

/** Each charge's share of its end point's requirement; a weighted charge has its group's share. */
export function chargeShares(charges: Table): Map<string, Decimal> {
  const out = new Map<string, Decimal>();
  for (const g of pricingGroups(charges)) for (const m of g.members) out.set(m.charge, g.share);
  return out;
}

/** The tilt of a charge's price path in a version and year: "Tilt: <charge>", else "Tilt", else 0. */
export function chargeTilt(params: Parameters, version: string, fy: string, charge: string): Decimal {
  return params.get(version, fy, `Tilt: ${charge}`) ?? params.get(version, fy, "Tilt") ?? ZERO;
}

/** What an overall tilt keeps steady across the pricing horizon (CALC-TILT-001). */
export const OVERALL_TILTS = ["Revenue", "Price", "Real price"] as const;
export type OverallTilt = (typeof OVERALL_TILTS)[number];

/**
 * A version's overall tilt: the one of the undated parameters `Overall tilt: Revenue`, `Price` or `Real price` set to 1,
 * or null when none is (CALC-TILT-001). More than one, or a flag other than 0 or 1, is an error.
 */
export function overallTilt(params: Parameters, version: string): OverallTilt | null {
  const on = OVERALL_TILTS.filter((t) => {
    const name = `Overall tilt: ${t}`;
    const v = params.get(version, ALL_YEARS, name);
    if (v === undefined || v.isZero()) return false;
    if (v.equals(1)) return true;
    throw new Error(`parameters: ${name} for ${version} must be 1 or 0, got ${v.toString()}`);
  });
  if (on.length > 1) throw new Error(`parameters: ${version} sets more than one overall tilt (${on.join(", ")}); set all but one to 0`);
  return on[0] ?? null;
}

/** How a charge is priced: its periods, first charge year and price profile (CALC-PRC-008, CALC-PRC-009). */
export interface ChargeTerms {
  charge: string;
  end: string;
  basis: string | null;
  /** Each pricing period with its years and their timing, in year order. */
  periods: [string, { fy: string; discountYears: Decimal; expenditureYears: Decimal; openingYears: Decimal; closingYears: Decimal }[]][];
  firstCharge: number | null;
  profile: "Fare index" | "Asset growth";
  holdOnZero: boolean;
}

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

/** Read a charge's own Periods, First charge year, Profile and Hold on zero; blank means the global periods, no start year, the fare index. */
export function chargeTerms(
  c: Table["rows"][number],
  firstFY: number,
  lastFY: number,
  clock: (p: PricingPeriod, fy: number) => YearTimes,
  globalPeriods: ReadonlyMap<string, ChargeTerms["periods"][number][1]>,
): ChargeTerms {
  const charge = String(c.Charge);
  const own = text(c.Periods);
  const periods: ChargeTerms["periods"] = own === ""
    ? [...globalPeriods]
    : parsePeriods(own, firstFY, lastFY, `charges: "${charge}" Periods`).sort((a, b) => a.first - b.first).map((p) => {
        const ys = [];
        for (let fy = p.first; fy <= p.last; fy++) {
          const t = clock(p, fy);
          ys.push({ fy: fyLabel(fy), discountYears: t.rev, expenditureYears: t.exp, openingYears: t.open, closingYears: t.close });
        }
        return [p.name, ys];
      });
  const start = text(c["First charge year"]);
  const m = /^(?:FY)?(\d{4})$/.exec(start);
  if (start !== "" && !m) throw new Error(`charges: "${charge}" First charge year "${start}" should look like FY2029`);
  const profile = text(c.Profile) || "Fare index";
  if (profile !== "Fare index" && profile !== "Asset growth") throw new Error(`charges: "${charge}" Profile must be "Fare index" or "Asset growth", got "${profile}"`);
  const hold = text(c["Hold on zero"]).toUpperCase();
  if (hold !== "" && hold !== "Y" && hold !== "N") throw new Error(`charges: "${charge}" Hold on zero must be Y or N, got "${hold}"`);
  return { charge, end: String(c.Recovers ?? ""), basis: c.Basis === null || c.Basis === undefined ? null : String(c.Basis), periods, firstCharge: m ? Number(m[1]) : null, profile, holdOnZero: hold === "Y" };
}

/**
 * The price index of every year of a charge's periods. Before the first charge year it is 0 and in it 1.
 * Fare index: 1 in each period's first year, then x (1 + CPI) x (1 + tilt). Asset growth: from the
 * first charge year (or the first year of the first period), x (opening gross asset value / last year's)
 * x (1 + CPI) x (1 + tilt) every year, never reset at a new period; a zero last-year value holds the
 * ratio at 1 with Hold on zero, and is an error otherwise. `gross` gives the value the index follows in a year
 * (by default the opening gross asset value; see `assetGrowthBasis`, CALC-PRC-015).
 */
export function priceIndex(
  c: ChargeTerms,
  block: (fy: number, col: string) => Decimal,
  cpi: (fy: number) => Decimal,
  tilt: (fy: number) => Decimal,
  gross: (fy: number) => Decimal = (fy) => block(fy, "Opening gross asset value"),
): Map<string, Decimal> {
  const out = new Map<string, Decimal>();
  const fyNum = (fy: string) => Number(fy.slice(2));
  const all = c.periods.flatMap(([, ys]) => ys.map((y) => fyNum(y.fy)));
  if (all.length === 0) return out;
  const periodStart = new Set(c.periods.map(([, ys]) => fyNum(ys[0]!.fy)));
  const from = c.firstCharge ?? all[0]!;
  let index = ZERO;
  for (let fy = Math.min(all[0]!, from); fy <= all.at(-1)!; fy++) {
    if (fy < from) index = ZERO;
    else if (fy === from) index = ONE;
    else if (c.profile === "Fare index" && periodStart.has(fy)) index = ONE;
    else {
      let ratio = ONE;
      if (c.profile === "Asset growth") {
        const before = gross(fy - 1);
        const now = gross(fy);
        if (!before.isZero()) ratio = now.dividedBy(before);
        else if (!c.holdOnZero) throw new Error(`prices: "${c.charge}" follows its gross asset value, which is zero in FY${fy - 1}; set Hold on zero to Y to hold the price`);
      }
      index = index.times(ratio).times(ONE.plus(cpi(fy))).times(ONE.plus(tilt(fy)));
    }
    out.set(fyLabel(fy), index);
  }
  return out;
}

/** The value an Asset growth price follows in a year (CALC-PAST-001). */
export type AssetGrowthBasis = "opening" | "closing";

/**
 * The `assetGrowthBasis` in force in each financial year: "opening" (the default) or "closing", with any
 * earlier treatment from `assetGrowthBasisEarlier`, e.g. "closing to FY2026" (CALC-PRC-015, CALC-SPLIT-001).
 */
export function assetGrowthBasis(settings: Readonly<Record<string, SettingValue>>, firstFY: number, lastFY: number): (fy: number) => AssetGrowthBasis {
  const check = (v: unknown, key: string): AssetGrowthBasis => {
    if (v !== "opening" && v !== "closing") throw new Error(`${key} must be "opening" or "closing", got "${String(v)}"`);
    return v;
  };
  const raw = settings.assetGrowthBasis;
  const current = raw === undefined || raw === null || raw === "" ? "opening" : check(raw, "assetGrowthBasis");
  const earlier = parseEarlier(settings, "assetGrowthBasis").map((t) => ({ to: t.to, value: check(t.value, "assetGrowthBasisEarlier") }));
  const byYear = new Map<number, AssetGrowthBasis>();
  for (let fy = firstFY - 1; fy <= lastFY; fy++) byYear.set(fy, earlier.find((t) => fy <= t.to)?.value ?? current);
  return (fy) => byYear.get(fy) ?? current;
}

/**
 * The gross asset value an Asset growth price follows in year `fy`: this year's opening value, or with the
 * "closing" basis this year's closing value (next year's opening, CALC-AST-013). Closing is unknown in the
 * last model year, so asking for it there is an error.
 */
export function assetGrowthValue(basis: (fy: number) => AssetGrowthBasis, block: (fy: number, col: string) => Decimal, fy: number, lastFY: number, charge: string): Decimal {
  if (basis(fy) === "opening") return block(fy, "Opening gross asset value");
  if (fy >= lastFY) throw new Error(`prices: "${charge}" follows the closing gross asset value, which is not known in FY${fy}, the last model year; use "opening" for that year`);
  return block(fy + 1, "Opening gross asset value");
}

interface Locked {
  price: Decimal | null;
  revenue: Decimal | null;
}

/** The version key of a past price that holds in every version: a row of a past_prices file with no Version column (CALC-PAST-001). */
export const EVERY_VERSION = "*";

/**
 * Locked years from `input:past_prices`, by version, year and charge. A file with no Version column holds the prices
 * actually charged, keyed under EVERY_VERSION (CALC-PAST-001). A row with neither price nor revenue locks nothing;
 * undated rows and unknown charges are errors.
 */
export function lockedYears(table: Table | undefined, charges: ReadonlySet<string>): Map<string, Locked> {
  const out = new Map<string, Locked>();
  if (!table) return out;
  const versioned = table.columns.some((c) => c.name === "Version");
  const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : new Decimal(String(v)));
  for (const r of table.rows) {
    const charge = String(r.Charge ?? "");
    const price = num(r.Price);
    const revenue = num(r.Revenue);
    if (price === null && revenue === null) continue; // nothing to lock: a child version can blank a parent's row to unlock the year
    const who = versioned ? ` (${String(r.Version)})` : "";
    if (!charges.has(charge)) throw new Error(`past_prices: "${charge}"${who} is not a charge in charges`);
    if (r.FY === null || r.FY === undefined || r.FY === ALL_YEARS) throw new Error(`past_prices: the row for "${charge}"${who} has no date; a locked year needs one`);
    out.set(JSON.stringify([versioned ? String(r.Version) : EVERY_VERSION, String(r.FY), charge]), { price, revenue });
  }
  return out;
}

/** A version's lock for a year and charge: its own past price, else the price actually charged (CALC-PAST-001). */
export function lockFor(locked: ReadonlyMap<string, Locked>, version: string, fy: string, charge: string): Locked | undefined {
  return locked.get(JSON.stringify([version, fy, charge])) ?? locked.get(JSON.stringify([EVERY_VERSION, fy, charge]));
}

/** The prices node; with `pastPrices` it also reads `input:past_prices` and holds its years locked. */
export function makePricesNode(pastPrices: boolean, outturns = false): CalcNode {
  return {
  id: MODEL_PRICES,
  version: 17,
  reads: {
    datasets: ["charges", ...(outturns ? ["versions"] : [])],
    settings: ["priceEscalation", "firstFY", "lastFY", ...TIMING_SETTINGS],
    optionalSettings: [...TIMING_EARLIER, "assetGrowthBasis", "assetGrowthBasisEarlier"],
    nodes: [BUILDING_BLOCKS, CHARGE_VOLUMES, PERIODS, inputNodeId("parameters"), ...(pastPrices ? [inputNodeId(PAST_PRICES)] : [])],
  },
  run({ datasets, settings, nodes }) {
    const escalation = stringSetting(settings, "priceEscalation");
    if (escalation !== "CPI" && escalation !== "Flat") throw new Error(`priceEscalation must be "CPI" or "Flat", got "${escalation}"`);
    const params = parameterLookup(nodes[inputNodeId("parameters")]!);
    const requirement = new Map<string, Decimal>();
    const blocks = new Map<string, Table["rows"][number]>();
    for (const r of nodes[BUILDING_BLOCKS]!.rows) {
      const key = JSON.stringify([r.Version, r.FY, r["End point"]]);
      requirement.set(key, new Decimal(String(r["Revenue requirement"])));
      blocks.set(key, r);
    }
    const block = (version: string, fy: string, end: string, col: string) => {
      const v = blocks.get(JSON.stringify([version, fy, end]))?.[col];
      return v === null || v === undefined ? ZERO : new Decimal(String(v));
    };
    const volume = new Map<string, Decimal>();
    for (const r of nodes[CHARGE_VOLUMES]!.rows) volume.set(JSON.stringify([r.Version, r.FY, r.Charge]), new Decimal(String(r.Volume)));
    const years = (v: unknown) => (v === null || v === undefined ? ZERO : new Decimal(String(v)));
    type Year = { fy: string; discountYears: Decimal; expenditureYears: Decimal; openingYears: Decimal; closingYears: Decimal };
    /** A version's own pricing periods (CALC-PER-006), each with its years and their timing. */
    const globalPeriodsOf = (version: string) => {
      const out = new Map<string, Year[]>();
      for (const p of periodRows(nodes[PERIODS]!, version)) {
        if (p.Period === null || p.Period === undefined) continue;
        const name = String(p.Period);
        out.set(name, [...(out.get(name) ?? []), {
          fy: String(p.FY),
          discountYears: years(p["Discount years"]),
          expenditureYears: years(p["Expenditure years"]),
          openingYears: years(p["Opening years"]),
          closingYears: years(p["Closing years"]),
        }]);
      }
      return out;
    };
    const firstFY = intSetting(settings, "firstFY");
    const lastFY = intSetting(settings, "lastFY");
    const clock = periodClock(settings);
    const growthBasis = assetGrowthBasis(settings, firstFY, lastFY);
    const rows: Table["rows"] = [];
    const groups = pricingGroups(datasets.charges!);
    const locked = lockedYears(nodes[inputNodeId(PAST_PRICES)], new Set(datasets.charges!.rows.map((c) => String(c.Charge))));

    /** Rows per charge, emitted in charge order. */
    const byCharge = new Map<string, Table["rows"]>();
    // Outturns (CALC-OUT-001) charge the set prices of the pricing they are compared with in its first pricing period,
    // so they are priced after it.
    const outturnOf = new Map<string, string>();
    // Pricings charged at the compared pricing's prices up to a year (CALC-PRICING-010, an annual reset): the
    // version's Charged to year, and the pricing whose prices it charged.
    const chargedTo = new Map<string, { base: string; to: string }>();
    if (outturns) {
      for (const r of datasets.versions!.rows) {
        const to = chargedToLabel(r["Charged to"]);
        if (to !== null && params.versions.includes(String(r.Version))) {
          const base = r["Compare with"];
          if (base === null || base === undefined || String(base).trim() === "") throw new Error(`versions: "${String(r.Version)}" is charged to ${to} but has no Compare with (the pricing whose prices it charged)`);
          if (!params.versions.includes(String(base))) throw new Error(`versions: "${String(r.Version)}" is charged to ${to} at the prices of "${String(base)}", which is not priced`);
          chargedTo.set(String(r.Version), { base: String(base), to });
        }
        if (String(r.Status ?? "") !== "Outturn") continue;
        const base = r["Compare with"];
        if (base === null || base === undefined || String(base).trim() === "") throw new Error(`versions: the outturn "${String(r.Version)}" needs a Compare with (the pricing whose prices it charged)`);
        if (!params.versions.includes(String(base))) throw new Error(`versions: the outturn "${String(r.Version)}" is compared with "${String(base)}", which is not priced`);
        if (outturnOf.has(String(base))) throw new Error(`versions: the outturn "${String(r.Version)}" is compared with another outturn`);
        outturnOf.set(String(r.Version), String(base));
      }
      for (const [o, base] of outturnOf) if (outturnOf.has(base)) throw new Error(`versions: the outturn "${o}" is compared with another outturn, "${base}"`);
    }
    // Every version is priced after the pricing whose prices it charges (outturns and Charged to); others keep their order.
    const before = (v: string) => [outturnOf.get(v), chargedTo.get(v)?.base].filter((b): b is string => b !== undefined);
    const order: string[] = [];
    const placing = new Set<string>();
    const place = (v: string) => {
      if (order.includes(v)) return;
      if (placing.has(v)) throw new Error(`versions: "${v}" charges the prices of a pricing that charges its own prices (a loop of Compare with)`);
      placing.add(v);
      for (const b of before(v)) place(b);
      order.push(v);
    };
    for (const v of params.versions.filter((x) => !outturnOf.has(x))) place(v);
    for (const v of params.versions.filter((x) => outturnOf.has(x))) place(v);
    for (const version of order) {
      const setBy = outturnOf.get(version);
      if (setBy) {
        // The compared-with pricing's first period, locked at its prices unless past prices lock the year already.
        const own = rows.filter((r) => r.Version === setBy && r.Period !== null && r.Period !== undefined);
        const firstFy = own.map((r) => String(r.FY)).sort()[0];
        const first = own.find((r) => String(r.FY) === firstFy)?.Period;
        for (const r of own) {
          if (r.Period !== first || r.Price === null || r.Price === undefined) continue;
          const k = JSON.stringify([version, String(r.FY), String(r.Charge)]);
          if (!lockFor(locked, version, String(r.FY), String(r.Charge))) locked.set(k, { price: new Decimal(String(r.Price)), revenue: null });
        }
      }
      const reset = chargedTo.get(version);
      if (reset) {
        // Years up to Charged to keep the compared pricing's prices (as charged), unless the version's own past prices lock them.
        for (const r of rows) {
          if (r.Version !== reset.base || r.Price === null || r.Price === undefined || String(r.FY) > reset.to) continue;
          if (r.Period === null || r.Period === undefined) continue;
          const k = JSON.stringify([version, String(r.FY), String(r.Charge)]);
          if (!lockFor(locked, version, String(r.FY), String(r.Charge))) locked.set(k, { price: new Decimal(String(r.Price)), revenue: null });
        }
      }
      const globalPeriods = globalPeriodsOf(version);
      const globalJson = JSON.stringify([...globalPeriods]);
      const terms = new Map(datasets.charges!.rows.map((c) => [String(c.Charge), chargeTerms(c, firstFY, lastFY, clock, globalPeriods)]));
      for (const g of groups) {
        const [head, ...rest] = g.members.map((m) => terms.get(m.charge)!);
        const same = (t: ChargeTerms) => t.basis === head!.basis && t.firstCharge === head!.firstCharge && t.profile === head!.profile && t.holdOnZero === head!.holdOnZero && JSON.stringify(t.periods) === JSON.stringify(head!.periods);
        for (const t of rest) if (!same(t)) throw new Error(`charges: the weighted charges recovering ${g.end} ("${head!.charge}", "${t.charge}") need the same Basis, Periods, First charge year, Profile and Hold on zero`);
      }
      const target = overallTilt(params, version);
      for (const g of groups) {
        const { end, share } = g;
        const c = terms.get(g.members[0]!.charge)!;
        const blockAt = (fy: number, col: string) => block(version, fyLabel(fy), end, col);
        const indexOf = (charge: string) => priceIndex(c, blockAt, (fy) => (escalation === "CPI" ? params.need(version, fyLabel(fy), "CPI") : ZERO), (fy) => chargeTilt(params, version, fyLabel(fy), charge), (fy) => assetGrowthValue(growthBasis, blockAt, fy, lastFY, c.charge));
        const index = indexOf(g.members[0]!.charge);
        for (const m of g.members.slice(1)) {
          const own = indexOf(m.charge);
          for (const [fy, v] of index) if (!own.get(fy)!.equals(v)) throw new Error(`prices: the weighted charges recovering ${end} need the same tilt, but "${g.members[0]!.charge}" and "${m.charge}" differ in ${fy} (${version})`);
        }
        const groupName = g.members.length === 1 ? `"${g.members[0]!.charge}"` : `the weighted charges recovering ${end}`;
        // An overall tilt (CALC-TILT-001) prices plain fare-index charges on the global periods across the whole horizon.
        const overall = target !== null && c.profile === "Fare index" && c.firstCharge === null && JSON.stringify(c.periods) === globalJson ? target : null;
        const prepared = c.periods.map(([period, yrs]) => {
          // Each period is priced on the timing in force in its first year (CALC-SPLIT-002).
          const cashFlowForm = timingAt(settings, Number(yrs[0]!.fy.slice(2))).timing === "days";
          const wacc = params.need(version, yrs[0]!.fy, "WACC");
          const df = (t: Decimal) => ONE.dividedBy(keptPow(ONE.plus(wacc), t));
          const lines = yrs.map((y) => {
            const vols = g.members.map((m) => volume.get(JSON.stringify([version, y.fy, m.charge])) ?? ZERO);
            // Weighted units: each member's volume times its weight (an unweighted charge counts its volume as is).
            const units = g.members.map((m, i) => (m.weight ? vols[i]!.times(m.weight) : vols[i]!));
            // Locked members (CALC-PRC-012): known revenue, and a set price (else the price that revenue implies).
            const locks = g.members.map((m, i) => {
              const lock = lockFor(locked, version, y.fy, m.charge);
              if (!lock) return null;
              const known = lock.revenue ?? lock.price!.times(vols[i]!).dividedBy(1000);
              return { known, price: lock.price ?? (vols[i]!.isZero() ? ZERO : known.times(1000).dividedBy(vols[i]!)) };
            });
            return {
              locks,
              known: locks.reduce((s, l) => (l ? s.plus(l.known) : s), ZERO),
              openUnits: units.reduce((s, u, i) => (locks[i] ? s : s.plus(u)), ZERO),
              ...y,
              discount: df(y.discountYears),
              index: index.get(y.fy)!,
              req: (requirement.get(JSON.stringify([version, y.fy, end])) ?? ZERO).times(share),
              vols,
              units,
              unitTotal: units.reduce((s, u) => s.plus(u), ZERO),
              other: block(version, y.fy, end, "Other revenue").negated().times(share),
            };
          });
          /** Present value of the end point's requirement in cash-flow form (cashFlowTiming "days"). */
          const cashFlowPV = () => {
            let pv = ZERO;
            yrs.forEach((t, i) => {
              const b = (col: string) => block(version, t.fy, end, col);
              const opening = b("Opening asset value");
              const closing = b("Closing asset value");
              // Building blocks show revaluation negated (as a deduction).
              const additions = closing.minus(opening).plus(b("Revaluation")).plus(b("Depreciation"));
              const openingFlow = i === 0 ? opening : opening.minus(block(version, yrs[i - 1]!.fy, end, "Closing asset value"));
              pv = pv.plus(openingFlow.times(df(t.openingYears)));
              pv = pv.plus(additions.plus(b("Opex")).plus(b("Tax")).times(df(t.expenditureYears)));
              // Other revenue (shown negated) arrives with revenue and is netted off.
              pv = pv.plus(b("Other revenue").times(df(t.discountYears)));
              if (i === yrs.length - 1) pv = pv.minus(closing.times(df(t.closingYears)));
            });
            return pv.times(share);
          };
          const pvReq = cashFlowForm ? cashFlowPV() : lines.reduce((s, l) => s.plus(l.req.times(l.discount)), ZERO);
          // Known revenue of locked years is netted off (on the revenue dates); locked units carry no weight (CALC-PRC-013).
          const pvKnown = lines.reduce((s, l) => s.plus(l.known.times(l.discount)), ZERO);
          return { period, yrs, wacc, lines, toSolve: pvReq.minus(pvKnown), open: lines.some((l) => l.locks.some((x) => !x)) };
        });
        type Prepared = (typeof prepared)[number];
        /** The (weighted) unit price of each year, by period: one solve per period, or one over the horizon with an overall tilt. */
        const unitPrices: Decimal[][] = [];
        /** The index shown in each year (the price index, or with an overall tilt its own index). */
        const shownIndex: Decimal[][] = [];
        if (overall === null) {
          for (const p of prepared) {
            const pvUnits = p.lines.reduce((s, l) => s.plus(l.openUnits.times(l.index).times(l.discount)), ZERO);
            if (p.open && pvUnits.isZero() && !p.toSolve.isZero()) throw new Error(`prices: ${groupName} has costs to recover in ${p.period} (${version}) but no volume`);
            // The price of one (weighted) unit; a member's price is that times its weight.
            const first = pvUnits.isZero() ? ZERO : p.toSolve.times(1000).dividedBy(pvUnits);
            unitPrices.push(p.lines.map((l) => first.times(l.index)));
            shownIndex.push(p.lines.map((l) => l.index));
          }
        } else {
          // Periods back to back, each discounted to the horizon's start by the earlier periods' WACC over their length.
          prepared.forEach((p, i) => {
            const prev = prepared[i - 1];
            if (prev && Number(p.yrs[0]!.fy.slice(2)) !== Number(prev.yrs.at(-1)!.fy.slice(2)) + 1) throw new Error(`prices: ${version} tilts prices overall, which needs the pricing periods back to back, but ${prev.period} and ${p.period} are not`);
          });
          let toStart = ONE;
          let tiltIndex = ONE;
          let solve = ZERO;
          let weight = ZERO;
          const idx: Decimal[][] = prepared.map((p) => {
            const out = p.lines.map((l, k) => {
              if (k > 0 || p !== prepared[0]) {
                const cpi = overall === "Real price" ? params.need(version, l.fy, "CPI") : ZERO;
                tiltIndex = tiltIndex.times(ONE.plus(cpi)).times(ONE.plus(chargeTilt(params, version, l.fy, g.members[0]!.charge)));
              }
              return tiltIndex;
            });
            solve = solve.plus(p.toSolve.times(toStart));
            // Revenue: a year with open units earns the level x index in $000; a price target: the level x index per unit.
            weight = weight.plus(p.lines.reduce((s, l, k) => s.plus((overall === "Revenue" ? (l.openUnits.isZero() ? ZERO : ONE) : l.openUnits.dividedBy(1000)).times(out[k]!).times(l.discount)), ZERO).times(toStart));
            toStart = toStart.dividedBy(keptPow(ONE.plus(p.wacc), p.lines.at(-1)!.closingYears));
            return out;
          });
          const anyOpen = prepared.some((p) => p.open);
          if (anyOpen && weight.isZero() && !solve.isZero()) throw new Error(`prices: ${groupName} has costs to recover over the horizon (${version}) but no volume`);
          const level = weight.isZero() ? ZERO : solve.dividedBy(weight);
          let firstPrice: Decimal | null = null;
          prepared.forEach((p, i) => {
            const prices = p.lines.map((l, k) => {
              if (overall !== "Revenue") return level.times(idx[i]![k]!);
              return l.openUnits.isZero() ? ZERO : level.times(idx[i]![k]!).times(1000).dividedBy(l.openUnits);
            });
            unitPrices.push(prices);
            shownIndex.push(prices.map((pr, k) => {
              if (overall !== "Revenue") return idx[i]![k]!;
              if (firstPrice === null && !pr.isZero()) firstPrice = pr;
              return firstPrice === null ? ZERO : pr.dividedBy(firstPrice);
            }));
          });
        }
        // The tilt balance (CALC-TILT-003): requirement not yet recovered, carried at WACC to each year end.
        let carried = ZERO;
        prepared.forEach((p: Prepared, i) => {
          const { period, lines, wacc } = p;
          const grow = (t: Decimal) => keptPow(ONE.plus(wacc), t);
          const balances: Decimal[] = [];
          let gaps = ZERO;
          if (overall === null) carried = ZERO;
          lines.forEach((l, k) => {
            const revenue = l.known.plus(unitPrices[i]![k]!.times(l.openUnits).dividedBy(1000));
            gaps = gaps.plus(l.req.minus(revenue).dividedBy(grow(l.discountYears)));
            balances.push(carried.plus(gaps).times(grow(l.closingYears)));
          });
          carried = balances.at(-1)!;
          g.members.forEach((m, mi) => {
            const out = byCharge.get(m.charge) ?? [];
            lines.forEach((l, k) => {
              const unitPrice = unitPrices[i]![k]!;
              const lock = l.locks[mi];
              const price = lock ? lock.price : m.weight ? unitPrice.times(m.weight) : unitPrice;
              // A weighted member is shown with its part of the group's requirement: its share of the year's weighted units.
              const part = (v: Decimal) => (g.members.length === 1 ? v : l.unitTotal.isZero() ? v.dividedBy(g.members.length) : v.times(l.units[mi]!).dividedBy(l.unitTotal));
              out.push({
                Version: version,
                Period: period,
                FY: l.fy,
                Charge: m.charge,
                Recovers: end,
                Basis: c.basis,
                Price: price.toString(),
                Revenue: (lock ? lock.known : price.times(l.vols[mi]!).dividedBy(1000)).toString(),
                "Revenue requirement": part(l.req).toString(),
                "Other revenue": part(l.other).toString(),
                Volume: l.vols[mi]!.toString(),
                "Price index": shownIndex[i]![k]!.toString(),
                Tilt: chargeTilt(params, version, l.fy, m.charge).toString(),
                "Tilted to": overall ?? "Period",
                "Tilt balance": part(balances[k]!).toString(),
                "Discount factor": l.discount.toString(),
                "Revenue years": l.discountYears.toString(),
                "Expenditure years": l.expenditureYears.toString(),
                "Opening years": l.openingYears.toString(),
                "Closing years": l.closingYears.toString(),
                Locked: lock ? "Yes" : "No",
              });
            });
            byCharge.set(m.charge, out);
          });
        });
      }
      for (const charge of [...byCharge.keys()].sort()) for (const row of byCharge.get(charge)!) rows.push(row);
      byCharge.clear();
    }
    return {
      name: MODEL_PRICES,
      columns: [
        { name: "Version", role: "dimension", type: "string" },
        { name: "Period", role: "attribute", type: "string" },
        { name: "FY", role: "dimension", type: "string" },
        { name: "Charge", role: "dimension", type: "string" },
        { name: "Recovers", role: "attribute", type: "string" },
        { name: "Basis", role: "attribute", type: "string" },
        { name: "Price", role: "fact", type: "decimal", unit: "$ per unit of basis", aggregation: { kind: "ratio", numerator: "Revenue", denominator: "Volume", scale: 1000 } },
        { name: "Revenue", role: "fact", type: "decimal", unit: "$000", aggregation: { kind: "sum" } },
        { name: "Revenue requirement", role: "fact", type: "decimal", unit: "$000" },
        { name: "Other revenue", role: "fact", type: "decimal", unit: "$000" },
        { name: "Volume", role: "fact", type: "decimal", unit: "by basis" },
        { name: "Price index", role: "fact", type: "decimal", unit: "index", aggregation: { kind: "none" } },
        { name: "Tilt", role: "fact", type: "decimal", unit: "rate" },
        { name: "Tilted to", role: "attribute", type: "string" },
        { name: "Tilt balance", role: "fact", type: "decimal", unit: "$000", aggregation: { kind: "sum" } },
        { name: "Discount factor", role: "fact", type: "decimal", unit: "factor", aggregation: { kind: "none" } },
        ...["Revenue years", "Expenditure years", "Opening years", "Closing years"].map((name) => ({ name, role: "fact" as const, type: "decimal" as const, unit: "years", aggregation: { kind: "none" as const } })),
        { name: "Locked", role: "attribute", type: "string" },
      ],
      rows,
    };
  },
  };
}

/** The prices node without locked years (no `past_prices` dataset loaded). */
export const pricesNode: CalcNode = makePricesNode(false);
