/**
 * The Checks step of the Prices story (UI-CHECKS-001): ComCom checks CC-01 to CC-09 (`comcom_checks`) and the return
 * confirmation (`confirmation`) for one version, one table per pricing period, each row with a traffic light, a plain
 * reason where it is not aligned, and the setting or dataset that decides it. Pure, so the rows can be tested.
 */
import type { Table } from "../contracts/table.js";

export type Light = "green" | "amber" | "red" | "grey";

/** Where a row's "set by" link goes: a field on the Settings tab, or a dataset under Explore. */
export type CheckLink = { setting: string } | { dataset: string };

export interface CheckRow {
  check: string;
  topic: string;
  expects: string;
  uses: string;
  status: string;
  light: Light;
  /** Why the row is not aligned, in a sentence; null when it is. */
  why: string | null;
  /** What decides the row, each with where it opens. */
  setBy: { label: string; opens: CheckLink }[];
}

export interface PeriodChecks {
  period: string;
  rows: CheckRow[];
}

export const LIGHTS: Record<string, Light> = { Aligned: "green", Explain: "amber", Differs: "red", Info: "grey" };

/** The Settings tab's field for each setting a check names. */
export const SETTING_LABELS: Record<string, string> = {
  cashFlowTiming: "Cash flows arrive",
  revenueDaysBeforeYearEnd: "Revenue days before year end",
  expenditureDaysBeforeYearEnd: "Expenditure days before year end",
  firstYearDepreciation: "Capex starts depreciating",
};

/** The dataset behind a check with no setting. */
const DATASET_FOR: Record<string, { label: string; dataset: string }> = {
  "CC-03": { label: "WACC (Parameters)", dataset: "input:parameters" },
  "CC-04": { label: "Asset base roll-forward", dataset: "asset_roll" },
  "CC-05": { label: "Revaluation rate (Parameters)", dataset: "input:parameters" },
  "CC-06": { label: "Asset profile (Parameters)", dataset: "input:parameters" },
  "CC-07": { label: "WACC (Parameters)", dataset: "input:parameters" },
};

export const CONFIRMATION_CHECK = "Return";
/** The confirmation's tolerance ($000), when a row does not carry it. */
const CONFIRMATION_TOLERANCE = 1e-20;

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const thousands = (v: unknown) => `$${Math.abs(Number(v)).toLocaleString("en-NZ", { maximumFractionDigits: 1 })}k`;

function settingLinks(setting: string): CheckRow["setBy"] {
  return setting.split(",").map((s) => s.trim()).filter(Boolean).map((key) => {
    const base = key.endsWith("Earlier") ? key.slice(0, -"Earlier".length) : key;
    const label = SETTING_LABELS[base] ?? base;
    return { label: key === base ? label : `${label} (earlier years)`, opens: { setting: key } };
  });
}

/** Why a row is not aligned, in plain words. */
export function checkWhy(r: Table["rows"][number]): string | null {
  const status = str(r.Status);
  const uses = str(r["Model uses"]);
  const expects = str(r["ComCom expects"]);
  if (status === "Aligned") return null;
  if (status === "Info") return "ComCom sets no default here; describe the method used in the template's Commentary.";
  switch (str(r.Check)) {
    case "CC-01":
    case "CC-02":
    case "CC-09":
      return status === "Differs"
        ? `Cash flows are timed ${uses}, not on ComCom's default dates (${expects}), so the IRR the template discloses (CC-03) is worked out again on those dates.`
        : `The model uses ${uses} where ComCom's default is ${expects}; explain the assumption in the template's Commentary.`;
    case "CC-03":
      return `On ComCom's default dates the prices earn ${uses.replace(/^IRR /, "")} against ${expects.replace(/^IRR = /, "")}, a present value gap of ${thousands(r["NPV at WACC"])}; explain the difference in Commentary.`;
    case "CC-04":
      return `The asset base does not roll forward exactly (${uses}); look at the asset roll for the year that breaks.`;
    case "CC-05":
      return `Assets are not all revalued by CPI: ${uses}. Revaluations not consistent with the input methodologies are disclosed in S18.`;
    case "CC-06":
      return `Assets depreciate on a ${uses} rather than straight line; the template asks for the method to be described and explained.`;
    case "CC-07":
      return `${uses}. ComCom expects one WACC set at the price setting event; explain the difference in Commentary.`;
    default:
      return `The model uses ${uses} where ComCom expects ${expects}.`;
  }
}

