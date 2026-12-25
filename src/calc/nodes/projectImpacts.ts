/**
 * Project impacts (spec CALC-PROJ-004 to 006). Node "project_impacts": for every priced version, capex project and
 * financial year, what the project adds to the revenue requirement on its own, built from its own asset lines in the
 * roll-forward and the opex it adds (CALC-PROJ-003), in $000:
 *
 *   Return on capital   = WACC x opening value
 *   Interest            = Leverage x Cost of debt x opening value (0 with `Notional interest` at 0)
 *   Tax                 = Tax rate / (1 - Tax rate) x (Return on capital - Revaluation - Interest + Depreciation
 *                         - Tax depreciation); the project's own share of the tax block, not floored at 0 and with no
 *                         losses carried, so the projects' tax adds up to the change they make before losses
 *   Revenue requirement = Opex + Depreciation - Revaluation + Return on capital + Tax
 *
 * Charged revenue requirement is the part allocated to the end points a charge recovers (by each line's pool and the
 * allocation shares of the year), and Per passenger is that x 1000 / the version's passengers that year ($). Period
 * average per passenger is the charged requirement summed over the pricing period's years x 1000 / the passengers
 * summed over the same years, on every year of the period: a level price per passenger that would pay for the
 * project in the period, before smoothing and the price path.
 */
import type { CalcNode } from "../../contracts/node.js";
import type { Column, Table } from "../../contracts/table.js";
import { Decimal } from "../decimal.js";
import { parameterLookup } from "../parameters.js";
import { assumptionsFor, PROJECT_OPEX_GROUP, PROJECTS, readProjects, revaluationLabel } from "../projects.js";
import { fyLabel } from "../time.js";
import { ALLOCATION } from "./allocation.js";
import { ASSET_ROLL } from "./assetRoll.js";
import { inputNodeId } from "./inputs.js";
import { OPEX_FORECAST } from "./opexForecast.js";
import { PERIODS } from "./periods.js";
import { MODEL_PRICES } from "./prices.js";

export const PROJECT_IMPACTS = "project_impacts";
const ZERO = new Decimal(0);
const PARTS = ["Spend", "Commissioned", "Opening value", "Depreciation", "Revaluation", "Closing value", "Tax depreciation", "Opex"] as const;
type Part = (typeof PARTS)[number];
/** A project's year before anything is added. */
const NOTHING = Object.fromEntries([...PARTS, "Return on capital", "Tax", "Revenue requirement", "Charged revenue requirement"].map((x) => [x, ZERO])) as Record<Part | "Return on capital" | "Tax" | "Revenue requirement" | "Charged revenue requirement", Decimal>;
const NO_PARTS = Object.fromEntries(PARTS.map((x) => [x, ZERO])) as Record<Part, Decimal>;
const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const dec = (v: unknown) => (v === "0" || text(v) === "" ? ZERO : new Decimal(text(v)));
const fyNum = (fy: unknown) => Number(String(fy).slice(2));

