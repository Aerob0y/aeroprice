/**
 * Escalator rates (spec CALC-ESC-005). Node "escalator_rates": for each priced version (one with a WACC) and each model
 * year after the first, the growth rate of every escalator the model can use or uses: Flat (a constant index of 1), CPI, each traffic fact, each
 * escalator in the `escalators` file, and each one named by the opex forecast or a setting. A rate that cannot be
 * worked out for a year (no traffic that year or the year before, no CPI) is blank, never an error: this table is
 * for reading, and the nodes that use an escalator report their own errors.
 */
import type { CalcNode } from "../../contracts/node.js";
import type { Table } from "../../contracts/table.js";
import { DEFAULT_OPEX_ESCALATOR, ESCALATORS_DATASET, escalatorLookup, METHOD_ALIASES, OPEX_ESCALATOR, REVALUATION_ESCALATOR } from "../escalators.js";
import { parameterLookup } from "../parameters.js";
import { intSetting } from "../settings.js";
import { fyLabel } from "../time.js";
import { EXTEND_SETTINGS, NO_EXTENSION } from "./extend.js";
import { inputNodeId } from "./inputs.js";

export const ESCALATOR_RATES = "escalator_rates";
const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

export function escalatorRatesNode(withTraffic: boolean, withEscalators: boolean, withMethods: boolean): CalcNode {
  const named = [OPEX_ESCALATOR, REVALUATION_ESCALATOR, ...Object.values(EXTEND_SETTINGS)];
  return {
    id: ESCALATOR_RATES,
    version: 3,
    reads: {
      datasets: withMethods ? ["opex_forecast"] : [],
      settings: ["firstFY", "lastFY"],
      optionalSettings: named,
      nodes: [inputNodeId("parameters"), ...(withTraffic ? [inputNodeId("traffic")] : []), ...(withEscalators ? [inputNodeId(ESCALATORS_DATASET)] : [])],
    },
    run({ datasets, settings, nodes }) {
      const first = intSetting(settings, "firstFY");
      const last = intSetting(settings, "lastFY");
      const params = parameterLookup(nodes[inputNodeId("parameters")]!);
      const esc = escalatorLookup(params, withEscalators ? nodes[inputNodeId(ESCALATORS_DATASET)] : undefined, withTraffic ? nodes[inputNodeId("traffic")] : undefined);
      // Built-ins first, then the file's, then any other name in use, each once (an older method by its escalator).
      const names: string[] = [];
      const add = (n: string) => {
        const name = /^(flat|constant)$/i.test(n) ? "Flat" : (METHOD_ALIASES[n] ?? n);
        if (name !== "" && name !== "manual" && !names.some((x) => x.toLowerCase() === name.toLowerCase())) names.push(name);
      };
      ["Flat", "CPI", ...esc.trafficFacts, ...(esc.trafficFacts.includes("Passengers") ? [DEFAULT_OPEX_ESCALATOR] : []), ...esc.defined].forEach(add);
      for (const r of datasets.opex_forecast?.rows ?? []) add(text(r.Method));
      for (const k of named) if (text(settings[k]).toLowerCase() !== NO_EXTENSION.toLowerCase()) add(text(settings[k]));
      const rows: Table["rows"] = [];
      for (const version of params.versions) {
        for (const name of names) {
          for (let fy = first + 1; fy <= last; fy++) {
            let rate: string | null;
            try {
              rate = esc.rate(name, version, fy).toString();
            } catch {
              rate = null;
            }
            rows.push({ Version: version, FY: fyLabel(fy), Escalator: name, Rate: rate });
          }
        }
      }
      return {
        name: ESCALATOR_RATES,
        columns: [
          { name: "Version", role: "dimension", type: "string" },
          { name: "FY", role: "dimension", type: "string" },
          { name: "Escalator", role: "dimension", type: "string" },
          { name: "Rate", role: "fact", type: "decimal", unit: "rate" },
        ],
        rows,
      };
    },
  };
}
