/**
 * Charges paid per airline (spec CALC-AIR, issue #38). Node "airline_charges": for every priced version, year and
 * charge of `prices`, what each airline pays. An airline's volume of a charge is the traffic fact the charge's Basis
 * names, summed over that airline's traffic rows matching the charge (the same match as `charge_volumes`, CALC-CHG-001):
 *
 *   Paid = Price x airline volume / 1000                       ($000)
 *
 * so over the airlines it adds to the charge's revenue. A locked year (CALC-PRC-012) earns its known revenue, which
 * need not be price x volume, so there each airline pays its share of that revenue by volume:
 *
 *   Paid = Revenue x airline volume / charge volume
 *
 * Traffic rows with a blank Airline are counted under "No airline". An airline with no volume of a charge in a year
 * has no row for it.
 */
import type { CalcNode } from "../../contracts/node.js";
import type { Table } from "../../contracts/table.js";
import { Decimal } from "../decimal.js";
import { chargeFilters } from "./chargeVolumes.js";
import { inputNodeId } from "./inputs.js";
import { PRICES } from "./prices.js";

export const AIRLINE_CHARGES = "airline_charges";
/** The traffic column that names the airline. */
export const AIRLINE = "Airline";
/** The airline name used for traffic rows with no airline. */
export const NO_AIRLINE = "No airline";

const ZERO = new Decimal(0);
const blank = (v: unknown) => v === null || v === undefined || String(v).trim() === "";

export const airlineChargesNode: CalcNode = {
  id: AIRLINE_CHARGES,
  version: 1,
  reads: { datasets: ["charges"], settings: [], nodes: [inputNodeId("traffic"), PRICES] },
  run({ datasets, nodes }) {
    const traffic = nodes[inputNodeId("traffic")]!;
    const trafficCols = new Set(traffic.columns.map((c) => c.name));
    const versioned = trafficCols.has("Version");
    // Each airline's volume of each charge, by traffic version (or none), year and charge.
    const volumes = new Map<string, Map<string, Decimal>>();
    for (const ch of datasets.charges!.rows) {
      const basis = String(ch.Basis);
      const filters = chargeFilters(ch, trafficCols);
      for (const t of traffic.rows) {
        if (filters.some(([k, v]) => t[k] !== v)) continue;
        const key = JSON.stringify([versioned ? t.Version : null, t.FY, ch.Charge]);
        const airline = blank(t[AIRLINE]) ? NO_AIRLINE : String(t[AIRLINE]);
        const byAirline = volumes.get(key) ?? new Map<string, Decimal>();
        byAirline.set(airline, (byAirline.get(airline) ?? ZERO).plus(String(t[basis] ?? 0)));
        volumes.set(key, byAirline);
      }
    }
    const rows: Table["rows"] = [];
    for (const p of nodes[PRICES]!.rows) {
      const byAirline = volumes.get(JSON.stringify([versioned ? p.Version : null, p.FY, p.Charge]));
      if (!byAirline) continue;
      const price = new Decimal(String(p.Price ?? 0));
      const revenue = new Decimal(String(p.Revenue ?? 0));
      const total = new Decimal(String(p.Volume ?? 0));
      const locked = p.Locked === "Yes";
      for (const airline of [...byAirline.keys()].sort()) {
        const v = byAirline.get(airline)!;
        if (v.isZero()) continue;
        const paid = locked ? (total.isZero() ? ZERO : revenue.times(v).dividedBy(total)) : price.times(v).dividedBy(1000);
        rows.push({ Version: p.Version ?? null, Period: p.Period ?? null, FY: p.FY ?? null, Airline: airline, Charge: p.Charge ?? null, Basis: p.Basis ?? null, Price: price.toString(), Volume: v.toString(), Paid: paid.toString() });
      }
    }
    return {
      name: AIRLINE_CHARGES,
      columns: [
        { name: "Version", role: "dimension", type: "string" },
        { name: "Period", role: "attribute", type: "string" },
        { name: "FY", role: "dimension", type: "string" },
        { name: "Airline", role: "dimension", type: "string" },
        { name: "Charge", role: "dimension", type: "string" },
        { name: "Basis", role: "attribute", type: "string" },
        { name: "Price", role: "fact", type: "decimal", unit: "$ per unit of basis", aggregation: { kind: "ratio", numerator: "Paid", denominator: "Volume", scale: 1000 } },
        { name: "Volume", role: "fact", type: "decimal", unit: "by basis" },
        { name: "Paid", role: "fact", type: "decimal", unit: "$000", aggregation: { kind: "sum" } },
      ],
      rows,
    };
  },
};
