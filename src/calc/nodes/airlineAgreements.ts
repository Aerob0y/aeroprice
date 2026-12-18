/**
 * Airline agreements (spec CALC-AGREE, issue #259). The optional `airline_agreements` dataset lists prices agreed
 * with an airline below the published price, one row per airline and charge:
 *
 *   Airline, Charge, From, To, Agreed price | Discount
 *
 * From and To are financial years (FY2027 or 2027), both included, blank for open-ended; Agreed price is $ per unit
 * of the charge's basis, Discount a share off the published price (10% or 0.1). Exactly one of the two is given.
 *
 * Node "airline_agreements", for every priced version, year and charge of `model_prices` an agreement covers:
 *
 *   Volume            = the airline's volume of the charge (traffic matched as in `airline_charges`, CALC-AIR)
 *   Published revenue = Price x Volume / 1000                     ($000)
 *   Agreed price      = Agreed price, or Price x (1 - Discount)
 *   Agreed revenue    = Agreed price x Volume / 1000
 *   Gap               = Published revenue - Agreed revenue      (revenue given up; positive when below)
 *
 * Prices are solved as before: the agreements change no price (Michael, 2026-12-17). The gap is under-recovery,
 * which a `washups` row with Input "Airline agreements" may choose to recover (CALC-AGREE-003). It reads the model's
 * prices, not the prices as charged, so a wash-up of the gap does not feed back into itself.
 */
import type { CalcNode } from "../../contracts/node.js";
import type { Table } from "../../contracts/table.js";
import { Decimal } from "../decimal.js";
import { AIRLINE, NO_AIRLINE } from "./airlineCharges.js";
import { chargeFilters } from "./chargeVolumes.js";
import { inputNodeId } from "./inputs.js";
import { MODEL_PRICES } from "./prices.js";

export const AIRLINE_AGREEMENTS = "airline_agreements";
const ZERO = new Decimal(0);
const ONE = new Decimal(1);
const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

export interface Agreement {
  airline: string;
  charge: string;
  from: number | null;
  to: number | null;
  price: Decimal | null;
  discount: Decimal | null;
}

/** CALC-AGREE-001: the agreements of the dataset, checked. */
export function agreementsOf(table: Table | undefined, charges: ReadonlySet<string>): Agreement[] {
  const out: Agreement[] = [];
  (table?.rows ?? []).forEach((r, i) => {
    const where = `airline_agreements row ${i + 2}`;
    const airline = text(r.Airline), charge = text(r.Charge);
    if (airline === "" || charge === "") throw new Error(`${where}: give the Airline and the Charge`);
    if (!charges.has(charge)) throw new Error(`${where}: ${charge} is not a charge in the charges file`);
    const year = (col: string) => {
      const t = text(r[col]);
      if (t === "") return null;
      const m = /^(?:FY)?(\d{4})$/i.exec(t);
      if (!m) throw new Error(`${where}: ${col} ${t} should be a financial year such as FY2027`);
      return Number(m[1]);
    };
    const from = year("From"), to = year("To");
    if (from !== null && to !== null && to < from) throw new Error(`${where}: To ${to} is before From ${from}`);
    const priceText = text(r["Agreed price"]), discText = text(r.Discount);
    if ((priceText === "") === (discText === "")) throw new Error(`${where}: give either an Agreed price or a Discount`);
    let price: Decimal | null = null, discount: Decimal | null = null;
    if (priceText !== "") {
      if (!/^\d+(?:\.\d+)?$/.test(priceText)) throw new Error(`${where}: Agreed price ${priceText} is not a price such as 12.50`);
      price = new Decimal(priceText);
    } else {
      const m = /^(\d+(?:\.\d+)?)(%?)$/.exec(discText);
      if (!m) throw new Error(`${where}: Discount ${discText} should be a share such as 10% or 0.1`);
      discount = new Decimal(m[1]!).dividedBy(m[2] ? 100 : 1);
      if (discount.gt(ONE)) throw new Error(`${where}: Discount ${discText} is more than 100%`);
    }
    const a = { airline, charge, from, to, price, discount };
    const overlaps = out.find((b) => b.airline === airline && b.charge === charge && (b.from ?? -Infinity) <= (to ?? Infinity) && (from ?? -Infinity) <= (b.to ?? Infinity));
    if (overlaps) throw new Error(`${where}: ${airline} already has an agreement on ${charge} in some of these years`);
    out.push(a);
  });
  return out;
}

