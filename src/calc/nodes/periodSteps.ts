/**
 * Price steps at the start of a pricing period (spec CALC-STEP-001). Node "period_steps": for every priced version,
 * each charge whose price period changes from one priced year to the next, and the average price per passenger,
 * the price in the year before the period starts, the price in its first year, and the change between them:
 *
 *   Change = Price / Price before - 1
 *
 * The Overview's average price chart labels these (Port Calder's domestic charge stepping up 41% in FY2033, #47).
 * A period whose first year has no priced year before it, or a price before of zero or blank, has no row.
 */
import type { CalcNode } from "../../contracts/node.js";
import type { Table } from "../../contracts/table.js";
import { Decimal } from "../decimal.js";
import { AVERAGE_PRICE } from "./averagePrice.js";
import { PRICES } from "./prices.js";

export const PERIOD_STEPS = "period_steps";
/** The Item of the average price per passenger's rows. */
export const AVERAGE_ITEM = "Average per passenger";

type Row = Table["rows"][number];
const text = (v: unknown) => (v === null || v === undefined ? null : String(v));

/** Steps along one item's years (sorted by FY): a row where the period differs from the year before's. */
function steps(version: string, item: string, basis: string, years: { fy: string; period: string | null; price: string | null }[]): Row[] {
  const out: Row[] = [];
  const sorted = [...years].sort((a, b) => (a.fy < b.fy ? -1 : a.fy > b.fy ? 1 : 0));
  for (let i = 1; i < sorted.length; i++) {
    const before = sorted[i - 1]!, at = sorted[i]!;
    if (at.period === null || at.period === before.period || at.price === null || before.price === null) continue;
    const from = new Decimal(before.price);
    if (from.isZero()) continue;
    out.push({ Version: version, Period: at.period, FY: at.fy, Item: item, Basis: basis, "Price before": before.price, Price: at.price, Change: new Decimal(at.price).dividedBy(from).minus(1).toString() });
  }
  return out;
}

export const periodStepsNode: CalcNode = {
  id: PERIOD_STEPS,
  version: 1,
  late: true,
  reads: { datasets: [], settings: [], nodes: [PRICES, AVERAGE_PRICE] },
  run({ nodes }) {
    const groups = new Map<string, { version: string; item: string; basis: string; years: { fy: string; period: string | null; price: string | null }[] }>();
    const add = (version: string, item: string, basis: string, fy: string, period: string | null, price: string | null) => {
      const key = JSON.stringify([version, item]);
      const g = groups.get(key) ?? { version, item, basis, years: [] };
      g.years.push({ fy, period, price });
      groups.set(key, g);
    };
    for (const r of nodes[AVERAGE_PRICE]!.rows) add(String(r.Version), AVERAGE_ITEM, "Passengers", String(r.FY), text(r.Period), text(r["Average price"]));
    for (const r of nodes[PRICES]!.rows) add(String(r.Version), String(r.Charge), String(r.Basis), String(r.FY), text(r.Period), text(r.Price));
    const rows = [...groups.keys()].sort().flatMap((k) => {
      const g = groups.get(k)!;
      return steps(g.version, g.item, g.basis, g.years);
    });
    return {
      name: PERIOD_STEPS,
      columns: [
        { name: "Version", role: "dimension", type: "string" },
        { name: "Period", role: "dimension", type: "string" },
        { name: "FY", role: "dimension", type: "string" },
        { name: "Item", role: "dimension", type: "string" },
        { name: "Basis", role: "attribute", type: "string" },
        { name: "Price before", role: "fact", type: "decimal", unit: "$ per unit of basis", aggregation: { kind: "none" } },
        { name: "Price", role: "fact", type: "decimal", unit: "$ per unit of basis", aggregation: { kind: "none" } },
        { name: "Change", role: "fact", type: "decimal", unit: "rate", aggregation: { kind: "none" } },
      ],
      rows,
    };
  },
};
