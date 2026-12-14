/**
 * Average price per passenger (spec CALC-AVG). Node "average_price": for every
 * priced version and financial year, what a passenger pays on average across the
 * passenger charges, each weighted by its own passengers:
 *
 *   Average price = 1000 x sum(Revenue) / sum(Volume)   over prices rows with Basis "Passengers"
 *
 * Revenue is in $000 and volume in passengers, so the result is in dollars per
 * passenger. A year with no passenger volume has no average (blank, not zero).
 *
 * A levy on top of the passenger charges (a charge with its own Periods or a First charge year, CALC-PRC-008) is
 * paid by the same passengers: its revenue counts, its passengers do not, so they are not counted twice.
 *
 * Passenger charges levied on the same traffic (the same Market, Aircraft and other attributes, CALC-CHG-001), such as
 * an airfield and a terminal charge on international passengers, are paid by the same passengers: their passengers
 * count once.
 */
import type { CalcNode } from "../../contracts/node.js";
import type { Table } from "../../contracts/table.js";
import { Decimal } from "../decimal.js";
import { PRICES } from "./prices.js";
import { trafficKey } from "./chargeVolumes.js";

export const AVERAGE_PRICE = "average_price";
const PASSENGERS = "Passengers";

export const averagePriceNode: CalcNode = {
  id: AVERAGE_PRICE,
  version: 3,
  reads: { datasets: ["charges"], settings: [], nodes: [PRICES] },
  run({ datasets, nodes }) {
    const filled = (v: unknown) => v !== null && v !== undefined && String(v).trim() !== "";
    const chargeRows = datasets.charges?.rows ?? [];
    const levies = new Set(chargeRows.filter((c) => filled(c.Periods) || filled(c["First charge year"])).map((c) => String(c.Charge)));
    // A charge not in the charges dataset is its own traffic.
    const traffic = new Map(chargeRows.map((c) => [String(c.Charge), trafficKey(c)]));
    const sums = new Map<string, { period: string | null; revenue: Decimal; volumes: Map<string, Decimal>; charged: boolean }>();
    for (const r of nodes[PRICES]!.rows) {
      if (r.Basis !== PASSENGERS) continue;
      const key = JSON.stringify([String(r.Version), String(r.FY)]);
      const levy = levies.has(String(r.Charge));
      const s = sums.get(key) ?? { period: null, revenue: new Decimal(0), volumes: new Map<string, Decimal>(), charged: false };
      s.revenue = s.revenue.plus(String(r.Revenue ?? "0"));
      if (!levy) {
        // Charges on the same traffic share their passengers: count the largest volume once.
        const on = traffic.get(String(r.Charge)) ?? JSON.stringify(["charge", String(r.Charge)]);
        const v = new Decimal(String(r.Volume ?? "0"));
        const had = s.volumes.get(on);
        if (had === undefined || v.greaterThan(had)) s.volumes.set(on, v);
        s.charged = true;
        if (s.period === null && r.Period !== null && r.Period !== undefined) s.period = String(r.Period);
      }
      sums.set(key, s);
    }
    // Years with only a levy priced (before the passenger charges' periods) have no average of their own.
    const rows: Table["rows"] = [...sums.keys()].filter((key) => sums.get(key)!.charged).sort().map((key) => {
      const [version, fy] = JSON.parse(key) as [string, string];
      const s = sums.get(key)!;
      const volume = [...s.volumes.values()].reduce((a, b) => a.plus(b), new Decimal(0));
      return {
        Version: version,
        FY: fy,
        Period: s.period,
        "Average price": volume.isZero() ? null : s.revenue.times(1000).dividedBy(volume).toString(),
        Revenue: s.revenue.toString(),
        Passengers: volume.toString(),
      };
    });
    return {
      name: AVERAGE_PRICE,
      columns: [
        { name: "Version", role: "dimension", type: "string" },
        { name: "FY", role: "dimension", type: "string" },
        { name: "Period", role: "attribute", type: "string" },
        { name: "Average price", role: "fact", type: "decimal", unit: "$ per passenger" },
        { name: "Revenue", role: "fact", type: "decimal", unit: "$000" },
        { name: "Passengers", role: "fact", type: "decimal", unit: "passengers" },
      ],
      rows,
    };
  },
};
