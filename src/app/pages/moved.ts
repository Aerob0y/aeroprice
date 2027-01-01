/**
 * What the What moved it page shows (UI-PG-MOVED-001 to 006): the steps from one price to another, between the two scenarios
 * (the classic bridge's own steps, order and runs, read for a whole pricing period) or between one period and the next
 * (the Price page's parts, one period less the other). Steps are to the cent and add to the gap between the two prices
 * as they are written. Pure.
 */
import { Decimal } from "../../calc/decimal.js";
import type { MixedRun } from "../../contracts/run.js";
import type { Table } from "../../contracts/table.js";
import { pricingBridge, type BridgeStep } from "../../graphing/pricingBridge.js";
import { whyMovedPanels, type WhyPanelId } from "../../graphing/whyMoved.js";
import type { FigSeries } from "./figure.js";
import { receiptLines, toCents, type PriceParts } from "./price.js";
import { priceGap, type AnswerRow } from "./trial.js";
import { BLOCK_NAMES, BRIDGE_NAMES, withTerm, type PlainName } from "./words.js";

/** What is compared (UI-PG-MOVED-001): the two scenarios, or one period and the next of the shown one. */
export type Between = "scenarios" | "periods";

/** One step of the picture: what moved, by how much ($ per passenger, to the cent), and the page where it can be changed. */
export interface MoveStep { id: string; name: string; value: number; page?: string | undefined }

const filled = (v: unknown) => v !== null && v !== undefined && v !== "";
/**
 * UI-PG-MOVED-003: a scenario's average price over some years, exact: the passenger charges' revenue over the passengers
 * (`average_price`). `version` is null for a mixed run, which holds one. Null where a year has no price.
 */
export function periodPrice(average: Table | undefined, version: string | null, years: readonly string[]): string | null {
  const want = new Set(years), rows = (average?.rows ?? []).filter((r) => (version === null || String(r.Version) === version) && want.has(String(r.FY)) && filled(r["Average price"]));
  if (!years.length || rows.length !== want.size) return null;
  const sum = (col: string) => rows.reduce((t, r) => t.plus(String(r[col] ?? "0")), new Decimal(0)), passengers = sum("Passengers");
  return passengers.isZero() ? null : sum("Revenue").times(1000).dividedBy(passengers).toString();
}

/** A step's plain name; the step that holds every other input is only "Other income" where that is all it swaps. */
const bridgeName = (s: Pick<BridgeStep, "id" | "datasets">): PlainName => (s.id === "other" && s.datasets.some((d) => d !== "other_revenue") ? { name: "Other inputs" } : BRIDGE_NAMES[s.id] ?? { name: s.id });
const moved = (list: readonly { id: string; name: PlainName; value: number }[]): MoveStep[] =>
  // A step that shows as nothing is left out (UI-PG-MOVED-004).
  list.flatMap((s) => (s.value ? [{ id: s.id, name: withTerm(s.name), value: s.value, page: s.name.page }] : []));

/**
 * UI-PG-MOVED-003: the steps from the compared scenario's price over a period's years to the shown one's, from the mixed
 * runs the classic bridge asks for. Null where a run gave no price for a year of it.
 */
export function scenarioSteps(average: Table | undefined, runs: readonly Pick<MixedRun, "results">[], steps: readonly BridgeStep[], compared: string, shown: string, years: readonly string[]): MoveStep[] | null {
  const stages = [periodPrice(average, compared, years), ...runs.map((r) => periodPrice(r.results.average_price, null, years)), periodPrice(average, shown, years)];
  if (stages.some((s) => s === null)) return null;
  const b = pricingBridge(compared, shown, steps, stages.map((s) => s!));
  // The gap is that of the two prices as written, so it may stand a cent from the exact one.
  const values = toCents(b.steps.map((s) => Number(s.change)), priceGap(Number(b.start), Number(b.end)), 0.011);
  return values && moved(steps.map((s, i) => ({ id: s.id, name: bridgeName(s), value: values[i]! })));
}

const row = (r: AnswerRow) => ({ shown: r.shown, against: null });
/** UI-PG-MOVED-005: the steps from one period's price to the next: each part of the Price page's receipt, the later less the earlier. */
export function periodSteps(parts: PriceParts | null, from: AnswerRow, fromYears: readonly string[], to: AnswerRow, toYears: readonly string[]): MoveStep[] | null {
  const a = receiptLines(parts, row(from), null, fromYears, "kind"), b = receiptLines(parts, row(to), null, toYears, "kind");
  if (!a || !b || !parts) return null;
  const of = (lines: typeof a, id: string) => lines.find((l) => l.id === id)?.value ?? 0;
  return moved(parts.parts.map((p) => ({ id: p.id, name: BLOCK_NAMES[p.id] ?? { name: p.name }, value: priceGap(of(a, p.id), of(b, p.id)) })).map((s) => ({ ...s, value: Math.round(s.value * 100) / 100 })));
}

/** One step of the tiles between periods (UI-PG-MOVED-002): "PSE4 to PSE5". */
export interface PeriodPair { key: string; from: AnswerRow; to: AnswerRow }
export const periodPairs = (answer: readonly AnswerRow[]): PeriodPair[] => answer.slice(1).map((to, i) => ({ key: `${answer[i]!.period} to ${to.period}`, from: answer[i]!, to }));

export interface WentIn { id: WhyPanelId; title: string; unit: string; fmt: (v: number) => string; axis: (v: number) => string; x: string[]; series: FigSeries[] }
/** UI-PG-MOVED-006: what was different going in: passengers, running costs and projects, the shown scenario against the compared one. */
export function wentIn(results: Readonly<Record<string, Table>>, shown: string, against: string): WentIn[] {
  const plain = (v: number) => String(Number(v.toFixed(2)));
  const looks: Partial<Record<WhyPanelId, Pick<WentIn, "title" | "unit" | "fmt">>> = {
    passengers: { title: withTerm(BRIDGE_NAMES.traffic!), unit: "million", fmt: (v) => v.toFixed(2) },
    opex: { title: withTerm(BRIDGE_NAMES.opex!), unit: "$ million", fmt: (v) => v.toFixed(1) },
    capex: { title: withTerm(BRIDGE_NAMES.capex!), unit: "$ million by opening year", fmt: (v) => v.toFixed(1) },
  };
  return whyMovedPanels(results, shown, against).flatMap((p) => {
    const look = looks[p.id];
    if (!look || !p.data) return [];
    const unit = p.data.unit ?? "", per = p.id === "passengers" ? 1e6 : /000$/.test(unit) ? 1e3 : /m(illion)?$/i.test(unit) ? 1 : 1e6;
    return [{ id: p.id, ...look, axis: plain, x: [...p.data.categories], series: p.data.series.map((s, i): FigSeries => ({ name: s.name, role: i ? "against" : "shown", values: s.values.map((v) => (v === null || v === undefined ? null : Number(v) / per)) })) }];
  });
}
/** UI-PG-MOVED-002: what the page opens on: the move that is largest, up or down; the earlier of two alike. */
export const mostMoved = <T>(list: readonly T[], gap: (of: T) => number): T | undefined => list.reduce<T | undefined>((m, x) => (m === undefined || Math.abs(gap(x)) > Math.abs(gap(m)) + 1e-9 ? x : m), undefined);
