/**
 * Wash-ups from the `washups` input file (spec CALC-WASHUPS; terms in `../washups.ts`). Node "washups": for each
 * wash-up row and each priced version it applies to, against the version's comparison base (the version that was
 * priced, as in `washup` and `volume_washup`), the revenue each year and charge that is washed up, and its value at
 * the start of the next pricing period. Node "washup_payments" turns those into payments by the year they are paid,
 * and the price change they make in that year. Without the file neither node exists, so no result moves.
 *
 * Volumes (CALC-WASHUPS-002, 003), each charge covered:
 *   P, A           = the base's and this version's charge volume in a year
 *   Test           = each year on its own, or the period's sums (Period total)
 *   Set off        = |A - P| more than the trigger's band (any difference for Full), in the rule's direction
 *   Washed volume  = A - P, or only the part beyond the band (Beyond trigger; by period, each year's difference
 *                    scaled by (|sum| - band) / |sum|)
 *   Difference     = base price x washed volume / 1000 ($000; positive: collected more than priced, a refund)
 *
 * Capex (CALC-WASHUPS-004): each project that qualifies under the rule's terms (CALC-WASH-001, 006) is moved and
 * scaled alone in the base's own chain, as `washup` "One at a time"; the difference is base revenue - re-run revenue.
 * With Compare by an envelope, a project's amount is scaled by its envelope's outturn over priced total.
 *
 * Then, in order (CALC-WASHUPS-005): times Share; Direction keeps a project's (capex) or a charge's year or period
 * (volumes) difference only when it is a refund (Refunds only) or a recovery (Recoveries only); each year is carried to
 * the start of the next period, (1 + r)^0.5 x the product of (1 + r) over the period's later years, r the WACC or the
 * rule's Rate; a period whose carried total is not more than De minimis is washed up at nothing, and one above Cap
 * is scaled down to Cap.
 */
import type { CalcNode, NodeInputs } from "../../contracts/node.js";
import type { Table } from "../../contracts/table.js";
import { Decimal } from "../decimal.js";
import { REVALUATION_ESCALATOR, ESCALATORS_DATASET } from "../escalators.js";
import { parameterLookup } from "../parameters.js";
import { REVALUATIONS } from "../revaluations.js";
import { DISPOSALS } from "../disposals.js";
import { intSetting } from "../settings.js";
import { fyLabel } from "../time.js";
import { appliesTo, isVolume, washupRules, WASHUPS, type WashupRule } from "../washups.js";
import { band, triggered } from "../washupTerms.js";
import { ALLOCATION, allocatedId } from "./allocation.js";
import { ASSET_ROLL, INTEREST_RATES } from "./assetRoll.js";
import { AIRLINE_AGREEMENTS } from "./airlineAgreements.js";
import { CHARGE_VOLUMES } from "./chargeVolumes.js";
import { comparisonBases } from "./comparison.js";
import { inputNodeId } from "./inputs.js";
import { PERIODS, TIMING_EARLIER, TIMING_SETTINGS } from "./periods.js";
import { PAST_PRICES, MODEL_PRICES } from "./prices.js";
import { editOf, existingTotals, keptRolls, projectMovesWith, rerun, type KeptRolls } from "./washup.js";

export const WASHUPS_NODE = "washups";
export const WASHUP_PAYMENTS = "washup_payments";
const ZERO = new Decimal(0);
const ONE = new Decimal(1);
const HALF = new Decimal("0.5");
const THOUSAND = new Decimal(1000);
const CAPEX = inputNodeId("capex");
const PARAMS = inputNodeId("parameters");
const key = (...parts: unknown[]) => JSON.stringify(parts.map(String));

/** One washed-up year and charge before the period limits. */
interface Line {
  period: string;
  fy: string;
  charge: string;
  item: string | null;
  priced: string | null;
  outturn: string | null;
  set: boolean;
  difference: Decimal;
  kept: Decimal;
}

