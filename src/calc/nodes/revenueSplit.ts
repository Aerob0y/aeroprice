/**
 * Revenue requirement split (spec CALC-RRS, issue #167). Node "revenue_split": for every row of `building_blocks`
 * (version, financial year, end point), the revenue requirement split into what explains a price change:
 *
 *   Opex             = the building blocks' opex
 *   Existing assets  = depreciation - revaluation + return on capital + tax of the existing assets (the asset
 *                      register's lines, Source "Existing"), worked as the building blocks work them
 *   New capex        = the same for the capital plan's lines: the building blocks' asset parts less the existing ones
 *                      (worked as the requirement less the other three parts, so the parts add to it)
 *   Other revenue    = the building blocks' other revenue (zero or below)
 *
 * so Opex + Existing assets + New capex + Other revenue = Revenue requirement exactly. Tax is not additive (it is never
 * below zero and uses losses), so it is shared in proportion to each part's taxable base before losses
 * (B = return - revaluation - interest + depreciation - tax depreciation): existing tax = tax x B(existing) / B, and
 * new capex takes the rest; with B at zero there is no tax to share.
 */
import type { CalcNode } from "../../contracts/node.js";
import type { Table } from "../../contracts/table.js";
import { Decimal } from "../decimal.js";
import { ISOLATE_SETTING } from "../isolate.js";
import { parameterLookup } from "../parameters.js";
import { ALLOCATION, assetTotalRows } from "./allocation.js";
import { ASSET_ROLL } from "./assetRoll.js";
import { BUILDING_BLOCKS } from "./buildingBlocks.js";
import { inputNodeId } from "./inputs.js";

export const REVENUE_SPLIT = "revenue_split";
/** The asset roll's Source of the asset register's lines; every other line is the capital plan's. */
export const EXISTING_SOURCE = "Existing";
/** The four parts, in drawing order. */
export const SPLIT_PARTS = ["Opex", "Existing assets", "New capex", "Other revenue"] as const;
const ZERO = new Decimal(0);
const d = (v: unknown) => (v === null || v === undefined || v === "" ? ZERO : new Decimal(String(v)));

export const revenueSplitNode: CalcNode = {
  id: REVENUE_SPLIT,
  version: 1,
  late: true,
  reads: { datasets: [], settings: [], optionalSettings: [ISOLATE_SETTING], nodes: [BUILDING_BLOCKS, ASSET_ROLL, ALLOCATION, inputNodeId("parameters")] },
  run({ settings, nodes }) {
    const params = parameterLookup(nodes[inputNodeId("parameters")]!);
    const existing = new Map<string, Table["rows"][number]>();
    for (const r of assetTotalRows(nodes[ASSET_ROLL]!, nodes[ALLOCATION]!, settings[ISOLATE_SETTING], (x) => x.Source === EXISTING_SOURCE)) {
      existing.set(JSON.stringify([String(r.Version), String(r.FY), String(r["End point"])]), r);
    }
    const rows: Table["rows"] = [];
    for (const b of nodes[BUILDING_BLOCKS]!.rows) {
      const version = String(b.Version), fy = String(b.FY);
      const e = existing.get(JSON.stringify([version, fy, String(b["End point"])]));
      const eOpening = d(e?.Opening), eDep = d(e?.Depreciation), eReval = d(e?.Revaluation), eTaxDep = d(e?.["Tax depreciation"] ?? e?.Depreciation);
      // As the building blocks work them (CALC-BB-001, 004).
      const wacc = params.need(version, fy, "WACC");
      const notional = params.get(version, fy, "Notional interest");
      const interestRate = notional?.isZero() ? ZERO : (params.get(version, fy, "Leverage") ?? ZERO).times(params.get(version, fy, "Cost of debt") ?? ZERO);
      const eReturn = wacc.times(eOpening);
      const eInterest = interestRate.times(eOpening);
      // building_blocks gives Revaluation as a reduction (its negative).
      const dep = d(b.Depreciation), reval = d(b.Revaluation).negated(), ret = d(b["Return on capital"]), tax = d(b.Tax);
      const base = ret.minus(reval).minus(d(b.Interest)).plus(dep).minus(d(b["Tax depreciation"]));
      const eBase = eReturn.minus(eReval).minus(eInterest).plus(eDep).minus(eTaxDep);
      const eTax = base.isZero() || tax.isZero() ? ZERO : tax.times(eBase).dividedBy(base);
      const existingPart = eDep.minus(eReval).plus(eReturn).plus(eTax);
      // The rest of the requirement, so the four parts add to it (it equals the plan's own blocks worked as above).
      const newPart = d(b["Revenue requirement"]).minus(d(b.Opex)).minus(d(b["Other revenue"])).minus(existingPart);
      rows.push({
        Version: version,
        FY: fy,
        "End point": b["End point"] ?? null,
        Opex: d(b.Opex).toString(),
        "Existing assets": existingPart.toString(),
        "New capex": newPart.toString(),
        "Other revenue": d(b["Other revenue"]).toString(),
        "Revenue requirement": d(b["Revenue requirement"]).toString(),
        "Existing depreciation": eDep.toString(),
        "Existing revaluation": eReval.negated().toString(),
        "Existing return": eReturn.toString(),
        "Existing tax": eTax.toString(),
        "New capex depreciation": dep.minus(eDep).toString(),
        "New capex revaluation": reval.minus(eReval).negated().toString(),
        "New capex return": ret.minus(eReturn).toString(),
        "New capex tax": tax.minus(eTax).toString(),
      });
    }
    const money = (name: string) => ({ name, role: "fact" as const, type: "decimal" as const, unit: "$000", aggregation: { kind: "sum" as const } });
    return {
      name: REVENUE_SPLIT,
      columns: [
        { name: "Version", role: "dimension", type: "string" },
        { name: "FY", role: "dimension", type: "string" },
        { name: "End point", role: "dimension", type: "string" },
        ...[...SPLIT_PARTS, "Revenue requirement", "Existing depreciation", "Existing revaluation", "Existing return", "Existing tax", "New capex depreciation", "New capex revaluation", "New capex return", "New capex tax"].map(money),
      ],
      rows,
    };
  },
};
