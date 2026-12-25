/**
 * Asset roll-forward (spec CALC-AST). Node "asset_roll": for every priced
 * version and financial year, each asset line's opening value, additions,
 * revaluation, depreciation, disposals and closing value ($000).
 *
 * Lines are the existing assets (the `assets` dataset, values at the start of
 * the first model year) and the capital plan (`capex`, one line per project,
 * asset class, pool and commissioning year). Rules:
 *   - Capex is added to the closing value of the year it is commissioned in.
 *     Setting `firstYearDepreciation` picks when depreciation starts: "next-year"
 *     (the year after commissioning, the default), "half-year" (half a year in
 *     the commissioning year) or "full-year" (a full year in the commissioning year).
 *   - Revalued classes are indexed by that year's CPI on the opening value, where
 *     revaluation applies to the line's pool that year (parameters "Revalue: <pool>",
 *     then "Revalue", then 1; 0 switches it off). Every priced version with a
 *     revalued line needs CPI for every model year: a gap is an error, never 0.
 *     A rate the user enters replaces CPI (CALC-AST-017): parameter "Revaluation rate: <asset
 *     class>", otherwise "Revaluation rate", for that version and year (a dated row, else an
 *     undated one); years with neither use CPI, so past rates can be typed in and the
 *     forecast left on CPI.
 *   - Straight line: value x (years depreciated this year) / remaining life at the
 *     start of the year, where value = opening + revaluation (+ additions in the
 *     commissioning year when it is depreciated); the last year takes what is left.
 *     Method "None" or no life: not depreciated.
 *   - Disposals (CALC-DISP-001): an asset's own disposal date, and each row of the optional `disposals` file
 *     (all or a share of a line, existing or capex, in a version and year, with any sale proceeds), take the
 *     line out at the end of that year at its opening value plus additions less that year's depreciation; the
 *     share leaving is not revalued that year. Proceeds and the gain or loss on sale are carried on the rows.
 *   - Opening gross: the gross value in service at the start of the year: an existing
 *     asset's Cost (its opening book value if Cost is blank), capex from the year after
 *     it is commissioned, plus revaluations to date; a disposed asset leaves after its
 *     disposal year. Used by development-charge price profiles (CALC-PRC-009).
 *   - Tax depreciation (CALC-AST-016): optional asset_classes columns "Tax method"
 *     ("Straight line", "Diminishing value" or "None") and "Tax rate" (a share a year).
 *     Blank method: tax depreciation equals the depreciation above. Otherwise the line
 *     keeps its own tax value: an existing asset's "Tax value" (its opening book value
 *     when blank), capex at cost (without any
 *     capitalised WIP return), never revalued; depreciated from the same year and
 *     fraction as above at rate x value (diminishing) or rate x cost (straight line,
 *     cost = Cost, else the opening tax value), never below zero; it leaves on disposal.
 *     An existing asset's optional "Tax value date" dates its Tax value (CALC-AST-019): the line has
 *     no tax value or tax depreciation before that year, as when a tax register is a later snapshot.
 *     An assets or capex row MAY set its own "Tax method" and "Tax rate" (CALC-AST-018);
 *     each blank one is taken from the class.
 *   - Work in progress (CALC-AST-015): with the undated parameter "WIP return" = 1, each
 *     capex spend earns its holding cost at the WACC (or, when an `interest_rates` file is loaded, its Rate
 *     for that version and year, CALC-AST-020) from the middle of the year it is
 *     spent to the end of its commissioning year, and that cost is capitalised into the
 *     line's additions (shown as "Capitalised WIP return"). Off (0, the default): capex
 *     earns nothing until it is commissioned.
 *   - Revaluation rules (CALC-REVAL-001): with a `revaluations` file, the last row matching a line and year decides
 *     its index, method (opening value, or opening value and that year's additions, or none) and years; lines and
 *     years no row matches are revalued as above.
 *   - Lives (CALC-LIFE-001): each row carries the line's remaining life at the start of the year, its class's useful
 *     life, the value revalued, and whether its life runs out in the year.
 */
import type { CalcNode, NodeInputs } from "../../contracts/node.js";
import type { Table } from "../../contracts/table.js";
import { annuityClosing, annuityFactor, poolGrowth, powQuarter, profileOptions, straightLine, tilted } from "../assetProfiles.js";
import { Decimal } from "../decimal.js";
import { ESCALATORS_DATASET, escalatorLookup, REVALUATION_ESCALATOR } from "../escalators.js";
import { parameterLookup, type Parameters } from "../parameters.js";
import { intSetting, parseEarlier, settingAt, stringSetting } from "../settings.js";
import { financialYearOf, fyLabel } from "../time.js";
import { DISPOSALS, disposalRules, lineDisposals } from "../disposals.js";
import { lineRules, REVALUATIONS, revaluationRules, ruleAt, type RevaluationRule } from "../revaluations.js";
import { noteRuns, type RowRun } from "../sharedRows.js";
import { ALLOCATION, RollSums } from "./allocation.js";
import { CHARGE_VOLUMES } from "./chargeVolumes.js";
import { ALL_YEARS, inputNodeId } from "./inputs.js";

export const ASSET_ROLL = "asset_roll";
const ZERO = new Decimal(0);
const HALF = new Decimal("0.5");
const ONE = new Decimal(1);

/** Values of the `firstYearDepreciation` setting. */
export const FIRST_YEAR_CONVENTIONS = ["next-year", "half-year", "full-year"] as const;
export type FirstYearConvention = (typeof FIRST_YEAR_CONVENTIONS)[number];