/**
 * The return confirmation for one period: red when any end point fails the building-block return or revenue recovery;
 * amber when those hold but the return on the model's own cash-flow dates (mid-year, end of year) is not exact.
 */
function confirmationRow(rows: Table["rows"]): CheckRow {
  const gap = (rs: Table["rows"], col: string) => rs.reduce((w, r) => Math.max(w, Math.abs(Number(r[col] ?? 0))), 0);
  const failed = rows.filter((r) => r["Revenue recovery pass"] !== "Yes" || Math.abs(Number(r.Difference ?? 0)) > Number(r["Return tolerance"] ?? CONFIRMATION_TOLERANCE));
  const timing = rows.filter((r) => r["Return pass"] !== "Yes");
  const names = (rs: Table["rows"]) => rs.map((r) => str(r["End point"])).join(", ");
  const base = { check: CONFIRMATION_CHECK, topic: "Return confirmed", expects: "present value of revenue = present value of the revenue required, at the WACC", setBy: [{ label: "Return confirmation", opens: { dataset: "confirmation" } }] };
  if (failed.length) {
    return { ...base, uses: `fails for ${names(failed)}`, status: "Differs", light: "red",
      why: `The prices do not earn exactly the allowed return for ${failed.length} of ${rows.length} end points (largest gap ${thousands(Math.max(gap(failed, "Difference"), gap(failed, "Revenue recovery residual")))}); check the prices and any price overrides.` };
  }
  if (timing.length) {
    const basis = str(timing[0]!["Return timing basis"]) || "the model's";
    return { ...base, uses: `holds for all ${rows.length} end points on building blocks; not exact on ${basis} cash-flow dates`, status: "Explain", light: "amber",
      why: `The prices recover the building blocks exactly, but discounted on ${basis} cash-flow dates the return differs by up to ${thousands(gap(timing, "Return residual"))} for ${timing.length} of ${rows.length} end points; this is the timing difference CC-03 discloses.` };
  }
  return { ...base, uses: `holds for all ${rows.length} end points`, status: "Aligned", light: "green", why: null };
}

/** The checks for one version, one entry per pricing period (the global periods the checks cover, then any period only the confirmation has), the return confirmation first. */
export function checksFor(comcom: Table | undefined, confirmation: Table | undefined, version: string): PeriodChecks[] {
  const out = new Map<string, CheckRow[]>();
  const conf = (confirmation?.rows ?? []).filter((r) => r.Version === version);
  const periods = [...new Set([...(comcom?.rows ?? []).filter((r) => r.Version === version).map((r) => str(r.Period)), ...conf.map((r) => str(r.Period))])];
  for (const p of periods) {
    const c = conf.filter((r) => str(r.Period) === p);
    out.set(p, c.length ? [confirmationRow(c)] : []);
  }
  for (const r of comcom?.rows ?? []) {
    if (r.Version !== version) continue;
    const check = str(r.Check);
    const status = str(r.Status);
    const setting = str(r.Setting);
    const ds = DATASET_FOR[check];
    out.get(str(r.Period))!.push({
      check,
      topic: str(r.Topic),
      expects: str(r["ComCom expects"]),
      uses: str(r["Model uses"]),
      status,
      light: LIGHTS[status] ?? "grey",
      why: checkWhy(r),
      setBy: setting ? settingLinks(setting) : ds ? [{ label: ds.label, opens: { dataset: ds.dataset } }] : [],
    });
  }
  return periods.map((period) => ({ period, rows: out.get(period)! }));
}

/** "9 aligned, 1 to explain, 1 differs" for a period's rows. */
export function checksSummary(rows: CheckRow[]): string {
  const n = (s: string) => rows.filter((r) => r.status === s).length;
  return [[n("Aligned"), "aligned"], [n("Explain"), "to explain"], [n("Differs"), "differ"], [n("Info"), "for the record"]]
    .filter(([c]) => Number(c) > 0)
    .map(([c, w]) => `${c} ${w}`)
    .join(", ");
}

/** The id of a setting's field on the Settings tab, so a check can open it. */
export const settingFieldId = (key: string) => `setting-${key}`;
