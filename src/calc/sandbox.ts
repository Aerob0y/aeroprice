/**
 * What-if sandbox (CALC-SANDBOX-001, 002): traffic growth rates and test projects on a mixed run's resolved inputs.
 * Nothing here is saved; the mix carries the changes and the engine prices them like any other version. Pure.
 */
import { GROWTH_MEASURES, type TestProject, type TrafficGrowth } from "../contracts/run.js";
import type { Cell, Table } from "../contracts/table.js";
import type { ModelState } from "../contracts/state.js";
import { Decimal } from "./decimal.js";
import { PROJECTS } from "./projects.js";
import { REVALUATIONS } from "./revaluations.js";
import { financialYearOf, lastDayOfMonth } from "./time.js";
import { resolveVersion, VERSION_COLUMN } from "./versions.js";

const blank = (v: Cell | undefined) => v === null || v === undefined || String(v).trim() === "";
const same = (like: Cell | undefined, d: Decimal): Cell => (typeof like === "number" ? Number(d.toString()) : d.toString());

/** Each measure's total by financial year in a traffic table, exact. */
export function trafficTotalsOf(traffic: Table, yearEndMonth: number): Record<string, Map<number, Decimal>> {
  const out: Record<string, Map<number, Decimal>> = {};
  for (const m of GROWTH_MEASURES) out[m] = new Map();
  if (!traffic.columns.some((c) => c.name === "Date")) return out;
  for (const r of traffic.rows) {
    if (blank(r.Date)) continue;
    const fy = financialYearOf(String(r.Date), yearEndMonth);
    for (const m of GROWTH_MEASURES) {
      if (blank(r[m])) continue;
      out[m]!.set(fy, (out[m]!.get(fy) ?? new Decimal(0)).plus(String(r[m])));
    }
  }
  return out;
}

/** A version's traffic totals by measure and financial year, resolved with inheritance (for the what-if boxes). */
export function versionTrafficTotals(state: ModelState, version: string): Record<string, Map<number, Decimal>> {
  const traffic = state.datasets.traffic;
  const yem = Number(state.settings.yearEndMonth ?? 6);
  if (!traffic) return trafficTotalsOf({ name: "traffic", columns: [{ name: "Date", role: "date", type: "date" }], rows: [] }, yem);
  const versions = state.datasets.versions;
  const resolved = versions && traffic.columns.some((c) => c.name === VERSION_COLUMN) ? resolveVersion(traffic, versions, version) : traffic;
  return trafficTotalsOf(resolved, yem);
}

/**
 * CALC-SANDBOX-001: set growth rates on a traffic table. For each measure with a rate, the target total of each year
 * after the first is the year before's target times (1 + rate) where a rate is given, else times the table's own
 * growth that year; every row of the year is then scaled by target / own total, a whole number rounded half up where
 * the value was whole. A rate for a year with no traffic, or no traffic the year before, is an error.
 */
export function growTraffic(traffic: Table, growth: readonly TrafficGrowth[], yearEndMonth: number): Table {
  if (!growth.length) return traffic;
  const totals = trafficTotalsOf(traffic, yearEndMonth);
  const factors: Record<string, Map<number, Decimal>> = {};
  for (const m of GROWTH_MEASURES) {
    const rates = new Map(growth.filter((g) => g.measure === m).map((g) => [g.fy, new Decimal(g.rate)] as const));
    if (!rates.size) continue;
    const own = totals[m]!;
    for (const [fy, rate] of rates) {
      if (!own.has(fy)) throw new Error(`What-if growth: no ${m.toLowerCase()} in FY${fy} to grow`);
      if (!own.has(fy - 1) || own.get(fy - 1)!.isZero()) throw new Error(`What-if growth: no ${m.toLowerCase()} in FY${fy - 1} to grow FY${fy} from`);
      if (rate.lt(-1)) throw new Error(`What-if growth: ${m} in FY${fy} cannot fall by more than 100%`);
    }
    const years = [...own.keys()].sort((a, b) => a - b);
    const target = new Map<number, Decimal>();
    const f = new Map<number, Decimal>();
    for (const fy of years) {
      const prevOwn = own.get(fy - 1);
      const prevTarget = target.get(fy - 1);
      const base = own.get(fy)!;
      let t = base;
      const rate = rates.get(fy);
      if (rate !== undefined) t = prevTarget!.times(rate.plus(1));
      else if (prevTarget !== undefined && prevOwn !== undefined && !prevOwn.isZero()) t = base.times(prevTarget).dividedBy(prevOwn);
      target.set(fy, t);
      if (base.isZero() && !t.isZero()) throw new Error(`What-if growth: no ${m.toLowerCase()} in FY${fy} to scale`);
      f.set(fy, base.isZero() ? new Decimal(1) : t.dividedBy(base));
    }
    factors[m] = f;
  }
  return {
    ...traffic,
    rows: traffic.rows.map((r) => {
      if (blank(r.Date)) return r;
      const fy = financialYearOf(String(r.Date), yearEndMonth);
      const next = { ...r };
      for (const [m, f] of Object.entries(factors)) {
        const factor = f.get(fy);
        if (!factor || blank(r[m])) continue;
        const d = new Decimal(String(r[m]));
        next[m] = same(r[m], d.isInteger() ? d.times(factor).toDecimalPlaces(0, Decimal.ROUND_HALF_UP) : d.times(factor));
      }
      return next;
    }),
  };
}

/** The asset class a test project with its own life is filed under, e.g. "Buildings (test, 20 years)". */
export const testClassName = (assetClass: string, life: number) => `${assetClass} (test, ${life} years)`;

/** The group every test project sits in. */
export const TEST_GROUP = "Test projects";

