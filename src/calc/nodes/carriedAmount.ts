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

/** The price movement control's parameters (CALC-CAP-001). */
export const CAP_X = "Price cap: X";
export const CAP_MAX = "Price cap: yearly maximum";
/** Deferral (CALC-DEFER-001): the share of a year's rise held back, dated to the years it applies. */
export const DEFER = "Defer rise: share";

/**
 * The prices as charged (CALC-CARRY-004): the model prices with each year's carried amount paid into them. A row with
 * a payment takes Price with carried amount and Revenue - Paid; every row keeps the model's Price as "Model price" and
 * the payment as "Carried amount" (0 without one). Without wash-ups or an opening position it is the model prices.
 *
 * The price movement control (CALC-CAP-001): where a version sets `Price cap: X`, a priced year's charge may rise from
 * the year before by at most CPI + X (and by at most `Price cap: yearly maximum` when set). What the cap holds back is
 * owed to the airport: it is carried after tax at the price solve's WACC (CALC-CARRY-001) and added to the next year's
 * revenue needed, again under the cap; what is still owed after the last year is the Closing balance.
 * A deferral (CALC-DEFER-001) holds back `Defer rise: share` of a year's rise the same way.
 */
export function makeChargedPricesNode(withCarry: boolean): CalcNode {
  return {
    id: PRICES,
    version: 3,
    reads: { datasets: [], settings: [], nodes: [MODEL_PRICES, CHARGE_VOLUMES, PARAMS, ...(withCarry ? [CARRIED_AMOUNT] : [])] },
    run({ nodes }) {
      const model = nodes[MODEL_PRICES]!;
      const params = parameterLookup(nodes[PARAMS]!);
      const volume = new Map<string, Decimal>();
      for (const r of nodes[CHARGE_VOLUMES]?.rows ?? []) if (has(r.Volume)) volume.set(key(r.Version, r.FY, r.Charge), new Decimal(String(r.Volume)));
      const carried = new Map<string, Table["rows"][number]>();
      for (const c of (withCarry ? nodes[CARRIED_AMOUNT]?.rows : undefined) ?? []) carried.set(key(c.Version, c.Charge, c.FY), c);
      const capped = (version: string, fy: string) => params.get(version, fy, CAP_X) !== undefined;
      const deferred = (version: string, fy: string) => params.get(version, fy, DEFER);
      // Each period's first year, for the price solve's WACC.
      const firstOf = new Map<string, string>();
      for (const r of model.rows) {
        if (!has(r.Period)) continue;
        const k = key(r.Version, r.Charge, r.Period);
        const f = firstOf.get(k);
        if (!f || String(r.FY) < f) firstOf.set(k, String(r.FY));
      }
      const out = new Map<Table["rows"][number], Table["rows"][number]>();
      const groups = new Map<string, Table["rows"]>();
      for (const r of model.rows) groups.set(key(r.Version, r.Charge), [...(groups.get(key(r.Version, r.Charge)) ?? []), r]);
      for (const g of groups.values()) {
        const version = String(g[0]!.Version);
        const sorted = [...g].sort((a, b) => String(a.FY).localeCompare(String(b.FY)));
        let owed = ZERO; // held back by the cap, owed to the airport ($000, revenue terms of the year)
        let prevPrice: Decimal | null = null;
        let prevFy: string | null = null;
        const anyCap = sorted.some((r) => capped(version, String(r.FY)) || deferred(version, String(r.FY)) !== undefined);
        sorted.forEach((r, i) => {
          const fy = String(r.FY);
          const c = carried.get(key(r.Version, r.Charge, r.FY));
          const paid = c && has(c.Paid) ? new Decimal(String(c.Paid)) : ZERO;
          let row: Table["rows"][number] = { ...r, "Model price": r.Price ?? null, "Carried amount": paid.toString() };
          if (!paid.isZero()) row = { ...row, Price: c!["Price with carried amount"] ?? r.Price ?? null, Revenue: has(r.Revenue) ? new Decimal(String(r.Revenue)).minus(paid).toString() : (r.Revenue ?? null) };
          if (anyCap) {
            // Grow what is owed from the year before: one year at the price solve's WACC, after tax.
            if (!owed.isZero() && prevFy !== null) {
              const wFy = has(sorted[i - 1]!.Period) ? (firstOf.get(key(r.Version, r.Charge, sorted[i - 1]!.Period)) ?? prevFy) : prevFy;
              owed = owed.times(ONE.plus(params.need(version, wFy, "WACC"))).times(ONE.minus(taxRateOf(params, version, prevFy))).dividedBy(ONE.minus(taxRateOf(params, version, fy)));
            }
            const v = volume.get(key(r.Version, fy, r.Charge));
            const price = has(row.Price) ? new Decimal(String(row.Price)) : null;
            let heldBack = ZERO;
            if (price !== null && v && !v.isZero()) {
              const want = price.plus(owed.times(THOUSAND).dividedBy(v));
              let charged = want;
              if (capped(version, fy) && prevPrice !== null && has(r.Period)) {
                const rise = (params.get(version, fy, "CPI") ?? ZERO).plus(params.get(version, fy, CAP_X)!);
                let cap = prevPrice.times(ONE.plus(rise));
                const max = params.get(version, fy, CAP_MAX);
                if (max !== undefined) cap = Decimal.min(cap, prevPrice.times(ONE.plus(max)));
                charged = Decimal.min(want, cap);
              }
              // A deferral holds back its share of the rise on the year before (CALC-DEFER-001).
              const defer = deferred(version, fy);
              if (defer !== undefined && prevPrice !== null && has(r.Period) && charged.gt(prevPrice)) {
                if (defer.lt(0) || defer.gt(1)) throw new Error(`parameters: ${DEFER} must be between 0 and 1, got ${defer.toString()} (${version}, ${fy})`);
                charged = prevPrice.plus(charged.minus(prevPrice).times(ONE.minus(defer)));
              }
              heldBack = want.minus(charged).times(v).dividedBy(THOUSAND);
              const recovered = owed.minus(heldBack);
              owed = heldBack;
              row = { ...row, Price: charged.toString(), Revenue: has(row.Revenue) ? new Decimal(String(row.Revenue)).plus(recovered).toString() : (row.Revenue ?? null) };
              prevPrice = charged;
            } else prevPrice = price;
            row = { ...row, "Held back": heldBack.toString(), "Owed to the airport": owed.toString() };
          }
          prevFy = fy;
          out.set(r, row);
        });
      }
      const rows: Table["rows"] = model.rows.map((r) => out.get(r)!);
      const capCols = rows.some((r) => "Held back" in r);
      if (capCols) for (const r of rows) if (!("Held back" in r)) Object.assign(r, { "Held back": null, "Owed to the airport": null });
      const at = model.columns.findIndex((col) => col.name === "Price");
      const columns = [...model.columns];
      columns.splice(at + 1, 0, { name: "Model price", role: "fact", type: "decimal", unit: "$ per unit of basis", aggregation: { kind: "none" } }, { name: "Carried amount", role: "fact", type: "decimal", unit: "$000", aggregation: { kind: "sum" } });
      if (capCols) columns.push({ name: "Held back", role: "fact", type: "decimal", unit: "$000", aggregation: { kind: "sum" } }, { name: "Owed to the airport", role: "fact", type: "decimal", unit: "$000", aggregation: { kind: "snapshot", period: "FY" } });
      return { name: PRICES, columns, rows };
    },
  };
}

