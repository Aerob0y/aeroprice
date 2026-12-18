/**
 * WACC calculator (spec CALC-WACC): the risk-free rate from daily New Zealand government bond yields, and the
 * Commerce Commission's cost of capital build-up for airports (Airport Services Input Methodologies, clauses 5.1 to
 * 5.6). Pure: dates are ISO strings counted with `dayNumber`, every number a Decimal.
 *
 * Risk-free rate (CALC-WACC-001 to 003), as clause 5.3 does it:
 *   target_d   = d + term years                     (the maturity a bond needs to have the term left on day d)
 *   y_d        = linear interpolation, in days, between the two bonds maturing either side of target_d
 *                (a bond maturing on target_d is used as it is)
 *   annual_d   = (1 + y_d / 2)^2 - 1                 (bond yields are semi-annual)
 *   rf         = average of annual_d over the business days in the window, rounded to 4 places (0.01%)
 * The window is the `months` whole calendar months before the WACC date (3 for ComCom), so a WACC for a pricing
 * period starting 1 July 2027 averages April to June 2027. Pricing before then, the latest `months` months of data
 * stand in for it, marked provisional.
 *
 * Build-up (CALC-WACC-004), with L leverage, Tc corporate and Ti investor tax rates, p debt premium, d debt
 * issuance costs:
 *   Equity beta  = Asset beta / (1 - L), rounded to 2 places
 *   Cost of debt = rf + p + d
 *   Cost of equity = rf x (1 - Ti) + Equity beta x TAMRP
 *   Vanilla WACC  = Cost of debt x L + Cost of equity x (1 - L)
 *   Post-tax WACC = Cost of debt x (1 - Tc) x L + Cost of equity x (1 - L)
 *   At a percentile: mid-point + z x standard error (CALC-WACC-005)
 * Each WACC is rounded to 4 places (0.01%), as the Commission publishes them.
 */
import { Decimal } from "./decimal.js";
import type { BondYield, YieldDay } from "../contracts/rates.js";
import { dayNumber } from "./time.js";

export type { BondYield, YieldDay };

const ONE = new Decimal(1);
const TWO = new Decimal(2);

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The same day `years` later (29 February goes to 28 February). */
export function addYears(iso: string, years: number): string {
  const m = ISO.exec(iso);
  if (!m) throw new Error(`Not an ISO date (YYYY-MM-DD): ${iso}`);
  const y = Number(m[1]) + years;
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const day = m[2] === "02" && m[3] === "29" && !leap ? "28" : m[3]!;
  return `${y}-${m[2]}-${day}`;
}