/** The project impacts node; it reads the projects file when `withProjects`, and the opex forecast when `withOpex`. */
export function projectImpactsNode(withProjects: boolean, withOpex: boolean): CalcNode {
  return {
    id: PROJECT_IMPACTS,
    version: 3,
    late: true,
    reads: {
      datasets: withProjects ? [PROJECTS] : [],
      settings: [],
      nodes: [ASSET_ROLL, ALLOCATION, MODEL_PRICES, PERIODS, "timegrid", inputNodeId("capex"), inputNodeId("traffic"), inputNodeId("parameters"), ...(withOpex ? [OPEX_FORECAST] : [])],
    },
    run({ datasets, nodes }) {
      const params = parameterLookup(nodes[inputNodeId("parameters")]!);
      const capex = nodes[inputNodeId("capex")]!;
      const listed = withProjects ? readProjects(datasets[PROJECTS], capex, false) ?? [] : [];
      const assumptionOf = (version: string, project: string) => assumptionsFor(listed, version, project);
      const fys = nodes.timegrid!.rows.map((r) => fyNum(r.fy)).sort((a, b) => a - b);
      const inModel = new Set(fys);
      const versions = new Set(params.versions);

      // Each project's plan and group (from its first capex row in the version), and the parts by version, project,
      // year and pool.
      const meta = new Map<string, { plan: string | null; group: string | null }>();
      const parts = new Map<string, Map<string, Record<Part, Decimal>>>();
      const keyOf = (version: string, project: string, fy: number) => `${version}\u0000${project}\u0000${fy}`;
      const add = (version: string, project: string, fy: number, pool: string | null, part: Part, value: unknown) => {
        if (!versions.has(version) || !inModel.has(fy) || text(value) === "") return;
        const key = keyOf(version, project, fy);
        let byPool = parts.get(key);
        if (!byPool) parts.set(key, (byPool = new Map()));
        const p = pool ?? "";
        let rec = byPool.get(p);
        if (!rec) byPool.set(p, (rec = { ...NO_PARTS }));
        if (value === "0") return;
        const d = dec(value);
        // Adding zero leaves a sum as it is, so it is skipped (most parts of most years are zero).
        if (!d.isZero()) rec[part] = rec[part].plus(d);
      };
      const hasCol = (t: Table, c: string) => t.columns.some((x) => x.name === c);
      for (const r of capex.rows) {
        const version = text(r.Version);
        const project = text(r.Project);
        const mk = JSON.stringify([version, project]);
        if (!meta.has(mk)) meta.set(mk, { plan: hasCol(capex, "Plan") ? text(r.Plan) || null : null, group: hasCol(capex, "Group") ? text(r.Group) || null : null });
        add(version, project, fyNum(r.FY), text(r.Pool) || null, "Spend", r.Amount);
      }
      const rolled = nodes[ASSET_ROLL]!.rows;
      for (let i = 0; i < rolled.length; i++) {
        const r = rolled[i]!;
        if (r.Source !== "Capital plan") continue;
        const v = text(r.Version);
        const a = text(r.Asset);
        const fy = fyNum(r.FY);
        const pool = text(r.Pool) || null;
        add(v, a, fy, pool, "Commissioned", r.Additions);
        add(v, a, fy, pool, "Opening value", r.Opening);
        add(v, a, fy, pool, "Depreciation", r.Depreciation);
        add(v, a, fy, pool, "Revaluation", r.Revaluation);
        add(v, a, fy, pool, "Closing value", r.Closing);
        add(v, a, fy, pool, "Tax depreciation", r["Tax depreciation"]);
      }
      // The opex lines CALC-PROJ-003 added: first dimension "Capex projects" and the last the project (or the only
      // dimension the project).
      if (withOpex) {
        const opex = nodes[OPEX_FORECAST]!;
        const dims = opex.columns.filter((c) => c.role === "dimension" && !["Version", "FY", "Pool"].includes(c.name)).map((c) => c.name);
        const amount = opex.columns.some((c) => c.name === "Amount") ? "Amount" : opex.columns.find((c) => c.role === "fact")?.name;
        if (dims.length && amount) {
          for (const r of opex.rows) {
            if (dims.length > 1 && text(r[dims[0]!]) !== PROJECT_OPEX_GROUP) continue;
            const project = text(r[dims[dims.length - 1]!]);
            if (!assumptionOf(text(r.Version), project)?.opexAYear) continue;
            add(text(r.Version), project, fyNum(r.FY), text(r.Pool) || null, "Opex", r[amount]);
          }
        }
      }

      // The share of a pool's cost that reaches a priced end point, by version and year (CALC-PROJ-005).
      const priced = new Map<string, Set<string>>();
      for (const r of nodes[MODEL_PRICES]!.rows) {
        if (text(r.Recovers) === "") continue;
        const set = priced.get(text(r.Version)) ?? new Set<string>();
        priced.set(text(r.Version), set.add(text(r.Recovers)));
      }
      const routes = new Map<string, Table["rows"]>();
      for (const r of nodes[ALLOCATION]!.rows) {
        const k = JSON.stringify([text(r.Version), text(r.FY), text(r.Pool)]);
        routes.set(k, [...(routes.get(k) ?? []), r]);
      }
      const shares = new Map<string, Decimal>();
      const chargedShare = (version: string, fy: number, pool: string) => {
        const k = JSON.stringify([version, fy, pool]);
        let s = shares.get(k);
        if (s) return s;
        const ends = priced.get(version) ?? new Set<string>();
        const list = routes.get(JSON.stringify([version, fyLabel(fy), pool])) ?? routes.get(JSON.stringify(["", fyLabel(fy), pool]));
        s = list ? list.filter((r) => ends.has(text(r["End point"]))).reduce((t, r) => t.plus(dec(r.Share)), ZERO) : ends.has(pool) ? new Decimal(1) : ZERO;
        shares.set(k, s);
        return s;
      };

      const passengers = new Map<string, Decimal>();
      for (const r of nodes[inputNodeId("traffic")]!.rows) {
        if (text(r.Passengers) === "") continue;
        const k = JSON.stringify([text(r.Version), fyNum(r.FY)]);
        passengers.set(k, (passengers.get(k) ?? ZERO).plus(dec(r.Passengers)));
      }
      // Each version's own pricing periods (CALC-PER-006): version -> year -> period.
      const periodsByVersion = new Map<string, Map<number, string>>();
      for (const r of nodes[PERIODS]!.rows) {
        if (text(r.Period) === "") continue;
        const v = text(r.Version);
        periodsByVersion.set(v, (periodsByVersion.get(v) ?? new Map<number, string>()).set(fyNum(r.FY), text(r.Period)));
      }

      /** The version's rates in a year, looked up once for all its projects. */
      const terms = new Map<string, { wacc: Decimal; taxRate: Decimal; taxFactor: Decimal; interestRate: Decimal | null }>();
      const termsOf = (version: string, label: string) => {
        const k = `${version}\u0000${label}`;
        let t = terms.get(k);
        if (!t) {
          const taxRate = params.get(version, label, "Tax rate") ?? ZERO;
          const interest = (params.get(version, label, "Leverage") ?? ZERO).times(params.get(version, label, "Cost of debt") ?? ZERO);
          t = {
            wacc: params.get(version, label, "WACC") ?? ZERO,
            taxRate,
            taxFactor: taxRate.isZero() ? ZERO : taxRate.dividedBy(new Decimal(1).minus(taxRate)),
            interestRate: params.get(version, label, "Notional interest")?.isZero() ? null : interest,
          };
          terms.set(k, t);
        }
        return t;
      };

      // Each version and project with any part that is not zero, every model year.
      const projects = [...new Set([...parts.keys()].map((k) => JSON.stringify(k.split("\u0000").slice(0, 2))))].sort();
      const rows: Table["rows"] = [];
      for (const vp of projects) {
        const [version, project] = JSON.parse(vp) as [string, string];
        const periodOf = periodsByVersion.get(version) ?? new Map<number, string>();
        // A project with nothing in the version (e.g. a renewal another plan sets to zero) has no rows.
        if (fys.every((fy) => [...(parts.get(keyOf(version, project, fy))?.values() ?? [])].every((s) => PARTS.every((x) => s[x].isZero())))) continue;
        const m = meta.get(vp) ?? { plan: null, group: null };
        const a = assumptionOf(version, project);
        const yearRows: { fy: number; charged: Decimal; row: Table["rows"][number] }[] = [];
        for (const fy of fys) {
          // A pool with nothing in the year adds nothing.
          const pools = [...(parts.get(keyOf(version, project, fy)) ?? [])].filter(([, s]) => PARTS.some((x) => !s[x].isZero()));
          const label = fyLabel(fy);
          const { wacc, taxRate, taxFactor, interestRate } = termsOf(version, label);
          const t = { ...NOTHING };
          for (const [pool, s] of pools) {
            const roc = wacc.times(s["Opening value"]);
            const interest = interestRate === null ? ZERO : interestRate.times(s["Opening value"]);
            const before = roc.minus(s.Revaluation).minus(interest).plus(s.Depreciation).minus(s["Tax depreciation"]);
            const tax = taxRate.isZero() ? ZERO : taxFactor.times(before);
            const rr = s.Opex.plus(s.Depreciation).minus(s.Revaluation).plus(roc).plus(tax);
            for (const p of PARTS) if (!s[p].isZero()) t[p] = t[p].plus(s[p]);
            t["Return on capital"] = t["Return on capital"].plus(roc);
            t.Tax = t.Tax.plus(tax);
            t["Revenue requirement"] = t["Revenue requirement"].plus(rr);
            t["Charged revenue requirement"] = t["Charged revenue requirement"].plus(rr.times(chargedShare(version, fy, pool)));
          }
          const pax = passengers.get(JSON.stringify([version, fy]));
          const charged = t["Charged revenue requirement"];
          const perPax = !pax || pax.isZero() ? null : charged.isZero() ? ZERO : charged.times(1000).dividedBy(pax);
          yearRows.push({
            fy,
            charged: t["Charged revenue requirement"],
            row: {
              Version: version,
              FY: label,
              Plan: m.plan,
              Group: m.group,
              Project: project,
              Status: a?.status ?? null,
              Description: a?.description ?? null,
              "Own revaluation": revaluationLabel(a),
              "Opex a year": a?.opexAYear ? a.opexAYear.toString() : null,
              Period: periodOf.get(fy) ?? null,
              Spend: t.Spend.toString(),
              Commissioned: t.Commissioned.toString(),
              "Opening value": t["Opening value"].toString(),
              Depreciation: t.Depreciation.toString(),
              Revaluation: t.Revaluation.toString(),
              "Closing value": t["Closing value"].toString(),
              "Return on capital": t["Return on capital"].toString(),
              Tax: t.Tax.toString(),
              Opex: t.Opex.toString(),
              "Revenue requirement": t["Revenue requirement"].toString(),
              "Charged revenue requirement": t["Charged revenue requirement"].toString(),
              "Per passenger": perPax === null ? null : perPax.toString(),
              "Period average per passenger": null,
            },
          });
        }
        // The level price per passenger over each pricing period (CALC-PROJ-006).
        const byPeriod = new Map<string, { charged: Decimal; pax: Decimal; missing: boolean }>();
        for (const y of yearRows) {
          const period = periodOf.get(y.fy);
          if (!period) continue;
          const s = byPeriod.get(period) ?? { charged: ZERO, pax: ZERO, missing: false };
          const pax = passengers.get(JSON.stringify([version, y.fy]));
          byPeriod.set(period, { charged: s.charged.plus(y.charged), pax: s.pax.plus(pax ?? ZERO), missing: s.missing || !pax });
        }
        const averages = new Map([...byPeriod].map(([period, s]) => [period, s.missing || s.pax.isZero() ? null : s.charged.times(1000).dividedBy(s.pax).toString()]));
        for (const y of yearRows) {
          y.row["Period average per passenger"] = averages.get(periodOf.get(y.fy) ?? "") ?? null;
          rows.push(y.row);
        }
      }
      const money = (name: string, snapshot = false): Column => ({ name, role: "fact", type: "decimal", unit: "$000", ...(snapshot ? { aggregation: { kind: "snapshot" as const, period: "FY" } } : {}) });
      const perPax = (name: string): Column => ({ name, role: "fact", type: "decimal", unit: "$ per passenger", aggregation: { kind: "snapshot", period: "FY" } });
      const levels = ["Plan", "Group", "Project"].filter((c) => c === "Project" || hasCol(capex, c));
      return {
        name: PROJECT_IMPACTS,
        columns: [
          { name: "Version", role: "dimension", type: "string" },
          { name: "FY", role: "dimension", type: "string" },
          ...levels.filter((c) => c !== "Project").map((name): Column => ({ name, role: "dimension", type: "string" })),
          { name: "Project", role: "dimension", type: "string" },
          { name: "Status", role: "attribute", type: "string" },
          { name: "Description", role: "attribute", type: "string" },
          { name: "Own revaluation", role: "attribute", type: "string" },
          { name: "Opex a year", role: "attribute", type: "string" },
          { name: "Period", role: "attribute", type: "string" },
          money("Spend"),
          money("Commissioned"),
          money("Opening value", true),
          money("Depreciation"),
          money("Revaluation"),
          money("Closing value", true),
          money("Return on capital"),
          money("Tax"),
          money("Opex"),
          money("Revenue requirement"),
          money("Charged revenue requirement"),
          perPax("Per passenger"),
          perPax("Period average per passenger"),
        ],
        rows: levels.length === 3 ? rows : rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !((k === "Plan" || k === "Group") && !levels.includes(k))))),
        ...(levels.length > 1 ? { hierarchies: [{ name: "Capital plan", levels }] } : {}),
      };
    },
  };
}
