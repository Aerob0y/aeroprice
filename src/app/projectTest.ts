/**
 * Test a project (UI-PROJ-004): a new project typed on the Projects tab, priced as a what-if test project
 * (CALC-SANDBOX-002, 003) on the chosen version, never saved. The form as typed, the mix it asks for, and what the run
 * gives: the project's own price per passenger (CALC-PROJ-004 to 006) and the change in the version's average price.
 * Pure.
 */
import DecimalBase from "decimal.js";
import type { ChartData } from "../contracts/chart.js";
import type { RunMix, TestProject } from "../contracts/run.js";
import type { Table } from "../contracts/table.js";

/** The mix label of the version with the test project added. */
export const WITH_TEST = "With the test project";

export interface ProjectForm {
  name: string;
  /** "Class group / Asset class". */
  cls: string;
  /** Life in years; blank keeps the class's life. */
  life: string;
  pool: string;
  /** Spend by financial year, as typed. */
  spend: Record<number, string>;
  /** Commissioning financial year; blank is the last spend year. */
  commissioned: string;
  /** Opex a year from the year after commissioning; blank adds none. */
  opex: string;
  /** The escalator its opex grows by; blank follows its pool. */
  opexEscalator: string;
  /** "" (as its class), "None", or an index such as CPI. */
  revaluation: string;
}

export const blankForm = (cls = "", pool = ""): ProjectForm => ({ name: "Test project", cls, life: "", pool, spend: {}, commissioned: "", opex: "", opexEscalator: "", revaluation: "" });

const NUMBER = /^\d+(\.\d+)?$/;
const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

/**
 * UI-PROJ-004: the test project the form describes, or the problems that stop it: a blank name or one the capex already
 * has, no spend, an amount or opex that is not a number at or above zero, no asset class, a life that is not a whole
 * number of years, or commissioning before the last spend.
 */
export function formProject(f: ProjectForm, existing: readonly string[]): { project: TestProject | null; problems: string[] } {
  const problems: string[] = [];
  const name = f.name.trim();
  if (name === "") problems.push("Give the project a name");
  else if (existing.some((e) => e.toLowerCase() === name.toLowerCase())) problems.push(`The capex already has a project called "${name}"`);
  const spend: TestProject["spend"] = [];
  for (const [fy, raw] of Object.entries(f.spend).sort()) {
    const t = raw.trim().replace(/,/g, "");
    if (t === "") continue;
    if (!NUMBER.test(t)) { problems.push(`Spend "${raw}" in FY${fy} is not an amount`); continue; }
    if (!new DecimalBase(t).isZero()) spend.push({ fy: Number(fy), amount: t });
  }
  if (!spend.length) problems.push("Enter its spend in at least one year");
  const [classGroup, ...rest] = f.cls.split(" / ");
  const assetClass = rest.join(" / ");
  if (!classGroup || !assetClass) problems.push("Choose an asset class");
  const life = f.life.trim();
  if (life !== "" && !(/^\d+$/.test(life) && Number(life) >= 1)) problems.push(`Life "${f.life}" is not a whole number of years`);
  const opex = f.opex.trim().replace(/,/g, "");
  if (opex !== "" && !NUMBER.test(opex)) problems.push(`Opex "${f.opex}" is not an amount`);
  if (problems.length) return { project: null, problems };
  const last = Math.max(...spend.map((s) => s.fy));
  const com = f.commissioned.trim() === "" ? last : Number(f.commissioned);
  if (com < last) return { project: null, problems: [`Commissioned in FY${com}, before its last spend in FY${last}`] };
  return {
    project: {
      project: name,
      classGroup: classGroup!,
      assetClass,
      ...(life !== "" ? { lifeYears: Number(life) } : {}),
      ...(f.pool ? { pool: f.pool } : {}),
      commissioningFY: com,
      spend,
      ...(opex !== "" && !new DecimalBase(opex).isZero() ? { opexAYear: opex, ...(f.opexEscalator.trim() ? { opexEscalator: f.opexEscalator.trim() } : {}) } : {}),
      ...(f.revaluation.trim() ? { revaluation: f.revaluation.trim() } : {}),
    },
    problems: [],
  };
}

