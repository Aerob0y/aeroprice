/**
 * Inputs extended past their forecast (spec CALC-EXT). With setting `extendTraffic` (or `extendOtherRevenue`) naming
 * an escalator (CALC-ESC-001), the input node `input:traffic` (or `input:other_revenue`) gives, for each priced version
 * (one with a WACC), each line (the row without Version, FY and facts) that has a row in the version's last input
 * year a row in every later model year up to `lastFY`: last year's row with each fact x (1 + the escalator's growth).
 * Traffic facts are rounded to whole numbers each year (half up), as volumes must be (CALC-CHG-002). A blank setting
 * uses the default (CALC-EXT-003): traffic held flat, other revenue by Passengers x CPI (CPI without traffic); "None"
 * leaves the input as it is. Traffic may not be extended by an escalator that grows with traffic.
 */
import type { CalcNode } from "../../contracts/node.js";
import type { Table } from "../../contracts/table.js";
import { Decimal } from "../decimal.js";
import { ESCALATORS_DATASET, escalatorLookup } from "../escalators.js";
import { parameterLookup } from "../parameters.js";
import { intSetting } from "../settings.js";
import { fyLabel } from "../time.js";
import { sumByKey } from "../versions.js";
import { ALL_YEARS, inputNode, inputNodeId } from "./inputs.js";

/** The datasets that can be extended, and the setting naming each one's escalator. */
export const EXTEND_SETTINGS: Readonly<Record<string, string>> = { traffic: "extendTraffic", other_revenue: "extendOtherRevenue" };

/** What a blank setting extends by (CALC-EXT-003), with and without traffic loaded. */
export const EXTEND_DEFAULTS: Readonly<Record<string, { withTraffic: string; without: string }>> = {
  traffic: { withTraffic: "Flat", without: "Flat" },
  other_revenue: { withTraffic: "Passengers x CPI", without: "CPI" },
};

/** The setting value that turns the extension off. */
export const NO_EXTENSION = "None";

/** The escalator a setting value extends by ("" for none), and whether it is the default. */
export function extendEscalator(dataset: string, value: unknown, withTraffic: boolean): { escalator: string; byDefault: boolean } {
  const raw = text(value);
  if (raw.toLowerCase() === NO_EXTENSION.toLowerCase()) return { escalator: "", byDefault: false };
  if (raw !== "") return { escalator: raw, byDefault: false };
  const d = EXTEND_DEFAULTS[dataset]!;
  return { escalator: dataset === "traffic" || withTraffic ? d.withTraffic : d.without, byDefault: true };
}

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const fyNum = (fy: unknown) => Number(String(fy).slice(2));

/**
 * The input node for `dataset`, extended past its last year by the escalator its setting names. `withTraffic`: the
 * traffic node is loaded (escalators for other datasets may grow with it); `withEscalators`: the escalators file is.
 */
export function extendedInputNode(dataset: string, withVersions: boolean, withTraffic: boolean, withEscalators: boolean): CalcNode {
  const base = inputNode(dataset, withVersions);
  const key = EXTEND_SETTINGS[dataset];
  if (!key) throw new Error(`${dataset} cannot be extended`);
  const isTraffic = dataset === "traffic";
  return {
    ...base,
    version: 3,
    reads: {
      datasets: base.reads.datasets,
      settings: [...base.reads.settings, "lastFY"],
      optionalSettings: [key],
      nodes: [inputNodeId("parameters"), ...(withEscalators ? [inputNodeId(ESCALATORS_DATASET)] : []), ...(!isTraffic && withTraffic ? [inputNodeId("traffic")] : [])],
    },
    run(ctx) {
      const table = base.run({ ...ctx, nodes: {} });
      const { escalator, byDefault } = extendEscalator(dataset, ctx.settings[key], withTraffic);
      if (escalator === "" || !table.columns.some((c) => c.name === "FY") || !table.columns.some((c) => c.name === "Version")) return table;
      const params = parameterLookup(ctx.nodes[inputNodeId("parameters")]!);
      const traffic = isTraffic ? undefined : ctx.nodes[inputNodeId("traffic")];
      const trafficFacts = isTraffic ? table.columns.filter((c) => c.role === "fact").map((c) => c.name) : [];
      const escalators = escalatorLookup(params, withEscalators ? ctx.nodes[inputNodeId(ESCALATORS_DATASET)] : undefined, traffic, trafficFacts);
      if (isTraffic && escalators.usesTraffic(escalator)) throw new Error(`${key}: traffic cannot be extended by "${escalator}", which grows with traffic; use CPI, a rate such as 2%, or an escalator from the escalators file`);
      escalators.usesTraffic(escalator);
      const lastFY = intSetting(ctx.settings, "lastFY");
      const facts = table.columns.filter((c) => c.role === "fact");
      const lineCols = table.columns.filter((c) => c.role !== "fact" && c.name !== "FY" && c.name !== "Version").map((c) => c.name);

      const added: Table["rows"] = [];
      for (const version of params.versions) {
        const own = table.rows.filter((r) => r.Version === version && r.FY !== ALL_YEARS);
        if (own.length === 0) continue;
        const lastInput = own.reduce((m, r) => Math.max(m, fyNum(r.FY)), -Infinity);
        const lines = new Map<string, Table["rows"][number]>();
        for (const r of own) if (fyNum(r.FY) === lastInput) lines.set(JSON.stringify(lineCols.map((c) => r[c] ?? null)), r);
        for (let fy = lastInput + 1; fy <= lastFY; fy++) {
          let factor: Decimal;
          try {
            factor = escalators.factor(escalator, version, fy);
          } catch (e) {
            // A default the model cannot follow (e.g. no CPI) leaves the input as it is; horizon checks then warn.
            if (byDefault) return table;
            throw new Error(`${key}: ${(e as Error).message}`);
          }
          for (const k of [...lines.keys()].sort()) {
            const prev = lines.get(k)!;
            const row: Table["rows"][number] = { ...prev, FY: fyLabel(fy) };
            for (const { name, type } of facts) {
              if (prev[name] === null || prev[name] === undefined) continue;
              const v = new Decimal(String(prev[name])).times(factor);
              // Whole numbers stay whole: every traffic fact, and any whole-number column.
              const whole = isTraffic || type === "integer" ? v.toDecimalPlaces(0, Decimal.ROUND_HALF_UP) : v;
              row[name] = type === "integer" ? whole.toNumber() : whole.toString();
            }
            lines.set(k, row);
            added.push(row);
          }
        }
      }
      const keyCols = table.columns.filter((c) => c.role === "dimension" || c.role === "date").map((c) => c.name);
      return added.length ? { ...table, rows: sumByKey([...table.rows, ...added], table.columns, keyCols, table.name) } : table;
    },
  };
}
