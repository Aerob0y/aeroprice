/**
 * What-if sandbox (GRA-SANDBOX-001, 002): which background runs to ask for, and the price per passenger of the version
 * against the what-if. The what-if is a mixed run (ENG-015) carrying pricing period, growth, capex and test project
 * changes; it is never saved. Pure.
 */
import DecimalBase from "decimal.js";
import type { ChartData } from "../contracts/chart.js";
import type { CapexEdit, RunMix, TestProject, TrafficGrowth } from "../contracts/run.js";
import type { Table } from "../contracts/table.js";

const Exact = DecimalBase.clone({ precision: 80, toExpNeg: -80, toExpPos: 80 });
type Exact = InstanceType<typeof Exact>;

export const SANDBOX = "What-if";
export const SANDBOX_NO_TESTS = "What-if without test projects";
export const SANDBOX_NODES = ["average_price"];

/** Everything the user has changed in the sandbox. */
export interface SandboxChanges {
  /** The pricingPeriods text to use, or undefined to keep the version's own. */
  pricingPeriods?: string | undefined;
  growth: TrafficGrowth[];
  capex: CapexEdit[];
  testProjects: TestProject[];
}

export const emptySandbox = (): SandboxChanges => ({ growth: [], capex: [], testProjects: [] });

/** True when the sandbox holds no change other than test projects. */
const onlyTests = (c: SandboxChanges) => c.pricingPeriods === undefined && !c.growth.length && !c.capex.length;

export const sandboxEmpty = (c: SandboxChanges) => onlyTests(c) && !c.testProjects.length;

/**
 * GRA-SANDBOX-001: the version's own run, then the what-if with every change; when there are test projects and other
 * changes too, a third run, the what-if without the test projects, so their own cost shows. Nothing when empty.
 */
export function sandboxRuns(version: string, c: SandboxChanges): RunMix[] | null {
  if (sandboxEmpty(c)) return null;
  const rest = {
    ...(c.pricingPeriods !== undefined ? { pricing: { pricingPeriods: c.pricingPeriods } } : {}),
    ...(c.growth.length ? { growth: [...c.growth] } : {}),
    ...(c.capex.length ? { capex: [...c.capex] } : {}),
  };
  const runs: RunMix[] = [{ base: version, label: version }, { base: version, label: SANDBOX, ...rest, ...(c.testProjects.length ? { testProjects: [...c.testProjects] } : {}) }];
  if (c.testProjects.length && !onlyTests(c)) runs.push({ base: version, label: SANDBOX_NO_TESTS, ...rest });
  return runs;
}

export interface SandboxData {
  lines: ChartData;
  /** Rows of $ per passenger by year: the what-if less the version, and what the test projects add (when any). */
  rows: { name: string; values: (string | null)[] }[];
  years: string[];
}

function prices(results: Readonly<Record<string, Table>> | undefined): Map<string, Exact> {
  const out = new Map<string, Exact>();
  for (const r of results?.average_price?.rows ?? []) {
    const v = r["Average price"];
    if (v === null || v === undefined || String(v).trim() === "") continue;
    out.set(String(r.FY), (out.get(String(r.FY)) ?? new Exact(0)).plus(String(v)));
  }
  return out;
}

/**
 * GRA-SANDBOX-002: the average price per passenger of the version and of the what-if over every year either prices,
 * blank where a run has no price (a pricing period moved), and the change rows, exact.
 */
export function sandboxData(version: string, c: SandboxChanges, results: readonly Readonly<Record<string, Table>>[]): SandboxData {
  const own = prices(results[0]);
  const what = prices(results[1]);
  const years = [...new Set([...own.keys(), ...what.keys()])].sort();
  const diff = (a: Map<string, Exact>, b: Map<string, Exact>) => years.map((y) => (a.has(y) && b.has(y) ? a.get(y)!.minus(b.get(y)!).toString() : null));
  const rows = [{ name: `What-if less ${version}`, values: diff(what, own) }];
  if (c.testProjects.length) rows.push({ name: "Test projects add", values: diff(what, results.length > 2 ? prices(results[2]) : own) });
  return {
    lines: {
      categories: years,
      series: [
        { name: version, values: years.map((y) => own.get(y)?.toString() ?? null) },
        { name: SANDBOX, values: years.map((y) => what.get(y)?.toString() ?? null) },
      ],
      seriesColumn: "Run",
      versions: null,
      unit: "$ per passenger",
    },
    rows,
    years,
  };
}