/** The one run a test asks for: the version with the test project added. */
export function testMixes(version: string, project: TestProject): RunMix[] {
  return [{ base: version, label: WITH_TEST, testProjects: [project] }];
}

export interface TestResult {
  /** Each pricing period: the project's own level price per passenger, and the version's average price without and with it. */
  periods: { period: string; own: string | null; without: string | null; with: string | null; change: string | null }[];
  /** By year: the project's own price per passenger and the change in the version's average price. */
  byYear: ChartData;
  /** Its revenue requirement summed over the years, and the part the charges carry, $000. */
  requirement: string;
  charged: string;
}

/** Each period's average price: revenue x 1000 / passengers, summed over its years (the years in order of first use). */
function periodPrices(t: Table | undefined, version: string): Map<string, DecimalBase> {
  const sums = new Map<string, { rev: DecimalBase; pax: DecimalBase }>();
  for (const r of t?.rows ?? []) {
    if (text(r.Version) !== version || text(r.Period) === "" || text(r.Revenue) === "" || text(r.Passengers) === "") continue;
    const s = sums.get(text(r.Period)) ?? { rev: new DecimalBase(0), pax: new DecimalBase(0) };
    sums.set(text(r.Period), { rev: s.rev.plus(text(r.Revenue)), pax: s.pax.plus(text(r.Passengers)) });
  }
  return new Map([...sums].filter(([, s]) => !s.pax.isZero()).map(([p, s]) => [p, s.rev.times(1000).dividedBy(s.pax)]));
}

/**
 * UI-PROJ-004: the test's figures. `average` is the version's own `average_price`; `run` the mix's results. The
 * project's own price is its `project_impacts` Per passenger and Period average per passenger (CALC-PROJ-005, 006);
 * the change is the mix's average price less the version's, by period (revenue over passengers) and by year.
 */
export function testResult(version: string, project: string, average: Table | undefined, run: Readonly<Record<string, Table>> | undefined): TestResult | null {
  const impacts = (run?.project_impacts?.rows ?? []).filter((r) => text(r.Version) === WITH_TEST && text(r.Project) === project);
  if (!impacts.length) return null;
  const without = periodPrices(average, version);
  const withIt = periodPrices(run?.average_price, WITH_TEST);
  const order = [...new Set(impacts.map((r) => text(r.Period)).filter((p) => p !== ""))];
  const periods = order.map((period) => {
    const own = impacts.find((r) => text(r.Period) === period)?.["Period average per passenger"];
    const a = without.get(period);
    const b = withIt.get(period);
    return { period, own: text(own) === "" ? null : new DecimalBase(text(own)).toString(), without: a?.toString() ?? null, with: b?.toString() ?? null, change: a && b ? b.minus(a).toString() : null };
  });
  const yearly = (t: Table | undefined, v: string) => new Map((t?.rows ?? []).filter((r) => text(r.Version) === v && text(r["Average price"]) !== "").map((r) => [text(r.FY), new DecimalBase(text(r["Average price"]))]));
  const a = yearly(average, version);
  const b = yearly(run?.average_price, WITH_TEST);
  const years = impacts.map((r) => text(r.FY));
  const sum = (c: string) => impacts.reduce((s, r) => s.plus(text(r[c]) || "0"), new DecimalBase(0)).toString();
  return {
    periods,
    byYear: {
      categories: years,
      series: [
        { name: "The project on its own", values: impacts.map((r) => (text(r["Per passenger"]) === "" ? null : new DecimalBase(text(r["Per passenger"])).toString())) },
        { name: "Change in the average price", values: years.map((y) => (a.has(y) && b.has(y) ? b.get(y)!.minus(a.get(y)!).toString() : null)) },
      ],
      seriesColumn: "Measure",
      unit: "$ per passenger",
    },
    requirement: sum("Revenue requirement"),
    charged: sum("Charged revenue requirement"),
  };
}