export const airlineAgreementsNode: CalcNode = {
  id: AIRLINE_AGREEMENTS,
  version: 1,
  reads: { datasets: ["charges", AIRLINE_AGREEMENTS], settings: [], nodes: [inputNodeId("traffic"), MODEL_PRICES] },
  run({ datasets, nodes }) {
    const charges = datasets.charges!;
    const agreements = agreementsOf(datasets[AIRLINE_AGREEMENTS], new Set(charges.rows.map((r) => text(r.Charge))));
    const traffic = nodes[inputNodeId("traffic")]!;
    const trafficCols = new Set(traffic.columns.map((c) => c.name));
    const versioned = trafficCols.has("Version");
    const covered = new Set(agreements.map((a) => `${a.airline}|${a.charge}`));
    // Each agreed airline's volume of each charge, by traffic version (or none), year and charge.
    const volumes = new Map<string, Decimal>();
    for (const ch of charges.rows) {
      if (!agreements.some((a) => a.charge === text(ch.Charge))) continue;
      const basis = String(ch.Basis);
      const filters = chargeFilters(ch, trafficCols);
      for (const t of traffic.rows) {
        const airline = text(t[AIRLINE]) || NO_AIRLINE;
        if (!covered.has(`${airline}|${text(ch.Charge)}`) || filters.some(([k, v]) => t[k] !== v)) continue;
        const key = JSON.stringify([versioned ? t.Version : null, t.FY, ch.Charge, airline]);
        volumes.set(key, (volumes.get(key) ?? ZERO).plus(String(t[basis] ?? 0)));
      }
    }
    const rows: Table["rows"] = [];
    for (const p of nodes[MODEL_PRICES]!.rows) {
      const fy = Number(text(p.FY).slice(2));
      for (const a of agreements) {
        if (a.charge !== text(p.Charge) || (a.from !== null && fy < a.from) || (a.to !== null && fy > a.to)) continue;
        const volume = volumes.get(JSON.stringify([versioned ? p.Version : null, p.FY, p.Charge, a.airline])) ?? ZERO;
        if (volume.isZero()) continue;
        const price = new Decimal(String(p.Price ?? 0));
        const agreed = a.price ?? price.times(ONE.minus(a.discount!));
        const published = price.times(volume).dividedBy(1000);
        const atAgreed = agreed.times(volume).dividedBy(1000);
        rows.push({
          Version: p.Version ?? null,
          Period: p.Period ?? null,
          FY: p.FY ?? null,
          Airline: a.airline,
          Charge: p.Charge ?? null,
          Basis: p.Basis ?? null,
          "Published price": price.toString(),
          "Agreed price": agreed.toString(),
          Volume: volume.toString(),
          "Published revenue": published.toString(),
          "Agreed revenue": atAgreed.toString(),
          Gap: published.minus(atAgreed).toString(),
        });
      }
    }
    const money = (name: string) => ({ name, role: "fact" as const, type: "decimal" as const, unit: "$000", aggregation: { kind: "sum" as const } });
    return {
      name: AIRLINE_AGREEMENTS,
      columns: [
        { name: "Version", role: "dimension", type: "string" },
        { name: "Period", role: "attribute", type: "string" },
        { name: "FY", role: "dimension", type: "string" },
        { name: "Airline", role: "dimension", type: "string" },
        { name: "Charge", role: "dimension", type: "string" },
        { name: "Basis", role: "attribute", type: "string" },
        { name: "Published price", role: "fact", type: "decimal", unit: "$ per unit of basis", aggregation: { kind: "ratio", numerator: "Published revenue", denominator: "Volume", scale: 1000 } },
        { name: "Agreed price", role: "fact", type: "decimal", unit: "$ per unit of basis", aggregation: { kind: "ratio", numerator: "Agreed revenue", denominator: "Volume", scale: 1000 } },
        { name: "Volume", role: "fact", type: "decimal", unit: "by basis" },
        money("Published revenue"),
        money("Agreed revenue"),
        money("Gap"),
      ],
      rows,
    };
  },
};
