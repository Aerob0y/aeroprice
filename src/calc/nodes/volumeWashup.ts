/**
 * DRAFT volume (passenger) wash-up (spec CALC-VWASH; options in docs/plans/washup-options.md). Node "volume_washup":
 * for each priced version against its comparison base (as `washup`), "what would the base's prices have been had
 * this version's volumes been known", and what that difference is worth at the start of the next period.
 *
 *   Priced volume   P = the base's charge volume for the year and charge
 *   Outturn volume  A = this version's charge volume (its traffic stands in for the real numbers)
 *   Trigger         = volumeWashupTrigger: blank (off, no rows), "Full" or "0" (any difference),
 *                     "5%" (|A - P| more than 5% of P) or "50000" (more than 50,000 units), each year and charge
 *   Direction       = volumeWashupDirection: "Both", "Higher only" or "Lower only"
 *   Washed-up vol D = P where the trigger is not set off; else A ("Whole difference") or only the part beyond the
 *                     band, P + sign(A - P) x (|A - P| - band) ("Beyond trigger") (volumeWashupShare)
 *   Washed-up price = the base's prices solved again on D (requirement, periods, tilt and locked years unchanged):
 *                     "what would the price have been"
 *   Difference_fy   = base price x (D - P) / 1000   ($000; positive: refund): revenue collected beyond what was priced,
 *                     only in years the trigger is set off. Over a period its present value equals that of
 *                     (base price - washed-up price) x D, since both prices recover the same requirement.
 *   Carried_fy      = Difference_fy x carry factor (as CALC-WASH-003), due from the next period's start
 *
 * Opex and capex do not follow the volumes: only the price is re-solved.
 */
import type { CalcNode } from "../../contracts/node.js";
import type { Table } from "../../contracts/table.js";
import { Decimal } from "../decimal.js";
import { parameterLookup } from "../parameters.js";
import { band, choiceSetting, parseTrigger, triggered } from "../washupTerms.js";
import { BUILDING_BLOCKS } from "./buildingBlocks.js";
import { CHARGE_VOLUMES } from "./chargeVolumes.js";
import { comparisonBases } from "./comparison.js";
import { inputNodeId } from "./inputs.js";
import { PERIODS, TIMING_EARLIER, TIMING_SETTINGS } from "./periods.js";
import { makePricesNode, PAST_PRICES, PRICES } from "./prices.js";
import { carryTerms } from "./washup.js";

export const VOLUME_WASHUP = "volume_washup";
export const VOLUME_WASHUP_SETTINGS = ["volumeWashupTrigger", "volumeWashupShare", "volumeWashupDirection"] as const;
export const VOLUME_SHARES = ["Whole difference", "Beyond trigger"] as const;
export const VOLUME_DIRECTIONS = ["Both", "Higher only", "Lower only"] as const;
const ZERO = new Decimal(0);
const PARAMS = inputNodeId("parameters");
const THOUSAND = new Decimal(1000);

const key = (fy: unknown, charge: unknown) => JSON.stringify([String(fy), String(charge)]);

