/**
 * Confirmation (CALC-CONF): separate revenue recovery and cash-flow return claims.
 * End-year Difference preserves the building-block return check. Return residual
 * discounts each priced cash flow on the selected revenue, expenditure and asset
 * dates. Revenue recovery compares priced revenue with building blocks for the
 * two building-block pricing modes; days uses the independently discounted cash
 * flows and asset movements to establish the required present value of revenue.
 * All values are $000 and use the period's first-year WACC.
 */
import type { CalcNode } from "../../contracts/node.js";
import type { Table } from "../../contracts/table.js";
import { Decimal } from "../decimal.js";
import { fastPow } from "../fastPow.js";
import { parameterLookup } from "../parameters.js";
import { ASSET_TOTALS } from "./allocation.js";
import { BUILDING_BLOCKS } from "./buildingBlocks.js";
import { inputNodeId } from "./inputs.js";
import { PERIODS } from "./periods.js";
import { MODEL_PRICES } from "./prices.js";

export const CONFIRMATION = "confirmation";
/** The largest difference ($000) that still passes: Decimal rounding only. */
export const CONFIRMATION_TOLERANCE = "1e-20";
const ZERO = new Decimal(0);
const ONE = new Decimal(1);
const FIELDS = ["Revenue", "Opex", "Tax", "Opening", "Closing", "Additions", "Disposals"] as const;
type Field = (typeof FIELDS)[number];