interface Line {
  /** Chosen for the asset tilt (CALC-TILT-005): false for a capital plan line not chosen when some are. */
  tilt?: boolean;
  version: string | null;
  asset: string;
  source: string;
  classGroup: string;
  assetClass: string;
  pool: string | null;
  opening: Decimal;
  /** Gross value at the start of the first model year (existing assets). */
  gross: Decimal;
  /** Remaining life at the start of `lifeFrom`; null = not depreciated. */
  life: number | null;
  /** The class's useful life; null = not depreciated (CALC-LIFE-001). */
  usefulLife: number | null;
  /** First financial year depreciated. */
  lifeFrom: number;
  /** Years depreciated in `lifeFrom` (0.5 under the half-year convention, else 1). */
  firstFraction: Decimal;
  addedIn: number | null;
  added: Decimal;
  /** Holding cost capitalised at commissioning (CALC-AST-015); part of `added`. */
  wip: Decimal;
  disposedIn: number | null;
  revalued: boolean;
  /** Tax method; null = tax depreciation equals book depreciation. */
  taxMethod: TaxMethod | null;
  taxRate: Decimal;
  /** Opening tax value (existing assets) and cost for straight-line tax depreciation. */
  taxOpening: Decimal;
  taxCost: Decimal;
  /** First year of the tax value (an existing asset's "Tax value date", CALC-AST-019); null = the first model year. */
  taxFrom: number | null;
}

/** Values of the optional asset_classes column "Tax method" (blank = as book depreciation). */
export const TAX_METHODS = ["Straight line", "Diminishing value", "None"] as const;
export type TaxMethod = (typeof TAX_METHODS)[number];

/**
 * Whether revaluation applies to a pool in a version and year (spec CALC-AST-007): parameter
 * "Revalue: <pool>", otherwise "Revalue", otherwise yes. The value must be 1 (on) or 0 (off).
 */
export function revaluationApplies(params: Parameters, version: string, fy: string, pool: string | null): boolean {
  const name = pool !== null && params.get(version, fy, `Revalue: ${pool}`) !== undefined ? `Revalue: ${pool}` : "Revalue";
  const v = params.get(version, fy, name);
  if (v === undefined || v.equals(1)) return true;
  if (v.isZero()) return false;
  throw new Error(`parameters: ${name} for ${version}, ${fy} must be 1 (revalue) or 0 (do not revalue), got ${v.toString()}`);
}

/**
 * The revaluation rate of an asset class in a version and year (spec CALC-AST-017): parameter
 * "Revaluation rate: <asset class>", otherwise "Revaluation rate", otherwise null (use CPI).
 */
export function revaluationRate(params: Parameters, version: string, fy: string, assetClass: string): Decimal | null {
  return params.get(version, fy, `Revaluation rate: ${assetClass}`) ?? params.get(version, fy, "Revaluation rate") ?? null;
}

const blank = (v: unknown) => v === null || v === undefined || v === "";
/**
 * Whether a version capitalises a return on work in progress (spec CALC-AST-015): the undated parameter
 * "WIP return", 1 = on, 0 or no row = off. A dated row, or any other value, is an error.
 */
export function wipReturn(params: Parameters, rows: Table["rows"], version: string): boolean {
  if (rows.some((p) => p.Parameter === "WIP return" && p.Version === version && (p.FY ?? ALL_YEARS) !== ALL_YEARS)) {
    throw new Error(`parameters: WIP return (${version}) must be undated; it switches the treatment for the whole version`);
  }
  const v = params.get(version, ALL_YEARS, "WIP return");
  if (v === undefined || v.isZero()) return false;
  if (v.equals(1)) return true;
  throw new Error(`parameters: WIP return for ${version} must be 1 (capitalise) or 0 (no return before commissioning), got ${v.toString()}`);
}

/** The rate work in progress is carried at in a year (spec CALC-AST-020), for a version. */
export type WipRate = (version: string, fy: string) => Decimal;

/**
 * The WIP rate from an `interest_rates` table (spec CALC-AST-020): its Rate for the version and year, else its
 * undated Rate for the version, else the year's WACC. A missing or negative Rate is an error.
 */
export function wipRateFrom(params: Parameters, interest: Table | undefined): WipRate {
  const rates = new Map<string, Decimal>();
  for (const r of interest?.rows ?? []) {
    const where = `interest_rates: ${String(r.Version)} ${String(r.FY ?? ALL_YEARS)}`;
    if (r.Rate === null || r.Rate === undefined || r.Rate === "") throw new Error(`${where} has no Rate`);
    const rate = new Decimal(String(r.Rate));
    if (rate.isNegative()) throw new Error(`${where}: Rate must not be below 0, got ${rate.toString()}`);
    rates.set(`${String(r.Version)}|${String(r.FY ?? ALL_YEARS)}`, rate);
  }
  return (version, fy) => rates.get(`${version}|${fy}`) ?? rates.get(`${version}|${ALL_YEARS}`) ?? params.need(version, fy, "WACC");
}

/**
 * Holding cost of one capex spend (spec CALC-AST-015): amount x (product over the years from the spend year to the
 * commissioning year of (1 + rate of that year) ^ t - 1), t = 0.5 in the spend year (spent mid-year) and 1 after it
 * (commissioned at the end of its year). The rate is the WACC, or the interest rate of CALC-AST-020. A spend year
 * before the first model year uses the first model year's rate; an undated spend, or one after the commissioning
 * year, earns none.
 */
