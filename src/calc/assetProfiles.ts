/**
 * Asset charge profiles (spec CALC-AST-009 to 012). How an asset's cost is
 * recovered over its remaining life, chosen per version with parameters:
 *
 *   Straight  straight-line depreciation (the default)
 *   Tilted    depreciation grows by g a year: dep = V x t / S, S = ((1+g)^m - 1) / g
 *   Level     level annuity: the capital charge is the same every year
 *   Indexed   indexed annuity: the charge grows by g, or by CPI, units or CPI x units year by year
 *
 * `Asset tilt: Revenue | Price | Real price` names the same profiles by what they keep steady per asset
 * (Level, Indexed by units, Indexed by CPI x units), for existing assets too by default (CALC-TILT-004).
 *
 * For the annuities, with V the value to recover, m the remaining life, r the WACC,
 * the remaining life split into periods of p_k years (this year's p_0, then whole
 * years, then any part year) with mid-points T_k years from now and growth G_k:
 *
 *   F       = sum p_k G_k (1+r)^-T_k          (PV at r of 1 a year, mid-period)
 *   C       = V / F                           (charge a year, this year's prices)
 *   closing = V (1+r)^p_0 - C p_0 (1+r)^(p_0/2)
 *
 * and depreciation is opening + additions + revaluation - closing.
 * All arithmetic is Decimal. Exponents that are multiples of 0.25 years use square roots; any other (a
 * remaining life such as 11.17 years from a converted register) uses Decimal's own power (CALC-AST-022).
 */
import { Decimal } from "./decimal.js";
import { fastPow } from "./fastPow.js";
import { keepAnswers } from "./keptPow.js";
import type { Parameters } from "./parameters.js";
import type { Table } from "../contracts/table.js";

export const PROFILES = ["Straight", "Tilted", "Level", "Indexed"] as const;
export type Profile = (typeof PROFILES)[number];

export interface ProfileOptions {
  profile: Profile;
  /** Tilted: growth of depreciation. Indexed (fixed): growth of the charge. */
  growth: Decimal;
  /** Indexed only: grow the charge by each year's CPI instead of `growth`. */
  indexCpi: boolean;
  /** Indexed only: grow the charge by the growth in the volume that pays for the line's pool (CALC-AST-014). */
  indexUnits: boolean;
  /** With indexUnits: grow by CPI too (a steady real price), or by the volume alone (a steady price, CALC-TILT-004). */
  unitsCpi: boolean;
  /** Apply to existing assets too, over their remaining life (otherwise new capex only). */
  existing: boolean;
  /** Annuities: work the charge out again every year from the value left (true), or fix it in its first year. */
  recut: boolean;
  /** First financial year the profile applies; straight line before it. Null = from the first model year. */
  from: number | null;
}

const ZERO = new Decimal(0);
const ONE = new Decimal(1);