/** The volume lines of one rule for one pair (CALC-WASHUPS-002, 003). */
function volumeLines(rule: WashupRule, base: Table["rows"], volumes: Table, outturn: string): Line[] {
  const actual = new Map<string, Decimal>();
  for (const r of volumes.rows) if (String(r.Version) === outturn) actual.set(key(r.FY, r.Charge), new Decimal(String(r.Volume)));
  const covered = (r: Table["rows"][number]) => rule.charges === null || [r.Charge, r.Recovers, r.Basis].some((v) => v !== null && v !== undefined && rule.charges!.includes(String(v).toLowerCase()));
  const rows = base.filter(covered);
  const way = (diff: Decimal) => !diff.isZero() && (rule.direction === "Both" || (rule.direction === "Refunds only" ? diff.isPositive() : diff.isNegative()));
  // The washed volume of each row: by year, or by the period's sums.
  const washed = new Map<Table["rows"][number], { p: Decimal; a: Decimal; set: boolean; volume: Decimal }>();
  const portion = (p: Decimal, a: Decimal) => {
    const diff = a.minus(p);
    if (!way(diff) || !triggered(rule.trigger, p, a)) return null;
    return rule.portion === "Whole difference" ? ONE : diff.abs().minus(band(rule.trigger, p)).dividedBy(diff.abs());
  };
  if (rule.test === "Each year") {
    for (const r of rows) {
      const p = new Decimal(String(r.Volume));
      const a = actual.get(key(r.FY, r.Charge)) ?? p;
      const f = portion(p, a);
      washed.set(r, { p, a, set: f !== null, volume: f === null ? ZERO : a.minus(p).times(f) });
    }
  } else {
    const groups = new Map<string, Table["rows"]>();
    for (const r of rows) groups.set(key(r.Period, r.Charge), [...(groups.get(key(r.Period, r.Charge)) ?? []), r]);
    for (const g of groups.values()) {
      const each = g.map((r) => {
        const p = new Decimal(String(r.Volume));
        return { r, p, a: actual.get(key(r.FY, r.Charge)) ?? p };
      });
      const f = portion(each.reduce((s, x) => s.plus(x.p), ZERO), each.reduce((s, x) => s.plus(x.a), ZERO));
      for (const x of each) washed.set(x.r, { p: x.p, a: x.a, set: f !== null, volume: f === null ? ZERO : x.a.minus(x.p).times(f) });
    }
  }
  return rows.map((r) => {
    const w = washed.get(r)!;
    const difference = new Decimal(String(r.Price)).times(w.volume).dividedBy(THOUSAND);
    return { period: String(r.Period), fy: String(r.FY), charge: String(r.Charge), item: null, priced: w.p.toString(), outturn: w.a.toString(), set: w.set, difference, kept: difference };
  });
}

/**
 * The agreement lines of one rule for one pair (CALC-AGREE-003): each year and charge of the base the rule covers, the
 * revenue this version gives up to its airline agreements (airline_agreements Gap, summed over airlines), as a
 * recovery (a negative difference). Without agreements, or with no gap, nothing is washed up.
 */
function agreementLines(rule: WashupRule, base: Table["rows"], agreements: Table | undefined, outturn: string): Line[] {
  const gap = new Map<string, { gap: Decimal; published: Decimal; agreed: Decimal }>();
  for (const r of agreements?.rows ?? []) {
    if (String(r.Version) !== outturn) continue;
    const k = key(r.FY, r.Charge);
    const g = gap.get(k) ?? { gap: ZERO, published: ZERO, agreed: ZERO };
    gap.set(k, { gap: g.gap.plus(String(r.Gap)), published: g.published.plus(String(r["Published revenue"])), agreed: g.agreed.plus(String(r["Agreed revenue"])) });
  }
  const covered = (r: Table["rows"][number]) => rule.charges === null || [r.Charge, r.Recovers, r.Basis].some((v) => v !== null && v !== undefined && rule.charges!.includes(String(v).toLowerCase()));
  const way = (diff: Decimal) => !diff.isZero() && (rule.direction === "Both" || (rule.direction === "Refunds only" ? diff.isPositive() : diff.isNegative()));
  return base.filter(covered).flatMap((r) => {
    const g = gap.get(key(r.FY, r.Charge));
    if (!g) return [];
    const difference = g.gap.negated();
    const set = way(difference);
    return [{ period: String(r.Period), fy: String(r.FY), charge: String(r.Charge), item: null, priced: g.published.toString(), outturn: g.agreed.toString(), set, difference, kept: set ? difference : ZERO }];
  });
}

/** What every pair and rule with one base version shares. */
interface SharedBase {
  /** The node's inputs, only the base's own rows. */
  inputs: NodeInputs;
  existing: Table;
  kept: KeptRolls;
  /** Revenue re-run with one project moved, by the project and its move. */
  revenue: Map<string, Map<string, Decimal>>;
}

/**
 * The inputs with only one version's rows (and rows of no version) in the large tables, as a re-run prices that
 * version alone and would pass over the others every time.
 */
