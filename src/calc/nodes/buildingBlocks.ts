/**
 * Building blocks (spec CALC-BB). Node "building_blocks": for every priced
 * version, financial year and end point of the allocation, the revenue
 * requirement ($000) and its parts:
 *
 *   Return on capital = WACC x opening asset value
 *   Interest          = Leverage x Cost of debt x opening asset value (0 if not given, or with the parameter
 *                       `Notional interest` at 0: a post-tax WACC with unlevered tax, CALC-BB-004)
 *   Tax               = Tax rate / (1 - Tax rate) x (B - Tax loss used), not below 0, where
 *                       B = Return on capital - Revaluation - Interest + Depreciation - Tax depreciation
 *   Revenue requirement = Opex + Depreciation - Revaluation + Return on capital + Tax - Other revenue
 *
 * Other revenue (the `other_revenue` dataset, allocated like costs) is regulated revenue that is not
 * a priced charge. It is netted off before tax: the charges plus other revenue earn the same total as
 * the charges alone would without it, so taxable income and the tax block are unchanged (equivalently,
 * the after-tax requirement falls by Other revenue x (1 - tax rate)).
 *
 * Tax depreciation comes from the asset roll (CALC-AST-016; equal to depreciation unless the class
 * sets a tax method). A year with B below zero adds -B to the end point's tax losses; later years use
 * losses up to their B before tax is charged (CALC-BB-003). Losses are kept per version and end point.
 */
import type { CalcNode } from "../../contracts/node.js";
import type { Table } from "../../contracts/table.js";
import { Decimal } from "../decimal.js";
import { parameterLookup } from "../parameters.js";
import { allocatedId, amountsByEndPoint, ASSET_TOTALS } from "./allocation.js";
import { ALL_YEARS, inputNodeId } from "./inputs.js";
import { INCENTIVES, OPENING_POSITION } from "../openingPosition.js";

export const BUILDING_BLOCKS = "building_blocks";
const ZERO = new Decimal(0);
const PARTS = ["Opex", "Opening asset value", "Depreciation", "Revaluation", "Closing asset value", "Other revenue", "Opening gross asset value", "Tax depreciation"] as const;
type Part = (typeof PARTS)[number];