/** The profile options of a version, from its undated parameters (CALC-AST-009). */
export function profileOptions(params: Parameters, version: string, allYears: string): ProfileOptions {
  const get = (name: string) => params.get(version, allYears, name);
  const flag = (name: string, dflt: boolean) => {
    const v = get(name);
    if (v === undefined) return dflt;
    if (v.equals(1)) return true;
    if (v.isZero()) return false;
    throw new Error(`parameters: ${name} for ${version} must be 1 or 0, got ${v.toString()}`);
  };
  const chosen = PROFILES.filter((p) => flag(`Asset profile: ${p}`, false));
  if (chosen.length > 1) throw new Error(`parameters: ${version} chooses more than one asset profile (${chosen.join(", ")}); set all but one to 0`);
  // Asset tilt (CALC-TILT-004): a profile named by what it keeps steady, for every asset unless existing assets are set to 0.
  const tilts = ASSET_TILTS.filter((t) => flag(`Asset tilt: ${t}`, false));
  if (tilts.length > 1) throw new Error(`parameters: ${version} sets more than one asset tilt (${tilts.join(", ")}); set all but one to 0`);
  if (tilts.length && chosen.length) throw new Error(`parameters: ${version} sets both Asset tilt: ${tilts[0]} and Asset profile: ${chosen[0]}; use one`);
  const indexCpi = flag("Asset profile index: CPI", false);
  const indexUnitsCpi = flag("Asset profile index: CPI x units", false);
  const indexUnitsOnly = flag("Asset profile index: units", false);
  const indexes = [indexCpi && "CPI", indexUnitsCpi && "CPI x units", indexUnitsOnly && "units"].filter(Boolean);
  if (indexes.length > 1) throw new Error(`parameters: ${version} sets more than one of Asset profile index: ${indexes.join(", ")}; set one to 0`);
  const from = get("Asset profile from");
  if (from !== undefined && !from.isInteger()) throw new Error(`parameters: Asset profile from for ${version} must be a financial year such as 2029, got ${from.toString()}`);
  const tilt = tilts[0];
  return {
    profile: tilt === "Revenue" ? "Level" : tilt ? "Indexed" : chosen[0] ?? "Straight",
    growth: get("Asset profile growth") ?? ZERO,
    indexCpi: tilt ? false : indexCpi,
    indexUnits: tilt ? tilt !== "Revenue" : indexUnitsCpi || indexUnitsOnly,
    unitsCpi: tilt ? tilt === "Real price" : indexUnitsCpi,
    existing: flag("Asset profile existing assets", tilt !== undefined),
    recut: flag("Asset profile recut", true),
    from: from === undefined ? null : from.toNumber(),
  };
}

/** What an asset tilt keeps steady for each asset (CALC-TILT-004). */
export const ASSET_TILTS = ["Revenue", "Price", "Real price"] as const;

/**
 * x^e: for e a multiple of 0.25 by multiplication and square roots, otherwise by Decimal's power (CALC-AST-022).
 * The same few rates and lives come up for every asset, and roots are slow, so answers are kept (ENG-029).
 */
export const powQuarter = keepAnswers(power);

function power(x: Decimal, e: Decimal): Decimal {
  if (e.isNeg()) return ONE.dividedBy(powQuarter(x, e.negated()));
  const whole = e.floor();
  const rest = e.minus(whole);
  let out = x.pow(whole);
  if (rest.isZero()) return out;
  const half = x.sqrt();
  const quarter = half.sqrt();
  if (rest.equals("0.5")) out = out.times(half);
  else if (rest.equals("0.25")) out = out.times(quarter);
  else if (rest.equals("0.75")) out = out.times(half).times(quarter);
  else return fastPow(x, e);
  return out;
}

/** Straight-line depreciation of `value` for `years` of a `remaining` life (the last year takes the rest). */
export function straightLine(value: Decimal, years: Decimal, remaining: Decimal): Decimal {
  if (!remaining.gt(ZERO)) return ZERO;
  if (years.gte(remaining)) return value;
  return years.equals(ONE) ? value.dividedBy(remaining) : value.times(years).dividedBy(remaining);
}

/** Tilted depreciation: value x years / S(m), S = ((1+g)^m - 1) / g; straight line when g = 0. */
export function tilted(value: Decimal, years: Decimal, remaining: Decimal, g: Decimal): Decimal {
  if (g.isZero() || !remaining.gt(ZERO) || years.gte(remaining)) return straightLine(value, years, remaining);
  const s = powQuarter(ONE.plus(g), remaining).minus(ONE).dividedBy(g);
  return value.times(years).dividedBy(s);
}

/**
 * The annuity factor F: the present value at r of 1 a year over the remaining life, paid mid-period,
 * growing by growthAfter(k) from period k-1 to period k (k = 1, 2, ...).
 */