export const VALUE_CHECK = "value_check";

/**
 * Every mechanism's carried amount and the value check (CALC-VALUE-001), per priced version and charge: the wash-ups
 * and opening position paid back through prices, what the price cap and deferral held back, the revenue they moved,
 * what is still owed to the airport after the last year, and Value left: the after-tax value, at the start
 * of the first year, of the change in revenue the cap and deferral made plus what is still owed, which is zero when
 * they are neutral, so the price path is neutral if the closing balance is recovered.
 */
export const valueCheckNode: CalcNode = {
  id: VALUE_CHECK,
  version: 1,
  reads: { datasets: [], settings: [], nodes: [PRICES, PARAMS] },
  run({ nodes }) {
    const prices = nodes[PRICES]!;
    const params = parameterLookup(nodes[PARAMS]!);
    const groups = new Map<string, Table["rows"]>();
    for (const r of prices.rows) groups.set(key(r.Version, r.Charge), [...(groups.get(key(r.Version, r.Charge)) ?? []), r]);
    const d = (v: unknown) => (has(v) ? new Decimal(String(v)) : ZERO);
    const rows: Table["rows"] = [];
    for (const g of groups.values()) {
      const version = String(g[0]!.Version);
      const sorted = [...g].sort((a, b) => String(a.FY).localeCompare(String(b.FY)));
      const firstOf = new Map<string, string>();
      for (const r of sorted) if (has(r.Period) && !firstOf.has(String(r.Period))) firstOf.set(String(r.Period), String(r.FY));
      let carried = ZERO;
      let held = ZERO;
      let moved = ZERO;
      let value = ZERO;
      let df = ONE;
      sorted.forEach((r, i) => {
        const fy = String(r.FY);
        if (i > 0) {
          const prev = sorted[i - 1]!;
          const wFy = has(prev.Period) ? firstOf.get(String(prev.Period))! : String(prev.FY);
          df = df.times(ONE.minus(taxRateOf(params, version, fy))).dividedBy(ONE.plus(params.need(version, wFy, "WACC")).times(ONE.minus(taxRateOf(params, version, String(prev.FY)))));
        }
        const paid = d(r["Carried amount"]);
        carried = carried.plus(paid);
        held = held.plus(d(r["Held back"]));
        // The change the cap and deferral made: (charged price - model price) x volume, plus the carried payment.
        const model = d(r["Model price"]);
        const vol = has(r.Volume) ? d(r.Volume) : null;
        const capChange = vol && has(r["Held back"]) ? d(r.Price).minus(model).times(vol).dividedBy(THOUSAND).plus(paid) : ZERO;
        moved = moved.plus(capChange);
        value = value.plus(capChange.times(df));
        if (i === sorted.length - 1) value = value.plus(d(r["Owed to the airport"]).times(df));
      });
      const last = sorted.at(-1)!;
      rows.push({
        Version: version,
        Charge: String(last.Charge),
        "Wash-ups and opening paid back": carried.toString(),
        "Held back": held.toString(),
        "Owed at the end": d(last["Owed to the airport"]).toString(),
        "Revenue moved": moved.toString(),
        "Value left": value.toString(),
      });
    }
    const money = (name: string) => ({ name, role: "fact" as const, type: "decimal" as const, unit: "$000" });
    return {
      name: VALUE_CHECK,
      columns: [
        { name: "Version", role: "dimension", type: "string" },
        { name: "Charge", role: "dimension", type: "string" },
        money("Wash-ups and opening paid back"),
        money("Held back"),
        money("Owed at the end"),
        money("Revenue moved"),
        money("Value left"),
      ],
      rows,
    };
  },
};