export function makeVolumeWashupNode(pastPrices: boolean): CalcNode {
  return {
    id: VOLUME_WASHUP,
    version: 2,
    reads: {
      datasets: ["charges", "versions"],
      settings: ["firstFY", "lastFY", "priceEscalation", ...TIMING_SETTINGS],
      optionalSettings: [...TIMING_EARLIER, ...VOLUME_WASHUP_SETTINGS],
      nodes: [BUILDING_BLOCKS, CHARGE_VOLUMES, PERIODS, PARAMS, PRICES, ...(pastPrices ? [inputNodeId(PAST_PRICES)] : [])],
    },
    run({ datasets, settings, nodes }) {
      const trigger = parseTrigger(settings, "volumeWashupTrigger", "");
      const share = choiceSetting(settings, "volumeWashupShare", VOLUME_SHARES);
      const direction = choiceSetting(settings, "volumeWashupDirection", VOLUME_DIRECTIONS);
      const rows: Table["rows"] = [];
      const prices = nodes[PRICES]!;
      const priced = [...new Set(prices.rows.map((r) => String(r.Version)))];
      const pairs = trigger.kind === "off" ? [] : comparisonBases(datasets.versions!, priced);
      const params = parameterLookup(nodes[PARAMS]!);
      const volumes = nodes[CHARGE_VOLUMES]!;
      for (const [outturn, base] of pairs) {
        const actual = new Map<string, Decimal>();
        for (const r of volumes.rows) if (String(r.Version) === outturn) actual.set(key(r.FY, r.Charge), new Decimal(String(r.Volume)));
        // The base's volumes, with the washed-up volume where the trigger is set off.
        const status = new Map<string, { p: Decimal; a: Decimal; d: Decimal; met: boolean }>();
        const washedRows = volumes.rows
          .filter((r) => String(r.Version) === base)
          .map((r) => {
            const p = new Decimal(String(r.Volume));
            const a = actual.get(key(r.FY, r.Charge)) ?? p;
            const diff = a.minus(p);
            const way = direction === "Both" || (direction === "Higher only" ? diff.isPositive() : diff.isNegative());
            const met = way && triggered(trigger, p, a);
            const d = !met ? p : share === "Whole difference" ? a : p.plus(diff.isNegative() ? diff.plus(band(trigger, p)) : diff.minus(band(trigger, p)));
            status.set(key(r.FY, r.Charge), { p, a, d, met });
            return { ...r, Volume: d.toString() };
          });
        const rerun = makePricesNode(pastPrices).run({
          datasets: { charges: datasets.charges! },
          settings: Object.fromEntries(["priceEscalation", "firstFY", "lastFY", ...TIMING_SETTINGS, ...TIMING_EARLIER].filter((k) => settings[k] !== undefined).map((k) => [k, settings[k]!])),
          nodes: {
            [BUILDING_BLOCKS]: nodes[BUILDING_BLOCKS]!,
            [CHARGE_VOLUMES]: { ...volumes, columns: volumes.columns.map((c) => (c.name === "Volume" ? { ...c, type: "decimal" as const } : c)), rows: washedRows },
            [PERIODS]: nodes[PERIODS]!,
            [PARAMS]: { ...nodes[PARAMS]!, rows: nodes[PARAMS]!.rows.filter((r) => String(r.Version) === base) },
            ...(pastPrices ? { [inputNodeId(PAST_PRICES)]: nodes[inputNodeId(PAST_PRICES)]! } : {}),
          },
        });
        const washedPrice = new Map<string, Decimal>();
        for (const r of rerun.rows) washedPrice.set(key(r.FY, r.Charge), new Decimal(String(r.Price)));
        const baseRows = prices.rows.filter((r) => String(r.Version) === base);
        const { factor, nextStart } = carryTerms(baseRows, params, base);
        for (const r of baseRows) {
          const k = key(r.FY, r.Charge);
          const v = status.get(k) ?? { p: ZERO, a: ZERO, d: ZERO, met: false };
          const price = new Decimal(String(r.Price));
          const newPrice = washedPrice.get(k) ?? price;
          const atPriced = price.times(v.d).dividedBy(THOUSAND);
          const atWashed = newPrice.times(v.d).dividedBy(THOUSAND);
          const pricedRevenue = new Decimal(String(r.Revenue));
          const difference = price.times(v.d.minus(v.p)).dividedBy(THOUSAND);
          const f = factor.get(JSON.stringify([String(r.Period), String(r.FY)]))!;
          const carried = difference.times(f);
          rows.push({
            Version: outturn,
            "Base version": base,
            Period: String(r.Period),
            FY: String(r.FY),
            Charge: String(r.Charge),
            Basis: r.Basis ?? null,
            "Priced volume": v.p.toString(),
            "Outturn volume": v.a.toString(),
            "Washed-up volume": v.d.toString(),
            Triggered: v.met ? "Yes" : "No",
            "Priced price": price.toString(),
            "Washed-up price": newPrice.toString(),
            "Priced revenue": pricedRevenue.toString(),
            "Revenue at priced price": atPriced.toString(),
            "Washed-up revenue": atWashed.toString(),
            Difference: difference.toString(),
            "Carry factor": f.toString(),
            "Carried to next period": carried.toString(),
            "Due from": nextStart(String(r.Period)),
            Direction: carried.isZero() ? "None" : carried.isPositive() ? "Refund" : "Recover",
          });
        }
      }
      const money = (name: string) => ({ name, role: "fact" as const, type: "decimal" as const, unit: "$000" });
      const vol = (name: string) => ({ name, role: "fact" as const, type: "decimal" as const, unit: "by basis" });
      const rate = (name: string) => ({ name, role: "fact" as const, type: "decimal" as const, unit: "$ per unit of basis", aggregation: { kind: "none" as const } });
      return {
        name: VOLUME_WASHUP,
        columns: [
          { name: "Version", role: "dimension", type: "string" },
          { name: "Base version", role: "attribute", type: "string" },
          { name: "Period", role: "dimension", type: "string" },
          { name: "FY", role: "dimension", type: "string" },
          { name: "Charge", role: "dimension", type: "string" },
          { name: "Basis", role: "attribute", type: "string" },
          vol("Priced volume"),
          vol("Outturn volume"),
          vol("Washed-up volume"),
          { name: "Triggered", role: "attribute", type: "string" },
          rate("Priced price"),
          rate("Washed-up price"),
          money("Priced revenue"),
          money("Revenue at priced price"),
          money("Washed-up revenue"),
          money("Difference"),
          { name: "Carry factor", role: "fact", type: "decimal", unit: "factor", aggregation: { kind: "none" } },
          money("Carried to next period"),
          { name: "Due from", role: "attribute", type: "string" },
          { name: "Direction", role: "attribute", type: "string" },
        ],
        rows,
      };
    },
  };
}