export const confirmationNode: CalcNode = {
  id: CONFIRMATION,
  version: 5,
  late: true,
  reads: { datasets: [], settings: [], nodes: [MODEL_PRICES, BUILDING_BLOCKS, ASSET_TOTALS, PERIODS, inputNodeId("parameters")] },
  run({ nodes }) {
    const params = parameterLookup(nodes[inputNodeId("parameters")]!);
    const sums = new Map<string, Record<Field, Decimal>>();
    const add = (version: unknown, fy: unknown, end: unknown, field: Field, value: unknown, key?: string) => {
      if (value === null || value === undefined) return;
      key ??= JSON.stringify([String(version), String(fy), String(end)]);
      let rec = sums.get(key);
      if (!rec) sums.set(key, (rec = Object.fromEntries(FIELDS.map((f) => [f, ZERO])) as Record<Field, Decimal>));
      rec[field] = rec[field].plus(String(value));
    };
    const recovered = new Map<string, Set<string>>();
    /** The years of each period an end point is priced on, by version and end point; and the discount factor of each. */
    const pricedOn = new Map<string, Map<string, Set<string>>>();
    const dates = new Map<string, { rev: Decimal; exp: Decimal; open: Decimal; close: Decimal }>();
    const requirements = new Map<string, Decimal>();
    for (const r of nodes[MODEL_PRICES]!.rows) {
      add(r.Version, r.FY, r.Recovers, "Revenue", r.Revenue);
      add(r.Version, r.FY, r.Recovers, "Revenue", r["Other revenue"]);
      const v = String(r.Version);
      recovered.set(v, (recovered.get(v) ?? new Set()).add(String(r.Recovers)));
      const key = JSON.stringify([v, String(r.Recovers)]);
      const byPeriod = pricedOn.get(key) ?? new Map<string, Set<string>>();
      byPeriod.set(String(r.Period), (byPeriod.get(String(r.Period)) ?? new Set()).add(String(r.FY)));
      pricedOn.set(key, byPeriod);
      const dateKey = JSON.stringify([v, String(r.Period), String(r.FY), String(r.Recovers)]);
      dates.set(dateKey, { rev: new Decimal(String(r["Revenue years"])), exp: new Decimal(String(r["Expenditure years"])), open: new Decimal(String(r["Opening years"])), close: new Decimal(String(r["Closing years"])) });
      requirements.set(dateKey, (requirements.get(dateKey) ?? ZERO).plus(String(r["Revenue requirement"])).plus(String(r["Other revenue"])));
    }
    for (const r of nodes[BUILDING_BLOCKS]!.rows) {
      add(r.Version, r.FY, r["End point"], "Opex", r.Opex);
      add(r.Version, r.FY, r["End point"], "Tax", r.Tax);
    }
    for (const r of nodes[ASSET_TOTALS]!.rows) {
      // The key is made once per row, not once per field.
      const key = JSON.stringify([String(r.Version), String(r.FY), String(r["End point"])]);
      for (const f of ["Opening", "Closing", "Additions", "Disposals"] as const) add(r.Version, r.FY, r["End point"], f, r[f], key);
    }
    // Each version's own pricing periods (CALC-PER-006).
    const periods = new Map<string, { fy: string; year: Decimal; discountYears: Decimal }[]>();
    for (const p of nodes[PERIODS]!.rows) {
      if (p.Period === null || p.Period === undefined) continue;
      const name = JSON.stringify([p.Version ?? null, String(p.Period)]);
      periods.set(name, [...(periods.get(name) ?? []), { fy: String(p.FY), year: new Decimal(String(p["Year in period"])), discountYears: new Decimal(String(p["Discount years"])) }]);
    }
    /** The periods an end point is priced on, each year with its year in period. */
    const periodsOf = (version: string, end: string) =>
      [...(pricedOn.get(JSON.stringify([version, end])) ?? new Map<string, Set<string>>())]
        .map(([period, fys]) => [period, [...fys].sort().map((fy, i) => ({ fy, year: new Decimal(i + 1) }))] as const)
        .sort(([, a], [, b]) => (a[0]!.fy < b[0]!.fy ? -1 : 1));
    const none = Object.fromEntries(FIELDS.map((f) => [f, ZERO])) as Record<Field, Decimal>;

    const rows: Table["rows"] = [];
    for (const version of params.versions) {
      const ends = [...(recovered.get(version) ?? [])].sort();
      for (const end of ends) {
        for (const [period, years] of periodsOf(version, end)) {
          const growth = ONE.plus(params.need(version, years[0]!.fy, "WACC"));
          // The same few dates are discounted many times; each factor is worked out once (the same digits).
          const factors = new Map<string, Decimal>();
          const df = (t: Decimal) => {
            const k = t.toString();
            let f = factors.get(k);
            if (f === undefined) factors.set(k, (f = ONE.dividedBy(fastPow(growth, t))));
            return f;
          };
          const global = periods.get(JSON.stringify([version, period])) ?? periods.get(JSON.stringify([null, period]));
          const at = years.map((y) => {
            // The timing `prices` discounted the year at; else the global period's discount years; else end of year.
            const g = global?.find((x) => x.fy === y.fy);
            const date = dates.get(JSON.stringify([version, period, y.fy, end])) ?? { rev: g?.discountYears ?? y.year, exp: g?.discountYears ?? y.year, open: y.year.minus(1), close: y.year };
            return { ...y, date, s: sums.get(JSON.stringify([version, y.fy, end])) ?? none };
          });
          let pvCash = ZERO;
          let pvCashTiming = ZERO;
          let pvRevenue = ZERO;
          let pvRequirement = ZERO;
          let pvExpenditure = ZERO;
          let pvTransfers = ZERO;
          let pvTransfersEnd = ZERO;
          at.forEach((y, i) => {
            const s = y.s;
            const flow = s.Revenue.minus(s.Opex).minus(s.Tax).minus(s.Additions);
            pvCash = pvCash.plus(flow.plus(s.Disposals).times(df(y.year)));
            pvCashTiming = pvCashTiming.plus(s.Revenue.times(df(y.date.rev)))
              .minus(s.Opex.plus(s.Tax).plus(s.Additions).minus(s.Disposals).times(df(y.date.exp)));
            pvRevenue = pvRevenue.plus(s.Revenue.times(df(y.date.rev)));
            pvExpenditure = pvExpenditure.plus(s.Opex.plus(s.Tax).plus(s.Additions).minus(s.Disposals).times(df(y.date.exp)));
            pvRequirement = pvRequirement.plus((requirements.get(JSON.stringify([version, period, y.fy, end])) ?? ZERO).times(df(y.date.rev)));
            if (i > 0) {
              const transfer = s.Opening.minus(at[i - 1]!.s.Closing);
              pvTransfers = pvTransfers.plus(transfer.times(df(y.date.open)));
              pvTransfersEnd = pvTransfersEnd.plus(transfer.times(df(y.year.minus(1))));
            }
          });
          const last = at[at.length - 1]!;
          const opening = at[0]!.s.Opening;
          const pvClosing = last.s.Closing.times(df(last.date.close));
          const difference = pvCash.plus(last.s.Closing.times(df(last.year))).minus(pvTransfersEnd).minus(opening);
          const timingDifference = pvCashTiming.plus(pvClosing).minus(pvTransfers).minus(opening);
          const basis = at[0]!.date.rev.equals(at[0]!.year) && at[0]!.date.exp.equals(at[0]!.year) ? "end-year" : at[0]!.date.rev.equals(at[0]!.year.minus("0.5")) && at[0]!.date.exp.equals(at[0]!.year.minus("0.5")) ? "mid-year" : "days";
          const daysRequirement = opening.plus(pvTransfers).plus(pvExpenditure).minus(pvClosing);
          const recoveryDifference = pvRevenue.minus(basis === "days" ? daysRequirement : pvRequirement);
          const recoveryPass = recoveryDifference.abs().lte(CONFIRMATION_TOLERANCE);
          const returnPass = timingDifference.abs().lte(CONFIRMATION_TOLERANCE);
          rows.push({
            Version: version,
            Period: period,
            "End point": end,
            "Opening asset value": opening.toString(),
            "PV of cash flows": pvCash.toString(),
            "PV of closing asset value": pvClosing.toString(),
            "PV of transfers": pvTransfers.toString(),
            Difference: difference.toString(),
            Pass: returnPass ? "Yes" : "No",
            "Revenue recovery residual": recoveryDifference.toString(),
            "Revenue recovery tolerance": CONFIRMATION_TOLERANCE,
            "Revenue recovery pass": recoveryPass ? "Yes" : "No",
            "Return timing basis": basis,
            "Return residual": timingDifference.toString(),
            "Return tolerance": CONFIRMATION_TOLERANCE,
            "Return pass": returnPass ? "Yes" : "No",
            "Difference at cash-flow timing": timingDifference.toString(),
          });
        }
      }
    }
    const money = (name: string) => ({ name, role: "fact" as const, type: "decimal" as const, unit: "$000" });
    return {
      name: CONFIRMATION,
      columns: [
        { name: "Version", role: "dimension", type: "string" },
        { name: "Period", role: "dimension", type: "string" },
        { name: "End point", role: "dimension", type: "string" },
        money("Opening asset value"),
        money("PV of cash flows"),
        money("PV of closing asset value"),
        money("PV of transfers"),
        money("Difference"),
        { name: "Pass", role: "attribute", type: "string" },
        money("Difference at cash-flow timing"),
        money("Revenue recovery residual"),
        money("Revenue recovery tolerance"),
        { name: "Revenue recovery pass", role: "attribute", type: "string" },
        { name: "Return timing basis", role: "attribute", type: "string" },
        money("Return residual"),
        money("Return tolerance"),
        { name: "Return pass", role: "attribute", type: "string" },
      ],
      rows,
    };
  },
};
