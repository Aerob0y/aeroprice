/**
 * The carried amount (CALC-CARRY-001 to 003): money owed between years, in one place. For each priced version, charge
 * and model year it brings together what is washed up that year (CALC-WASHUPS-005, before interest), last period's
 * carried amount from the opening position (CALC-OPEN-001), and what is paid into that year's revenue needed: the
 * wash-up payments (CALC-WASHUPS-006) and the opening carried amount. A payment is a refund to airlines when positive,
 * so it is taken off the revenue needed and lowers the price:
 *   Price change              = - Paid x 1000 / the charge's volume that year
 *   Price with carried amount = Price + Price change
 *
 * Conventions (CALC-CARRY-001): what is carried leaves after-tax value unchanged (NPV = 0): an amount is worth (1 - tax
 * rate) after tax in the year it arises, grows at the price solve's WACC (a year in a pricing period takes its period's
 * first-year WACC), and is grossed up by the tax rate of the year it is paid. The opening carried amount is owed at
 * the start of the first model year and paid mid-way through the charge's first priced year. Each wash-up measures one input
 * (capex wash-ups re-run the capital plan only, volume wash-ups price volumes at the compared-with version's prices), so
 * one miss is carried once.
 *
 * `carried_reconciliation` adds it up per version and charge: owed (opening + washed up) + interest = paid in the
 * model years + paid after them.
 */
import type { CalcNode } from "../../contracts/node.js";
import type { Table } from "../../contracts/table.js";
import { Decimal } from "../decimal.js";
import { parameterLookup } from "../parameters.js";
import { fyLabel } from "../time.js";
import { CHARGE_VOLUMES } from "./chargeVolumes.js";
import { inputNodeId } from "./inputs.js";
import { MODEL_PRICES, PRICES } from "./prices.js";
import { taxRateOf, WASHUP_PAYMENTS, WASHUPS_NODE } from "./washups.js";
import { OPENING_POSITION } from "../openingPosition.js";

export { OPENING_POSITION };

export const CARRIED_AMOUNT = "carried_amount";
export const CARRIED_RECONCILIATION = "carried_reconciliation";

const ZERO = new Decimal(0);
const ONE = new Decimal(1);
const HALF = new Decimal("0.5");
const THOUSAND = new Decimal(1000);
const PARAMS = inputNodeId("parameters");
const key = (...parts: unknown[]) => JSON.stringify(parts.map(String));
const has = (v: unknown) => v !== null && v !== undefined && String(v).trim() !== "";
const yearOf = (fy: string) => Number(fy.slice(2));

interface Line {
  version: string;
  charge: string;
  fy: string;
  opening: Decimal;
  washed: Decimal;
  paid: Decimal;
}

/** The opening position's carried amount per version and charge ($000, positive: owed to airlines). */
export function openingCarried(opening: Table | undefined): Map<string, Decimal> {
  const out = new Map<string, Decimal>();
  for (const r of opening?.rows ?? []) {
    if (!has(r["Carried amount"])) continue;
    if (!has(r.Charge)) throw new Error("opening position: a carried amount needs a Charge");
    const k = key(r.Version, r.Charge);
    out.set(k, (out.get(k) ?? ZERO).plus(String(r["Carried amount"])));
  }
  return out;
}

/** The versions marked Outturn (CALC-OUT-001): only their wash-ups are paid into their prices. */
export function outturnVersions(versions: Table | undefined): Set<string> {
  return new Set((versions?.rows ?? []).filter((r) => r.Status === "Outturn").map((r) => String(r.Version)));
}