export function annuityFactor(remaining: Decimal, firstYears: Decimal, r: Decimal, growthAfter: (k: number) => Decimal): Decimal {
  const onePlusR = ONE.plus(r);
  const periods: Decimal[] = [firstYears.lt(remaining) ? firstYears : remaining];
  let left = remaining.minus(periods[0]!);
  while (left.gt(ZERO)) {
    const p = left.gte(ONE) ? ONE : left;
    periods.push(p);
    left = left.minus(p);
  }
  let f = ZERO;
  let start = ZERO;
  let index = ONE;
  for (let k = 0; k < periods.length; k++) {
    if (k > 0) index = index.times(ONE.plus(growthAfter(k)));
    const p = periods[k]!;
    f = f.plus(p.times(index).dividedBy(powQuarter(onePlusR, start.plus(p.dividedBy(2)))));
    start = start.plus(p);
  }
  return f;
}

/** Closing value after a year of `years` that pays `charge` a year at mid-period: V (1+r)^p - C p (1+r)^(p/2). */
export function annuityClosing(value: Decimal, charge: Decimal, years: Decimal, r: Decimal): Decimal {
  const onePlusR = ONE.plus(r);
  return value.times(powQuarter(onePlusR, years)).minus(charge.times(years).times(powQuarter(onePlusR, years.dividedBy(2))));
}

/**
 * Growth of the volume that pays for a pool's assets (spec CALC-AST-013): a function of pool and financial year.
 * Each end point is paid for by the charge recovering it with the most volume in the last model year (its
 * basis gives the units); the end point's growth is that volume's growth on the year before. The pool's growth is
 * the sum of its end points' growth weighted by the share of the pool reaching each. A year with no volume
 * (this or the year before), an end point with no charge, a pool with no route and the first model year have growth 0.
 */
export function poolGrowth(allocation: Table, chargeVolumes: Table, version: string, first: number, last: number): (pool: string | null, fy: number) => Decimal {
  const mine = (v: unknown) => v === null || v === undefined || v === version;
  const volume = new Map<string, Map<string, Map<number, Decimal>>>(); // end point -> charge/basis -> fy -> volume
  for (const r of chargeVolumes.rows) {
    if (!mine(r.Version) || r.Recovers === null || r.Recovers === undefined) continue;
    const fy = Number(String(r.FY).replace(/^FY/, ""));
    const byCharge = volume.get(String(r.Recovers)) ?? new Map();
    const key = `${String(r.Charge)}\u0000${String(r.Basis)}`;
    const years = byCharge.get(key) ?? new Map();
    years.set(fy, (years.get(fy) ?? ZERO).plus(new Decimal(String(r.Volume ?? "0"))));
    byCharge.set(key, years);
    volume.set(String(r.Recovers), byCharge);
  }
  const growthOf = new Map<string, Map<number, Decimal>>();
  for (const [endPoint, byCharge] of volume) {
    let best: Map<number, Decimal> | null = null;
    let bestKey = "";
    for (const [key, years] of byCharge) {
      const better = best === null || (years.get(last) ?? ZERO).gt(best.get(last) ?? ZERO) || ((years.get(last) ?? ZERO).equals(best.get(last) ?? ZERO) && key < bestKey);
      if (better) {
        best = years;
        bestKey = key;
      }
    }
    const g = new Map<number, Decimal>();
    for (let fy = first + 1; fy <= last; fy++) {
      const now = best!.get(fy) ?? ZERO;
      const before = best!.get(fy - 1) ?? ZERO;
      if (now.gt(ZERO) && before.gt(ZERO)) g.set(fy, now.dividedBy(before).minus(ONE));
    }
    growthOf.set(endPoint, g);
  }
  const shares = new Map<string, { endPoint: string; share: Decimal }[]>();
  for (const r of allocation.rows) {
    if (!mine(r.Version)) continue;
    const key = JSON.stringify([r.Pool, r.FY]);
    shares.set(key, [...(shares.get(key) ?? []), { endPoint: String(r["End point"]), share: new Decimal(String(r.Share)) }]);
  }
  return (pool, fy) => {
    if (pool === null) return ZERO;
    const year = Math.min(fy, last);
    let total = ZERO;
    for (const e of shares.get(JSON.stringify([pool, `FY${year}`])) ?? []) {
      const g = growthOf.get(e.endPoint)?.get(year);
      if (g !== undefined) total = total.plus(e.share.times(g));
    }
    return total;
  };
}
