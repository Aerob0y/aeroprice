/**
 * Escalators (spec CALC-ESC). A named index a forecast grows by, year on year, such as CPI, passengers, international
 * passengers, movements, floorspace, or a flat 2%. Used to grow opex pools after their input years (CALC-OPX-001),
 * to extend traffic and other revenue past their last forecast year (CALC-EXT-001), and for the revaluation rate where
 * no rate is given (CALC-ESC-004).
 *
 * An escalator's name is one part, or several joined by " x " (each part's growth compounds, e.g. "Passengers x CPI"):
 *
 *   Flat (or Constant)   no growth: an index that stays at 1
 *   2%, 3.5%, -1%        that rate every year
 *   CPI                  the CPI parameter (held after its last dated rate, CALC-PAR-002)
 *   Passengers           growth in the version's total of a traffic fact (any fact column: Movements, MCTOW, ...)
 *   Passengers: Domestic growth in that fact over the traffic rows with "Domestic" in any of their other columns
 *   <name>               a rate series from the optional `escalators` input file (Escalator, Date, Rate, and
 *                        optionally Version): a dated row for its year, else the undated row, else the last dated
 *                        rate before the year (held, as for CPI)
 *
 * The opex forecast's older method names still work: pax_cpi is "Passengers x CPI", cpi is "CPI" and flat is "Flat".
 */
import type { Table } from "../contracts/table.js";
import { Decimal } from "./decimal.js";
import type { Parameters } from "./parameters.js";
import { fyLabel } from "./time.js";

export const ESCALATORS_DATASET = "escalators";
/** The escalator for opex pools the `opex_forecast` file does not list (blank: "Passengers x CPI"). */
export const OPEX_ESCALATOR = "opexEscalator";
/** The escalator for the revaluation rate where no `Revaluation rate` parameter is given (blank: CPI). */
export const REVALUATION_ESCALATOR = "revaluationEscalator";
export const DEFAULT_OPEX_ESCALATOR = "Passengers x CPI";
/** The opex forecast's older method names (CALC-OPX-001) and the escalators they mean. */
export const METHOD_ALIASES: Readonly<Record<string, string>> = { pax_cpi: "Passengers x CPI", cpi: "CPI", flat: "Flat" };

const ONE = new Decimal(1);
/** Flat, also called Constant: no growth (CALC-ESC-001). */
const FLAT = /^(flat|constant)$/i;
const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const fyNum = (fy: unknown) => Number(String(fy).slice(2));

export interface Escalators {
  /** 1 + the escalator's growth in a version from the year before `fy` to `fy`. */
  factor(name: string, version: string, fy: number): Decimal;
  /** The escalator's growth rate in that year: the part's own rate for one part, else the compound factor - 1. */
  rate(name: string, version: string, fy: number): Decimal;
  /** Whether the escalator grows with traffic (an error names it when it is not a known escalator). */
  usesTraffic(name: string): boolean;
  /** The escalators the `escalators` file defines, in file order. */
  defined: string[];
  /** Each traffic fact, the built-in traffic escalators. */
  trafficFacts: string[];
}

/** The parts of an escalator's name: "Passengers x CPI" is ["Passengers", "CPI"]. */
export function escalatorParts(name: string): string[] {
  const n = METHOD_ALIASES[text(name)] ?? text(name);
  return n.split(/\s+x\s+/i).map((p) => p.trim());
}

/**
 * The escalators for a model: `params` for CPI, `table` the `input:escalators` result (or undefined), and `traffic`
 * the traffic result the traffic escalators read (undefined where they may not be used, e.g. to extend traffic itself).
 */