export function carriedAmount(nodes: Readonly<Record<string, Table | undefined>>, withWashups: boolean, withOpening: boolean, outturns: ReadonlySet<string> = new Set()): { lines: Table; reconciliation: Table } {
  const prices = nodes[MODEL_PRICES]!;
  const params = parameterLookup(nodes[PARAMS]!);
  const volume = new Map<string, Decimal>();
  for (const r of nodes[CHARGE_VOLUMES]?.rows ?? []) if (has(r.Volume)) volume.set(key(r.Version, r.FY, r.Charge), new Decimal(String(r.Volume)));
  // The model's lines: every priced version, charge and year, with its price.
  const lines = new Map<string, Line & { price: unknown; period: unknown; basis: unknown }>();
  const years = new Map<string, string[]>();
  const firstPriced = new Map<string, string>();
  for (const r of prices.rows) {
    const [version, charge, fy] = [String(r.Version), String(r.Charge), String(r.FY)];
    lines.set(key(version, charge, fy), { version, charge, fy, opening: ZERO, washed: ZERO, paid: ZERO, price: r.Price, period: r.Period, basis: r.Basis });
    years.set(version, [...(years.get(version) ?? []), fy]);
    if (has(r.Period)) {
      const f = firstPriced.get(key(version, charge));
      if (!f || fy < f) firstPriced.set(key(version, charge), fy);
    }
  }
  for (const [v, ys] of years) years.set(v, [...new Set(ys)].sort());
  // Each priced year's period's first year, per version and charge.
  const periodFirst = new Map<string, string>();
  const firstOfPeriod = new Map<string, string>();
  for (const r of prices.rows) {
    if (!has(r.Period)) continue;
    const k = key(r.Version, r.Charge, r.Period);
    const f = firstOfPeriod.get(k);
    if (!f || String(r.FY) < f) firstOfPeriod.set(k, String(r.FY));
  }
  for (const r of prices.rows) if (has(r.Period)) periodFirst.set(key(r.Version, r.Charge, r.FY), firstOfPeriod.get(key(r.Version, r.Charge, r.Period))!);
  const rec = new Map<string, { opening: Decimal; washed: Decimal; paidIn: Decimal; paidAfter: Decimal }>();
  const recOf = (version: string, charge: string) => {
    const k = key(version, charge);
    let r = rec.get(k);
    if (!r) rec.set(k, (r = { opening: ZERO, washed: ZERO, paidIn: ZERO, paidAfter: ZERO }));
    return r;
  };
  const pay = (version: string, charge: string, fy: string, amount: Decimal) => {
    const line = lines.get(key(version, charge, fy));
    const r = recOf(version, charge);
    if (line) line.paid = line.paid.plus(amount);
    const last = years.get(version)?.at(-1);
    if (last && fy > last) r.paidAfter = r.paidAfter.plus(amount);
    else r.paidIn = r.paidIn.plus(amount);
  };
  if (withWashups) {
    for (const w of nodes[WASHUPS_NODE]?.rows ?? []) {
      if (!has(w["Washed up"]) || !has(w.Charge) || !outturns.has(String(w.Version))) continue;
      const amount = new Decimal(String(w["Washed up"]));
      const line = lines.get(key(w.Version, w.Charge, w.FY));
      if (line) line.washed = line.washed.plus(amount);
      recOf(String(w.Version), String(w.Charge)).washed = recOf(String(w.Version), String(w.Charge)).washed.plus(amount);
    }
    for (const p of nodes[WASHUP_PAYMENTS]?.rows ?? []) if (outturns.has(String(p.Version))) pay(String(p.Version), String(p.Charge), String(p.FY), new Decimal(String(p.Payment)));
  }
  if (withOpening) {
    for (const [k, amount] of openingCarried(nodes[inputNodeId(OPENING_POSITION)])) {
      const [version, charge] = JSON.parse(k) as [string, string];
      const ys = years.get(version);
      if (!ys) continue;
      if (!lines.has(key(version, charge, ys[0]!))) throw new Error(`opening position: "${charge}" is not a charge priced in ${version}`);
      const first = lines.get(key(version, charge, ys[0]!))!;
      first.opening = first.opening.plus(amount);
      recOf(version, charge).opening = recOf(version, charge).opening.plus(amount);
      const due = firstPriced.get(key(version, charge)) ?? ys[0]!;
      // The price solve's WACC (CALC-CARRY-001): a year in a pricing period takes its period's first-year WACC.
      const wacc = (fy: string) => params.need(version, periodFirst.get(key(version, charge, fy)) ?? fy, "WACC");
      let grown = amount;
      for (let y = yearOf(ys[0]!); y < yearOf(due); y++) grown = grown.times(ONE.plus(wacc(fyLabel(y))));
      grown = grown.times(ONE.plus(wacc(due)).pow(HALF));
      // After tax, value neutral: owed at the first model year's tax rate, paid at the due year's.
      const keep = (fy: string) => ONE.minus(taxRateOf(params, version, fy));
      pay(version, charge, due, grown.times(keep(ys[0]!)).dividedBy(keep(due)));
    }
  }
  const rows: Table["rows"] = [...lines.values()]
    .sort((a, b) => a.version.localeCompare(b.version) || a.charge.localeCompare(b.charge) || a.fy.localeCompare(b.fy))
    .map((l) => {
      const v = volume.get(key(l.version, l.fy, l.charge));
      const change = l.paid.isZero() ? ZERO : v && !v.isZero() ? l.paid.negated().times(THOUSAND).dividedBy(v) : null;
      return {
        Version: l.version,
        Charge: l.charge,
        FY: l.fy,
        Period: has(l.period) ? String(l.period) : null,
        Basis: has(l.basis) ? String(l.basis) : null,
        "Opening position": l.opening.toString(),
        "Washed up": l.washed.toString(),
        Paid: l.paid.toString(),
        Price: has(l.price) ? String(l.price) : null,
        "Price change": change ? change.toString() : null,
        "Price with carried amount": has(l.price) && change ? new Decimal(String(l.price)).plus(change).toString() : has(l.price) ? String(l.price) : null,
      };
    });
  const money = (name: string) => ({ name, role: "fact" as const, type: "decimal" as const, unit: "$000" });
  const perUnit = (name: string) => ({ name, role: "fact" as const, type: "decimal" as const, unit: "$ per unit of basis", aggregation: { kind: "none" as const } });
  const recRows: Table["rows"] = [...rec.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, r]) => {
    const [version, charge] = JSON.parse(k) as [string, string];
    const owed = r.opening.plus(r.washed);
    const interest = r.paidIn.plus(r.paidAfter).minus(owed);
    return { Version: version, Charge: charge, "Opening position": r.opening.toString(), "Washed up": r.washed.toString(), Interest: interest.toString(), "Paid in the model years": r.paidIn.toString(), "Paid after the model years": r.paidAfter.toString() };
  });
  return {
    lines: {
      name: CARRIED_AMOUNT,
      columns: [
        { name: "Version", role: "dimension", type: "string" },
        { name: "Charge", role: "dimension", type: "string" },
        { name: "FY", role: "dimension", type: "string" },
        { name: "Period", role: "attribute", type: "string" },
        { name: "Basis", role: "attribute", type: "string" },
        money("Opening position"),
        money("Washed up"),
        money("Paid"),
        perUnit("Price"),
        perUnit("Price change"),
        perUnit("Price with carried amount"),
      ],
      rows,
    },
    reconciliation: {
      name: CARRIED_RECONCILIATION,
      columns: [
        { name: "Version", role: "dimension", type: "string" },
        { name: "Charge", role: "dimension", type: "string" },
        money("Opening position"),
        money("Washed up"),
        money("Interest"),
        money("Paid in the model years"),
        money("Paid after the model years"),
      ],
      rows: recRows,
    },
  };
}

