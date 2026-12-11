/**
 * Sensitivities (catalogue C30, issue #51): how the average price per passenger moves when WACC, CPI or traffic is
 * moved up and down. Pure. The runs are the engine's mixed runs (ENG-015) with a `shift` (CALC-VER-011), run in the
 * background without saving; this file says which runs to ask for and turns their results into tornado data.
 */
import DecimalBase from "decimal.js";
import type { ChartData } from "../contracts/chart.js";
import type { RunMix } from "../contracts/run.js";
import type { Table } from "../contracts/table.js";
import { averagePriceMeasure, valueIn } from "./bridge.js";

const Exact = DecimalBase.clone({ precision: 80, toExpNeg: -80, toExpPos: 80 });

export type Driver = "wacc" | "cpi" | "traffic";

/** How far each driver moves, as exact decimals: WACC and CPI in rate points (0.01 = 1 point), traffic as a share. */
export type SensitivitySizes = Record<Driver, string>;
export const DEFAULT_SIZES: SensitivitySizes = { wacc: "0.01", cpi: "0.01", traffic: "0.1" };

const DRIVERS: readonly Driver[] = ["wacc", "cpi", "traffic"];

/** The bar name of a driver at a size, e.g. "WACC ± 1 pt", "Traffic ± 10%". */
export function driverName(d: Driver, size: string): string {
  const pct = new Exact(size).abs().times(100).toString();
  return d === "traffic" ? `Traffic ± ${pct}%` : `${d === "wacc" ? "WACC" : "CPI"} ± ${pct} pt`;
}

export interface SensitivityRun {
  driver: Driver | null;
  /** "base", "down" or "up". */
  side: "base" | "down" | "up";
  mix: RunMix;
}

/** GRA-SENS-001: the version's own run, then each driver down and up, every other input the version's own. */
export function sensitivityRuns(version: string, sizes: SensitivitySizes = DEFAULT_SIZES): SensitivityRun[] {
  const runs: SensitivityRun[] = [{ driver: null, side: "base", mix: { base: version } }];
  for (const d of DRIVERS) {
    const size = new Exact(sizes[d]).abs();
    runs.push({ driver: d, side: "down", mix: { base: version, shift: { [d]: size.negated().toString() } } });
    runs.push({ driver: d, side: "up", mix: { base: version, shift: { [d]: size.toString() } } });
  }
  return runs;
}

export const SENS_DOWN = "Driver down";
export const SENS_UP = "Driver up";

export interface Tornado {
  /** One bar per driver, largest swing first; series hold the change from the base price, in $ per passenger. */
  data: ChartData;
  /** The version's own average price per passenger in the year. */
  base: string;
}

/**
 * GRA-SENS-002: tornado data for one year: per driver, the run's average price per passenger less the base run's, for
 * the driver moved down and up, drivers ordered by the size of their swing (largest first, ties in driver order).
 */
export function tornadoData(runs: readonly SensitivityRun[], results: readonly Readonly<Record<string, Table>>[], fy: string, sizes: SensitivitySizes = DEFAULT_SIZES): Tornado {
  if (results.length !== runs.length) throw new Error("Sensitivities need one result per run");
  const measure = averagePriceMeasure(fy);
  const baseAt = runs.findIndex((r) => r.side === "base");
  if (baseAt < 0) throw new Error("Sensitivities need the version's own run");
  const base = valueIn(results[baseAt]!, measure, "Base");
  const bars = DRIVERS.filter((d) => runs.some((r) => r.driver === d)).map((d, order) => {
    const at = (side: "down" | "up") => {
      const i = runs.findIndex((r) => r.driver === d && r.side === side);
      return i < 0 ? null : valueIn(results[i]!, measure, driverName(d, sizes[d])).minus(base);
    };
    const down = at("down");
    const up = at("up");
    const swing = (down ?? new Exact(0)).minus(up ?? new Exact(0)).abs();
    return { name: driverName(d, sizes[d]), down, up, swing, order };
  });
  bars.sort((a, b) => b.swing.comparedTo(a.swing) || a.order - b.order);
  return {
    base: base.toString(),
    data: {
      categories: bars.map((b) => b.name),
      series: [
        { name: SENS_DOWN, values: bars.map((b) => b.down?.toString() ?? null) },
        { name: SENS_UP, values: bars.map((b) => b.up?.toString() ?? null) },
      ],
      seriesColumn: "Move",
      versions: null,
      unit: "$ per passenger",
    },
  };
}