/** The first day of financial year `fy`. */
function fyStart(fy: number, yem: number): string {
  const month = (yem % 12) + 1;
  const year = yem === 12 ? fy : fy - 1;
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

/**
 * CALC-SANDBOX-002: add test projects to the capex (rows in group "Test projects", spent on the first day of each spend
 * year and commissioned on the last day of the commissioning year) and, for each one with its own life, a copy of its
 * asset class named by `testClassName` with that life. A project name already in the capex, an asset class not in
 * asset_classes, spend after commissioning or a negative amount is an error.
 */
export function addTestProjects(datasets: Record<string, Table>, tests: readonly TestProject[], yearEndMonth: number, label: string): Record<string, Table> {
  if (!tests.length) return datasets;
  const capex = datasets.capex;
  const classes = datasets.asset_classes;
  if (!capex) throw new Error("Test project: the model has no capex dataset");
  if (!classes) throw new Error("Test project: the model has no asset_classes dataset");
  const has = (c: string) => capex.columns.some((x) => x.name === c);
  const names = new Set(capex.rows.map((r) => String(r.Project)));
  const like = capex.rows.find((r) => !blank(r.Amount))?.Amount;
  const newRows: Table["rows"] = [];
  const newClasses: Table["rows"] = [];
  const seen = new Set<string>();
  for (const t of tests) {
    if (names.has(t.project) || seen.has(t.project)) throw new Error(`Test project: there is already a project called "${t.project}"`);
    seen.add(t.project);
    const cls = classes.rows.find((r) => String(r["Class group"]) === t.classGroup && String(r["Asset class"]) === t.assetClass);
    if (!cls) throw new Error(`Test project "${t.project}": asset class ${t.classGroup} / ${t.assetClass} is not in asset_classes`);
    let assetClass = t.assetClass;
    if (t.lifeYears !== undefined) {
      assetClass = testClassName(t.assetClass, t.lifeYears);
      const exists = [...classes.rows, ...newClasses].some((r) => String(r["Class group"]) === t.classGroup && String(r["Asset class"]) === assetClass);
      if (!exists) newClasses.push({ ...cls, "Asset class": assetClass, "Life years": typeof cls["Life years"] === "string" ? String(t.lifeYears) : t.lifeYears, ...(String(cls.Method ?? "") === "None" ? { Method: "Straight line" } : {}) });
    }
    for (const s of t.spend) {
      if (s.fy > t.commissioningFY) throw new Error(`Test project "${t.project}": spend in FY${s.fy} is after it is commissioned in FY${t.commissioningFY}`);
      const amount = new Decimal(s.amount);
      if (amount.isNegative()) throw new Error(`Test project "${t.project}": spend in FY${s.fy} is below zero`);
      const row: Record<string, Cell> = Object.fromEntries(capex.columns.map((c) => [c.name, null]));
      const set = (c: string, v: Cell) => { if (has(c)) row[c] = v; };
      set(VERSION_COLUMN, label);
      set("Date", fyStart(s.fy, yearEndMonth));
      set("Plan", "What-if");
      set("Group", TEST_GROUP);
      set("Stream", TEST_GROUP);
      set("Project", t.project);
      set("Class group", t.classGroup);
      set("Asset class", assetClass);
      set("Pool", t.pool ?? null);
      set("Amount", same(like, amount));
      set("Commissioning date", lastDayOfMonth(t.commissioningFY, yearEndMonth));
      newRows.push(row);
    }
  }
  const out: Record<string, Table> = {
    ...datasets,
    capex: { ...capex, rows: [...capex.rows, ...newRows] },
    asset_classes: newClasses.length ? { ...classes, rows: [...classes.rows, ...newClasses] } : classes,
  };
  // CALC-SANDBOX-003: a test project's opex and revaluation are rows of the projects file and a revaluation rule.
  const assumed = tests.filter((t) => t.opexAYear !== undefined || t.revaluation !== undefined);
  if (assumed.length) {
    const projects = datasets[PROJECTS];
    const reval = datasets[REVALUATIONS];
    if (!projects || !reval) throw new Error("Test project: the model has no projects or revaluations table for its opex and revaluation");
    const cols = ["Project", "Opex a year", "Opex escalator"];
    const columns = [...projects.columns, ...cols.filter((c) => !projects.columns.some((x) => x.name === c)).map((name) => ({ name, role: "attribute" as const, type: "string" as const }))];
    const blank = Object.fromEntries(columns.map((c) => [c.name, null])) as Record<string, Cell>;
    // A projects file with versions holds the mix's one version, `label` (CALC-PROJ-008).
    const tag = columns.some((c) => c.name === "Version") ? { Version: label } : {};
    const rows = assumed.filter((t) => t.opexAYear !== undefined).map((t) => ({ ...blank, Project: t.project, "Opex a year": t.opexAYear!, "Opex escalator": t.opexEscalator ?? null, ...tag }));
    out[PROJECTS] = { ...projects, columns, rows: [...projects.rows.map((r) => ({ ...blank, ...r })), ...rows] };
    const rblank = Object.fromEntries(reval.columns.map((c) => [c.name, null])) as Record<string, Cell>;
    const rules = assumed.filter((t) => t.revaluation !== undefined).map((t) => {
      const none = t.revaluation!.toLowerCase() === "none";
      return { ...rblank, Dimension: "Asset", Value: t.project, Index: none ? null : t.revaluation!, Method: none ? "None" : "Opening", ...(reval.columns.some((c) => c.name === "Version") ? { Version: label } : {}) };
    });
    out[REVALUATIONS] = { ...reval, rows: [...reval.rows, ...rules] };
  }
  return out;
}