function inputsOf(inputs: NodeInputs, version: string): NodeInputs {
  const nodes: Record<string, Table> = { ...inputs.nodes };
  for (const id of [CAPEX, ALLOCATION, allocatedId("opex"), allocatedId("other_revenue"), CHARGE_VOLUMES]) {
    const t = nodes[id];
    if (t) nodes[id] = { ...t, rows: t.rows.filter((r) => r.Version === null || r.Version === undefined || String(r.Version) === version) };
  }
  return { ...inputs, nodes };
}

/** The capex lines of one rule for one pair, one set per qualifying project (CALC-WASHUPS-004). */
function capexLines(rule: WashupRule, inputs: NodeInputs, base: Table["rows"], outturn: string, priced: string, pastPrices: boolean, carry: (period: string, fy: string) => Decimal, bases: Map<string, SharedBase>): Line[] {
  const { nodes, settings } = inputs;
  const basis = rule.input === "Capex timing" ? "Timing" : rule.input === "Capex amount" ? "Amount" : "Timing and amount";
  const moves = projectMovesWith(nodes[CAPEX]!, priced, outturn, intSetting(settings, "yearEndMonth"), {
    threshold: rule.smallest,
    minimum: rule.minimumMove,
    excluded: new Set(rule.leaveOut),
    included: rule.capexGroups === null ? null : new Set(rule.capexGroups),
    basis,
    trigger: rule.trigger,
    envelope: rule.envelope,
  }).filter((m) => m.status === "Washed up");
  if (!moves.length) return [];
  // Every pair and rule with this base shares its existing assets and the plan lines nobody moves.
  let shared = bases.get(priced);
  if (!shared) {
    const own = inputsOf(inputs, priced);
    bases.set(priced, (shared = { inputs: own, existing: existingTotals(own, priced), kept: keptRolls(), revenue: new Map() }));
  }
  const lines: Line[] = [];
  for (const m of moves) {
    // Two outturns with the same plan move a project the same way: its re-run is made once (ENG-029).
    const edit = editOf(m);
    const editKey = key(m.project, edit.move, edit.scale);
    let revenue = shared.revenue.get(editKey);
    if (!revenue) shared.revenue.set(editKey, (revenue = rerun(shared.inputs, priced, new Map([[m.project, edit]]), pastPrices, shared.existing, shared.kept)));
    const own = base.map((r) => {
      const pricedRevenue = new Decimal(String(r.Revenue));
      const difference = pricedRevenue.minus(revenue.get(JSON.stringify([String(r.FY), String(r.Charge)])) ?? ZERO);
      return { period: String(r.Period), fy: String(r.FY), charge: String(r.Charge), item: m.project, priced: m.amount.toString(), outturn: m.outturnAmount.toString(), set: true, difference, kept: difference };
    });
    // Direction by project and period: its carried total decides.
    if (rule.direction !== "Both") {
      const totals = new Map<string, Decimal>();
      for (const l of own) totals.set(l.period, (totals.get(l.period) ?? ZERO).plus(l.difference.times(carry(l.period, l.fy))));
      for (const l of own) {
        const t = totals.get(l.period)!;
        const keep = rule.direction === "Refunds only" ? t.isPositive() : t.isNegative();
        if (!keep) l.kept = ZERO;
      }
    }
    lines.push(...own);
  }
  return lines;
}

/** Carry factors for a version's periods at the rule's rate (CALC-WASHUPS-005), and each period's years. */
function carryOf(base: Table["rows"], rate: (fy: string) => Decimal) {
  const periods = new Map<string, string[]>();
  for (const r of base) {
    const years = periods.get(String(r.Period)) ?? [];
    if (!years.includes(String(r.FY))) years.push(String(r.FY));
    periods.set(String(r.Period), years);
  }
  const factor = new Map<string, Decimal>();
  for (const [period, years] of periods) {
    years.sort();
    let later = ONE;
    for (const fy of [...years].reverse()) {
      const growth = ONE.plus(rate(fy));
      factor.set(key(period, fy), growth.pow(HALF).times(later));
      later = later.times(growth);
    }
  }
  return { factor: (period: string, fy: string) => factor.get(key(period, fy))!, periods };
}

const yearOf = (fy: string) => Number(fy.slice(2));

/**
 * A version's tax rate in a year (blank: 0); a year past the parameters takes the last year's rate, so an amount paid
 * after the model years is grossed up as the last year was.
 */
