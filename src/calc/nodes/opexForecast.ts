/**
 * Opex forecast (spec CALC-OPX). Node "opex_forecast": the `input:opex` rows, plus a forecast for the blank
 * years after the input years, for every priced version (one with a WACC). Other versions pass through.
 *
 * Per Pool, from a set year (`From`, default: the year after the version's last year with any opex), a line's
 * blank year takes last year's amount and applies the pool's `Method`:
 *
 *   pax_cpi (default)  last year x (1 + passenger growth) x (1 + CPI)
 *   cpi                last year x (1 + CPI)
 *   flat               last year
 *   manual             nothing (zero until rows are supplied)
 *
 * Passenger growth = the version's total passengers this year / last year - 1 (from `input:traffic`). CPI is the
 * parameter, which holds its last dated rate after the CPI rows end (CALC-PAR-002). Methods and start years are
 * set in the optional `opex_forecast` dataset (Pool, From, Method); a line that has not started (no amount
 * the year before) is not forecast, and years with input rows are never changed.
 */
import type { CalcNode } from "../../contracts/node.js";
import type { Table } from "../../contracts/table.js";
import { Decimal } from "../decimal.js";
import { DEFAULT_OPEX_ESCALATOR, ESCALATORS_DATASET, escalatorLookup, OPEX_ESCALATOR } from "../escalators.js";
import { parameterLookup } from "../parameters.js";
import { fyLabel } from "../time.js";
import { sumByKey } from "../versions.js";
import { PROJECT_OPEX_GROUP, PROJECTS, projectOpex, readProjects } from "../projects.js";
import { ALL_YEARS, inputNodeId } from "./inputs.js";

export const OPEX_FORECAST = "opex_forecast";
export const OPEX_METHODS = ["pax_cpi", "cpi", "flat", "manual"] as const;
/** `manual`, or an escalator's name (the older methods pax_cpi, cpi and flat are escalators too). */
export type OpexMethod = string;

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const fyNum = (fy: unknown) => Number(String(fy).slice(2));

/** Each pool's forecast start year (null: after the input years) and method ("" when blank), from the `opex_forecast` dataset. */
export function opexMethods(table: Table | undefined): Map<string, { from: number | null; method: OpexMethod }> {
  const out = new Map<string, { from: number | null; method: OpexMethod }>();
  for (const r of table?.rows ?? []) {
    const pool = text(r.Pool);
    if (pool === "") throw new Error("opex_forecast: every row needs a Pool");
    if (out.has(pool)) throw new Error(`opex_forecast: pool ${pool} is listed twice`);
    const from = text(r.From);
    const m = /^(?:FY)?(\d{4})$/.exec(from);
    if (from !== "" && !m) throw new Error(`opex_forecast: pool ${pool} From "${from}" should look like FY2033`);
    // A Method is checked as an escalator when the forecast runs (CALC-ESC-001); blank follows the opexEscalator setting.
    out.set(pool, { from: m ? Number(m[1]) : null, method: text(r.Method) });
  }
  return out;
}

/**
 * The opex forecast node; it reads the `opex_forecast` dataset only when that is loaded, and the escalators file's
 * node only when `withEscalators`.
 */
