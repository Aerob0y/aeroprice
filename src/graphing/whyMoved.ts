/**
 * "Why did the price move" (GRA-WHY-001): six small panels, each the chosen pricing beside the one it is compared with,
 * year by year: passengers, opex, capex commissioned, WACC, aeronautical share and the average price per passenger.
 * Pure; sums are exact.
 */
import DecimalBase from "decimal.js";
import type { ChartData } from "../contracts/chart.js";
import type { Table } from "../contracts/table.js";
import { naturalSort } from "./aggregate.js";
import { capexTimingTable, yearEndMonthOf } from "./views.js";
import { waccByYearData } from "./indexViews.js";

const Exact = DecimalBase.clone({ precision: 80, toExpNeg: -80, toExpPos: 80 });
const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
type Results = Readonly<Record<string, Table>>;

export type WhyPanelId = "passengers" | "opex" | "capex" | "wacc" | "aeroShare" | "price";

export interface WhyPanel {
  id: WhyPanelId;
  title: string;
  /** Lines: the chosen pricing, then the compared one (its name), each by year; null where neither has figures. */
  data: ChartData | null;
}

/** One measure of a table summed by FY for a version (rows passing `keep`), exact. */
function byYear(t: Table | undefined, measure: string, version: string, keep: (r: Table["rows"][number]) => boolean = () => true): Map<string, string> {
  const m = new Map<string, InstanceType<typeof Exact>>();
  for (const r of t?.rows ?? []) {
    if (text(r.Version) !== version || !keep(r) || text(r[measure]) === "") continue;
    const fy = text(r.FY);
    m.set(fy, (m.get(fy) ?? new Exact(0)).plus(text(r[measure])));
  }
  return new Map([...m].map(([k, v]) => [k, v.toString()]));
}

function lines(sides: { name: string; values: Map<string, string> }[], unit: string, years?: readonly string[]): ChartData | null {
  const all = years ?? [...new Set(sides.flatMap((s) => [...s.values.keys()]))].sort(naturalSort);
  if (!all.length || sides.every((s) => !s.values.size)) return null;
  return { categories: [...all], series: sides.map((s) => ({ name: s.name, values: all.map((y) => s.values.get(y) ?? null) })), seriesColumn: "Pricing", versions: null, unit };
}

/**
 * GRA-WHY-001: the six panels for `chosen` against `compared` (alone when compared is null), over the years the
 * average price covers: passengers (`average_price`), opex (`opex_forecast`, else `input:opex`), capex by the year it is
 * commissioned (`input:capex`), WACC by year (as the WACC-by-year chart), the aeronautical share of opex
 * (`aero_share`, Measure Opex) and the average price per passenger.
 */
export function whyMovedPanels(results: Results, chosen: string, compared: string | null): WhyPanel[] {
  const versions = [chosen, ...(compared && compared !== chosen ? [compared] : [])];
  const years = [...new Set((results.average_price?.rows ?? []).filter((r) => versions.includes(text(r.Version))).map((r) => text(r.FY)))].sort(naturalSort);
  const yem = yearEndMonthOf(results.timegrid) ?? 6;
  const capex = results["input:capex"] ? capexTimingTable(results["input:capex"], "commissioning", yem) : undefined;
  const opex = results.opex_forecast ?? results["input:opex"];
  const panel = (id: WhyPanelId, title: string, unit: string, of: (v: string) => Map<string, string>): WhyPanel => {
    const data = lines(versions.map((v) => ({ name: v, values: of(v) })), unit, years.length ? years : undefined);
    return { id, title, data };
  };
  const wacc = (v: string) => {
    const d = waccByYearData(results["input:parameters"], results.average_price, v);
    const s = d?.series.find((x) => x.name === "WACC");
    return new Map((d?.categories ?? []).flatMap((c, i) => (s?.values[i] === null || s?.values[i] === undefined ? [] : [[c, String(s.values[i])] as [string, string]])));
  };
  return [
    panel("passengers", "Passengers", "passengers", (v) => byYear(results.average_price, "Passengers", v)),
    panel("opex", "Opex", opex?.columns.find((c) => c.name === "Amount")?.unit ?? "$000", (v) => byYear(opex, "Amount", v)),
    panel("capex", "Capex commissioned", capex?.columns.find((c) => c.name === "Amount")?.unit ?? "$000", (v) => byYear(capex, "Amount", v)),
    panel("wacc", "WACC", "rate", wacc),
    panel("aeroShare", "Aeronautical share of opex", "share", (v) => byYear(results.aero_share, "Priced share", v, (r) => text(r.Measure) === "Opex")),
    panel("price", "Average price per passenger", "$ per passenger", (v) => byYear(results.average_price, "Average price", v)),
  ];
}