export function holdingCost(rateOf: WipRate, version: string, amount: Decimal, spentFy: unknown, commissionedIn: number, first: number): Decimal {
  if (spentFy === null || spentFy === undefined || spentFy === ALL_YEARS) return ZERO;
  const spent = Number(String(spentFy).slice(2));
  if (spent > commissionedIn) return ZERO;
  let factor = ONE;
  for (let fy = spent; fy <= commissionedIn; fy++) {
    const onePlusR = ONE.plus(rateOf(version, fyLabel(Math.max(fy, first))));
    factor = factor.times(fy === spent ? powQuarter(onePlusR, HALF) : onePlusR);
  }
  return amount.times(factor.minus(ONE));
}

/** a + b and a - b, without the work when one is nil (most additions and revaluations are). */
const add = (a: Decimal, b: Decimal) => (b.isZero() ? a : a.isZero() ? b : a.plus(b));
const less = (a: Decimal, b: Decimal) => (b.isZero() ? a : a.minus(b));

const dec = (v: unknown) => (v === null || v === undefined || v === "" ? ZERO : new Decimal(String(v)));

/** The `interest_rates` dataset: rates to carry work in progress at, by version and year (CALC-AST-020). */
export const INTEREST_RATES = "interest_rates";

export const assetRollNode: CalcNode = {
  id: ASSET_ROLL,
  version: 19,
  reads: {
    datasets: [],
    settings: ["firstFY", "lastFY", "yearEndMonth", "firstYearDepreciation"],
    optionalSettings: ["firstYearDepreciationEarlier", REVALUATION_ESCALATOR],
    nodes: [inputNodeId("assets"), inputNodeId("asset_classes"), inputNodeId("capex"), inputNodeId("parameters"), ALLOCATION, CHARGE_VOLUMES],
  },
  run(inputs) {
    return assetRollForward(inputs);
  },
};

/** One capital plan line's rows, and which capex row it starts at (lines come in that order). */
export interface RolledLine {
  at: number;
  project: string;
  rows: Table["rows"];
}