export function taxRateOf(params: ReturnType<typeof parameterLookup>, version: string, fy: string): Decimal {
  for (let y = yearOf(fy); y >= yearOf(fy) - 50; y--) {
    const t = params.get(version, fyLabel(y), "Tax rate");
    if (t !== undefined) return t;
  }
  return ZERO;
}

/** The washups rows: every rule, every pair it applies to. */
export function washupsTable(inputs: NodeInputs, pastPrices: boolean): Table {
  const { datasets, nodes } = inputs;
  const rules = washupRules(datasets[WASHUPS]);
  const prices = nodes[MODEL_PRICES]!;
  const pricedVersions = [...new Set(prices.rows.map((r) => String(r.Version)))];
  const pairs = comparisonBases(datasets.versions!, pricedVersions);
  const params = parameterLookup(nodes[PARAMS]!);
  const rows: Table["rows"] = [];
  const bases = new Map<string, SharedBase>();
  for (const rule of rules) {
    for (const [outturn, priced] of pairs) {
      if (!appliesTo(rule, outturn)) continue;
      const base = prices.rows.filter((r) => String(r.Version) === priced);
      // The price solve's discounting (CALC-CARRY-001): each period's first-year WACC, unless the rule sets a Rate.
      const firstOf = new Map<string, string>();
      for (const r of base) {
        const p = String(r.Period);
        const f = firstOf.get(p);
        if (!f || String(r.FY) < f) firstOf.set(p, String(r.FY));
      }
      const periodOf = new Map(base.map((r) => [String(r.FY), String(r.Period)]));
      const rate = (fy: string) => rule.rate ?? params.need(priced, firstOf.get(periodOf.get(fy) ?? "") ?? fy, "WACC");
      const { factor, periods } = carryOf(base, rate);
      // After tax, value neutral (CALC-CARRY-001): an amount washed up in one year is worth (1 - its tax rate) after
      // tax, and is grossed up by the tax rate of the year it is due.
      const keep = (fy: string) => ONE.minus(taxRateOf(params, outturn, fy));
      const lines = rule.input === "Airline agreements" ? agreementLines(rule, base, nodes[AIRLINE_AGREEMENTS], outturn) : isVolume(rule) ? volumeLines(rule, base, nodes[CHARGE_VOLUMES]!, outturn) : capexLines(rule, inputs, base, outturn, priced, pastPrices, factor, bases);
      // Share (a recovery may take its own, CALC-WASHUPS-008), then the period limits on the carried total.
      const shareOf = (kept: Decimal) => (kept.isNegative() && rule.shareDown !== null ? rule.shareDown : rule.share);
      const limit = new Map<string, { scale: Decimal; note: string }>();
      for (const period of periods.keys()) {
        const total = lines.filter((l) => l.period === period).reduce((s, l) => s.plus(l.kept.times(shareOf(l.kept)).times(factor(period, l.fy))), ZERO);
        const below = rule.deMinimis !== null && !total.abs().gt(rule.deMinimis);
        const capped = !below && rule.cap !== null && total.abs().gt(rule.cap);
        limit.set(period, below ? { scale: ZERO, note: "Below de minimis" } : capped ? { scale: rule.cap!.dividedBy(total.abs()), note: "Capped" } : { scale: ONE, note: "None" });
      }
      for (const l of lines) {
        const lim = limit.get(l.period)!;
        const washedUp = l.kept.times(shareOf(l.kept)).times(lim.scale);
        const f = factor(l.period, l.fy);
        const years = periods.get(l.period)!;
        const due = fyLabel(yearOf(years[years.length - 1]!) + 1);
        const taxFactor = keep(l.fy).dividedBy(keep(due));
        const carried = washedUp.times(f).times(taxFactor);
        rows.push({
          "Wash-up": rule.name,
          Input: rule.input,
          Version: outturn,
          "Base version": priced,
          Period: l.period,
          FY: l.fy,
          Charge: l.charge,
          Project: l.item,
          Priced: l.priced,
          Outturn: l.outturn,
          Triggered: l.set ? "Yes" : "No",
          Difference: l.difference.toString(),
          Share: shareOf(l.kept).toString(),
          "Washed up": washedUp.toString(),
          Rate: rate(l.fy).toString(),
          "Carry factor": f.toString(),
          "Tax factor": taxFactor.toString(),
          "Carried to next period": carried.toString(),
          "Due from": due,
          Limit: lim.note,
          Paid: rule.paid,
          Direction: carried.isZero() ? "None" : carried.isPositive() ? "Refund" : "Recover",
        });
      }
    }
  }
  const money = (name: string) => ({ name, role: "fact" as const, type: "decimal" as const, unit: "$000" });
  const none = { kind: "none" as const };
  return {
    name: WASHUPS_NODE,
    columns: [
      { name: "Wash-up", role: "dimension", type: "string" },
      { name: "Input", role: "attribute", type: "string" },
      { name: "Version", role: "dimension", type: "string" },
      { name: "Base version", role: "attribute", type: "string" },
      { name: "Period", role: "dimension", type: "string" },
      { name: "FY", role: "dimension", type: "string" },
      { name: "Charge", role: "dimension", type: "string" },
      { name: "Project", role: "dimension", type: "string" },
      { name: "Priced", role: "fact", type: "decimal", unit: "volume or $ thousands", aggregation: none },
      { name: "Outturn", role: "fact", type: "decimal", unit: "volume or $ thousands", aggregation: none },
      { name: "Triggered", role: "attribute", type: "string" },
      money("Difference"),
      { name: "Share", role: "fact", type: "decimal", unit: "share", aggregation: none },
      money("Washed up"),
      { name: "Rate", role: "fact", type: "decimal", unit: "rate", aggregation: none },
      { name: "Carry factor", role: "fact", type: "decimal", unit: "factor", aggregation: none },
      { name: "Tax factor", role: "fact", type: "decimal", unit: "factor", aggregation: none },
      money("Carried to next period"),
      { name: "Due from", role: "attribute", type: "string" },
      { name: "Limit", role: "attribute", type: "string" },
      { name: "Paid", role: "attribute", type: "string" },
      { name: "Direction", role: "attribute", type: "string" },
    ],
    rows,
  };
}