/** Building blocks, netting off other revenue when the `other_revenue` dataset is loaded. */
export function buildingBlocks(otherRevenue: boolean, opening = false, incentives = false): CalcNode {
  return {
    id: BUILDING_BLOCKS,
    version: 8,
    reads: { datasets: [], settings: [], nodes: [allocatedId("opex"), ASSET_TOTALS, inputNodeId("parameters"), "timegrid", ...(otherRevenue ? [allocatedId("other_revenue")] : []), ...(opening ? [inputNodeId(OPENING_POSITION)] : []), ...(incentives ? [inputNodeId(INCENTIVES)] : [])] },
    run({ nodes }) {
      const params = parameterLookup(nodes[inputNodeId("parameters")]!);
      const fys = new Set(nodes.timegrid!.rows.map((r) => String(r.fy)));
      const sums = new Map<string, Record<Part, Decimal>>();
      const versions = new Set(params.versions);
      // One key per row (not per value); a row's sums are made when its first value is added, as before.
      const adder = (version: unknown, fy: unknown, end: unknown) => {
        const inModel = versions.has(String(version)) && fys.has(String(fy));
        let key: string | undefined;
        return (part: Part, value: unknown) => {
          if (!inModel || value === null || value === undefined) return;
          key ??= JSON.stringify([String(version), String(fy), String(end)]);
          let rec = sums.get(key);
          if (!rec) sums.set(key, (rec = Object.fromEntries(PARTS.map((p) => [p, ZERO])) as Record<Part, Decimal>));
          rec[part] = rec[part].plus(String(value));
        };
      };
      const addAll = (part: Part, table: Table) => {
        for (const [key, amount] of amountsByEndPoint(table)) {
          const [version, fy, end] = JSON.parse(key) as [string | null, string | null, string | null];
          adder(version, fy, end)(part, amount);
        }
      };
      addAll("Opex", nodes[allocatedId("opex")]!);
      if (otherRevenue) addAll("Other revenue", nodes[allocatedId("other_revenue")]!);
      // Incentive costs (CALC-INC-001): a cost by year and end point, recovered like opex and shown on its own too.
      const incentive = new Map<string, Decimal>();
      if (incentives) {
        for (const r of nodes[inputNodeId(INCENTIVES)]!.rows) {
          if (r.Amount === null || r.Amount === undefined || String(r.Amount).trim() === "") continue;
          if (r["End point"] === null || r["End point"] === undefined || String(r["End point"]).trim() === "") throw new Error("incentives: each row needs an End point");
          if (String(r.FY) === ALL_YEARS) throw new Error("incentives: each row needs a Date");
          adder(r.Version, r.FY, r["End point"])("Opex", r.Amount);
          const k = JSON.stringify([String(r.Version), String(r.FY), String(r["End point"])]);
          incentive.set(k, (incentive.get(k) ?? ZERO).plus(String(r.Amount)));
        }
      }
      for (const r of nodes[ASSET_TOTALS]!.rows) {
        const add = adder(r.Version, r.FY, r["End point"]);
        add("Opening asset value", r.Opening);
        add("Depreciation", r.Depreciation);
        add("Revaluation", r.Revaluation);
        add("Closing asset value", r.Closing);
        add("Opening gross asset value", r["Opening gross"]);
        add("Tax depreciation", r["Tax depreciation"]);
      }
      const rows: Table["rows"] = [];
      /** Tax losses carried forward per version and end point; keys sort by version, then year. */
      const losses = new Map<string, Decimal>();
      // Tax losses brought in from the opening position (CALC-OPEN-001), per version and end point.
      if (opening) {
        for (const r of nodes[inputNodeId(OPENING_POSITION)]!.rows) {
          const v = r["Tax losses"];
          if (v === null || v === undefined || String(v).trim() === "") continue;
          if (r["End point"] === null || r["End point"] === undefined || String(r["End point"]).trim() === "") throw new Error("opening position: tax losses need an End point");
          const amount = new Decimal(String(v));
          if (amount.isNegative()) throw new Error(`opening position: tax losses can't be negative, got ${amount.toString()}`);
          const k = JSON.stringify([String(r.Version), String(r["End point"])]);
          losses.set(k, (losses.get(k) ?? ZERO).plus(amount));
        }
      }
      for (const key of [...sums.keys()].sort()) {
        const [version, fy, end] = JSON.parse(key) as [string, string, string];
        const s = sums.get(key)!;
        const wacc = params.need(version, fy, "WACC");
        const taxRate = params.get(version, fy, "Tax rate") ?? ZERO;
        const leverage = params.get(version, fy, "Leverage") ?? ZERO;
        const costOfDebt = params.get(version, fy, "Cost of debt") ?? ZERO;
        const notional = params.get(version, fy, "Notional interest");
        if (notional && !notional.isZero() && !notional.eq(1)) throw new Error(`building blocks: Notional interest must be 0 or 1, got ${notional.toString()} for ${version}, ${fy}`);
        const roc = wacc.times(s["Opening asset value"]);
        const interest = notional?.isZero() ? ZERO : leverage.times(costOfDebt).times(s["Opening asset value"]);
        const lossKey = JSON.stringify([version, end]);
        const lossIn = losses.get(lossKey) ?? ZERO;
        const before = roc.minus(s.Revaluation).minus(interest).plus(s.Depreciation).minus(s["Tax depreciation"]);
        const lossUsed = Decimal.min(lossIn, Decimal.max(ZERO, before));
        const lossOut = lossIn.minus(lossUsed).plus(Decimal.max(ZERO, before.negated()));
        losses.set(lossKey, lossOut);
        const taxable = Decimal.max(ZERO, before.minus(lossUsed));
        const tax = taxRate.isZero() ? ZERO : taxRate.dividedBy(new Decimal(1).minus(taxRate)).times(taxable);
        const requirement = s.Opex.plus(s.Depreciation).minus(s.Revaluation).plus(roc).plus(tax).minus(s["Other revenue"]);
        rows.push({
          Version: version,
          FY: fy,
          "End point": end,
          "Revenue requirement": requirement.toString(),
          Opex: s.Opex.toString(),
          Depreciation: s.Depreciation.toString(),
          Revaluation: s.Revaluation.negated().toString(),
          "Return on capital": roc.toString(),
          Tax: tax.toString(),
          "Opening asset value": s["Opening asset value"].toString(),
          "Closing asset value": s["Closing asset value"].toString(),
          Interest: interest.toString(),
          "Other revenue": s["Other revenue"].negated().toString(),
          "Opening gross asset value": s["Opening gross asset value"].toString(),
          "Tax depreciation": s["Tax depreciation"].toString(),
          "Tax loss used": lossUsed.toString(),
          "Tax losses carried forward": lossOut.toString(),
          ...(incentives ? { Incentives: (incentive.get(key) ?? ZERO).toString() } : {}),
        });
      }
      const money = (name: string) => ({ name, role: "fact" as const, type: "decimal" as const, unit: "$000" });
      return {
        name: BUILDING_BLOCKS,
        columns: [
          { name: "Version", role: "dimension", type: "string" },
          { name: "FY", role: "dimension", type: "string" },
          { name: "End point", role: "dimension", type: "string" },
          ...["Revenue requirement", "Opex", "Depreciation", "Revaluation", "Return on capital", "Tax", "Opening asset value", "Closing asset value", "Interest", "Other revenue", "Opening gross asset value", "Tax depreciation", "Tax loss used"].map(money),
          { ...money("Tax losses carried forward"), aggregation: { kind: "snapshot" as const, period: "FY" } },
          ...(incentives ? [money("Incentives")] : []),
        ],
        rows,
      };
    },
  };
}

export const buildingBlocksNode: CalcNode = buildingBlocks(false);