export function escalatorLookup(params: Parameters, table: Table | undefined, traffic: Table | undefined, trafficFacts: readonly string[] = []): Escalators {
  const facts = traffic ? traffic.columns.filter((c) => c.role === "fact").map((c) => c.name) : [...trafficFacts];
  const builtIn = (name: string) => FLAT.test(name) || /^cpi$/i.test(name) || /^-?\d+(\.\d+)?%$/.test(name) || facts.some((f) => f.toLowerCase() === name.toLowerCase().split(":")[0]!.trim());

  // The escalators file: rates by name, version (blank: every version) and year ("All years" when undated).
  const series = new Map<string, { version: string | null; fy: string; rate: Decimal }[]>();
  const defined: string[] = [];
  for (const r of table?.rows ?? []) {
    const name = text(r.Escalator);
    if (name === "") throw new Error("escalators: every row needs an Escalator name");
    if (builtIn(name) || /\s+x\s+/i.test(name)) throw new Error(`escalators: "${name}" is a built-in escalator name or has " x " in it; give it another name`);
    if (r.Rate === null || r.Rate === undefined || text(r.Rate) === "") throw new Error(`escalators: ${name} has a row with no Rate`);
    const key = name.toLowerCase();
    if (!series.has(key)) {
      series.set(key, []);
      defined.push(name);
    }
    series.get(key)!.push({ version: r.Version === undefined || r.Version === null ? null : String(r.Version), fy: text(r.FY) || "All years", rate: new Decimal(String(r.Rate)) });
  }
  const fileRate = (name: string, version: string, fy: number): Decimal => {
    const rows = series.get(name.toLowerCase())!.filter((r) => r.version === null || r.version === version);
    const dated = rows.find((r) => r.fy === fyLabel(fy));
    if (dated) return dated.rate;
    const undated = rows.find((r) => r.fy === "All years");
    if (undated) return undated.rate;
    let held: { y: number; rate: Decimal } | null = null;
    for (const r of rows) {
      const y = fyNum(r.fy);
      if (y < fy && (!held || y > held.y)) held = { y, rate: r.rate };
    }
    if (!held) throw new Error(`escalators: ${name} has no rate for ${version} in ${fyLabel(fy)} or before`);
    return held.rate;
  };

  // Traffic totals by fact, filter value, version and year, summed once each.
  const totals = new Map<string, Map<string, Decimal>>();
  const trafficTotal = (fact: string, filter: string | null, version: string, fy: number): Decimal | undefined => {
    const k = JSON.stringify([fact, filter]);
    let sums = totals.get(k);
    if (!sums) {
      sums = new Map();
      const others = traffic!.columns.filter((c) => c.role !== "fact" && c.name !== "Version" && c.name !== "FY").map((c) => c.name);
      for (const r of traffic!.rows) {
        if (filter !== null && !others.some((c) => text(r[c]).toLowerCase() === filter.toLowerCase())) continue;
        const v = r[fact];
        if (v === null || v === undefined) continue;
        const yk = JSON.stringify([r.Version ?? null, r.FY]);
        sums.set(yk, (sums.get(yk) ?? new Decimal(0)).plus(String(v)));
      }
      totals.set(k, sums);
    }
    return sums.get(JSON.stringify([version, fyLabel(fy)]));
  };

  /** One part's growth rate; a traffic part gives its factor (this year over last), marked. */
  const partRate = (part: string, version: string, fy: number, whole: string): Decimal | { factor: Decimal } => {
    if (FLAT.test(part)) return new Decimal(0);
    const pct = /^(-?\d+(?:\.\d+)?)%$/.exec(part);
    if (pct) return new Decimal(pct[1]!).dividedBy(100);
    if (/^cpi$/i.test(part)) return params.need(version, fyLabel(fy), "CPI");
    if (series.has(part.toLowerCase())) return fileRate(part, version, fy);
    const m = /^([^:]+?)(?:\s*:\s*(.+))?$/.exec(part)!;
    const fact = facts.find((f) => f.toLowerCase() === m[1]!.trim().toLowerCase());
    if (fact) {
      if (!traffic) throw new Error(`escalator "${whole}" grows with traffic, which cannot be used here`);
      const filter = m[2]?.trim() ?? null;
      const what = filter ? `${fact} (${filter})` : fact;
      const now = trafficTotal(fact, filter, version, fy);
      const before = trafficTotal(fact, filter, version, fy - 1);
      if (!now || !before || before.isZero()) throw new Error(`escalator "${whole}": ${version} has no ${what} in ${now ? fyLabel(fy - 1) : fyLabel(fy)}`);
      return { factor: now.dividedBy(before) };
    }
    throw new Error(`"${part}" is not an escalator: use Flat (or Constant), a rate such as 2%, CPI, a traffic measure (${facts.join(", ") || "none loaded"}), or a name from the escalators file`);
  };
  const isTraffic = (part: string) => facts.some((f) => f.toLowerCase() === part.split(":")[0]!.trim().toLowerCase()) && !series.has(part.toLowerCase());
  const check = (name: string) => {
    const parts = escalatorParts(name);
    for (const part of parts) {
      if (part === "") throw new Error(`"${name}" is not an escalator`);
      if (FLAT.test(part) || /^-?\d+(\.\d+)?%$/.test(part) || /^cpi$/i.test(part) || series.has(part.toLowerCase()) || isTraffic(part)) continue;
      throw new Error(`"${part}" is not an escalator: use Flat (or Constant), a rate such as 2%, CPI, a traffic measure (${facts.join(", ") || "none loaded"}), or a name from the escalators file`);
    }
    return parts;
  };

  return {
    factor(name, version, fy) {
      let f = ONE;
      for (const part of check(name)) {
        if (FLAT.test(part)) continue;
        const r = partRate(part, version, fy, name);
        f = f.times(r instanceof Decimal ? ONE.plus(r) : r.factor);
      }
      return f;
    },
    rate(name, version, fy) {
      const parts = check(name);
      if (parts.length === 1) {
        const r = partRate(parts[0]!, version, fy, name);
        return r instanceof Decimal ? r : r.factor.minus(ONE);
      }
      return this.factor(name, version, fy).minus(ONE);
    },
    usesTraffic(name) {
      return check(name).some(isTraffic);
    },
    defined,
    trafficFacts: facts,
  };
}
