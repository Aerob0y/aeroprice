/**
 * The Wash-ups tab's charts (UI-WASHUP-001 to 003) for one version: what each wash-up carries to the next pricing
 * period, what it washes up each year, when it is paid and the price change the payments make. From the `washups` and
 * `washup_payments` nodes when the model has a washups file; else from the settings-driven `washup` (capex timing and
 * amount, "Together") and `volume_washup` nodes, each paid as one amount at the start of the next period.
 * Pure, so the figures can be tested.
 */
import Decimal from "decimal.js";
import type { ChartData } from "../contracts/chart.js";
import type { Table } from "../contracts/table.js";
import { naturalSort } from "./aggregate.js";

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const num = (v: unknown) => new Decimal(text(v) || "0");

/** The wash-up names used without a washups file. */
export const SETTINGS_CAPEX = "Capex (Settings)";
export const SETTINGS_VOLUMES = "Volumes (Settings)";

/** One washed-up year and charge of one wash-up, whatever node it came from. */
export interface WashupLine {
  washup: string;
  version: string;
  base: string;
  period: string;
  fy: string;
  charge: string;
  washed: Decimal;
  carried: Decimal;
  due: string;
}

/** One payment: a wash-up's amount paid in a year for a charge, and the price change it makes. */
export interface WashupPayment {
  washup: string;
  version: string;
  charge: string;
  fy: string;
  payment: Decimal;
  priceChange: Decimal | null;
}

/** The version's wash-up lines (UI-WASHUP-001): the washups file's, else the settings' ones. */
export function washupLines(results: Readonly<Record<string, Table>>, version: string): WashupLine[] {
  const line = (washup: string, r: Table["rows"][number], washed: unknown): WashupLine => ({
    washup,
    version,
    base: text(r["Base version"]),
    period: text(r.Period),
    fy: text(r.FY),
    charge: text(r.Charge),
    washed: num(washed),
    carried: num(r["Carried to next period"]),
    due: text(r["Due from"]),
  });
  const file = results.washups;
  if (file) return file.rows.filter((r) => text(r.Version) === version).map((r) => line(text(r["Wash-up"]), r, r["Washed up"]));
  const out: WashupLine[] = [];
  for (const r of results.washup?.rows ?? []) if (text(r.Version) === version && text(r.Attribution) === "Together") out.push(line(SETTINGS_CAPEX, r, r.Difference));
  for (const r of results.volume_washup?.rows ?? []) if (text(r.Version) === version) out.push(line(SETTINGS_VOLUMES, r, r.Difference));
  return out;
}

/** The version's payments (UI-WASHUP-002): `washup_payments`, else each period's carried total paid at its due year. */
export function washupPaymentsOf(results: Readonly<Record<string, Table>>, version: string): WashupPayment[] {
  const paid = results.washup_payments;
  if (paid) {
    return paid.rows
      .filter((r) => text(r.Version) === version)
      .map((r) => ({ washup: text(r["Wash-up"]), version, charge: text(r.Charge), fy: text(r.FY), payment: num(r.Payment), priceChange: text(r["Price change"]) === "" ? null : num(r["Price change"]) }));
  }
  const sums = new Map<string, WashupPayment>();
  for (const l of washupLines(results, version)) {
    const k = JSON.stringify([l.washup, l.charge, l.due]);
    const s = sums.get(k);
    sums.set(k, { washup: l.washup, version, charge: l.charge, fy: l.due, payment: (s?.payment ?? new Decimal(0)).plus(l.carried), priceChange: null });
  }
  return [...sums.values()];
}

/** A wash-up by category chart: one series per wash-up, summed into each category; null when every value is zero. */
function byWashup<T extends { washup: string }>(items: readonly T[], category: (t: T) => string, value: (t: T) => Decimal, categories?: string[]): ChartData | null {
  const cats = categories ?? [...new Set(items.map(category))].sort(naturalSort);
  const names = [...new Set(items.map((i) => i.washup))];
  if (!cats.length || !names.length) return null;
  const sums = new Map<string, Decimal>();
  for (const i of items) {
    const k = JSON.stringify([i.washup, category(i)]);
    sums.set(k, (sums.get(k) ?? new Decimal(0)).plus(value(i)));
  }
  const series = names.map((name) => ({ name, values: cats.map((c) => (sums.get(JSON.stringify([name, c])) ?? new Decimal(0)).toString()) }));
  return { categories: cats, series, seriesColumn: "Wash-up", unit: "$000" };
}

/**
 * UI-WASHUP-001: what each wash-up carries to the start of the next period, one bar group per period named with the
 * year it is due from (positive: a refund to airlines).
 */
export function washupPeriodData(results: Readonly<Record<string, Table>>, version: string): ChartData | null {
  const lines = washupLines(results, version);
  const label = (l: WashupLine) => `${l.period} (due ${l.due})`;
  const order = [...new Map(lines.map((l) => [l.period, label(l)])).entries()].sort((a, b) => naturalSort(a[0], b[0])).map((e) => e[1]);
  return byWashup(lines, label, (l) => l.carried, order);
}

/** UI-WASHUP-001: what each wash-up washes up in each year it is earned, before carrying. */
export function washupYearData(results: Readonly<Record<string, Table>>, version: string): ChartData | null {
  return byWashup(washupLines(results, version), (l) => l.fy, (l) => l.washed);
}

/** UI-WASHUP-002: each wash-up's payments by the year they are paid. */
export function washupPaymentData(results: Readonly<Record<string, Table>>, version: string): ChartData | null {
  return byWashup(washupPaymentsOf(results, version), (p) => p.fy, (p) => p.payment);
}

/**
 * UI-WASHUP-003: the price change the payments make, every wash-up together, one line per charge by the year paid
 * ($ per unit of the charge's basis; a refund lowers the price). Only with a washups file, and only years with a volume.
 */
export function washupPriceData(results: Readonly<Record<string, Table>>, version: string): ChartData | null {
  if (!results.washup_payments) return null;
  const payments = washupPaymentsOf(results, version).filter((p) => p.priceChange !== null);
  const years = [...new Set(payments.map((p) => p.fy))].sort(naturalSort);
  const charges = [...new Set(payments.map((p) => p.charge))];
  if (!years.length) return null;
  const sums = new Map<string, Decimal>();
  for (const p of payments) {
    const k = JSON.stringify([p.charge, p.fy]);
    sums.set(k, (sums.get(k) ?? new Decimal(0)).plus(p.priceChange!));
  }
  const series = charges.map((name) => ({ name, values: years.map((fy) => sums.get(JSON.stringify([name, fy]))?.toString() ?? null) }));
  return { categories: years, series, seriesColumn: "Charge", unit: "$ per unit of basis" };
}