export function opexForecastNode(withMethods: boolean, withEscalators = false, withProjects = false): CalcNode {
  return {
    id: OPEX_FORECAST,
    version: withProjects ? 3 : 2,
    reads: {
      datasets: [...(withMethods ? ["opex_forecast"] : []), ...(withProjects ? [PROJECTS] : [])],
      settings: withProjects ? ["yearEndMonth"] : [],
      optionalSettings: [OPEX_ESCALATOR],
      nodes: [inputNodeId("opex"), inputNodeId("traffic"), inputNodeId("parameters"), "timegrid", ...(withEscalators ? [inputNodeId(ESCALATORS_DATASET)] : []), ...(withProjects ? [inputNodeId("capex")] : [])],
    },
    run({ datasets, settings, nodes }) {
      const opex = nodes[inputNodeId("opex")]!;
      const params = parameterLookup(nodes[inputNodeId("parameters")]!);
      const escalators = escalatorLookup(params, withEscalators ? nodes[inputNodeId(ESCALATORS_DATASET)] : undefined, nodes[inputNodeId("traffic")]!);
      const fallback = text(settings[OPEX_ESCALATOR]) || DEFAULT_OPEX_ESCALATOR;
      const methods = opexMethods(datasets.opex_forecast);
      const methodOf = (pool: string) => methods.get(pool)?.method || fallback;
      // Every pool's method must be manual or a known escalator, even one with no line to forecast.
      for (const pool of methods.keys()) {
        const m = methodOf(pool);
        if (m !== "manual") {
          try {
            escalators.usesTraffic(m);
          } catch (e) {
            throw new Error(`opex_forecast: pool ${pool} Method must be manual or an escalator: ${(e as Error).message}`);
          }
        }
      }
      if (fallback !== "manual") escalators.usesTraffic(fallback);
      const lastFY = Math.max(...nodes.timegrid!.rows.map((r) => fyNum(r.fy)));
      const facts = opex.columns.filter((c) => c.role === "fact").map((c) => c.name);
      const lineCols = opex.columns.filter((c) => c.role !== "fact" && c.name !== "FY" && c.name !== "Version").map((c) => c.name);
      const pools = new Set(opex.rows.map((r) => text(r.Pool)));
      for (const pool of methods.keys()) if (!pools.has(pool)) throw new Error(`opex_forecast: pool ${pool} has no opex`);

      // Every line of a version grows by the same few factors, so each is worked out once (ENG-029).
      const factors = new Map<string, Decimal>();
      const growth = (method: string, version: string, fy: number, pool: string) => {
        const k = `${method}\u0000${version}\u0000${fy}`;
        const known = factors.get(k);
        if (known) return known;
        try {
          const factor = escalators.factor(method, version, fy);
          factors.set(k, factor);
          return factor;
        } catch (e) {
          throw new Error(`opex_forecast: pool ${pool} grows with ${method}, but ${(e as Error).message}`);
        }
      };

      const added: Table["rows"] = [];
      for (const version of params.versions) {
        const own = opex.rows.filter((r) => r.Version === version && r.FY !== ALL_YEARS);
        if (own.length === 0) continue;
        const lastInput = own.reduce((m, r) => Math.max(m, fyNum(r.FY)), -Infinity);
        const lines = new Map<string, Map<number, Table["rows"][number]>>();
        for (const r of own) {
          const k = JSON.stringify(lineCols.map((c) => r[c] ?? null));
          lines.set(k, (lines.get(k) ?? new Map()).set(fyNum(r.FY), r));
        }
        for (const k of [...lines.keys()].sort()) {
          const byYear = lines.get(k)!;
          const pool = text([...byYear.values()][0]!.Pool);
          const from = methods.get(pool)?.from ?? null;
          const method = methodOf(pool);
          if (method === "manual") continue;
          for (let fy = from ?? lastInput + 1; fy <= lastFY; fy++) {
            const prev = byYear.get(fy - 1);
            if (byYear.has(fy) || !prev) continue;
            const factor = growth(method, version, fy, pool);
            const row: Table["rows"][number] = { ...prev, FY: fyLabel(fy) };
            for (const f of facts) row[f] = prev[f] === null || prev[f] === undefined ? null : new Decimal(String(prev[f])).times(factor).toString();
            byYear.set(fy, row);
            added.push(row);
          }
        }
      }
      // Opex the capex projects add (CALC-PROJ-003): one line per project, its first dimension "Capex projects" and the
      // others the project's name.
      if (withProjects) {
        const capex = nodes[inputNodeId("capex")]!;
        const list = readProjects(datasets[PROJECTS], capex, false) ?? [];
        const dims = opex.columns.filter((c) => c.role === "dimension" && !["Version", "FY", "Pool"].includes(c.name)).map((c) => c.name);
        const amountCol = facts.includes("Amount") ? "Amount" : facts[0]!;
        for (const o of projectOpex(list, capex, params.versions, lastFY, Number(settings.yearEndMonth), escalators, methodOf)) {
          const row: Table["rows"][number] = Object.fromEntries(opex.columns.map((c) => [c.name, null]));
          dims.forEach((d, i) => (row[d] = i === 0 && dims.length > 1 ? PROJECT_OPEX_GROUP : o.project));
          row.Version = o.version;
          row.FY = fyLabel(o.fy);
          row.Pool = o.pool;
          row[amountCol] = o.amount.toString();
          added.push(row);
        }
      }
      const keyCols = opex.columns.filter((c) => c.role === "dimension" || c.role === "date").map((c) => c.name);
      return {
        ...opex,
        name: OPEX_FORECAST,
        rows: added.length ? sumByKey([...opex.rows, ...added], opex.columns, keyCols, OPEX_FORECAST) : opex.rows,
      };
    },
  };
}
