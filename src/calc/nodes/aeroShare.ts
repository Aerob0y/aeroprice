/**
 * Aeronautical share and cost by charge (spec CALC-AERO, issue #37). "Priced" end points are those recovered by at
 * least one charge (a `Recovers` value in the `charges` dataset), as for `opex_share`.
 *
 * Node "aero_share", by version, year and Measure ("Asset base", "Opex"):
 *   Priced       = closing asset value (asset_totals Closing) or opex (allocated:opex Amount) of priced end points
 *   Not priced   = the same for every other end point
 *   Total        = Priced + Not priced
 *   Priced share = Priced / Total (blank when Total is zero)
 *
 * Node "charge_costs", by version, year and Charge:
 *   Asset base = closing asset value of the charge's end point (Recovers) x the charge's Share
 *   Opex       = opex of the charge's end point x the charge's Share
 * so the charges recovering one end point add up to exactly its totals.
 */
import type { CalcNode } from "../../contracts/node.js";
import type { Table } from "../../contracts/table.js";
import { Decimal } from "../decimal.js";
import { allocatedId, amountsByEndPoint, ASSET_TOTALS } from "./allocation.js";
import { pricedEndPointSet } from "./opexMeasures.js";
import { chargeShares } from "./prices.js";

export const AERO_SHARE = "aero_share";
export const CHARGE_COSTS = "charge_costs";
export const AERO_ASSETS = "Asset base";
export const AERO_OPEX = "Opex";
const ZERO = new Decimal(0);
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));
const given = (v: unknown) => v !== null && v !== undefined && String(v).trim() !== "";

/** Closing asset value and opex by version, year and end point, keyed by `JSON.stringify([version, fy, end point])`. */
function byEndPoint(nodes: Record<string, Table>): Map<string, { assets: Decimal; opex: Decimal }> {
  const out = new Map<string, { assets: Decimal; opex: Decimal }>();
  const at = (r: Table["rows"][number]) => {
    const key = JSON.stringify([str(r.Version), str(r.FY), str(r["End point"])]);
    const s = out.get(key) ?? { assets: ZERO, opex: ZERO };
    out.set(key, s);
    return s;
  };
  for (const r of nodes[ASSET_TOTALS]!.rows) if (given(r.Closing)) at(r).assets = at(r).assets.plus(String(r.Closing));
  for (const [key, amount] of amountsByEndPoint(nodes[allocatedId("opex")]!)) {
    const s = out.get(key);
    if (s) s.opex = amount;
    else out.set(key, { assets: ZERO, opex: amount });
  }
  return out;
}

const READS = { datasets: ["charges"], settings: [], nodes: [ASSET_TOTALS, allocatedId("opex")] };

export const aeroShareNode: CalcNode = {
  id: AERO_SHARE,
  version: 1,
  late: true,
  reads: READS,
  run({ datasets, nodes }) {
    const priced = pricedEndPointSet(datasets.charges!);
    const sums = new Map<string, { priced: Decimal; other: Decimal }>();
    for (const [key, v] of byEndPoint(nodes)) {
      const [version, fy, end] = JSON.parse(key) as [string | null, string | null, string | null];
      const isPriced = end !== null && priced.has(end);
      for (const [measure, amount] of [[AERO_ASSETS, v.assets], [AERO_OPEX, v.opex]] as const) {
        const k = JSON.stringify([version, fy, measure]);
        const s = sums.get(k) ?? { priced: ZERO, other: ZERO };
        if (isPriced) s.priced = s.priced.plus(amount);
        else s.other = s.other.plus(amount);
        sums.set(k, s);
      }
    }
    const rows: Table["rows"] = [...sums.keys()].sort().map((key) => {
      const [version, fy, measure] = JSON.parse(key) as [string | null, string | null, string];
      const s = sums.get(key)!;
      const total = s.priced.plus(s.other);
      return {
        Version: version,
        FY: fy,
        Measure: measure,
        Priced: s.priced.toString(),
        "Not priced": s.other.toString(),
        Total: total.toString(),
        "Priced share": total.isZero() ? null : s.priced.dividedBy(total).toString(),
      };
    });
    return {
      name: AERO_SHARE,
      columns: [
        { name: "Version", role: "dimension", type: "string" },
        { name: "FY", role: "dimension", type: "string" },
        { name: "Measure", role: "dimension", type: "string" },
        { name: "Priced", role: "fact", type: "decimal", unit: "$000" },
        { name: "Not priced", role: "fact", type: "decimal", unit: "$000" },
        { name: "Total", role: "fact", type: "decimal", unit: "$000" },
        { name: "Priced share", role: "fact", type: "decimal", unit: "share", aggregation: { kind: "ratio", numerator: "Priced", denominator: "Total", scale: 1 } },
      ],
      rows,
    };
  },
};

export const chargeCostsNode: CalcNode = {
  id: CHARGE_COSTS,
  version: 1,
  late: true,
  reads: READS,
  run({ datasets, nodes }) {
    const charges = datasets.charges!;
    const shares = chargeShares(charges);
    const recovers = new Map(charges.rows.map((r) => [String(r.Charge), String(r.Recovers ?? "")]));
    const ends = byEndPoint(nodes);
    const rows: Table["rows"] = [];
    const keys = [...ends.keys()].map((k) => JSON.parse(k) as [string | null, string | null, string | null]);
    const versionYears = [...new Set(keys.map(([v, fy]) => JSON.stringify([v, fy])))].sort();
    for (const vy of versionYears) {
      const [version, fy] = JSON.parse(vy) as [string | null, string | null];
      for (const charge of [...shares.keys()].sort()) {
        const end = recovers.get(charge)!;
        const share = shares.get(charge)!;
        const v = ends.get(JSON.stringify([version, fy, end]));
        if (!v) continue;
        rows.push({ Version: version, FY: fy, Charge: charge, Recovers: end, Share: share.toString(), [AERO_ASSETS]: v.assets.times(share).toString(), [AERO_OPEX]: v.opex.times(share).toString() });
      }
    }
    return {
      name: CHARGE_COSTS,
      columns: [
        { name: "Version", role: "dimension", type: "string" },
        { name: "FY", role: "dimension", type: "string" },
        { name: "Charge", role: "dimension", type: "string" },
        { name: "Recovers", role: "attribute", type: "string" },
        { name: "Share", role: "fact", type: "decimal", unit: "share", aggregation: { kind: "none" } },
        { name: AERO_ASSETS, role: "fact", type: "decimal", unit: "$000" },
        { name: AERO_OPEX, role: "fact", type: "decimal", unit: "$000" },
      ],
      rows,
    };
  },
};
