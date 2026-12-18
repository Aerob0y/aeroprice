/**
 * What the model assumed or found missing (UI-OVER-005), for the Overview: forecasts carried on past their input
 * years and how, blanks read as zero, optional files not given that change prices, and settings left blank that
 * decide how forecasts grow. Each line says where to change it. Pure: reads the model and the engine's results only.
 */
import { DEFAULT_OPEX_ESCALATOR, OPEX_ESCALATOR, REVALUATION_ESCALATOR } from "../calc/escalators.js";
import { EXTEND_SETTINGS, extendEscalator } from "../calc/nodes/extend.js";
import { inputNode, inputNodeId } from "../calc/nodes/inputs.js";
import type { SettingValue } from "../contracts/state.js";
import type { Table } from "../contracts/table.js";
import { INPUT_FILES } from "../inputs/catalogue.js";

export interface AssumedLine {
  text: string;
  /** The page to change it on. */
  opens: string;
}

type Results = Record<string, Table | undefined>;
const fyNum = (fy: unknown) => (/^FY\d{4}$/.test(String(fy)) ? Number(String(fy).slice(2)) : null);
const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const WORDS: Record<string, string> = { traffic: "Traffic", other_revenue: "Other revenue", opex: "Opex" };

/** The last financial year with a row, by version. */
function lastYears(t: Table | undefined): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of t?.rows ?? []) {
    const fy = fyNum(r.FY);
    if (fy !== null) out.set(String(r.Version), Math.max(out.get(String(r.Version)) ?? 0, fy));
  }
  return out;
}

/** Where `version`'s `after` runs past `before`: "Traffic for Base after FY2032 is held flat". */
function carried(before: Map<string, number>, after: Map<string, number>, version: string): number | null {
  const a = before.get(version), b = after.get(version);
  return a !== undefined && b !== undefined && b > a ? a : null;
}

const how = (escalator: string) => (/^(flat|constant)$/i.test(escalator) ? "is held flat" : `grows by ${escalator}`);

export function assumedLines(datasets: Readonly<Record<string, Table>>, settings: Readonly<Record<string, SettingValue>>, results: Results, version: string): AssumedLine[] {
  const lines: AssumedLine[] = [];
  const withTraffic = !!datasets.traffic;
  const plain = (d: string) => {
    try {
      return inputNode(d, "versions" in datasets).run({ datasets, settings: { yearEndMonth: settings.yearEndMonth ?? 6 }, nodes: {} });
    } catch {
      return undefined;
    }
  };
  // Forecasts carried on past their input years (CALC-EXT-003, CALC-OPX).
  for (const d of Object.keys(EXTEND_SETTINGS)) {
    if (!datasets[d]) continue;
    const from = carried(lastYears(plain(d)), lastYears(results[inputNodeId(d)]), version);
    if (from === null) continue;
    const { escalator, byDefault } = extendEscalator(d, settings[EXTEND_SETTINGS[d]!], withTraffic);
    lines.push({ text: `${WORDS[d]} for ${version} after FY${from} ${how(escalator)}${byDefault ? " (the default)" : ""}`, opens: "settings" });
  }
  const opexFrom = carried(lastYears(results[inputNodeId("opex")]), lastYears(results.opex_forecast), version);
  if (opexFrom !== null) {
    const escalator = text(settings[OPEX_ESCALATOR]) || DEFAULT_OPEX_ESCALATOR;
    const own = datasets.opex_forecast?.rows.length ? ", except pools the opex forecast file sets" : "";
    lines.push({ text: `Opex for ${version} after FY${opexFrom} grows by ${escalator}${text(settings[OPEX_ESCALATOR]) ? "" : " (the default)"}${own}`, opens: "settings" });
  }
  // Blanks read as zero (CALC-BLANK-001).
  for (const r of results.horizon_checks?.rows ?? []) {
    if (r.Check === "Blank input" && r.Version === version) lines.push({ text: String(r.Warning), opens: "data" });
  }
  // Optional files not given that change prices.
  for (const f of INPUT_FILES) {
    if (f.without && !datasets[f.name]) lines.push({ text: `No ${f.name.replace(/_/g, " ")} file, so ${f.without}`, opens: "data" });
  }
  if (!text(settings[REVALUATION_ESCALATOR]) && datasets.assets) lines.push({ text: "Revaluation, where no rate is given, follows CPI (the default)", opens: "settings" });
  return lines;
}

/** Warnings the assumed list already shows, so Points to note does not repeat them. */
export const isAssumedWarning = (w: string) => / is blank for .+, so it counts as zero/.test(w);