export function assetRollForward({ datasets, settings, nodes }: NodeInputs, rolled?: RolledLine[]): Table {
    const first = intSetting(settings, "firstFY");
    const last = intSetting(settings, "lastFY");
    const yem = intSetting(settings, "yearEndMonth");
    // The convention for capex commissioned in a year: an earlier treatment, else the setting (CALC-SPLIT-003).
    const conventionAt = (fy: number) => {
      const c = String(settingAt(settings, "firstYearDepreciation", fy)) as FirstYearConvention;
      if (!FIRST_YEAR_CONVENTIONS.includes(c)) throw new Error(`Setting firstYearDepreciation must be one of ${FIRST_YEAR_CONVENTIONS.join(", ")}, got ${c}`);
      return c;
    };
    conventionAt(Number.MAX_SAFE_INTEGER);
    for (const t of parseEarlier(settings, "firstYearDepreciation")) conventionAt(t.to);
    const params = parameterLookup(nodes[inputNodeId("parameters")]!);
    // Where no revaluation rate is given: CPI, or the escalator the setting names (CALC-ESC-004).
    const revalueBy = String(settings[REVALUATION_ESCALATOR] ?? "").trim();
    const escalators = revalueBy === "" ? null : escalatorLookup(params, nodes[inputNodeId(ESCALATORS_DATASET)], undefined);
    // Traffic is not read here, so an escalator that grows with traffic is not one (CALC-ESC-004).
    if (escalators) escalators.usesTraffic(revalueBy);
    const defaultRate = (version: string, fy: string) => (escalators ? escalators.rate(revalueBy, version, Number(fy.slice(2))) : params.need(version, fy, "CPI"));
    // Revaluation rules (CALC-REVAL-001): each index is an escalator, never one that grows with traffic.
    const rules = revaluationRules(datasets[REVALUATIONS]);
    const ruleEsc = rules.some((r) => r.index !== null) ? escalatorLookup(params, nodes[inputNodeId(ESCALATORS_DATASET)], undefined) : null;
    for (const r of rules) {
      if (r.index !== null && ruleEsc!.usesTraffic(r.index)) throw new Error(`revaluations: Index ${r.index} grows with traffic, which the asset roll-forward does not read`);
    }
    // Disposal rules (CALC-DISP-001).
    const disposalList = disposalRules(datasets[DISPOSALS], yem);
    for (const p of nodes[inputNodeId("parameters")]!.rows) {
      if ((String(p.Parameter).startsWith("Asset profile") || String(p.Parameter).startsWith("Asset tilt")) && (p.FY ?? ALL_YEARS) !== ALL_YEARS) {
        throw new Error(`parameters: ${String(p.Parameter)} (${String(p.Version)}, ${String(p.FY)}) must be undated; asset profile options apply to every year`);
      }
    }
    /**
     * Tax method and rate from a row (CALC-AST-016), each falling back to `inherit` (the class's) when blank
     * (CALC-AST-018). A method other than blank or None needs a rate from 0 to 1.
     */
    const taxTerms = (row: Table["rows"][number], inherit: { taxMethod: TaxMethod | null; taxRate: Decimal } | null, who: string) => {
      const rawMethod = blank(row["Tax method"]) ? "" : String(row["Tax method"]).trim();
      if (rawMethod !== "" && !TAX_METHODS.includes(rawMethod as TaxMethod)) {
        throw new Error(`${who} has Tax method ${rawMethod}; use ${TAX_METHODS.join(", ")} or leave it blank`);
      }
      const taxMethod = rawMethod === "" ? (inherit?.taxMethod ?? null) : (rawMethod as TaxMethod);
      if (taxMethod === null || taxMethod === "None") {
        if (inherit !== null && !blank(row["Tax rate"])) throw new Error(`${who} has a Tax rate but no tax method (its own or its class's)`);
        return { taxMethod, taxRate: ZERO };
      }
      const own = !blank(row["Tax rate"]);
      const taxRate = own ? dec(row["Tax rate"]) : rawMethod === "" && inherit !== null ? inherit.taxRate : null;
      if (taxRate === null || taxRate.isNegative() || taxRate.gt(ONE)) throw new Error(`${who} needs a Tax rate between 0 and 1 for ${taxMethod}`);
      return { taxMethod, taxRate };
    };
    const classes = new Map<string, { life: number | null; depreciates: boolean; revalued: boolean; taxMethod: TaxMethod | null; taxRate: Decimal }>();
    for (const c of nodes[inputNodeId("asset_classes")]!.rows) {
      const life = c["Life years"] === null || c["Life years"] === undefined ? null : Number(c["Life years"]);
      const name = `${String(c["Class group"])} / ${String(c["Asset class"])}`;
      const { taxMethod, taxRate } = taxTerms(c, null, `asset_classes: ${name}`);
      classes.set(JSON.stringify([c["Class group"], c["Asset class"]]), {
        life,
        depreciates: String(c.Method ?? "") !== "None" && life !== null,
        revalued: String(c.Revalued ?? "").toUpperCase() === "Y",
        taxMethod,
        taxRate,
      });
    }
    const classOf = (group: unknown, cls: unknown, who: string) => {
      const c = classes.get(JSON.stringify([group, cls]));
      if (!c) throw new Error(`asset_roll: ${who} has asset class ${String(group)} / ${String(cls)}, which is not in asset_classes`);
      return c;
    };
    const fyOf = (d: unknown) => (d === null || d === undefined || d === "" ? null : financialYearOf(String(d), yem));

    const lines: Line[] = [];
    for (const a of nodes[inputNodeId("assets")]!.rows) {
      const id = String(a["Asset ID"]);
      const c = classOf(a["Class group"], a["Asset class"], id);
      const tax = taxTerms(a, c, `assets: ${id}`);
      const remaining = a["Remaining life years"];
      lines.push({
        version: null,
        asset: id,
        source: "Existing",
        classGroup: String(a["Class group"]),
        assetClass: String(a["Asset class"]),
        pool: a.Pool === null || a.Pool === undefined ? null : String(a.Pool),
        opening: dec(a["Opening book value"]),
        gross: a.Cost === null || a.Cost === undefined || a.Cost === "" ? dec(a["Opening book value"]) : dec(a.Cost),
        life: c.depreciates && remaining !== null && remaining !== undefined ? Number(remaining) : null,
        usefulLife: c.depreciates ? c.life : null,
        lifeFrom: first,
        firstFraction: ONE,
        addedIn: null,
        added: ZERO,
        wip: ZERO,
        disposedIn: fyOf(a["Disposal date"]),
        revalued: c.revalued,
        taxMethod: tax.taxMethod,
        taxRate: tax.taxRate,
        taxOpening: blank(a["Tax value"]) ? dec(a["Opening book value"]) : dec(a["Tax value"]),
        taxCost: blank(a.Cost) ? (blank(a["Tax value"]) ? dec(a["Opening book value"]) : dec(a["Tax value"])) : dec(a.Cost),
        taxFrom: (() => {
          const at = fyOf(a["Tax value date"]);
          if (at !== null && (at < first || at > last)) throw new Error(`assets: ${id} has a Tax value date in FY${at}, outside the model years FY${first} to FY${last}`);
          return at === null || at === first ? null : at;
        })(),
      });
    }
    // Capex: add up spend by version, project, class, pool and commissioning year.
    const capex = new Map<string, Line>();
    const rateOf = wipRateFrom(params, nodes[inputNodeId(INTEREST_RATES)]);
    const wipOn = new Map(params.versions.map((v) => [v, wipReturn(params, nodes[inputNodeId("parameters")]!.rows, v)]));
    // A Tilt column (from the projects file) limits the asset tilt to the projects chosen (CALC-TILT-005).
    const chosen = nodes[inputNodeId("capex")]!.columns.some((c) => c.name === "Tilt");
    const startsAt = new Map<Line, number>();
    for (const [at, r] of nodes[inputNodeId("capex")]!.rows.entries()) {
      const version = String(r.Version);
      if (!params.versions.includes(version)) continue;
      const project = String(r.Project);
      const when = fyOf(r["Commissioning date"]);
      if (when === null) throw new Error(`asset_roll: ${project} (${version}) has no commissioning date`);
      if (when < first) throw new Error(`asset_roll: ${project} (${version}) is commissioned before FY${first}; list it in assets instead`);
      const c = classOf(r["Class group"], r["Asset class"], project);
      const tax = taxTerms(r, c, `capex: ${project} (${version})`);
      // Rows with different tax terms stay separate lines (CALC-AST-018).
      const key = JSON.stringify([version, project, r["Class group"], r["Asset class"], r.Pool ?? null, when, tax.taxMethod, tax.taxRate.toString()]);
      const line = capex.get(key) ?? {
        ...(chosen ? { tilt: String(r.Tilt ?? "").trim().toLowerCase() === "yes" } : {}),
        version,
        asset: project,
        source: "Capital plan",
        classGroup: String(r["Class group"]),
        assetClass: String(r["Asset class"]),
        pool: r.Pool === null || r.Pool === undefined ? null : String(r.Pool),
        opening: ZERO,
        gross: ZERO,
        life: c.depreciates ? c.life : null,
        usefulLife: c.depreciates ? c.life : null,
        lifeFrom: conventionAt(when) === "next-year" ? when + 1 : when,
        firstFraction: conventionAt(when) === "half-year" ? HALF : ONE,
        addedIn: when,
        added: ZERO,
        wip: ZERO,
        disposedIn: null,
        revalued: c.revalued,
        taxMethod: tax.taxMethod,
        taxRate: tax.taxRate,
        taxOpening: ZERO,
        taxCost: ZERO,
        taxFrom: null,
      };
      const amount = dec(r.Amount);
      const holding = wipOn.get(version) ? holdingCost(rateOf, version, amount, r.FY, when, first) : ZERO;
      line.added = line.added.plus(amount).plus(holding);
      line.wip = line.wip.plus(holding);
      line.taxCost = line.taxCost.plus(amount);
      if (!startsAt.has(line)) startsAt.set(line, at);
      capex.set(key, line);
    }

    const rows: Table["rows"] = [];
    /** What each row disposes of, by the disposals row (null: the register's Disposal date) it came from (CALC-DISP-003). */
    const parts = new Map<Table["rows"][number], { rule: number | null; value: Decimal }[]>();
    /** Rows by the lines and version terms they depend on (CALC-AST-021), and the runs of rows that repeat (ENG-031). */
    const shared = new Map<string, { content: number; rows: Table["rows"] }>();
    const runs: RowRun[] = [];
    const sums = rolled ? null : new RollSums();
    /**
     * Everything a set of lines' roll-forward reads from its version: each revalued class's rate and each pool's
     * revaluation switch in every year. Null (never shared) when the version profiles the lines, or a term
     * cannot be read (the roll-forward then reports it as usual).
     */
    const signature = (version: string, of: readonly Line[], existing: boolean): string | null => {
      try {
        const opts = profileOptions(params, version, ALL_YEARS);
        if (opts.profile !== "Straight" && (opts.existing || !existing)) return null;
        // A revaluation rule can revalue a class that is not flagged as revalued.
        const revaluable = of.filter((l) => l.revalued || rules.length > 0);
        const revaluedClasses = [...new Set(revaluable.map((l) => l.assetClass))].sort();
        const revaluedPools = [...new Set(revaluable.map((l) => l.pool))].sort();
        const years = Array.from({ length: last - first + 1 }, (_, i) => fyLabel(first + i));
        return JSON.stringify([
          revaluedClasses.map((c) => years.map((fy) => (revaluationRate(params, version, fy, c) ?? defaultRate(version, fy)).toString())),
          revaluedPools.map((p) => years.map((fy) => revaluationApplies(params, version, fy, p))),
          // The version's revaluation rules and their indices' rates (CALC-REVAL-001).
          // The version's disposals (CALC-DISP-001).
          ...(disposalList.length ? [disposalList.filter((r) => r.version === null || r.version === version).map((r) => [r.dimension, r.value, r.fy, r.share.toString()])] : []),
          ...(rules.length ? [rules.filter((r) => r.version === null || r.version === version).map((r) => [r.dimension, r.value, r.method, r.from, r.to, r.index, r.index === null ? null : years.map((fy) => { try { return ruleEsc!.rate(r.index!, version, Number(fy.slice(2))).toString(); } catch { return null; } })])] : []),
        ]);
      } catch {
        return null;
      }
    };
    for (const version of params.versions) {
      const plan = [...capex.values()].filter((l) => l.version === version);
      const mine = [...lines, ...plan];
      // CPI is needed in every year a revalued line has no rate of its own (CALC-AST-008, CALC-AST-017).
      // Lines share their class's rate and their pool's switch, so each is looked up once a year (ENG-029).
      const rates = new Map<string, Decimal[]>();
      const rateOf = (l: Line, fy: number) => {
        let years = rates.get(l.assetClass);
        if (!years) rates.set(l.assetClass, (years = []));
        return (years[fy - first] ??= revaluationRate(params, version, fyLabel(fy), l.assetClass) ?? defaultRate(version, fyLabel(fy)));
      };
      const switches = new Map<string | null, boolean[]>();
      const revalues = (pool: string | null, fy: number) => {
        let years = switches.get(pool);
        if (!years) switches.set(pool, (years = []));
        return (years[fy - first] ??= revaluationApplies(params, version, fyLabel(fy), pool));
      };
      // A line's revaluation rules for this version, worked out once a line (CALC-REVAL-001).
      const rulesOf = new Map<Line, RevaluationRule[]>();
      const ruleList = (l: Line) => {
        let r = rulesOf.get(l);
        if (!r) rulesOf.set(l, (r = rules.length ? lineRules(rules, version, l) : []));
        return r;
      };
      /** How a line is revalued in a year: by a rule (its index, or the model's rate), by the class flag, or not at all. */
      const how = (l: Line, fy: number): { rate: () => Decimal; additions: boolean } | null => {
        const rule = ruleAt(ruleList(l), fy);
        if (rule) {
          if (rule.method === "None") return null;
          return { rate: () => (rule.index === null ? rateOf(l, fy) : ruleEsc!.rate(rule.index, version, fy)), additions: rule.method === "Opening and additions" };
        }
        return l.revalued && revalues(l.pool, fy) ? { rate: () => rateOf(l, fy), additions: false } : null;
      };
      // Every rate a line can need is checked up front, so a gap is an error even where the value is nil.
      for (const l of mine) {
        for (let fy = first; fy <= last; fy++) {
          const rule = ruleAt(ruleList(l), fy);
          if (rule) { if (rule.method !== "None") how(l, fy)!.rate(); } else if (l.revalued) rateOf(l, fy);
        }
      }
      const opts = profileOptions(params, version, ALL_YEARS);
      const cpiOf = (fy: number) => params.need(version, fyLabel(Math.min(fy, last)), "CPI");
      /** Growth of an indexed charge from year fy-1 to fy (CPI beyond the horizon holds the last model year's). */
      const growthOf = opts.profile === "Indexed" && opts.indexUnits ? poolGrowth(nodes[ALLOCATION]!, nodes[CHARGE_VOLUMES]!, version, first, last) : null;
      const steps = new Map<string, Decimal>();
      const step = (fy: number, pool: string | null) => {
        const key = `${fy}|${pool ?? ""}`;
        let s = steps.get(key);
        if (s === undefined) steps.set(key, (s = stepOf(fy, pool)));
        return s;
      };
      const stepOf = (fy: number, pool: string | null) => {
        if (opts.profile !== "Indexed") return ZERO;
        if (growthOf !== null) return opts.unitsCpi ? ONE.plus(cpiOf(fy)).times(ONE.plus(growthOf(pool, fy))).minus(ONE) : growthOf(pool, fy);
        return opts.indexCpi ? cpiOf(fy) : opts.growth;
      };
      /**
       * A line's disposals in this version (CALC-DISP-001): the register's Disposal date (all of it, no proceeds) and
       * each disposals row covering it, by year. Several in one year combine, each taking its share of what is left.
       */
      const disposalsOf = (l: Line) => {
        const events: { fy: number; share: Decimal; rule: number | null }[] = [];
        if (l.disposedIn !== null) events.push({ fy: l.disposedIn, share: ONE, rule: null });
        if (disposalList.length) {
          for (const r of lineDisposals(disposalList, version, l)) events.push({ fy: r.fy, share: r.share, rule: disposalList.indexOf(r) });
        }
        const byYear = new Map<number, { share: Decimal; parts: { rule: number | null; portion: Decimal }[] }>();
        for (const e of events) {
          const y = byYear.get(e.fy) ?? { share: ZERO, parts: [] };
          // This event takes its share of what the earlier ones that year leave.
          const portion = ONE.minus(y.share).times(e.share);
          y.parts.push({ rule: e.rule, portion });
          y.share = y.share.plus(portion);
          byYear.set(e.fy, y);
        }
        return byYear;
      };
      /** The annuity factor of a remaining life from a year; many lines share one, so each is worked out once (ENG-029). */
      const factors = new Map<string, Decimal>();
      const factorOf = (rem: Decimal, years: Decimal, r: Decimal, fy: number, pool: string | null) => {
        const key = `${rem.toString()}|${years.toString()}|${fy}|${pool ?? ""}`;
        let f = factors.get(key);
        if (f === undefined) factors.set(key, (f = annuityFactor(rem, years, r, (k) => step(fy + k, pool))));
        return f;
      };
      const roll = (l: Line) => {
        let opening = l.opening;
        // The same line under straight line, for "Carried forward".
        let slOpening = l.opening;
        // Remaining life at the start of the year being rolled.
        let remaining = l.life === null ? null : new Decimal(l.life);
        // A charge fixed in its first year (recut never): the charge a year and its index since then.
        let fixed: { charge: Decimal; index: Decimal } | null = null;
        // With projects chosen for the tilt, only they tilt and existing assets stay straight (CALC-TILT-005).
        const inScope = opts.profile !== "Straight" && (l.source === "Capital plan" ? l.tilt !== false : opts.existing && !chosen);
        let gross = l.gross;
        let taxOpening = l.taxFrom === null ? l.taxOpening : ZERO;
        // Straight-line tax depreciation runs on cost, which a part disposal reduces (CALC-DISP-001).
        let taxCost = l.taxCost;
        const disposalsAt = disposalsOf(l);
        let gone = false;
        // Last year's closing value and its text: this year opens on it.
        let lastValue: Decimal | null = null;
        let lastText = "";
        for (let fy = first; fy <= last; fy++) {
          if (gone) break;
          const additions = fy === l.addedIn ? l.added : ZERO;
          // A disposal before the line is commissioned has nothing to dispose.
          const ev = l.addedIn !== null && fy < l.addedIn ? undefined : disposalsAt.get(fy);
          const share = ev?.share ?? ZERO;
          const keep = ONE.minus(share);
          const rv = how(l, fy);
          // The share that leaves is not revalued in its disposal year (CALC-DISP-001).
          const kept = (v: Decimal) => (share.isZero() ? v : v.times(keep));
          const revalued = kept(rv ? (rv.additions ? add(opening, additions) : opening) : ZERO);
          const slRevalued = !inScope ? revalued : kept(rv ? (rv.additions ? add(slOpening, additions) : slOpening) : ZERO);
          const rate = rv && !(revalued.isZero() && slRevalued.isZero()) ? rv.rate() : ZERO;
          const revaluation = revalued.isZero() ? ZERO : revalued.times(rate);
          const slRevaluation = !inScope ? revaluation : slRevalued.isZero() ? ZERO : slRevalued.times(rate);
          let depreciation = ZERO;
          let slDepreciation = ZERO;
          // Depreciation as if nothing were revalued, for the value a disposal takes (opening less depreciation).
          let depNoRevaluation = ZERO;
          let slDepNoRevaluation = ZERO;
          const remainingAtStart = remaining;
          let lifeEnds = false;
          if (remaining !== null && fy >= l.lifeFrom) {
            const rem = remaining;
            const years = fy === l.lifeFrom ? l.firstFraction : ONE;
            lifeEnds = rem.gt(ZERO) && rem.lte(years);
            const counted = fy === l.addedIn ? additions : ZERO;
            const base = add(opening, counted);
            if (inScope) slDepreciation = straightLine(add(add(slOpening, slRevaluation), counted), years, rem);
            const profiled = inScope && rem.gt(ZERO) && (opts.from === null || fy >= opts.from);
            const straight = !profiled || years.gte(rem);
            let charge: Decimal | null = null;
            let r = ZERO;
            if (!straight && opts.profile !== "Tilted") {
              r = params.need(version, fyLabel(fy), "WACC");
              if (opts.recut || fixed === null) {
                charge = base.dividedBy(factorOf(rem, years, r, fy, l.pool));
                if (!opts.recut) fixed = { charge, index: ONE };
              } else {
                fixed.index = fixed.index.times(ONE.plus(step(fy, l.pool)));
                charge = fixed.charge.times(fixed.index);
              }
            }
            /** The year's depreciation of a value (opening + counted additions, plus any revaluation). */
            const dep = (value: Decimal) => {
              if (straight) return straightLine(value, years, rem);
              if (opts.profile === "Tilted") return tilted(value, years, rem, opts.growth);
              return value.minus(annuityClosing(base, charge!, years, r));
            };
            depreciation = dep(add(base, revaluation));
            if (!share.isZero()) {
              depNoRevaluation = dep(base);
              slDepNoRevaluation = straightLine(add(slOpening, counted), years, rem);
            }
            remaining = rem.minus(years);
          }
          let closing = less(add(add(opening, additions), revaluation), depreciation);
          // What leaves: its share of opening value plus additions less depreciation (CALC-DISP-001).
          const disposals = share.isZero() ? ZERO : opening.plus(additions).minus(depNoRevaluation).times(share);
          closing = less(closing, disposals);
          // On a straight line the line is its own straight line, and nothing is carried forward.
          let slClosing = !inScope ? closing : less(add(add(slOpening, additions), slRevaluation), slDepreciation);
          if (inScope && !share.isZero()) slClosing = slClosing.minus(slOpening.plus(additions).minus(slDepNoRevaluation).times(share));
          const carried = inScope ? closing.minus(slClosing) : ZERO;
          // Tax depreciation (CALC-AST-016): as book when the class has no tax method.
          let taxDepreciation = depreciation;
          let taxClosing = closing;
          if (l.taxMethod !== null) {
            taxDepreciation = ZERO;
            // Capex enters at cost: a capitalised WIP return (CALC-AST-015) is notional, not deductible.
            const taxAdditions = fy === l.addedIn ? additions.minus(l.wip) : additions;
            // A tax value dated later than the first model year enters at the start of its year (CALC-AST-019).
            if (fy === l.taxFrom) taxOpening = l.taxOpening;
            const taxed = l.taxFrom === null || fy >= l.taxFrom;
            const base = add(taxOpening, taxAdditions);
            if (taxed && l.taxMethod !== "None" && fy >= l.lifeFrom) {
              const years = fy === l.lifeFrom ? l.firstFraction : ONE;
              const counted = fy === l.addedIn ? taxAdditions : ZERO;
              const due = l.taxMethod === "Diminishing value" ? taxOpening.plus(counted).times(l.taxRate).times(years) : taxCost.times(l.taxRate).times(years);
              taxDepreciation = Decimal.min(due, base);
            }
            // The tax value of the share disposed of leaves with it, not deducted.
            taxClosing = kept(less(base, taxDepreciation));
          }
          if (!(opening.isZero() && additions.isZero() && closing.isZero() && disposals.isZero() && carried.isZero() && gross.isZero() && taxOpening.isZero() && taxClosing.isZero())) {
            const openingText = opening === lastValue ? lastText : opening.toString();
            const closingText = closing.toString();
            const depreciationText = depreciation.toString();
            lastValue = closing;
            lastText = closingText;
            const row = {
              Version: version,
              FY: fyLabel(fy),
              Asset: l.asset,
              Source: l.source,
              "Class group": l.classGroup,
              "Asset class": l.assetClass,
              Pool: l.pool,
              Opening: openingText,
              Additions: additions.toString(),
              Revaluation: revaluation.toString(),
              Depreciation: depreciationText,
              Disposals: disposals.toString(),
              Closing: closingText,
              "Carried forward": carried.toString(),
              "Opening gross": gross.toString(),
              "Tax depreciation": taxDepreciation === depreciation ? depreciationText : taxDepreciation.toString(),
              "Tax closing": taxClosing === closing ? closingText : taxClosing.toString(),
              "Capitalised WIP return": (fy === l.addedIn ? l.wip : ZERO).toString(),
              "Revalued value": revalued === opening ? openingText : revalued.toString(),
              "Remaining life": remainingAtStart === null ? null : remainingAtStart.toString(),
              "Useful life": l.usefulLife,
              "Life ends": lifeEnds ? 1 : 0,
              "Disposal proceeds": "0",
              "Gain on disposal": "0",
            };
            rows.push(row);
            sums?.add(row, [opening, closing, additions, revaluation, depreciation, disposals, gross, taxDepreciation]);
            if (ev && !disposals.isZero()) parts.set(row, ev.parts.map((p) => ({ rule: p.rule, value: disposals.times(p.portion).dividedBy(share) })));
          }
          opening = closing;
          slOpening = slClosing;
          gross = add(kept(add(gross, additions)), revaluation);
          if (!share.isZero()) {
            taxCost = kept(taxCost);
            if (fixed !== null) fixed.charge = kept(fixed.charge);
            gone = keep.isZero();
          }
          taxOpening = taxClosing;
        }
      };
      // Existing assets roll the same in every version with the same revaluation rates and switches and no profile
      // of their own, so their rows are worked out once and copied for the other versions (CALC-AST-021).
      const versionStart = rows.length;
      /** The rows of some lines: rolled, or copied from the version that rolled the same ones on the same terms. */
      const rollAll = (source: string, key: string | null, of: readonly Line[], each: (l: Line) => void) => {
        const start = rows.length;
        const done = key === null ? undefined : shared.get(key);
        if (done) {
          sums?.repeatRun(done.content);
          for (const r of done.rows) {
            const copy = { ...r, Version: version };
            rows.push(copy);
            const p = parts.get(r);
            if (p) parts.set(copy, p);
          }
        } else {
          sums?.startRun(runs.length);
          for (const l of of) each(l);
          if (key !== null) shared.set(key, { content: runs.length, rows: rows.slice(start) });
        }
        runs.push({ start, end: rows.length, version, content: done?.content ?? runs.length, source });
      };
      sums?.startVersion();
      const existingTerms = signature(version, lines, true);
      rollAll("Existing", existingTerms === null ? null : `existing ${existingTerms}`, lines, roll);
      // The capital plan too, where another version has the same plan on the same terms.
      const planTerms = rolled || params.versions.length === 1 ? null : signature(version, plan, false);
      rollAll("Capital plan", planTerms === null ? null : `plan ${planTerms} ${JSON.stringify(plan.map((l) => ({ ...l, version: null })))}`, plan, (l) => {
        const start = rows.length;
        roll(l);
        rolled?.push({ at: startsAt.get(l)!, project: l.asset, rows: rows.slice(start) });
      });
      // Sale proceeds (CALC-DISP-003): each row's proceeds split over the lines it disposes by the value each disposes;
      // a gain or loss only on a sale to another party.
      if (disposalList.length) {
        const total = new Map<number, Decimal>();
        for (let i = versionStart; i < rows.length; i++) {
          for (const p of parts.get(rows[i]!) ?? []) if (p.rule !== null) total.set(p.rule, (total.get(p.rule) ?? ZERO).plus(p.value));
        }
        for (let i = versionStart; i < rows.length; i++) {
          const row = rows[i]!;
          let proceeds = ZERO;
          let gain = ZERO;
          for (const p of parts.get(row) ?? []) {
            const rule = p.rule === null ? null : disposalList[p.rule]!;
            if (rule === null || rule.proceeds === null || total.get(p.rule!)!.isZero()) continue;
            const got = rule.proceeds.times(p.value).dividedBy(total.get(p.rule!)!);
            proceeds = proceeds.plus(got);
            if (rule.buyer === "Other") gain = gain.plus(got.minus(p.value));
          }
          row["Disposal proceeds"] = proceeds.toString();
          row["Gain on disposal"] = gain.toString();
        }
      }
    }
    // Sale proceeds are shared out within each version, so with a disposals file the runs may differ.
    if (!disposalList.length) {
      noteRuns(rows, runs);
      sums?.keep(rows);
    }
    const money = (name: string) => ({ name, role: "fact" as const, type: "decimal" as const, unit: "$000" });
    return {
      name: ASSET_ROLL,
      columns: [
        { name: "Version", role: "dimension", type: "string" },
        { name: "FY", role: "dimension", type: "string" },
        { name: "Asset", role: "dimension", type: "string" },
        { name: "Source", role: "attribute", type: "string" },
        { name: "Class group", role: "dimension", type: "string" },
        { name: "Asset class", role: "dimension", type: "string" },
        { name: "Pool", role: "attribute", type: "string" },
        money("Closing"),
        { ...money("Opening"), aggregation: { kind: "snapshot" as const, period: "FY" } },
        money("Additions"),
        money("Revaluation"),
        money("Depreciation"),
        money("Disposals"),
        money("Carried forward"),
        money("Opening gross"),
        money("Tax depreciation"),
        { ...money("Tax closing"), aggregation: { kind: "snapshot" as const, period: "FY" } },
        money("Capitalised WIP return"),
        money("Revalued value"),
        { name: "Remaining life", role: "fact", type: "decimal", unit: "years", aggregation: { kind: "none" as const } },
        { name: "Useful life", role: "fact", type: "decimal", unit: "years", aggregation: { kind: "none" as const } },
        { name: "Life ends", role: "fact", type: "integer", unit: "assets" },
        money("Disposal proceeds"),
        money("Gain on disposal"),
      ],
      rows,
      hierarchies: [{ name: "Asset classes", levels: ["Class group", "Asset class"] }],
    };
}

/**
 * The asset roll-forward, also reading `input:interest_rates` when that dataset is loaded (CALC-AST-020), the
 * escalators file (CALC-ESC-004), the `revaluations` file (CALC-REVAL-001) and the `disposals` file (CALC-DISP-001).
 */
export function makeAssetRollNode(interestRates: boolean, escalators = false, revaluations = false, disposals = false): CalcNode {
  const extra = [...(interestRates ? [inputNodeId(INTEREST_RATES)] : []), ...(escalators ? [inputNodeId(ESCALATORS_DATASET)] : [])];
  if (!extra.length && !revaluations && !disposals) return assetRollNode;
  const datasets = [...(revaluations ? [REVALUATIONS] : []), ...(disposals ? [DISPOSALS] : [])];
  return { ...assetRollNode, reads: { ...assetRollNode.reads, datasets, nodes: [...assetRollNode.reads.nodes, ...extra] } };
}
