/**
 * Input control totals (INP-CTRL-001 to 003): totals of the loaded inputs to tick off against the airport's own
 * systems: opening asset value by class, opex by version and year, capex by version, plan and year, passengers by
 * version and year. Each line has a stable key so the source figure the user types can be kept in the save file, and
 * a status: matches, differs by an amount, not a number, or not checked. Totals are of the rows as loaded (each
 * version's own rows; nothing inherited or forecast), so they are what the source files should add to. Pure.
 */
import DecimalBase from "decimal.js";
import type { Cell, Table } from "../contracts/table.js";

/** Wide enough that sums of input decimals are exact. */
const Decimal = DecimalBase.clone({ precision: 80, toExpNeg: -40, toExpPos: 40 });
type Decimal = InstanceType<typeof Decimal>;

export interface ControlDef {
  id: string;
  title: string;
  /** The input result it adds up. */
  node: string;
  measure: string;
  /** The columns each line is split by, in order. */
  by: string[];
}

/** The four controls, in the order the page shows them. */
export const CONTROLS: readonly ControlDef[] = [
  { id: "assets", title: "Opening asset value by class", node: "input:assets", measure: "Opening book value", by: ["Class group", "Asset class"] },
  { id: "opex", title: "Opex by year", node: "input:opex", measure: "Amount", by: ["Version", "FY"] },
  { id: "capex", title: "Capex by plan and year", node: "input:capex", measure: "Amount", by: ["Version", "Plan", "FY"] },
  { id: "passengers", title: "Passengers by year", node: "input:traffic", measure: "Passengers", by: ["Version", "FY"] },
];

export interface ControlLine {
  /** Kept with the entered figure in the save file: the control and the line's labels. */
  key: string;
  labels: string[];
  total: string;
  /** A sub-total line (all of a version, or every class): true for the control's grand total. */
  isTotal: boolean;
}

export interface ControlTable {
  def: ControlDef;
  lines: ControlLine[];
}

export const controlKey = (id: string, labels: readonly string[]) => JSON.stringify([id, ...labels]);
const text = (v: Cell | undefined) => (v === null || v === undefined || v === "" ? "(blank)" : String(v));
const natural = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

/**
 * The control totals of the loaded inputs: per control, one line per combination of its columns, in natural order,
 * then a total line ("Total", or per version "<version> total" when split by version). A control whose input is not
 * loaded, or lacks a column, is left out.
 */
export function controlTotals(results: Readonly<Record<string, Table | undefined>>): ControlTable[] {
  const out: ControlTable[] = [];
  for (const def of CONTROLS) {
    const t = results[def.node];
    if (!t || ![def.measure, ...def.by].every((c) => t.columns.some((x) => x.name === c))) continue;
    const sums = new Map<string, { labels: string[]; total: Decimal }>();
    for (const r of t.rows) {
      const v = r[def.measure];
      if (v === null || v === undefined || v === "") continue;
      const labels = def.by.map((c) => text(r[c]));
      const k = JSON.stringify(labels);
      const e = sums.get(k) ?? { labels, total: new Decimal(0) };
      e.total = e.total.plus(new Decimal(String(v)));
      sums.set(k, e);
    }
    const rows = [...sums.values()].sort((a, b) => {
      for (let i = 0; i < a.labels.length; i++) {
        const c = natural(a.labels[i]!, b.labels[i]!);
        if (c) return c;
      }
      return 0;
    });
    const lines: ControlLine[] = [];
    const byVersion = def.by[0] === "Version";
    const groups = byVersion ? [...new Set(rows.map((r) => r.labels[0]!))] : [null];
    for (const g of groups) {
      const mine = rows.filter((r) => g === null || r.labels[0] === g);
      for (const r of mine) lines.push({ key: controlKey(def.id, r.labels), labels: r.labels, total: r.total.toString(), isTotal: false });
      const labels = g === null ? ["Total"] : [g, "Total"];
      lines.push({ key: controlKey(def.id, labels), labels, total: mine.reduce((s, r) => s.plus(r.total), new Decimal(0)).toString(), isTotal: true });
    }
    out.push({ def, lines });
  }
  return out;
}

export type ControlStatus = { kind: "unchecked" } | { kind: "invalid" } | { kind: "matches" } | { kind: "differs"; by: string };

/** Read a typed figure: spaces, thousands commas and a leading $ are ignored, (1,234) is negative. Null if not a number. */
export function parseFigure(entered: string): string | null {
  let s = entered.trim().replace(/[\s,]/g, "");
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/^(-?)\$/, "$1");
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return negative ? (s.startsWith("-") ? s.slice(1) : `-${s}`) : s;
}

/**
 * Compare a total with the source figure typed against it, to the figure's own decimal places: "300873" matches a
 * total of 300873.06, "300873.1" does not. A difference is the total less the figure, at those places.
 */
export function controlStatus(total: string, entered: string | undefined): ControlStatus {
  if (entered === undefined || entered.trim() === "") return { kind: "unchecked" };
  const figure = parseFigure(entered);
  if (figure === null) return { kind: "invalid" };
  const places = figure.includes(".") ? figure.split(".")[1]!.length : 0;
  const diff = new Decimal(total).minus(figure).toDecimalPlaces(places, Decimal.ROUND_HALF_UP);
  return diff.isZero() ? { kind: "matches" } : { kind: "differs", by: diff.toFixed(places) };
}

/** How many lines of a control match, differ (or are not numbers) and are not yet checked. */
export function controlSummary(lines: readonly ControlLine[], entered: Readonly<Record<string, string>>): { matches: number; differs: number; unchecked: number } {
  const out = { matches: 0, differs: 0, unchecked: 0 };
  for (const l of lines) {
    const s = controlStatus(l.total, entered[l.key]);
    if (s.kind === "matches") out.matches++;
    else if (s.kind === "unchecked") out.unchecked++;
    else out.differs++;
  }
  return out;
}