/** The first day of the month `months` before the month of `iso`. */
export function monthsBefore(iso: string, months: number): string {
  const m = ISO.exec(iso);
  if (!m) throw new Error(`Not an ISO date (YYYY-MM-DD): ${iso}`);
  const index = Number(m[1]) * 12 + (Number(m[2]) - 1) - months;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}-01`;
}

/** (1 + y / 2)^2 - 1: a semi-annual yield as an annual one (CALC-WACC-002). Rates as decimals (0.0423). */
export function annualise(semiAnnual: Decimal): Decimal {
  return ONE.plus(semiAnnual.dividedBy(TWO)).pow(2).minus(ONE);
}

/**
 * The yield (percent) for exactly `term` years left on `date`, by linear interpolation in days between the bonds
 * maturing either side (CALC-WACC-001); null when no bond matures on one side.
 */
export function interpolatedYield(date: string, termYears: number, bonds: readonly BondYield[]): Decimal | null {
  const target = dayNumber(addYears(date, termYears));
  let below: { day: number; y: Decimal } | null = null;
  let above: { day: number; y: Decimal } | null = null;
  for (const b of bonds) {
    if (b.yield === "" || b.yield === null || b.yield === undefined) continue;
    const day = dayNumber(b.maturity);
    const y = new Decimal(b.yield);
    if (day <= target && (!below || day > below.day)) below = { day, y };
    if (day >= target && (!above || day < above.day)) above = { day, y };
  }
  if (!below || !above) return null;
  if (below.day === above.day) return below.y;
  return below.y.plus(above.y.minus(below.y).times(target - below.day).dividedBy(above.day - below.day));
}

export interface RiskFreeOptions {
  /** The WACC date: the first day of the pricing period (or of a quarter). */
  waccDate: string;
  /** Whole calendar months averaged before the WACC date (ComCom: 3). */
  months: number;
  /** Years of term (ComCom: 5, the length of a pricing period). */
  termYears: number;
}

export interface RiskFreeResult {
  /** The risk-free rate, annual, as a decimal rounded to 4 places (0.0414 = 4.14%). */
  rate: Decimal;
  /** Unrounded average. */
  exact: Decimal;
  /** First and last day of the window used. */
  from: string;
  to: string;
  /** Business days in the window with a yield, and the first and last of them. */
  days: number;
  firstDay: string | null;
  lastDay: string | null;
  /** Each day's interpolated (semi-annual, percent) and annualised (decimal) yield. */
  daily: { date: string; interpolated: Decimal; annual: Decimal }[];
  /** The window ends after the last day of data, so the months up to the last day were used: an estimate. */
  provisional: boolean;
}

/**
 * The risk-free rate for a WACC date (CALC-WACC-001 to 003). When the window runs past the last day of data (pricing
 * ahead of the period), the same number of months up to the last day of data is used instead, and the rate is
 * provisional.
 */
export function riskFreeRate(days: readonly YieldDay[], o: RiskFreeOptions): RiskFreeResult {
  if (!Number.isInteger(o.months) || o.months < 1 || o.months > 24) throw new Error(`The averaging window must be 1 to 24 whole months, got ${o.months}`);
  if (!Number.isInteger(o.termYears) || o.termYears < 1 || o.termYears > 30) throw new Error(`The term must be 1 to 30 whole years, got ${o.termYears}`);
  const latest = days.reduce((m, d) => (d.date > m ? d.date : m), "");
  if (!latest) throw new Error("There are no bond yields");
  const asked = isoBefore(o.waccDate);
  const provisional = latest < asked;
  // Provisional: the months up to and including the last day of data.
  const from = provisional ? isoAfter(sameDayMonthsBefore(latest, o.months)) : monthsBefore(o.waccDate, o.months);
  const to = provisional ? latest : asked;
  const daily: RiskFreeResult["daily"] = [];
  for (const d of [...days].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))) {
    if (d.date < from || d.date > to) continue;
    const y = interpolatedYield(d.date, o.termYears, d.bonds);
    if (!y) continue;
    daily.push({ date: d.date, interpolated: y, annual: annualise(y.dividedBy(100)) });
  }
  if (!daily.length) throw new Error(`No bond yields from ${from} to ${to} that span a ${o.termYears}-year term`);
  const exact = daily.reduce((s, x) => s.plus(x.annual), new Decimal(0)).dividedBy(daily.length);
  return {
    rate: exact.toDecimalPlaces(4, Decimal.ROUND_HALF_UP),
    exact,
    from,
    to,
    days: daily.length,
    firstDay: daily[0]!.date,
    lastDay: daily[daily.length - 1]!.date,
    daily,
    provisional,
  };
}

/** The same day `months` months earlier (the last day of a shorter month). */
export function sameDayMonthsBefore(iso: string, months: number): string {
  const m = ISO.exec(iso);
  if (!m) throw new Error(`Not an ISO date (YYYY-MM-DD): ${iso}`);
  const index = Number(m[1]) * 12 + (Number(m[2]) - 1) - months;
  const [y, mo] = [Math.floor(index / 12), (index % 12) + 1];
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const last = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1]!;
  return `${y}-${String(mo).padStart(2, "0")}-${String(Math.min(Number(m[3]), last)).padStart(2, "0")}`;
}

/** The ISO date of the day after `iso`. */
export function isoAfter(iso: string): string {
  const m = ISO.exec(iso);
  if (!m) throw new Error(`Not an ISO date (YYYY-MM-DD): ${iso}`);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const last = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1]!;
  if (d < last) return `${y}-${String(mo).padStart(2, "0")}-${String(d + 1).padStart(2, "0")}`;
  return mo === 12 ? `${y + 1}-01-01` : `${y}-${String(mo + 1).padStart(2, "0")}-01`;
}

/** The ISO date of the day before `iso`. */
export function isoBefore(iso: string): string {
  const m = ISO.exec(iso);
  if (!m) throw new Error(`Not an ISO date (YYYY-MM-DD): ${iso}`);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (d > 1) return `${y}-${String(mo).padStart(2, "0")}-${String(d - 1).padStart(2, "0")}`;
  const py = mo === 1 ? y - 1 : y;
  const pm = mo === 1 ? 12 : mo - 1;
  const leap = (py % 4 === 0 && py % 100 !== 0) || py % 400 === 0;
  const last = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][pm - 1]!;
  return `${py}-${String(pm).padStart(2, "0")}-${last}`;
}

/** The inputs of the build-up, every rate a decimal (0.0416), as strings so they cross module lines exactly. */
export interface WaccInputs {
  riskFree: string;
  debtPremium: string;
  debtIssuance: string;
  leverage: string;
  assetBeta: string;
  tamrp: string;
  corporateTax: string;
  investorTax: string;
  standardError: string;
  /** 50 for the mid-point; 25, 67 or 75 for those percentiles. */
  percentile: number;
}

/** The z of the standard normal at the percentiles offered (CALC-WACC-005). Fixed, so no engine maths is needed. */
export const PERCENTILE_Z: Readonly<Record<number, string>> = { 25: "-0.674", 50: "0", 67: "0.440", 75: "0.674" };

/**
 * The Commission's airport parameters (2023 IMs, applied in [2026] NZCC 30 as at 1 July 2026). The debt premium is
 * that determination's; the risk-free rate comes from the bond yields. The draft 2026 amendment proposes asset beta
 * 0.62, leverage 29% and standard error 0.0202 (final decision expected Q1 2027).
 */
export const COMCOM_AIRPORTS: Omit<WaccInputs, "riskFree"> = {
  debtPremium: "0.0086",
  debtIssuance: "0.002",
  leverage: "0.23",
  assetBeta: "0.67",
  tamrp: "0.07",
  corporateTax: "0.28",
  investorTax: "0.28",
  standardError: "0.0169",
  percentile: 50,
};

export interface WaccResult {
  equityBeta: Decimal;
  costOfDebt: Decimal;
  costOfEquity: Decimal;
  vanilla: Decimal;
  postTax: Decimal;
  /** The post-tax and vanilla WACC at the chosen percentile (the mid-point at 50). */
  postTaxAt: Decimal;
  vanillaAt: Decimal;
}

const rate = (s: string, name: string) => {
  try {
    return new Decimal(s);
  } catch {
    throw new Error(`${name} must be a number, got "${s}"`);
  }
};

/** The cost of capital build-up (CALC-WACC-004, 005). */
export function waccBuildUp(i: WaccInputs): WaccResult {
  const rf = rate(i.riskFree, "Risk-free rate");
  const L = rate(i.leverage, "Leverage");
  if (L.lt(0) || L.gte(1)) throw new Error(`Leverage must be from 0 to below 1, got ${i.leverage}`);
  const z = PERCENTILE_Z[i.percentile];
  if (z === undefined) throw new Error(`Percentile must be one of ${Object.keys(PERCENTILE_Z).join(", ")}, got ${i.percentile}`);
  const equityBeta = rate(i.assetBeta, "Asset beta").dividedBy(ONE.minus(L)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const costOfDebt = rf.plus(rate(i.debtPremium, "Debt premium")).plus(rate(i.debtIssuance, "Debt issuance costs"));
  const costOfEquity = rf.times(ONE.minus(rate(i.investorTax, "Investor tax rate"))).plus(equityBeta.times(rate(i.tamrp, "TAMRP")));
  const vanilla = costOfDebt.times(L).plus(costOfEquity.times(ONE.minus(L)));
  const postTax = costOfDebt.times(ONE.minus(rate(i.corporateTax, "Corporate tax rate"))).times(L).plus(costOfEquity.times(ONE.minus(L)));
  const shift = new Decimal(z).times(rate(i.standardError, "Standard error"));
  const r4 = (d: Decimal) => d.toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  return {
    equityBeta,
    costOfDebt: r4(costOfDebt),
    costOfEquity: r4(costOfEquity),
    vanilla: r4(vanilla),
    postTax: r4(postTax),
    postTaxAt: r4(postTax.plus(shift)),
    vanillaAt: r4(vanilla.plus(shift)),
  };
}

/**
 * CALC-WACC-006: the risk-free rate at which the build-up (CALC-WACC-004, 005) gives `wacc`, with every other input as
 * given, before the 4-place rounding: the WACC is a straight line in the risk-free rate, so
 *   post-tax: rf = (W - shift - (p + d)(1 - Tc)L - Equity beta x TAMRP x (1 - L)) / ((1 - Tc)L + (1 - Ti)(1 - L))
 *   vanilla:  rf = (W - shift - (p + d)L - Equity beta x TAMRP x (1 - L)) / (L + (1 - Ti)(1 - L))
 * so a what-if can change one input of a WACC that was typed rather than built up (CALC-NAMED-002).
 */
export function impliedRiskFree(i: Omit<WaccInputs, "riskFree">, wacc: string, basis: "post-tax" | "vanilla"): Decimal {
  const L = rate(i.leverage, "Leverage");
  if (L.lt(0) || L.gte(1)) throw new Error(`Leverage must be from 0 to below 1, got ${i.leverage}`);
  const z = PERCENTILE_Z[i.percentile];
  if (z === undefined) throw new Error(`Percentile must be one of ${Object.keys(PERCENTILE_Z).join(", ")}, got ${i.percentile}`);
  const equityBeta = rate(i.assetBeta, "Asset beta").dividedBy(ONE.minus(L)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const debt = rate(i.debtPremium, "Debt premium").plus(rate(i.debtIssuance, "Debt issuance costs"));
  const keep = basis === "post-tax" ? ONE.minus(rate(i.corporateTax, "Corporate tax rate")) : ONE;
  const shift = new Decimal(z).times(rate(i.standardError, "Standard error"));
  const fixed = debt.times(keep).times(L).plus(equityBeta.times(rate(i.tamrp, "TAMRP")).times(ONE.minus(L)));
  const slope = keep.times(L).plus(ONE.minus(rate(i.investorTax, "Investor tax rate")).times(ONE.minus(L)));
  return rate(wacc, "WACC").minus(shift).minus(fixed).dividedBy(slope);
}

/**
 * CALC-NAMED-002: the change in the WACC when one build-up input is set to `value`, every other input as `base`: the
 * build-up with the new input less the build-up with the old, each rounded as published (post-tax or vanilla, at the
 * percentile). Changing leverage changes the equity beta too.
 */
export function waccChange(base: WaccInputs, input: keyof Omit<WaccInputs, "percentile">, value: string, basis: "post-tax" | "vanilla"): Decimal {
  const pick = (r: WaccResult) => (basis === "post-tax" ? r.postTaxAt : r.vanillaAt);
  return pick(waccBuildUp({ ...base, [input]: value })).minus(pick(waccBuildUp(base)));
}