/**
 * The payments (CALC-WASHUPS-006), by wash-up, version, period washed up, charge and the year paid:
 *   Start of next period  one payment in the first year of the next period: the carried total
 *   Over next period      n equal payments, one in each year of the next period (its length in the base's prices,
 *                         else the washed period's), each mid-year, worth the carried total at the period's start at
 *                         the rate of the washed period's last year: payment = carried / sum over t of (1 + r)^-(t - 0.5)
 *   Each year             each year's washed-up amount paid mid the following year: washed up x (1 + r of its year)
 * Price change = - payment x 1000 / this version's charge volume in the year paid ($ per unit; a refund lowers the
 * price), blank where there is no volume (past the forecast).
 */
export function washupPayments(washups: Table, volumes: Table, prices: Table, params: ReturnType<typeof parameterLookup>): Table {
  const keep = (version: unknown, fy: string) => ONE.minus(taxRateOf(params, String(version), fy));
  const volume = new Map<string, Decimal>();
  for (const r of volumes.rows) volume.set(key(r.Version, r.FY, r.Charge), new Decimal(String(r.Volume)));
  // Each base version's periods: first year to its number of years.
  const periodLength = new Map<string, number>();
  const years = new Map<string, Set<string>>();
  for (const r of prices.rows) {
    const k = key(r.Version, r.Period);
    years.set(k, (years.get(k) ?? new Set()).add(String(r.FY)));
  }
  for (const [k, ys] of years) {
    const [version] = JSON.parse(k) as string[];
    const first = [...ys].sort()[0]!;
    periodLength.set(key(version, first), ys.size);
  }
  const sums = new Map<string, { row: Table["rows"][number]; fy: string; payment: Decimal }>();
  const add = (r: Table["rows"][number], fy: string, payment: Decimal) => {
    const k = key(r["Wash-up"], r.Version, r.Period, r.Charge, fy);
    const s = sums.get(k);
    sums.set(k, { row: s?.row ?? r, fy, payment: (s?.payment ?? ZERO).plus(payment) });
  };
  // Group the washed rows by wash-up, version, period and charge.
  const groups = new Map<string, Table["rows"]>();
  for (const r of washups.rows) {
    const k = key(r["Wash-up"], r.Version, r.Period, r.Charge);
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  for (const g of groups.values()) {
    const first = g[0]!;
    const paid = String(first.Paid);
    const carried = g.reduce((s, r) => s.plus(String(r["Carried to next period"])), ZERO);
    const due = String(first["Due from"]);
    if (paid === "Each year") {
      for (const r of g) {
        const paidIn = fyLabel(yearOf(String(r.FY)) + 1);
        add(r, paidIn, new Decimal(String(r["Washed up"])).times(ONE.plus(String(r.Rate))).times(keep(r.Version, String(r.FY))).dividedBy(keep(r.Version, paidIn)));
      }
    } else if (paid === "Over next period") {
      const fys = [...new Set(g.map((r) => String(r.FY)))].sort();
      const n = periodLength.get(key(first["Base version"], due)) ?? fys.length;
      const last = g.find((r) => String(r.FY) === fys[fys.length - 1])!;
      const growth = ONE.plus(String(last.Rate));
      let annuity = ZERO;
      for (let t = 1; t <= n; t++) annuity = annuity.plus(ONE.dividedBy(growth.pow(new Decimal(t).minus(HALF))));
      // Equal after-tax amounts, each grossed up by its own year's tax rate.
      const afterTax = carried.times(keep(first.Version, due)).dividedBy(annuity);
      for (let t = 0; t < n; t++) add(first, fyLabel(yearOf(due) + t), afterTax.dividedBy(keep(first.Version, fyLabel(yearOf(due) + t))));
    } else {
      add(first, due, carried);
    }
  }
  const rows: Table["rows"] = [...sums.values()].map(({ row, fy, payment }) => {
    const v = volume.get(key(row.Version, fy, row.Charge));
    return {
      "Wash-up": String(row["Wash-up"]),
      Input: String(row.Input),
      Version: String(row.Version),
      "Base version": String(row["Base version"]),
      Period: String(row.Period),
      Charge: String(row.Charge),
      FY: fy,
      Paid: String(row.Paid),
      Payment: payment.toString(),
      Volume: v ? v.toString() : null,
      "Price change": v && !v.isZero() ? payment.negated().times(THOUSAND).dividedBy(v).toString() : null,
    };
  });
  return {
    name: WASHUP_PAYMENTS,
    columns: [
      { name: "Wash-up", role: "dimension", type: "string" },
      { name: "Input", role: "attribute", type: "string" },
      { name: "Version", role: "dimension", type: "string" },
      { name: "Base version", role: "attribute", type: "string" },
      { name: "Period", role: "dimension", type: "string" },
      { name: "Charge", role: "dimension", type: "string" },
      { name: "FY", role: "dimension", type: "string" },
      { name: "Paid", role: "attribute", type: "string" },
      { name: "Payment", role: "fact", type: "decimal", unit: "$000" },
      { name: "Volume", role: "fact", type: "decimal", unit: "by basis", aggregation: { kind: "none" } },
      { name: "Price change", role: "fact", type: "decimal", unit: "$ per unit of basis", aggregation: { kind: "none" } },
    ],
    rows,
  };
}

/** The washups node, reading what the capex re-runs need as `washup` does. */
export function makeWashupsNode(pastPrices: boolean, otherRevenue = false, interestRates = false, escalators = false, revaluations = false, disposals = false, agreements = false): CalcNode {
  return {
    id: WASHUPS_NODE,
    version: 5,
    reads: {
      datasets: ["charges", "versions", WASHUPS, ...(revaluations ? [REVALUATIONS] : []), ...(disposals ? [DISPOSALS] : [])],
      settings: ["firstFY", "lastFY", "priceEscalation", "firstYearDepreciation", "yearEndMonth", ...TIMING_SETTINGS],
      optionalSettings: [...TIMING_EARLIER, "firstYearDepreciationEarlier", REVALUATION_ESCALATOR],
      nodes: [
        inputNodeId("assets"),
        inputNodeId("asset_classes"),
        CAPEX,
        PARAMS,
        ASSET_ROLL,
        ALLOCATION,
        allocatedId("opex"),
        "timegrid",
        CHARGE_VOLUMES,
        PERIODS,
        MODEL_PRICES,
        ...(pastPrices ? [inputNodeId(PAST_PRICES)] : []),
        ...(otherRevenue ? [allocatedId("other_revenue")] : []),
        ...(interestRates ? [inputNodeId(INTEREST_RATES)] : []),
        ...(escalators ? [inputNodeId(ESCALATORS_DATASET)] : []),
        ...(agreements ? [AIRLINE_AGREEMENTS] : []),
      ],
    },
    run(inputs) {
      return washupsTable(inputs, pastPrices);
    },
  };
}

export const washupPaymentsNode: CalcNode = {
  id: WASHUP_PAYMENTS,
  version: 2,
  reads: { datasets: [], settings: [], nodes: [WASHUPS_NODE, CHARGE_VOLUMES, MODEL_PRICES, PARAMS] },
  run({ nodes }) {
    return washupPayments(nodes[WASHUPS_NODE]!, nodes[CHARGE_VOLUMES]!, nodes[MODEL_PRICES]!, parameterLookup(nodes[PARAMS]!));
  },
};
