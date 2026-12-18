/**
 * Charge volumes (spec CALC-CHG). For each charge, the traffic it would be
 * levied on: its Basis names a traffic fact (Passengers, Movements, MCTOW), and
 * every other filled attribute of the charge except Share and the pricing terms
 * (Periods, First charge year, Profile, Hold on zero, Weight) (Market, Aircraft, Weight band,
 * Time band, ...) must match the traffic row. A blank attribute means "all".
 *
 * Volumes are whole numbers, except in the years setting `fractionalVolumesTo` allows (CALC-CHG-002):
 * "" (none, the default), "All years", or a year such as "FY2026" (that year and earlier). It is for
 * replicating past figures from an earlier model, whose traffic may hold part passengers.
 */
import type { CalcNode } from "../../contracts/node.js";
import type { SettingValue } from "../../contracts/state.js";
import type { Table } from "../../contracts/table.js";
import { Decimal } from "../decimal.js";
import { ALL_YEARS, inputNodeId } from "./inputs.js";

export const FRACTIONAL_VOLUMES = "fractionalVolumesTo";
export const FRACTIONAL_ALL = "All years";

/**
 * Whether a volume in financial year `fy` ("FY2026", or "All years" for undated traffic) may be fractional under
 * setting `fractionalVolumesTo` (CALC-CHG-002). A value that is not "", "All years" or a year like FY2026 is an error.
 */
export function fractionAllowed(setting: SettingValue | undefined, fy: string): boolean {
  const s = setting === undefined || setting === null ? "" : String(setting).trim();
  if (s === "") return false;
  if (s === FRACTIONAL_ALL) return true;
  const m = /^FY(\d{4})$/.exec(s);
  if (!m) throw new Error(`Setting ${FRACTIONAL_VOLUMES} must be blank, "${FRACTIONAL_ALL}" or a year such as FY2026, got "${s}"`);
  const y = /^FY(\d{4})$/.exec(fy);
  return y !== null && Number(y[1]) <= Number(m[1]);
}

export const CHARGE_VOLUMES = "charge_volumes";
/** Columns that describe how a charge is priced, not which traffic it is levied on. */
export const NOT_FILTERS: ReadonlySet<string> = new Set(["Charge", "Recovers", "Basis", "Share", "Periods", "First charge year", "Profile", "Hold on zero", "Weight", "Group"]);

/**
 * The traffic attributes a charge is levied on: every filled column of the charge row that is not a pricing term, as
 * [column, value] pairs a traffic row must match. A filter on a column traffic does not have is an error.
 */
export function chargeFilters(ch: Table["rows"][number], trafficCols: ReadonlySet<string>): [string, unknown][] {
  const filters = Object.entries(ch).filter(([k, v]) => !NOT_FILTERS.has(k) && v !== null && v !== undefined);
  for (const [k] of filters) if (!trafficCols.has(k)) throw new Error(`charges: "${String(ch.Charge)}" filters on ${k}, which traffic does not have`);
  return filters;
}

/** The traffic a charge is levied on, as a key: two charges with the same key have the same volume (CALC-CHG-001). */
export function trafficKey(ch: Table["rows"][number]): string {
  return JSON.stringify(Object.entries(ch).filter(([k, v]) => !NOT_FILTERS.has(k) && v !== null && v !== undefined && String(v).trim() !== "").sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

export const chargeVolumesNode: CalcNode = {
  id: CHARGE_VOLUMES,
  version: 6,
  reads: { datasets: ["charges"], settings: [], nodes: [inputNodeId("traffic")], optionalSettings: [FRACTIONAL_VOLUMES] },
  run({ datasets, settings, nodes }) {
    const charges = datasets.charges!;
    const traffic = nodes[inputNodeId("traffic")]!;
    const facts = new Set(traffic.columns.filter((c) => c.role === "fact").map((c) => c.name));
    const trafficCols = new Set(traffic.columns.map((c) => c.name));
    const versioned = trafficCols.has("Version");
    const totals = new Map<string, Decimal>();
    const setting = settings[FRACTIONAL_VOLUMES];
    fractionAllowed(setting, ALL_YEARS);
    for (const ch of [...charges.rows].sort((a, b) => (String(a.Charge) < String(b.Charge) ? -1 : 1))) {
      const basis = String(ch.Basis);
      if (!facts.has(basis)) throw new Error(`charges: "${String(ch.Charge)}" is charged on ${basis}, which is not a traffic fact`);
      const filters = chargeFilters(ch, trafficCols);
      for (const t of traffic.rows) {
        if (filters.some(([k, v]) => t[k] !== v)) continue;
        const key = JSON.stringify([versioned ? t.Version : null, t.FY, ch.Charge, ch.Recovers ?? null, basis]);
        const v = new Decimal(String(t[basis] ?? 0));
        if (!v.isInteger() && !fractionAllowed(setting, String(t.FY))) {
          throw new Error(`traffic: ${basis} in ${String(t.FY)} is ${v.toString()}, not a whole number; part volumes are allowed only in years setting ${FRACTIONAL_VOLUMES} names (for replicating past figures)`);
        }
        totals.set(key, (totals.get(key) ?? new Decimal(0)).plus(v));
      }
    }
    // Whole volumes stay integers; any part volume makes the column decimal (exact text).
    const whole = [...totals.values()].every((v) => v.isInteger() && Number.isSafeInteger(v.toNumber()));
    if (!whole && [...totals.values()].every((v) => v.isInteger())) throw new Error("charges: volume too large");
    const rows: Table["rows"] = [...totals.keys()].sort().map((k) => {
      const [Version, FY, Charge, Recovers, Basis] = JSON.parse(k) as (string | null)[];
      const v = totals.get(k)!;
      return { Version: Version ?? null, FY: FY ?? null, Charge: Charge ?? null, Recovers: Recovers ?? null, Basis: Basis ?? null, Volume: whole ? v.toNumber() : v.toString() };
    });
    return {
      name: CHARGE_VOLUMES,
      columns: [
        { name: "Version", role: "dimension", type: "string" },
        { name: "FY", role: "dimension", type: "string" },
        { name: "Charge", role: "dimension", type: "string" },
        { name: "Recovers", role: "attribute", type: "string" },
        { name: "Basis", role: "attribute", type: "string" },
        { name: "Volume", role: "fact", type: whole ? "integer" : "decimal", unit: "by basis" },
      ],
      rows,
    };
  },
};
