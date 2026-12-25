/**
 * Cash figures (spec CALC-CASH). Node "cash_figures": for every priced version and financial year, the cash figures an
 * airport's own funding model needs, for the priced (aeronautical) business only, in $000:
 *
 *   Revenue billed        = sum of `prices` Revenue (price x volume, every charge)
 *   Other revenue         = the priced end points' other revenue (building blocks, shown positive)
 *   Opex                  = the priced end points' opex (building blocks)
 *   Capex                 = the priced end points' capex in its spend year (allocated capex, by Date, not commissioning)
 *   Tax                   = the priced end points' tax allowance (building blocks; regulatory, not the tax actually paid)
 *   Cash before financing = Revenue billed + Other revenue - Opex - Capex - Tax
 *
 * Priced end points are those a charge recovers (`prices` Recovers) in the version. Only the years `prices` covers for a
 * version have a row. Debt, interest and funding are not here: they are assessed outside aeroprice.
 */
import type { CalcNode } from "../../contracts/node.js";
import type { Table } from "../../contracts/table.js";
import { Decimal } from "../decimal.js";
import { allocatedId } from "./allocation.js";
import { BUILDING_BLOCKS } from "./buildingBlocks.js";
import { PRICES } from "./prices.js";

export const CASH_FIGURES = "cash_figures";
export const CASH_COLUMNS = ["Revenue billed", "Other revenue", "Opex", "Capex", "Tax", "Cash before financing"] as const;
type Part = Exclude<(typeof CASH_COLUMNS)[number], "Cash before financing">;
const ZERO = new Decimal(0);

export const cashFiguresNode: CalcNode = {
  id: CASH_FIGURES,
  version: 1,
  late: true,
  reads: { datasets: [], settings: [], nodes: [PRICES, BUILDING_BLOCKS, allocatedId("capex")] },
  run({ nodes }) {
    const priced = new Map<string, Set<string>>();
    const sums = new Map<string, Record<Part, Decimal>>();
    const keyOf = (version: unknown, fy: unknown) => JSON.stringify([String(version), String(fy)]);
    const add = (key: string, part: Part, value: unknown) => {
      const rec = sums.get(key);
      if (!rec || value === null || value === undefined || String(value).trim() === "") return;
      rec[part] = rec[part].plus(String(value));
    };
    for (const r of nodes[PRICES]!.rows) {
      const key = keyOf(r.Version, r.FY);
      if (!sums.has(key)) sums.set(key, { "Revenue billed": ZERO, "Other revenue": ZERO, Opex: ZERO, Capex: ZERO, Tax: ZERO });
      add(key, "Revenue billed", r.Revenue);
      const ends = priced.get(String(r.Version)) ?? new Set<string>();
      if (r.Recovers !== null && r.Recovers !== undefined) ends.add(String(r.Recovers));
      priced.set(String(r.Version), ends);
    }
    const isPriced = (r: Table["rows"][number]) => priced.get(String(r.Version))?.has(String(r["End point"])) ?? false;
    for (const r of nodes[BUILDING_BLOCKS]!.rows) {
      if (!isPriced(r)) continue;
      const key = keyOf(r.Version, r.FY);
      add(key, "Opex", r.Opex);
      add(key, "Tax", r.Tax);
      // Other revenue is negative in building blocks (it reduces the requirement); here it is cash in.
      if (r["Other revenue"] !== null && r["Other revenue"] !== undefined) add(key, "Other revenue", new Decimal(String(r["Other revenue"])).negated().toString());
    }
    for (const r of nodes[allocatedId("capex")]!.rows) if (isPriced(r)) add(keyOf(r.Version, r.FY), "Capex", r.Amount);
    const rows: Table["rows"] = [...sums.keys()].sort().map((key) => {
      const [version, fy] = JSON.parse(key) as [string, string];
      const s = sums.get(key)!;
      const net = s["Revenue billed"].plus(s["Other revenue"]).minus(s.Opex).minus(s.Capex).minus(s.Tax);
      return { Version: version, FY: fy, ...Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.toString()])), "Cash before financing": net.toString() };
    });
    return {
      name: CASH_FIGURES,
      columns: [
        { name: "Version", role: "dimension", type: "string" },
        { name: "FY", role: "dimension", type: "string" },
        ...CASH_COLUMNS.map((name) => ({ name, role: "fact" as const, type: "decimal" as const, unit: "$000" })),
      ],
      rows,
    };
  },
};