/** The carried amount by version, charge and year (CALC-CARRY-002), when there are wash-ups or an opening position. */
export function makeCarriedAmountNode(withWashups: boolean, withOpening: boolean): CalcNode {
  return {
    id: CARRIED_AMOUNT,
    version: 3,
    reads: { datasets: withWashups ? ["versions"] : [], settings: [], nodes: [MODEL_PRICES, CHARGE_VOLUMES, PARAMS, ...(withWashups ? [WASHUPS_NODE, WASHUP_PAYMENTS] : []), ...(withOpening ? [inputNodeId(OPENING_POSITION)] : [])] },
    run({ datasets, nodes }) {
      return carriedAmount(nodes, withWashups, withOpening, outturnVersions(datasets.versions)).lines;
    },
  };
}

/** The carried amount added up per version and charge (CALC-CARRY-003). */
export function makeCarriedReconciliationNode(withWashups: boolean, withOpening: boolean): CalcNode {
  return {
    id: CARRIED_RECONCILIATION,
    version: 3,
    reads: { datasets: withWashups ? ["versions"] : [], settings: [], nodes: [MODEL_PRICES, CHARGE_VOLUMES, PARAMS, ...(withWashups ? [WASHUPS_NODE, WASHUP_PAYMENTS] : []), ...(withOpening ? [inputNodeId(OPENING_POSITION)] : [])] },
    run({ datasets, nodes }) {
      return carriedAmount(nodes, withWashups, withOpening, outturnVersions(datasets.versions)).reconciliation;
    },
  };
}

/**
 * The prices as charged (CALC-CARRY-004): the model prices with each year's carried amount paid into them. A row with
 * a payment takes Price with carried amount and Revenue - Paid; every row keeps the model's Price as "Model price" and
 * the payment as "Carried amount" (0 without one). Without wash-ups or an opening position it is the model prices.
 */
export function makeChargedPricesNode(withCarry: boolean): CalcNode {
  return {
    id: PRICES,
    version: 1,
    reads: { datasets: [], settings: [], nodes: [MODEL_PRICES, ...(withCarry ? [CARRIED_AMOUNT] : [])] },
    run({ nodes }) {
      const model = nodes[MODEL_PRICES]!;
      const carried = new Map<string, Table["rows"][number]>();
      for (const c of (withCarry ? nodes[CARRIED_AMOUNT]?.rows : undefined) ?? []) carried.set(key(c.Version, c.Charge, c.FY), c);
      const rows: Table["rows"] = model.rows.map((r) => {
        const c = carried.get(key(r.Version, r.Charge, r.FY));
        const paid = c && has(c.Paid) ? new Decimal(String(c.Paid)) : ZERO;
        const out: Table["rows"][number] = { ...r, "Model price": r.Price ?? null, "Carried amount": paid.toString() };
        if (paid.isZero()) return out;
        return { ...out, Price: c!["Price with carried amount"] ?? r.Price ?? null, Revenue: has(r.Revenue) ? new Decimal(String(r.Revenue)).minus(paid).toString() : (r.Revenue ?? null) };
      });
      const at = model.columns.findIndex((col) => col.name === "Price");
      const columns = [...model.columns];
      columns.splice(at + 1, 0, { name: "Model price", role: "fact", type: "decimal", unit: "$ per unit of basis", aggregation: { kind: "none" } }, { name: "Carried amount", role: "fact", type: "decimal", unit: "$000", aggregation: { kind: "sum" } });
      return { name: PRICES, columns, rows };
    },
  };
}
