/**
 * Horizon checks (spec CALC-HOR). Node "horizon_checks": warnings, not errors, about the model's horizons.
 * Each row is one warning; the engine copies the `Warning` column into the run report (ENG-018).
 *
 *   Asset horizon      a priced version whose asset roll-forward stops before the last priced year
 *   Opex horizon       a priced version whose opex (after the forecast) stops before the last priced year
 *   Traffic horizon    a priced version whose traffic (after any extension) stops before the last priced year
 *
 * Each warning says how to extend the input with an escalator (CALC-HOR-003).
 * The last priced year is the last year of any pricing period, global or a charge's own, within the model.
 */
import { WARNING_COLUMN, type CalcNode } from "../../contracts/node.js";
import type { Table } from "../../contracts/table.js";
import { parameterLookup } from "../parameters.js";
import { intSetting, stringSetting } from "../settings.js";
import { fyLabel } from "../time.js";
import { ASSET_ROLL } from "./assetRoll.js";
import { inputNodeId } from "./inputs.js";
import { parsePeriods, type PricingPeriod } from "./periods.js";

export const HORIZON_CHECKS = "horizon_checks";

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const fyNum = (fy: unknown) => Number(String(fy).slice(2));

/** How to extend each input past its last year, added to its warning (CALC-HOR-003). */
const REMEDY: Readonly<Record<string, string>> = {
  "Opex horizon": "Grow its pools with an escalator in the opex forecast file, or set Settings > Opex pools not listed grow with",
  "Traffic horizon": "Set Settings > Traffic past its last year grows with, e.g. CPI, 2% or an escalator from the escalators file",
};

/**
 * Horizon checks over the opex the model prices on (the forecast node, or `input:opex`); `notForecast` says why opex
 * is not forecast ("" when it is); `withTraffic` adds the traffic check.
 */
export function horizonChecksNode(opexSource: string, notForecast = "", withTraffic = false): CalcNode {
  return {
    id: HORIZON_CHECKS,
    version: 4,
    reads: {
      datasets: ["charges"],
      settings: ["firstFY", "lastFY", "pricingPeriods"],
      nodes: [ASSET_ROLL, opexSource, inputNodeId("parameters"), ...(withTraffic ? [inputNodeId("traffic")] : [])],
    },
    run({ datasets, settings, nodes }) {
      const firstFY = intSetting(settings, "firstFY");
      const lastFY = intSetting(settings, "lastFY");
      const rows: Table["rows"] = [];
      const warn = (version: string | null, check: string, subject: string, message: string) =>
        rows.push({ Version: version, Check: check, Subject: subject, [WARNING_COLUMN]: message });

      const sets: [string, PricingPeriod[]][] = [["pricingPeriods", parsePeriods(stringSetting(settings, "pricingPeriods"), firstFY, lastFY)]];
      for (const c of [...datasets.charges!.rows].sort((a, b) => (String(a.Charge) < String(b.Charge) ? -1 : 1))) {
        const own = text(c.Periods);
        if (own !== "") sets.push([`charge "${String(c.Charge)}"`, parsePeriods(own, firstFY, lastFY, `charges: "${String(c.Charge)}" Periods`)]);
      }
      let lastPriced = 0;
      for (const [, periods] of sets) {
        for (const p of periods) {
          // A period running past lastFY is priced to lastFY without a warning (CALC-PER-004).
          lastPriced = Math.max(lastPriced, p.last);
        }
      }

      const lastYear = (t: Table, version: string) => {
        // A loop, not Math.max(...): a large model's roll-forward has far more rows than the call stack takes.
        let last: number | null = null;
        for (const r of t.rows) {
          if (r.Version === version && /^FY\d{4}$/.test(String(r.FY))) last = Math.max(last ?? 0, fyNum(r.FY));
        }
        return last;
      };
      if (lastPriced > 0) {
        for (const version of parameterLookup(nodes[inputNodeId("parameters")]!).versions) {
          const checks: [string, string, Table][] = [["Asset horizon", "asset roll-forward", nodes[ASSET_ROLL]!], ["Opex horizon", "opex", nodes[opexSource]!]];
          if (withTraffic) checks.push(["Traffic horizon", "traffic", nodes[inputNodeId("traffic")]!]);
          for (const [check, what, t] of checks) {
            // Traffic is checked only for a version that has dated traffic of its own; undated traffic covers every year.
            if (check === "Traffic horizon" && !t.rows.some((r) => r.Version === version)) continue;
            if (check === "Traffic horizon" && t.rows.some((r) => r.Version === version && !/^FY\d{4}$/.test(String(r.FY)))) continue;
            const last = lastYear(t, version);
            if (last === null || last < lastPriced) {
              const why = check === "Opex horizon" && notForecast ? ` (${notForecast})` : "";
              warn(version, check, what, `The ${what} for ${version} ${last === null ? "has no years" : `stops in ${fyLabel(last)}`}, before the last priced year ${fyLabel(lastPriced)}${why}${REMEDY[check] ? `. ${REMEDY[check]}` : ""}`);
            }
          }
        }
      }
      return {
        name: HORIZON_CHECKS,
        columns: [
          { name: "Version", role: "dimension", type: "string" },
          { name: "Check", role: "dimension", type: "string" },
          { name: "Subject", role: "dimension", type: "string" },
          { name: WARNING_COLUMN, role: "attribute", type: "string" },
        ],
        rows,
      };
    },
  };
}
